package vn.edu.se10.bluemoon.notification;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.common.error.BadRequestException;
import vn.edu.se10.bluemoon.notification.api.NotificationController.SendNotificationRequest;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.notification.application.NotificationWriter;
import vn.edu.se10.bluemoon.notification.persistence.NotificationRepository;
import vn.edu.se10.bluemoon.payment.application.ReminderProperties;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;

class NotificationServiceTest {
    @Test void rejectsNonCanonicalKeysAndInvalidTargets() {
        var repo = mock(NotificationRepository.class);
        var writer = mock(NotificationWriter.class);
        var service = new NotificationService(repo, writer, mock(vn.edu.se10.bluemoon.residency.application.HouseholdLookup.class), Clock.fixed(Instant.EPOCH, ZoneOffset.UTC), new ReminderProperties(), mock(PaymentInvoiceAccess.class));
        assertEquals("INVALID_IDEMPOTENCY_KEY", assertThrows(BadRequestException.class,
                () -> service.send(1, "1-1-1-1-1", new SendNotificationRequest("t", "b", false, "ALL", null, null))).code());
        assertEquals("VALIDATION", assertThrows(BadRequestException.class,
                () -> service.send(1, "8ec43468-417a-4cc1-9be7-e2021be248fd", new SendNotificationRequest("t", "b", false, "ALL", 2L, null))).code());
        verifyNoInteractions(writer);
    }

    @Test void titleLengthUsesUnicodeCodePoints() {
        var service = new NotificationService(mock(NotificationRepository.class), mock(NotificationWriter.class),
                mock(vn.edu.se10.bluemoon.residency.application.HouseholdLookup.class), Clock.fixed(Instant.EPOCH, ZoneOffset.UTC), new ReminderProperties(), mock(PaymentInvoiceAccess.class));
        var tooLong = new SendNotificationRequest("😀".repeat(201), "body", false, "ALL", null, null);
        assertEquals("VALIDATION", assertThrows(BadRequestException.class,
                () -> service.send(1, "8ec43468-417a-4cc1-9be7-e2021be248fd", tooLong)).code());
    }

    @Test void fingerprintUsesFieldBoundaries() {
        var repo = mock(NotificationRepository.class);
        var writer = mock(NotificationWriter.class);
        var service = new NotificationService(repo, writer, mock(vn.edu.se10.bluemoon.residency.application.HouseholdLookup.class), Clock.fixed(Instant.EPOCH, ZoneOffset.UTC), new ReminderProperties(), mock(PaymentInvoiceAccess.class));
        var first = new SendNotificationRequest("x\ny", "z", false, "ALL", null, null);
        var second = new SendNotificationRequest("x", "y\nz", false, "ALL", null, null);
        when(writer.send(anyLong(), anyString(), any(), anyString())).thenThrow(new IllegalStateException("stop after capture"));
        // Both calls reach the writer with the same key but must carry distinct fingerprints.
        assertThrows(IllegalStateException.class, () -> service.send(1, "8ec43468-417a-4cc1-9be7-e2021be248fd", first));
        assertThrows(IllegalStateException.class, () -> service.send(1, "8ec43468-417a-4cc1-9be7-e2021be248fd", second));
        var captor = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(writer, times(2)).send(eq(1L), anyString(), any(), captor.capture());
        assertNotEquals(captor.getAllValues().get(0), captor.getAllValues().get(1));
    }
}
