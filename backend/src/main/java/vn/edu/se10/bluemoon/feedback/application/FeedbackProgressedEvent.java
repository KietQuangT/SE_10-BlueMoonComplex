package vn.edu.se10.bluemoon.feedback.application;

import java.time.Instant;

/**
 * Sự kiện nghiệp vụ phát ra khi Ban quản trị chuyển trạng thái phản ánh (NEW -> IN_PROGRESS -> COMPLETED).
 * Không chứa văn bản tự do (mô tả/người phụ trách) để tuân thủ D48.
 */
public record FeedbackProgressedEvent(
        long feedbackId,
        long recipientUserId,
        String fromStatus,
        String toStatus,
        Instant occurredAt) { }
