package vn.edu.se10.bluemoon.notification.persistence;

import jakarta.persistence.*;
import java.time.Instant;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "notifications")
public class Notification {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 200) private String title;
    @Column(nullable = false, length = 2000) private String body;
    @Column(nullable = false) private boolean urgent;
    @Column(name = "target_type", nullable = false, length = 20) private String targetType;
    @Column(name = "target_household_id") private Long targetHouseholdId;
    @Column(name = "target_user_id") private Long targetUserId;
    @Column(name = "idempotency_key", length = 36) private String idempotencyKey;
    @Column(name = "request_fingerprint", length = 64) private String requestFingerprint;
    @Column(name = "created_by") private Long createdBy;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "revoked_by") private Long revokedBy;
    @Column(name = "revoked_at") private Instant revokedAt;
    @JdbcTypeCode(SqlTypes.LOCAL_DATE)
    @Column(name = "reminder_date") private LocalDate reminderDate;
    @Column(name = "reminder_debt", precision = 24, scale = 0) private BigDecimal reminderDebt;
    @Column(name = "reminder_credit", precision = 24, scale = 0) private BigDecimal reminderCredit;
    @JdbcTypeCode(SqlTypes.LOCAL_DATE)
    @Column(name = "reminder_due_date") private LocalDate reminderDueDate;
    @Column(name = "reminder_archived_at") private Instant reminderArchivedAt;
    @Column(name = "feedback_id") private Long feedbackId;
    @Column(name = "feedback_status", length = 20) private String feedbackStatus;

    protected Notification() { }
    public Notification(String title, String body, boolean urgent, String targetType, Long targetHouseholdId,
                        Long targetUserId, String idempotencyKey, String requestFingerprint, long createdBy, Instant createdAt) {
        this.title = title; this.body = body; this.urgent = urgent; this.targetType = targetType;
        this.targetHouseholdId = targetHouseholdId; this.targetUserId = targetUserId;
        this.idempotencyKey = idempotencyKey; this.requestFingerprint = requestFingerprint;
        this.createdBy = createdBy; this.createdAt = createdAt;
    }
    public Notification(String body, long householdId, LocalDate date, BigDecimal debt, BigDecimal credit,
                        LocalDate dueDate, Instant createdAt) {
        this.title = "Nhắc nợ phí"; this.body = body; this.urgent = true; this.targetType = "HOUSEHOLD";
        this.targetHouseholdId = householdId; this.createdAt = createdAt; this.reminderDate = date;
        this.reminderDebt = debt; this.reminderCredit = credit; this.reminderDueDate = dueDate;
    }
    public Notification(String title, String body, long feedbackId, String feedbackStatus, long targetUserId, Instant createdAt) {
        this.title = title; this.body = body; this.urgent = false; this.targetType = "ACCOUNT";
        this.targetUserId = targetUserId; this.feedbackId = feedbackId; this.feedbackStatus = feedbackStatus; this.createdAt = createdAt;
    }
    public void revoke(long actorId, Instant at) { revokedBy = actorId; revokedAt = at; }
    public void archive(Instant at) { reminderArchivedAt = at; }
    public Long getId() { return id; }
    public String getTitle() { return title; }
    public String getBody() { return body; }
    public boolean isUrgent() { return urgent; }
    public String getTargetType() { return targetType; }
    public Long getTargetHouseholdId() { return targetHouseholdId; }
    public Long getTargetUserId() { return targetUserId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public String getRequestFingerprint() { return requestFingerprint; }
    public Long getCreatedBy() { return createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Long getRevokedBy() { return revokedBy; }
    public Instant getRevokedAt() { return revokedAt; }
    public LocalDate getReminderDate() { return reminderDate; }
    public BigDecimal getReminderDebt() { return reminderDebt; }
    public BigDecimal getReminderCredit() { return reminderCredit; }
    public LocalDate getReminderDueDate() { return reminderDueDate; }
    public Instant getReminderArchivedAt() { return reminderArchivedAt; }
    public boolean isFeedbackStatus() { return feedbackId != null; }
    public boolean isReminder() { return reminderDate != null; }
}
