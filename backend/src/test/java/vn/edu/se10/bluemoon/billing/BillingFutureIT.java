package vn.edu.se10.bluemoon.billing;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@SpringBootTest(properties = "app.reminder.enabled=false")
@AutoConfigureMockMvc
@Transactional
class BillingFutureIT {
    private static final String PERIODS = "/api/v1/billing-periods";
    private static final String CURRENT = "9004-05";
    private static final String NEXT = "9004-06";
    private static final List<String> SERVICES = List.of("ELECTRICITY", "WATER", "INTERNET");

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean Clock clock;

    private final JsonMapper json = JsonMapper.builder().build();
    private Instant now;
    private String householdCode;
    private long householdId;
    private long accountantId;
    private RequestPostProcessor accountant;
    private RequestPostProcessor admin;
    private RequestPostProcessor resident;

    @BeforeEach
    void setup() {
        now = Instant.parse("9004-05-31T16:59:59Z");
        when(clock.instant()).thenAnswer(call -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        when(clock.withZone(any(ZoneId.class))).thenAnswer(call -> Clock.fixed(now, call.getArgument(0)));
        householdCode = "future-" + UUID.randomUUID();
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",
                householdCode, householdCode);
        householdId = count("SELECT id FROM households WHERE household_code=?", householdCode);
        accountantId = user("ACCOUNTANT", null);
        accountant = auth(accountantId, "ACCOUNTANT", null);
        admin = auth(user("ADMIN", null), "ADMIN", null);
        resident = auth(user("RESIDENT", householdId), "RESIDENT", householdId);
        rate("MANAGEMENT_FEE", CURRENT + "-01");
    }

    @Test
    void qa01() throws Exception {
        rate("WASTE_FEE", CURRENT + "-01");
        for (String month : List.of(NEXT, "9005-05")) {
            create(month).andExpect(status().isCreated())
                    .andExpect(jsonPath("$.period").value(month))
                    .andExpect(jsonPath("$.status").value("DRAFT"))
                    .andExpect(jsonPath("$.editable").value(true))
                    .andExpect(jsonPath("$.expired").value(false))
                    .andExpect(jsonPath("$.allowedActions", contains("PREVIEW", "UPDATE", "CANCEL")));
        }
        for (String month : List.of("9005-06", "9004-04")) {
            create(month).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_PERIOD"));
            assertEquals(0L, count("SELECT COUNT(*) FROM billing_periods WHERE period=?", month));
        }
        create(NEXT).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("BILLING_PERIOD_EXISTS"));
        write(post(PERIODS), accountant, Map.of("period", "9004-07", "dueDate", NEXT + "-30"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_DATE"));
    }

    @Test
    void qa02() throws Exception {
        rate("WASTE_FEE", CURRENT + "-01");
        long id = draft(NEXT);
        for (String service : SERVICES) notCollected(id, service);
        long auditsBefore = count("SELECT COUNT(*) FROM audit_log WHERE entity_type='BillingPeriod' AND entity_id=?", Long.toString(id));
        write(post(path(id) + "/submit"), accountant, Map.of("version", 0))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("BILLING_PERIOD_NOT_STARTED"));
        assertEquals(1L, count("SELECT COUNT(*) FROM billing_periods WHERE id=? AND status='DRAFT' AND version=0 AND revision=0", id));
        assertEquals(0L, count("SELECT COUNT(*) FROM billing_submissions WHERE period_id=?", id));
        assertEquals(auditsBefore, count("SELECT COUNT(*) FROM audit_log WHERE entity_type='BillingPeriod' AND entity_id=?", Long.toString(id)));

        now = Instant.parse("9004-05-31T17:00:00Z");
        mvc.perform(get(path(id)).with(accountant)).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.allowedActions", contains("PREVIEW", "UPDATE", "SUBMIT")));
        write(post(path(id) + "/submit"), accountant, Map.of("version", 0))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING_APPROVAL"))
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.latestRevision").value(1));
        assertEquals(1L, count("SELECT COUNT(*) FROM billing_submissions WHERE period_id=? AND revision=1", id));
        assertEquals(1L, auditCount(id, "BILLING_PERIOD_SUBMITTED"));
    }

