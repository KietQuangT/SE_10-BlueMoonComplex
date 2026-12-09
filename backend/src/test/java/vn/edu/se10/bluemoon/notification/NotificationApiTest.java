package vn.edu.se10.bluemoon.notification;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.se10.bluemoon.config.SecurityConfig;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.identity.application.CurrentAccountService;
import vn.edu.se10.bluemoon.notification.api.NotificationController;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.common.error.BadRequestException;

@WebMvcTest(NotificationController.class)
@Import(SecurityConfig.class)
class NotificationApiTest {
    @Autowired MockMvc mvc;
    @MockitoBean NotificationService service;
    @MockitoBean CurrentAccountService accounts;

    @BeforeEach void currentAccountIsRefreshed() {
        when(accounts.refresh(anyLong())).thenAnswer(i ->
                (AuthenticatedUser) org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getPrincipal());
    }

    private static UsernamePasswordAuthenticationToken auth(String role) {
        return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(7, "test", "Test", role, 11L, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    @Test void allFourRoutesRequireAuthentication() throws Exception {
        mvc.perform(post("/api/v1/notifications").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/notifications")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/notifications/1/revoke").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/resident/notifications")).andExpect(status().isUnauthorized());
    }

    @Test void roleMatrixIsDeniedByEndpoint() throws Exception {
        for (String role : List.of("RESIDENT", "ACCOUNTANT")) {
            mvc.perform(post("/api/v1/notifications").with(authentication(auth(role))).with(csrf()))
                    .andExpect(status().isForbidden());
            mvc.perform(get("/api/v1/notifications").with(authentication(auth(role))))
                    .andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/notifications/1/revoke").with(authentication(auth(role))).with(csrf()))
                    .andExpect(status().isForbidden());
        }
        for (String role : List.of("ADMIN", "ACCOUNTANT"))
            mvc.perform(get("/api/v1/resident/notifications").with(authentication(auth(role))))
                    .andExpect(status().isForbidden());
    }

    @Test void writesRequireCsrfAndFiltersAreAllowlisted() throws Exception {
        mvc.perform(post("/api/v1/notifications").with(authentication(auth("ADMIN")))
                        .header("Idempotency-Key", "8ec43468-417a-4cc1-9be7-e2021be248fd")
                        .contentType("application/json").content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/notifications?filter=x").with(authentication(auth("ADMIN"))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
        mvc.perform(get("/api/v1/resident/notifications?householdId=11").with(authentication(auth("RESIDENT"))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
        when(service.resident(any(), anyInt(), eq(101))).thenThrow(new BadRequestException("INVALID_FILTER"));
        mvc.perform(get("/api/v1/resident/notifications?size=101").with(authentication(auth("RESIDENT"))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
    }

    @Test void missingHouseholdPrincipalIsForbidden() throws Exception {
        var noHousehold = UsernamePasswordAuthenticationToken.authenticated(
                new AuthenticatedUser(7, "test", "Test", "RESIDENT", null, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_RESIDENT")));
        when(service.resident(any(), anyInt(), anyInt())).thenThrow(new org.springframework.security.access.AccessDeniedException("denied"));
        mvc.perform(get("/api/v1/resident/notifications").with(authentication(noHousehold)))
                .andExpect(status().isForbidden());
    }
}
