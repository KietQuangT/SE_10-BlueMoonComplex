package vn.edu.se10.bluemoon.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.LocalDateTime;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.transaction.support.TransactionTemplate;
import vn.edu.se10.bluemoon.identity.application.LoginAttemptService;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import org.flywaydb.core.Flyway;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.ArrayList;
import java.util.List;
import vn.edu.se10.bluemoon.identity.persistence.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.json.JsonMapper;

// Runs only with -Pintegration and a dedicated MySQL database.
@SpringBootTest
@AutoConfigureMockMvc
@org.springframework.test.context.TestPropertySource(properties = {"logging.level.org.hibernate.SQL=DEBUG", "app.login-rate-limit.max-per-account=100"})
@Import(IdentitySessionIT.ClockConfig.class)
@org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
class IdentitySessionIT {
    static final class AdjustableClock extends Clock {
        Instant now = Instant.parse("2026-11-05T12:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }
    }
    @TestConfiguration static class ClockConfig {
        @Bean @Primary AdjustableClock adjustableClock() { return new AdjustableClock(); }
    }
    @Autowired AdjustableClock clock;
    @Autowired LoginAttemptService attempts;
    @Autowired AuditService audit;
    @Autowired TransactionTemplate transactions;
    @Autowired Flyway flyway;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder passwordEncoder;

    long userId;
    String username;
    final List<String> sessionIds = new ArrayList<>();
    @Autowired UserRepository users;

