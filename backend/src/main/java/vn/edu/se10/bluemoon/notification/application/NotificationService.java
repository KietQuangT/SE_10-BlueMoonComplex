package vn.edu.se10.bluemoon.notification.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.ZoneId;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.common.error.NotFoundException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.notification.persistence.Notification;
import vn.edu.se10.bluemoon.notification.persistence.NotificationRepository;
import vn.edu.se10.bluemoon.notification.api.NotificationController.AdminNotificationResponse;
import vn.edu.se10.bluemoon.notification.api.NotificationController;
import vn.edu.se10.bluemoon.notification.api.NotificationController.ResidentNotificationResponse;
import vn.edu.se10.bluemoon.notification.api.NotificationController.SendNotificationRequest;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;
import vn.edu.se10.bluemoon.payment.application.ReminderProperties;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;

@Service
public class NotificationService {
    private static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final NotificationRepository repository;
    private final NotificationWriter writer;
    private final HouseholdLookup households;
    private final Clock clock;
    private final ReminderProperties reminderProperties;
    private final PaymentInvoiceAccess billing;
    public NotificationService(NotificationRepository repository, NotificationWriter writer, HouseholdLookup households, Clock clock,
                               ReminderProperties reminderProperties, PaymentInvoiceAccess billing) {
        this.repository = repository; this.writer = writer; this.households = households; this.clock = clock;
        this.reminderProperties = reminderProperties; this.billing = billing;
    }

    public record SendValues(String title, String body, boolean urgent, String targetType, Long householdId, Long userId) { }
    public record SendResult(Notification notification, boolean created) { }

    public List<Long> unarchivedReminderHouseholds() { return repository.unarchivedReminderHouseholds(); }
    public LocalDate latestReminderDate(long householdId) { return repository.latestReminderDate(householdId); }
    public void archiveReminders(long householdId) { writer.archiveReminders(householdId); }
    public Notification createReminder(long householdId, LocalDate date, BigDecimal debt, BigDecimal credit, LocalDate dueDate, String body) {
        return writer.reminder(householdId, date, debt, credit, dueDate, body);
    }

