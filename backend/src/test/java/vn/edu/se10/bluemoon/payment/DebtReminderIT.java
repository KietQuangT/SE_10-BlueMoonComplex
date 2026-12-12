package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.TimeZone;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.sql.Connection;
import java.sql.Statement;
import javax.sql.DataSource;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.payment.application.DebtReminderService;
import vn.edu.se10.bluemoon.payment.application.DebtReminderScheduler;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;
import vn.edu.se10.bluemoon.payment.application.ReminderProperties;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.BlueMoonApplication;

@SpringBootTest
@Transactional
@ExtendWith(OutputCaptureExtension.class)
class DebtReminderIT {
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired jakarta.persistence.EntityManager entityManager;
    @Autowired DebtReminderService reminders;
    @Autowired PaymentService payments;
    @Autowired PaymentRequestService paymentRequests;
    @Autowired DebtReminderScheduler scheduler;
    @Autowired ReminderProperties properties;
    @Autowired PlatformTransactionManager transactionManager;
    @MockitoSpyBean NotificationService notifications;
    @MockitoBean Clock clock;
    private final Instant now = Instant.parse("2026-11-15T01:00:00Z");
    private Long nonTransactionalHousehold;
    private Long nonTransactionalAccountant;
    private Long nonTransactionalInvoice;

    @BeforeEach void fixedClock() {
        properties.setOverdueDays(5);
        properties.setRepeatDays(30);
        when(clock.instant()).thenReturn(now);
        when(clock.withZone(org.mockito.ArgumentMatchers.any())).thenAnswer(i -> Clock.fixed(now, i.getArgument(0)));
    }

    @AfterEach void cleanReminderFixtures() {
        if (nonTransactionalHousehold == null) return;
        jdbc.update("DELETE FROM notifications WHERE target_household_id=?", nonTransactionalHousehold);
        jdbc.update("DELETE FROM payment_household_locks WHERE household_id=?", nonTransactionalHousehold);
        var allocationIds = jdbc.queryForList("SELECT id FROM payment_credit_allocations WHERE invoice_id=?", Long.class, nonTransactionalInvoice);
        var receiptIds = jdbc.queryForList("SELECT id FROM payment_receipts WHERE invoice_id=?", Long.class, nonTransactionalInvoice);
        for (Long allocationId : allocationIds) {
            jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE allocation_id=?", allocationId);
            jdbc.update("DELETE FROM payment_credit_allocations WHERE id=?", allocationId);
        }
        for (Long receiptId : receiptIds) {
            jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE receipt_id=?", receiptId);
            jdbc.update("DELETE FROM payment_receipts WHERE id=?", receiptId);
        }
        long periodId = jdbc.queryForObject("SELECT period_id FROM invoices WHERE id=?", Long.class, nonTransactionalInvoice);
        jdbc.update("DELETE FROM invoices WHERE id=?", nonTransactionalInvoice);
        jdbc.update("DELETE FROM billing_periods WHERE id=?", periodId);
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?", nonTransactionalAccountant);
        jdbc.update("DELETE FROM users WHERE id=?", nonTransactionalAccountant);
        jdbc.update("DELETE FROM households WHERE id=?", nonTransactionalHousehold);
        nonTransactionalHousehold = null;
        nonTransactionalAccountant = null;
        nonTransactionalInvoice = null;
    }

    @Test void qa01_v17MigrationIsAppliedAndApplicationSchemaValidationStarts() {
        String schema = "qa_v231_empty_" + UUID.randomUUID().toString().replace("-", "");
        try {
            Flyway migration = migration(schema, null);
            migration.migrate();
            try (Connection connection = dataSource.getConnection()) {
                connection.setCatalog(schema);
                assertEquals("20", new org.springframework.jdbc.core.JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(connection, true))
                        .queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1", String.class));
            }
            startApplicationWithSchema(schema);
        } catch (Exception e) {
            if (e instanceof org.opentest4j.TestAbortedException aborted) throw aborted;
            if (schemaPermissionDenied(e)) Assumptions.abort("BLOCKED QA-01: MySQL lacks CREATE DATABASE privilege: " + rootCause(e).getMessage());
            throw new AssertionError("empty-schema migration or ddl-auto=validate startup failed", e);
        } finally {
            dropSchema(schema);
        }
    }

