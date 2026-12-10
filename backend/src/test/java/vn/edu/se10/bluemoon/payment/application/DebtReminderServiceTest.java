package vn.edu.se10.bluemoon.payment.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;
import vn.edu.se10.bluemoon.notification.application.NotificationService;

class DebtReminderServiceTest {
    @Test void usesClockAndSendsOneSnapshotWithAllDebtAndOverdueBreakdown() {
        var payments = mock(PaymentService.class);
        var billing = mock(PaymentInvoiceAccess.class);
        var notifications = mock(NotificationService.class);
        var properties = new ReminderProperties();
        var service = new DebtReminderService(payments, billing, notifications, properties,
                Clock.fixed(Instant.parse("2026-11-15T01:00:00Z"), ZoneId.of("Asia/Ho_Chi_Minh")));
        var oldDebt = new PaymentInvoiceAccess.PaymentDebtInvoice(1, 8, 10, "2026-10", LocalDate.of(2026, 11, 10),
                "ISSUED", "ISSUED", new BigDecimal("100"), new BigDecimal("100"));
        var currentDebt = new PaymentInvoiceAccess.PaymentDebtInvoice(2, 8, 11, "2026-11", LocalDate.of(2026, 11, 15),
                "ISSUED", "ISSUED", new BigDecimal("50"), new BigDecimal("50"));
        when(billing.paymentDebts(8)).thenReturn(List.of(oldDebt, currentDebt));
        when(payments.credit(8)).thenReturn(new BigDecimal("25"));

        assertEquals(LocalDate.of(2026, 11, 15), service.today());
        service.processHousehold(8, LocalDate.of(2026, 11, 15));

        verify(payments).lockHousehold(8);
        verify(notifications).latestReminderDate(8);
        verify(notifications).createReminder(8, LocalDate.of(2026, 11, 15), new BigDecimal("150"), new BigDecimal("25"),
                LocalDate.of(2026, 11, 10), "Còn nợ 150 VND, trong đó quá hạn 100 VND. Hạn nộp sớm nhất: 10/11/2026. Số dư nộp thừa: 25 VND. Liên hệ kế toán để bù trừ.");
        verifyNoMoreInteractions(notifications);
    }

    @Test void archivesWhenNoDebtMeetsOverdueCutoff() {
        var payments = mock(PaymentService.class);
        var billing = mock(PaymentInvoiceAccess.class);
        var notifications = mock(NotificationService.class);
        var service = new DebtReminderService(payments, billing, notifications, new ReminderProperties(), Clock.systemUTC());
        when(billing.paymentDebts(9)).thenReturn(List.of(new PaymentInvoiceAccess.PaymentDebtInvoice(3, 9, 12, "2026-11",
                LocalDate.of(2026, 11, 11), "ISSUED", "ISSUED", new BigDecimal("50"), new BigDecimal("50"))));

        service.processHousehold(9, LocalDate.of(2026, 11, 15));

        verify(notifications).archiveReminders(9);
        verify(payments, never()).credit(9);
        verify(notifications, never()).createReminder(anyLong(), any(), any(), any(), any(), anyString());
    }
}
