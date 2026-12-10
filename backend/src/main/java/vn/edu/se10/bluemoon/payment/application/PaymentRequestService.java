package vn.edu.se10.bluemoon.payment.application;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@Service
public class PaymentRequestService {
    private static final String ACCOUNT = "MOPHONG-000000";
    private final JdbcTemplate jdbc;
    private final PaymentService payments;
    private final AuditService audit;
    private final ObjectMapper mapper;
    private final Clock clock;

    public PaymentRequestService(JdbcTemplate jdbc, PaymentService payments, AuditService audit, ObjectMapper mapper, Clock clock) {
        this.jdbc = jdbc; this.payments = payments; this.audit = audit; this.mapper = mapper; this.clock = clock;
    }
    public record Item(long invoiceId, String period, String amount) { }
    public record Response(long requestId, String status, String amount, String householdCode, String accountNumber,
            String qrPayload, String notice, boolean stale, String createdAt, String expiresAt, List<Item> items) { }
    private record RequestRow(long id, long householdId, String scope, BigDecimal amount, String status, long createdBy,
            Timestamp createdAt, Timestamp expiresAt, String householdCode) { }
    private record DebtRow(long invoiceId, String period, BigDecimal amount) { }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Response create(Long invoiceId, String key, AuthenticatedUser actor) {
        long household = household(actor);
        return payments.command(key, List.of("PAYMENT_REQUEST", actor.userId(), household, invoiceId == null ? "ALL" : "SINGLE", invoiceId == null ? "" : invoiceId), Response.class, () -> {
            payments.lockHousehold(household);
            List<DebtRow> rows;
            String scope = invoiceId == null ? "ALL" : "SINGLE";
            if (invoiceId == null) rows = debts(household);
            else {
                var invoice = jdbc.query("SELECT i.id,i.household_id,i.status,p.period, i.total-COALESCE((SELECT SUM(applied_amount) FROM payment_receipts r WHERE r.invoice_id=i.id AND r.status='POSTED'),0)-COALESCE((SELECT SUM(amount) FROM payment_credit_allocations a WHERE a.invoice_id=i.id AND a.status='ACTIVE'),0) debt FROM invoices i JOIN billing_periods p ON p.id=i.period_id WHERE i.id=? AND p.status='ISSUED'", (rs,n) -> new Object[]{rs.getLong("id"),rs.getLong("household_id"),rs.getString("status"),rs.getString("period"),rs.getBigDecimal("debt")}, invoiceId);
                if (invoice.isEmpty() || (long)invoice.getFirst()[1] != household) throw new NotFoundException("INVOICE_NOT_FOUND");
                Object[] row = invoice.getFirst();
                if (!"ISSUED".equals(row[2]) || ((BigDecimal)row[4]).signum() <= 0) throw new ConflictException("INVOICE_NOT_PAYABLE");
                rows = List.of(new DebtRow((long)row[0], (String)row[3], (BigDecimal)row[4]));
            }
            if (rows.isEmpty()) throw new ConflictException(invoiceId == null ? "NOTHING_TO_PAY" : "INVOICE_NOT_PAYABLE");
            BigDecimal total = rows.stream().map(DebtRow::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal credit = credit(household);
            if (credit.signum() > 0) throw new ConflictException("HOUSEHOLD_HAS_CREDIT");
            var now = clock.instant(); var expiry = now.plus(Duration.ofHours(24));
            expireOrCancelPending(household, now, actor.userId());
            var keyHolder = new GeneratedKeyHolder();
            jdbc.update(connection -> {
                var statement = connection.prepareStatement("INSERT INTO payment_requests (household_id,scope,amount,status,created_by,created_at,expires_at) VALUES (?,?,?,'PENDING',?,?,?)", Statement.RETURN_GENERATED_KEYS);
                statement.setLong(1,household); statement.setString(2,scope); statement.setBigDecimal(3,total); statement.setLong(4,actor.userId()); statement.setTimestamp(5,Timestamp.from(now)); statement.setTimestamp(6,Timestamp.from(expiry));
                return statement;
            },keyHolder);
            long id = keyHolder.getKey().longValue();
            for (DebtRow row : rows) jdbc.update("INSERT INTO payment_request_items (request_id,invoice_id,amount) VALUES (?,?,?)", id,row.invoiceId(),row.amount());
            audit.record(actor.userId(), "PAYMENT_REQUEST_CREATED", "PaymentRequest", Long.toString(id), Map.of("householdId", Long.toString(household), "amount", total.toPlainString(), "itemCount", Integer.toString(rows.size())));
            return response(load(id), rows.stream().map(r -> new Item(r.invoiceId(),r.period(),r.amount().toPlainString())).toList(), false, true);
        });
    }

