package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.payment.application.DebtReminderService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.notification.application.NotificationService;

@SpringBootTest
@Transactional
class DebtReminderIT {
    @Autowired JdbcTemplate jdbc;
    @Autowired DebtReminderService reminders;
    @Autowired PaymentService payments;
    @Autowired NotificationService notifications;
    @MockitoBean Clock clock;
    private final Instant now = Instant.parse("2026-11-15T01:00:00Z");

    @BeforeEach void fixedClock() {
        when(clock.instant()).thenReturn(now);
        when(clock.withZone(org.mockito.ArgumentMatchers.any())).thenAnswer(i -> Clock.fixed(now, i.getArgument(0)));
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
        assertEquals(1, ((Number) reminder.get("urgent")).intValue());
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

    private long user() {
        String username = "reminder-it-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", username);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, username);
    }

    private long household() {
        String code = "reminder-it-" + UUID.randomUUID();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 30, 'INACTIVE', NOW(6), NOW(6))", code, code);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, code);
    }

    private long invoice(long actor, long household) {
        int year = 2100 + Math.floorMod(UUID.randomUUID().hashCode(), 7800);
        String period = String.format("%04d-%02d", year, 1 + Math.floorMod(UUID.randomUUID().hashCode(), 12));
        jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at, issued_by, issued_at) VALUES (?, '2026-11-10', 'ISSUED', 0, 1, 0, ?, NOW(6), ?, '2026-11-01 00:00:00')", period, actor, actor);
        long periodId = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?", Long.class, period);
        jdbc.update("INSERT INTO invoices (period_id, household_id, household_code, apartment_code, due_date, total, status, issued_at) VALUES (?, ?, 'TEST', 'TEST', '2026-11-10', 1500000, 'ISSUED', '2026-11-01 00:00:00')", periodId, household);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=?", Long.class, periodId);
    }
}
