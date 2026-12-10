package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.PaymentService;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PaymentRequestIT {
    private int qaPeriod;
    @Autowired JdbcTemplate jdbc;
    @Autowired PaymentRequestService requests;
    @Autowired PaymentService payments;
    @Autowired MockMvc mvc;
    @Autowired Flyway flyway;
    @MockitoSpyBean AuditService audit;
    @MockitoBean Clock clock;
    private final AtomicReference<Instant> testInstant = new AtomicReference<>();

    @BeforeEach void setClock() {
        testInstant.set(Instant.now());
        org.mockito.Mockito.when(clock.instant()).thenAnswer(i -> testInstant.get());
        org.mockito.Mockito.when(clock.withZone(org.mockito.ArgumentMatchers.any()))
                .thenAnswer(i -> Clock.fixed(testInstant.get(), i.getArgument(0)));
    }

    @Test void createsAndReplaysHouseholdDebtRequestThenCancels() {
        long accountant = user("ACCOUNTANT");
        long resident = user("RESIDENT");
        long household = household();
        jdbc.update("UPDATE users SET household_id=? WHERE id=?", household, resident);
        long invoice = invoice(accountant, household, "9988-01");
        var actor = new AuthenticatedUser(resident,"resident","Resident","RESIDENT",household,false);
        String key = UUID.randomUUID().toString();

        var created = requests.create(null,key,actor);
        assertEquals("PENDING",created.status());
        assertEquals("400000",created.amount());
        assertEquals("MOPHONG-000000",created.accountNumber());
        assertEquals("MÔ PHỎNG",created.notice());
        assertTrue(created.qrPayload().contains("\"amount\":\"400000\""));
        assertEquals(invoice,created.items().getFirst().invoiceId());
        assertEquals(created,requests.create(null,key,actor));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM payment_requests",Integer.class));
        var cancelled = requests.cancel(created.requestId(),UUID.randomUUID().toString(),actor);
        assertEquals("CANCELLED",cancelled.status());
        assertThrows(RuntimeException.class,()->requests.current(actor));
    }

    @Test void QA01_totalDebtRequestHasMockQrAndTwentyFourHourExpiry() {
        var f = fixture("H1");
        var r = requests.create(null, key(), f.actor);
        assertEquals("456789", r.amount()); assertEquals(2, r.items().size());
        assertEquals(f.householdCode, r.householdCode()); assertEquals("MOPHONG-000000", r.accountNumber());
        assertEquals("MÔ PHỎNG", r.notice()); assertEquals("PENDING", r.status());
        assertTrue(r.qrPayload().contains("\"account\":\"MOPHONG-000000\""));
        assertTrue(r.qrPayload().contains("\"amount\":\"456789\""));
        assertTrue(r.qrPayload().contains("\"householdCode\":\"" + f.householdCode + "\""));
        assertTrue(r.qrPayload().contains("\"requestId\":" + r.requestId()));
        assertEquals(86400, java.time.Duration.between(java.time.Instant.parse(r.createdAt()), java.time.Instant.parse(r.expiresAt())).toSeconds());
    }

    @Test void QA02_singleInvoiceRequestHasOnlyThatDebt() {
        var f = fixture(); var r = requests.create(f.invoice2, key(), f.actor);
        assertEquals("56789", r.amount()); assertEquals(1, r.items().size());
        assertEquals(f.invoice2, r.items().getFirst().invoiceId());
    }

    @Test void QA03_totalDebtExcludesPaidCancelledVoidedAndVoluntaryRows() {
        var f = fixture();
        payments.receipt(f.invoice1, new BigDecimal("100000"), LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        long paid = invoice(f.accountant, f.household, "paid-" + key(), 10);
        payments.receipt(paid, BigDecimal.TEN, LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        long voided = invoice(f.accountant, f.household, "voided-" + key(), 10);
        long receipt = payments.receipt(voided, BigDecimal.TEN, LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant).receiptId();
        payments.voidReceipt(receipt, "QA", key(), f.accountant);
        jdbc.update("UPDATE invoices SET status='CANCELLED' WHERE id=?", voided);
        long cancelled = invoice(f.accountant, f.household, "cancel-" + key(), 10);
        jdbc.update("UPDATE invoices SET status='CANCELLED' WHERE id=?", cancelled);
        String campaignName = "QA-" + key();
        jdbc.update("INSERT INTO voluntary_campaigns (name,opens_on,closes_on,status,created_by,created_at) VALUES (?, CURRENT_DATE, CURRENT_DATE, 'PUBLISHED', ?, NOW(6))", campaignName, f.accountant);
        long campaign = jdbc.queryForObject("SELECT id FROM voluntary_campaigns WHERE name=?", Long.class, campaignName);
        jdbc.update("INSERT INTO residents (household_id,full_name,residency_status,created_at,updated_at) VALUES (?, 'QA Resident', 'ACTIVE', NOW(6), NOW(6))", f.household);
        long resident = jdbc.queryForObject("SELECT id FROM residents WHERE household_id=? ORDER BY id DESC LIMIT 1", Long.class, f.household);
        jdbc.update("INSERT INTO voluntary_contributions (campaign_id,resident_id,household_id,donor_name_snapshot,household_code_snapshot,apartment_code_snapshot,amount,paid_on,recorded_by,recorded_at,status,idempotency_key,request_fingerprint) VALUES (?,?,?,'QA','H1','A1',100,CURRENT_DATE,?,NOW(6),'POSTED',?,?)", campaign, resident, f.household, f.accountant, key(), UUID.randomUUID().toString().replace("-", ""));
        var r = requests.create(null, key(), f.actor);
        assertEquals("356789", r.amount()); assertEquals(2, r.items().size());
        assertEquals(java.util.Set.of(f.invoice1, f.invoice2), r.items().stream().map(PaymentRequestService.Item::invoiceId).collect(java.util.stream.Collectors.toSet()));
    }

    @Test void QA04_postAmountIsIgnoredInFavorOfServerDebt() throws Exception {
        var f = fixture();
        mvc.perform(post("/api/v1/resident/payment-requests").with(authentication(residentAuth(f))).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":1,\"idempotencyKey\":\"" + key() + "\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.amount").value("456789"));
    }

    @Test void QA05_creditBlocksUntilItIsFullyAllocated() {
        var f = fixture();
        payments.receipt(f.invoice1, new BigDecimal("400001"), LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        int before = count("payment_requests", f.household);
        assertEquals("HOUSEHOLD_HAS_CREDIT", assertThrows(ConflictException.class, () -> requests.create(null, key(), f.actor)).code());
        assertEquals(before, count("payment_requests", f.household));
        payments.allocate(f.household, f.invoice2, BigDecimal.ONE, key(), f.accountant);
        assertEquals("56788", requests.create(null, key(), f.actor).amount());
    }

    @Test void QA06_paidInvoiceAndNoDebtReturnDistinctConflicts() {
        var f = fixture();
        payments.receipt(f.invoice1, new BigDecimal("400000"), LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        payments.receipt(f.invoice2, new BigDecimal("56789"), LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        assertEquals("INVOICE_NOT_PAYABLE", assertThrows(ConflictException.class, () -> requests.create(f.invoice1, key(), f.actor)).code());
        assertEquals("NOTHING_TO_PAY", assertThrows(ConflictException.class, () -> requests.create(null, key(), f.actor)).code());
    }

    @Test void QA07_otherHouseholdCannotReadOrCancel() {
        var f = fixture(); var g = fixture("H2"); var request = requests.create(null, key(), f.actor);
        assertEquals("INVOICE_NOT_FOUND", assertThrows(NotFoundException.class, () -> requests.create(f.invoice1, key(), g.actor)).code());
        assertEquals("INVOICE_NOT_FOUND", assertThrows(NotFoundException.class, () -> requests.create(Long.MAX_VALUE, key(), g.actor)).code());
        assertEquals("PAYMENT_REQUEST_NOT_FOUND", assertThrows(NotFoundException.class, () -> requests.cancel(request.requestId(), key(), g.actor)).code());
        assertEquals("PAYMENT_REQUEST_NOT_FOUND", assertThrows(NotFoundException.class, () -> requests.current(g.actor)).code());
    }

    @Test void QA08_authenticationCsrfAndRolesProtectAllEndpoints() throws Exception {
        var f = fixture(); var admin = user("ADMIN"); var accountant = user("ACCOUNTANT");
        for (String path : List.of("/api/v1/resident/payment-requests", "/api/v1/resident/payment-requests/1/cancel")) {
            mvc.perform(post(path).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"" + key() + "\"}")).andExpect(status().isUnauthorized());
            mvc.perform(post(path).with(authentication(residentAuth(f))).contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"" + key() + "\"}")).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/v1/resident/payment-requests/current")).andExpect(status().isUnauthorized());
        for (long actor : List.of(admin, accountant)) {
            var auth = authentication(auth(actor, actor == admin ? "ADMIN" : "ACCOUNTANT", null));
            mvc.perform(post("/api/v1/resident/payment-requests").with(auth).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"" + key() + "\"}")).andExpect(status().isForbidden());
            mvc.perform(get("/api/v1/resident/payment-requests/current").with(auth)).andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/resident/payment-requests/1/cancel").with(auth).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"" + key() + "\"}")).andExpect(status().isForbidden());
        }
    }

    @Test void QA09_newRequestCancelsOldAndLeavesOnePending() {
        var f = fixture(); var first = requests.create(null, key(), f.actor); var second = requests.create(null, key(), f.actor);
        assertEquals("CANCELLED", requestStatus(first.requestId())); assertEquals("PENDING", requestStatus(second.requestId()));
        assertEquals(1, pendingCount(f.household));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id IN (?,?)", Integer.class, Long.toString(first.requestId()), Long.toString(second.requestId())));
    }

    @Test void QA10_databaseRejectsSecondPendingForHousehold() {
        var f = fixture(); requests.create(null, key(), f.actor);
        assertThrows(RuntimeException.class, () -> jdbc.update("INSERT INTO payment_requests (household_id,scope,amount,status,created_by,created_at,expires_at) VALUES (?, 'ALL', 1, 'PENDING', ?, NOW(6), DATE_ADD(NOW(6), INTERVAL 24 HOUR))", f.household, f.resident));
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void QA11_twoConcurrentCreatesLeaveExactlyOnePendingWithoutServerError() throws Exception {
        var f = fixture(); String key1 = key(); String key2 = key();
        var gate = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> { gate.await(); return requests.create(null, key1, f.actor); });
            var second = pool.submit(() -> { gate.await(); return requests.create(null, key2, f.actor); });
            gate.countDown();
            var r1 = first.get(15, TimeUnit.SECONDS); var r2 = second.get(15, TimeUnit.SECONDS);
            assertEquals(java.util.Set.of("PENDING", "CANCELLED"), java.util.Set.of(requestStatus(r1.requestId()), requestStatus(r2.requestId())));
            assertEquals(1, pendingCount(f.household));
        } finally { cleanup(f); }
    }

    @Test void QA12_expiredRequestDisappearsAndIsExpiredOnReplacement() {
        var f = fixture(); var old = requests.create(null, key(), f.actor);
        Instant created = Instant.parse(old.createdAt());
        testInstant.set(created.plusSeconds(23 * 3600 + 59 * 60 + 59));
        assertEquals(old.requestId(), requests.current(f.actor).requestId());
        testInstant.set(created.plusSeconds(24 * 3600));
        assertEquals("PAYMENT_REQUEST_NOT_FOUND", assertThrows(NotFoundException.class, () -> requests.current(f.actor)).code());
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.cancel(old.requestId(), key(), f.actor)).code());
        var fresh = requests.create(null, key(), f.actor); assertEquals("PENDING", fresh.status()); assertEquals("EXPIRED", requestStatus(old.requestId()));
    }

    @Test void QA13_createIdempotencyRequiresSameActorKeyAndPayload() {
        var f = fixture(); String same = key(); var first = requests.create(null, same, f.actor);
        assertEquals(first.requestId(), requests.create(null, same, f.actor).requestId());
        assertEquals(1, count("payment_requests", f.household));
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ConflictException.class, () -> requests.create(f.invoice2, same, f.actor)).code());
        assertEquals("INVALID_IDEMPOTENCY_KEY", assertThrows(BadRequestException.class, () -> requests.create(null, "bad", f.actor)).code());
    }

    @Test void QA14_cancelIdempotencyAndCurrentAfterCancellation() {
        var f = fixture(); var r = requests.create(null, key(), f.actor); String cancelKey = key();
        assertEquals("CANCELLED", requests.cancel(r.requestId(), cancelKey, f.actor).status());
        assertEquals("CANCELLED", requests.cancel(r.requestId(), cancelKey, f.actor).status());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='PAYMENT_REQUEST_CANCELLED' AND entity_id=?", Integer.class, Long.toString(r.requestId())));
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", assertThrows(ConflictException.class, () -> requests.cancel(r.requestId(), key(), f.actor)).code());
        assertEquals("PAYMENT_REQUEST_NOT_FOUND", assertThrows(NotFoundException.class, () -> requests.current(f.actor)).code());
    }

    @Test void QA15_secondResidentInSameHouseholdCanReadAndCancel() {
        var f = fixture(); long r2 = user("RESIDENT"); jdbc.update("UPDATE users SET household_id=? WHERE id=?", f.household, r2);
        var actor2 = new AuthenticatedUser(r2, "resident2", "Resident 2", "RESIDENT", f.household, false);
        var created = requests.create(null, key(), f.actor);
        assertEquals(created.requestId(), requests.current(actor2).requestId());
        assertEquals("CANCELLED", requests.cancel(created.requestId(), key(), actor2).status());
    }

    @Test void QA16_inactiveHouseholdWithDebtCanCreate() {
        var f = fixture(); jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?", f.household);
        assertEquals("PENDING", requests.create(null, key(), f.actor).status());
    }

    @Test void QA17_receiptMakesCurrentStaleWithoutPayloadOrRowMutation() {
        var f = fixture(); var created = requests.create(null, key(), f.actor);
        payments.receipt(f.invoice1, new BigDecimal("100000"), LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        var current = requests.current(f.actor);
        assertTrue(current.stale()); assertNull(current.qrPayload()); assertEquals(created.amount(), current.amount());
        assertEquals("PENDING", requestStatus(created.requestId()));
    }

    @Test void QA18_newInvoiceStalesAllScopeButNotSingleInvoiceScope() {
        var f = fixture(); var all = requests.create(null, key(), f.actor);
        invoice(f.accountant, f.household, "new-" + key(), 100);
        assertTrue(requests.current(f.actor).stale());
        requests.cancel(all.requestId(), key(), f.actor);
        var single = requests.create(f.invoice1, key(), f.actor);
        invoice(f.accountant, f.household, "newer-" + key(), 100);
        assertFalse(requests.current(f.actor).stale());
        assertEquals("SINGLE", jdbc.queryForObject("SELECT scope FROM payment_requests WHERE id=?", String.class, single.requestId()));
    }

    @Test void QA19_newCreditMakesPendingRequestStaleAndHidesPayload() {
        var f = fixture(); requests.create(null, key(), f.actor);
        payments.receipt(f.invoice1, new BigDecimal("400001"), LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")), null, key(), f.accountant);
        var current = requests.current(f.actor); assertTrue(current.stale()); assertNull(current.qrPayload());
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void QA20_auditCapturesAllowedKeysAndRollbackOnAuditFailure() {
        var f = fixture();
        try {
        var r = requests.create(null, key(), f.actor);
        String changes = jdbc.queryForObject("SELECT changes FROM audit_log WHERE action='PAYMENT_REQUEST_CREATED' AND entity_id=?", String.class, Long.toString(r.requestId()));
        assertTrue(changes.contains("householdId") && changes.contains("amount") && changes.contains("itemCount"));
        assertFalse(changes.contains("requestId") || changes.contains("actor"));
        requests.cancel(r.requestId(), key(), f.actor);
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id=?", Integer.class, Long.toString(r.requestId())));
        var old = requests.create(null, key(), f.actor);
        AuditService auditTarget = AopTestUtils.getUltimateTargetObject(audit);
        org.mockito.Mockito.doThrow(new IllegalStateException("audit failure")).when(auditTarget)
                .record(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.eq("PAYMENT_REQUEST_CREATED"),
                        org.mockito.ArgumentMatchers.eq("PaymentRequest"), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyMap());
        assertThrows(RuntimeException.class, () -> requests.create(null, key(), f.actor));
        assertEquals("PENDING", requestStatus(old.requestId())); assertEquals(1, pendingCount(f.household));
        } finally {
            org.mockito.Mockito.reset((Object) AopTestUtils.getUltimateTargetObject(audit)); cleanup(f);
        }
    }

    @Test void QA21_createAndCancelDoNotChangeReceiptOrAllocationCounts() {
        var f = fixture();
        var before = jdbc.queryForMap("SELECT (SELECT COUNT(*) FROM payment_receipts) receipts, (SELECT COUNT(*) FROM payment_credit_allocations) allocations, (SELECT SUM(receipt_count) FROM billing_periods) receipt_count");
        var r = requests.create(null, key(), f.actor); requests.cancel(r.requestId(), key(), f.actor);
        var after = jdbc.queryForMap("SELECT (SELECT COUNT(*) FROM payment_receipts) receipts, (SELECT COUNT(*) FROM payment_credit_allocations) allocations, (SELECT SUM(receipt_count) FROM billing_periods) receipt_count");
        assertEquals(before, after);
    }

    @Test void QA22_flywayIncludesVersionFifteenAndOnlyOnePendingIndex() {
        assertTrue(java.util.Arrays.stream(flyway.info().applied()).anyMatch(m -> "15".equals(m.getVersion().getVersion())));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='payment_requests' AND index_name='uq_payment_request_pending_household'", Integer.class));
    }

    @Test void QA23_integrationMigrationRanAndPaymentRequestTableIsAvailable() {
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='payment_requests'", Integer.class));
    }

    private record Fixture(long accountant, long resident, long household, long invoice1, long invoice2, String householdCode, AuthenticatedUser actor) { }

    private Fixture fixture() { return fixture("H1-" + UUID.randomUUID().toString().substring(0, 8)); }
    private Fixture fixture(String code) {
        long accountant = user("ACCOUNTANT"); long resident = user("RESIDENT");
        String apartment = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 30, 'ACTIVE', NOW(6), NOW(6))", code, apartment);
        long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, code);
        jdbc.update("UPDATE users SET household_id=? WHERE id=?", household, resident);
        long one = invoice(accountant, household, "qa-" + UUID.randomUUID(), 400000);
        long two = invoice(accountant, household, "qa-" + UUID.randomUUID(), 56789);
        var actor = new AuthenticatedUser(resident, "resident", "Resident", "RESIDENT", household, false);
        return new Fixture(accountant, resident, household, one, two, code, actor);
    }

    private int count(String table, long household) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table + " WHERE household_id=?", Integer.class, household);
    }
    private int pendingCount(long household) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM payment_requests WHERE household_id=? AND status='PENDING'", Integer.class, household);
    }
    private String requestStatus(long id) { return jdbc.queryForObject("SELECT status FROM payment_requests WHERE id=?", String.class, id); }
    private static String key() { return UUID.randomUUID().toString(); }
    private static UsernamePasswordAuthenticationToken residentAuth(Fixture f) { return auth(f.resident, "RESIDENT", f.household); }
    private static UsernamePasswordAuthenticationToken auth(long id, String role, Long household) {
        return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(id, "test", "Test", role, household, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }
    private void cleanup(Fixture f) {
        cleanupHousehold(f.household);
    }
    private void cleanupHousehold(long household) {
        var periodIds = jdbc.query("SELECT period_id FROM invoices WHERE household_id=?", (rs,n) -> rs.getLong(1), household);
        var actors = jdbc.query("SELECT DISTINCT created_by FROM billing_periods WHERE id IN (SELECT period_id FROM invoices WHERE household_id=?) UNION SELECT DISTINCT created_by FROM payment_requests WHERE household_id=?", (rs,n) -> rs.getLong(1), household, household);
        jdbc.update("DELETE FROM payment_request_items WHERE request_id IN (SELECT id FROM payment_requests WHERE household_id=?)", household);
        for (Long actor : actors) jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?", actor);
        jdbc.update("DELETE FROM audit_log WHERE entity_type='PaymentRequest' AND entity_id IN (SELECT CAST(id AS CHAR) FROM payment_requests WHERE household_id=?)", household);
        jdbc.update("DELETE FROM payment_requests WHERE household_id=?", household);
        jdbc.update("DELETE FROM payment_household_locks WHERE household_id=?", household);
        jdbc.update("DELETE FROM invoices WHERE household_id=?", household);
        for (Long period : periodIds) jdbc.update("DELETE FROM billing_periods WHERE id=?", period);
        for (Long actor : actors) jdbc.update("DELETE FROM users WHERE id=?", actor);
        jdbc.update("DELETE FROM users WHERE household_id=?", household);
        jdbc.update("DELETE FROM households WHERE id=?", household);
    }

    private long user(String role) {
        String username=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code=?), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))",role,username);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,username);
    }
    private long household() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 30, 'ACTIVE', NOW(6), NOW(6))",marker,marker);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
    }
    private long invoice(long actor,long household,String period) {
        return invoice(actor, household, period, 400000);
    }
    private long invoice(long actor,long household,String period,long total) {
        String safePeriod = String.format("%04d-%02d", 2100 + java.util.concurrent.ThreadLocalRandom.current().nextInt(7800), 1 + ++qaPeriod % 12);
        jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at) VALUES (?, '9999-12-31', 'ISSUED', 0, 1, 0, ?, NOW(6))",safePeriod,actor);
        long periodId=jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?",Long.class,safePeriod);
        jdbc.update("INSERT INTO invoices (period_id, household_id, household_code, apartment_code, due_date, total, status, issued_at) VALUES (?, ?, 'H1', 'A1', '9999-12-31', ?, 'ISSUED', NOW(6))",periodId,household,total);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=?",Long.class,periodId);
    }
}
