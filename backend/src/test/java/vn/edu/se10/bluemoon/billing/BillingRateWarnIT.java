package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@SpringBootTest
@AutoConfigureMockMvc
@Import(BillingRateWarnIT.FixedClock.class)
@Transactional
class BillingRateWarnIT {
    private static final String PERIOD = "9003-05";

    @TestConfiguration
    static class FixedClock {
        @Bean @Primary Clock billingRateWarnClock() {
            return Clock.fixed(Instant.parse("9003-05-15T00:00:00Z"), ZoneOffset.UTC);
        }
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;

    @Test
    void qa01MissingWasteRateIsReportedAndCreateDoesNotWritePeriodOrAudit() throws Exception {
        long actor = actor();
        rate("MANAGEMENT_FEE", PERIOD + "-01", actor);
        long periodsBefore = count("SELECT COUNT(*) FROM billing_periods");
        long auditsBefore = count("SELECT COUNT(*) FROM audit_log WHERE action='BILLING_PERIOD_CREATED'");

        mvc.perform(get("/api/v1/billing-periods/missing-rates").param("period", PERIOD).with(authentication(auth(actor))))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value("WASTE_FEE"));
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FEE_RATE_UNAVAILABLE"));

        assertEquals(periodsBefore, count("SELECT COUNT(*) FROM billing_periods"));
        assertEquals(auditsBefore, count("SELECT COUNT(*) FROM audit_log WHERE action='BILLING_PERIOD_CREATED'"));
    }

    @Test
    void qa02RequiredRatesWithoutVehiclesAllowCreate() throws Exception {
        long actor = actor();
        rate("MANAGEMENT_FEE", PERIOD + "-01", actor);
        rate("WASTE_FEE", PERIOD + "-01", actor);
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void qa03VehicleRateIsReportedAndAddingItAllowsCreate() throws Exception {
        long actor = actor();
        String marker = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))", marker, marker);
        long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'MOTORBIKE',?,'ACTIVE',?,NOW(6))", household, "29A" + marker.substring(0, 5), actor);
        rate("MANAGEMENT_FEE", PERIOD + "-01", actor);
        rate("WASTE_FEE", PERIOD + "-01", actor);

        mvc.perform(get("/api/v1/billing-periods/missing-rates").param("period", PERIOD).with(authentication(auth(actor))))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value("MOTORBIKE_FEE"))
                .andExpect(jsonPath("$[1]").doesNotExist());
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FEE_RATE_UNAVAILABLE"));
        rate("MOTORBIKE_FEE", PERIOD + "-01", actor);
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void qa04RateEffectiveNextMonthIsStillMissing() throws Exception {
        long actor = actor();
        rate("MANAGEMENT_FEE", "9003-06-01", actor);
        rate("WASTE_FEE", "9003-06-01", actor);
        mvc.perform(get("/api/v1/billing-periods/missing-rates").param("period", PERIOD).with(authentication(auth(actor))))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value("MANAGEMENT_FEE"))
                .andExpect(jsonPath("$[1].code").value("WASTE_FEE"));
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FEE_RATE_UNAVAILABLE"));
    }

    @Test
    void createBlocksMissingCarRateWhenActiveCarExists() throws Exception {
        long actor = actor();
        String marker = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))", marker, marker);
        long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR',?,'ACTIVE',?,NOW(6))", household, "29A" + marker.substring(0, 5), actor);
        rate("MANAGEMENT_FEE", PERIOD + "-01", actor);
        rate("WASTE_FEE", PERIOD + "-01", actor);

        mvc.perform(get("/api/v1/billing-periods/missing-rates").param("period", PERIOD).with(authentication(auth(actor))))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].code").value("CAR_FEE"));
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FEE_RATE_UNAVAILABLE"));
    }

    @Test
    void activeVehicleOfInactiveHouseholdDoesNotRequireVehicleRate() throws Exception {
        long actor = actor();
        String marker = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'INACTIVE',NOW(6),NOW(6))", marker, marker);
        long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR',?,'ACTIVE',?,NOW(6))", household, "29A" + marker.substring(0, 5), actor);
        rate("MANAGEMENT_FEE", PERIOD + "-01", actor);
        rate("WASTE_FEE", PERIOD + "-01", actor);

        mvc.perform(get("/api/v1/billing-periods/missing-rates").param("period", PERIOD).with(authentication(auth(actor))))
                .andExpect(status().isOk()).andExpect(jsonPath("$").value(org.hamcrest.Matchers.empty()));
        mvc.perform(post("/api/v1/billing-periods").with(authentication(auth(actor))).with(csrf()).contentType("application/json")
                        .content("{\"period\":\"" + PERIOD + "\",\"dueDate\":\"9003-05-31\"}"))
                .andExpect(status().isCreated());
    }

    private UsernamePasswordAuthenticationToken auth(long actor) {
        return UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(actor, "test", "Test", "ACCOUNTANT", null, false),
                null, List.of(new SimpleGrantedAuthority("ROLE_ACCOUNTANT")));
    }

    private long actor() {
        String marker = "rate-warn-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ACCOUNTANT'),?,'test','test','ACTIVE',NOW(6),NOW(6))", marker);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
    }

    private void rate(String code, String date, long actor) {
        jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,10000,?,?,NOW(6) FROM fee_types WHERE code=?",
                LocalDate.parse(date), actor, code);
    }

    private long count(String sql) { return jdbc.queryForObject(sql, Long.class); }
}
