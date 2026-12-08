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
        Household zero = household("ZERO");
        Household paid = household("PAID");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        String file = header() + zero.code() + ",9000-08,ELECTRICITY,0\n" + paid.code() + ",9000-08,ELECTRICITY,123456";
        var result = imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("IMPORTED", result.mode());
        assertEquals(2, result.rowCount());
        assertEquals(0, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, zero.id()));
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+zero.code()+",9000-08,ELECTRICITY,0\n"+paid.code()+",9000-08,ELECTRICITY,200000").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM fee_import_amounts WHERE period=? AND fee_type_id=(SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE')", Integer.class, PERIOD));
        assertEquals(200000, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, paid.id()));
        int audits = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor);
        String invalidLastRow = header()+zero.code()+",9000-08,ELECTRICITY,9\nUNKNOWN,9000-08,ELECTRICITY,10";
        assertThrows(FeeImportInvalidException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY", invalidLastRow.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
        assertEquals(200000, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, paid.id()));
        assertEquals(audits, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
        imports.notCollected(period.getId(), "WATER", actor);
        imports.notCollected(period.getId(), "INTERNET", actor);
        var preview = periods.preview(period.getId(), 0, 20);
        assertTrue(preview.missingImports().isEmpty());
        assertEquals(1, preview.households().content().stream().flatMap(h -> h.lines().stream()).filter(l -> l.calculationMethod() == CalculationMethod.IMPORTED).count());
        var submitted = periods.submit(period.getId(), period.getVersion(), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM billing_submission_items WHERE submission_id=(SELECT id FROM billing_submissions WHERE period_id=?) AND calculation_method='IMPORTED'", Integer.class, period.getId()));
        assertNull(jdbc.queryForObject("SELECT fee_rate_id FROM billing_submission_items WHERE submission_id=(SELECT id FROM billing_submissions WHERE period_id=?) AND calculation_method='IMPORTED'", Long.class, period.getId()));
        periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND l.calculation_method='IMPORTED' AND l.fee_rate_id IS NULL", Integer.class, period.getId()));
    }

    @Test void missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass() {
        long actor = actor();
        Household one = household("ONE");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        String file = header()+one.code()+",9000-08,ELECTRICITY,123456";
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

    @Test void collationEquivalentHouseholdRowsAreRejectedAsDuplicates() {
        long actor = actor();
        Household home = household("CASE");
        var period = periods.create(PERIOD, DUE, actor);
        String csv = header() + home.code() + ",9000-08,ELECTRICITY,7\n" + home.code().toLowerCase(java.util.Locale.ROOT) + ",9000-08,ELECTRICITY,8";
        var error = assertThrows(FeeImportInvalidException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY", csv.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
        assertEquals("DUPLICATE_HOUSEHOLD", error.errors().getFirst().code());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM fee_import_amounts WHERE period=?", Integer.class, PERIOD));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
    }

    private long actor() {
        String marker = "fee-import-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", marker);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
    }
    private Household household(String code) {
        String marker = ("fi-" + code + "-" + UUID.randomUUID().toString().substring(0, 8)).toUpperCase(java.util.Locale.ROOT);
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 50, 'ACTIVE', NOW(6), NOW(6))", marker, marker);
        return new Household(jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker), marker);
    }
    private record Household(long id, String code) {}
    private void rates(long actor) {
        jdbc.update("INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at) SELECT id, 10000, '9000-08-01', ?, NOW(6) FROM fee_types WHERE code='MANAGEMENT_FEE'", actor);
        jdbc.update("INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at) SELECT id, 30000, '9000-08-01', ?, NOW(6) FROM fee_types WHERE code='WASTE_FEE'", actor);
    }
    private static String header() { return "household_code,period,service,amount\n"; }
}
