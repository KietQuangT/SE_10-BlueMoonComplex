package vn.edu.se10.bluemoon.billing.application;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.billing.api.FeeImportResponse;
import vn.edu.se10.bluemoon.billing.persistence.BillingPeriod;
import vn.edu.se10.bluemoon.billing.persistence.BillingPeriodRepository;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;

@Service
public class FeeImportService {
    private static final List<Map.Entry<String, String>> TYPES = List.of(
            Map.entry("ELECTRICITY", "ELECTRICITY_FEE"),
            Map.entry("WATER", "WATER_FEE"),
            Map.entry("INTERNET", "INTERNET_FEE"));
    private final BillingPeriodRepository periods;
    private final JdbcTemplate jdbc;
    private final FeeImportCsv csv;
    private final AuditService audit;
    private final Clock clock;
    private final BillingPeriodRules rules;

    public FeeImportService(BillingPeriodRepository periods, JdbcTemplate jdbc, FeeImportCsv csv, AuditService audit, Clock clock) {
        this.periods = periods; this.jdbc = jdbc; this.csv = csv; this.audit = audit; this.clock = clock;
        this.rules = new BillingPeriodRules(clock);
    }

    @Transactional
    public FeeImportResponse importCsv(long id, String service, byte[] bytes, long actor) {
        String typeCode = typeCode(service);
        BillingPeriod period = lockedPeriod(id);
        checkEditable(period);
        FeeImportCsv.Parsed parsed = csv.parse(bytes);
        if (!parsed.errors().isEmpty()) throw new FeeImportInvalidException(parsed.errors());
        List<FeeImportCsv.RowError> errors = new ArrayList<>();
        java.util.Set<Long> seenHouseholdIds = new java.util.HashSet<>();
        List<Long> householdIds = new ArrayList<>(parsed.rows().size());
        for (var row : parsed.rows()) {
            if (!row.period().equals(period.getPeriod())) errors.add(new FeeImportCsv.RowError(row.line(), "PERIOD_MISMATCH"));
            if (!row.service().equals(service)) errors.add(new FeeImportCsv.RowError(row.line(), "SERVICE_MISMATCH"));
            var households = jdbc.query("SELECT id,status FROM households WHERE household_code=?", (rs, n) -> Map.entry(rs.getLong("id"), rs.getString("status")), row.householdCode());
            if (households.isEmpty()) errors.add(new FeeImportCsv.RowError(row.line(), "UNKNOWN_HOUSEHOLD"));
            else {
                var household = households.getFirst();
                householdIds.add(household.getKey());
                if (!seenHouseholdIds.add(household.getKey())) errors.add(new FeeImportCsv.RowError(row.line(), "DUPLICATE_HOUSEHOLD"));
                if (!"ACTIVE".equals(household.getValue())) errors.add(new FeeImportCsv.RowError(row.line(), "HOUSEHOLD_NOT_ACTIVE"));
            }
        }
        if (!errors.isEmpty()) throw new FeeImportInvalidException(errors);
        Long feeTypeId = jdbc.queryForObject("SELECT id FROM fee_types WHERE code=? AND calculation_method='IMPORTED'", Long.class, typeCode);
        List<AmountRow> rows = new ArrayList<>(parsed.rows().size());
        for (int i = 0; i < parsed.rows().size(); i++) rows.add(new AmountRow(householdIds.get(i), parsed.rows().get(i).amount(), null));
        var now = replaceRows(period, service, feeTypeId, rows, actor);
        return new FeeImportResponse(service, "IMPORTED", rows.size(), now);
    }

    public record AmountRow(long householdId, BigDecimal amount, String excludeReason) { }

