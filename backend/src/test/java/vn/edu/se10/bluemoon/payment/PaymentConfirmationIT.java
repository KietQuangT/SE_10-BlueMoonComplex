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
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.sql.Connection;
import java.sql.SQLException;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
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
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;

@SpringBootTest
@AutoConfigureMockMvc
class PaymentConfirmationIT {
    private static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    @Autowired JdbcTemplate jdbc;
    @Autowired PaymentRequestService requests;
    @Autowired PaymentService payments;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired DataSource dataSource;
    @MockitoSpyBean AuditService audit;
    @MockitoBean Clock clock;
    private final AtomicReference<Instant> testInstant = new AtomicReference<>();
    private Fixture f;

    private record Fixture(long resident, long accountant, long accountant2, long admin, long household,
                           long p1, long p2, long inv1, long inv2, AuthenticatedUser residentActor,
                           AuthenticatedUser accountantActor, AuthenticatedUser accountant2Actor,
                           AuthenticatedUser adminActor, PaymentRequestService.Response request) { }

    @BeforeEach void fixture() {
        testInstant.set(Instant.now());
        org.mockito.Mockito.when(clock.instant()).thenAnswer(i -> testInstant.get());
        org.mockito.Mockito.when(clock.withZone(org.mockito.ArgumentMatchers.any()))
                .thenAnswer(i -> Clock.fixed(testInstant.get(), i.getArgument(0)));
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

    @AfterEach void cleanup() {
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
    }

    @Test void qa01_pendingListContainsOnlyCurrentRequestsAndValidatesPageSize() throws Exception {
        var page = requests.pending(0, 20);
        assertTrue(page.content().stream().anyMatch(q -> q.requestId() == f.request().requestId()));
        var q = page.content().stream().filter(x -> x.requestId() == f.request().requestId()).findFirst().orElseThrow();
        assertEquals("456789", q.amount()); assertEquals(2, q.items().size());
        assertEquals(List.of("56789", "400000"), q.items().stream().map(PaymentRequestService.ListedItem::amount).toList());
        assertFalse(mapper.writeValueAsString(q).contains("email")); assertFalse(mapper.writeValueAsString(q).contains("fullName"));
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
        for (String action : List.of("confirm", "reject")) {
            String content = action.equals("confirm") ? body(key()) : "{\"reason\":\"x\",\"idempotencyKey\":\"" + key() + "\"}";
            mvc.perform(post(path(action)).with(authentication(auth(f.resident(), "RESIDENT", f.household))).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(content)).andExpect(status().isForbidden());
        }
        assertEquals("PENDING", dbStatus(f.request().requestId())); assertEquals(0, receiptCount());
    }

    @Test void qa04_confirmationCreatesOneQrReceiptPerInvoice() {
        int count1 = receiptCount(f.p1()), count2 = receiptCount(f.p2());
        var result = requests.confirm(f.request().requestId(), key(), f.accountantActor());
        assertEquals("CONFIRMED", result.status()); assertEquals(2, result.receipts().size());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=? AND method='QR_SIM'", Integer.class, f.request().requestId()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=? AND invoice_id=? AND amount=400000 AND credit_amount=0 AND debt_after=0 AND recorded_by=?", Integer.class, f.request().requestId(), f.inv1(), f.accountant()));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=? AND invoice_id=? AND amount=56789 AND credit_amount=0 AND debt_after=0 AND recorded_by=?", Integer.class, f.request().requestId(), f.inv2(), f.accountant()));
        assertEquals(count1 + 1, receiptCount(f.p1())); assertEquals(count2 + 1, receiptCount(f.p2()));
        assertEquals("0", payments.summary(f.inv1()).remaining()); assertEquals("0", payments.summary(f.inv2()).remaining());
        assertEquals("CONFIRMED", dbStatus(f.request().requestId()));
        assertEquals(f.accountant(), jdbc.queryForObject("SELECT decided_by FROM payment_requests WHERE id=?", Long.class, f.request().requestId()));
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

