package vn.edu.se10.bluemoon.billing.persistence;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;
import vn.edu.se10.bluemoon.common.error.ConflictException;

@Repository
public class BillingSnapshotStore {
    private final JdbcTemplate jdbc;

    public BillingSnapshotStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Rate(long typeId, String code, String name, CalculationMethod method,
                       long rateId, BigDecimal unitPrice) { }
    public record MissingRate(String code, String name) { }
    public record Line(long householdId, String householdCode, String apartmentCode, BigDecimal areaM2,
                       long typeId, String code, String name, CalculationMethod method, BigDecimal quantity,
                       BigDecimal unitPrice, Long rateId, BigDecimal amount) { }
    public record HouseholdInput(long id, BigDecimal areaM2) { }
    public record RateInput(String code, long rateId, BigDecimal unitPrice, CalculationMethod method) { }
    public record SnapshotInputs(List<HouseholdInput> households, List<RateInput> rates, Map<String, BigDecimal> importedAmounts, Map<String, Long> vehicleCounts) {
        public SnapshotInputs(List<HouseholdInput> households, List<RateInput> rates, Map<String, BigDecimal> importedAmounts) { this(households, rates, importedAmounts, Map.of()); }
        public SnapshotInputs(List<HouseholdInput> households, List<RateInput> rates) { this(households, rates, Map.of(), Map.of()); }
    }
    public record ImportedLine(long typeId, String code, String name, long householdId, BigDecimal amount) { }
    public record MissingImport(String service, List<String> householdCodes) { }
    public record Submission(long id, long count, BigDecimal total) { }

    /** Caller locks the ACTIVE household range before calling this method, in REPEATABLE_READ. */
    public List<Rate> lockRates(LocalDate month) { return rates(month, true); }
    public List<Rate> readRates(LocalDate month) { return rates(month, false); }

    public List<MissingRate> missingRates(LocalDate month, Map<String, Long> vehicleCounts) {
        var required = new java.util.HashSet<>(List.of("MANAGEMENT_FEE", "WASTE_FEE"));
        if (vehicleCounts.keySet().stream().anyMatch(key -> key.endsWith(":MOTORBIKE_FEE"))) required.add("MOTORBIKE_FEE");
        if (vehicleCounts.keySet().stream().anyMatch(key -> key.endsWith(":CAR_FEE"))) required.add("CAR_FEE");
        return jdbc.query("""
                SELECT t.code, t.name FROM fee_types t
                WHERE t.code IN (?, ?, ?, ?)
                  AND (t.stopped_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM fee_rates r WHERE r.fee_type_id=t.id AND r.effective_from<=?))
                ORDER BY t.code
                """, (rs, row) -> new MissingRate(rs.getString("code"), rs.getString("name")),
                required.contains("MANAGEMENT_FEE") ? "MANAGEMENT_FEE" : "", required.contains("WASTE_FEE") ? "WASTE_FEE" : "",
                required.contains("MOTORBIKE_FEE") ? "MOTORBIKE_FEE" : "", required.contains("CAR_FEE") ? "CAR_FEE" : "", month);
    }

    private List<Rate> rates(LocalDate month, boolean lock) {
        // ponytail: STRAIGHT_JOIN chỉ cố định bảng dẫn; khóa trên fee_types theo kế hoạch optimizer chọn (bảng nhỏ thì
        // quét cả bảng). Tạo loại hoặc đơn giá đúng lúc trình, duyệt: tệ nhất một bên nhận 500 và rollback, thử lại
        // được. Nâng cấp: khóa không phụ thuộc kế hoạch.
        // Sắp tăng dần để khớp chiều chỉ mục (sắp giảm đã thấy MySQL quét cả bảng fee_rates); put sau cùng là giá mới nhất.
        String sql = """
                SELECT t.id, t.code, t.name, t.calculation_method, r.id AS rate_id, r.unit_price
                FROM fee_rates r FORCE INDEX (uq_fee_rates_type_month)
                STRAIGHT_JOIN fee_types t ON t.id = r.fee_type_id
                WHERE t.calculation_method IN ('AREA', 'PER_HOUSEHOLD', 'PER_VEHICLE', 'PER_MEMBER') AND t.stopped_at IS NULL AND r.effective_from <= ?
                ORDER BY r.fee_type_id, r.effective_from
                """ + (lock ? " FOR UPDATE" : "");
        List<Rate> rows = jdbc.query(sql, (rs, row) -> new Rate(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                CalculationMethod.valueOf(rs.getString("calculation_method")), rs.getLong("rate_id"),
                rs.getBigDecimal("unit_price")), month);
        Map<String, Rate> latest = new LinkedHashMap<>();
        rows.forEach(rate -> latest.put(rate.code(), rate));
        return List.copyOf(latest.values());
    }