    /** Thay mọi dòng của một dịch vụ trong tháng (CSV và bảng nhập). Người gọi đã khóa kỳ và kiểm dữ liệu. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Instant replaceRows(BillingPeriod period, String service, long feeTypeId, List<AmountRow> rows, long actor) {
        var now = clock.instant();
        jdbc.update("""
                INSERT INTO fee_import_services(period,fee_type_id,mode,row_count,updated_by,updated_at)
                VALUES(?,?,'IMPORTED',?,?,?)
                ON DUPLICATE KEY UPDATE mode='IMPORTED',row_count=VALUES(row_count),updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)
                """, period.getPeriod(), feeTypeId, rows.size(), actor, Timestamp.from(now));
        jdbc.update("DELETE FROM fee_import_amounts WHERE period=? AND fee_type_id=?", period.getPeriod(), feeTypeId);
        jdbc.batchUpdate("INSERT INTO fee_import_amounts(period,fee_type_id,household_id,amount,exclude_reason) VALUES(?,?,?,?,?)", rows, 500,
                (statement, row) -> {
                    statement.setString(1, period.getPeriod());
                    statement.setLong(2, feeTypeId);
                    statement.setLong(3, row.householdId());
                    statement.setBigDecimal(4, row.amount());
                    statement.setString(5, row.excludeReason());
                });
        audit.record(actor, "FEE_IMPORT_REPLACED", "BillingPeriod", period.getId().toString(),
                Map.of("period", period.getPeriod(), "service", service, "rowCount", Integer.toString(rows.size())));
        return now;
    }

    static String serviceOf(String typeCode) {
        return TYPES.stream().filter(entry -> entry.getValue().equals(typeCode)).map(Map.Entry::getKey).findFirst().orElseThrow();
    }

    @Transactional
    public FeeImportResponse notCollected(long id, String service, long actor) {
        String typeCode = typeCode(service);
        BillingPeriod period = lockedPeriod(id);
        checkEditable(period);
        Long feeTypeId = jdbc.queryForObject("SELECT id FROM fee_types WHERE code=? AND calculation_method='IMPORTED'", Long.class, typeCode);
        var now = clock.instant();
        jdbc.update("""
                INSERT INTO fee_import_services(period,fee_type_id,mode,row_count,updated_by,updated_at)
                VALUES(?,?,'NOT_COLLECTED',0,?,?)
                ON DUPLICATE KEY UPDATE mode='NOT_COLLECTED',row_count=0,updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)
                """, period.getPeriod(), feeTypeId, actor, Timestamp.from(now));
        jdbc.update("DELETE FROM fee_import_amounts WHERE period=? AND fee_type_id=?", period.getPeriod(), feeTypeId);
        audit.record(actor, "FEE_SERVICE_NOT_COLLECTED", "BillingPeriod", Long.toString(id),
                Map.of("period", period.getPeriod(), "service", service));
        return new FeeImportResponse(service, "NOT_COLLECTED", 0, now);
    }

    @Transactional(readOnly = true)
    public List<FeeImportResponse> list(long id) {
        BillingPeriod period = periods.findById(id).orElseThrow(() -> new NotFoundException("BILLING_PERIOD_NOT_FOUND"));
        return TYPES.stream().map(entry -> {
            var rows = jdbc.query("""
                    SELECT s.mode,s.row_count,s.updated_at FROM fee_import_services s JOIN fee_types t ON t.id=s.fee_type_id
                    WHERE s.period=? AND t.code=?
                    """, (rs,n) -> new FeeImportResponse(entry.getKey(), rs.getString("mode"), rs.getInt("row_count"), rs.getTimestamp("updated_at").toInstant()), period.getPeriod(), entry.getValue());
            return rows.isEmpty() ? new FeeImportResponse(entry.getKey(), null, 0, null) : rows.getFirst();
        }).toList();
    }

    private BillingPeriod lockedPeriod(long id) { return periods.lockById(id).orElseThrow(() -> new NotFoundException("BILLING_PERIOD_NOT_FOUND")); }
    private void checkEditable(BillingPeriod period) {
        if ("DRAFT".equals(period.getStatus())) {
            rules.requireNotPast(period.getPeriod());
        } else {
            rules.requireCurrent(period.getPeriod());
            if (!"PENDING_APPROVAL".equals(period.getStatus())) throw new ConflictException("INVALID_STATE");
        }
    }
    private static String typeCode(String service) {
        String code = TYPES.stream().filter(entry -> entry.getKey().equals(service)).map(Map.Entry::getValue).findFirst().orElse(null);
        if (code == null) throw new FeeImportInvalidException(List.of());
        return code;
    }
}
