package vn.edu.se10.bluemoon.payment.application;

import static org.junit.jupiter.api.Assertions.*;

import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.scheduling.annotation.Scheduled;
import jakarta.validation.Validation;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.MapPropertySource;
import java.util.Map;

class DebtReminderScheduleTest {
    @Test void qa28_rejectsInvalidThresholdsAndAcceptsMinimumValues() {
        var runner = new ApplicationContextRunner().withUserConfiguration(ReminderPropertiesContext.class);
        runner.withPropertyValues("app.reminder.repeat-days=6").run(context -> assertNotNull(context.getStartupFailure()));
        runner.withPropertyValues("app.reminder.overdue-days=0").run(context -> assertNotNull(context.getStartupFailure()));
        runner.withPropertyValues("app.reminder.repeat-days=7").run(context -> {
            assertNull(context.getStartupFailure());
            assertEquals(7, context.getBean(ReminderProperties.class).getRepeatDays());
        });
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(ReminderProperties.class)
    static class ReminderPropertiesContext { }

    @Test void qa29_schedulerRunsAtEightVietnamTimeAndRestoreProfileDisablesIt() throws Exception {
        Scheduled schedule = DebtReminderScheduler.class.getMethod("run").getAnnotation(Scheduled.class);
        assertEquals("0 0 8 * * *", schedule.cron());
        assertEquals("Asia/Ho_Chi_Minh", schedule.zone());
        var next = org.springframework.scheduling.support.CronExpression.parse(schedule.cron())
                .next(java.time.LocalDateTime.of(2026, 12, 9, 8, 0));
        assertEquals("2026-12-10T01:00:00Z", next.atZone(ZoneId.of(schedule.zone())).toInstant().toString());
        var yaml = new org.springframework.boot.env.YamlPropertySourceLoader().load(
                "restore-cleanup", new org.springframework.core.io.ClassPathResource("application-restore-cleanup.yml"));
        assertEquals(false, Boolean.parseBoolean(yaml.getFirst().getProperty("app.reminder.enabled").toString()));
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("test", Map.of("app.reminder.enabled", "false")));
            context.register(DebtReminderScheduler.class);
            context.refresh();
            assertEquals(false, context.containsBean("debtReminderScheduler"));
        }
    }

    @Test void runsAtEightInVietnamAndUsesValidatedThresholds() throws Exception {
        Scheduled schedule = DebtReminderScheduler.class.getMethod("run").getAnnotation(Scheduled.class);
        assertEquals("0 0 8 * * *", schedule.cron());
        assertEquals("Asia/Ho_Chi_Minh", schedule.zone());
        var next = org.springframework.scheduling.support.CronExpression.parse(schedule.cron())
                .next(java.time.LocalDateTime.of(2026, 12, 9, 8, 0));
        assertEquals("2026-12-10T01:00:00Z", next.atZone(ZoneId.of(schedule.zone())).toInstant().toString());
        assertEquals(1, ReminderProperties.class.getDeclaredField("overdueDays").getAnnotation(jakarta.validation.constraints.Min.class).value());
        assertEquals(7, ReminderProperties.class.getDeclaredField("repeatDays").getAnnotation(jakarta.validation.constraints.Min.class).value());
        var properties = new ReminderProperties();
        properties.setOverdueDays(0);
        properties.setRepeatDays(6);
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            assertEquals(2, factory.getValidator().validate(properties).size());
        }
        assertEquals(true, DebtReminderScheduler.duplicateKey(new org.springframework.dao.DataIntegrityViolationException("duplicate",
                new java.sql.SQLException("duplicate", "23000", 1062))));
        assertEquals(false, DebtReminderScheduler.duplicateKey(new org.springframework.dao.DataIntegrityViolationException("constraint",
                new java.sql.SQLException("constraint", "23000", 3819))));
    }

    @Test void disabledPropertyLeavesNoSchedulerBean() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("test", Map.of("app.reminder.enabled", "false")));
            context.register(DebtReminderScheduler.class);
            context.refresh();
            assertEquals(false, context.containsBean("debtReminderScheduler"));
        }
    }
}
