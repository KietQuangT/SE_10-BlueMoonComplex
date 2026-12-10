package vn.edu.se10.bluemoon.payment.application;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Component
@Validated
@ConfigurationProperties(prefix = "app.reminder")
public class ReminderProperties {
    private boolean enabled = true;
    @Min(1) private int overdueDays = 5;
    @Min(7) private int repeatDays = 30;
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public int getOverdueDays() { return overdueDays; }
    public void setOverdueDays(int overdueDays) { this.overdueDays = overdueDays; }
    public int getRepeatDays() { return repeatDays; }
    public void setRepeatDays(int repeatDays) { this.repeatDays = repeatDays; }
}
