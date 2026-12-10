package vn.edu.se10.bluemoon.payment;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import vn.edu.se10.bluemoon.config.SecurityConfig;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.identity.application.CurrentAccountService;
import vn.edu.se10.bluemoon.payment.api.PaymentRequestController;
import vn.edu.se10.bluemoon.payment.api.PaymentDecisionController;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;

@WebMvcTest({PaymentRequestController.class, PaymentDecisionController.class})
@Import(SecurityConfig.class)
class PaymentRequestApiTest {
    @Autowired MockMvc mvc;
    @MockitoBean PaymentRequestService service;
    @MockitoBean CurrentAccountService currentAccount;

    @BeforeEach void setUp() {
        when(currentAccount.refresh(anyLong())).thenAnswer(i ->
                (AuthenticatedUser) org.springframework.security.core.context.SecurityContextHolder
                        .getContext().getAuthentication().getPrincipal());
    }

    @Test void malformedRequestBodiesReturnValidationCode() throws Exception {
        var resident = authentication(residentAuth());
        mvc.perform(post("/api/v1/resident/payment-requests").with(resident).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"invoiceId\":\"bad\",\"idempotencyKey\":\"key\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
        mvc.perform(post("/api/v1/resident/payment-requests/1/cancel").with(resident).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test void currentRejectsAnyQueryParameter() throws Exception {
        mvc.perform(get("/api/v1/resident/payment-requests/current?unexpected=value").with(authentication(residentAuth())))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
    }

    @Test void accountingEndpointsAreRoleGatedAndCsrfProtected() throws Exception {
        when(service.pending(0, 20)).thenReturn(new PaymentRequestService.DecisionPage(List.of(), 0, 20, 0, 0));
        mvc.perform(get("/api/v1/payment-requests"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/payment-requests").with(authentication(auth("ACCOUNTANT"))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/payment-requests").with(authentication(auth("ADMIN"))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/payment-requests").with(authentication(residentAuth())))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/payment-requests/1/confirm").with(authentication(auth("ACCOUNTANT")))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"00000000-0000-0000-0000-000000000001\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/payment-requests/1/confirm").with(authentication(auth("ADMIN"))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"idempotencyKey\":\"00000000-0000-0000-0000-000000000001\"}"))
                .andExpect(status().isForbidden());
    }

    private static UsernamePasswordAuthenticationToken residentAuth() {
        return UsernamePasswordAuthenticationToken.authenticated(
                new AuthenticatedUser(1L,"resident1","Resident","RESIDENT",10L,false), null,
                List.of(new SimpleGrantedAuthority("ROLE_RESIDENT")));
    }
    private static UsernamePasswordAuthenticationToken auth(String role) {
        return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(1L,"staff","Staff",role,null,false), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }
}
