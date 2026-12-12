package vn.edu.se10.bluemoon.notification.api;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.Set;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import vn.edu.se10.bluemoon.billing.api.PageResponse;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

@RestController
@RequestMapping("/api/v1")
public class NotificationController {
    private final NotificationService service;
    public NotificationController(NotificationService service) { this.service = service; }

    public record SendNotificationRequest(String title, String body, Boolean urgent, String targetType, Long householdId, Long userId) { }
    public record AdminNotificationResponse(long id, String title, String body, boolean urgent, String targetType,
            Long householdId, Long userId, Instant createdAt, Long createdBy, String status, Instant revokedAt, Long revokedBy, Reminder reminder) { }
    public record Reminder(String debtAmount, String creditAmount, String dueDate, boolean qrAvailable) { }
    public record ResidentNotificationResponse(long id, String title, String body, boolean urgent, Instant createdAt,
            boolean archived, Reminder reminder) { }

    @PostMapping("/notifications")
    public ResponseEntity<AdminNotificationResponse> send(@AuthenticationPrincipal AuthenticatedUser actor,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, @RequestBody(required = false) SendNotificationRequest request) {
        var result = service.send(actor.userId(), key, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(admin(result.notification()));
    }

    @GetMapping("/notifications")
    public PageResponse<AdminNotificationResponse> admin(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size, HttpServletRequest request) {
        onlyParams(request, Set.of("page", "size"));
        return service.admin(page, size);
    }

    @PostMapping("/notifications/{id}/revoke")
    public AdminNotificationResponse revoke(@AuthenticationPrincipal AuthenticatedUser actor, @PathVariable long id) {
        return admin(service.revoke(actor.userId(), id));
    }

    @GetMapping("/resident/notifications")
    public ResponseEntity<PageResponse<ResidentNotificationResponse>> resident(@AuthenticationPrincipal AuthenticatedUser actor,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String archived, HttpServletRequest request) {
        onlyParams(request, Set.of("page", "size", "archived"));
        Boolean archivedFilter = null;
        if (archived != null) {
            if (!archived.equals("true") && !archived.equals("false")) throw new BadRequestException("INVALID_FILTER");
            archivedFilter = Boolean.valueOf(archived);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.resident(actor, page, size, archivedFilter));
    }

    private static void onlyParams(HttpServletRequest request, Set<String> allowed) {
        if (!allowed.containsAll(request.getParameterMap().keySet()))
            throw new vn.edu.se10.bluemoon.common.error.BadRequestException("INVALID_FILTER");
    }
    private static AdminNotificationResponse admin(vn.edu.se10.bluemoon.notification.persistence.Notification n) {
        return new AdminNotificationResponse(n.getId(), n.getTitle(), n.getBody(), n.isUrgent(), n.getTargetType(),
                n.getTargetHouseholdId(), n.isFeedbackStatus() ? null : n.getTargetUserId(), n.getCreatedAt(), n.getCreatedBy(),
                n.getRevokedAt() == null ? "ACTIVE" : "REVOKED", n.getRevokedAt(), n.getRevokedBy(), reminder(n));
    }
    public static Reminder reminder(vn.edu.se10.bluemoon.notification.persistence.Notification n) {
        return n.isReminder() ? new Reminder(n.getReminderDebt().toPlainString(), n.getReminderCredit().toPlainString(),
                n.getReminderDueDate().toString(), n.getReminderCredit().signum() == 0) : null;
    }
}
