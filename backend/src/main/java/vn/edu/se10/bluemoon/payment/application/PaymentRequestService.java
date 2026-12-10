package vn.edu.se10.bluemoon.payment.application;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.access.AccessDeniedException;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;

@Service
public class PaymentRequestService {
    private static final String ACCOUNT = "MOPHONG-000000";
    private final JdbcTemplate jdbc;
    private final PaymentService payments;
    private final AuditService audit;
    private final ObjectMapper mapper;
    private final Clock clock;
    private final PaymentInvoiceAccess billing;
    private final HouseholdLookup households;

    public PaymentRequestService(JdbcTemplate jdbc, PaymentService payments, AuditService audit, ObjectMapper mapper, Clock clock,
            PaymentInvoiceAccess billing, HouseholdLookup households) {
        this.jdbc = jdbc; this.payments = payments; this.audit = audit; this.mapper = mapper; this.clock = clock;
        this.billing = billing; this.households = households;
    }
    public record Item(long invoiceId, String period, String amount) { }
    public record ReceiptResult(long receiptId, long invoiceId, String amount) { }
    public record Decision(long requestId, String status, String amount, List<ReceiptResult> receipts) { }
    public record ListedItem(long invoiceId, String period, String amount) { }
    public record ListedRequest(long requestId, long householdId, String householdCode, String scope, String amount,
            String status, String createdAt, String expiresAt, List<ListedItem> items) { }
    public record DecisionPage(List<ListedRequest> content, int page, int size, long totalElements, int totalPages) { }
    public record Response(long requestId, String status, String amount, String householdCode, String accountNumber,
            String qrPayload, String notice, boolean stale, String createdAt, String expiresAt, List<Item> items) { }
    private record RequestRow(long id, long householdId, String scope, BigDecimal amount, String status, long createdBy,
            Timestamp createdAt, Timestamp expiresAt, String householdCode) { }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Response create(Long invoiceId, String key, AuthenticatedUser actor) {
        long household = household(actor);
        return payments.command(key, List.of("PAYMENT_REQUEST", actor.userId(), household, invoiceId == null ? "ALL" : "SINGLE", invoiceId == null ? "" : invoiceId), Response.class, () -> {
            payments.lockHousehold(household);
            List<PaymentInvoiceAccess.PaymentDebtInvoice> rows;
            String scope = invoiceId == null ? "ALL" : "SINGLE";
            if (invoiceId == null) rows = billing.paymentDebts(household);
            else {
                var invoice = billing.paymentDebtInvoice(invoiceId);
                if (invoice.householdId() != household) throw new NotFoundException("INVOICE_NOT_FOUND");
                if (!"ISSUED".equals(invoice.invoiceStatus()) || !"ISSUED".equals(invoice.periodStatus()) || invoice.debt().signum() <= 0) throw new ConflictException("INVOICE_NOT_PAYABLE");
                rows = List.of(invoice);
            }
            if (rows.isEmpty()) throw new ConflictException(invoiceId == null ? "NOTHING_TO_PAY" : "INVOICE_NOT_PAYABLE");
            BigDecimal total = rows.stream().map(PaymentInvoiceAccess.PaymentDebtInvoice::debt).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal credit = payments.credit(household);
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
            for (var row : rows) jdbc.update("INSERT INTO payment_request_items (request_id,invoice_id,amount) VALUES (?,?,?)", id,row.id(),row.debt());
            audit.record(actor.userId(), "PAYMENT_REQUEST_CREATED", "PaymentRequest", Long.toString(id), Map.of("householdId", Long.toString(household), "amount", total.toPlainString(), "itemCount", Integer.toString(rows.size())));
            return response(load(id), rows.stream().map(r -> new Item(r.id(),r.period(),r.debt().toPlainString())).toList(), false, true);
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
    boolean isStale(RequestRow request,List<Item> stored) {
        if (payments.credit(request.householdId()).signum()>0) return true;
        List<PaymentInvoiceAccess.PaymentDebtInvoice> now = billing.paymentDebts(request.householdId());
        Map<Long,BigDecimal> current = new java.util.HashMap<>(); now.forEach(r->current.put(r.id(),r.debt()));
        Map<Long,BigDecimal> saved = new java.util.HashMap<>(); stored.forEach(i->saved.put(i.invoiceId(),new BigDecimal(i.amount())));
        if (!"ALL".equals(request.scope())) current.keySet().retainAll(saved.keySet());
        if (!current.keySet().equals(saved.keySet())) return true;
        return current.entrySet().stream().anyMatch(e->e.getValue().compareTo(saved.get(e.getKey()))!=0);
    }
    @Transactional(readOnly = true, isolation = Isolation.READ_COMMITTED)
    public DecisionPage pending(int page, int size) {
        if (page < 0 || size < 1 || size > 100) throw new vn.edu.se10.bluemoon.common.error.BadRequestException("VALIDATION");
        var now = Timestamp.from(clock.instant());
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM payment_requests WHERE status='PENDING' AND expires_at>?", Long.class, now);
        var rows = jdbc.query("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.status='PENDING' AND pr.expires_at>? ORDER BY pr.created_at,pr.id LIMIT ? OFFSET ?", this::mapRequest, now, size, (long)page*size);
        var content = rows.stream().map(r -> new ListedRequest(r.id(), r.householdId(), r.householdCode(), r.scope(), r.amount().toPlainString(), r.status(), r.createdAt().toInstant().toString(), r.expiresAt().toInstant().toString(), items(r.id()).stream().map(i -> new ListedItem(i.invoiceId(), i.period(), i.amount())).toList())).toList();
        return new DecisionPage(content, page, size, total, (int)Math.min(Integer.MAX_VALUE, (total+size-1)/size));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Decision confirm(long id, String key, AuthenticatedUser actor) {
        return payments.command(key, List.of("CONFIRM_PAYMENT_REQUEST", actor.userId(), id), Decision.class, () -> {
            RequestRow initial = loadOr404(id);
            List<Item> savedItems = items(id);
            var invoices = savedItems.stream().map(i -> billing.paymentDebtInvoice(i.invoiceId())).sorted(java.util.Comparator.comparingLong(PaymentInvoiceAccess.PaymentDebtInvoice::periodId)).toList();
            var locked = new java.util.ArrayList<PaymentInvoiceAccess.Invoice>();
            boolean invalidInvoiceState = false;
            for (var inv : invoices) {
                try { locked.add(billing.lockIssued(inv.id())); }
                catch (ConflictException ex) {
                    if (!"INVALID_STATE".equals(ex.code())) throw ex;
                    invalidInvoiceState = true;
                }
            }
            payments.lockHousehold(initial.householdId());
            RequestRow request = jdbc.query("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.id=? FOR UPDATE", this::mapRequest, id).stream().findFirst().orElseThrow(() -> new NotFoundException("PAYMENT_REQUEST_NOT_FOUND"));
            if (!"PENDING".equals(request.status()) || !clock.instant().isBefore(request.expiresAt().toInstant())) throw new ConflictException("PAYMENT_REQUEST_NOT_PENDING");
            if (invalidInvoiceState || isStale(request, savedItems)) throw new ConflictException("STALE");
            var receipts = new java.util.ArrayList<ReceiptResult>();
            LocalDate paidOn = LocalDate.now(clock.withZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh")));
            for (var invoice : locked) {
                BigDecimal amount = savedItems.stream().filter(i -> i.invoiceId()==invoice.id()).map(i -> new BigDecimal(i.amount())).findFirst().orElseThrow();
                var receipt = payments.recordReceipt(invoice, amount, paidOn, null, actor.userId(), id);
                receipts.add(new ReceiptResult(receipt.receiptId(), receipt.invoiceId(), receipt.amount()));
            }
            jdbc.update("UPDATE payment_requests SET status='CONFIRMED',closed_at=?,decided_by=? WHERE id=?", Timestamp.from(clock.instant()), actor.userId(), id);
            audit.record(actor.userId(), "PAYMENT_REQUEST_CONFIRMED", "PaymentRequest", Long.toString(id), Map.of("householdId", Long.toString(request.householdId()), "amount", request.amount().toPlainString(), "itemCount", Integer.toString(receipts.size())));
            return new Decision(id, "CONFIRMED", request.amount().toPlainString(), receipts);
        });
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Decision reject(long id, String reason, String key, AuthenticatedUser actor) {
        String text = reason == null || reason.isBlank() ? null : reason.trim();
        if (text == null) throw new vn.edu.se10.bluemoon.common.error.BadRequestException("REASON_REQUIRED");
        if (text.length()>255) throw new vn.edu.se10.bluemoon.common.error.BadRequestException("VALIDATION");
        return payments.command(key, List.of("REJECT_PAYMENT_REQUEST", actor.userId(), id, text), Decision.class, () -> {
            RequestRow initial = loadOr404(id);
            payments.lockHousehold(initial.householdId());
            RequestRow request = jdbc.query("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.id=? FOR UPDATE", this::mapRequest, id).stream().findFirst().orElseThrow(() -> new NotFoundException("PAYMENT_REQUEST_NOT_FOUND"));
            if (!"PENDING".equals(request.status()) || !clock.instant().isBefore(request.expiresAt().toInstant())) throw new ConflictException("PAYMENT_REQUEST_NOT_PENDING");
            jdbc.update("UPDATE payment_requests SET status='REJECTED',closed_at=?,decided_by=?,reject_reason=? WHERE id=?", Timestamp.from(clock.instant()), actor.userId(), text, id);
            audit.record(actor.userId(), "PAYMENT_REQUEST_REJECTED", "PaymentRequest", Long.toString(id), Map.of("householdId", Long.toString(request.householdId()), "amount", request.amount().toPlainString(), "itemCount", Integer.toString(items(id).size())));
            return new Decision(id, "REJECTED", request.amount().toPlainString(), List.of());
        });
    }
    private RequestRow loadOr404(long id) {
        var rows = jdbc.query("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.id=?", this::mapRequest, id);
        if (rows.isEmpty()) throw new NotFoundException("PAYMENT_REQUEST_NOT_FOUND");
        return rows.getFirst();
    }
    private RequestRow load(long id) { return jdbc.queryForObject("SELECT pr.*,h.household_code FROM payment_requests pr JOIN households h ON h.id=pr.household_id WHERE pr.id=?",this::mapRequest,id); }
    private RequestRow mapRequest(java.sql.ResultSet rs,int n) throws java.sql.SQLException { return new RequestRow(rs.getLong("id"),rs.getLong("household_id"),rs.getString("scope"),rs.getBigDecimal("amount"),rs.getString("status"),rs.getLong("created_by"),rs.getTimestamp("created_at"),rs.getTimestamp("expires_at"),rs.getString("household_code")); }
    private List<Item> items(long id) {
        var saved = jdbc.query("SELECT invoice_id,amount FROM payment_request_items WHERE request_id=? ORDER BY invoice_id",
                (rs,n) -> new Object[]{rs.getLong("invoice_id"),rs.getBigDecimal("amount")},id);
        return saved.stream().map(row -> {
            long invoiceId = (long) row[0];
            return new Item(invoiceId,billing.paymentDebtInvoice(invoiceId).period(),((BigDecimal)row[1]).toPlainString());
        }).toList();
    }
    private Response response(RequestRow r,List<Item> items,boolean stale,boolean payload) {
        String qr=null;
        if(payload) try { qr=mapper.writeValueAsString(Map.of("mode","MÔ PHỎNG","account",ACCOUNT,"amount",r.amount().toPlainString(),"householdCode",r.householdCode(),"requestId",r.id())); } catch(Exception e){throw new IllegalStateException(e);}
        return new Response(r.id(),r.status(),r.amount().toPlainString(),r.householdCode(),ACCOUNT,qr,"MÔ PHỎNG",stale,r.createdAt().toInstant().toString(),r.expiresAt().toInstant().toString(),items);
    }
    private long household(AuthenticatedUser actor) {
        if (actor == null || !"RESIDENT".equals(actor.role()) || actor.householdId() == null || actor.householdId() <= 0
                || households.findStatus(actor.householdId()).isEmpty()) {
            throw new AccessDeniedException("Không có quyền truy cập.");
        }
        return actor.householdId();
    }
}
