package vn.edu.se10.bluemoon.identity.application;

import java.security.Principal;

public record AuthenticatedUser(long userId, String username, String fullName, String role, Long householdId, boolean mustChangePassword, int passwordVersion)
        implements Principal, java.io.Serializable {
    public AuthenticatedUser(long userId, String username, String fullName, String role, Long householdId, boolean mustChangePassword) {
        this(userId, username, fullName, role, householdId, mustChangePassword, 0);
    }
    @Override public String getName() { return username; }
}
