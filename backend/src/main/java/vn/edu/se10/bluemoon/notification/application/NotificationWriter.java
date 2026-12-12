package vn.edu.se10.bluemoon.notification.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.identity.application.CurrentAccountService;
import vn.edu.se10.bluemoon.notification.persistence.Notification;
import vn.edu.se10.bluemoon.notification.persistence.NotificationRepository;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;

@Service
public class NotificationWriter {
    private final NotificationRepository repository;
    private final HouseholdLookup households;
    private final CurrentAccountService accounts;
    private final AuditService audit;
    private final Clock clock;
    public NotificationWriter(NotificationRepository repository, HouseholdLookup households, CurrentAccountService accounts,
                              AuditService audit, Clock clock) {
        this.repository = repository; this.households = households; this.accounts = accounts; this.audit = audit; this.clock = clock;
    }

    @Transactional
    public NotificationService.SendResult send(long actorId, String key, NotificationService.SendValues values, String fingerprint) {
        var existing = repository.findByCreatedByAndIdempotencyKey(actorId, key);
        if (existing.isPresent()) {
            if (!existing.get().getRequestFingerprint().equals(fingerprint)) throw new ConflictException("IDEMPOTENCY_CONFLICT");
            return new NotificationService.SendResult(existing.get(), false);
        }
        validateTarget(values);
        Notification notification = repository.saveAndFlush(new Notification(values.title(), values.body(), values.urgent(),
                values.targetType(), values.householdId(), values.userId(), key, fingerprint, actorId, clock.instant()));
        audit.record(actorId, "NOTIFICATION_SENT", "Notification", notification.getId().toString(), auditTarget(values));
        return new NotificationService.SendResult(notification, true);
    }

    @Transactional
    public Notification revoke(long actorId, long id) {
        Notification n = repository.findByIdForUpdate(id).orElseThrow(() -> new NotFoundException("NOTIFICATION_NOT_FOUND"));
        if (n.getRevokedAt() != null) throw new ConflictException("NOTIFICATION_ALREADY_REVOKED");
        n.revoke(actorId, clock.instant());
        audit.record(actorId, "NOTIFICATION_REVOKED", "Notification", Long.toString(id), Map.of("status", "REVOKED"));
        return n;
    }

    @Transactional
    public Notification reminder(long householdId, LocalDate date, BigDecimal debt, BigDecimal credit, LocalDate dueDate,
                                 String body) {
        return repository.saveAndFlush(new Notification(body, householdId, date, debt, credit, dueDate, clock.instant()));
    }

    @Transactional
    public Notification feedbackStatus(long feedbackId, long userId, String status, Instant at) {
        boolean started = "IN_PROGRESS".equals(status);
        return repository.saveAndFlush(new Notification(started ? "Phản ánh đang được xử lý" : "Phản ánh đã hoàn thành",
                "Phản ánh số " + feedbackId + " của bạn đã chuyển sang trạng thái " + (started ? "Đang xử lý." : "Đã hoàn thành."),
                feedbackId, status, userId, at));
    }

    @Transactional
    public void archiveReminders(long householdId) {
        repository.archiveReminders(householdId, clock.instant());
    }

    private void validateTarget(NotificationService.SendValues values) {
        if ("HOUSEHOLD".equals(values.targetType())) {
            String status = households.findStatus(values.householdId()).orElseThrow(() -> new NotFoundException("HOUSEHOLD_NOT_FOUND"));
            if (!"ACTIVE".equals(status)) throw new ConflictException("HOUSEHOLD_INACTIVE");
        }
        if ("ACCOUNT".equals(values.targetType())) {
            AuthenticatedUser account = accounts.refresh(values.userId());
            if (account == null) {
                if (!accounts.exists(values.userId())) throw new NotFoundException("ACCOUNT_NOT_FOUND");
                throw new ConflictException("ACCOUNT_NOT_ELIGIBLE");
            }
            if (!"RESIDENT".equals(account.role())) throw new ConflictException("ACCOUNT_NOT_ELIGIBLE");
        }
    }

    private static Map<String, String> auditTarget(NotificationService.SendValues values) {
        var changes = new java.util.HashMap<String, String>();
        changes.put("targetType", values.targetType());
        changes.put("urgent", Boolean.toString(values.urgent()));
        if (values.householdId() != null) changes.put("targetHouseholdId", values.householdId().toString());
        if (values.userId() != null) changes.put("targetUserId", values.userId().toString());
        return Map.copyOf(changes);
    }
}