    @Transactional(readOnly = true, isolation = Isolation.READ_COMMITTED)
    public Response current(AuthenticatedUser actor) {
        long household = household(actor);
        var rows = jdbc.query("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.household_id=? AND pr.status='PENDING'", this::mapRequest, household);
        if (rows.isEmpty()) throw new NotFoundException("PAYMENT_REQUEST_NOT_FOUND");
        RequestRow request = rows.getFirst();
        var now = clock.instant();
        if (!now.isBefore(request.expiresAt().toInstant())) throw new NotFoundException("PAYMENT_REQUEST_NOT_FOUND");
        List<Item> items = items(request.id());
        boolean stale = isStale(request, items);
        return response(request, items, stale, !stale);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Response cancel(long id, String key, AuthenticatedUser actor) {
        long household = household(actor);
        return payments.command(key, List.of("CANCEL_PAYMENT_REQUEST", actor.userId(), id), Response.class, () -> {
            payments.lockHousehold(household);
            var rows = jdbc.query("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.id=? AND pr.household_id=? FOR UPDATE", this::mapRequest, id, household);
            if (rows.isEmpty()) throw new NotFoundException("PAYMENT_REQUEST_NOT_FOUND");
            RequestRow request=rows.getFirst(); var now=clock.instant();
            if (!"PENDING".equals(request.status()) || !now.isBefore(request.expiresAt().toInstant())) throw new ConflictException("PAYMENT_REQUEST_NOT_PENDING");
            jdbc.update("UPDATE payment_requests SET status='CANCELLED',closed_at=? WHERE id=?",Timestamp.from(now),id);
            audit.record(actor.userId(), "PAYMENT_REQUEST_CANCELLED", "PaymentRequest", Long.toString(id), Map.of("householdId",Long.toString(household),"amount",request.amount().toPlainString(),"itemCount",Integer.toString(items(id).size())));
            return response(new RequestRow(id,household,request.scope(),request.amount(),"CANCELLED",request.createdBy(),request.createdAt(),request.expiresAt(),request.householdCode()),items(id),false,false);
        });
    }

    private void expireOrCancelPending(long household, java.time.Instant now, long actor) {
        var old = jdbc.query("SELECT id,amount,(SELECT COUNT(*) FROM payment_request_items i WHERE i.request_id=pr.id) item_count,expires_at FROM payment_requests pr WHERE household_id=? AND status='PENDING' FOR UPDATE", (rs,n)->new Object[]{rs.getLong(1),rs.getBigDecimal(2),rs.getInt(3),rs.getTimestamp(4)}, household);
        for (Object[] row : old) {
            boolean expired = !now.isBefore(((Timestamp)row[3]).toInstant());
            jdbc.update("UPDATE payment_requests SET status=?,closed_at=? WHERE id=?",expired?"EXPIRED":"CANCELLED",Timestamp.from(now),row[0]);
            if (!expired) audit.record(actor, "PAYMENT_REQUEST_CANCELLED", "PaymentRequest", row[0].toString(), Map.of("householdId",Long.toString(household),"amount",((BigDecimal)row[1]).toPlainString(),"itemCount",row[2].toString()));
        }
    }
    private List<DebtRow> debts(long household) {
        return jdbc.query("SELECT i.id,p.period,i.total-COALESCE(r.paid,0)-COALESCE(a.paid,0) amount FROM invoices i JOIN billing_periods p ON p.id=i.period_id LEFT JOIN (SELECT invoice_id,SUM(applied_amount) paid FROM payment_receipts WHERE status='POSTED' GROUP BY invoice_id) r ON r.invoice_id=i.id LEFT JOIN (SELECT invoice_id,SUM(amount) paid FROM payment_credit_allocations WHERE status='ACTIVE' GROUP BY invoice_id) a ON a.invoice_id=i.id WHERE i.household_id=? AND i.status='ISSUED' AND p.status='ISSUED' AND i.total>COALESCE(r.paid,0)+COALESCE(a.paid,0) ORDER BY p.period,i.id",(rs,n)->new DebtRow(rs.getLong(1),rs.getString(2),rs.getBigDecimal(3)),household);
    }
    private BigDecimal credit(long household) { return jdbc.queryForObject("SELECT COALESCE(SUM(r.credit_amount-COALESCE((SELECT SUM(s.amount) FROM payment_credit_allocation_sources s JOIN payment_credit_allocations a ON a.id=s.allocation_id WHERE s.receipt_id=r.id AND a.status='ACTIVE'),0)),0) FROM payment_receipts r WHERE r.household_id=? AND r.status='POSTED'",BigDecimal.class,household); }
    private boolean isStale(RequestRow request,List<Item> stored) {
        if (credit(request.householdId()).signum()>0) return true;
        List<DebtRow> now = debts(request.householdId());
        Map<Long,BigDecimal> current = new java.util.HashMap<>(); now.forEach(r->current.put(r.invoiceId(),r.amount()));
        Map<Long,BigDecimal> saved = new java.util.HashMap<>(); stored.forEach(i->saved.put(i.invoiceId(),new BigDecimal(i.amount())));
        if (!"ALL".equals(request.scope())) current.keySet().retainAll(saved.keySet());
        if (!current.keySet().equals(saved.keySet())) return true;
        return current.entrySet().stream().anyMatch(e->e.getValue().compareTo(saved.get(e.getKey()))!=0);
    }
    private RequestRow load(long id) { return jdbc.queryForObject("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.id=?",this::mapRequest,id); }
    private RequestRow mapRequest(java.sql.ResultSet rs,int n) throws java.sql.SQLException { return new RequestRow(rs.getLong("id"),rs.getLong("household_id"),rs.getString("scope"),rs.getBigDecimal("amount"),rs.getString("status"),rs.getLong("created_by"),rs.getTimestamp("created_at"),rs.getTimestamp("expires_at"),rs.getString("household_code")); }
    private List<Item> items(long id) { return jdbc.query("SELECT i.invoice_id,p.period,i.amount FROM payment_request_items i JOIN invoices v ON v.id=i.invoice_id JOIN billing_periods p ON p.id=v.period_id WHERE i.request_id=? ORDER BY p.period,i.invoice_id",(rs,n)->new Item(rs.getLong(1),rs.getString(2),rs.getBigDecimal(3).toPlainString()),id); }
    private Response response(RequestRow r,List<Item> items,boolean stale,boolean payload) {
        String qr=null;
        if(payload) try { qr=mapper.writeValueAsString(Map.of("mode","MÔ PHỎNG","account",ACCOUNT,"amount",r.amount().toPlainString(),"householdCode",r.householdCode(),"requestId",r.id())); } catch(Exception e){throw new IllegalStateException(e);}
        return new Response(r.id(),r.status(),r.amount().toPlainString(),r.householdCode(),ACCOUNT,qr,"MÔ PHỎNG",stale,r.createdAt().toInstant().toString(),r.expiresAt().toInstant().toString(),items);
    }
    private static long household(AuthenticatedUser actor) { if(actor.householdId()==null) throw new NotFoundException("HOUSEHOLD_NOT_FOUND"); return actor.householdId(); }
}
