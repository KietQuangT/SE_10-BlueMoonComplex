package vn.edu.se10.bluemoon.notification.persistence;

import jakarta.persistence.*;
import java.time.Instant;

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
    @Column(name = "idempotency_key", nullable = false, length = 36) private String idempotencyKey;
    @Column(name = "request_fingerprint", nullable = false, length = 64) private String requestFingerprint;
    @Column(name = "created_by", nullable = false) private Long createdBy;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "revoked_by") private Long revokedBy;
    @Column(name = "revoked_at") private Instant revokedAt;

    protected Notification() { }
    public Notification(String title, String body, boolean urgent, String targetType, Long targetHouseholdId,
                        Long targetUserId, String idempotencyKey, String requestFingerprint, long createdBy, Instant createdAt) {
        this.title = title; this.body = body; this.urgent = urgent; this.targetType = targetType;
        this.targetHouseholdId = targetHouseholdId; this.targetUserId = targetUserId;
        this.idempotencyKey = idempotencyKey; this.requestFingerprint = requestFingerprint;
        this.createdBy = createdBy; this.createdAt = createdAt;
    }
    public void revoke(long actorId, Instant at) { revokedBy = actorId; revokedAt = at; }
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
}