    public record Exclusion(long householdId, String householdCode, String apartmentCode,
                            long typeId, String code, String name, String reason) { }

    /** Hộ bị bỏ khỏi khoản phí của tháng: phí tùy chỉnh và dịch vụ nhập; chỉ hộ ACTIVE và loại chưa ngừng. */
    public List<Exclusion> exclusions(String period) {
        return jdbc.query("""
                SELECT h.id AS household_id, h.household_code, h.apartment_code, t.id AS fee_type_id,
                       t.code AS fee_type_code, t.name AS fee_type_name, e.reason
                FROM (SELECT household_id, fee_type_id, reason FROM fee_exclusions WHERE period=?
                      UNION ALL
                      SELECT a.household_id, a.fee_type_id, a.exclude_reason FROM fee_import_amounts a
                      JOIN fee_import_services s ON s.period=a.period AND s.fee_type_id=a.fee_type_id AND s.mode='IMPORTED'
                      WHERE a.period=? AND a.exclude_reason IS NOT NULL) e
                JOIN households h ON h.id=e.household_id AND h.status='ACTIVE'
                JOIN fee_types t ON t.id=e.fee_type_id AND t.stopped_at IS NULL
                ORDER BY t.id, h.id
                """, BillingSnapshotStore::exclusion, period, period);
    }

    public void saveExclusions(long submissionId, List<Exclusion> exclusions) {
        jdbc.batchUpdate("""
                INSERT INTO billing_submission_exclusions (submission_id, household_id, household_code, apartment_code,
                fee_type_id, fee_type_code, fee_type_name, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, exclusions.stream().map(e -> new Object[]{submissionId, e.householdId(), e.householdCode(),
                e.apartmentCode(), e.typeId(), e.code(), e.name(), e.reason()}).toList());
    }

    public List<Exclusion> submissionExclusions(long submissionId) {
        return jdbc.query("""
                SELECT household_id, household_code, apartment_code, fee_type_id, fee_type_code, fee_type_name, reason
                FROM billing_submission_exclusions WHERE submission_id=? ORDER BY fee_type_id, household_id
                """, BillingSnapshotStore::exclusion, submissionId);
    }

    private static Exclusion exclusion(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Exclusion(rs.getLong("household_id"), rs.getString("household_code"), rs.getString("apartment_code"),
                rs.getLong("fee_type_id"), rs.getString("fee_type_code"), rs.getString("fee_type_name"), rs.getString("reason"));
    }

    public List<ImportedLine> importedLines(String period) {
        return jdbc.query("""
                SELECT t.id,t.code,t.name,a.household_id,a.amount FROM fee_import_amounts a
                JOIN fee_types t ON t.id=a.fee_type_id JOIN fee_import_services s ON s.period=a.period AND s.fee_type_id=a.fee_type_id
                JOIN households h ON h.id=a.household_id AND h.status='ACTIVE'
                WHERE a.period=? AND s.mode='IMPORTED' AND a.amount>0 ORDER BY a.household_id,t.id
                """, (rs,n) -> new ImportedLine(rs.getLong("id"),rs.getString("code"),rs.getString("name"),rs.getLong("household_id"),rs.getBigDecimal("amount")), period);
    }

    public List<MissingImport> missingImports(String period, List<vn.edu.se10.bluemoon.residency.application.HouseholdLookup.BillingHousehold> households) {
        var modes = new java.util.HashMap<String,String>();
        jdbc.query("SELECT t.code,s.mode FROM fee_import_services s JOIN fee_types t ON t.id=s.fee_type_id WHERE s.period=?", (RowCallbackHandler) rs -> modes.put(rs.getString(1),rs.getString(2)), period);
        List<MissingImport> missing = new java.util.ArrayList<>();
        List<Map.Entry<String,String>> services = List.of(
                Map.entry("ELECTRICITY_FEE","ELECTRICITY"),
                Map.entry("WATER_FEE","WATER"),
                Map.entry("INTERNET_FEE","INTERNET"));
        for (var entry : services) {
            if ("NOT_COLLECTED".equals(modes.get(entry.getKey()))) continue;
            var present = new java.util.HashSet<String>();
            if ("IMPORTED".equals(modes.get(entry.getKey()))) {
                jdbc.query("SELECT h.household_code FROM fee_import_amounts a JOIN households h ON h.id=a.household_id WHERE a.period=? AND a.fee_type_id=(SELECT id FROM fee_types WHERE code=?)", (RowCallbackHandler) rs -> present.add(rs.getString(1)), period, entry.getKey());
            }
            var codes = households.stream().map(vn.edu.se10.bluemoon.residency.application.HouseholdLookup.BillingHousehold::householdCode)
                    .filter(code -> !present.contains(code)).toList();
            if (!codes.isEmpty()) missing.add(new MissingImport(entry.getValue(), codes));
        }
        return List.copyOf(missing);
    }

    public Submission save(long periodId, long revision, long actor, Instant now, List<Line> lines,
                           long householdCount, BigDecimal total) {
        KeyHolder keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            PreparedStatement statement = connection.prepareStatement("""
                    INSERT INTO billing_submissions (period_id, revision, submitted_by, submitted_at, household_count, total)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """, Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1, periodId);
            statement.setLong(2, revision);
            statement.setLong(3, actor);
            statement.setTimestamp(4, Timestamp.from(now));
            statement.setLong(5, householdCount);
            statement.setBigDecimal(6, total);
            return statement;
        }, keys);
        long submissionId = keys.getKey().longValue();
        List<Object[]> batch = lines.stream().map(line -> new Object[]{submissionId, line.householdId(),
                line.householdCode(), line.apartmentCode(), line.areaM2(), line.typeId(), line.code(), line.name(),
                line.method().name(), line.quantity(), line.unitPrice(), line.rateId(), line.amount()}).toList();
        jdbc.batchUpdate("""
                INSERT INTO billing_submission_items (submission_id, household_id, household_code, apartment_code,
                area_m2, fee_type_id, fee_type_code, fee_type_name, calculation_method, quantity, unit_price, fee_rate_id, amount)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, batch);
        return new Submission(submissionId, householdCount, total);
    }