    @Test
    void qa03() throws Exception {
        rate("WASTE_FEE", CURRENT + "-01");
        long id = draft(NEXT);
        write(patch(path(id)), accountant, Map.of("version", 0, "dueDate", NEXT + "-24"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.dueDate").value(NEXT + "-24"))
                .andExpect(jsonPath("$.version").value(1));
        for (String service : SERVICES) {
            mvc.perform(put(path(id) + "/imports/" + service).with(accountant).with(csrf()).contentType("text/csv")
                            .content("household_code,period,service,amount\n" + householdCode + "," + NEXT + "," + service + ",12000\n"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.service").value(service))
                    .andExpect(jsonPath("$.mode").value("IMPORTED")).andExpect(jsonPath("$.rowCount").value(1));
        }
        notCollected(id, "INTERNET");
        var surcharge = body(write(post("/api/v1/fee-types"), accountant, Map.of(
                "name", "Phụ phí thử", "calculationMethod", "PER_HOUSEHOLD", "unitPrice", 25000))
                .andExpect(status().isCreated()));
        String charge = path(id) + "/charges/" + surcharge.get("id").asLong();
        mvc.perform(get(charge).with(accountant)).andExpect(status().isOk())
                .andExpect(jsonPath("$.households[?(@.householdId == " + householdId + ")].selected", contains(true)));
        String householdLines = "$.households.content[?(@.householdId == " + householdId + ")].lines";
        mvc.perform(get(path(id) + "/preview").with(accountant)).andExpect(status().isOk())
                .andExpect(jsonPath(householdLines + "[?(@.feeTypeCode == '" + surcharge.get("code").asString() + "')].amount", contains("25000")));
        write(put(charge), accountant, Map.of("version", 1, "amounts", List.of(),
                "excluded", List.of(Map.of("householdId", householdId, "reason", "Miễn phụ phí thử"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.households[?(@.householdId == " + householdId + ")].selected", contains(false)));
        mvc.perform(get(path(id) + "/preview").with(admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.exclusions[0].householdId").value(householdId))
                .andExpect(jsonPath("$.exclusions[0].reason").value("Miễn phụ phí thử"))
                .andExpect(jsonPath(householdLines + "[*].feeTypeCode",
                        containsInAnyOrder("MANAGEMENT_FEE", "WASTE_FEE", "ELECTRICITY_FEE", "WATER_FEE")));
        mvc.perform(get(path(id)).with(admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.expired").value(false)).andExpect(jsonPath("$.editable").value(false))
                .andExpect(jsonPath("$.allowedActions", contains("PREVIEW")));
    }

    @Test
    void qa04() throws Exception {
        rate("WASTE_FEE", CURRENT + "-01");
        long id = draft(NEXT);
        notCollected(id, "WATER");
        write(patch(path(id)), accountant, Map.of("version", 0, "dueDate", NEXT + "-25")).andExpect(status().isOk());
        write(post(path(id) + "/cancel"), accountant, Map.of("version", 1))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
        cancel(id, accountant, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_VERSION"));
        assertEquals(0L, auditCount(id, "BILLING_PERIOD_CANCELLED"));
        cancel(id, accountant, 1).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED")).andExpect(jsonPath("$.version").value(2))
                .andExpect(jsonPath("$.cancelReason").value("Hủy bản nháp thử"));
        var secondAccountant = auth(user("ACCOUNTANT", null), "ACCOUNTANT", null);
        cancel(id, accountant, 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_VERSION"));
        cancel(id, secondAccountant, 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_VERSION"));
        cancel(id, secondAccountant, 2).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertEquals(1L, auditCount(id, "BILLING_PERIOD_CANCELLED"));
        assertEquals(0L, count("SELECT COUNT(*) FROM invoices WHERE period_id=?", id));
        mvc.perform(put(path(id) + "/imports/WATER").with(accountant).with(csrf()).contentType("text/csv")
                        .content("household_code,period,service,amount\n" + householdCode + "," + NEXT + ",WATER,12000\n"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        write(post(path(id) + "/imports/INTERNET/not-collected"), accountant, null)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        long replacement = body(create(NEXT).andExpect(status().isCreated())
                .andExpect(jsonPath("$.replacesPeriodId").value(id))).get("id").asLong();
        assertNotEquals(id, replacement);
        mvc.perform(get(path(replacement) + "/imports").with(accountant)).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.service == 'WATER')].mode", contains("NOT_COLLECTED")));
    }

    @Test
    void qa05() throws Exception {
        rate("WASTE_FEE", CURRENT + "-01");
        long future = draft(NEXT);
        long current = draft(CURRENT);
        cancel(future, admin, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        write(post(path(future) + "/withdraw"), accountant, Map.of("version", 0))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        write(post(path(future) + "/return"), admin, Map.of("version", 0, "reason", "Trả bản nháp thử"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        write(post(path(future) + "/issue"), admin, Map.of("version", 0, "revision", 0))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        cancel(current, admin, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        cancel(current, accountant, 0).andExpect(status().isForbidden());
        cancel(future, resident, 0).andExpect(status().isForbidden());
        cancel(future, null, 0).andExpect(status().isUnauthorized());
        mvc.perform(post(path(future) + "/cancel").with(accountant).contentType("application/json")
                        .content("{\"version\":0,\"reason\":\"Hủy\"}"))
                .andExpect(status().isForbidden());
        assertEquals(0L, auditCount(future, "BILLING_PERIOD_CANCELLED"));

        for (String service : SERVICES) notCollected(current, service);
        write(post(path(current) + "/submit"), accountant, Map.of("version", 0)).andExpect(status().isOk());
        cancel(current, accountant, 1).andExpect(status().isForbidden());
        write(post(path(current) + "/issue"), admin, Map.of("version", 1, "revision", 1))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ISSUED"));
        cancel(current, accountant, 2).andExpect(status().isForbidden());
        assertEquals(0L, auditCount(current, "BILLING_PERIOD_CANCELLED"));
        cancel(current, admin, 2).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));

        now = Instant.parse("9004-06-30T17:00:00Z");
        cancel(future, accountant, 0).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        cancel(future, admin, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("BILLING_PERIOD_EXPIRED"));
        assertEquals(0L, auditCount(future, "BILLING_PERIOD_CANCELLED"));
    }

    @Test
    void qa06() throws Exception {
        rate("WASTE_FEE", "9004-07-01");
        mvc.perform(get(PERIODS + "/missing-rates").param("period", NEXT).with(accountant))
                .andExpect(status().isOk()).andExpect(jsonPath("$[*].code", contains("WASTE_FEE")));
        create(NEXT).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FEE_RATE_UNAVAILABLE"));
        assertEquals(0L, count("SELECT COUNT(*) FROM billing_periods WHERE period=?", NEXT));
        assertEquals(0L, count("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='BILLING_PERIOD_CREATED'", accountantId));
    }

    private long draft(String month) throws Exception {
        return body(create(month).andExpect(status().isCreated())).get("id").asLong();
    }

    private ResultActions create(String month) throws Exception {
        return write(post(PERIODS), accountant, Map.of("period", month, "dueDate", YearMonth.parse(month).atEndOfMonth().toString()));
    }

    private void notCollected(long id, String service) throws Exception {
        write(post(path(id) + "/imports/" + service + "/not-collected"), accountant, null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.mode").value("NOT_COLLECTED"))
                .andExpect(jsonPath("$.rowCount").value(0));
    }

    private ResultActions cancel(long id, RequestPostProcessor role, long version) throws Exception {
        return write(post(path(id) + "/cancel"), role, Map.of("version", version, "reason", "Hủy bản nháp thử"));
    }

    private ResultActions write(MockHttpServletRequestBuilder request, RequestPostProcessor actor, Object payload) throws Exception {
        request.with(csrf());
        if (actor != null) request.with(actor);
        if (payload != null) request.contentType("application/json").content(json.writeValueAsString(payload));
        return mvc.perform(request);
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private String path(long id) { return PERIODS + "/" + id; }

    private long count(String sql, Object... args) { return jdbc.queryForObject(sql, Long.class, args); }

    private long auditCount(long id, String action) {
        return count("SELECT COUNT(*) FROM audit_log WHERE entity_type='BillingPeriod' AND entity_id=? AND action=?", Long.toString(id), action);
    }

    private long user(String role, Long household) {
        String name = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at)
                VALUES((SELECT id FROM roles WHERE code=?),?,'test','test','ACTIVE',?,NOW(6),NOW(6))
                """, role, name, household);
        return count("SELECT id FROM users WHERE username=?", name);
    }

    private void rate(String code, String date) {
        jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,10000,?,?,NOW(6) FROM fee_types WHERE code=?",
                LocalDate.parse(date), accountantId, code);
    }

    private RequestPostProcessor auth(long id, String role, Long household) {
        var actor = new AuthenticatedUser(id, "test", "test", role, household, false);
        return authentication(UsernamePasswordAuthenticationToken.authenticated(actor, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }
}
