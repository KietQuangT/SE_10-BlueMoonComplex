package vn.edu.se10.bluemoon.notification;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.junit.jupiter.api.extension.ExtendWith;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.DebtReminderService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;
import vn.edu.se10.bluemoon.notification.api.NotificationController.SendNotificationRequest;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.notification.persistence.NotificationRepository;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@ExtendWith(OutputCaptureExtension.class)
class NotificationIT {
    @Autowired JdbcTemplate jdbc;
    @Autowired NotificationService notifications;
    @Autowired NotificationRepository repository;
    @Autowired DebtReminderService reminderService;
    @Autowired PaymentService payments;
    @Autowired MockMvc mvc;
    @MockitoBean Clock clock;
    @MockitoSpyBean AuditService audit;
    private String prefix;

    @BeforeEach void setup() {
        cleanReminderFixturesFromEarlierRuns();
        prefix = "ntf-" + UUID.randomUUID();
        useClock(Instant.parse("2026-11-15T01:00:00Z"));
    }

    private void useClock(Instant instant) {
        when(clock.instant()).thenReturn(instant);
        doAnswer(i -> Clock.fixed(clock.instant(), i.getArgument(0))).when(clock).withZone(any());
    }

    private void cleanReminderFixturesFromEarlierRuns() {
        var homes = jdbc.queryForList("SELECT id FROM households WHERE household_code LIKE 'reminder-it-%'", Long.class);
        if (homes.isEmpty()) return;
        var marks = String.join(",", java.util.Collections.nCopies(homes.size(), "?"));
        Object[] args = homes.toArray();
        var periods = jdbc.queryForList("SELECT DISTINCT period_id FROM invoices WHERE household_id IN (" + marks + ")", Long.class, args);
        var invoices = jdbc.queryForList("SELECT id FROM invoices WHERE household_id IN (" + marks + ")", Long.class, args);
        jdbc.update("DELETE FROM notifications WHERE target_household_id IN (" + marks + ")", args);
        jdbc.update("DELETE FROM payment_household_locks WHERE household_id IN (" + marks + ")", args);
        if (!invoices.isEmpty()) {
            var invoiceMarks = String.join(",", java.util.Collections.nCopies(invoices.size(), "?"));
            var receiptIds = jdbc.queryForList("SELECT id FROM payment_receipts WHERE invoice_id IN (" + invoiceMarks + ")", Long.class, invoices.toArray());
            if (!receiptIds.isEmpty()) {
                var receiptMarks = String.join(",", java.util.Collections.nCopies(receiptIds.size(), "?"));
                var allocationIds = jdbc.queryForList("SELECT id FROM payment_credit_allocations WHERE invoice_id IN (" + invoiceMarks + ")", Long.class, invoices.toArray());
                if (!allocationIds.isEmpty()) {
                    var allocationMarks = String.join(",", java.util.Collections.nCopies(allocationIds.size(), "?"));
                    jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE allocation_id IN (" + allocationMarks + ")", allocationIds.toArray());
                    jdbc.update("DELETE FROM payment_credit_allocations WHERE id IN (" + allocationMarks + ")", allocationIds.toArray());
                }
                jdbc.update("DELETE FROM payment_credit_allocation_sources WHERE receipt_id IN (" + receiptMarks + ")", receiptIds.toArray());
                jdbc.update("DELETE FROM payment_receipts WHERE id IN (" + receiptMarks + ")", receiptIds.toArray());
            }
        }
        jdbc.update("DELETE FROM invoices WHERE household_id IN (" + marks + ")", args);
        if (!periods.isEmpty()) {
            var periodMarks = String.join(",", java.util.Collections.nCopies(periods.size(), "?"));
            jdbc.update("DELETE FROM billing_periods WHERE id IN (" + periodMarks + ")", periods.toArray());
        }
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (SELECT id FROM users WHERE username LIKE 'reminder-it-%')");
        jdbc.update("DELETE FROM users WHERE username LIKE 'reminder-it-%'");
        jdbc.update("DELETE FROM households WHERE id IN (" + marks + ")", args);
    }

