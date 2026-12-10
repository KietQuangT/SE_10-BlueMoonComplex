package vn.edu.se10.bluemoon.identity.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class LoginRateLimiter {
    private static final int UNKNOWN_USERNAME_LIMIT = 10_000;

    private final Clock clock;
    private final int maxPerAccount;
    private final Duration window;
    private final Map<Long, ArrayDeque<Instant>> accounts = new HashMap<>();
    private final LinkedHashMap<String, ArrayDeque<Instant>> unknownUsers = new LinkedHashMap<>();

    public LoginRateLimiter(Clock clock,
            @Value("${app.login-rate-limit.max-per-account:10}") int maxPerAccount,
            @Value("${app.login-rate-limit.window:PT15M}") Duration window) {
        if (maxPerAccount < 1 || window.isZero() || window.isNegative()) throw new IllegalArgumentException("Login rate limit must be positive");
        this.clock = clock;
        this.maxPerAccount = maxPerAccount;
        this.window = window;
    }

    public synchronized void reserve(Long accountId, String username) {
        Instant now = clock.instant();
        ArrayDeque<Instant> attempts;
        if (accountId != null) {
            attempts = accounts.computeIfAbsent(accountId, ignored -> new ArrayDeque<>());
        } else {
            String key = username.toLowerCase(Locale.ROOT);
            pruneUnknown(now);
            attempts = unknownUsers.get(key);
            if (attempts == null) {
                // ponytail: unknown usernames stay capped at 10,000 entries; use a shared store if this runs on multiple instances.
                while (unknownUsers.size() >= UNKNOWN_USERNAME_LIMIT) unknownUsers.remove(unknownUsers.keySet().iterator().next());
                attempts = new ArrayDeque<>();
                unknownUsers.put(key, attempts);
            }
        }

        prune(attempts, now);
        if (attempts.size() >= maxPerAccount) {
            Duration remaining = Duration.between(now, attempts.peekFirst().plus(window));
            long retryAfter = Math.max(1, remaining.getSeconds() + (remaining.getNano() == 0 ? 0 : 1));
            throw new TooManyLoginAttemptsException(retryAfter);
        }
        attempts.addLast(now);
    }

    public synchronized void clear(Long accountId) {
        if (accountId != null) accounts.remove(accountId);
    }

    private void pruneUnknown(Instant now) {
        Iterator<Map.Entry<String, ArrayDeque<Instant>>> iterator = unknownUsers.entrySet().iterator();
        while (iterator.hasNext()) {
            ArrayDeque<Instant> attempts = iterator.next().getValue();
            prune(attempts, now);
            if (attempts.isEmpty()) iterator.remove();
        }
    }

    private void prune(ArrayDeque<Instant> attempts, Instant now) {
        Instant cutoff = now.minus(window);
        while (!attempts.isEmpty() && !attempts.peekFirst().isAfter(cutoff)) attempts.removeFirst();
    }
}
