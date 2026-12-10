package vn.edu.se10.bluemoon.identity;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.identity.application.LoginRateLimiter;
import vn.edu.se10.bluemoon.identity.application.TooManyLoginAttemptsException;

class LoginRateLimiterTest {
    static class AdjustableClock extends Clock {
        Instant now = Instant.parse("2026-12-10T00:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }
    }

    @Test void rejectsEleventhAttemptAndAllowsItAfterTheWindow() {
        AdjustableClock clock = new AdjustableClock();
        LoginRateLimiter limiter = new LoginRateLimiter(clock, 10, Duration.ofMinutes(15));
        for (int i = 0; i < 10; i++) limiter.reserve(1L, "account");
        assertThatThrownBy(() -> limiter.reserve(1L, "account"))
                .isInstanceOf(TooManyLoginAttemptsException.class)
                .extracting(error -> ((TooManyLoginAttemptsException) error).retryAfterSeconds()).isEqualTo(900L);
        clock.now = clock.now.plus(Duration.ofMinutes(15));
        limiter.reserve(1L, "account");
    }

    @Test void accountsAreSeparateAndSuccessfulLoginClearsOnlyThatAccount() {
        LoginRateLimiter limiter = new LoginRateLimiter(Clock.systemUTC(), 1, Duration.ofMinutes(15));
        limiter.reserve(1L, "first");
        limiter.reserve(2L, "second");
        assertThatThrownBy(() -> limiter.reserve(1L, "first")).isInstanceOf(TooManyLoginAttemptsException.class);
        limiter.clear(1L);
        limiter.reserve(1L, "first");
        assertThatThrownBy(() -> limiter.reserve(2L, "second")).isInstanceOf(TooManyLoginAttemptsException.class);
    }

    @Test void unknownNamesAreCaseInsensitiveAndCannotEvictKnownAccounts() {
        LoginRateLimiter limiter = new LoginRateLimiter(Clock.systemUTC(), 1, Duration.ofMinutes(15));
        limiter.reserve(7L, "real");
        limiter.reserve(null, "Missing");
        assertThatThrownBy(() -> limiter.reserve(null, "mISSING")).isInstanceOf(TooManyLoginAttemptsException.class);
        for (int i = 0; i < 10_001; i++) limiter.reserve(null, "junk-" + i);
        assertThatThrownBy(() -> limiter.reserve(7L, "REAL")).isInstanceOf(TooManyLoginAttemptsException.class);
    }
}