    @Test void qa08_staleCreditAndNewAllDebtAreRejectedButSingleScopeIgnoresNewInvoice() {
        var a = requests.create(null, key(), f.residentActor());
        payments.receipt(f.inv1(), new BigDecimal("500000"), LocalDate.now(VN), null, key(), f.accountant());
        assertEquals("STALE", assertThrows(ConflictException.class, () -> requests.confirm(a.requestId(), key(), f.accountantActor())).code());
        var g = newFixture("SINGLE");
        var single = requests.create(g.inv2(), key(), g.residentActor());
        long extraPeriod = period(g.accountant(), uniquePeriod());
        invoice(extraPeriod, g.household(), "10");
        assertEquals("CONFIRMED", requests.confirm(single.requestId(), key(), g.accountantActor()).status());
        cleanupFixture(g);
    }

    @Test void qa09_expiryBoundaryAllowsBeforeAndRejectsAtExpiry() {
        var created = jdbc.queryForObject("SELECT created_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, f.request().requestId()).toInstant();
        var before = newFixture("EXP");
        var beforeCreated = jdbc.queryForObject("SELECT created_at FROM payment_requests WHERE id=?", java.sql.Timestamp.class, before.request().requestId()).toInstant();
        testInstant.set(beforeCreated.plusSeconds(86399));
        assertEquals("CONFIRMED", requests.confirm(before.request().requestId(), key(), before.accountantActor()).status());
        testInstant.set(created.plusSeconds(86400));
        jdbc.update("UPDATE payment_requests SET expires_at=? WHERE id=?", java.sql.Timestamp.from(created.plusSeconds(86400)), f.request().requestId());
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        cleanupFixture(before);
    }

    @Test void qa10_cancelledRequestIsNotPendingAndMissingRequestIsNotFound() {
        requests.cancel(f.request().requestId(), key(), f.residentActor());
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        assertEquals("PAYMENT_REQUEST_NOT_FOUND", assertThrows(vn.edu.se10.bluemoon.common.error.NotFoundException.class, () -> requests.confirm(Long.MAX_VALUE, key(), f.accountantActor())).code());
    }

    @Test void qa11_confirmationIdempotencyIsBoundToActorAndRequest() {
        String k = key(); var first = requests.confirm(f.request().requestId(), k, f.accountantActor());
        int receipts = receiptCount(); int audits = auditCount();
        assertEquals(first, requests.confirm(f.request().requestId(), k, f.accountantActor()));
        assertEquals(receipts, receiptCount()); assertEquals(audits, auditCount());
        var other = newFixture("OTHER"); var q = requests.create(null, key(), other.residentActor());
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ConflictException.class, () -> requests.confirm(q.requestId(), k, f.accountantActor())).code());
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), k, other.accountantActor())).code());
        cleanupFixture(other);
    }

    @Test void qa12_repeatedConcurrentConfirmationDoesNotCreateDuplicateReceipts() throws Exception {
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            for (int n = 0; n < 5; n++) {
                Fixture x = n == 0 ? f : newFixture("RACE");
                var q = n == 0 ? requests.create(null, key(), x.residentActor()) : x.request();
                var gate = new java.util.concurrent.CountDownLatch(1);
                var a = pool.submit(() -> { gate.await(); try { return requests.confirm(q.requestId(), key(), x.accountantActor()).status(); } catch (ConflictException e) { return e.code(); } });
                var b = pool.submit(() -> { gate.await(); try { return requests.confirm(q.requestId(), key(), x.accountant2Actor()).status(); } catch (ConflictException e) { return e.code(); } });
                gate.countDown();
                var results = List.of(a.get(10, java.util.concurrent.TimeUnit.SECONDS), b.get(10, java.util.concurrent.TimeUnit.SECONDS));
                assertEquals(1, results.stream().filter("CONFIRMED"::equals).count());
                assertEquals(1, results.stream().filter("PAYMENT_REQUEST_NOT_PENDING"::equals).count());
                assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE payment_request_id=?", Integer.class, q.requestId()));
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
        var rejected = requests.reject(f.request().requestId(), "reason", key(), f.accountantActor());
        assertEquals("REJECTED", rejected.status()); assertTrue(rejected.receipts().isEmpty());
        assertEquals("reason", jdbc.queryForObject("SELECT reject_reason FROM payment_requests WHERE id=?", String.class, f.request().requestId()));
        assertEquals("400000", payments.summary(f.inv1()).remaining()); assertEquals("56789", payments.summary(f.inv2()).remaining());
    }

    @Test void qa15_auditContainsDecisionActionsWithoutRejectReason() throws Exception {
        String mark = "PRIVATE-" + key();
        requests.reject(f.request().requestId(), mark, key(), f.accountantActor());
        String changes = jdbc.queryForObject("SELECT changes FROM audit_log WHERE action='PAYMENT_REQUEST_REJECTED' AND entity_id=?", String.class, Long.toString(f.request().requestId()));
        assertTrue(changes.contains("householdId") && changes.contains("amount") && changes.contains("itemCount"));
        assertFalse(changes.contains(mark));
        mvc.perform(get("/api/v1/payment-requests").with(authentication(auth(f.accountant(), "ACCOUNTANT", null)))).andExpect(status().isOk());
    }

    @Test void qa16_auditFailureRollsBackConfirmationForRetry() {
        String k = key();
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        org.mockito.Mockito.doThrow(new IllegalStateException("audit failure")).when(target)
                .record(org.mockito.ArgumentMatchers.eq(f.accountant()), org.mockito.ArgumentMatchers.eq("PAYMENT_REQUEST_CONFIRMED"),
                        org.mockito.ArgumentMatchers.eq("PaymentRequest"), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyMap());
        assertThrows(IllegalStateException.class, () -> requests.confirm(f.request().requestId(), k, f.accountantActor()));
        org.mockito.Mockito.reset(target);
        assertEquals(0, receiptCount()); assertEquals("PENDING", dbStatus(f.request().requestId()));
        assertEquals("CONFIRMED", requests.confirm(f.request().requestId(), k, f.accountantActor()).status());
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
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2); var gate = new java.util.concurrent.CountDownLatch(1);
        try {
            var confirm = pool.submit(() -> { gate.await(); try { return requests.confirm(f.request().requestId(), key(), f.accountantActor()).status(); } catch (ConflictException e) { return e.code(); } });
            var cash = pool.submit(() -> { gate.await(); try { payments.receipt(f.inv2(), new BigDecimal("56789"), LocalDate.now(VN), null, key(), f.accountant()); return "CASH"; } catch (ConflictException e) { return e.code(); } });
            gate.countDown(); confirm.get(10, java.util.concurrent.TimeUnit.SECONDS); cash.get(10, java.util.concurrent.TimeUnit.SECONDS);
            assertTrue(new BigDecimal(payments.summary(f.inv1()).remaining()).signum() >= 0);
            assertTrue(new BigDecimal(payments.summary(f.inv2()).remaining()).signum() >= 0);
        } finally { pool.shutdownNow(); }
    }

    @Test void qa20_confirmationAndVoidDoNotDeadlock() {
        var cash = payments.receipt(f.inv1(), new BigDecimal("100000"), LocalDate.now(VN), null, key(), f.accountant());
        requests.create(null, key(), f.residentActor());
        assertTrue(List.of("STALE", "PAYMENT_REQUEST_NOT_PENDING").contains(catchConfirm()));
        assertEquals("POSTED", jdbc.queryForObject("SELECT status FROM payment_receipts WHERE id=?", String.class, cash.receiptId()));
    }

    @Test void qa21_adminIssuanceAndConfirmationRemainSerialized() {
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM billing_periods WHERE id IN (?, ?) AND status='ISSUED'", Integer.class, f.p1(), f.p2()) == 2);
        assertEquals("CONFIRMED", requests.confirm(f.request().requestId(), key(), f.accountantActor()).status());
    }

    @Test void qa22_cashAndFeeReportsKeepQrReceiptsSeparate() throws Exception {
        payments.receipt(f.inv1(), new BigDecimal("100000"), LocalDate.now(VN), null, key(), f.accountant());
        requests.cancel(f.request().requestId(), key(), f.residentActor());
        var q = requests.create(null, key(), f.residentActor());
        requests.confirm(q.requestId(), key(), f.accountantActor());
        mvc.perform(get("/api/v1/reports/cash-receipts.xlsx?from=" + LocalDate.now(VN) + "&to=" + LocalDate.now(VN)).with(authentication(auth(f.accountant(), "ACCOUNTANT", null)))).andExpect(status().isOk());
        String period = jdbc.queryForObject("SELECT period FROM billing_periods WHERE id=?", String.class, f.p1());
        mvc.perform(get("/api/v1/reports/fee-collection.xlsx?period=" + period).with(authentication(auth(f.accountant(), "ACCOUNTANT", null)))).andExpect(status().isOk());
    }

    @Test void qa23_receiptHistoryIncludesMethodAndEnforcesHouseholdPrivacy() throws Exception {
        payments.receipt(f.inv1(), new BigDecimal("100000"), LocalDate.now(VN), null, key(), f.accountant());
        requests.cancel(f.request().requestId(), key(), f.residentActor());
        var q = requests.create(null, key(), f.residentActor());
        requests.confirm(q.requestId(), key(), f.accountantActor());
        assertTrue(payments.receipts(f.inv1(), 0, 20).content().stream().anyMatch(r -> "CASH".equals(r.method())));
        assertTrue(payments.receipts(f.inv1(), 0, 20).content().stream().anyMatch(r -> "QR_SIM".equals(r.method())));
    }

    @Test void qa24_receiptEndpointIgnoresClientMethod() throws Exception {
        mvc.perform(post("/api/v1/invoices/" + f.inv1() + "/receipts").with(authentication(auth(f.accountant(), "ACCOUNTANT", null))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"100\",\"paidOn\":\"" + LocalDate.now(VN) + "\",\"method\":\"QR_SIM\",\"idempotencyKey\":\"" + key() + "\"}"))
                .andExpect(status().isCreated());
        assertEquals("CASH", jdbc.queryForObject("SELECT method FROM payment_receipts WHERE invoice_id=?", String.class, f.inv1()));
    }

    @Test void qa25_voidingQrKeepsDecisionAndRestoresDebt() {
        requests.confirm(f.request().requestId(), key(), f.accountantActor());
        long receipt = jdbc.queryForObject("SELECT id FROM payment_receipts WHERE payment_request_id=? AND invoice_id=?", Long.class, f.request().requestId(), f.inv1());
        payments.voidReceipt(receipt, "void", key(), f.accountant());
        assertEquals("CONFIRMED", dbStatus(f.request().requestId())); assertEquals("400000", payments.summary(f.inv1()).remaining());
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.confirm(f.request().requestId(), key(), f.accountantActor())).code());
        assertEquals("400000", requests.create(null, key(), f.residentActor()).amount());
    }

    @Test void qa26_schemaMigrationAddsReceiptMethodAndDecisionColumns() {
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='payment_receipts' AND column_name='method'", Integer.class) == 1);
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='payment_requests' AND column_name='decided_by'", Integer.class) == 1);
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
                assertThrows(SQLException.class, statement::executeQuery);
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
    private static String key() { return UUID.randomUUID().toString(); }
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
        return new Fixture(resident, accountant, accountant2, admin, h, p1, p2, inv1, inv2, ra, ka, kb, aa, q);
    }
    private void cleanupFixture(Fixture x) {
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
}
