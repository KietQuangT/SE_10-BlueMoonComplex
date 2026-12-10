package vn.edu.se10.bluemoon.notification;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.se10.bluemoon.config.SecurityConfig;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.identity.application.CurrentAccountService;
import vn.edu.se10.bluemoon.notification.api.NotificationController;
import vn.edu.se10.bluemoon.notification.application.NotificationService;
import vn.edu.se10.bluemoon.notification.application.NotificationWriter;
import vn.edu.se10.bluemoon.notification.persistence.Notification;
import vn.edu.se10.bluemoon.notification.persistence.NotificationRepository;
import vn.edu.se10.bluemoon.payment.application.ReminderProperties;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;

@WebMvcTest(NotificationController.class)
@Import({SecurityConfig.class, NotificationApiTest.ServiceConfig.class})
class NotificationApiTest {
    @Autowired MockMvc mvc;
    @Autowired NotificationService service;
    @MockitoBean NotificationWriter writer;
    @MockitoBean NotificationRepository repository;
    @MockitoBean HouseholdLookup households;
    @MockitoBean Clock clock;
    @MockitoBean PaymentInvoiceAccess billing;
    @MockitoBean CurrentAccountService accounts;

    @TestConfiguration static class ServiceConfig {
        @Bean NotificationService notificationService(NotificationRepository repository, NotificationWriter writer,
                HouseholdLookup households, Clock clock, ReminderProperties reminderProperties, PaymentInvoiceAccess billing) {
            return new NotificationService(repository, writer, households, clock, reminderProperties, billing);
        }
        @Bean ReminderProperties reminderProperties() { return new ReminderProperties(); }
    }

    private static final String KEY = "8ec43468-417a-4cc1-9be7-e2021be248fd";
    private static final String ALL = "{\"title\":\"Title\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"ALL\"}";

    @BeforeEach void setup() {
        when(clock.instant()).thenReturn(Instant.parse("2026-12-09T00:00:00Z"));
        when(clock.withZone(any())).thenReturn(clock);
        when(households.findStatus(11L)).thenReturn(Optional.of("ACTIVE"));
        when(accounts.refresh(anyLong())).thenAnswer(i ->
                (AuthenticatedUser) org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getPrincipal());
    }

    private static UsernamePasswordAuthenticationToken auth(String role) {
        return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(7, "test", "Test", role, 11L, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }
    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder send(String key, String body) {
        var request = post("/api/v1/notifications").with(authentication(auth("ADMIN"))).with(csrf())
                .contentType("application/json").content(body);
        if (key != null) request.header("Idempotency-Key", key);
        return request;
    }

    @Test void allFourRoutesRequireAuthenticationAndDenyWrongRoles() throws Exception {
        mvc.perform(post("/api/v1/notifications").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/notifications")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/notifications/1/revoke").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/resident/notifications")).andExpect(status().isUnauthorized());
        for (String role : List.of("RESIDENT", "ACCOUNTANT")) {
            mvc.perform(post("/api/v1/notifications").with(authentication(auth(role))).with(csrf()).header("Idempotency-Key", KEY).contentType("application/json").content(ALL)).andExpect(status().isForbidden());
            mvc.perform(get("/api/v1/notifications").with(authentication(auth(role)))).andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/notifications/1/revoke").with(authentication(auth(role))).with(csrf())).andExpect(status().isForbidden());
        }
        for (String role : List.of("ADMIN", "ACCOUNTANT"))
            mvc.perform(get("/api/v1/resident/notifications").with(authentication(auth(role)))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/notifications").with(authentication(auth("RESIDENT")))).andExpect(status().isForbidden());
    }

    @Test void writesRequireCsrfAndUnsupportedMethodsAreDenied() throws Exception {
        mvc.perform(post("/api/v1/notifications").with(authentication(auth("ADMIN"))).header("Idempotency-Key", KEY).contentType("application/json").content(ALL)).andExpect(status().isForbidden());
        mvc.perform(patch("/api/v1/notifications/1").with(authentication(auth("ADMIN"))).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(put("/api/v1/notifications/1").with(authentication(auth("ADMIN"))).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(delete("/api/v1/notifications/1").with(authentication(auth("ADMIN"))).with(csrf())).andExpect(status().isForbidden());
    }

    @Test void validAdminPostReturns201AndInvalidIdempotencyKeysReturn400() throws Exception {
        var saved = new Notification("Title", "Body", false, "ALL", null, null, KEY, "f".repeat(64), 7, Instant.EPOCH);
        org.springframework.test.util.ReflectionTestUtils.setField(saved, "id", 123L);
        when(writer.send(eq(7L), eq(KEY), any(), anyString())).thenReturn(new NotificationService.SendResult(saved, true));
        mvc.perform(send(KEY, ALL)).andExpect(status().isCreated()).andExpect(jsonPath("$.title").value("Title"));
        mvc.perform(send(null, ALL)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_IDEMPOTENCY_KEY"));
        mvc.perform(send("bad-key", ALL)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_IDEMPOTENCY_KEY"));
        verify(writer, times(1)).send(eq(7L), eq(KEY), any(), anyString());
    }

    @Test void invalidPayloadsReturnValidationCode() throws Exception {
        for (String body : List.of(
                "{\"title\":\"Title\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"OTHER\"}",
                "{\"title\":\"Title\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"HOUSEHOLD\"}",
                "{\"title\":\"Title\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"ALL\",\"householdId\":11}",
                "{\"title\":\"Title\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"ACCOUNT\",\"userId\":7,\"householdId\":11}",
                "{\"title\":\"\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"ALL\"}",
                "{\"title\":\"  \",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"ALL\"}",
                "{\"title\":\"Title\",\"body\":\"Body\",\"urgent\":null,\"targetType\":\"ALL\"}"))
            mvc.perform(send(KEY, body)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
        mvc.perform(send(KEY, "{\"title\":\"" + "x".repeat(201) + "\",\"body\":\"Body\",\"urgent\":false,\"targetType\":\"ALL\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
        mvc.perform(send(KEY, "{\"title\":\"Title\",\"body\":\"" + "x".repeat(2001) + "\",\"urgent\":false,\"targetType\":\"ALL\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
        verifyNoInteractions(writer);
    }

    @Test void filtersRejectUnknownAndOutOfRangeParametersAndMissingHousehold() throws Exception {
        mvc.perform(get("/api/v1/notifications?filter=x").with(authentication(auth("ADMIN"))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
        for (String query : List.of("?householdId=2", "?size=0", "?size=101"))
            mvc.perform(get("/api/v1/resident/notifications" + query).with(authentication(auth("RESIDENT"))))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
        for (String value : List.of("abc", "TRUE", "1"))
            mvc.perform(get("/api/v1/resident/notifications?archived=" + value).with(authentication(auth("RESIDENT"))))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
        var noHousehold = UsernamePasswordAuthenticationToken.authenticated(
                new AuthenticatedUser(7, "test", "Test", "RESIDENT", null, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_RESIDENT")));
        mvc.perform(get("/api/v1/resident/notifications").with(authentication(noHousehold)))
                .andExpect(status().isForbidden());
    }
}
