package vn.edu.se10.bluemoon.notification;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.notification.api.NotificationController.SendNotificationRequest;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.notification.persistence.NotificationRepository;

@SpringBootTest @Transactional
class NotificationIT {
    @Autowired JdbcTemplate jdbc;
    @Autowired NotificationService notifications;
    @Autowired NotificationRepository repository;

    @Test void idempotencyTargetScopeRevocationAndAuditAreConsistent() {
        String marker = UUID.randomUUID().toString();
        long admin = user(marker + "-admin", "ADMIN", null);
        long homeA = household(marker + "-a"), homeB = household(marker + "-b");
        long residentA = user(marker + "-resident-a", "RESIDENT", homeA);
        long residentA2 = user(marker + "-resident-a2", "RESIDENT", homeA);
        long residentB = user(marker + "-resident-b", "RESIDENT", homeB);
        String allKey = UUID.randomUUID().toString();
        var allRequest = new SendNotificationRequest("Thông báo chung", "Nội dung chung", false, "ALL", null, null);
        var all = notifications.send(admin, allKey, allRequest);
        var replay = notifications.send(admin, allKey.toUpperCase(java.util.Locale.ROOT), allRequest);
        assertTrue(all.created());
        assertFalse(replay.created());
        assertEquals(all.notification().getId(), replay.notification().getId());
        assertEquals("IDEMPOTENCY_CONFLICT", assertThrows(ConflictException.class, () -> notifications.send(admin, allKey,
                new SendNotificationRequest("Changed", "Nội dung chung", false, "ALL", null, null))).code());

        var household = notifications.send(admin, UUID.randomUUID().toString(),
                new SendNotificationRequest("Theo hộ", "Nội dung hộ", true, "HOUSEHOLD", homeA, null)).notification();
        var account = notifications.send(admin, UUID.randomUUID().toString(),
                new SendNotificationRequest("Theo account", "Nội dung riêng", false, "ACCOUNT", null, residentA)).notification();
        var privateB = notifications.send(admin, UUID.randomUUID().toString(),
                new SendNotificationRequest("Riêng B", "Nội dung B", false, "ACCOUNT", null, residentB)).notification();

        assertEquals(Set.of(all.notification().getId(), household.getId(), account.getId()), ids(residentA, homeA));
        assertEquals(Set.of(all.notification().getId(), household.getId()), ids(residentA2, homeA));
        assertEquals(Set.of(all.notification().getId(), privateB.getId()), ids(residentB, homeB));
        assertFalse(repository.listResident(java.time.Instant.EPOCH, homeA, residentA,
                org.springframework.data.domain.PageRequest.of(0, 100)).getContent().stream()
                .anyMatch(n -> n.getId().equals(privateB.getId())));

        notifications.revoke(admin, all.notification().getId());
        assertEquals("NOTIFICATION_ALREADY_REVOKED", assertThrows(ConflictException.class,
                () -> notifications.revoke(admin, all.notification().getId())).code());
        var replayAfterRevoke = notifications.send(admin, allKey, allRequest);
        assertFalse(replayAfterRevoke.created());
        assertNotNull(replayAfterRevoke.notification().getRevokedAt());
        assertFalse(ids(residentA, homeA).contains(all.notification().getId()));
        assertEquals("REVOKED", notifications.admin(0, 100).content().stream()
                .filter(n -> n.id() == all.notification().getId()).findFirst().orElseThrow().status());
        assertEquals(1, jdbc.queryForObject("select count(*) from audit_log where action='NOTIFICATION_SENT' and entity_type='Notification' and entity_id=?", Integer.class,
                Long.toString(all.notification().getId())));
        assertEquals(1, jdbc.queryForObject("select count(*) from audit_log where action='NOTIFICATION_REVOKED' and entity_type='Notification' and entity_id=?", Integer.class,
                Long.toString(all.notification().getId())));
        assertEquals(0, jdbc.queryForObject("select count(*) from audit_log where entity_type='Notification' and changes like '%Nội dung chung%'", Integer.class));
    }

    @Test @org.springframework.transaction.annotation.Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void concurrentSameKeyCreatesOneRowAndOneAudit() throws Exception {
        String marker = UUID.randomUUID().toString();
        long admin = user(marker + "-admin", "ADMIN", null);
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 10; i++) {
                String key = UUID.randomUUID().toString();
                var request = new SendNotificationRequest("Concurrent", "Same payload", true, "ALL", null, null);
                var ready = new java.util.concurrent.CountDownLatch(2);
                var start = new java.util.concurrent.CountDownLatch(1);
                var one = pool.submit(() -> { ready.countDown(); start.await(); return notifications.send(admin, key, request); });
                var two = pool.submit(() -> { ready.countDown(); start.await(); return notifications.send(admin, key, request); });
                assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS));
                start.countDown();
                var a = one.get(20, java.util.concurrent.TimeUnit.SECONDS);
                var b = two.get(20, java.util.concurrent.TimeUnit.SECONDS);
                assertNotEquals(a.created(), b.created());
                assertEquals(a.notification().getId(), b.notification().getId());
                assertEquals(1, jdbc.queryForObject("select count(*) from notifications where created_by=? and idempotency_key=?", Integer.class, admin, key));
                assertEquals(1, jdbc.queryForObject("select count(*) from audit_log where action='NOTIFICATION_SENT' and entity_type='Notification' and entity_id=?", Integer.class,
                        Long.toString(a.notification().getId())));
            }
        }
    }

    private Set<Long> ids(long userId, long householdId) {
        return notifications.resident(new AuthenticatedUser(userId, "test", "Test", "RESIDENT", householdId, false), 0, 100)
                .content().stream().map(n -> n.id()).collect(java.util.stream.Collectors.toSet());
    }
    private long household(String value) {
        jdbc.update("insert into households(household_code,apartment_code,area_m2,status,created_at,updated_at) values(?,?,50,'ACTIVE',now(6),now(6))", value, value);
        return jdbc.queryForObject("select id from households where household_code=?", Long.class, value);
    }
    private long user(String username, String role, Long householdId) {
        jdbc.update("insert into users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) values((select id from roles where code=?),?,'test','Test','ACTIVE',?,now(6),now(6))",
                role, username, householdId);
        return jdbc.queryForObject("select id from users where username=?", Long.class, username);
    }
}
