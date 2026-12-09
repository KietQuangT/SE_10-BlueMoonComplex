package vn.edu.se10.bluemoon.residency;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.time.Instant;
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
import vn.edu.se10.bluemoon.identity.application.*;
import vn.edu.se10.bluemoon.residency.api.*;
import vn.edu.se10.bluemoon.residency.application.VehicleService;

@WebMvcTest(VehicleController.class) @Import(SecurityConfig.class)
class VehicleApiTest {
    @Autowired MockMvc mvc;
    @MockitoBean VehicleService service;
    @MockitoBean CurrentAccountService currentAccount;
    @BeforeEach void setup() { when(currentAccount.refresh(anyLong())).thenAnswer(i -> (AuthenticatedUser) org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getPrincipal()); }
    private UsernamePasswordAuthenticationToken user(String role) { return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(1,"user","User",role,1L,false),null,List.of(new SimpleGrantedAuthority("ROLE_"+role))); }
    @Test void accessAndCsrf() throws Exception {
        mvc.perform(get("/api/v1/households/1/vehicles")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/resident/vehicles")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/households/1/vehicles").with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/vehicles/1/stop").with(csrf())).andExpect(status().isUnauthorized());
        for (String role : List.of("RESIDENT","ACCOUNTANT")) {
            var auth=authentication(user(role));
            mvc.perform(post("/api/v1/households/1/vehicles").with(auth).with(csrf())).andExpect(status().isForbidden());
            mvc.perform(post("/api/v1/vehicles/1/stop").with(auth).with(csrf())).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/v1/households/2/vehicles").with(authentication(user("RESIDENT")))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/households/1/vehicles").with(authentication(user("ACCOUNTANT")))).andExpect(status().isOk());
        mvc.perform(get("/api/v1/resident/vehicles").with(authentication(user("ADMIN")))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/resident/vehicles?householdId=2").with(authentication(user("RESIDENT")))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_FILTER"));
        mvc.perform(get("/api/v1/resident/vehicles").with(authentication(user("RESIDENT")))).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"));
        mvc.perform(post("/api/v1/vehicles/1/stop").with(authentication(user("ADMIN")))).andExpect(status().isForbidden());
    }
    @Test void validationAndSuccess() throws Exception {
        var auth=authentication(user("ADMIN"));
        for (String body : List.of("{}", "{\"vehicleType\":\"OTHER\",\"plate\":\"ABCD\"}"))
            mvc.perform(post("/api/v1/households/1/vehicles").with(auth).with(csrf()).contentType("application/json").content(body)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION"));
        var vehicle=new VehicleResponse(1,1,"CAR","ABCD","ACTIVE",Instant.EPOCH,null);
        when(service.create(eq(1L),any(),eq(1L))).thenReturn(vehicle);
        when(service.stop(1,1)).thenReturn(vehicle);
        mvc.perform(post("/api/v1/households/1/vehicles").with(auth).with(csrf()).contentType("application/json").content("{\"vehicleType\":\"CAR\",\"plate\":\"ABCD\"}")).andExpect(status().isCreated());
        mvc.perform(post("/api/v1/vehicles/1/stop").with(auth).with(csrf())).andExpect(status().isOk());
    }
}
