package vn.edu.se10.bluemoon.payment.application;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.dao.DataIntegrityViolationException;
import java.sql.SQLException;

@Component
@ConditionalOnProperty(prefix = "app.reminder", name = "enabled", havingValue = "true", matchIfMissing = true)
public class DebtReminderScheduler {
    private static final Logger log = LoggerFactory.getLogger(DebtReminderScheduler.class);
    private final DebtReminderService service;
    public DebtReminderScheduler(DebtReminderService service) { this.service = service; }

    @Scheduled(cron = "0 0 8 * * *", zone = "Asia/Ho_Chi_Minh")
    public void run() {
        var today = service.today();
        // ponytail: debt reads are per household; measure in V2-70, batch if runtime is material.
        for (long householdId : service.candidates(today)) {
            try { service.processHousehold(householdId, today); }
            catch (DataIntegrityViolationException ex) {
                if (!duplicateKey(ex)) log.warn("Debt reminder failed householdId={} exception={}", householdId, ex.getClass().getSimpleName());
            }
            catch (RuntimeException ex) { log.warn("Debt reminder failed householdId={} exception={}", householdId, ex.getClass().getSimpleName()); }
        }
    }

    static boolean duplicateKey(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause())
            if (cause instanceof SQLException sql && sql.getErrorCode() == 1062) return true;
        return false;
    }
}
