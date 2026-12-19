package vn.edu.se10.bluemoon.identity.application;

import java.time.Clock;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.identity.persistence.UserRepository;

@Service
public class AccountListService {
    private final UserRepository users;
    private final Clock clock;

    public AccountListService(UserRepository users, Clock clock) {
        this.users = users;
        this.clock = clock;
    }

    public record Item(long id, String username, String fullName, String email, String role,
                       Long householdId, String status, boolean locked, boolean unlockable) {
        public Item(long id, String username, String fullName, String email, String role,
                    Long householdId, String status, boolean locked) {
            this(id, username, fullName, email, role, householdId, status, locked, locked);
        }
    }
    public record Result(List<Item> content, int page, int totalPages, long totalElements) {}

    @Transactional(readOnly = true)
    public Result list(int page, int size) {
        var now = clock.instant();
        var result = users.findAll(PageRequest.of(page, size, Sort.by("id")));
        var items = result.getContent().stream().map(u -> {
            boolean locked = u.getLockedUntil() != null && u.getLockedUntil().isAfter(now);
            boolean unlockable = !"ADMIN".equals(u.getRole().getCode())
                && (locked || u.getLockLevel() > 0 || u.getFailedLoginCount() > 0);
            return new Item(
                u.getId(), u.getUsername(), u.getFullName(), u.getEmail(), u.getRole().getCode(),
                u.getHouseholdId(), u.getStatus(), locked, unlockable
            );
        }).toList();
        return new Result(items, page, result.getTotalPages(), result.getTotalElements());
    }
}
