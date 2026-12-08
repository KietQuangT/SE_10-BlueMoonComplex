package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.billing.application.BillingPeriodService;
import vn.edu.se10.bluemoon.billing.application.FeeImportInvalidException;
import vn.edu.se10.bluemoon.billing.application.FeeImportService;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;
import vn.edu.se10.bluemoon.common.error.ConflictException;

@SpringBootTest
@Import(FeeImportIT.FixedClock.class)
@Transactional
class FeeImportIT {
    private static final String PERIOD = "9000-08";
    private static final LocalDate DUE = LocalDate.of(9000, 8, 31);
    @Autowired JdbcTemplate jdbc;
    @Autowired FeeImportService imports;
    @Autowired BillingPeriodService periods;

    @TestConfiguration
    static class FixedClock {
        @Bean @Primary Clock feeImportClock() { return Clock.fixed(Instant.parse("9000-08-15T00:00:00Z"), ZoneOffset.UTC); }
    }

    @Test void replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly() {
        long actor = actor();
        long zero = household("ZERO");
        long paid = household("PAID");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        String file = header() + "ZERO,9000-08,ELECTRICITY,0\nPAID,9000-08,ELECTRICITY,123456";
        var result = imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("IMPORTED", result.mode());
        assertEquals(2, result.rowCount());
        assertEquals(0, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, zero));
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+"ZERO,9000-08,ELECTRICITY,0\nPAID,9000-08,ELECTRICITY,200000").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM fee_import_amounts WHERE period=? AND fee_type_id=(SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE')", Integer.class, PERIOD));
        assertEquals(200000, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, paid));
        int audits = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor);
        String invalidLastRow = header()+"ZERO,9000-08,ELECTRICITY,9\nUNKNOWN,9000-08,ELECTRICITY,10";
        assertThrows(FeeImportInvalidException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY", invalidLastRow.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
        assertEquals(200000, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, paid));
        assertEquals(audits, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
        imports.notCollected(period.getId(), "WATER", actor);
        imports.notCollected(period.getId(), "INTERNET", actor);
        var preview = periods.preview(period.getId(), 0, 20);
        assertTrue(preview.missingImports().isEmpty());
        assertEquals(1, preview.households().content().stream().flatMap(h -> h.lines().stream()).filter(l -> l.calculationMethod() == CalculationMethod.IMPORTED).count());
        var submitted = periods.submit(period.getId(), period.getVersion(), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM billing_submission_items WHERE submission_id=(SELECT id FROM billing_submissions WHERE period_id=?) AND calculation_method='IMPORTED'", Integer.class, PERIOD));
        assertNull(jdbc.queryForObject("SELECT fee_rate_id FROM billing_submission_items WHERE submission_id=(SELECT id FROM billing_submissions WHERE period_id=?) AND calculation_method='IMPORTED'", Long.class, PERIOD));
        periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND l.calculation_method='IMPORTED' AND l.fee_rate_id IS NULL", Integer.class, PERIOD));
    }

    @Test void missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass() {
        long actor = actor();
        household("ONE");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        String file = header()+"ONE,9000-08,ELECTRICITY,123456";
        imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("IMPORT_INCOMPLETE", assertThrows(ConflictException.class, () -> periods.submit(period.getId(), period.getVersion(), actor)).code());
        imports.notCollected(period.getId(), "WATER", actor);
        imports.notCollected(period.getId(), "INTERNET", actor);
        var submitted = periods.submit(period.getId(), period.getVersion(), actor);
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+"ONE,9000-08,ELECTRICITY,123457").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("BILLING_INPUT_CHANGED", assertThrows(ConflictException.class,
                () -> periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor)).code());
        imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("ISSUED", periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor).getStatus());
    }

    private long actor() {
        String marker = "fee-import-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", marker);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
    }
    private long household(String code) {
        String marker = "fee-import-" + code + "-" + UUID.randomUUID();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 50, 'ACTIVE', NOW(6), NOW(6))", marker, marker);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker);
    }
    private void rates(long actor) {
        jdbc.update("INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at) SELECT id, 10000, '9000-08-01', ?, NOW(6) FROM fee_types WHERE code='MANAGEMENT_FEE'", actor);
        jdbc.update("INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at) SELECT id, 30000, '9000-08-01', ?, NOW(6) FROM fee_types WHERE code='WASTE_FEE'", actor);
    }
    private static String header() { return "household_code,period,service,amount\n"; }
}
