package vn.edu.se10.bluemoon.config;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;

import static org.assertj.core.api.Assertions.assertThat;

class SchedulingConfigProfileTest {
    @Test
    void bootstrapProfileDoesNotRegisterScheduledTasks() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().setActiveProfiles("bootstrap");
            context.register(SchedulingConfig.class);
            context.refresh();

            assertThat(context.getBeansOfType(ScheduledAnnotationBeanPostProcessor.class)).isEmpty();
        }
    }

    @Test
    void normalProfileKeepsScheduledTasksEnabled() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().setActiveProfiles("local");
            context.register(SchedulingConfig.class);
            context.refresh();

            assertThat(context.getBeansOfType(ScheduledAnnotationBeanPostProcessor.class)).hasSize(1);
        }
    }
}