    @Test void qa02_migrationPreservesManualNotificationsFromV15() {
        String schema = "qa_v231_v15_" + UUID.randomUUID().toString().replace("-", "");
        try {
            Flyway toV15 = migration(schema, MigrationVersion.fromVersion("15"));
            toV15.migrate();
            String username = "qa-v15-" + UUID.randomUUID();
            long userId;
            try (Connection connection = dataSource.getConnection()) {
                connection.setCatalog(schema);
                var sql = new org.springframework.jdbc.core.JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(connection, true));
                sql.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ADMIN'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", username);
                userId = sql.queryForObject("SELECT id FROM users WHERE username=?", Long.class, username);
                sql.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,target_user_id,idempotency_key,request_fingerprint,created_by,created_at) VALUES('old manual','body',false,'ALL',NULL,NULL,?, ?, ?, NOW(6))",
                        UUID.randomUUID().toString(), "f".repeat(64), userId);
            }
            migration(schema, null).migrate();
            try (Connection connection = dataSource.getConnection()) {
                connection.setCatalog(schema);
                var sql = new org.springframework.jdbc.core.JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(connection, true));
                var row = sql.queryForMap("SELECT title, body, created_by, idempotency_key, reminder_date, reminder_debt, reminder_credit, reminder_due_date, reminder_archived_at FROM notifications");
                assertEquals("old manual", row.get("title"));
                assertEquals("body", row.get("body"));
                assertEquals(userId, ((Number) row.get("created_by")).longValue());
                assertNotNull(row.get("idempotency_key"));
                assertNull(row.get("reminder_date"));
                assertNull(row.get("reminder_debt"));
                assertNull(row.get("reminder_credit"));
                assertNull(row.get("reminder_due_date"));
                assertNull(row.get("reminder_archived_at"));
            }
        } catch (Exception e) {
            if (e instanceof org.opentest4j.TestAbortedException aborted) throw aborted;
            if (schemaPermissionDenied(e)) Assumptions.abort("BLOCKED QA-02: MySQL lacks CREATE DATABASE privilege: " + rootCause(e).getMessage());
            throw new AssertionError("V15 migration preservation check failed", e);
        } finally {
            dropSchema(schema);
        }
    }

    @Test void qa03_databaseRejectsInvalidReminderSourceRows() {
        long home = household();
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,created_at) VALUES('t','b',false,'ALL',NULL,NOW(6))"));
        long manual = user();
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,idempotency_key,request_fingerprint,created_by,created_at,reminder_archived_at) VALUES('t','b',false,'HOUSEHOLD',?,UUID(),REPEAT('f',64),?,NOW(6),NOW(6))", home, manual));
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,reminder_date,reminder_debt,reminder_credit,reminder_due_date,created_by,created_at) VALUES('t','b',true,'HOUSEHOLD',?,'2026-11-15',100,0,'2026-11-10',?,NOW(6))", home, manual));
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,reminder_date,reminder_credit,reminder_due_date,created_at) VALUES('t','b',true,'HOUSEHOLD',?,'2026-11-15',0,'2026-11-10',NOW(6))", home));
        assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,reminder_date,reminder_debt,reminder_credit,reminder_due_date,created_at) VALUES('t','b',true,'ALL','2026-11-15',100,0,'2026-11-10',NOW(6))"));
        notifications.createReminder(home, LocalDate.of(2026, 11, 15), new BigDecimal("100"), BigDecimal.ZERO, LocalDate.of(2026, 11, 10), "b");
        assertThrows(org.springframework.dao.DataAccessException.class, () -> notifications.createReminder(home, LocalDate.of(2026, 11, 15), new BigDecimal("100"), BigDecimal.ZERO, LocalDate.of(2026, 11, 10), "b"));
    }

    @Test void oneReminderPerHouseholdDateThenArchiveAfterOverdueDebtIsPaidWithoutAudit() {
        long accountant = user(), household = household(), invoice = invoice(accountant, household);
        LocalDate today = LocalDate.of(2026, 11, 15);
        int auditBefore = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class);

        reminders.processHousehold(household, today);
        reminders.processHousehold(household, today);

        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE target_household_id=? AND reminder_date=?", Integer.class, household, today));
        var reminder = jdbc.queryForMap("SELECT title, body, urgent, reminder_debt, reminder_credit, reminder_due_date, created_by, idempotency_key FROM notifications WHERE target_household_id=?", household);
        assertEquals("Nhắc nợ phí", reminder.get("title"));
        assertEquals("Còn nợ 1.500.000 VND, trong đó quá hạn 1.500.000 VND. Hạn nộp sớm nhất: 10/11/2026.", reminder.get("body"));
        assertEquals(Boolean.TRUE, reminder.get("urgent"));
        assertEquals(0, ((BigDecimal) reminder.get("reminder_credit")).compareTo(BigDecimal.ZERO));
        assertNull(reminder.get("created_by"));
        assertNull(reminder.get("idempotency_key"));
        assertEquals(auditBefore, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class));

        payments.receipt(invoice, new BigDecimal("1500000"), today, null, UUID.randomUUID().toString(), accountant);
        int afterPayment = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class);
        reminders.processHousehold(household, today);
        assertNotNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, household));
        assertEquals(afterPayment, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class));
        long resident = user();
        jdbc.update("UPDATE users SET role_id=(SELECT id FROM roles WHERE code='RESIDENT'), household_id=? WHERE id=?", household, resident);
        var actor = new AuthenticatedUser(resident, "resident", "Resident", "RESIDENT", household, false);
        var archived = notifications.resident(actor, 0, 20, true);
        var active = notifications.resident(actor, 0, 20, false);
        assertEquals(1, archived.totalElements());
        assertTrue(archived.content().getFirst().archived());
        assertNotNull(archived.content().getFirst().reminder());
        assertEquals(0, active.totalElements());
    }

    @Test void qa04_oneReminderCapturesDebtCreditDueDateAndContent() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));

        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));

        var row = jdbc.queryForMap("SELECT title, body, urgent, reminder_debt, reminder_credit, reminder_due_date, created_by FROM notifications WHERE target_household_id=?", household);
        assertEquals("Nhắc nợ phí", row.get("title"));
        assertEquals("Còn nợ 1.000.000 VND, trong đó quá hạn 1.000.000 VND. Hạn nộp sớm nhất: 10/11/2026.", row.get("body"));
        assertEquals(true, row.get("urgent"));
        assertEquals(0, ((BigDecimal) row.get("reminder_debt")).compareTo(new BigDecimal("1000000")));
        assertEquals(0, ((BigDecimal) row.get("reminder_credit")).compareTo(BigDecimal.ZERO));
        assertEquals("2026-11-10", row.get("reminder_due_date").toString());
        assertNull(row.get("created_by"));
    }

    @Test void qa05_waitsUntilOverdueThresholdDate() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));

        reminders.processHousehold(household, LocalDate.of(2026, 11, 14));
        assertEquals(0, reminderCount(household));
        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));
        assertEquals(1, reminderCount(household));
    }

    @Test void qa06_repeatsAtThirtyDaysFromPreviousReminder() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));

        reminders.processHousehold(household, LocalDate.of(2026, 12, 14));
        assertEquals(1, reminderCount(household));
        reminders.processHousehold(household, LocalDate.of(2026, 12, 15));
        assertEquals(2, reminderCount(household));
    }

    @Test void qa07_usesConfiguredMinimumRepeatAndOverdueDays() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        properties.setRepeatDays(7);
        properties.setOverdueDays(10);

        for (LocalDate date : List.of(LocalDate.of(2026, 11, 19), LocalDate.of(2026, 11, 20),
                LocalDate.of(2026, 11, 26), LocalDate.of(2026, 11, 27))) reminders.processHousehold(household, date);

        assertEquals(2, reminderCount(household));
        assertEquals(List.of("2026-11-20", "2026-11-27"), jdbc.queryForList(
                "SELECT CAST(reminder_date AS CHAR) FROM notifications WHERE target_household_id=? ORDER BY reminder_date", String.class, household));
    }

    @Test void qa08_schedulerUsesVietnamCalendarDateAtUtcBoundary() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        Instant beforeBoundary = Instant.parse("2026-11-14T16:59:00Z");
        when(clock.instant()).thenReturn(beforeBoundary);
        org.mockito.Mockito.doAnswer(i -> Clock.fixed(beforeBoundary, i.getArgument(0)))
                .when(clock).withZone(org.mockito.ArgumentMatchers.any());
        scheduler.run();
        assertEquals(0, reminderCount(household));

        Instant afterBoundary = Instant.parse("2026-11-14T17:30:00Z");
        when(clock.instant()).thenReturn(afterBoundary);
        org.mockito.Mockito.doAnswer(i -> Clock.fixed(afterBoundary, i.getArgument(0)))
                .when(clock).withZone(org.mockito.ArgumentMatchers.any());
        scheduler.run();
        assertEquals(List.of("2026-11-15"), jdbc.queryForList(
                "SELECT CAST(reminder_date AS CHAR) FROM notifications WHERE target_household_id=?", String.class, household));
    }

    @Test void qa09_persistsReminderDatesAsCalendarDates() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        TimeZone previous = TimeZone.getDefault();
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Asia/Ho_Chi_Minh"));
            reminders.processHousehold(household, LocalDate.of(2026, 11, 15));
            var dates = jdbc.queryForMap("SELECT CAST(reminder_date AS CHAR) AS reminder_date, CAST(reminder_due_date AS CHAR) AS due_date FROM notifications WHERE target_household_id=?", household);
            assertEquals("2026-11-15", dates.get("reminder_date"));
            assertEquals("2026-11-10", dates.get("due_date"));
            assertEquals(LocalDate.of(2026, 11, 15), notifications.latestReminderDate(household));
            long resident = residentUser(household);
            var actor = new AuthenticatedUser(resident, "resident", "Resident", "RESIDENT", household, false);
            entityManager.flush();
            entityManager.clear();
            var response = notifications.resident(actor, 0, 20, false);
            assertEquals("2026-11-10", response.content().getFirst().reminder().dueDate());
        } finally {
            TimeZone.setDefault(previous);
        }
    }

    @Test void qa10_repeatedRunOnSameDateKeepsOneReminder() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        LocalDate today = LocalDate.of(2026, 11, 15);

        reminders.processHousehold(household, today);
        reminders.processHousehold(household, today);

        assertEquals(1, reminderCount(household));
    }

    @Test @org.springframework.transaction.annotation.Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void qa11_twoConcurrentJobCallsCreateOneReminderForEachHousehold() throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            for (int run = 0; run < 20; run++) {
                long accountant = user(), household = household();
                long invoice = invoice(accountant, household, new BigDecimal("1000000"));
                var barrier = new CyclicBarrier(2);
                var first = pool.submit(() -> { barrier.await(); reminders.processHousehold(household, LocalDate.of(2026, 11, 15)); return null; });
                var second = pool.submit(() -> { barrier.await(); reminders.processHousehold(household, LocalDate.of(2026, 11, 15)); return null; });
                first.get(10, TimeUnit.SECONDS);
                second.get(10, TimeUnit.SECONDS);
                assertEquals(1, reminderCount(household));
                long period = jdbc.queryForObject("SELECT period_id FROM invoices WHERE id=?", Long.class, invoice);
                jdbc.update("DELETE FROM notifications WHERE target_household_id=?", household);
                jdbc.update("DELETE FROM payment_household_locks WHERE household_id=?", household);
                jdbc.update("DELETE FROM invoices WHERE id=?", invoice);
                jdbc.update("DELETE FROM billing_periods WHERE id=?", period);
                jdbc.update("DELETE FROM users WHERE id=?", accountant);
                jdbc.update("DELETE FROM households WHERE id=?", household);
            }
        }
    }

    @Test @org.springframework.transaction.annotation.Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void qa12_jobWaitsForPaymentLockAndReadsCommittedReceipt() throws Exception {
        long accountant = user();
        nonTransactionalAccountant = accountant;
        long household = household();
        nonTransactionalHousehold = household;
        long invoice = invoice(accountant, household, new BigDecimal("1000000"));
        nonTransactionalInvoice = invoice;
        var locked = new CountDownLatch(1);
        var allowReceipt = new CountDownLatch(1);
        var jobStarted = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var payment = pool.submit(() -> new TransactionTemplate(transactionManager).execute(status -> {
                jdbc.update("INSERT INTO payment_household_locks (household_id) VALUES (?) ON DUPLICATE KEY UPDATE household_id=payment_household_locks.household_id", household);
                jdbc.queryForObject("SELECT household_id FROM payment_household_locks WHERE household_id=? FOR UPDATE", Long.class, household);
                locked.countDown();
                try {
                    if (!allowReceipt.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("receipt test timed out");
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(e);
                }
                payments.receipt(invoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);
                return null;
            }));
            assertTrue(locked.await(5, TimeUnit.SECONDS));
            var job = pool.submit(() -> { jobStarted.countDown(); reminders.processHousehold(household, LocalDate.of(2026, 11, 15)); });
            assertTrue(jobStarted.await(5, TimeUnit.SECONDS));
            Thread.sleep(100);
            assertFalse(job.isDone());
            allowReceipt.countDown();
            payment.get(10, TimeUnit.SECONDS);
            job.get(10, TimeUnit.SECONDS);
        } finally {
            allowReceipt.countDown();
        }
        assertEquals(0, reminderCount(household));
    }

    @Test void qa13_paidCancelledAndUnissuedInvoicesDoNotTriggerReminders() {
        long accountant = user();
        long paidHousehold = household(), cancelledHousehold = household(), draftHousehold = household();
        long paidInvoice = invoice(accountant, paidHousehold, new BigDecimal("1000000"));
        long cancelledInvoice = invoice(accountant, cancelledHousehold, new BigDecimal("1000000"));
        long draftInvoice = invoice(accountant, draftHousehold, new BigDecimal("1000000"));
        payments.receipt(paidInvoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);
        jdbc.update("UPDATE invoices SET status='CANCELLED' WHERE id=?", cancelledInvoice);
        long period = jdbc.queryForObject("SELECT period_id FROM invoices WHERE id=?", Long.class, draftInvoice);
        jdbc.update("UPDATE billing_periods SET status='DRAFT' WHERE id=?", period);

        for (long home : List.of(paidHousehold, cancelledHousehold, draftHousehold)) reminders.processHousehold(home, LocalDate.of(2026, 11, 15));

        assertEquals(0, reminderCount(paidHousehold) + reminderCount(cancelledHousehold) + reminderCount(draftHousehold));
    }

    @Test void qa14_partialReceiptLeavesOnlyRemainingDebtInReminder() {
        long accountant = user(), household = household();
        long invoice = invoice(accountant, household, new BigDecimal("1000000"));
        payments.receipt(invoice, new BigDecimal("400000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));

        assertEquals(0, ((BigDecimal) jdbc.queryForObject("SELECT reminder_debt FROM notifications WHERE target_household_id=?", BigDecimal.class, household))
                .compareTo(new BigDecimal("600000")));
    }

    @Test void qa15_paidReminderIsArchivedWithoutCreatingAnotherReminder() {
        long accountant = user(), household = household();
        long invoice = invoice(accountant, household, new BigDecimal("1000000"));
        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));
        payments.receipt(invoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        reminders.processHousehold(household, LocalDate.of(2026, 12, 15));

        assertEquals(1, reminderCount(household));
        assertNotNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, household));
    }

    @Test void qa16_newCurrentDebtDoesNotChangeOverdueAmountOrDueDateInReminder() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        invoice(accountant, household, new BigDecimal("500000"), LocalDate.of(2026, 12, 10));

        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));

        var row = jdbc.queryForMap("SELECT reminder_debt, reminder_due_date, body FROM notifications WHERE target_household_id=?", household);
        assertEquals(0, ((BigDecimal) row.get("reminder_debt")).compareTo(new BigDecimal("1500000")));
        assertEquals("2026-11-10", row.get("reminder_due_date").toString());
        assertTrue(row.get("body").toString().contains("trong đó quá hạn 1.000.000 VND"));
    }

    @Test void qa17_creditAtOrAboveTotalDebtSuppressesReminder() {
        long accountant = user();
        long h = household(), k = household();
        long hCreditSource = invoice(accountant, h, new BigDecimal("1000000"), LocalDate.of(2026, 12, 10));
        long hDebt = invoice(accountant, h, new BigDecimal("1000000"));
        payments.receipt(hCreditSource, new BigDecimal("2000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);
        long kCreditSource = invoice(accountant, k, new BigDecimal("1000000"), LocalDate.of(2026, 12, 10));
        long kDebt = invoice(accountant, k, new BigDecimal("1200000"));
        payments.receipt(kCreditSource, new BigDecimal("2200000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        reminders.processHousehold(h, LocalDate.of(2026, 11, 15));
        reminders.processHousehold(k, LocalDate.of(2026, 11, 15));

        assertEquals(new BigDecimal("1000000"), payments.credit(h));
        assertEquals(new BigDecimal("1200000"), payments.credit(k));
        assertEquals(0, reminderCount(h) + reminderCount(k));
    }

    @Test void qa18_positiveCreditBelowTotalDebtSendsWithoutQr() {
        long accountant = user(), household = household();
        long creditSource = invoice(accountant, household, new BigDecimal("1000000"), LocalDate.of(2026, 12, 10));
        invoice(accountant, household, new BigDecimal("1000000"));
        invoice(accountant, household, new BigDecimal("500000"), LocalDate.of(2026, 12, 10));
        payments.receipt(creditSource, new BigDecimal("2200000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));

        var row = jdbc.queryForMap("SELECT reminder_debt, reminder_credit, body FROM notifications WHERE target_household_id=?", household);
        assertEquals(new BigDecimal("1500000"), row.get("reminder_debt"));
        assertEquals(new BigDecimal("1200000"), row.get("reminder_credit"));
        assertTrue(row.get("body").toString().contains("Còn nợ 1.500.000 VND"));
        assertTrue(row.get("body").toString().contains("Số dư nộp thừa: 1.200.000 VND"));
        long resident = residentUser(household);
        var actor = new AuthenticatedUser(resident, "resident", "Resident", "RESIDENT", household, false);
        assertFalse(notifications.resident(actor, 0, 20, false).content().getFirst().reminder().qrAvailable());
    }

    @Test void qa24_inactiveHouseholdWithOverdueDebtIsReminded() {
        long accountant = user(), household = inactiveHousehold();
        invoice(accountant, household, new BigDecimal("1000000"));
        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));
        assertEquals(1, reminderCount(household));
    }

    @Test void qa25_pendingPaymentRequestDoesNotSuppressDebtReminder() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        long resident = user();
        jdbc.update("UPDATE users SET role_id=(SELECT id FROM roles WHERE code='RESIDENT'), household_id=? WHERE id=?", household, resident);
        var actor = new AuthenticatedUser(resident, "resident", "Resident", "RESIDENT", household, false);
        var request = paymentRequests.create(null, UUID.randomUUID().toString(), actor);
        assertEquals("PENDING", request.status());

        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));

        assertEquals(1, reminderCount(household));
        assertEquals("PENDING", jdbc.queryForObject("SELECT status FROM payment_requests WHERE id=?", String.class, request.requestId()));
    }

    @Test void qa26_householdWithoutResidentAccountWithOverdueDebtIsReminded() {
        long accountant = user(), household = household();
        invoice(accountant, household, new BigDecimal("1000000"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE household_id=? AND role_id=(SELECT id FROM roles WHERE code='RESIDENT')", Integer.class, household));
        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));
        assertEquals(1, reminderCount(household));
    }

    @Test void qa27_schedulerContinuesAfterOneHouseholdWriteFails(CapturedOutput output) {
        long accountant = user(), failedHousehold = household(), nextHousehold = household();
        invoice(accountant, failedHousehold, new BigDecimal("1000000"));
        invoice(accountant, nextHousehold, new BigDecimal("1000000"));
        doAnswer(invocation -> {
            if (invocation.getArgument(0, Long.class) == failedHousehold) throw new IllegalStateException("sensitive body 1000000");
            return invocation.callRealMethod();
        }).when(notifications).createReminder(anyLong(), any(), any(), any(), any(), anyString());

        scheduler.run();

        assertEquals(0, reminderCount(failedHousehold));
        assertEquals(1, reminderCount(nextHousehold));
        assertTrue(output.getOut().contains("householdId=" + failedHousehold + " exception=IllegalStateException"));
        assertFalse(output.getOut().contains("sensitive body 1000000"));
    }

    @Test void qa23_reminderCreateAndArchiveDoNotWriteAuditRows() {
        long accountant = user(), household = household();
        long invoice = invoice(accountant, household, new BigDecimal("1000000"));
        int before = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class);
        reminders.processHousehold(household, LocalDate.of(2026, 11, 15));
        assertEquals(before, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class));
        payments.receipt(invoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);
        int afterReceipt = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class);
        reminders.processHousehold(household, LocalDate.of(2026, 11, 16));
        assertEquals(afterReceipt, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Integer.class));
    }

    private int reminderCount(long household) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE target_household_id=? AND reminder_date IS NOT NULL", Integer.class, household);
    }

    private long user() {
        String username = "reminder-it-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", username);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, username);
    }

    private long residentUser(long household) {
        long resident = user();
        jdbc.update("UPDATE users SET role_id=(SELECT id FROM roles WHERE code='RESIDENT'), household_id=? WHERE id=?", household, resident);
        return resident;
    }

    private long household() {
        return household("ACTIVE");
    }

    private long inactiveHousehold() {
        return household("INACTIVE");
    }

    private long household(String status) {
        String code = "reminder-it-" + UUID.randomUUID();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 30, ?, NOW(6), NOW(6))", code, code, status);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, code);
    }

    private long invoice(long actor, long household) {
        return invoice(actor, household, new BigDecimal("1500000"));
    }

    private long invoice(long actor, long household, BigDecimal total) {
        return invoice(actor, household, total, LocalDate.of(2026, 11, 10));
    }

    private long invoice(long actor, long household, BigDecimal total, LocalDate dueDate) {
        int year = 2100 + Math.floorMod(UUID.randomUUID().hashCode(), 7800);
        String period = String.format("%04d-%02d", year, 1 + Math.floorMod(UUID.randomUUID().hashCode(), 12));
        jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at, issued_by, issued_at) VALUES (?, ?, 'ISSUED', 0, 1, 0, ?, NOW(6), ?, '2026-11-01 00:00:00')", period, dueDate, actor, actor);
        long periodId = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?", Long.class, period);
        jdbc.update("INSERT INTO invoices (period_id, household_id, household_code, apartment_code, due_date, total, status, issued_at) VALUES (?, ?, 'TEST', 'TEST', ?, ?, 'ISSUED', '2026-11-01 00:00:00')", periodId, household, dueDate, total);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=?", Long.class, periodId);
    }

    private Flyway migration(String schema, MigrationVersion target) {
        var configuration = Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema)
                .createSchemas(true).locations("classpath:db/migration");
        if (target != null) configuration.target(target);
        return configuration.load();
    }

    private void startApplicationWithSchema(String schema) throws Exception {
        String url;
        try (Connection connection = dataSource.getConnection()) {
            String catalog = connection.getCatalog();
            url = connection.getMetaData().getURL().replace("/" + catalog + "?", "/" + schema + "?");
        }
        HikariDataSource hikari = dataSource.unwrap(HikariDataSource.class);
        try (var context = new SpringApplicationBuilder(BlueMoonApplication.class).web(WebApplicationType.NONE).run(
                "--spring.datasource.url=" + url,
                "--spring.datasource.username=" + hikari.getUsername(),
                "--spring.datasource.password=" + hikari.getPassword(),
                "--spring.flyway.schemas=" + schema,
                "--spring.flyway.default-schema=" + schema,
                "--spring.flyway.create-schemas=true",
                "--spring.jpa.hibernate.ddl-auto=validate",
                "--spring.main.web-application-type=none",
                "--spring.session.jdbc.initialize-schema=never",
                "--spring.sql.init.mode=never",
                "--app.reminder.enabled=false",
                "--logging.level.root=ERROR")) {
            assertNotNull(context.getBean(DataSource.class));
        }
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
            if (cause instanceof java.sql.SQLException sql && (sql.getErrorCode() == 1044 || sql.getErrorCode() == 1045 || sql.getErrorCode() == 1142)) return true;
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