    @BeforeEach void createAccount() {
        clock.now = Instant.parse("2026-11-05T12:00:00Z");
        username = "s01-it-" + UUID.randomUUID();
        long roleId = jdbc.queryForObject("SELECT id FROM roles WHERE code = 'ACCOUNTANT'", Long.class);
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at)"
                        + " VALUES (?, ?, ?, 'Ke Toan Test', 'ACTIVE', NOW(6), NOW(6))",
                roleId, username, passwordEncoder.encode("test-password-only"));
        userId = jdbc.queryForObject("SELECT id FROM users WHERE username = ?", Long.class, username);
    }

    @AfterEach void deleteAccount() {
        for (String id : sessionIds) jdbc.update("DELETE FROM SPRING_SESSION WHERE SESSION_ID = ?", id);
        sessionIds.clear();
        jdbc.update("DELETE FROM SPRING_SESSION WHERE PRINCIPAL_NAME = ?", username);
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id = ?", userId);
        jdbc.update("DELETE FROM users WHERE id = ?", userId);
    }

    @Test void csrfLoginCreatesCanonicalPrincipalAndMeReturnsSafeFields() throws Exception {
        CsrfSession csrf = newCsrfSession();
        MvcResult login = postLogin(csrf, "test-password-only")
                .andExpect(status().isOk()).andExpect(jsonPath("$.username").value(username))
                .andExpect(jsonPath("$.fullName").value("Ke Toan Test"))
                .andExpect(jsonPath("$.role").value("ACCOUNTANT"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.email").doesNotExist()).andReturn();
        Cookie newCookie = rememberCookie(login);
        assertThat(newCookie.getValue()).isNotEqualTo(csrf.cookie().getValue());
        mvc.perform(get("/api/v1/auth/me").cookie(csrf.cookie())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/auth/me").cookie(newCookie))
                .andExpect(status().isOk()).andExpect(jsonPath("$.username").value(username));
        assertThat(jdbc.queryForObject("SELECT PRINCIPAL_NAME FROM SPRING_SESSION WHERE SESSION_ID = ?", String.class, sessionId(newCookie)))
                .isEqualTo(username);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ? AND action = 'LOGIN_SUCCESS'", Integer.class, userId))
                .isEqualTo(1);
    }

    @Test void failedLoginCountCommitsWith401() throws Exception {
        CsrfSession csrf = newCsrfSession();
        postLogin(csrf, "wrong").andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("SELECT failed_login_count FROM users WHERE id = ?", Integer.class, userId)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ? AND action = 'LOGIN_FAILED'", Integer.class, userId))
                .isEqualTo(1);
    }

    @Test void fifthFailureLocksForOneMinuteAndCorrectPasswordWhileLockedChangesNothing() throws Exception {
        CsrfSession csrf = newCsrfSession();
        for (int i = 1; i <= 5; i++) postLogin(csrf, "wrong").andExpect(status().isUnauthorized());
        var locked = jdbc.queryForMap("SELECT failed_login_count, lock_level, locked_until FROM users WHERE id = ?", userId);
        assertThat(locked.get("failed_login_count")).isEqualTo(0);
        assertThat(locked.get("lock_level")).isEqualTo(1);
        assertThat(locked.get("locked_until")).isNotNull();
        assertThat((LocalDateTime) locked.get("locked_until")).isEqualTo(LocalDateTime.ofInstant(clock.now.plusSeconds(60), ZoneOffset.UTC));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ? AND action = 'LOGIN_FAILED'", Integer.class, userId)).isEqualTo(5);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ? AND action = 'ACCOUNT_LOCKED'", Integer.class, userId)).isEqualTo(1);
        int auditRows = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ?", Integer.class, userId);

        postLogin(csrf, "test-password-only").andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level, locked_until FROM users WHERE id = ?", userId))
                .containsEntry("failed_login_count", 0).containsEntry("lock_level", 1).containsEntry("locked_until", locked.get("locked_until"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ?", Integer.class, userId)).isEqualTo(auditRows);
    }

    @Test void successfulLoginAfterExpiryResetsAllLockColumns() throws Exception {
        jdbc.update("UPDATE users SET failed_login_count = 0, lock_level = 2, locked_until = ? WHERE id = ?", LocalDateTime.ofInstant(clock.now.minusSeconds(1), ZoneOffset.UTC), userId);
        CsrfSession csrf = newCsrfSession();
        postLogin(csrf, "test-password-only").andExpect(status().isOk());
        assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level, locked_until FROM users WHERE id = ?", userId))
                .containsEntry("failed_login_count", 0).containsEntry("lock_level", 0).containsEntry("locked_until", null);
    }

    @Test void adminFailuresAreAuditedButNeverLocked() throws Exception {
        jdbc.update("UPDATE users SET role_id = (SELECT id FROM roles WHERE code = 'ADMIN') WHERE id = ?", userId);
        CsrfSession csrf = newCsrfSession();
        for (int i = 0; i < 20; i++) postLogin(csrf, "wrong").andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level, locked_until FROM users WHERE id = ?", userId))
                .containsEntry("failed_login_count", 0).containsEntry("lock_level", 0).containsEntry("locked_until", null);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id = ? AND action = 'LOGIN_FAILED'", Integer.class, userId))
                .isEqualTo(20);
        postLogin(csrf, "test-password-only").andExpect(status().isOk());
    }


    @Test void loginFailureBodiesAreIdenticalForAllDeniedBranches() throws Exception {
        CsrfSession csrf = newCsrfSession();
        String wrong = postLogin(csrf, "wrong").andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        int auditBefore = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class);
        var absent = mvc.perform(post("/api/v1/auth/login").cookie(csrf.cookie()).header("X-CSRF-TOKEN", csrf.token())
                .contentType("application/json").content("{\"username\":\"missing-" + username + "\",\"password\":\"wrong\"}"))
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class)).isEqualTo(auditBefore);
        jdbc.update("UPDATE users SET status='INACTIVE' WHERE id=?", userId);
        String inactive = postLogin(csrf, "wrong").andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        jdbc.update("UPDATE users SET status='ACTIVE', locked_until=? WHERE id=?", LocalDateTime.ofInstant(clock.now.plusSeconds(60), ZoneOffset.UTC), userId);
        String locked = postLogin(csrf, "wrong").andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        jdbc.update("UPDATE users SET locked_until=NULL, role_id=(SELECT id FROM roles WHERE code='RESIDENT'), household_id=NULL WHERE id=?", userId);
        String noHouse = postLogin(csrf, "wrong").andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString();
        assertThat(absent).isEqualTo(wrong); assertThat(inactive).isEqualTo(wrong);
        assertThat(locked).isEqualTo(wrong); assertThat(noHouse).isEqualTo(wrong);
    }

    @Test void lookupIsCaseInsensitiveAndReturnsCanonicalAccount() {
        var result = attempts.login(username.toUpperCase(java.util.Locale.ROOT), "test-password-only");
        assertThat(result.authenticated()).isTrue();
        assertThat(result.user().username()).isEqualTo(username);
        assertThat(result.user().role()).isEqualTo("ACCOUNTANT");
    }

    @ParameterizedTest @CsvSource({"1,1", "2,5", "3,10", "4,15", "5,30", "6,60"})
    void eachLockLevelUsesExpectedDuration(int level, int minutes) {
        jdbc.update("UPDATE users SET lock_level=?, failed_login_count=0, locked_until=? WHERE id=?",
                level - 1, LocalDateTime.ofInstant(clock.now.minusSeconds(1), ZoneOffset.UTC), userId);
        int attemptsNeeded = level == 1 ? 5 : 1;
        for (int i = 1; i <= attemptsNeeded; i++) {
            assertThat(attempts.login(username, "wrong").authenticated()).isFalse();
            if (i < attemptsNeeded) assertThat(jdbc.queryForObject("SELECT lock_level FROM users WHERE id=?", Integer.class, userId)).isEqualTo(0);
        }
        var row = jdbc.queryForMap("SELECT status, lock_level, failed_login_count, locked_until FROM users WHERE id=?", userId);
        assertThat(row).containsEntry("status", "ACTIVE").containsEntry("lock_level", level).containsEntry("failed_login_count", 0);
        assertThat((LocalDateTime) row.get("locked_until")).isEqualTo(LocalDateTime.ofInstant(clock.now.plusSeconds(minutes * 60L), ZoneOffset.UTC));
        String changes = jdbc.queryForObject("SELECT changes FROM audit_log WHERE actor_user_id=? AND action='ACCOUNT_LOCKED'", String.class, userId);
        assertThat(JsonMapper.builder().build().readTree(changes).get("level").asString()).isEqualTo(Integer.toString(level));
        assertThat(JsonMapper.builder().build().readTree(changes).get("minutes").asString()).isEqualTo(Integer.toString(minutes));
        assertThat(changes).doesNotContain(username, "password", "email");
    }

    @Test void successResetsFailuresBeforeAnotherFourFailures() {
        for (int i=0; i<3; i++) attempts.login(username, "wrong");
        assertThat(attempts.login(username, "test-password-only").authenticated()).isTrue();
        for (int i=0; i<4; i++) attempts.login(username, "wrong");
        assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level, locked_until FROM users WHERE id=?", userId))
                .containsEntry("failed_login_count", 4).containsEntry("lock_level", 0).containsEntry("locked_until", null);
    }

    @Test void lockAuditRollsBackWithTransaction() {
        jdbc.update("UPDATE users SET failed_login_count=4 WHERE id=?", userId);
        assertThatThrownBy(() -> transactions.executeWithoutResult(status -> {
            attempts.login(username, "wrong");
            throw new IllegalStateException("rollback test");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(jdbc.queryForObject("SELECT failed_login_count FROM users WHERE id=?", Integer.class, userId)).isEqualTo(4);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=?", Integer.class, userId)).isZero();
    }

    @Test void loginLookupLocksOnlyUsers(org.springframework.boot.test.system.CapturedOutput output) {
        transactions.executeWithoutResult(status -> users.findByUsernameForUpdate(username));
        String sql = output.getAll().toLowerCase(java.util.Locale.ROOT);
        var query = java.util.regex.Pattern.compile("select [^\\r\\n]*from users (\\w+)[^\\r\\n]*for update[^\\r\\n]*").matcher(sql);
        assertThat(query.find()).as("SQL login lookup with FOR UPDATE").isTrue();
        String statement = query.group();
        String usersAlias = query.group(1);
        assertThat(statement).as("FOR UPDATE must name only the users alias").matches(".*for update of " + java.util.regex.Pattern.quote(usersAlias) + "\\s*$");
    }

    @Test void bootstrapAuditRequiresTransaction() {
        assertThatThrownBy(() -> audit.recordBootstrap("test", Map.of())).isInstanceOf(org.springframework.transaction.IllegalTransactionStateException.class);
    }

    @Test void migrationIsValidatedAndRejectsNegativeValues() {
        flyway.validate();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM flyway_schema_history WHERE version='5' AND success=1", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level FROM users WHERE id=?", userId))
                .containsEntry("failed_login_count", 0).containsEntry("lock_level", 0);
        assertThatThrownBy(() -> jdbc.update("UPDATE users SET failed_login_count=-1 WHERE id=?", userId)).isInstanceOf(org.springframework.dao.DataAccessException.class).hasStackTraceContaining("ck_users_failed_login_count");
        assertThatThrownBy(() -> jdbc.update("UPDATE users SET lock_level=-1 WHERE id=?", userId)).isInstanceOf(org.springframework.dao.DataAccessException.class).hasStackTraceContaining("ck_users_lock_level");
    }


    @Test void concurrentFailuresDoNotLoseUpdates() throws Exception {
        var executor = java.util.concurrent.Executors.newFixedThreadPool(10);
        var start = new java.util.concurrent.CountDownLatch(1);
        try {
            var results = new java.util.ArrayList<java.util.concurrent.Future<LoginAttemptService.Result>>();
            for (int i = 0; i < 10; i++) results.add(executor.submit(() -> { start.await(); return attempts.login(username, "wrong"); }));
            start.countDown();
            for (var result : results) assertThat(result.get().authenticated()).isFalse();
            assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level FROM users WHERE id=?", userId))
                    .containsEntry("failed_login_count", 0).containsEntry("lock_level", 1);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='LOGIN_FAILED'", Integer.class, userId)).isEqualTo(5);
        } finally { executor.shutdownNow(); }
    }

    @Test void lockingOneAccountDoesNotAffectAnother() {
        String other = username + "-b";
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) SELECT role_id, ?, password_hash, full_name, status, NOW(6), NOW(6) FROM users WHERE id=?", other, userId);
        long otherId = jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, other);
        try {
            for (int i=0; i<5; i++) attempts.login(username, "wrong");
            assertThat(attempts.login(other, "test-password-only").authenticated()).isTrue();
            assertThat(jdbc.queryForMap("SELECT failed_login_count, lock_level, locked_until FROM users WHERE id=?", otherId))
                    .containsEntry("failed_login_count", 0).containsEntry("lock_level", 0).containsEntry("locked_until", null);
        } finally {
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?", otherId);
            jdbc.update("DELETE FROM users WHERE id=?", otherId);
        }
    }

    @Test void rejectedCsrfDoesNotChangeCounterOrAudit() throws Exception {
        CsrfSession csrf = newCsrfSession();
        for (String token : new String[] {"", "invalid"}) {
            mvc.perform(post("/api/v1/auth/login").cookie(csrf.cookie()).header("X-CSRF-TOKEN", token)
                    .contentType("application/json").content("{\"username\":\"" + username + "\",\"password\":\"wrong\"}"))
                    .andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/auth/logout").cookie(csrf.cookie()).header("X-CSRF-TOKEN", token))
                    .andExpect(status().isForbidden());
        }
        assertThat(jdbc.queryForObject("SELECT failed_login_count FROM users WHERE id=?", Integer.class, userId)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=?", Integer.class, userId)).isZero();
    }


    @Test void realAdminAndResidentLoginReturnOnlySafeFields() throws Exception {
        String householdCode = "s01-" + UUID.randomUUID();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 50, 'ACTIVE', NOW(6), NOW(6))", householdCode, householdCode);
        long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, householdCode);
        try {
            for (String role : new String[] {"ADMIN", "RESIDENT"}) {
                jdbc.update("UPDATE users SET role_id=(SELECT id FROM roles WHERE code=?), household_id=? WHERE id=?", role, household, userId);
                var result = postLogin(newCsrfSession(), "test-password-only").andExpect(status().isOk()).andReturn();
                var body = JsonMapper.builder().build().readTree(result.getResponse().getContentAsString());
                assertThat(body.size()).isEqualTo(5);
                assertThat(body.get("role").asString()).isEqualTo(role);
                for (String field : new String[] {"passwordHash", "email", "status", "failedLoginCount", "lockedUntil"}) assertThat(body.has(field)).isFalse();
            }
        } finally {
            jdbc.update("UPDATE users SET household_id=NULL WHERE id=?", userId);
            jdbc.update("DELETE FROM households WHERE id=?", household);
        }
    }

    // A dedicated MySQL database is required; the same JDBC session is used throughout.
    @Test void residentSessionRefreshesHouseholdAndRejectsInactiveAccountWithoutBillingWrites() throws Exception {
        String codeA = "s10-a-" + UUID.randomUUID();
        String codeB = "s10-b-" + UUID.randomUUID();
        long homeA = 0, homeB = 0, period = 0;
        String commandKey = UUID.randomUUID().toString();
        try {
            jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 50, 'ACTIVE', NOW(6), NOW(6))", codeA, codeA);
            homeA = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, codeA);
            jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 50, 'ACTIVE', NOW(6), NOW(6))", codeB, codeB);
            homeB = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, codeB);
            String availablePeriod = null;
            for (int year = 9999; year >= 9000 && availablePeriod == null; year--) {
                String candidate = year + "-12";
                if (jdbc.queryForObject("SELECT COUNT(*) FROM billing_periods WHERE period=?", Integer.class, candidate) == 0) availablePeriod = candidate;
            }
            assertThat(availablePeriod).as("fixture requires an unused billing period").isNotNull();
            jdbc.update("INSERT INTO billing_periods (period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES (?,'2026-12-31','ISSUED',0,1,0,?,NOW(6))", availablePeriod, userId);
            period = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?", Long.class, availablePeriod);
            for (long home : new long[] {homeA, homeB}) {
                jdbc.update("INSERT INTO invoices (period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) VALUES (?,?, 'snapshot','snapshot','2026-12-31',100,'ISSUED',NOW(6))", period, home);
            }
            long invoiceA = jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, period, homeA);
            long invoiceB = jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, period, homeB);
            // The schema has no user-to-resident link, so this checks a MOVED_OUT row
            // in the household, not a provable identity association with this account.
            jdbc.update("INSERT INTO residents (household_id,full_name,residency_status,created_at,updated_at) VALUES (?,'fixture','MOVED_OUT',NOW(6),NOW(6))", homeA);
            jdbc.update("INSERT INTO payment_household_locks (household_id) VALUES (?)", homeA);
            jdbc.update("INSERT INTO payment_receipts (invoice_id,household_id,amount,applied_amount,credit_amount,debt_after,paid_on,status,recorded_by,recorded_at) VALUES (?,?,80,50,30,50,'2026-01-01','POSTED',?,NOW(6))", invoiceA, homeA, userId);
            long receipt = jdbc.queryForObject("SELECT id FROM payment_receipts WHERE household_id=?", Long.class, homeA);
            jdbc.update("INSERT INTO payment_credit_allocations (invoice_id,household_id,amount,debt_after,status,recorded_by,recorded_at) VALUES (?,?,10,40,'ACTIVE',?,NOW(6))", invoiceA, homeA, userId);
            long allocation = jdbc.queryForObject("SELECT id FROM payment_credit_allocations WHERE household_id=?", Long.class, homeA);
            jdbc.update("INSERT INTO payment_credit_allocation_sources (allocation_id,receipt_id,amount) VALUES (?,?,10)", allocation, receipt);
            jdbc.update("INSERT INTO payment_commands (idempotency_key,fingerprint,result_json) VALUES (?,?,'{}')", commandKey, "a".repeat(64));
            jdbc.update("UPDATE users SET role_id=(SELECT id FROM roles WHERE code='RESIDENT'), household_id=? WHERE id=?", homeA, userId);
            Cookie session = rememberCookie(postLogin(newCsrfSession(), "test-password-only").andExpect(status().isOk()).andReturn());

            var periodBefore = jdbc.queryForMap("SELECT * FROM billing_periods WHERE id=?", period);
            var invoicesBefore = jdbc.queryForList("SELECT * FROM invoices WHERE period_id=? ORDER BY id", period);
            int auditBefore = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=?", Integer.class, userId);
            int receiptsBefore = jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE household_id IN (?,?)", Integer.class, homeA, homeB);
            int allocationsBefore = jdbc.queryForObject("SELECT COUNT(*) FROM payment_credit_allocations WHERE household_id IN (?,?)", Integer.class, homeA, homeB);
            int locksBefore = jdbc.queryForObject("SELECT COUNT(*) FROM payment_household_locks WHERE household_id IN (?,?)", Integer.class, homeA, homeB);
            var receiptRowsBefore = jdbc.queryForList("SELECT * FROM payment_receipts WHERE household_id=? ORDER BY id", homeA);
            var allocationRowsBefore = jdbc.queryForList("SELECT * FROM payment_credit_allocations WHERE household_id=? ORDER BY id", homeA);
            var sourceRowsBefore = jdbc.queryForList("SELECT * FROM payment_credit_allocation_sources WHERE allocation_id=?", allocation);
            var commandBefore = jdbc.queryForMap("SELECT * FROM payment_commands WHERE idempotency_key=?", commandKey);
            var lockBefore = jdbc.queryForList("SELECT * FROM payment_household_locks WHERE household_id=?", homeA);

            mvc.perform(get("/api/v1/resident/invoices").cookie(session)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(1)).andExpect(jsonPath("$.content[0].invoiceId").value(invoiceA));
            for (String path : List.of("/api/v1/resident/invoices/" + invoiceA, "/api/v1/resident/receipts", "/api/v1/resident/credit-allocations", "/api/v1/resident/billing-summary")) {
                mvc.perform(get(path).cookie(session)).andExpect(status().isOk());
            }
            assertThat(jdbc.queryForMap("SELECT * FROM billing_periods WHERE id=?", period)).isEqualTo(periodBefore);
            assertThat(jdbc.queryForList("SELECT * FROM invoices WHERE period_id=? ORDER BY id", period)).isEqualTo(invoicesBefore);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=?", Integer.class, userId)).isEqualTo(auditBefore);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM payment_receipts WHERE household_id IN (?,?)", Integer.class, homeA, homeB)).isEqualTo(receiptsBefore);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM payment_credit_allocations WHERE household_id IN (?,?)", Integer.class, homeA, homeB)).isEqualTo(allocationsBefore);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM payment_household_locks WHERE household_id IN (?,?)", Integer.class, homeA, homeB)).isEqualTo(locksBefore);
            assertThat(receiptRowsBefore).hasSize(1).isEqualTo(jdbc.queryForList("SELECT * FROM payment_receipts WHERE household_id=? ORDER BY id", homeA));
            assertThat(allocationRowsBefore).hasSize(1).isEqualTo(jdbc.queryForList("SELECT * FROM payment_credit_allocations WHERE household_id=? ORDER BY id", homeA));
            assertThat(sourceRowsBefore).hasSize(1).isEqualTo(jdbc.queryForList("SELECT * FROM payment_credit_allocation_sources WHERE allocation_id=?", allocation));
            assertThat(commandBefore).isEqualTo(jdbc.queryForMap("SELECT * FROM payment_commands WHERE idempotency_key=?", commandKey));
            assertThat(lockBefore).hasSize(1).isEqualTo(jdbc.queryForList("SELECT * FROM payment_household_locks WHERE household_id=?", homeA));

            jdbc.update("UPDATE users SET household_id=? WHERE id=?", homeB, userId);
            mvc.perform(get("/api/v1/resident/invoices").cookie(session)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(1)).andExpect(jsonPath("$.content[0].invoiceId").value(invoiceB));
            mvc.perform(get("/api/v1/resident/invoices/" + invoiceA).cookie(session)).andExpect(status().isNotFound());
            mvc.perform(get("/api/v1/resident/invoices/" + invoiceB).cookie(session)).andExpect(status().isOk());
            jdbc.update("UPDATE users SET status='INACTIVE' WHERE id=?", userId);
            mvc.perform(get("/api/v1/resident/invoices").cookie(session)).andExpect(status().isUnauthorized());
        } finally {
            jdbc.update("UPDATE users SET household_id=NULL WHERE id=?", userId);
            jdbc.update("DELETE FROM payment_commands WHERE idempotency_key=?", commandKey);
            if (homeA != 0) {
                jdbc.update("DELETE s FROM payment_credit_allocation_sources s JOIN payment_credit_allocations a ON a.id=s.allocation_id WHERE a.household_id=?", homeA);
                jdbc.update("DELETE FROM payment_credit_allocations WHERE household_id=?", homeA);
                jdbc.update("DELETE FROM payment_receipts WHERE household_id=?", homeA);
                jdbc.update("DELETE FROM payment_household_locks WHERE household_id=?", homeA);
                jdbc.update("DELETE FROM residents WHERE household_id=?", homeA);
            }
            if (period != 0) {
                jdbc.update("DELETE FROM invoices WHERE period_id=?", period);
                jdbc.update("DELETE FROM billing_periods WHERE id=?", period);
            }
            if (homeA != 0) jdbc.update("DELETE FROM households WHERE id=?", homeA);
            if (homeB != 0) jdbc.update("DELETE FROM households WHERE id=?", homeB);
        }
    }

    @Test void loginBranchesDoNotLogSecrets(org.springframework.boot.test.system.CapturedOutput output) throws Exception {
        CsrfSession csrf = newCsrfSession();
        postLogin(csrf, "wrong").andExpect(status().isUnauthorized());
        attempts.login("missing-" + username, "wrong");
        jdbc.update("UPDATE users SET status='INACTIVE' WHERE id=?", userId);
        postLogin(csrf, "test-password-only").andExpect(status().isUnauthorized());
        jdbc.update("UPDATE users SET status='ACTIVE', locked_until=? WHERE id=?", LocalDateTime.ofInstant(clock.now.plusSeconds(60), ZoneOffset.UTC), userId);
        postLogin(csrf, "test-password-only").andExpect(status().isUnauthorized());
        jdbc.update("UPDATE users SET locked_until=NULL WHERE id=?", userId);
        postLogin(csrf, "test-password-only").andExpect(status().isOk());
        assertThat(output.getAll()).doesNotContain(username, "test-password-only", csrf.token(), csrf.cookie().getValue())
                .doesNotContainIgnoringCase("generated security password");
    }

    private CsrfSession newCsrfSession() throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/auth/csrf")).andExpect(status().isOk()).andReturn();
        String token = JsonMapper.builder().build().readTree(result.getResponse().getContentAsString()).get("token").asString();
        return new CsrfSession(rememberCookie(result), token);
    }

    private Cookie rememberCookie(MvcResult result) {
        Cookie cookie = result.getResponse().getCookie("SESSION");
        assertThat(cookie).isNotNull();
        sessionIds.add(sessionId(cookie));
        return cookie;
    }

    private String sessionId(Cookie cookie) {
        return new String(Base64.getDecoder().decode(cookie.getValue()), StandardCharsets.UTF_8);
    }

    private org.springframework.test.web.servlet.ResultActions postLogin(CsrfSession csrf, String password) throws Exception {
        var result = mvc.perform(post("/api/v1/auth/login").cookie(csrf.cookie()).header("X-CSRF-TOKEN", csrf.token())
                .contentType("application/json").content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"));
        if (result.andReturn().getResponse().getCookie("SESSION") != null) rememberCookie(result.andReturn());
        return result;
    }

    private record CsrfSession(Cookie cookie, String token) {}
}
