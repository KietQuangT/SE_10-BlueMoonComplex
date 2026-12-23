package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import vn.edu.se10.bluemoon.billing.application.BillingPeriodService;
import vn.edu.se10.bluemoon.billing.application.FeeImportInvalidException;
import vn.edu.se10.bluemoon.billing.application.FeeImportService;
import vn.edu.se10.bluemoon.billing.application.FeeCalculationService;
import vn.edu.se10.bluemoon.billing.application.FeeRateService;
import vn.edu.se10.bluemoon.billing.api.CreateFeeRateRequest;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Import(FeeImportIT.FixedClock.class)
@Transactional
class FeeImportIT {
    private static final String PERIOD = "9000-08";
    private static final LocalDate DUE = LocalDate.of(9000, 8, 31);
    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired FeeImportService imports;
    @Autowired BillingPeriodService periods;
    @Autowired FeeCalculationService feeCalculation;
    @Autowired FeeRateService feeRates;
    @MockitoSpyBean AuditService audit;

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
        imports.importCsv(period.getId(), "WATER", (header()+paid.code()+",9000-08,WATER,55").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+zero.code()+",9000-08,ELECTRICITY,0\n"+paid.code()+",9000-08,ELECTRICITY,200000").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals(55, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=? AND fee_type_id=(SELECT id FROM fee_types WHERE code='WATER_FEE')", Integer.class, PERIOD, paid.id()));
        int audits = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor);
        String invalidLastRow = header()+zero.code()+",9000-08,ELECTRICITY,9\nUNKNOWN,9000-08,ELECTRICITY,10";
        assertThrows(FeeImportInvalidException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY", invalidLastRow.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
        assertEquals(200000, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=? AND fee_type_id=(SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE')", Integer.class, PERIOD, paid.id()));
        assertEquals(audits, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
        imports.notCollected(period.getId(), "WATER", actor);
        imports.notCollected(period.getId(), "INTERNET", actor);
        var preview = periods.preview(period.getId(), 0, 20);
        assertTrue(preview.missingImports().isEmpty());
        var zeroHouse = preview.households().content().stream().filter(h -> h.householdId() == zero.id()).findFirst().orElseThrow();
        assertFalse(zeroHouse.lines().stream().anyMatch(l -> l.feeTypeCode().equals("ELECTRICITY_FEE")));
        var paidLine = preview.households().content().stream().filter(h -> h.householdId() == paid.id()).flatMap(h -> h.lines().stream())
                .filter(l -> l.feeTypeCode().equals("ELECTRICITY_FEE")).findFirst().orElseThrow();
        assertEquals("1", paidLine.quantity());
        assertEquals("200000", paidLine.amount());
        assertNull(paidLine.feeRateId());
        assertEquals(1, preview.households().content().stream().flatMap(h -> h.lines().stream()).filter(l -> l.calculationMethod() == CalculationMethod.IMPORTED).count());
        var submitted = periods.submit(period.getId(), period.getVersion(), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM billing_submission_items WHERE submission_id=(SELECT id FROM billing_submissions WHERE period_id=?) AND calculation_method='IMPORTED'", Integer.class, period.getId()));
        assertNull(jdbc.queryForObject("SELECT fee_rate_id FROM billing_submission_items WHERE submission_id=(SELECT id FROM billing_submissions WHERE period_id=?) AND calculation_method='IMPORTED'", Long.class, period.getId()));
        periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor);
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND l.calculation_method='IMPORTED' AND l.fee_rate_id IS NULL", Integer.class, period.getId()));
        assertEquals("INVALID_STATE", assertThrows(ConflictException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor)).code());
        assertEquals("INVALID_STATE", assertThrows(ConflictException.class, () -> imports.notCollected(period.getId(), "ELECTRICITY", actor)).code());
        assertEquals(0, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, zero.id()));
    }

    @Test void missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass() {
        long actor = actor();
        Household one = household("ONE");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        String file = header()+one.code()+",9000-08,ELECTRICITY,123456";
        imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        var incompletePreview = periods.preview(period.getId(), 0, 20);
        assertEquals(List.of("WATER", "INTERNET"), incompletePreview.missingImports().stream().map(m -> m.service()).toList());
        assertTrue(incompletePreview.missingImports().stream().allMatch(m -> m.householdCodes().equals(List.of(one.code()))));
        assertEquals("IMPORT_INCOMPLETE", assertThrows(ConflictException.class, () -> periods.submit(period.getId(), period.getVersion(), actor)).code());
        imports.notCollected(period.getId(), "WATER", actor);
        imports.notCollected(period.getId(), "INTERNET", actor);
        var submitted = periods.submit(period.getId(), period.getVersion(), actor);
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+one.code()+",9000-08,ELECTRICITY,123457").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("BILLING_INPUT_CHANGED", assertThrows(ConflictException.class,
                () -> periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor)).code());
        imports.notCollected(period.getId(), "ELECTRICITY", actor);
        assertEquals("BILLING_INPUT_CHANGED", assertThrows(ConflictException.class,
                () -> periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor)).code());
        imports.importCsv(period.getId(), "ELECTRICITY", file.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("ISSUED", periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor).getStatus());
    }

    @Test void issueRechecksImportCompletenessBeforeSnapshotComparison() {
        long actor = actor();
        Household first = household("FIRST");
        Household second = household("SECOND");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+first.code()+",9000-08,ELECTRICITY,0\n"+second.code()+",9000-08,ELECTRICITY,10").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        imports.notCollected(period.getId(), "WATER", actor);
        imports.notCollected(period.getId(), "INTERNET", actor);
        var submitted = periods.submit(period.getId(), period.getVersion(), actor);
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+second.code()+",9000-08,ELECTRICITY,10").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("IMPORT_INCOMPLETE", assertThrows(ConflictException.class,
                () -> periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor)).code());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM invoices WHERE period_id=?", Integer.class, period.getId()));
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+first.code()+",9000-08,ELECTRICITY,0\n"+second.code()+",9000-08,ELECTRICITY,10").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals("ISSUED", periods.issue(period.getId(), submitted.getVersion(), submitted.getRevision(), actor).getStatus());
    }

    @Test void collationEquivalentHouseholdRowsAreRejectedAsDuplicates() {
        long actor = actor();
        Household home = household("CASE");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        String csv = header() + home.code() + ",9000-08,ELECTRICITY,7\n" + home.code().toLowerCase(java.util.Locale.ROOT) + ",9000-08,ELECTRICITY,8";
        var error = assertThrows(FeeImportInvalidException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY", csv.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
        assertEquals("DUPLICATE_HOUSEHOLD", error.errors().getFirst().code());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM fee_import_amounts WHERE period=?", Integer.class, PERIOD));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
    }

    @Test void invalidRowsRejectWholeReplacementWithoutAuditOrChangingPriorAmounts() {
        long actor = actor();
        Household active = household("VALID");
        Household inactive = household("INACTIVE", "INACTIVE");
        rates(actor);
        var period = periods.create(PERIOD, DUE, actor);
        imports.importCsv(period.getId(), "ELECTRICITY", (header()+active.code()+",9000-08,ELECTRICITY,77").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        int auditCount = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor);
        List<String> rows = List.of("UNKNOWN,9000-08,ELECTRICITY,1",
                inactive.code()+",9000-08,ELECTRICITY,1",
                active.code()+",9000-08,ELECTRICITY,1\n"+active.code()+",9000-08,ELECTRICITY,2",
                active.code()+",9000-07,ELECTRICITY,1",
                active.code()+",9000-08,WATER,1");
        List<String> codes = List.of("UNKNOWN_HOUSEHOLD", "HOUSEHOLD_NOT_ACTIVE", "DUPLICATE_HOUSEHOLD", "PERIOD_MISMATCH", "SERVICE_MISMATCH");
        for (int i = 0; i < rows.size(); i++) {
            String invalid = header()+rows.get(i);
            var error = assertThrows(FeeImportInvalidException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY",
                    invalid.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
            assertEquals(codes.get(i), error.errors().getFirst().code());
            assertEquals(77, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, active.id()));
            assertEquals(auditCount, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
        }
    }

    @Test void importedTypesAreExcludedFromFeePreviewAndCannotHaveRates() {
        long actor = actor();
        Household home = household("PREVIEW");
        rates(actor);
        Long electricity = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE'", Long.class);
        assertEquals("FEE_TYPE_NOT_PRICED", assertThrows(BadRequestException.class,
                () -> feeRates.create(new CreateFeeRateRequest(electricity, java.math.BigDecimal.ONE, LocalDate.of(9000, 8, 1)), actor)).code());
        var preview = feeCalculation.preview(home.id(), PERIOD);
        assertEquals(2, preview.lines().size());
        assertTrue(preview.lines().stream().noneMatch(line -> List.of("ELECTRICITY_FEE", "WATER_FEE", "INTERNET_FEE").contains(line.feeTypeCode())));
    }

    @Test void feePreviewHttpReturnsOnlyTheTwoPricedLegacyFeeLines() throws Exception {
        long actor = actor();
        Household home = household("HTTPPREVIEW");
        rates(actor);
        var principal = UsernamePasswordAuthenticationToken.authenticated(
                new AuthenticatedUser(actor, "fee-preview-test", "Fee Preview Test", "ACCOUNTANT", null, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_ACCOUNTANT")));
        mvc.perform(get("/api/v1/fee-preview").queryParam("householdId", Long.toString(home.id())).queryParam("period", PERIOD)
                        .with(authentication(principal)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines.length()").value(2))
                .andExpect(jsonPath("$.lines[0].feeTypeCode").value("MANAGEMENT_FEE"))
                .andExpect(jsonPath("$.lines[0].amount").value(500000))
                .andExpect(jsonPath("$.lines[1].feeTypeCode").value("WASTE_FEE"))
                .andExpect(jsonPath("$.lines[1].amount").value(30000));
    }

    @Test void expiredPeriodRejectsImportAndNotCollectedWithoutChangingRows() {
        long actor = actor();
        Household home = household("OLD");
        jdbc.update("INSERT INTO billing_periods(period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES('9000-07','9000-07-31','DRAFT',0,0,0,?,NOW(6))", actor);
        Long oldPeriodId = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period='9000-07' AND created_by=?", Long.class, actor);
        Long electricity = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE'", Long.class);
        jdbc.update("INSERT INTO fee_import_services(period,fee_type_id,mode,row_count,updated_by,updated_at) VALUES('9000-07',?,'IMPORTED',1,?,NOW(6))", electricity, actor);
        jdbc.update("INSERT INTO fee_import_amounts(period,fee_type_id,household_id,amount) VALUES('9000-07',?,?,44)", electricity, home.id());
        assertEquals("BILLING_PERIOD_EXPIRED", assertThrows(ConflictException.class,
                () -> imports.importCsv(oldPeriodId, "ELECTRICITY", (header()+home.code()+",9000-07,ELECTRICITY,99").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor)).code());
        assertEquals("BILLING_PERIOD_EXPIRED", assertThrows(ConflictException.class,
                () -> imports.notCollected(oldPeriodId, "ELECTRICITY", actor)).code());
        assertEquals(44, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period='9000-07' AND fee_type_id=? AND household_id=?", Integer.class, electricity, home.id()));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentImportsLeaveOneCompleteDataset() throws Exception {
        long actor = actor();
        Household first = household("RACE1");
        Household second = household("RACE2");
        var pool = Executors.newFixedThreadPool(2);
        try {
            rates(actor);
            var period = periods.create(PERIOD, DUE, actor);
            String csv1 = header()+first.code()+",9000-08,ELECTRICITY,11\n"+second.code()+",9000-08,ELECTRICITY,12";
            String csv2 = header()+first.code()+",9000-08,ELECTRICITY,21\n"+second.code()+",9000-08,ELECTRICITY,22";
            var start = new CountDownLatch(1);
            var one = pool.submit(() -> { start.await(); return imports.importCsv(period.getId(), "ELECTRICITY", csv1.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor); });
            var two = pool.submit(() -> { start.await(); return imports.importCsv(period.getId(), "ELECTRICITY", csv2.getBytes(java.nio.charset.StandardCharsets.UTF_8), actor); });
            start.countDown();
            one.get();
            two.get();
            var amounts = jdbc.query("SELECT household_id,amount FROM fee_import_amounts WHERE period=? ORDER BY household_id", (rs,n) -> java.util.Map.entry(rs.getLong(1),rs.getInt(2)), PERIOD);
            assertEquals(2, amounts.size());
            assertTrue((amounts.get(0).getValue() == 11 && amounts.get(1).getValue() == 12)
                    || (amounts.get(0).getValue() == 21 && amounts.get(1).getValue() == 22));
            assertEquals(2, jdbc.queryForObject("SELECT row_count FROM fee_import_services WHERE period=? AND fee_type_id=(SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE')", Integer.class, PERIOD));
        } finally {
            pool.shutdownNow();
            jdbc.update("DELETE FROM fee_import_amounts WHERE period=?", PERIOD);
            jdbc.update("DELETE FROM fee_import_services WHERE period=?", PERIOD);
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?", actor);
            jdbc.update("DELETE FROM billing_periods WHERE created_by=?", actor);
            jdbc.update("DELETE FROM fee_rates WHERE created_by=?", actor);
            jdbc.update("DELETE FROM households WHERE id IN (?,?)", first.id(), second.id());
            jdbc.update("DELETE FROM users WHERE id=?", actor);
        }
    }

    @Test void importedAmountsSurviveCancellationAndReplacement() {
        long actor = actor();
        Household home = household("CANCEL");
        rates(actor);
        var original = periods.create(PERIOD, DUE, actor);
        imports.importCsv(original.getId(), "ELECTRICITY", (header()+home.code()+",9000-08,ELECTRICITY,88").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        imports.notCollected(original.getId(), "WATER", actor);
        imports.notCollected(original.getId(), "INTERNET", actor);
        var submitted = periods.submit(original.getId(), original.getVersion(), actor);
        var issued = periods.issue(original.getId(), submitted.getVersion(), submitted.getRevision(), actor);
        var cancelled = periods.cancel(original.getId(), issued.getVersion(), "Nhập lại kỳ kiểm thử", actor, "ADMIN");
        assertEquals("CANCELLED", cancelled.getStatus());
        assertEquals(88, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, home.id()));
        var replacement = periods.create(PERIOD, DUE, actor);
        imports.importCsv(replacement.getId(), "ELECTRICITY", (header()+home.code()+",9000-08,ELECTRICITY,99").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
        assertEquals(99, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, home.id()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, home.id()));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void importAuditContainsOnlyApprovedSummaryAndFailureRollsBackReplacement() {
        long actor = actor();
        Household home = household("AUDIT");
        try {
            rates(actor);
            var period = periods.create(PERIOD, DUE, actor);
            imports.importCsv(period.getId(), "ELECTRICITY", (header()+home.code()+",9000-08,ELECTRICITY,77").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor);
            String changes = jdbc.queryForObject("SELECT changes FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED' ORDER BY id DESC LIMIT 1", String.class, actor);
            assertTrue(changes.contains("period") && changes.contains(PERIOD));
            assertTrue(changes.contains("service") && changes.contains("ELECTRICITY"));
            assertTrue(changes.contains("rowCount") && changes.contains("1"));
            assertFalse(changes.contains(home.code()));
            assertFalse(changes.contains("77"));
            int audits = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor);
            AuditService target = AopTestUtils.getUltimateTargetObject(audit);
            doThrow(new IllegalStateException("simulated audit failure")).when(target)
                    .record(eq(actor), eq("FEE_IMPORT_REPLACED"), anyString(), anyString(), anyMap());
            assertThrows(IllegalStateException.class, () -> imports.importCsv(period.getId(), "ELECTRICITY",
                    (header()+home.code()+",9000-08,ELECTRICITY,88").getBytes(java.nio.charset.StandardCharsets.UTF_8), actor));
            assertEquals(77, jdbc.queryForObject("SELECT amount FROM fee_import_amounts WHERE period=? AND household_id=?", Integer.class, PERIOD, home.id()));
            assertEquals(audits, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEE_IMPORT_REPLACED'", Integer.class, actor));
        } finally {
            jdbc.update("DELETE FROM fee_import_amounts WHERE period=?", PERIOD);
            jdbc.update("DELETE FROM fee_import_services WHERE period=?", PERIOD);
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?", actor);
            jdbc.update("DELETE FROM billing_periods WHERE created_by=?", actor);
            jdbc.update("DELETE FROM fee_rates WHERE created_by=?", actor);
            jdbc.update("DELETE FROM households WHERE id=?", home.id());
            jdbc.update("DELETE FROM users WHERE id=?", actor);
        }
    }

    private long actor() {
        String marker = "fee-import-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", marker);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
    }
    private Household household(String code) {
        return household(code, "ACTIVE");
    }
    private Household household(String code, String status) {
        String marker = ("fi-" + code + "-" + UUID.randomUUID().toString().substring(0, 8)).toUpperCase(java.util.Locale.ROOT);
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 50, ?, NOW(6), NOW(6))", marker, marker, status);
        return new Household(jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker), marker);
    }
    private record Household(long id, String code) {}
    private void rates(long actor) {
        jdbc.update("INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at) SELECT id, 10000, '9000-08-01', ?, NOW(6) FROM fee_types WHERE code='MANAGEMENT_FEE'", actor);
        jdbc.update("INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at) SELECT id, 30000, '9000-08-01', ?, NOW(6) FROM fee_types WHERE code='WASTE_FEE'", actor);
    }
    private static String header() { return "household_code,period,service,amount\n"; }
}
