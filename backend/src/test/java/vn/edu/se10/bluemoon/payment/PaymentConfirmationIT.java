package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.YearMonth;
import java.io.ByteArrayInputStream;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Map;
import java.util.Set;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.billing.application.BillingPeriodService;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;

@SpringBootTest
@AutoConfigureMockMvc
class PaymentConfirmationIT {
    private static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    @Autowired JdbcTemplate jdbc;
    @Autowired PaymentRequestService requests;
    @Autowired PaymentService payments;
    @Autowired BillingPeriodService billing;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired DataSource dataSource;
    @MockitoSpyBean AuditService audit;
    @MockitoBean Clock clock;
    private final AtomicReference<Instant> testInstant = new AtomicReference<>();
    private Fixture f;
    private final List<Fixture> auxiliaryFixtures = new ArrayList<>();
    private final List<Long> auxiliaryPeriods = new ArrayList<>();
    private final Set<Long> auxiliaryRateActors = new java.util.HashSet<>();
    private final List<String> commandKeys = new ArrayList<>();

    private record Fixture(long resident, long accountant, long accountant2, long admin, long household,
                           long p1, long p2, long inv1, long inv2, AuthenticatedUser residentActor,
                           AuthenticatedUser accountantActor, AuthenticatedUser accountant2Actor,
                           AuthenticatedUser adminActor, PaymentRequestService.Response request) { }
    private record ReportFixtures(Fixture cash, Fixture qrOnly, LocalDate cashDay, LocalDate qrDay, long cashReceipt) { }
    private record ApiResult(int status, String body) { }

