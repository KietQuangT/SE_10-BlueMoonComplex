package vn.edu.se10.bluemoon.feedback;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.PlatformTransactionManager;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.feedback.api.FeedbackController.FeedbackResponse;
import vn.edu.se10.bluemoon.feedback.application.FeedbackImageSanitizer;
import vn.edu.se10.bluemoon.feedback.application.FeedbackProgressedEvent;
import vn.edu.se10.bluemoon.feedback.application.FeedbackService;
import vn.edu.se10.bluemoon.feedback.persistence.FeedbackStore;
import vn.edu.se10.bluemoon.notification.application.FeedbackNotificationListener;
import vn.edu.se10.bluemoon.notification.application.NotificationService;

class FeedbackObserverTest {
    private static final Instant NOW = Instant.parse("2026-12-21T11:00:00Z");

    private FeedbackStore store;
    private AuditService audit;
    private ApplicationEventPublisher events;
    private FeedbackService service;

    @BeforeEach
    void setUp() {
        store = mock(FeedbackStore.class);
        audit = mock(AuditService.class);
        events = mock(ApplicationEventPublisher.class);
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        service = new FeedbackService(
                store,
                mock(FeedbackImageSanitizer.class),
                audit,
                events,
                clock,
                mock(PlatformTransactionManager.class));
    }

    @Test
    void startPublishesFeedbackProgressedEventAndAudits() {
        FeedbackResponse expected = new FeedbackResponse(10L, "H01", "desc", "IN_PROGRESS", NOW, null, List.of(), "Tổ A");
        when(store.lockForTransition(10L)).thenReturn(new FeedbackStore.Transition("NEW", 42L));
        when(store.find(10L)).thenReturn(expected);

        FeedbackResponse actual = service.start(1L, 10L, "  Tổ A  ");

        assertSame(expected, actual);
        verify(store).start(10L, "Tổ A");
        verify(events).publishEvent(new FeedbackProgressedEvent(10L, 42L, "NEW", "IN_PROGRESS", NOW));
        verify(audit).record(1L, "FEEDBACK_STARTED", "Feedback", "10", Map.of("fromStatus", "NEW", "toStatus", "IN_PROGRESS"));
    }

    @Test
    void completePublishesFeedbackProgressedEventAndAudits() {
        FeedbackResponse expected = new FeedbackResponse(11L, "H01", "desc", "COMPLETED", NOW, NOW, List.of(), "Tổ A");
        when(store.lockForTransition(11L)).thenReturn(new FeedbackStore.Transition("IN_PROGRESS", 43L));
        when(store.find(11L)).thenReturn(expected);

        FeedbackResponse actual = service.complete(1L, 11L);

        assertSame(expected, actual);
        verify(store).complete(11L, NOW);
        verify(events).publishEvent(new FeedbackProgressedEvent(11L, 43L, "IN_PROGRESS", "COMPLETED", NOW));
        verify(audit).record(1L, "FEEDBACK_COMPLETED", "Feedback", "11", Map.of("fromStatus", "IN_PROGRESS", "toStatus", "COMPLETED"));
    }

    @Test
    void listenerFailurePreventsAuditAndPropagatesForRollback() {
        when(store.lockForTransition(12L)).thenReturn(new FeedbackStore.Transition("NEW", 44L));
        doThrow(new IllegalStateException("notification failure"))
                .when(events)
                .publishEvent(new FeedbackProgressedEvent(12L, 44L, "NEW", "IN_PROGRESS", NOW));

        IllegalStateException thrown = assertThrows(IllegalStateException.class, () -> service.start(1L, 12L, "Tổ B"));

        assertEquals("notification failure", thrown.getMessage());
        verifyNoInteractions(audit);
        verify(store, never()).find(12L);
    }

    @Test
    void notificationListenerDelegatesEventToNotificationService() {
        NotificationService notifications = mock(NotificationService.class);
        FeedbackNotificationListener listener = new FeedbackNotificationListener(notifications);
        FeedbackProgressedEvent event = new FeedbackProgressedEvent(15L, 55L, "NEW", "IN_PROGRESS", NOW);

        listener.onFeedbackProgressed(event);

        verify(notifications).feedbackStatus(15L, 55L, "IN_PROGRESS", NOW);
    }
}