    public long submissionId(long periodId, long revision) {
        List<Long> ids = jdbc.queryForList("SELECT id FROM billing_submissions WHERE period_id=? AND revision=?", Long.class, periodId, revision);
        if (ids.size() != 1) throw new ConflictException("INVALID_STATE");
        return ids.getFirst();
    }

    public SnapshotInputs inputs(long submissionId) {
        List<HouseholdInput> households = jdbc.query("""
                SELECT household_id, area_m2 FROM billing_submission_items
                WHERE submission_id=? AND fee_type_code='MANAGEMENT_FEE' ORDER BY household_id
                """, (rs, row) -> new HouseholdInput(rs.getLong("household_id"), rs.getBigDecimal("area_m2")), submissionId);
        List<RateInput> rates = jdbc.query("""
                SELECT DISTINCT fee_type_code, fee_rate_id, unit_price, calculation_method
                FROM billing_submission_items WHERE submission_id=? AND calculation_method <> 'IMPORTED' ORDER BY fee_type_code
                """, (rs, row) -> new RateInput(rs.getString("fee_type_code"), rs.getLong("fee_rate_id"),
                rs.getBigDecimal("unit_price"), CalculationMethod.valueOf(rs.getString("calculation_method"))), submissionId);
        Map<String,BigDecimal> imported = new java.util.HashMap<>();
        jdbc.query("SELECT household_id,fee_type_code,amount FROM billing_submission_items WHERE submission_id=? AND calculation_method='IMPORTED'",
                (RowCallbackHandler) rs -> imported.put(rs.getLong(1)+":"+rs.getString(2),rs.getBigDecimal(3)), submissionId);
        Map<String,Long> counts = new java.util.HashMap<>();
        jdbc.query("SELECT household_id,fee_type_code,quantity FROM billing_submission_items WHERE submission_id=? AND calculation_method IN ('PER_VEHICLE','PER_MEMBER')",
                (RowCallbackHandler) rs -> counts.put(rs.getLong(1)+":"+rs.getString(2),rs.getBigDecimal(3).longValueExact()), submissionId);
        return new SnapshotInputs(households, rates, imported, counts);
    }

    public void issue(long periodId, long submissionId, LocalDate dueDate, Instant now) {
        jdbc.update("""
                INSERT INTO invoices (period_id, household_id, household_code, apartment_code, due_date, total, status, issued_at)
                SELECT ?, household_id, household_code, apartment_code, ?, SUM(amount), 'ISSUED', ?
                FROM billing_submission_items WHERE submission_id=?
                GROUP BY household_id, household_code, apartment_code
                """, periodId, dueDate, Timestamp.from(now), submissionId);
        jdbc.update("""
                INSERT INTO invoice_lines (invoice_id, fee_type_id, fee_type_code, fee_type_name, calculation_method,
                                           area_m2, quantity, unit_price, fee_rate_id, amount)
                SELECT i.id, s.fee_type_id, s.fee_type_code, s.fee_type_name, s.calculation_method,
                       s.area_m2, s.quantity, s.unit_price, s.fee_rate_id, s.amount
                FROM billing_submission_items s JOIN invoices i ON i.period_id=? AND i.household_id=s.household_id
                WHERE s.submission_id=?
                """, periodId, submissionId);
    }
    public void cancelInvoices(long periodId, Instant now) {
        jdbc.update("UPDATE invoices SET status='CANCELLED', cancelled_at=? WHERE period_id=? AND status='ISSUED'",
                Timestamp.from(now), periodId);
    }

}