    @AfterEach void clean() {
        var userIds = jdbc.queryForList("select id from users where username like ?", Long.class, prefix + "%");
        var householdIds = jdbc.queryForList("select id from households where household_code like ?", Long.class, prefix + "%");
        var invoiceIds = householdIds.isEmpty() ? List.<Long>of() : jdbc.queryForList(
                "select id from invoices where household_id in (" + String.join(",", java.util.Collections.nCopies(householdIds.size(), "?")) + ")",
                Long.class, householdIds.toArray());
        var periodIds = invoiceIds.isEmpty() ? List.<Long>of() : jdbc.queryForList(
                "select distinct period_id from invoices where id in (" + String.join(",", java.util.Collections.nCopies(invoiceIds.size(), "?")) + ")",
                Long.class, invoiceIds.toArray());
        if (!householdIds.isEmpty()) {
            var marks = String.join(",", java.util.Collections.nCopies(householdIds.size(), "?"));
            jdbc.update("delete from notifications where target_household_id in (" + marks + ")", householdIds.toArray());
        }
        if (!invoiceIds.isEmpty()) {
            var marks = String.join(",", java.util.Collections.nCopies(invoiceIds.size(), "?"));
            var allocationIds = jdbc.queryForList("select id from payment_credit_allocations where invoice_id in (" + marks + ")", Long.class, invoiceIds.toArray());
            if (!allocationIds.isEmpty()) {
                var allocationMarks = String.join(",", java.util.Collections.nCopies(allocationIds.size(), "?"));
                jdbc.update("delete from payment_credit_allocation_sources where allocation_id in (" + allocationMarks + ")", allocationIds.toArray());
                jdbc.update("delete from payment_credit_allocations where id in (" + allocationMarks + ")", allocationIds.toArray());
            }
            var receiptIds = jdbc.queryForList("select id from payment_receipts where invoice_id in (" + marks + ")", Long.class, invoiceIds.toArray());
            if (!receiptIds.isEmpty()) {
                var receiptMarks = String.join(",", java.util.Collections.nCopies(receiptIds.size(), "?"));
                jdbc.update("delete from payment_credit_allocation_sources where receipt_id in (" + receiptMarks + ")", receiptIds.toArray());
                jdbc.update("delete from payment_receipts where id in (" + receiptMarks + ")", receiptIds.toArray());
            }
            jdbc.update("delete from invoices where id in (" + marks + ")", invoiceIds.toArray());
        }
        if (!periodIds.isEmpty()) {
            var marks = String.join(",", java.util.Collections.nCopies(periodIds.size(), "?"));
            jdbc.update("delete from billing_periods where id in (" + marks + ")", periodIds.toArray());
        }
        if (!userIds.isEmpty()) {
            var marks = String.join(",", java.util.Collections.nCopies(userIds.size(), "?"));
            var notificationIds = jdbc.queryForList("select id from notifications where created_by in (" + marks + ")", Long.class, userIds.toArray());
            jdbc.update("delete from audit_log where actor_user_id in (" + marks + ")", userIds.toArray());
            if (!notificationIds.isEmpty()) {
                var idMarks = String.join(",", java.util.Collections.nCopies(notificationIds.size(), "?"));
                jdbc.update("delete from audit_log where entity_type='Notification' and entity_id in (" + idMarks + ")", notificationIds.stream().map(String::valueOf).toArray());
                jdbc.update("delete from notifications where id in (" + idMarks + ")", notificationIds.toArray());
            }
            jdbc.update("delete from users where id in (" + marks + ")", userIds.toArray());
        }
        if (!householdIds.isEmpty()) {
            var marks = String.join(",", java.util.Collections.nCopies(householdIds.size(), "?"));
            jdbc.update("delete from payment_household_locks where household_id in (" + marks + ")", householdIds.toArray());
        }
        jdbc.update("delete from households where household_code like ?", prefix + "%");
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        reset(target);
    }