    @BeforeEach void fixture() {
        testInstant.set(Instant.now());
        org.mockito.Mockito.when(clock.instant()).thenAnswer(i -> testInstant.get());
        org.mockito.Mockito.when(clock.withZone(org.mockito.ArgumentMatchers.any()))
                .thenAnswer(i -> Clock.fixed(testInstant.get(), i.getArgument(0)));
        cleanupStaleFixturesFromPreviousRun();
        long accountant = user("ACCOUNTANT"), accountant2 = user("ACCOUNTANT"), resident = user("RESIDENT"), admin = user("ADMIN");
        String suffix = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 30, 'ACTIVE', NOW(6), NOW(6))", "QA-" + suffix, suffix);
        long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, "QA-" + suffix);
        jdbc.update("UPDATE users SET household_id=? WHERE id=?", household, resident);
        long p1 = period(accountant, uniquePeriod()), p2 = period(accountant, uniquePeriod());
        long inv2 = invoice(p2, household, "56789"), inv1 = invoice(p1, household, "400000");
        var residentActor = actor(resident, "RESIDENT", household);
        var accountantActor = actor(accountant, "ACCOUNTANT", null);
        var accountant2Actor = actor(accountant2, "ACCOUNTANT", null);
        var adminActor = actor(admin, "ADMIN", null);
        var q = requests.create(null, key(), residentActor);
        f = new Fixture(resident, accountant, accountant2, admin, household, p1, p2, inv1, inv2,
                residentActor, accountantActor, accountant2Actor, adminActor, q);
    }

    private void cleanupStaleFixturesFromPreviousRun() {
        List<String> patterns = List.of("QA-%", "EXPIRED%", "CANCELLED%", "SINGLE%", "OTHER%", "RACE%", "CASHRACE%", "VOIDRACE%",
                "CREATERACE%", "ISSUECONFIRM%", "ISSUECREATE%", "CASHREPORT%", "QRREPORT%", "RESIDENT3%", "ALLNEW%",
                "PERIODCANCEL%", "REJECTEXP%", "AUDITREJECT%");
        String predicate = String.join(" OR ", patterns.stream().map(p -> "household_code LIKE ?").toList());
        List<Long> households = jdbc.query("SELECT id FROM households WHERE " + predicate, (rs, n) -> rs.getLong(1), patterns.toArray());
        String currentMonth = YearMonth.from(LocalDate.now(VN)).toString();
        List<Long> periods = jdbc.query("SELECT id FROM billing_periods WHERE period=? AND created_by IN (SELECT id FROM users WHERE username LIKE 'qa-%')",
                (rs, n) -> rs.getLong(1), currentMonth);
        if (!households.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(households.size(), "?"));
            periods.addAll(jdbc.query("SELECT DISTINCT period_id FROM invoices WHERE household_id IN (" + marks + ")",
                    (rs, n) -> rs.getLong(1), households.toArray()));
        }
        periods = periods.stream().distinct().sorted(java.util.Comparator.reverseOrder()).toList();
        List<Long> invoices = new ArrayList<>();
        if (!households.isEmpty() || !periods.isEmpty()) {
            List<String> clauses = new ArrayList<>(); List<Object> args = new ArrayList<>();
            if (!households.isEmpty()) {
                clauses.add("household_id IN (" + String.join(",", java.util.Collections.nCopies(households.size(), "?")) + ")"); args.addAll(households);
            }
            if (!periods.isEmpty()) {
                clauses.add("period_id IN (" + String.join(",", java.util.Collections.nCopies(periods.size(), "?")) + ")"); args.addAll(periods);
            }
            invoices = jdbc.query("SELECT id FROM invoices WHERE " + String.join(" OR ", clauses), (rs, n) -> rs.getLong(1), args.toArray());
            if (!invoices.isEmpty()) {
                String marks = String.join(",", java.util.Collections.nCopies(invoices.size(), "?"));
                jdbc.update("DELETE FROM payment_request_items WHERE invoice_id IN (" + marks + ")", invoices.toArray());
                jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE allocation_id IN (SELECT id FROM payment_credit_allocations WHERE invoice_id IN (" + marks + "))", invoices.toArray());
                jdbc.update("DELETE FROM payment_credit_allocations WHERE invoice_id IN (" + marks + ")", invoices.toArray());
                jdbc.update("DELETE FROM payment_receipts WHERE invoice_id IN (" + marks + ")", invoices.toArray());
                jdbc.update("DELETE FROM invoice_lines WHERE invoice_id IN (" + marks + ")", invoices.toArray());
            }
        }
        if (!households.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(households.size(), "?"));
            jdbc.update("DELETE FROM payment_request_items WHERE request_id IN (SELECT id FROM payment_requests WHERE household_id IN (" + marks + "))", households.toArray());
            jdbc.update("DELETE FROM payment_receipts WHERE household_id IN (" + marks + ")", households.toArray());
            jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE allocation_id IN (SELECT id FROM payment_credit_allocations WHERE household_id IN (" + marks + "))", households.toArray());
            jdbc.update("DELETE FROM payment_credit_allocations WHERE household_id IN (" + marks + ")", households.toArray());
            jdbc.update("DELETE FROM payment_requests WHERE household_id IN (" + marks + ")", households.toArray());
            jdbc.update("DELETE FROM payment_household_locks WHERE household_id IN (" + marks + ")", households.toArray());
        }
        if (!periods.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(periods.size(), "?"));
            jdbc.update("DELETE FROM billing_submission_items WHERE submission_id IN (SELECT id FROM billing_submissions WHERE period_id IN (" + marks + "))", periods.toArray());
            jdbc.update("DELETE FROM billing_submissions WHERE period_id IN (" + marks + ")", periods.toArray());
            jdbc.update("DELETE FROM invoices WHERE period_id IN (" + marks + ")", periods.toArray());
            jdbc.update("UPDATE billing_periods SET replaces_period_id=NULL WHERE replaces_period_id IN (" + marks + ")", periods.toArray());
            jdbc.update("DELETE FROM billing_periods WHERE id IN (" + marks + ")", periods.toArray());
        }
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (SELECT id FROM users WHERE username LIKE 'qa-%')");
        if (!households.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(households.size(), "?"));
            jdbc.update("UPDATE users SET household_id=NULL WHERE household_id IN (" + marks + ")", households.toArray());
            jdbc.update("DELETE FROM households WHERE id IN (" + marks + ")", households.toArray());
        }
    }

    @AfterEach void cleanup() {
        cleanupAuxiliaryPeriods();
        for (Fixture x : List.copyOf(auxiliaryFixtures)) cleanupFixture(x);
        if (f == null) return;
        List<Long> periods = jdbc.query("SELECT period_id FROM invoices WHERE household_id=?", (r, n) -> r.getLong(1), f.household());
        jdbc.update("DELETE FROM payment_request_items WHERE request_id IN (SELECT id FROM payment_requests WHERE household_id=?)", f.household());
        jdbc.update("DELETE FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id IN (SELECT CAST(id AS CHAR) FROM payment_requests WHERE household_id=?)", f.household());
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?, ?, ?, ?)", f.resident(), f.accountant(), f.accountant2(), f.admin());
        jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE allocation_id IN (SELECT id FROM payment_credit_allocations WHERE household_id=?)", f.household());
        jdbc.update("DELETE FROM payment_credit_allocations WHERE household_id=?", f.household());
        jdbc.update("DELETE FROM payment_receipts WHERE household_id=?", f.household());
        jdbc.update("DELETE FROM payment_requests WHERE household_id=?", f.household());
        jdbc.update("DELETE FROM payment_household_locks WHERE household_id=?", f.household());
        jdbc.update("DELETE FROM invoices WHERE household_id=?", f.household());
        for (Long period : periods) jdbc.update("DELETE FROM billing_periods WHERE id=?", period);
        jdbc.update("DELETE FROM users WHERE id IN (?, ?, ?, ?)", f.resident(), f.accountant(), f.accountant2(), f.admin());
        jdbc.update("DELETE FROM households WHERE id=?", f.household());
        for (String commandKey : commandKeys) jdbc.update("DELETE FROM payment_commands WHERE idempotency_key=?", commandKey);
        commandKeys.clear();
    }

    @Test void qa01_pendingListContainsOnlyCurrentRequestsAndValidatesPageSize() throws Exception {
        Fixture expired = newFixture("EXPIRED");
        jdbc.update("UPDATE payment_requests SET expires_at=? WHERE id=?", java.sql.Timestamp.from(testInstant.get().minusSeconds(1)), expired.request().requestId());
        Fixture cancelled = newFixture("CANCELLED");
        requests.cancel(cancelled.request().requestId(), key(), cancelled.residentActor());
        var response = mvc.perform(get("/api/v1/payment-requests?page=0&size=20")
                        .with(authentication(auth(f.accountant(), "ACCOUNTANT", null))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        Map<?, ?> page = mapper.readValue(response, Map.class);
        List<?> content = (List<?>) page.get("content");
        assertEquals(1, content.size(), response);
        Map<?, ?> q = (Map<?, ?>) content.getFirst();
        assertEquals(f.request().requestId(), ((Number) q.get("requestId")).longValue());
        assertEquals("456789", q.get("amount")); assertEquals("PENDING", q.get("status"));
        assertEquals(f.household(), ((Number) q.get("householdId")).longValue());
        assertEquals("ALL", q.get("scope")); assertEquals(0, page.get("page"));
        assertEquals(20, page.get("size")); assertEquals(1L, ((Number) page.get("totalElements")).longValue());
        assertEquals(1, page.get("totalPages"));
        assertEquals(Set.of("requestId", "householdId", "householdCode", "scope", "amount", "status", "createdAt", "expiresAt", "items"), q.keySet());
        List<?> items = (List<?>) q.get("items"); assertEquals(2, items.size());
        assertEquals(List.of("56789", "400000"), items.stream().map(i -> ((Map<?, ?>) i).get("amount")).toList());
        assertTrue(items.stream().allMatch(i -> ((Map<?, ?>) i).keySet().equals(Set.of("invoiceId", "period", "amount"))));
        assertFalse(response.contains("email")); assertFalse(response.contains("fullName")); assertFalse(response.contains("resident"));
        mvc.perform(get("/api/v1/payment-requests?size=0").with(authentication(auth(f.accountant(), "ACCOUNTANT", null))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test void qa02_adminCanListButCannotDecide() throws Exception {
        mvc.perform(get("/api/v1/payment-requests").with(authentication(auth(f.admin(), "ADMIN", null))))
                .andExpect(status().isOk());
        mvc.perform(post(path("confirm")).with(authentication(auth(f.admin(), "ADMIN", null))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body(key())))
                .andExpect(status().isForbidden());
        mvc.perform(post(path("reject")).with(authentication(auth(f.admin(), "ADMIN", null))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"x\",\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isForbidden());
        assertEquals("PENDING", dbStatus(f.request().requestId()));
    }

    @Test void qa03_authenticationCsrfAndResidentRoleAreEnforced() throws Exception {
        mvc.perform(post(path("confirm")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body(key()))).andExpect(status().isUnauthorized());
        mvc.perform(post(path("confirm")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).contentType(MediaType.APPLICATION_JSON).content(body(key()))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/payment-requests").with(authentication(auth(f.resident(), "RESIDENT", f.household())))).andExpect(status().isForbidden());
        for (String action : List.of("confirm", "reject")) {
            String content = action.equals("confirm") ? body(key()) : "{\"reason\":\"x\",\"idempotencyKey\":\"" + key() + "\"}";
            mvc.perform(post(path(action)).with(authentication(auth(f.resident(), "RESIDENT", f.household))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(content)).andExpect(status().isForbidden());
        }
        assertEquals("PENDING", dbStatus(f.request().requestId())); assertEquals(0, receiptCount());
    }

    @Test void qa04_confirmationCreatesOneQrReceiptPerInvoice() {
        int count1 = receiptCount(f.p1()), count2 = receiptCount(f.p2());
        LocalDate expectedPaidOn = LocalDate.now(clock.withZone(VN));
        var result = requests.confirm(f.request().requestId(), key(), f.accountantActor());
        assertEquals("CONFIRMED", result.status()); assertEquals(2, result.receipts().size());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=? AND method='QR_SIM' AND status='POSTED'", Integer.class, f.request().requestId()));
        assertQrReceipt(f.inv1(), "400000", expectedPaidOn);
        assertQrReceipt(f.inv2(), "56789", expectedPaidOn);
        assertEquals(count1 + 1, receiptCount(f.p1())); assertEquals(count2 + 1, receiptCount(f.p2()));
        assertEquals("0", payments.summary(f.inv1()).remaining()); assertEquals("0", payments.summary(f.inv2()).remaining());
        assertEquals("CONFIRMED", dbStatus(f.request().requestId()));
        assertEquals(f.accountant(), jdbc.queryForObject("SELECT decided_by FROM payment_requests WHERE id=?", Long.class, f.request().requestId()));
        assertNotNull(jdbc.queryForObject("SELECT closed_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, f.request().requestId()));
    }

    @Test void qa05_singleInvoiceConfirmationLeavesOtherInvoiceDebt() {
        var single = requests.create(f.inv2(), key(), f.residentActor());
        var done = requests.confirm(single.requestId(), key(), f.accountantActor());
        assertEquals(1, done.receipts().size()); assertEquals(f.inv2(), done.receipts().getFirst().invoiceId());
        assertEquals("400000", payments.summary(f.inv1()).remaining());
    }

    @Test void qa06_confirmationUsesVietnamBusinessDate() {
        testInstant.set(Instant.parse("2026-12-10T18:00:00Z"));
        var done = requests.confirm(f.request().requestId(), key(), f.accountantActor());
        String paid = jdbc.queryForObject("SELECT MIN(paid_on) FROM payment_receipts WHERE payment_request_id=?", String.class, f.request().requestId());
        assertEquals("2026-12-11", paid);
        assertEquals(2, done.receipts().size());
    }

    @Test void qa07_changedDebtLeavesRequestPendingAndReturnsStale() {
        payments.receipt(f.inv1(), new BigDecimal("100000"), LocalDate.now(VN), null, key(), f.accountant());
        int before = receiptCount();
        assertEquals("STALE", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        assertEquals("PENDING", dbStatus(f.request().requestId())); assertEquals(before, receiptCount());
        assertTrue(requests.current(f.residentActor()).stale());
    }

    @Test void qa08_staleCreditAndNewAllDebtAreRejectedButSingleScopeIgnoresNewInvoice() throws Exception {
        var a = requests.create(null, key(), f.residentActor());
        payments.receipt(f.inv1(), new BigDecimal("500000"), LocalDate.now(VN), null, key(), f.accountant());
        assertEquals("STALE", assertThrows(ConflictException.class, () -> requests.confirm(a.requestId(), key(), f.accountantActor())).code());
        assertEquals("PENDING", dbStatus(a.requestId()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, a.requestId()));
        Fixture all = newFixture("ALLNEW");
        long allExtraPeriod = period(all.accountant(), uniquePeriod());
        invoice(allExtraPeriod, all.household(), "10");
        assertEquals("STALE", assertThrows(ConflictException.class, () -> requests.confirm(all.request().requestId(), key(), all.accountantActor())).code());
        assertEquals("PENDING", dbStatus(all.request().requestId()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, all.request().requestId()));
        var g = newFixture("SINGLE");
        var single = requests.create(g.inv2(), key(), g.residentActor());
        long extraPeriod = period(g.accountant(), uniquePeriod());
        long extraInvoice = invoice(extraPeriod, g.household(), "10");
        assertEquals("CONFIRMED", requests.confirm(single.requestId(), key(), g.accountantActor()).status());
        assertEquals("0", payments.summary(g.inv2()).remaining());
        assertEquals("10", payments.summary(extraInvoice).remaining());
        Fixture cancelledPeriod = newFixture("PERIODCANCEL");
        jdbc.update("UPDATE billing_periods SET status='CANCELLED' WHERE id=?", cancelledPeriod.p2());
        assertEquals("STALE", assertThrows(ConflictException.class, () -> requests.confirm(cancelledPeriod.request().requestId(), key(), cancelledPeriod.accountantActor())).code());
        assertEquals("PENDING", dbStatus(cancelledPeriod.request().requestId()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, cancelledPeriod.request().requestId()));

        Fixture cancelledEarlierPeriod = newFixture("P1LOW");
        assertTrue(cancelledEarlierPeriod.p1() < cancelledEarlierPeriod.p2());
        assertEquals("ALL", jdbc.queryForObject("SELECT scope FROM payment_requests WHERE id=?", String.class, cancelledEarlierPeriod.request().requestId()));
        jdbc.update("UPDATE billing_periods SET status='CANCELLED' WHERE id=?", cancelledEarlierPeriod.p1());
        int earlierReceiptsBefore = receiptRowCount(cancelledEarlierPeriod.household());
        int earlierP1CountBefore = receiptCount(cancelledEarlierPeriod.p1());
        int earlierP2CountBefore = receiptCount(cancelledEarlierPeriod.p2());
        int earlierAuditBefore = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id=?",
                Integer.class, Long.toString(cancelledEarlierPeriod.request().requestId()));
        String staleKey = key();
        mvc.perform(post("/api/v1/payment-requests/" + cancelledEarlierPeriod.request().requestId() + "/confirm")
                        .with(authentication(auth(cancelledEarlierPeriod.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body(staleKey)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE"));
        assertEquals("PENDING", dbStatus(cancelledEarlierPeriod.request().requestId()));
        assertNull(jdbc.queryForObject("SELECT closed_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, cancelledEarlierPeriod.request().requestId()));
        assertNull(jdbc.queryForObject("SELECT decided_by FROM payment_requests WHERE id=?", Long.class, cancelledEarlierPeriod.request().requestId()));
        assertEquals(earlierReceiptsBefore, receiptRowCount(cancelledEarlierPeriod.household()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, cancelledEarlierPeriod.request().requestId()));
        assertEquals(earlierP1CountBefore, receiptCount(cancelledEarlierPeriod.p1()));
        assertEquals(earlierP2CountBefore, receiptCount(cancelledEarlierPeriod.p2()));
        assertEquals(earlierAuditBefore, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id=?",
                Integer.class, Long.toString(cancelledEarlierPeriod.request().requestId())));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands WHERE idempotency_key=?", Integer.class, staleKey));
        assertEquals("400000", payments.summary(cancelledEarlierPeriod.inv1()).remaining());
        assertEquals("56789", payments.summary(cancelledEarlierPeriod.inv2()).remaining());
    }

    @Test void qa09_expiryBoundaryAllowsBeforeAndRejectsAtExpiry() {
        var created = jdbc.queryForObject("SELECT created_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, f.request().requestId()).toInstant();
        var before = newFixture("EXP");
        var beforeCreated = jdbc.queryForObject("SELECT created_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, before.request().requestId()).toInstant();
        testInstant.set(beforeCreated.plusSeconds(86399));
        assertEquals("CONFIRMED", requests.confirm(before.request().requestId(), key(), before.accountantActor()).status());
        testInstant.set(created.plusSeconds(86400));
        jdbc.update("UPDATE payment_requests SET expires_at=? WHERE id=?", java.sql.Timestamp.from(created.plusSeconds(86400)), f.request().requestId());
        int receiptsBefore = receiptCount(); int p1Before = receiptCount(f.p1()), p2Before = receiptCount(f.p2());
        int commandsBefore = jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands", Integer.class);
        int auditsBefore = auditCount();
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        assertEquals("PENDING", dbStatus(f.request().requestId())); assertEquals(receiptsBefore, receiptCount());
        assertEquals(p1Before, receiptCount(f.p1())); assertEquals(p2Before, receiptCount(f.p2()));
        assertEquals(commandsBefore, jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands", Integer.class));
        assertEquals(auditsBefore, auditCount());
        Fixture rejectAtExpiry = newFixture("REJECTEXP");
        var rejectCreated = jdbc.queryForObject("SELECT created_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, rejectAtExpiry.request().requestId()).toInstant();
        jdbc.update("UPDATE payment_requests SET expires_at=? WHERE id=?", java.sql.Timestamp.from(rejectCreated.plusSeconds(86400)), rejectAtExpiry.request().requestId());
        testInstant.set(rejectCreated.plusSeconds(86400));
        int receiptBefore = receiptRowCount(rejectAtExpiry.household());
        int commandBefore = jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands", Integer.class);
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class,
                () -> requests.reject(rejectAtExpiry.request().requestId(), "expired", key(), rejectAtExpiry.accountantActor())).code());
        assertEquals("PENDING", dbStatus(rejectAtExpiry.request().requestId()));
        assertEquals(receiptBefore, receiptRowCount(rejectAtExpiry.household()));
        assertEquals(commandBefore, jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands", Integer.class));
    }

    @Test void qa10_cancelledRequestIsNotPendingAndMissingRequestIsNotFound() {
        requests.cancel(f.request().requestId(), key(), f.residentActor());
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        var replacement = requests.create(null, key(), f.residentActor());
        assertEquals("PENDING", replacement.status());
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class,
                () -> requests.reject(f.request().requestId(), "old", key(), f.accountantActor())).code());
        assertEquals("PAYMENT_REQUEST_NOT_FOUND", assertThrows(vn.edu.se10.bluemoon.common.error.NotFoundException.class, () -> requests.confirm(Long.MAX_VALUE, key(), f.accountantActor())).code());
    }

    @Test void qa11_confirmationIdempotencyIsBoundToActorAndRequest() throws Exception {
        String k = key(); var first = requests.confirm(f.request().requestId(), k, f.accountantActor());
        int receipts = receiptCount(); int audits = auditCount();
        assertEquals(first, requests.confirm(f.request().requestId(), k, f.accountantActor()));
        assertEquals(receipts, receiptCount()); assertEquals(audits, auditCount());
        var other = newFixture("OTHER"); var q = requests.create(null, key(), other.residentActor());
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ConflictException.class, () -> requests.confirm(q.requestId(), k, f.accountantActor())).code());
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), k, other.accountantActor())).code());
        mvc.perform(post(path("confirm")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body("abc")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_IDEMPOTENCY_KEY"));
        mvc.perform(post(path("confirm")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body(key())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PAYMENT_REQUEST_NOT_PENDING"));
        cleanupFixture(other);
    }

    @Test void qa12_repeatedConcurrentConfirmationDoesNotCreateDuplicateReceipts() throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            for (int n = 0; n < 5; n++) {
                Fixture x = n == 0 ? f : newFixture("RACE");
                var q = n == 0 ? requests.create(null, key(), x.residentActor()) : x.request();
                int p1Before = receiptCount(x.p1()), p2Before = receiptCount(x.p2());
                var gate = new java.util.concurrent.CountDownLatch(1);
                var a = pool.submit(() -> { gate.await(); try { return requests.confirm(q.requestId(), key(), x.accountantActor()).status(); } catch (ConflictException e) { return e.code(); } });
                var b = pool.submit(() -> { gate.await(); try { return requests.confirm(q.requestId(), key(), x.accountant2Actor()).status(); } catch (ConflictException e) { return e.code(); } });
                gate.countDown();
                var results = List.of(a.get(10, java.util.concurrent.TimeUnit.SECONDS), b.get(10, java.util.concurrent.TimeUnit.SECONDS));
                assertEquals(1, results.stream().filter("CONFIRMED"::equals).count());
                assertEquals(1, results.stream().filter("PAYMENT_REQUEST_NOT_PENDING"::equals).count());
                assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, q.requestId()));
                assertEquals(p1Before + 1, receiptCount(x.p1()));
                assertEquals(p2Before + 1, receiptCount(x.p2()));
                if (x != f) cleanupFixture(x);
            }
        } finally { pool.shutdownNow(); }
    }

    @Test void qa13_receiptConstraintsRejectInvalidQrCombinations() {
        requests.confirm(f.request().requestId(), key(), f.accountantActor());
        assertConstraint("uq_receipt_request_invoice", () -> insertInvalidReceipt("QR_SIM", f.request().requestId(), f.inv1()));
        long extraPeriod = period(f.accountant(), uniquePeriod()), extraInvoice = invoice(extraPeriod, f.household(), "100");
        assertConstraint("ck_receipt_method", () -> insertInvalidReceipt("X", null, extraInvoice));
        assertConstraint("ck_receipt_method_request", () -> insertInvalidReceipt("QR_SIM", null, extraInvoice));
        assertConstraint("ck_receipt_method_request", () -> insertInvalidReceipt("CASH", f.request().requestId(), extraInvoice));
    }

    @Test void qa14_rejectRequiresReasonAndDoesNotChangeDebt() throws Exception {
        mvc.perform(post(path("reject")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"\",\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        mvc.perform(post(path("reject")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"" + "x".repeat(256) + "\",\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
        String rejectKey = key();
        mvc.perform(post(path("reject")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"reason\",\"idempotencyKey\":\"" + rejectKey + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.receipts").isEmpty());
        assertEquals("reason", jdbc.queryForObject("SELECT reject_reason FROM payment_requests WHERE id=?", String.class, f.request().requestId()));
        assertEquals("400000", payments.summary(f.inv1()).remaining()); assertEquals("56789", payments.summary(f.inv2()).remaining());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, f.request().requestId()));
        mvc.perform(post(path("confirm")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body(key())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PAYMENT_REQUEST_NOT_PENDING"));
        mvc.perform(post("/api/v1/resident/payment-requests/" + f.request().requestId() + "/cancel")
                        .with(authentication(auth(f.resident(), "RESIDENT", f.household()))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PAYMENT_REQUEST_NOT_PENDING"));
        mvc.perform(post("/api/v1/resident/payment-requests").with(authentication(auth(f.resident(), "RESIDENT", f.household()))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.amount").value("456789"));
        assertEquals("REJECTED", dbStatus(f.request().requestId()));
    }

    @Test void qa15_auditContainsDecisionActionsWithoutRejectReason() throws Exception {
        String mark = "PRIVATE-" + key();
        String confirmBody = mvc.perform(post(path("confirm")).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(body(key())))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        Fixture rejected = newFixture("AUDITREJECT");
        String rejectBody = mvc.perform(post("/api/v1/payment-requests/" + rejected.request().requestId() + "/reject")
                        .with(authentication(auth(rejected.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"" + mark + "\",\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REJECTED"))
                .andExpect(jsonPath("$.receipts").isEmpty()).andReturn().getResponse().getContentAsString();
        assertEquals(mark, jdbc.queryForObject("SELECT reject_reason FROM payment_requests WHERE id=?", String.class, rejected.request().requestId()));
        String confirmChanges = jdbc.queryForObject("SELECT changes FROM audit_log WHERE action='PAYMENT_REQUEST_CONFIRMED' AND entity_type='PaymentRequest' AND entity_id=? AND actor_user_id=?",
                String.class, Long.toString(f.request().requestId()), f.accountant());
        assertEquals(Set.of("householdId", "amount", "itemCount"), mapper.readValue(confirmChanges, Map.class).keySet());
        String rejectChanges = jdbc.queryForObject("SELECT changes FROM audit_log WHERE action='PAYMENT_REQUEST_REJECTED' AND entity_type='PaymentRequest' AND entity_id=? AND actor_user_id=?",
                String.class, Long.toString(rejected.request().requestId()), rejected.accountant());
        assertEquals(Set.of("householdId", "amount", "itemCount"), mapper.readValue(rejectChanges, Map.class).keySet());
        assertFalse(confirmChanges.contains(mark)); assertFalse(rejectChanges.contains(mark));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE changes LIKE ?", Integer.class, "%" + mark + "%"));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='RECEIPT_RECORDED' AND actor_user_id=? AND entity_type='PaymentReceipt'", Integer.class, f.accountant()));
        String listBody = mvc.perform(get("/api/v1/payment-requests").with(authentication(auth(rejected.accountant(), "ACCOUNTANT", null))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var current = requests.create(null, key(), rejected.residentActor());
        String currentBody = mvc.perform(get("/api/v1/resident/payment-requests/current")
                        .with(authentication(auth(rejected.resident(), "RESIDENT", rejected.household()))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertEquals("PENDING", current.status());
        assertFalse((confirmBody + rejectBody + listBody + currentBody).contains(mark));
        assertFalse((confirmBody + rejectBody + listBody + currentBody).contains("rejectReason"));
    }

    @Test void qa16_auditFailureRollsBackConfirmationForRetry() {
        String k = key();
        int beforeReceipts = receiptCount(); int beforeP1 = receiptCount(f.p1()), beforeP2 = receiptCount(f.p2());
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        org.mockito.Mockito.doThrow(new IllegalStateException("audit failure")).when(target)
                .record(org.mockito.ArgumentMatchers.eq(f.accountant()), org.mockito.ArgumentMatchers.eq("PAYMENT_REQUEST_CONFIRMED"),
                        org.mockito.ArgumentMatchers.eq("PaymentRequest"), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyMap());
        assertThrows(IllegalStateException.class, () -> requests.confirm(f.request().requestId(), k, f.accountantActor()));
        org.mockito.Mockito.reset(target);
        assertEquals(beforeReceipts, receiptCount()); assertEquals(beforeP1, receiptCount(f.p1())); assertEquals(beforeP2, receiptCount(f.p2()));
        assertEquals("PENDING", dbStatus(f.request().requestId()));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands WHERE idempotency_key=?", Integer.class, k));
        assertEquals("CONFIRMED", requests.confirm(f.request().requestId(), k, f.accountantActor()).status());
        assertEquals(beforeReceipts + 2, receiptCount());
        assertEquals(beforeP1 + 1, receiptCount(f.p1())); assertEquals(beforeP2 + 1, receiptCount(f.p2()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_commands WHERE idempotency_key=? AND result_json IS NOT NULL", Integer.class, k));
    }

    @Test void qa17_confirmLocksBothPeriodsBeforeWaitingForHousehold() throws Exception {
        try (Connection held = dataSource.getConnection()) {
            held.setAutoCommit(false);
            jdbc.update("INSERT IGNORE INTO payment_household_locks(household_id) VALUES (?)", f.household());
            try (var statement = held.prepareStatement("SELECT household_id FROM payment_household_locks WHERE household_id=? FOR UPDATE")) {
                statement.setLong(1, f.household()); statement.executeQuery();
            }
            var pool = java.util.concurrent.Executors.newSingleThreadExecutor();
            try {
                var decision = pool.submit(() -> requests.confirm(f.request().requestId(), key(), f.accountantActor()));
                Thread.sleep(1000);
                assertFalse(decision.isDone());
                assertLockUnavailable("SELECT id FROM billing_periods WHERE id=? FOR UPDATE NOWAIT", f.p1());
                assertLockUnavailable("SELECT id FROM billing_periods WHERE id=? FOR UPDATE NOWAIT", f.p2());
                held.commit();
                assertEquals("CONFIRMED", decision.get(10, java.util.concurrent.TimeUnit.SECONDS).status());
            } finally { pool.shutdownNow(); }
        }
    }

    @Test void qa18_periodIdsAreLockedBeforeHouseholdLock() throws Exception {
        assertTrue(f.p1() < f.p2());
        try (Connection held = dataSource.getConnection()) {
            held.setAutoCommit(false);
            try (var statement = held.prepareStatement("SELECT id FROM billing_periods WHERE id=? FOR UPDATE")) {
                statement.setLong(1, f.p1()); statement.executeQuery();
            }
            var pool = java.util.concurrent.Executors.newSingleThreadExecutor();
            try {
                var decision = pool.submit(() -> requests.confirm(f.request().requestId(), key(), f.accountantActor()));
                Thread.sleep(1000);
                assertFalse(decision.isDone());
                assertLockAvailable("SELECT id FROM billing_periods WHERE id=? FOR UPDATE NOWAIT", f.p2());
                assertLockAvailable("SELECT household_id FROM payment_household_locks WHERE household_id=? FOR UPDATE NOWAIT", f.household());
                held.commit();
                assertEquals("CONFIRMED", decision.get(10, java.util.concurrent.TimeUnit.SECONDS).status());
            } finally { pool.shutdownNow(); }
        }
    }

    @Test void qa19_confirmationAndCashReceiptSerializeWithoutOverpayment() throws Exception {
        int confirmedFirst = 0, cashFirst = 0;
        for (int n = 0; n < 10; n++) {
            Fixture x = n == 0 ? f : newFixture("CASHRACE");
            long invoiceId = n % 2 == 0 ? x.inv1() : x.inv2();
            BigDecimal amount = n % 2 == 0 ? new BigDecimal("400000") : new BigDecimal("56789");
            long iterationStart = System.nanoTime();
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var gate = new java.util.concurrent.CountDownLatch(1);
            try {
                boolean cashWins = n % 2 == 1;
                var confirm = pool.submit(() -> {
                    gate.await(); if (cashWins) Thread.sleep(100);
                    try { return requests.confirm(x.request().requestId(), key(), x.accountantActor()).status(); }
                    catch (ConflictException e) { return e.code(); }
                });
                var cash = pool.submit(() -> {
                    gate.await(); if (!cashWins) Thread.sleep(100);
                    try { payments.receipt(invoiceId, amount, LocalDate.now(VN), null, key(), x.accountant()); return "CASH"; }
                    catch (ConflictException e) { return e.code(); }
                });
                gate.countDown();
                String confirmation = confirm.get(10, java.util.concurrent.TimeUnit.SECONDS);
                assertEquals("CASH", cash.get(10, java.util.concurrent.TimeUnit.SECONDS));
                if (confirmation.equals("CONFIRMED")) {
                    confirmedFirst++;
                    assertEquals(0, jdbc.queryForObject("SELECT applied_amount FROM payment_receipts WHERE invoice_id=? AND recorded_by=? AND method='CASH' AND status='POSTED' ORDER BY id DESC LIMIT 1", BigDecimal.class, invoiceId, x.accountant()).compareTo(BigDecimal.ZERO));
                    assertEquals(0, jdbc.queryForObject("SELECT credit_amount FROM payment_receipts WHERE invoice_id=? AND recorded_by=? AND method='CASH' AND status='POSTED' ORDER BY id DESC LIMIT 1", BigDecimal.class, invoiceId, x.accountant()).compareTo(amount));
                } else {
                    assertEquals("STALE", confirmation);
                    cashFirst++;
                    assertEquals(0, jdbc.queryForObject("SELECT applied_amount FROM payment_receipts WHERE invoice_id=? AND recorded_by=? AND method='CASH' AND status='POSTED' ORDER BY id DESC LIMIT 1", BigDecimal.class, invoiceId, x.accountant()).compareTo(amount));
                    assertEquals(0, jdbc.queryForObject("SELECT credit_amount FROM payment_receipts WHERE invoice_id=? AND recorded_by=? AND method='CASH' AND status='POSTED' ORDER BY id DESC LIMIT 1", BigDecimal.class, invoiceId, x.accountant()).compareTo(BigDecimal.ZERO));
                }
                BigDecimal total = jdbc.queryForObject("SELECT total FROM invoices WHERE id=?", BigDecimal.class, invoiceId);
                BigDecimal applied = jdbc.queryForObject("SELECT COALESCE(SUM(applied_amount),0) FROM payment_receipts WHERE invoice_id=? AND status='POSTED'", BigDecimal.class, invoiceId);
                assertTrue(applied.compareTo(total) <= 0, "applied=" + applied + " total=" + total);
                assertTrue(new BigDecimal(payments.summary(invoiceId).remaining()).signum() >= 0);
                assertTrue(System.nanoTime() - iterationStart <= java.util.concurrent.TimeUnit.SECONDS.toNanos(10));
            } finally { pool.shutdownNow(); }
        }
        assertTrue(confirmedFirst > 0, "no confirm-first outcome observed");
        assertTrue(cashFirst > 0, "no cash-first outcome observed");
    }

    @Test void qa20_confirmationRacesVoidAndNewRequestWithoutDeadlock() throws Exception {
        int confirmedBeforeVoid = 0, voidBeforeConfirm = 0, confirmBeforeCreate = 0, createBeforeConfirm = 0;
        for (int n = 0; n < 10; n++) {
            Fixture x = newFixture("VOIDRACE");
            requests.cancel(x.request().requestId(), key(), x.residentActor());
            var cash = payments.receipt(x.inv1(), new BigDecimal("100000"), LocalDate.now(VN), null, key(), x.accountant());
            var q = requests.create(null, key(), x.residentActor());
            long started = System.nanoTime();
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var gate = new java.util.concurrent.CountDownLatch(1);
            try {
                boolean confirmWins = n % 2 == 0;
                var confirm = pool.submit(() -> {
                    gate.await(); if (!confirmWins) Thread.sleep(100);
                    try { return requests.confirm(q.requestId(), key(), x.accountantActor()).status(); }
                    catch (ConflictException e) { return e.code(); }
                });
                var voidReceipt = pool.submit(() -> {
                    gate.await(); if (confirmWins) Thread.sleep(100);
                    payments.voidReceipt(cash.receiptId(), "QA void", key(), x.accountant()); return "VOIDED";
                });
                gate.countDown();
                String confirmation = confirm.get(10, java.util.concurrent.TimeUnit.SECONDS);
                assertEquals("VOIDED", voidReceipt.get(10, java.util.concurrent.TimeUnit.SECONDS));
                assertTrue(List.of("CONFIRMED", "STALE").contains(confirmation));
                if (confirmation.equals("CONFIRMED")) confirmedBeforeVoid++; else voidBeforeConfirm++;
                assertEquals("VOIDED", jdbc.queryForObject("SELECT status FROM payment_receipts WHERE id=?", String.class, cash.receiptId()));
                assertEquals(confirmation.equals("CONFIRMED") ? "CONFIRMED" : "PENDING", dbStatus(q.requestId()));
                BigDecimal remaining = new BigDecimal(payments.summary(x.inv1()).remaining());
                assertEquals(0, remaining.compareTo(confirmation.equals("CONFIRMED") ? new BigDecimal("100000") : new BigDecimal("400000")));
                assertTrue(System.nanoTime() - started <= java.util.concurrent.TimeUnit.SECONDS.toNanos(10));
            } finally { pool.shutdownNow(); }
        }
        for (int n = 0; n < 10; n++) {
            Fixture x = newFixture("CREATERACE");
            long started = System.nanoTime();
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var gate = new java.util.concurrent.CountDownLatch(1);
            try {
                boolean createWins = n % 2 == 1;
                var confirm = pool.submit(() -> {
                    gate.await(); if (createWins) Thread.sleep(100);
                    try { return requests.confirm(x.request().requestId(), key(), x.accountantActor()).status(); }
                    catch (ConflictException e) { return e.code(); }
                });
                var create = pool.submit(() -> {
                    gate.await(); if (!createWins) Thread.sleep(100);
                    try { return requests.create(null, key(), x.residentActor()).status(); }
                    catch (ConflictException e) { return e.code(); }
                });
                gate.countDown();
                String confirmation = confirm.get(10, java.util.concurrent.TimeUnit.SECONDS);
                String created = create.get(10, java.util.concurrent.TimeUnit.SECONDS);
                if (confirmation.equals("CONFIRMED")) {
                    assertEquals("NOTHING_TO_PAY", created); confirmBeforeCreate++;
                } else {
                    assertEquals("PAYMENT_REQUEST_NOT_PENDING", confirmation); assertEquals("PENDING", created); createBeforeConfirm++;
                }
                assertTrue(System.nanoTime() - started <= java.util.concurrent.TimeUnit.SECONDS.toNanos(10));
            } finally { pool.shutdownNow(); }
        }
        assertTrue(confirmedBeforeVoid > 0 && voidBeforeConfirm > 0);
        assertTrue(confirmBeforeCreate > 0 && createBeforeConfirm > 0);
    }

    @Test void qa21_adminIssueRacesConfirmationAndRequestCreationFiveTimesEach() throws Exception {
        int confirmed = 0, stale = 0;
        for (int n = 0; n < 5; n++) {
            Fixture x = newFixture("ISSUECONFIRM");
            long periodId = prepareCurrentApprovalPeriod(x);
            long started = System.nanoTime();
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var gate = new java.util.concurrent.CountDownLatch(1);
            try {
                boolean issueWins = n % 2 == 1;
                var issue = pool.submit(() -> { gate.await(); if (!issueWins) Thread.sleep(100); return issueThroughApi(x, periodId); });
                var confirm = pool.submit(() -> {
                    gate.await(); if (issueWins) Thread.sleep(100);
                    try { return requests.confirm(x.request().requestId(), key(), x.accountantActor()).status(); }
                    catch (ConflictException e) { return e.code(); }
                });
                gate.countDown();
                ApiResult issueResult = issue.get(10, java.util.concurrent.TimeUnit.SECONDS);
                String confirmResult = confirm.get(10, java.util.concurrent.TimeUnit.SECONDS);
                assertEquals(200, issueResult.status(), issueResult.body());
                assertTrue(List.of("CONFIRMED", "STALE").contains(confirmResult));
                if (confirmResult.equals("CONFIRMED")) confirmed++; else stale++;
                assertTrue(System.nanoTime() - started <= java.util.concurrent.TimeUnit.SECONDS.toNanos(10));
            } finally { pool.shutdownNow(); }
            cancelCurrentPeriod(x, periodId);
        }
        for (int n = 0; n < 5; n++) {
            Fixture x = newFixture("ISSUECREATE");
            long periodId = prepareCurrentApprovalPeriod(x);
            long started = System.nanoTime();
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var gate = new java.util.concurrent.CountDownLatch(1);
            try {
                boolean createWins = n % 2 == 1;
                var issue = pool.submit(() -> { gate.await(); if (createWins) Thread.sleep(100); return issueThroughApi(x, periodId); });
                var create = pool.submit(() -> { gate.await(); if (!createWins) Thread.sleep(100); return residentCreateThroughApi(x); });
                gate.countDown();
                ApiResult issueResult = issue.get(10, java.util.concurrent.TimeUnit.SECONDS);
                ApiResult createResult = create.get(10, java.util.concurrent.TimeUnit.SECONDS);
                assertEquals(200, issueResult.status(), issueResult.body());
                assertEquals(201, createResult.status(), createResult.body());
                Map<?, ?> createdRequest = mapper.readValue(createResult.body(), Map.class);
                assertEquals("CANCELLED", dbStatus(x.request().requestId()));
                assertEquals("PENDING", dbStatus(((Number) createdRequest.get("requestId")).longValue()));
                assertTrue(System.nanoTime() - started <= java.util.concurrent.TimeUnit.SECONDS.toNanos(10));
            } finally { pool.shutdownNow(); }
            cancelCurrentPeriod(x, periodId);
        }
        assertTrue(confirmed > 0 && stale > 0, "expected both issue/confirmation outcomes");
    }

    @Test void qa22_cashAndFeeReportsKeepQrReceiptsSeparate() throws Exception {
        ReportFixtures fixtures = prepareReportFixtures();
        assertCashReport(reportBytes("/api/v1/reports/cash-receipts.xlsx?from=" + fixtures.cashDay() + "&to=" + fixtures.cashDay()), 1, "100000");
        assertCashReport(reportBytes("/api/v1/reports/cash-receipts.xlsx?from=" + fixtures.qrDay() + "&to=" + fixtures.qrDay()), 0, "0");
        assertFeeReport(f.p1(), "400000", "400000", "0");
        assertFeeReport(f.p2(), "56789", "56789", "0");
    }

    @Test void qa23_receiptHistoryIncludesMethodAndEnforcesHouseholdPrivacy() throws Exception {
        requests.cancel(f.request().requestId(), key(), f.residentActor());
        payments.receipt(f.inv1(), new BigDecimal("100000"), LocalDate.now(VN), null, key(), f.accountant());
        var q = requests.create(null, key(), f.residentActor());
        requests.confirm(q.requestId(), key(), f.accountantActor());
        String staff = mvc.perform(get("/api/v1/invoices/" + f.inv1() + "/receipts").with(authentication(auth(f.accountant(), "ACCOUNTANT", null))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertEquals(Set.of("CASH", "QR_SIM"), receiptMethods(staff));
        String resident = mvc.perform(get("/api/v1/resident/receipts").with(authentication(auth(f.resident(), "RESIDENT", f.household()))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(receiptMethods(resident).containsAll(Set.of("CASH", "QR_SIM")));
        Fixture r3 = newFixture("RESIDENT3");
        String otherResident = mvc.perform(get("/api/v1/resident/receipts").with(authentication(auth(r3.resident(), "RESIDENT", r3.household()))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(((List<?>) mapper.readValue(otherResident, Map.class).get("content")).isEmpty(), otherResident);
        assertFalse(otherResident.contains(Long.toString(f.household())));
    }

    @Test void qa24_receiptEndpointIgnoresClientMethod() throws Exception {
        mvc.perform(post("/api/v1/invoices/" + f.inv1() + "/receipts").with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"100\",\"paidOn\":\"" + LocalDate.now(VN) + "\",\"method\":\"QR_SIM\",\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isCreated());
        assertEquals("CASH", jdbc.queryForObject("SELECT method FROM payment_receipts WHERE invoice_id=?", String.class, f.inv1()));
        assertNull(jdbc.queryForObject("SELECT payment_request_id FROM payment_receipts WHERE invoice_id=?", Long.class, f.inv1()));
    }

    @Test void qa25_voidingQrKeepsDecisionAndRestoresDebt() throws Exception {
        ReportFixtures fixtures = prepareReportFixtures();
        assertCashReport(reportBytes("/api/v1/reports/cash-receipts.xlsx?from=" + fixtures.cashDay() + "&to=" + fixtures.cashDay()), 1, "100000");
        assertFeeReport(f.p1(), "400000", "400000", "0");
        long receipt = jdbc.queryForObject("SELECT id FROM payment_receipts WHERE payment_request_id=? AND invoice_id=?", Long.class, f.request().requestId(), f.inv1());
        payments.voidReceipt(receipt, "void", key(), f.accountant());
        assertEquals("CONFIRMED", dbStatus(f.request().requestId())); assertEquals("400000", payments.summary(f.inv1()).remaining());
        assertEquals("VOIDED", jdbc.queryForObject("SELECT status FROM payment_receipts WHERE id=?", String.class, receipt));
        assertCashReport(reportBytes("/api/v1/reports/cash-receipts.xlsx?from=" + fixtures.cashDay() + "&to=" + fixtures.cashDay()), 1, "100000");
        assertFeeReport(f.p1(), "400000", "0", "400000");
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        assertEquals("400000", requests.create(f.inv1(), key(), f.residentActor()).amount());
    }

    @Test void qa26_migrationFromV16PreservesOldReceiptsAndRequestStatuses() {
        String schema = "qa_v221_" + UUID.randomUUID().toString().replace("-", "");
        assertTrue(schema.startsWith("qa_"));
        try {
            migration(schema, MigrationVersion.fromVersion("16")).migrate();
            long userId, householdId, periodId, invoiceId, pendingId, cancelledId;
            JdbcTemplate sql = schemaJdbc(schema);
            sql.update("INSERT INTO users (role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'),?,'test','QA','ACTIVE',NOW(6),NOW(6))", "qa-v16-" + UUID.randomUUID());
            userId = sql.queryForObject("SELECT id FROM users WHERE username LIKE 'qa-v16-%' ORDER BY id DESC LIMIT 1", Long.class);
            String suffix = UUID.randomUUID().toString();
            sql.update("INSERT INTO households (household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES (?,?,30,'ACTIVE',NOW(6),NOW(6))", "qa-v16-" + suffix, suffix);
            householdId = sql.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, "qa-v16-" + suffix);
            sql.update("INSERT INTO billing_periods (period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES ('2098-07','2098-07-31','ISSUED',0,1,1,?,NOW(6))", userId);
            periodId = sql.queryForObject("SELECT id FROM billing_periods WHERE period='2098-07'", Long.class);
            sql.update("INSERT INTO invoices (period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) VALUES (?,?, 'QA-V16','QA-V16','2098-07-31',100,'ISSUED',NOW(6))", periodId, householdId);
            invoiceId = sql.queryForObject("SELECT id FROM invoices WHERE period_id=?", Long.class, periodId);
            sql.update("INSERT INTO payment_requests (household_id,scope,amount,status,created_by,created_at,expires_at) VALUES (?,'SINGLE',100,'PENDING',?,NOW(6),DATE_ADD(NOW(6),INTERVAL 1 DAY))", householdId, userId);
            pendingId = sql.queryForObject("SELECT id FROM payment_requests WHERE household_id=? AND status='PENDING'", Long.class, householdId);
            sql.update("INSERT INTO payment_request_items (request_id,invoice_id,amount) VALUES (?,?,100)", pendingId, invoiceId);
            sql.update("INSERT INTO payment_requests (household_id,scope,amount,status,created_by,created_at,expires_at,closed_at) VALUES (?,'SINGLE',100,'CANCELLED',?,NOW(6),DATE_ADD(NOW(6),INTERVAL 1 DAY),NOW(6))", householdId, userId);
            cancelledId = sql.queryForObject("SELECT id FROM payment_requests WHERE household_id=? AND status='CANCELLED'", Long.class, householdId);
            sql.update("INSERT INTO payment_request_items (request_id,invoice_id,amount) VALUES (?,?,100)", cancelledId, invoiceId);
            sql.update("INSERT INTO payment_receipts (invoice_id,household_id,amount,applied_amount,credit_amount,debt_after,paid_on,status,recorded_by,recorded_at) VALUES (?,?,100,100,0,0,'2098-07-01','POSTED',?,NOW(6))", invoiceId, householdId, userId);
            migration(schema, null).migrate();
            sql = schemaJdbc(schema);
            assertEquals("17", sql.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1", String.class));
            assertEquals(1, sql.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE invoice_id=? AND method='CASH' AND payment_request_id IS NULL AND amount=100 AND status='POSTED'", Integer.class, invoiceId));
            assertEquals("PENDING", sql.queryForObject("SELECT status FROM payment_requests WHERE id=?", String.class, pendingId));
            assertEquals("CANCELLED", sql.queryForObject("SELECT status FROM payment_requests WHERE id=?", String.class, cancelledId));
            assertEquals(2, sql.queryForObject("SELECT COUNT(*) FROM payment_request_items WHERE request_id IN (?,?) AND invoice_id=? AND amount=100", Integer.class, pendingId, cancelledId, invoiceId));
            assertEquals(0, sql.queryForObject("SELECT COUNT(*) FROM payment_requests WHERE id IN (?,?) AND (decided_by IS NOT NULL OR reject_reason IS NOT NULL)", Integer.class, pendingId, cancelledId));
        } catch (Exception e) {
            if (e instanceof org.opentest4j.TestAbortedException aborted) throw aborted;
            if (schemaPermissionDenied(e)) org.junit.jupiter.api.Assumptions.abort("BLOCKED QA-26: MySQL lacks CREATE DATABASE privilege: " + rootCause(e).getMessage());
            throw new AssertionError("V16 to V17 migration did not preserve existing payment data", e);
        } finally { dropSchema(schema); }
    }

    @Test void qa27_migrationDiffIsLimitedToV17AndNoFrontendChanges() throws Exception {
        var process = new ProcessBuilder("git", "diff", "8da7ebb", "--stat", "--", "backend/src/main/resources/db/migration", "frontend")
                .directory(new java.io.File("..")).redirectErrorStream(true).start();
        String diff = new String(process.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        assertEquals(0, process.waitFor(), diff);
        assertTrue(diff.contains("V17__payment_request_decisions.sql"), diff);
        assertFalse(diff.contains("frontend/"), diff);
        assertEquals(1, diff.lines().filter(line -> line.contains(".sql")).count(), diff);
    }

    @Test void qa28_cleanSchemaSupportsApplicationValidation() {
        assertEquals("PENDING", dbStatus(f.request().requestId()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_requests WHERE id=?", Integer.class, f.request().requestId()));
    }

    private String catchConfirm() {
        try { requests.confirm(f.request().requestId(), key(), f.accountantActor()); return "CONFIRMED"; }
        catch (ConflictException e) { return e.code(); }
    }
    private int receiptCount() { return jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE household_id=?", Integer.class, f.household()); }
    private int receiptCount(long period) { return jdbc.queryForObject("SELECT receipt_count FROM billing_periods WHERE id=?", Integer.class, period); }
    private int auditCount() { return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?, ?)", Integer.class, f.accountant(), f.accountant2()); }
    private String dbStatus(long id) { return jdbc.queryForObject("SELECT status FROM payment_requests WHERE id=?", String.class, id); }
    private void assertLockUnavailable(String sql, long id) throws Exception {
        try (Connection c = dataSource.getConnection()) {
            c.setAutoCommit(false);
            try (var statement = c.prepareStatement(sql)) {
                statement.setLong(1, id);
                SQLException error = assertThrows(SQLException.class, statement::executeQuery);
                assertEquals(3572, error.getErrorCode(), error.getMessage());
            } finally { c.rollback(); }
        }
    }
    private void assertLockAvailable(String sql, long id) throws Exception {
        try (Connection c = dataSource.getConnection()) {
            c.setAutoCommit(false);
            try (var statement = c.prepareStatement(sql)) {
                statement.setLong(1, id);
                statement.executeQuery().close();
            } finally { c.rollback(); }
        }
    }
    private void assertConstraint(String name, org.junit.jupiter.api.function.Executable action) {
        var error = assertThrows(RuntimeException.class, action);
        assertTrue(error.getMessage().contains(name), error.getMessage());
    }
    private void insertInvalidReceipt(String method, Long requestId, long invoiceId) {
        jdbc.update("INSERT INTO payment_receipts (invoice_id,household_id,amount,applied_amount,credit_amount,debt_after,paid_on,status,recorded_by,recorded_at,method,payment_request_id) VALUES (?,?,1,1,0,0,CURRENT_DATE,'POSTED',?,NOW(6),?,?)",
                invoiceId, f.household(), f.accountant(), method, requestId);
    }
    private String path(String action) { return "/api/v1/payment-requests/" + f.request().requestId() + "/" + action; }
    private String body(String k) { return "{\"idempotencyKey\":\"" + k + "\"}"; }
    private String key() { String value = UUID.randomUUID().toString(); commandKeys.add(value); return value; }
    private long user(String role) {
        String name = "qa-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES ((SELECT id FROM roles WHERE code=?),?,'test','QA','ACTIVE',NOW(6),NOW(6))", role, name);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, name);
    }
    private static AuthenticatedUser actor(long id, String role, Long household) {
        return new AuthenticatedUser(id, "qa", "QA", role, household, false);
    }
    private static UsernamePasswordAuthenticationToken auth(long id, String role, Long household) {
        return UsernamePasswordAuthenticationToken.authenticated(actor(id, role, household), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }
    private long period(long creator, String name) {
        jdbc.update("INSERT INTO billing_periods (period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES (?, '9999-12-31','ISSUED',0,1,0,?,NOW(6))", name, creator);
        return jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?", Long.class, name);
    }
    private static String uniquePeriod() {
        int value = java.util.concurrent.ThreadLocalRandom.current().nextInt(9000 * 12);
        return (1000 + value / 12) + "-" + String.format("%02d", 1 + value % 12);
    }
    private long invoice(long period, long household, String total) {
        jdbc.update("INSERT INTO invoices (period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) SELECT ?,id,household_code,apartment_code,'9999-12-31',?,'ISSUED',NOW(6) FROM households WHERE id=?", period, new BigDecimal(total), household);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, period, household);
    }
    private Fixture newFixture(String code) {
        // Auxiliary fixture for isolated stale/idempotency checks.
        long resident = user("RESIDENT"), accountant = user("ACCOUNTANT"), accountant2 = user("ACCOUNTANT"), admin = user("ADMIN");
        String suffix = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households (household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES (?,?,30,'ACTIVE',NOW(6),NOW(6))", code + suffix, suffix);
        long h = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, code + suffix);
        jdbc.update("UPDATE users SET household_id=? WHERE id=?", h, resident);
        long p1 = period(accountant, uniquePeriod()), p2 = period(accountant, uniquePeriod());
        long inv2 = invoice(p2, h, "56789"), inv1 = invoice(p1, h, "400000");
        var ra = actor(resident, "RESIDENT", h); var ka = actor(accountant, "ACCOUNTANT", null);
        var kb = actor(accountant2, "ACCOUNTANT", null); var aa = actor(admin, "ADMIN", null);
        var q = requests.create(null, key(), ra);
        Fixture fixture = new Fixture(resident, accountant, accountant2, admin, h, p1, p2, inv1, inv2, ra, ka, kb, aa, q);
        auxiliaryFixtures.add(fixture);
        return fixture;
    }
    private void cleanupFixture(Fixture x) {
        auxiliaryFixtures.remove(x);
        List<Long> periods = jdbc.query("SELECT period_id FROM invoices WHERE household_id=?", (r, n) -> r.getLong(1), x.household());
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?, ?, ?, ?)", x.resident(), x.accountant(), x.accountant2(), x.admin());
        jdbc.update("DELETE FROM payment_request_items WHERE request_id IN (SELECT id FROM payment_requests WHERE household_id=?)", x.household());
        jdbc.update("DELETE FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id IN (SELECT CAST(id AS CHAR) FROM payment_requests WHERE household_id=?)", x.household());
        jdbc.update("DELETE FROM payment_receipts WHERE household_id=?", x.household());
        jdbc.update("DELETE FROM payment_requests WHERE household_id=?", x.household());
        jdbc.update("DELETE FROM payment_household_locks WHERE household_id=?", x.household());
        jdbc.update("DELETE FROM invoices WHERE household_id=?", x.household());
        for (Long period : periods) jdbc.update("DELETE FROM billing_periods WHERE id=?", period);
        jdbc.update("DELETE FROM billing_periods WHERE id IN (?, ?) AND id NOT IN (SELECT period_id FROM invoices)", x.p1(), x.p2());
        jdbc.update("DELETE FROM users WHERE id IN (?, ?, ?, ?)", x.resident(), x.accountant(), x.accountant2(), x.admin());
        jdbc.update("DELETE FROM households WHERE id=?", x.household());
    }

    private void assertQrReceipt(long invoiceId, String amount, LocalDate paidOn) {
        Map<String, Object> receipt = jdbc.queryForMap("SELECT amount,applied_amount,credit_amount,debt_after,paid_on,method,payment_request_id,recorded_by,late_reason,status FROM payment_receipts WHERE payment_request_id=? AND invoice_id=?", f.request().requestId(), invoiceId);
        assertEquals(new BigDecimal(amount), receipt.get("amount"));
        assertEquals(new BigDecimal(amount), receipt.get("applied_amount"));
        assertEquals(BigDecimal.ZERO, receipt.get("credit_amount")); assertEquals(BigDecimal.ZERO, receipt.get("debt_after"));
        assertEquals(paidOn, ((java.sql.Date) receipt.get("paid_on")).toLocalDate());
        assertEquals("QR_SIM", receipt.get("method")); assertEquals(f.request().requestId(), ((Number) receipt.get("payment_request_id")).longValue());
        assertEquals(f.accountant(), ((Number) receipt.get("recorded_by")).longValue());
        assertNull(receipt.get("late_reason")); assertEquals("POSTED", receipt.get("status"));
    }

    private int receiptRowCount(long householdId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE household_id=?", Integer.class, householdId);
    }

    private ReportFixtures prepareReportFixtures() {
        LocalDate cashDay = LocalDate.now(clock.withZone(VN));
        Fixture cash = newFixture("CASHREPORT");
        var cashReceipt = payments.receipt(cash.inv1(), new BigDecimal("100000"), cashDay, null, key(), cash.accountant());
        requests.confirm(f.request().requestId(), key(), f.accountantActor());
        testInstant.set(testInstant.get().plusSeconds(86400));
        Fixture qrOnly = newFixture("QRREPORT");
        requests.confirm(qrOnly.request().requestId(), key(), qrOnly.accountantActor());
        LocalDate qrDay = LocalDate.now(clock.withZone(VN));
        assertNotEquals(cashDay, qrDay);
        return new ReportFixtures(cash, qrOnly, cashDay, qrDay, cashReceipt.receiptId());
    }

    private byte[] reportBytes(String path) throws Exception {
        return mvc.perform(get(path).with(authentication(auth(f.accountant(), "ACCOUNTANT", null))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
    }

    private void assertCashReport(byte[] bytes, int receiptRows, String total) throws Exception {
        try (XSSFWorkbook workbook = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            var summary = workbook.getSheet("TongHop");
            assertEquals(Integer.toString(receiptRows), summary.getRow(8).getCell(3).getStringCellValue());
            assertEquals(total, summary.getRow(8).getCell(4).getStringCellValue());
            assertEquals(receiptRows, workbook.getSheet("PhieuThu").getLastRowNum());
            if (receiptRows > 0) assertEquals(total, workbook.getSheet("PhieuThu").getRow(1).getCell(5).getStringCellValue());
        }
    }

    private void assertFeeReport(long periodId, String total, String paid, String remaining) throws Exception {
        String period = jdbc.queryForObject("SELECT period FROM billing_periods WHERE id=?", String.class, periodId);
        try (XSSFWorkbook workbook = new XSSFWorkbook(new ByteArrayInputStream(reportBytes("/api/v1/reports/fee-collection.xlsx?period=" + period)))) {
            var summary = workbook.getSheet("TongHop");
            assertEquals("1", summary.getRow(8).getCell(2).getStringCellValue());
            assertEquals(total, summary.getRow(8).getCell(3).getStringCellValue());
            assertEquals(paid, summary.getRow(8).getCell(4).getStringCellValue());
            assertEquals(remaining, summary.getRow(8).getCell(5).getStringCellValue());
            assertEquals(1, workbook.getSheet("HoaDon").getLastRowNum());
            assertEquals(total, workbook.getSheet("HoaDon").getRow(1).getCell(4).getStringCellValue());
            assertEquals(paid, workbook.getSheet("HoaDon").getRow(1).getCell(5).getStringCellValue());
            assertEquals(remaining, workbook.getSheet("HoaDon").getRow(1).getCell(6).getStringCellValue());
        }
    }

    private Set<String> receiptMethods(String json) throws Exception {
        Map<?, ?> page = mapper.readValue(json, Map.class);
        return ((List<?>) page.get("content")).stream().map(row -> (String) ((Map<?, ?>) row).get("method"))
                .collect(java.util.stream.Collectors.toSet());
    }

    private long prepareCurrentApprovalPeriod(Fixture x) {
        LocalDate today = LocalDate.now(clock.withZone(VN));
        YearMonth month = YearMonth.from(today);
        String period = month.toString();
        LocalDate from = month.atDay(1);
        jdbc.update("INSERT IGNORE INTO fee_rates (fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,10000,?,?,NOW(6) FROM fee_types WHERE code='MANAGEMENT_FEE'", from, x.accountant());
        jdbc.update("INSERT IGNORE INTO fee_rates (fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,30000,?,?,NOW(6) FROM fee_types WHERE code='WASTE_FEE'", from, x.accountant());
        auxiliaryRateActors.add(x.accountant());
        var draft = billing.create(period, month.atEndOfMonth(), x.accountant());
        auxiliaryPeriods.add(draft.getId());
        jdbc.update("INSERT IGNORE INTO fee_import_services(period,fee_type_id,mode,row_count,updated_by,updated_at) SELECT ?,id,'NOT_COLLECTED',0,?,NOW(6) FROM fee_types WHERE code IN ('ELECTRICITY_FEE','WATER_FEE','INTERNET_FEE')", period, x.accountant());
        var submitted = billing.submit(draft.getId(), draft.getVersion(), x.accountant());
        assertEquals("PENDING_APPROVAL", submitted.getStatus());
        return draft.getId();
    }

    private ApiResult issueThroughApi(Fixture x, long periodId) throws Exception {
        long version = jdbc.queryForObject("SELECT version FROM billing_periods WHERE id=?", Long.class, periodId);
        long revision = jdbc.queryForObject("SELECT revision FROM billing_periods WHERE id=?", Long.class, periodId);
        var response = mvc.perform(post("/api/v1/billing-periods/" + periodId + "/issue")
                        .with(authentication(auth(x.admin(), "ADMIN", null))).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"version\":" + version + ",\"revision\":" + revision + "}"))
                .andReturn().getResponse();
        return new ApiResult(response.getStatus(), response.getContentAsString());
    }

    private ApiResult residentCreateThroughApi(Fixture x) throws Exception {
        var response = mvc.perform(post("/api/v1/resident/payment-requests")
                        .with(authentication(auth(x.resident(), "RESIDENT", x.household()))).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idempotencyKey\":\"" + key() + "\"}"))
                .andReturn().getResponse();
        return new ApiResult(response.getStatus(), response.getContentAsString());
    }

    private void cancelCurrentPeriod(Fixture x, long periodId) {
        long version = jdbc.queryForObject("SELECT version FROM billing_periods WHERE id=?", Long.class, periodId);
        billing.cancel(periodId, version, "QA cleanup", x.accountant());
        deleteCurrentPeriodData(periodId);
    }

    private void deleteCurrentPeriodData(long periodId) {
        String period = jdbc.queryForObject("SELECT period FROM billing_periods WHERE id=?", String.class, periodId);
        jdbc.update("DELETE FROM payment_request_items WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id=?)", periodId);
        jdbc.update("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id=?)", periodId);
        jdbc.update("DELETE FROM invoices WHERE period_id=?", periodId);
        jdbc.update("DELETE FROM billing_submission_items WHERE submission_id IN (SELECT id FROM billing_submissions WHERE period_id=?)", periodId);
        jdbc.update("DELETE FROM billing_submissions WHERE period_id=?", periodId);
        jdbc.update("DELETE FROM audit_log WHERE entity_type='BillingPeriod' AND entity_id=?", Long.toString(periodId));
        jdbc.update("UPDATE billing_periods SET replaces_period_id=NULL WHERE replaces_period_id=?", periodId);
        jdbc.update("DELETE FROM billing_periods WHERE id=?", periodId);
        auxiliaryPeriods.remove(periodId);
    }

    private void cleanupAuxiliaryPeriods() {
        Set<Long> rateActors = new java.util.HashSet<>();
        rateActors.addAll(auxiliaryRateActors);
        boolean hadPeriods = !auxiliaryPeriods.isEmpty() || !auxiliaryRateActors.isEmpty();
        for (long periodId : auxiliaryPeriods.stream().sorted(java.util.Comparator.reverseOrder()).toList()) {
            String period = jdbc.queryForObject("SELECT period FROM billing_periods WHERE id=?", String.class, periodId);
            Long actorId = jdbc.queryForObject("SELECT created_by FROM billing_periods WHERE id=?", Long.class, periodId);
            rateActors.add(actorId);
            jdbc.update("DELETE FROM payment_request_items WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id=?)", periodId);
            jdbc.update("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id=?)", periodId);
            jdbc.update("DELETE FROM invoices WHERE period_id=?", periodId);
            jdbc.update("DELETE FROM billing_submission_items WHERE submission_id IN (SELECT id FROM billing_submissions WHERE period_id=?)", periodId);
            jdbc.update("DELETE FROM billing_submissions WHERE period_id=?", periodId);
            jdbc.update("DELETE FROM audit_log WHERE entity_type='BillingPeriod' AND entity_id=?", Long.toString(periodId));
            jdbc.update("DELETE FROM billing_periods WHERE id=?", periodId);
            auxiliaryPeriods.remove(periodId);
        }
        if (!auxiliaryPeriods.isEmpty()) throw new AssertionError("unremoved QA billing periods: " + auxiliaryPeriods);
        if (hadPeriods) {
            String period = YearMonth.from(LocalDate.now(clock.withZone(VN))).toString();
            jdbc.update("DELETE FROM fee_import_amounts WHERE period=?", period);
            jdbc.update("DELETE FROM fee_import_services WHERE period=?", period);
            for (Long actor : rateActors) jdbc.update("DELETE FROM fee_rates WHERE created_by=? AND effective_from=?", actor, LocalDate.parse(period + "-01"));
        }
        auxiliaryRateActors.clear();
    }

    private Flyway migration(String schema, MigrationVersion target) {
        var configuration = Flyway.configure().dataSource(baseDataSource()).schemas(schema).defaultSchema(schema)
                .createSchemas(true).locations("classpath:db/migration");
        if (target != null) configuration.target(target);
        return configuration.load();
    }

    private JdbcTemplate schemaJdbc(String schema) { return new JdbcTemplate(schemaDataSource(schema)); }

    private DriverManagerDataSource baseDataSource() {
        try (Connection connection = dataSource.getConnection()) {
            HikariDataSource hikari = dataSource.unwrap(HikariDataSource.class);
            DriverManagerDataSource isolated = new DriverManagerDataSource();
            isolated.setUrl(connection.getMetaData().getURL()); isolated.setUsername(hikari.getUsername()); isolated.setPassword(hikari.getPassword());
            return isolated;
        } catch (SQLException e) { throw new IllegalStateException("cannot derive isolated QA datasource URL", e); }
    }

    private DriverManagerDataSource schemaDataSource(String schema) {
        try (Connection connection = baseDataSource().getConnection()) {
            DriverManagerDataSource base = baseDataSource();
            String catalog = connection.getCatalog();
            String baseUrl = base.getUrl();
            String prefix = "/" + catalog;
            int catalogAt = baseUrl.indexOf(prefix);
            if (catalogAt < 0) throw new IllegalStateException("base QA URL has no default schema");
            DriverManagerDataSource isolated = new DriverManagerDataSource();
            isolated.setUrl(baseUrl.substring(0, catalogAt) + "/" + schema + baseUrl.substring(catalogAt + prefix.length()));
            HikariDataSource hikari = dataSource.unwrap(HikariDataSource.class);
            isolated.setUsername(hikari.getUsername()); isolated.setPassword(hikari.getPassword());
            return isolated;
        } catch (SQLException e) { throw new IllegalStateException("cannot derive isolated QA schema URL", e); }
    }

    private void dropSchema(String schema) {
        try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement()) {
            statement.execute("DROP DATABASE IF EXISTS " + schema);
        } catch (Exception e) {
            if (schemaPermissionDenied(e)) return;
            throw new AssertionError("temporary QA schema cleanup failed", e);
        }
    }

    private boolean schemaPermissionDenied(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof SQLException sql && (sql.getErrorCode() == 1044 || sql.getErrorCode() == 1045 || sql.getErrorCode() == 1142)) return true;
            if (cause.getMessage() != null && cause.getMessage().toLowerCase().contains("access denied")
                    && cause.getMessage().toLowerCase().contains("database")) return true;
        }
        return false;
    }

    private Throwable rootCause(Throwable failure) {
        Throwable cause = failure;
        while (cause.getCause() != null) cause = cause.getCause();
        return cause;
    }
}
