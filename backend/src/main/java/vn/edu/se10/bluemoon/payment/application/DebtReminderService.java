package vn.edu.se10.bluemoon.payment.application;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;
import vn.edu.se10.bluemoon.notification.application.NotificationService;

@Service
public class DebtReminderService {
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DUE_DATE_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private final PaymentService payments;
    private final PaymentInvoiceAccess billing;
    private final NotificationService notifications;
    private final ReminderProperties properties;
    private final Clock clock;

    public DebtReminderService(PaymentService payments, PaymentInvoiceAccess billing, NotificationService notifications,
                               ReminderProperties properties, Clock clock) {
        this.payments = payments; this.billing = billing; this.notifications = notifications;
        this.properties = properties; this.clock = clock;
    }

    @Transactional(readOnly = true, isolation = Isolation.READ_COMMITTED)
    public List<Long> candidates(LocalDate today) {
        LocalDate cutoff = today.minusDays(properties.getOverdueDays());
        Set<Long> ids = new HashSet<>(billing.reminderHouseholds(cutoff));
        ids.addAll(notifications.unarchivedReminderHouseholds());
        return ids.stream().sorted().toList();
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void processHousehold(long householdId, LocalDate today) {
        payments.lockHousehold(householdId);
        LocalDate cutoff = today.minusDays(properties.getOverdueDays());
        List<PaymentInvoiceAccess.PaymentDebtInvoice> debts = billing.paymentDebts(householdId);
        List<PaymentInvoiceAccess.PaymentDebtInvoice> overdue = debts.stream()
                .filter(row -> !row.dueDate().isAfter(cutoff)).toList();
        if (overdue.isEmpty()) {
            notifications.archiveReminders(householdId);
            return;
        }
        LocalDate previous = notifications.latestReminderDate(householdId);
        if (previous != null && today.isBefore(previous.plusDays(properties.getRepeatDays()))) return;
        BigDecimal debt = debts.stream().map(PaymentInvoiceAccess.PaymentDebtInvoice::debt).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal credit = payments.credit(householdId);
        if (credit.compareTo(debt) >= 0) return;
        BigDecimal overdueDebt = overdue.stream().map(PaymentInvoiceAccess.PaymentDebtInvoice::debt).reduce(BigDecimal.ZERO, BigDecimal::add);
        LocalDate dueDate = overdue.stream().map(PaymentInvoiceAccess.PaymentDebtInvoice::dueDate).min(LocalDate::compareTo).orElseThrow();
        String body = "Còn nợ " + vnd(debt) + " VND, trong đó quá hạn " + vnd(overdueDebt) + " VND. Hạn nộp sớm nhất: " + dueDate.format(DUE_DATE_FORMAT) + ".";
        if (credit.signum() > 0) body += " Số dư nộp thừa: " + vnd(credit) + " VND. Liên hệ kế toán để bù trừ.";
        notifications.createReminder(householdId, today, debt, credit, dueDate, body);
    }

    public LocalDate today() { return LocalDate.now(clock.withZone(VIETNAM)); }
    private static String vnd(BigDecimal value) { return NumberFormat.getIntegerInstance(Locale.forLanguageTag("vi-VN")).format(value); }
}