    @Test void schemaRejectsEveryInvalidTargetAndForeignKey() {
        long admin = user(prefix + "-admin", "ADMIN", null);
        long home = household(prefix + "-home", "ACTIVE");
        long resident = user(prefix + "-resident", "RESIDENT", home);
        String key = UUID.randomUUID().toString();
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "ALL", home, null, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "HOUSEHOLD", null, null, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "HOUSEHOLD", home, resident, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "ACCOUNT", null, null, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "X", null, null, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "ALL", null, null, null, Instant.now()));
        rawNotification(admin, key, "ALL", null, null, null, null);
        assertDbRejects(() -> rawNotification(admin, key, "ALL", null, null, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "HOUSEHOLD", Long.MAX_VALUE, null, null, null));
        assertDbRejects(() -> rawNotification(admin, UUID.randomUUID().toString(), "ACCOUNT", null, Long.MAX_VALUE, null, null));
    }

    @Test void audienceIsScopedAndResidentJsonHidesSenderAndTarget() throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null);
        long homeA = household(prefix + "-a", "ACTIVE"), homeB = household(prefix + "-b", "ACTIVE");
        long a1 = user(prefix + "-a1", "RESIDENT", homeA), a2 = user(prefix + "-a2", "RESIDENT", homeA), b1 = user(prefix + "-b1", "RESIDENT", homeB);
        var all = send(admin, "ALL", null, null, "all title", "all body", false);
        var byHome = send(admin, "HOUSEHOLD", homeA, null, "home title", "home body", true);
        var privateA = send(admin, "ACCOUNT", null, a1, "a title", "a body", false);
        var privateB = send(admin, "ACCOUNT", null, b1, "secret n4 title", "secret n4 body", false);
        assertEquals(Set.of(all, byHome, privateA), ids(a1, homeA));
        assertEquals(Set.of(all, byHome), ids(a2, homeA));
        assertEquals(Set.of(all, privateB), ids(b1, homeB));
        String jsonA1 = residentGet(a1, homeA);
        var a1Content = tools.jackson.databind.json.JsonMapper.builder().build().readTree(jsonA1).path("content");
        for (var item : a1Content) assertNotEquals(privateB, item.path("id").asLong());
        assertFalse(jsonA1.contains("secret n4 title"));
        assertFalse(jsonA1.contains("createdBy"));
        assertFalse(jsonA1.contains("householdId"));
        assertFalse(jsonA1.contains("userId"));
    }

    @Test void qa19_residentReminderResponseIsHouseholdScopedAndOmitsPrivateFields() throws Exception {
        long homeA = household(prefix + "-qa19-a", "ACTIVE"), homeB = household(prefix + "-qa19-b", "ACTIVE");
        long residentA = user(prefix + "-qa19-ra", "RESIDENT", homeA), residentB = user(prefix + "-qa19-rb", "RESIDENT", homeB);
        notifications.createReminder(homeA, LocalDate.of(2026, 11, 15), new BigDecimal("1000000"), BigDecimal.ZERO,
                LocalDate.of(2026, 11, 10), "qa19 reminder A");
        notifications.createReminder(homeB, LocalDate.of(2026, 11, 15), new BigDecimal("2000000"), BigDecimal.ZERO,
                LocalDate.of(2026, 11, 10), "qa19 reminder B");

        String jsonA = residentGet(residentA, homeA);
        var contentA = tools.jackson.databind.json.JsonMapper.builder().build().readTree(jsonA).path("content");
        assertEquals(1, contentA.size());
        var residentReminder = contentA.get(0).path("reminder");
        assertEquals("1000000", residentReminder.path("debtAmount").asString());
        assertEquals("0", residentReminder.path("creditAmount").asString());
        assertEquals("2026-11-10", residentReminder.path("dueDate").asString());
        assertTrue(residentReminder.path("qrAvailable").asBoolean());
        assertFalse(jsonA.contains("qa19 reminder B"));
        assertFalse(jsonA.contains("createdBy"));
        assertFalse(jsonA.contains("userId"));
        assertFalse(jsonA.contains("householdId"));
        var contentB = tools.jackson.databind.json.JsonMapper.builder().build().readTree(residentGet(residentB, homeB)).path("content");
        assertEquals(1, contentB.size());
        assertEquals("2000000", contentB.get(0).path("reminder").path("debtAmount").asString());
    }

    @Test void qa20_adminResponseIncludesNullableCreatorAndReminderMetadata() throws Exception {
        long admin = user(prefix + "-qa20-admin", "ADMIN", null), home = household(prefix + "-qa20-home", "ACTIVE");
        notifications.createReminder(home, LocalDate.of(2026, 11, 15), new BigDecimal("1000000"), BigDecimal.ZERO,
                LocalDate.of(2026, 11, 10), "qa20 reminder");
        send(admin, "ALL", null, null, "qa20 manual", "body", false);

        var result = mvc.perform(get("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))))
                .andExpect(status().isOk()).andReturn();
        var content = tools.jackson.databind.json.JsonMapper.builder().build().readTree(result.getResponse().getContentAsString()).path("content");
        var reminder = java.util.stream.StreamSupport.stream(content.spliterator(), false)
                .filter(item -> item.path("title").asString().equals("Nhắc nợ phí")).findFirst().orElseThrow();
        assertTrue(reminder.get("createdBy").isNull());
        assertFalse(reminder.get("reminder").isNull());
        assertEquals("1000000", reminder.path("reminder").path("debtAmount").asString());
        assertEquals("0", reminder.path("reminder").path("creditAmount").asString());
        assertEquals("2026-11-10", reminder.path("reminder").path("dueDate").asString());
        assertTrue(reminder.path("reminder").path("qrAvailable").asBoolean());
        var manual = java.util.stream.StreamSupport.stream(content.spliterator(), false)
                .filter(item -> item.path("title").asString().equals("qa20 manual")).findFirst().orElseThrow();
        assertTrue(manual.get("reminder").isNull());
    }

    @Test void qa22_notificationEndpointsEnforceAuthenticationAndRoles() throws Exception {
        long home = household(prefix + "-qa22-home", "ACTIVE");
        long resident = user(prefix + "-qa22-resident", "RESIDENT", home), accountant = user(prefix + "-qa22-accountant", "ACCOUNTANT", null);
        mvc.perform(get("/api/v1/notifications")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/notifications").with(authentication(auth(accountant, "ACCOUNTANT", null)))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/notifications").with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/resident/notifications").param("archived", "true")
                .with(authentication(auth(user(prefix + "-qa22-admin", "ADMIN", null), "ADMIN", null)))).andExpect(status().isForbidden());
    }

    @Test void qa21_adminCanRevokeReminderAndResidentsNoLongerSeeIt() throws Exception {
        long home = household(prefix + "-qa21-home", "ACTIVE"), admin = user(prefix + "-qa21-admin", "ADMIN", null);
        long resident = user(prefix + "-qa21-resident", "RESIDENT", home);
        var reminder = notifications.createReminder(home, LocalDate.of(2026, 11, 15), new BigDecimal("1000000"), BigDecimal.ZERO,
                LocalDate.of(2026, 11, 10), "qa21 reminder");
        long id = reminder.getId();

        mvc.perform(post("/api/v1/notifications/{id}/revoke", id).with(authentication(auth(admin, "ADMIN", null))).with(csrf()))
                .andExpect(status().isOk());
        assertEquals(1, count("select count(*) from audit_log where action='NOTIFICATION_REVOKED' and entity_type='Notification' and entity_id=?", Long.toString(id)));
        for (String archived : List.of("true", "false")) {
            var response = mvc.perform(get("/api/v1/resident/notifications").param("archived", archived)
                    .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
            assertFalse(response.getResponse().getContentAsString().contains("qa21 reminder"));
        }
        reminderService.processHousehold(home, LocalDate.of(2026, 11, 16));
        assertEquals(1, count("select count(*) from notifications where id=?", id));
    }

    @Test void qa32_residentSeesUnpersistedArchiveStateAndCanFilterBothLists() throws Exception {
        useClock(Instant.parse("2026-11-15T01:00:00Z"));
        long home = household(prefix + "-qa32-home", "ACTIVE"), resident = user(prefix + "-qa32-resident", "RESIDENT", home);
        long accountant = user(prefix + "-qa32-accountant", "ACCOUNTANT", null);
        long invoice = invoice(accountant, home, new BigDecimal("1000000"), LocalDate.of(2026, 11, 10));
        reminderService.processHousehold(home, LocalDate.of(2026, 11, 15));
        payments.receipt(invoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        var all = mvc.perform(get("/api/v1/resident/notifications").with(authentication(auth(resident, "RESIDENT", home))))
                .andExpect(status().isOk()).andReturn();
        var archived = mvc.perform(get("/api/v1/resident/notifications").param("archived", "true")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        var active = mvc.perform(get("/api/v1/resident/notifications").param("archived", "false")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        assertTrue(all.getResponse().getContentAsString().contains("Nhắc nợ phí"));
        assertTrue(archived.getResponse().getContentAsString().contains("Nhắc nợ phí"));
        assertFalse(active.getResponse().getContentAsString().contains("Nhắc nợ phí"));
        assertNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, home));
    }

    @Test void qa33_archivedReminderStaysArchivedAfterReceiptIsVoided() throws Exception {
        useClock(Instant.parse("2026-11-15T01:00:00Z"));
        long home = household(prefix + "-qa33-home", "ACTIVE"), accountant = user(prefix + "-qa33-accountant", "ACCOUNTANT", null);
        long resident = user(prefix + "-qa33-resident", "RESIDENT", home);
        long invoice = invoice(accountant, home, new BigDecimal("1000000"), LocalDate.of(2026, 11, 10));
        reminderService.processHousehold(home, LocalDate.of(2026, 11, 15));
        var receipt = payments.receipt(invoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        reminderService.processHousehold(home, LocalDate.of(2026, 11, 16));
        assertNotNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, home));
        payments.voidReceipt(receipt.receiptId(), "QA-33 void", UUID.randomUUID().toString(), accountant);

        var archived = mvc.perform(get("/api/v1/resident/notifications").param("archived", "true")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        assertTrue(archived.getResponse().getContentAsString().contains("Nhắc nợ phí"));
        assertNotNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, home));
    }

    @Test void qa34_currentDebtDoesNotKeepReminderActiveAfterOverdueInvoiceIsPaid() throws Exception {
        useClock(Instant.parse("2026-11-15T01:00:00Z"));
        long home = household(prefix + "-qa34-home", "ACTIVE"), resident = user(prefix + "-qa34-resident", "RESIDENT", home);
        long accountant = user(prefix + "-qa34-accountant", "ACCOUNTANT", null);
        long overdue = invoice(accountant, home, new BigDecimal("1000000"), LocalDate.of(2026, 11, 10));
        invoice(accountant, home, new BigDecimal("500000"), LocalDate.of(2026, 12, 10));
        reminderService.processHousehold(home, LocalDate.of(2026, 11, 15));
        payments.receipt(overdue, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        var archived = mvc.perform(get("/api/v1/resident/notifications").param("archived", "true")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        assertTrue(archived.getResponse().getContentAsString().contains("Nhắc nợ phí"));
        assertNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, home));
    }

    @Test void qa35_partialOverduePaymentKeepsReminderActiveAfterResidentViewAndJob() throws Exception {
        useClock(Instant.parse("2026-11-15T01:00:00Z"));
        long home = household(prefix + "-qa35-home", "ACTIVE"), resident = user(prefix + "-qa35-resident", "RESIDENT", home);
        long accountant = user(prefix + "-qa35-accountant", "ACCOUNTANT", null);
        long invoice = invoice(accountant, home, new BigDecimal("1000000"), LocalDate.of(2026, 11, 10));
        reminderService.processHousehold(home, LocalDate.of(2026, 11, 15));
        payments.receipt(invoice, new BigDecimal("400000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), accountant);

        var active = mvc.perform(get("/api/v1/resident/notifications").param("archived", "false")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        assertTrue(active.getResponse().getContentAsString().contains("Nhắc nợ phí"));
        reminderService.processHousehold(home, LocalDate.of(2026, 11, 15));
        assertNull(jdbc.queryForObject("SELECT reminder_archived_at FROM notifications WHERE target_household_id=?", java.sql.Timestamp.class, home));
        assertTrue(mvc.perform(get("/api/v1/resident/notifications").param("archived", "false")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn()
                .getResponse().getContentAsString().contains("Nhắc nợ phí"));
    }

    @Test void qa36_residentArchiveFilterPaginatesMixedRowsAndRejectsUnknownValue() throws Exception {
        long home = household(prefix + "-qa36-home", "ACTIVE"), resident = user(prefix + "-qa36-resident", "RESIDENT", home), admin = user(prefix + "-qa36-admin", "ADMIN", null);
        long invoice = invoice(admin, home, new BigDecimal("1000000"), LocalDate.of(2026, 11, 10));
        payments.receipt(invoice, new BigDecimal("1000000"), LocalDate.of(2026, 11, 15), null, UUID.randomUUID().toString(), admin);
        for (int day = 1; day <= 24; day++) notifications.createReminder(home, LocalDate.of(2026, 11, day), new BigDecimal("1000000"), BigDecimal.ZERO,
                LocalDate.of(2026, 10, 1), "qa36 reminder " + day);
        send(admin, "HOUSEHOLD", home, null, "qa36 manual", "manual", false);

        var archived = mvc.perform(get("/api/v1/resident/notifications").param("archived", "true").param("size", "10")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        var active = mvc.perform(get("/api/v1/resident/notifications").param("archived", "false").param("size", "10")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isOk()).andReturn();
        var mapper = tools.jackson.databind.json.JsonMapper.builder().build();
        assertEquals(24, mapper.readTree(archived.getResponse().getContentAsString()).path("totalElements").asInt());
        assertEquals(1, mapper.readTree(active.getResponse().getContentAsString()).path("totalElements").asInt());
        assertTrue(active.getResponse().getContentAsString().contains("qa36 manual"));
        mvc.perform(get("/api/v1/resident/notifications").param("archived", "abc")
                .with(authentication(auth(resident, "RESIDENT", home)))).andExpect(status().isBadRequest());
    }

    @Test void idempotencyIsPerAdminAndIncludesAllPayloadFields() throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null), otherAdmin = user(prefix + "-admin2", "ADMIN", null);
        long home = household(prefix + "-home", "ACTIVE"), resident = user(prefix + "-resident", "RESIDENT", home);
        String key = UUID.randomUUID().toString();
        String body = payload("ALL", null, null, "stable", "body", false);
        var first = postNotification(admin, key, body);
        var replay = postNotification(admin, key.toUpperCase(java.util.Locale.ROOT), body);
        assertEquals(201, first.getResponse().getStatus()); assertEquals(200, replay.getResponse().getStatus());
        long id = responseId(first), replayId = responseId(replay);
        assertEquals(id, replayId);
        assertEquals(1, count("select count(*) from notifications where created_by=? and idempotency_key=?", admin, key));
        assertEquals(1, count("select count(*) from audit_log where action='NOTIFICATION_SENT' and entity_type='Notification' and entity_id=?", Long.toString(id)));
        assertConflictApi(admin, key, payload("ALL", null, null, "changed title", "body", false));
        assertConflictApi(admin, key, payload("ALL", null, null, "stable", "body", true));
        assertConflictApi(admin, key, payload("HOUSEHOLD", home, null, "stable", "body", false));
        assertEquals(1, count("select count(*) from notifications where created_by=? and idempotency_key=?", admin, key));
        var otherAdminResult = postNotification(otherAdmin, key, body);
        assertEquals(201, otherAdminResult.getResponse().getStatus()); assertNotEquals(id, responseId(otherAdminResult));
        mvc.perform(post("/api/v1/notifications/{id}/revoke", id).with(authentication(auth(admin, "ADMIN", null))).with(csrf()))
                .andExpect(status().isOk());
        var afterRevoke = postNotification(admin, key, body);
        assertEquals(200, afterRevoke.getResponse().getStatus()); assertEquals(id, responseId(afterRevoke));
        assertEquals("REVOKED", tools.jackson.databind.json.JsonMapper.builder().build().readTree(afterRevoke.getResponse().getContentAsString()).get("status").asString());
        assertEquals(2, count("select count(*) from notifications where idempotency_key=?", key));
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentSameKeyCreatesOneRowAndOneAudit() throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null);
        try (var pool = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 10; i++) {
                String key = UUID.randomUUID().toString();
                var request = request("ALL", null, null, "Concurrent", "Same payload", true);
                var ready = new CountDownLatch(2); var start = new CountDownLatch(1);
                var body = "{\"title\":\"Concurrent\",\"body\":\"Same payload\",\"urgent\":true,\"targetType\":\"ALL\"}";
                var one = pool.submit(() -> { ready.countDown(); start.await(); return postNotification(admin, key, body); });
                var two = pool.submit(() -> { ready.countDown(); start.await(); return postNotification(admin, key, body); });
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS)); start.countDown();
                var a = one.get(20, java.util.concurrent.TimeUnit.SECONDS); var b = two.get(20, java.util.concurrent.TimeUnit.SECONDS);
                assertEquals(List.of(200, 201), java.util.stream.Stream.of(a.getResponse().getStatus(), b.getResponse().getStatus()).sorted().toList());
                var json = tools.jackson.databind.json.JsonMapper.builder().build();
                long aId = json.readTree(a.getResponse().getContentAsString()).get("id").asLong();
                long bId = json.readTree(b.getResponse().getContentAsString()).get("id").asLong();
                assertEquals(aId, bId);
                assertEquals(1, count("select count(*) from notifications where created_by=? and idempotency_key=?", admin, key));
                assertEquals(1, count("select count(*) from audit_log where action='NOTIFICATION_SENT' and entity_type='Notification' and entity_id=?", Long.toString(aId)));
            }
        }
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED) void revokeIsVisibleToAdminAndAtomicForConcurrentRequests() throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null), home = household(prefix + "-home", "ACTIVE"), resident = user(prefix + "-resident", "RESIDENT", home);
        long id = send(admin, "ALL", null, null, "revoke", "body", false);
        var adminAuth = auth(admin, "ADMIN", null);
        mvc.perform(post("/api/v1/notifications/{id}/revoke", id).with(authentication(adminAuth)).with(csrf()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REVOKED")).andExpect(jsonPath("$.revokedAt").exists()).andExpect(jsonPath("$.revokedBy").value(admin));
        assertFalse(ids(resident, home).contains(id));
        mvc.perform(get("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))))
                .andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("REVOKED")));
        mvc.perform(post("/api/v1/notifications/{id}/revoke", id).with(authentication(adminAuth)).with(csrf()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOTIFICATION_ALREADY_REVOKED"));
        mvc.perform(post("/api/v1/notifications/{id}/revoke", Long.MAX_VALUE).with(authentication(adminAuth)).with(csrf()))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOTIFICATION_NOT_FOUND"));
        long concurrentId = send(admin, "ALL", null, null, "concurrent revoke", "body", false);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var ready = new CountDownLatch(2); var start = new CountDownLatch(1);
            var one = pool.submit(() -> { ready.countDown(); start.await(); return mvc.perform(post("/api/v1/notifications/{id}/revoke", concurrentId).with(authentication(adminAuth)).with(csrf())).andReturn(); });
            var two = pool.submit(() -> { ready.countDown(); start.await(); return mvc.perform(post("/api/v1/notifications/{id}/revoke", concurrentId).with(authentication(adminAuth)).with(csrf())).andReturn(); });
            assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS)); start.countDown();
            var a = one.get(); var b = two.get();
            assertEquals(List.of(200, 409), java.util.stream.Stream.of(a.getResponse().getStatus(), b.getResponse().getStatus()).sorted().toList());
            var conflict = a.getResponse().getStatus() == 409 ? a : b;
            org.junit.jupiter.api.Assertions.assertEquals("NOTIFICATION_ALREADY_REVOKED", tools.jackson.databind.json.JsonMapper.builder().build()
                    .readTree(conflict.getResponse().getContentAsString()).get("code").asString());
        }
        assertEquals(1, count("select count(*) from audit_log where action='NOTIFICATION_REVOKED' and entity_type='Notification' and entity_id=?", Long.toString(concurrentId)));
    }

    @Test void residentCutoffIsCalendarTwelveMonthsAndKeepsRows() throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null), home = household(prefix + "-home", "ACTIVE"), resident = user(prefix + "-resident", "RESIDENT", home);
        Instant now = Instant.parse("2027-06-15T05:00:00Z"), cutoff = Instant.parse("2026-06-15T05:00:00Z");
        when(clock.instant()).thenReturn(now);
        long old = send(admin, "ALL", null, null, "old", "body", false), edge = send(admin, "ALL", null, null, "edge", "body", false), fresh = send(admin, "ALL", null, null, "fresh", "body", true);
        jdbc.update("update notifications set created_at=? where id=?", cutoff.minusSeconds(1), old);
        jdbc.update("update notifications set created_at=? where id=?", cutoff, edge);
        jdbc.update("update notifications set created_at=? where id=?", cutoff.plusSeconds(1), fresh);
        assertEquals(Set.of(edge, fresh), ids(resident, home));
        assertEquals(3, count("select count(*) from notifications where id in (?,?,?)", old, edge, fresh));
        var adminPage = notifications.admin(0, 100);
        assertTrue(adminPage.content().stream().map(n -> n.id()).collect(java.util.stream.Collectors.toSet()).containsAll(Set.of(old, edge, fresh)));
        mvc.perform(get("/api/v1/resident/notifications").with(authentication(auth(resident, "RESIDENT", home))))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.size").value(20)).andExpect(jsonPath("$.totalElements").value(2));
    }

    @Test @Transactional(propagation = Propagation.NOT_SUPPORTED) void auditFailureRollsBackSendAndRevokeAndSuccessUsesWhitelist() {
        long admin = user(prefix + "-admin", "ADMIN", null);
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("audit failed")).when(target).record(eq(admin), eq("NOTIFICATION_SENT"), eq("Notification"), anyString(), anyMap());
        assertThrows(IllegalStateException.class, () -> notifications.send(admin, UUID.randomUUID().toString(), request("ALL", null, null, "x", "secret", false)));
        assertEquals(0, count("select count(*) from notifications where created_by=?", admin));
        reset(target);
        long id = send(admin, "ALL", null, null, "title", "body", false);
        doThrow(new IllegalStateException("audit failed")).when(target).record(eq(admin), eq("NOTIFICATION_REVOKED"), eq("Notification"), eq(Long.toString(id)), anyMap());
        assertThrows(IllegalStateException.class, () -> notifications.revoke(admin, id));
        assertNull(jdbc.queryForObject("select revoked_at from notifications where id=?", java.sql.Timestamp.class, id));
        reset(target); notifications.revoke(admin, id);
        var row = jdbc.queryForMap("select actor_user_id, action, entity_type, entity_id, changes from audit_log where action='NOTIFICATION_REVOKED' and entity_id=?", Long.toString(id));
        assertEquals(admin, ((Number) row.get("actor_user_id")).longValue()); assertEquals("Notification", row.get("entity_type")); assertEquals(Long.toString(id), row.get("entity_id"));
        assertEquals(Map.of("status", "REVOKED"), parseChanges((String) row.get("changes")));
        var sent = jdbc.queryForMap("select actor_user_id, entity_type, entity_id, changes from audit_log where action='NOTIFICATION_SENT' and entity_id=?", Long.toString(id));
        assertEquals(admin, ((Number) sent.get("actor_user_id")).longValue()); assertEquals("Notification", sent.get("entity_type")); assertEquals(Long.toString(id), sent.get("entity_id"));
        assertTrue(parseChanges((String) sent.get("changes")).keySet().stream().allMatch(Set.of("targetType", "urgent", "targetHouseholdId", "targetUserId")::contains));
    }

    @Test void contentNeverAppearsInLogsAuditOrErrorBodies(CapturedOutput output) throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null); String marker = "QA62-MARKER-" + UUID.randomUUID(); String key = UUID.randomUUID().toString();
        var body = "{\"title\":\"" + marker + " title\",\"body\":\"" + marker + " body\",\"urgent\":false,\"targetType\":\"ALL\"}";
        mvc.perform(post("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))).with(csrf()).header("Idempotency-Key", key).contentType("application/json").content(body)).andExpect(status().isCreated());
        mvc.perform(post("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))).with(csrf()).header("Idempotency-Key", key).contentType("application/json").content(body)).andExpect(status().isOk());
        String conflict = body.replace(marker + " title", marker + " changed");
        mvc.perform(post("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))).with(csrf()).header("Idempotency-Key", key).contentType("application/json").content(conflict))
                .andExpect(status().isConflict()).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(marker))));
        String tooLong = "{\"title\":\"" + marker + "\",\"body\":\"" + "x".repeat(2001) + "\",\"urgent\":false,\"targetType\":\"ALL\"}";
        mvc.perform(post("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))).with(csrf()).header("Idempotency-Key", UUID.randomUUID().toString()).contentType("application/json").content(tooLong))
                .andExpect(status().isBadRequest()).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(marker))));
        mvc.perform(get("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null)))).andExpect(status().isOk());
        long id = jdbc.queryForObject("select id from notifications where created_by=? and title like ?", Long.class, admin, marker + "%");
        mvc.perform(post("/api/v1/notifications/{id}/revoke", id).with(authentication(auth(admin, "ADMIN", null))).with(csrf())).andExpect(status().isOk());
        assertFalse(output.getAll().contains(marker));
        assertFalse(jdbc.queryForList("select changes from audit_log where entity_type='Notification'", String.class).toString().contains(marker));
    }

    @Test void ineligibleTargetsReturnSpecifiedErrorsWithoutWrites() {
        long admin = user(prefix + "-admin", "ADMIN", null), inactiveHome = household(prefix + "-inactive", "INACTIVE"), activeHome = household(prefix + "-active", "ACTIVE");
        long inactiveResident = user(prefix + "-resident-inactive", "RESIDENT", activeHome), accountant = user(prefix + "-accountant", "ACCOUNTANT", null);
        jdbc.update("update users set status='INACTIVE' where id=?", inactiveResident);
        int beforeRows = count("select count(*) from notifications"), beforeAudit = count("select count(*) from audit_log where action='NOTIFICATION_SENT'");
        assertEquals("HOUSEHOLD_NOT_FOUND", assertThrows(NotFoundException.class, () -> notifications.send(admin, UUID.randomUUID().toString(), request("HOUSEHOLD", Long.MAX_VALUE, null, "t", "b", false))).code());
        assertEquals("HOUSEHOLD_INACTIVE", assertThrows(ConflictException.class, () -> notifications.send(admin, UUID.randomUUID().toString(), request("HOUSEHOLD", inactiveHome, null, "t", "b", false))).code());
        assertEquals("ACCOUNT_NOT_FOUND", assertThrows(NotFoundException.class, () -> notifications.send(admin, UUID.randomUUID().toString(), request("ACCOUNT", null, Long.MAX_VALUE, "t", "b", false))).code());
        assertEquals("ACCOUNT_NOT_ELIGIBLE", assertThrows(ConflictException.class, () -> notifications.send(admin, UUID.randomUUID().toString(), request("ACCOUNT", null, inactiveResident, "t", "b", false))).code());
        assertEquals("ACCOUNT_NOT_ELIGIBLE", assertThrows(ConflictException.class, () -> notifications.send(admin, UUID.randomUUID().toString(), request("ACCOUNT", null, accountant, "t", "b", false))).code());
        assertEquals(beforeRows, count("select count(*) from notifications")); assertEquals(beforeAudit, count("select count(*) from audit_log where action='NOTIFICATION_SENT'"));
    }

    @Test void paginationAndOrderingReturnTwentyThenFive() throws Exception {
        long admin = user(prefix + "-admin", "ADMIN", null), home = household(prefix + "-home", "ACTIVE"), resident = user(prefix + "-resident", "RESIDENT", home);
        var ids = new java.util.ArrayList<Long>();
        for (int i = 0; i < 25; i++) ids.add(send(admin, "ALL", null, null, "page-" + i, "body", i % 2 == 0));
        assertEquals(25, notifications.admin(0, 100).totalElements());
        var page0 = notifications.resident(new AuthenticatedUser(resident, prefix, "Test", "RESIDENT", home, false), 0, 20);
        var page1 = notifications.resident(new AuthenticatedUser(resident, prefix, "Test", "RESIDENT", home, false), 1, 20);
        assertEquals(20, page0.content().size()); assertEquals(5, page1.content().size()); assertEquals(25, page0.totalElements());
        var orderedItems = java.util.stream.Stream.concat(page0.content().stream(), page1.content().stream()).toList();
        List<Long> ordered = orderedItems.stream().map(n -> n.id()).toList();
        assertEquals(ids.size(), ordered.size());
        List<Long> expectedOrder = orderedItems.stream().sorted(java.util.Comparator
                .comparing(vn.edu.se10.bluemoon.notification.api.NotificationController.ResidentNotificationResponse::createdAt).reversed()
                .thenComparing(java.util.Comparator.comparing(vn.edu.se10.bluemoon.notification.api.NotificationController.ResidentNotificationResponse::id).reversed()))
                .map(n -> n.id()).toList();
        assertEquals(expectedOrder, ordered);
        mvc.perform(get("/api/v1/resident/notifications").with(authentication(auth(resident, "RESIDENT", home))))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.size").value(20)).andExpect(jsonPath("$.totalElements").value(25)).andExpect(jsonPath("$.content.length()").value(20));
        mvc.perform(get("/api/v1/resident/notifications?page=1").with(authentication(auth(resident, "RESIDENT", home))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.content.length()").value(5));
    }

    @Test void activeResidentInInactiveHouseholdStillSeesAllAndPersonalNotifications() {
        long admin = user(prefix + "-admin", "ADMIN", null), home = household(prefix + "-inactive", "INACTIVE"), resident = user(prefix + "-resident", "RESIDENT", home);
        long all = send(admin, "ALL", null, null, "all", "body", false);
        long personal = send(admin, "ACCOUNT", null, resident, "personal", "body", false);
        assertEquals(Set.of(all, personal), ids(resident, home));
    }

    private void assertDbRejects(Runnable write) { assertThrows(DataAccessException.class, write::run); }
    private void rawNotification(long admin, String key, String type, Long home, Long target, Long revokedBy, java.time.Instant revokedAt) {
        jdbc.update("insert into notifications(title,body,urgent,target_type,target_household_id,target_user_id,idempotency_key,request_fingerprint,created_by,created_at,revoked_by,revoked_at) values('t','b',false,?,?,?,?,?,?,now(6),?,?)",
                type, home, target, key, "f".repeat(64), admin, revokedBy, revokedAt);
    }
    private SendNotificationRequest request(String type, Long home, Long target, String title, String body, boolean urgent) {
        return new SendNotificationRequest(title, body, urgent, type, home, target);
    }
    private String payload(String type, Long home, Long target, String title, String body, boolean urgent) {
        String targetFields = (home == null ? "" : ",\"householdId\":" + home) + (target == null ? "" : ",\"userId\":" + target);
        return "{\"title\":\"" + title + "\",\"body\":\"" + body + "\",\"urgent\":" + urgent + ",\"targetType\":\"" + type + "\"" + targetFields + "}";
    }
    private void assertConflictApi(long admin, String key, String body) throws Exception {
        var result = postNotification(admin, key, body);
        assertEquals(409, result.getResponse().getStatus());
        assertEquals("IDEMPOTENCY_CONFLICT", tools.jackson.databind.json.JsonMapper.builder().build()
                .readTree(result.getResponse().getContentAsString()).get("code").asString());
    }
    private long responseId(MvcResult result) throws Exception {
        return tools.jackson.databind.json.JsonMapper.builder().build().readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }
    private MvcResult postNotification(long admin, String key, String body) throws Exception {
        return mvc.perform(post("/api/v1/notifications").with(authentication(auth(admin, "ADMIN", null))).with(csrf())
                .header("Idempotency-Key", key).contentType("application/json").content(body)).andReturn();
    }
    private long send(long admin, String type, Long home, Long target, String title, String body, boolean urgent) {
        return notifications.send(admin, UUID.randomUUID().toString(), request(type, home, target, title, body, urgent)).notification().getId();
    }
    private int count(String sql, Object... args) { return jdbc.queryForObject(sql, Integer.class, args); }
    private long household(String code, String status) {
        jdbc.update("insert into households(household_code,apartment_code,area_m2,status,created_at,updated_at) values(?,?,50,?,now(6),now(6))", code, code, status);
        return jdbc.queryForObject("select id from households where household_code=?", Long.class, code);
    }
    private long user(String username, String role, Long householdId) {
        jdbc.update("insert into users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) values((select id from roles where code=?),?,'test','Test','ACTIVE',?,now(6),now(6))", role, username, householdId);
        return jdbc.queryForObject("select id from users where username=?", Long.class, username);
    }
    private long invoice(long actor, long household, BigDecimal total, LocalDate dueDate) {
        int year = 2100 + Math.floorMod(UUID.randomUUID().hashCode(), 7800);
        String period = String.format("%04d-%02d", year, 1 + Math.floorMod(UUID.randomUUID().hashCode(), 12));
        jdbc.update("INSERT INTO billing_periods(period,due_date,status,version,revision,receipt_count,created_by,created_at,issued_by,issued_at) VALUES(?,?,'ISSUED',0,1,0,?,NOW(6),?,'2026-11-01 00:00:00')", period, dueDate, actor, actor);
        long periodId = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?", Long.class, period);
        jdbc.update("INSERT INTO invoices(period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) VALUES(?,?,'QA','QA',?,?, 'ISSUED','2026-11-01 00:00:00')", periodId, household, dueDate, total);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=?", Long.class, periodId);
    }
    private Set<Long> ids(long userId, long householdId) {
        return notifications.resident(new AuthenticatedUser(userId, "test", "Test", "RESIDENT", householdId, false), 0, 100)
                .content().stream().map(n -> n.id()).collect(java.util.stream.Collectors.toSet());
    }
    private String residentGet(long user, long household) throws Exception {
        var result = mvc.perform(get("/api/v1/resident/notifications").with(authentication(auth(user, "RESIDENT", household))))
                .andExpect(status().isOk()).andReturn();
        return result.getResponse().getContentAsString();
    }
    private static UsernamePasswordAuthenticationToken auth(long id, String role, Long household) {
        var principal = new AuthenticatedUser(id, "test", "Test", role, household, false);
        return UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }
    private Map<String, String> parseChanges(String json) {
        try { return tools.jackson.databind.json.JsonMapper.builder().build().readValue(json, new tools.jackson.core.type.TypeReference<Map<String, String>>() { }); }
        catch (Exception e) { throw new AssertionError(e); }
    }
}
