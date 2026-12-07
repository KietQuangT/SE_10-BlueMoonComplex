package vn.edu.se10.bluemoon.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration
@Profile("!bootstrap")
@EnableScheduling
public class SchedulingConfig {
}
