package vn.edu.se10.bluemoon.notification.application;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import vn.edu.se10.bluemoon.feedback.application.FeedbackProgressedEvent;

/**
 * Observer lắng nghe FeedbackProgressedEvent để tạo thông báo tiến độ cho cư dân
 * đồng bộ trong cùng @Transactional của FeedbackService (bảo toàn rollback theo D48).
 */
@Component
public class FeedbackNotificationListener {
    private final NotificationService notifications;

    public FeedbackNotificationListener(NotificationService notifications) {
        this.notifications = notifications;
    }

    @EventListener
    public void onFeedbackProgressed(FeedbackProgressedEvent event) {
        notifications.feedbackStatus(event.feedbackId(), event.recipientUserId(), event.toStatus(), event.occurredAt());
    }
}