    public SendResult send(long actorId, String rawKey, SendNotificationRequest request) {
        String key = normalizeKey(rawKey);
        SendValues values = normalize(request);
        String fingerprint = fingerprint(values);
        try { return writer.send(actorId, key, values, fingerprint); }
        catch (DataIntegrityViolationException concurrentDuplicate) {
            Notification existing = repository.findByCreatedByAndIdempotencyKey(actorId, key).orElseThrow(() -> concurrentDuplicate);
            if (!existing.getRequestFingerprint().equals(fingerprint)) throw new ConflictException("IDEMPOTENCY_CONFLICT");
            return new SendResult(existing, false);
        }
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminNotificationResponse> admin(int page, int size) {
        validatePaging(page, size);
        var result = repository.listAdmin(PageRequest.of(page, size));
        return new PageResponse<>(result.getContent().stream().map(NotificationService::adminResponse).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional
    public Notification revoke(long actorId, long id) { return writer.revoke(actorId, id); }

    @Transactional
    public Notification feedbackStatus(long feedbackId, long userId, String status, java.time.Instant at) {
        return writer.feedbackStatus(feedbackId, userId, status, at);
    }

    @Transactional(readOnly = true)
    public PageResponse<ResidentNotificationResponse> resident(AuthenticatedUser actor, int page, int size) {
        return resident(actor, page, size, null);
    }

    @Transactional(readOnly = true)
    public PageResponse<ResidentNotificationResponse> resident(AuthenticatedUser actor, int page, int size, Boolean archived) {
        if (actor == null || !"RESIDENT".equals(actor.role()) || actor.householdId() == null || actor.householdId() <= 0)
            throw new org.springframework.security.access.AccessDeniedException("Không có quyền truy cập.");
        if (households.findStatus(actor.householdId()).isEmpty())
            throw new org.springframework.security.access.AccessDeniedException("Không có quyền truy cập.");
        validatePaging(page, size);
        var cutoff = clock.instant().atZone(BUSINESS_ZONE).minusMonths(12).toInstant();
        LocalDate overdueCutoff = clock.instant().atZone(BUSINESS_ZONE).toLocalDate().minusDays(reminderProperties.getOverdueDays());
        boolean householdHasOverdue = billing.paymentDebts(actor.householdId()).stream()
                .anyMatch(invoice -> !invoice.dueDate().isAfter(overdueCutoff));
        int archiveFilter = archived == null ? -1 : archived ? 1 : 0;
        var result = repository.listResidentFiltered(cutoff, actor.householdId(), actor.userId(), archiveFilter,
                householdHasOverdue, PageRequest.of(page, size));
        return new PageResponse<>(result.getContent().stream().map(n -> new ResidentNotificationResponse(n.getId(), n.getTitle(),
                n.getBody(), n.isUrgent(), n.getCreatedAt(), n.isReminder() && (n.getReminderArchivedAt() != null || !householdHasOverdue),
                n.isReminder() ? new NotificationController.Reminder(n.getReminderDebt().toPlainString(), n.getReminderCredit().toPlainString(),
                        n.getReminderDueDate().toString(), n.getReminderCredit().signum() == 0) : null)).toList(), result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    public static String normalizeKey(String raw) {
        if (raw == null || !raw.strip().matches("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"))
            throw new BadRequestException("INVALID_IDEMPOTENCY_KEY");
        try { return UUID.fromString(raw.strip()).toString().toLowerCase(java.util.Locale.ROOT); }
        catch (IllegalArgumentException e) { throw new BadRequestException("INVALID_IDEMPOTENCY_KEY"); }
    }

    private static SendValues normalize(SendNotificationRequest r) {
        if (r == null || r.title() == null || r.body() == null || r.urgent() == null || r.targetType() == null)
            throw new BadRequestException("VALIDATION");
        String title = r.title().strip(), body = r.body().strip(), type = r.targetType().strip();
        if (length(title) < 1 || length(title) > 200 || length(body) < 1 || length(body) > 2000)
            throw new BadRequestException("VALIDATION");
        boolean targetValid = switch (type) {
            case "ALL" -> r.householdId() == null && r.userId() == null;
            case "HOUSEHOLD" -> r.householdId() != null && r.householdId() > 0 && r.userId() == null;
            case "ACCOUNT" -> r.userId() != null && r.userId() > 0 && r.householdId() == null;
            default -> false;
        };
        if (!targetValid) throw new BadRequestException("VALIDATION");
        return new SendValues(title, body, r.urgent(), type, r.householdId(), r.userId());
    }
    private static int length(String value) { return value.codePointCount(0, value.length()); }
    private static String fingerprint(SendValues v) {
        try {
            String canonical = java.util.stream.Stream.of(v.title(), v.body(), Boolean.toString(v.urgent()), v.targetType(),
                    v.householdId() == null ? "" : v.householdId().toString(), v.userId() == null ? "" : v.userId().toString())
                    .map(value -> value.length() + ":" + value).collect(java.util.stream.Collectors.joining());
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    private static void validatePaging(int page, int size) { if (page < 0 || size < 1 || size > 100) throw new BadRequestException("INVALID_FILTER"); }
    private static AdminNotificationResponse adminResponse(Notification n) {
        return new AdminNotificationResponse(n.getId(), n.getTitle(), n.getBody(), n.isUrgent(), n.getTargetType(),
                n.getTargetHouseholdId(), n.isFeedbackStatus() ? null : n.getTargetUserId(), n.getCreatedAt(), n.getCreatedBy(),
                n.getRevokedAt() == null ? "ACTIVE" : "REVOKED", n.getRevokedAt(), n.getRevokedBy(), NotificationController.reminder(n));
    }
}
