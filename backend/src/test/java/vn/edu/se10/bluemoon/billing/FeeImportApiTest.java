package vn.edu.se10.bluemoon.billing;

import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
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
import vn.edu.se10.bluemoon.billing.api.FeeImportController;
import vn.edu.se10.bluemoon.billing.application.FeeImportService;
import vn.edu.se10.bluemoon.billing.application.FeeImportInvalidException;
import vn.edu.se10.bluemoon.billing.application.FeeImportCsv;
import vn.edu.se10.bluemoon.config.SecurityConfig;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.identity.application.CurrentAccountService;

@WebMvcTest(FeeImportController.class)
@Import(SecurityConfig.class)
class FeeImportApiTest {
    @Autowired MockMvc mvc;
    @MockitoBean FeeImportService imports;
    @MockitoBean CurrentAccountService currentAccount;

    @BeforeEach void refresh() {
        when(currentAccount.refresh(anyLong())).thenAnswer(invocation ->
                (AuthenticatedUser) org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getPrincipal());
    }
    private static UsernamePasswordAuthenticationToken principal(String role) {
        return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(1, "test", "Test", role, null, false), null,
                List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    @Test void routesRequireAccountantWriteAndStaffReadRolesAndCsrf() throws Exception {
        String upload = "/api/v1/billing-periods/1/imports/ELECTRICITY";
        String marker = "/api/v1/billing-periods/1/imports/ELECTRICITY/not-collected";
        String list = "/api/v1/billing-periods/1/imports";
        mvc.perform(put(upload).contentType("text/csv").content("x")).andExpect(status().isForbidden());
        mvc.perform(put(upload).with(csrf()).contentType("text/csv").content("x")).andExpect(status().isUnauthorized());
        mvc.perform(post(marker).with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(get(list)).andExpect(status().isUnauthorized());
        mvc.perform(put(upload).with(authentication(principal("ADMIN"))).with(csrf()).contentType("text/csv").content("x"))
                .andExpect(status().isForbidden());
        mvc.perform(put(upload).with(authentication(principal("RESIDENT"))).with(csrf()).contentType("text/csv").content("x"))
                .andExpect(status().isForbidden());
        mvc.perform(put(upload).with(authentication(principal("ACCOUNTANT"))).contentType("text/csv").content("x"))
                .andExpect(status().isForbidden());
        mvc.perform(post(marker).with(authentication(principal("ACCOUNTANT")))).andExpect(status().isForbidden());
        mvc.perform(post(marker).with(authentication(principal("ADMIN"))).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(post(marker).with(authentication(principal("RESIDENT"))).with(csrf())).andExpect(status().isForbidden());
        mvc.perform(get(list).with(authentication(principal("RESIDENT")))).andExpect(status().isForbidden());
    }

    @Test void rowErrorsExposeOnlyLineAndCode() throws Exception {
        when(imports.importCsv(anyLong(), any(), any(), anyLong())).thenThrow(new FeeImportInvalidException(List.of(new FeeImportCsv.RowError(2, "FORMULA"))));
        String secretCell = "=SECRET_CELL_CONTENT";
        mvc.perform(put("/api/v1/billing-periods/1/imports/ELECTRICITY").with(authentication(principal("ACCOUNTANT"))).with(csrf())
                        .contentType("text/csv").content("household_code,period,service,amount\nH,2026-12,"+secretCell+",1"))
                .andExpect(status().isBadRequest())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errors[0].line").value(2))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errors[0].code").value("FORMULA"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errors[0]").value(org.hamcrest.Matchers.aMapWithSize(2)))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(secretCell))));
    }

    @Test void rejectsWrongContentTypeAsBadRequest() throws Exception {
        mvc.perform(put("/api/v1/billing-periods/1/imports/ELECTRICITY")
                        .with(authentication(principal("ACCOUNTANT"))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.code").value("IMPORT_INVALID"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.errors.length()").value(0));
    }
}
