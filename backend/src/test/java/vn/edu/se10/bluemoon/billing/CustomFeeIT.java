package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.math.BigDecimal;
import java.sql.Connection;
import java.time.*;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.LongStream;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.*;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import vn.edu.se10.bluemoon.billing.api.CreateFeeTypeRequest;
import vn.edu.se10.bluemoon.billing.api.ReplaceFeeChargeRequest;
import vn.edu.se10.bluemoon.billing.application.BillingPeriodService;
import vn.edu.se10.bluemoon.billing.application.FeeChargeService;
import vn.edu.se10.bluemoon.billing.application.FeeRateService;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.residency.api.MoveOutRequest;
import vn.edu.se10.bluemoon.residency.application.ResidentService;

/** V2-12: loại phí tùy chỉnh, tính theo thành viên, chọn hộ theo kỳ. Tên ca theo hợp đồng V2-12 mục 8. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(CustomFeeIT.FixedClock.class)
class CustomFeeIT {
    @TestConfiguration
    static class FixedClock {
        @Bean @Primary Clock customFeeClock() { return Clock.fixed(Instant.parse("9002-03-15T00:00:00Z"), ZoneOffset.UTC); }
    }

    private static final String PERIOD = "9002-03";
    private static final String NEXT_PERIOD = "9002-04";
    private final JsonMapper json = JsonMapper.builder().build();

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired FeeChargeService charges;
    @Autowired BillingPeriodService periodService;
    @Autowired FeeRateService feeTypes;
    @Autowired ResidentService residentService;
    @MockitoSpyBean AuditService audit;

    String marker;
    long accountantId, adminId, h1, h2, h3, periodId, perHome, perArea, perMember;
    UsernamePasswordAuthenticationToken accountant, admin, resident;

    @BeforeEach
    void setUp() throws Exception {
        marker = "v212-" + UUID.randomUUID().toString().substring(0, 12);
        h1 = household("A", "50.00");
        h2 = household("B", "70.55");
        h3 = household("C", "80.00");
        accountantId = user("ACCOUNTANT", "acc", null);
        adminId = user("ADMIN", "adm", null);
        accountant = token(accountantId, "acc", "ACCOUNTANT", null);
        admin = token(adminId, "adm", "ADMIN", null);
        resident = token(user("RESIDENT", "res", h1), "res", "RESIDENT", h1);
        for (String status : new String[] {"RESIDING", "RESIDING", "TEMPORARILY_ABSENT", "MOVED_OUT"}) person(h1, status);
        person(h3, "RESIDING");
        rate("MANAGEMENT_FEE", "10000");
        rate("WASTE_FEE", "30000");
        periodId = ok(post("/api/v1/billing-periods"), accountant, Map.of("period", PERIOD, "dueDate", "9002-03-31"), 201).get("id").asLong();
        for (String service : new String[] {"ELECTRICITY", "WATER", "INTERNET"}) {
            ok(post("/api/v1/billing-periods/" + periodId + "/imports/" + service + "/not-collected"), accountant, null, 200);
        }
        perHome = createType("F_ho " + marker, "PER_HOUSEHOLD", "20000");
        perArea = createType("F_dt " + marker, "AREA", "1000.01");
        perMember = createType("F_tv " + marker, "PER_MEMBER", "10000.50");
    }

    @AfterEach
    void cleanUp() {
        String periods = "(SELECT id FROM billing_periods WHERE created_by=" + accountantId + ")";
        String submissions = "(SELECT id FROM billing_submissions WHERE period_id IN " + periods + ")";
        String homes = "(SELECT id FROM households WHERE household_code LIKE '" + marker + "%')";
        jdbc.update("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id IN " + periods + ")");
        jdbc.update("DELETE FROM invoices WHERE period_id IN " + periods);
        jdbc.update("DELETE FROM billing_submission_exclusions WHERE submission_id IN " + submissions);
        jdbc.update("DELETE FROM billing_submission_items WHERE submission_id IN " + submissions);
        jdbc.update("DELETE FROM billing_submissions WHERE period_id IN " + periods);
        // Kỳ lập lại trỏ về kỳ đã hủy (FK), xóa kỳ mới trước.
        jdbc.update("DELETE FROM billing_periods WHERE created_by=? ORDER BY id DESC", accountantId);
        for (String table : new String[] {"fee_import_amounts", "fee_import_services", "fee_exclusions"}) {
            jdbc.update("DELETE FROM " + table + " WHERE period IN (?,?)", PERIOD, NEXT_PERIOD);
        }
        jdbc.update("DELETE FROM fee_rates WHERE created_by=?", accountantId);
        jdbc.update("DELETE FROM fee_types WHERE is_custom AND name LIKE ?", "%" + marker + "%");
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (SELECT id FROM users WHERE username LIKE ?)", marker + "%");
        jdbc.update("DELETE FROM residency_changes WHERE household_id IN " + homes);
        jdbc.update("DELETE FROM residents WHERE household_id IN " + homes);
        jdbc.update("DELETE FROM users WHERE username LIKE ?", marker + "%");
        jdbc.update("DELETE FROM households WHERE household_code LIKE ?", marker + "%");
    }

    @Test
    void qa21_rangBuocSchemaV18() {
        String names = "SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND constraint_name IN ";
        assertEquals(3, jdbc.queryForObject(names + "('ck_fee_types_method_v4','ck_submission_item_method_v4','ck_invoice_line_method_v4')", Integer.class));
        assertEquals(0, jdbc.queryForObject(names + "('ck_fee_types_method_v3','ck_submission_item_method_v3','ck_invoice_line_method_v3')", Integer.class));
        rejected("ck_fee_types_method_v4", "INSERT INTO fee_types(code,name,calculation_method) VALUES(?,?,'UNKNOWN')", marker, marker);
        rejected("ck_fee_types_stopped", "UPDATE fee_types SET stopped_at=NOW(6) WHERE code='WASTE_FEE'");
        String exclusion = "INSERT INTO fee_exclusions(period,fee_type_id,household_id,reason) VALUES(?,?,?,?)";
        rejected("ck_fee_exclusion_reason", exclusion, PERIOD, perHome, h1, "   ");
        jdbc.update(exclusion, PERIOD, perHome, h1, "Lý do");
        assertThrows(DuplicateKeyException.class, () -> jdbc.update(exclusion, PERIOD, perHome, h1, "Lý do khác"));
        rejected("ck_fee_import_amount_excluded",
                "INSERT INTO fee_import_amounts(period,fee_type_id,household_id,amount,exclude_reason) SELECT ?,id,?,1,'x' FROM fee_types WHERE code='ELECTRICITY_FEE'",
                PERIOD, h1);
    }

    @Test
    void qa22_nangCapTu17GiuDuLieuCu() throws Exception {
        String schema = "qa_v212_" + UUID.randomUUID().toString().replace("-", "");
        // Lỗi dọn dẹp thành suppressed, không che lỗi đầu.
        try (AutoCloseable dropSchema = () -> jdbc.execute("DROP DATABASE IF EXISTS " + schema)) {
            flyway(schema, "17").migrate();
            try (Connection connection = dataSource.getConnection()) {
                String original = connection.getCatalog();
                connection.setCatalog(schema);
                try {
                    var old = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
                    old.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ACCOUNTANT'),'old','test','test','ACTIVE',NOW(6),NOW(6))");
                    old.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES('old','old',50,'ACTIVE',NOW(6),NOW(6))");
                    old.update("INSERT INTO fee_types(code,name,calculation_method) VALUES('OLD_FEE','Phí cũ','AREA')");
                    old.update("INSERT INTO fee_import_services(period,fee_type_id,mode,row_count,updated_by,updated_at) SELECT '2026-01',t.id,'IMPORTED',1,u.id,NOW(6) FROM fee_types t, users u WHERE t.code='ELECTRICITY_FEE' AND u.username='old'");
                    old.update("INSERT INTO fee_import_amounts(period,fee_type_id,household_id,amount) SELECT '2026-01',t.id,h.id,5000 FROM fee_types t, households h WHERE t.code='ELECTRICITY_FEE'");
                    old.update("INSERT INTO billing_periods(period,due_date,status,version,revision,receipt_count,created_by,created_at) SELECT '2026-01','2026-01-31','ISSUED',0,1,0,id,NOW(6) FROM users WHERE username='old'");
                    old.update("INSERT INTO invoices(period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) SELECT p.id,h.id,'old','old','2026-01-31',5000,'ISSUED',NOW(6) FROM billing_periods p, households h");
                    String amounts = "SELECT period,fee_type_id,household_id,amount FROM fee_import_amounts";
                    String invoices = "SELECT * FROM invoices";
                    String type = "SELECT id,code,name,calculation_method FROM fee_types WHERE code='OLD_FEE'";
                    var amountsBefore = old.queryForList(amounts);
                    var invoicesBefore = old.queryForList(invoices);
                    var typeBefore = old.queryForList(type);
                    flyway(schema, "18").migrate();
                    assertEquals("18", old.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1", String.class));
                    assertEquals(amountsBefore, old.queryForList(amounts));
                    assertEquals(invoicesBefore, old.queryForList(invoices));
                    assertEquals(typeBefore, old.queryForList(type));
                    assertEquals(0, old.queryForObject("SELECT COUNT(*) FROM fee_types WHERE is_custom OR stopped_at IS NOT NULL", Integer.class));
                    assertEquals(0, old.queryForObject("SELECT COUNT(*) FROM fee_import_amounts WHERE exclude_reason IS NOT NULL", Integer.class));
                } finally {
                    connection.setCatalog(original);
                }
            }
        } catch (Exception e) {
            // Như DebtReminderIT qa01: user CI không được tạo schema thì bỏ qua, mọi lỗi khác vẫn đỏ.
            if (schemaPermissionDenied(e)) Assumptions.abort("BLOCKED qa22: MySQL lacks CREATE DATABASE privilege");
            throw e;
        }
    }

    private static boolean schemaPermissionDenied(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof java.sql.SQLException sql && (sql.getErrorCode() == 1044 || sql.getErrorCode() == 1142)) return true;
            if (cause.getMessage() != null && cause.getMessage().toLowerCase().contains("access denied")
                    && cause.getMessage().toLowerCase().contains("database")) return true;
        }
        return false;
    }

    @Test
    void qa23_taoLoaiPhiVaKiemDauVao() throws Exception {
        var body = ok(post("/api/v1/fee-types"), accountant, type("  Phí vệ sinh " + marker + "  ", "PER_HOUSEHOLD", "5000"), 201);
        long id = body.get("id").asLong();
        assertEquals("Phí vệ sinh " + marker, body.get("name").asString());
        assertTrue(body.get("custom").asBoolean());
        assertTrue(body.get("stoppedAt").isNull());
        assertTrue(body.get("code").asString().matches("CUSTOM_[0-9a-f]{32}"));
        assertEquals("hộ/tháng", body.get("unit").asString());
        assertEquals(1, count("SELECT COUNT(*) FROM fee_rates WHERE fee_type_id=" + id));
        assertEquals(1, count("SELECT COUNT(*) FROM fee_rates WHERE effective_from='9002-03-01' AND unit_price=5000 AND fee_type_id=" + id));
        assertEquals(1, count("SELECT COUNT(*) FROM audit_log WHERE action='FEE_TYPE_CREATED' AND entity_id='" + id + "'"));

        int types = count("SELECT COUNT(*) FROM fee_types");
        int rates = count("SELECT COUNT(*) FROM fee_rates");
        code("FEE_TYPE_NAME_EXISTS", post("/api/v1/fee-types"), accountant, type("Phi ve sinh " + marker, "AREA", "1"), 409);
        for (Map<String, String> bad : List.of(type("a" + marker, "PER_VEHICLE", "1"), type("b" + marker, "IMPORTED", "1"),
                type("c" + marker, "UNKNOWN", "1"), type("d" + marker, "AREA", "0"), type("e" + marker, "AREA", "1.005"),
                type("   ", "AREA", "1"), type(marker + "x".repeat(151 - marker.length()), "AREA", "1"))) {
            code("VALIDATION", post("/api/v1/fee-types"), accountant, bad, 400);
        }
        assertEquals(types, count("SELECT COUNT(*) FROM fee_types"));
        assertEquals(rates, count("SELECT COUNT(*) FROM fee_rates"));
        var listed = row(ok(get("/api/v1/fee-types"), admin, null, 200), "id", Long.toString(perMember));
        assertEquals("người/tháng", listed.get("unit").asString());
        assertTrue(listed.get("custom").asBoolean());
    }

    @Test
    void qa24_quyenVaCsrfCuaRouteLoaiPhi() throws Exception {
        int types = count("SELECT COUNT(*) FROM fee_types");
        var body = json.writeValueAsString(type("Q " + marker, "AREA", "1"));
        for (String path : new String[] {"/api/v1/fee-types", "/api/v1/fee-types/" + perHome + "/stop"}) {
            mvc.perform(post(path).with(csrf()).contentType("application/json").content(body)).andExpect(r -> assertEquals(401, r.getResponse().getStatus()));
            ok(post(path), resident, type("Q " + marker, "AREA", "1"), 403);
            ok(post(path), admin, type("Q " + marker, "AREA", "1"), 403);
            mvc.perform(post(path).with(authentication(accountant)).contentType("application/json").content(body))
                    .andExpect(r -> assertEquals(403, r.getResponse().getStatus()));
        }
        assertEquals(types, count("SELECT COUNT(*) FROM fee_types"));
        assertEquals(0, count("SELECT COUNT(*) FROM fee_types WHERE stopped_at IS NOT NULL AND name LIKE '%" + marker + "%'"));
        ok(get("/api/v1/fee-types"), admin, null, 200);
        ok(get("/api/v1/fee-types"), accountant, null, 200);
        ok(get("/api/v1/fee-types"), resident, null, 403);
        code("FEE_TYPE_NOT_FOUND", post("/api/v1/fee-types/9223372036854775807/stop"), accountant, null, 404);
    }

    @Test
    void qa25_tinhTheoHoDienTichThanhVien() throws Exception {
        assertEquals("630003", preview(h1).get("total").asString());
        assertEquals("826051", preview(h2).get("total").asString());
        assertEquals("940002", preview(h3).get("total").asString());
        assertEquals("50001", line(preview(h1), "F_dt").get("amount").asString());
        assertEquals("70551", line(preview(h2), "F_dt").get("amount").asString());
        var members = line(preview(h1), "F_tv");
        assertEquals(0, new BigDecimal("3").compareTo(new BigDecimal(members.get("quantity").asString())));
        assertEquals("MEMBER", members.get("unit").asString());
        assertEquals("30002", members.get("amount").asString());
        assertTrue(members.get("areaM2").isNull());
        assertEquals("10001", line(preview(h3), "F_tv").get("amount").asString());
        assertNull(line(preview(h2), "F_tv"));

        submit();
        issue(200);
        String items = "SELECT s.household_id,s.fee_type_id,s.fee_type_name,s.calculation_method,s.area_m2,s.quantity,s.unit_price,s.fee_rate_id,s.amount FROM billing_submission_items s JOIN billing_submissions b ON b.id=s.submission_id WHERE b.period_id=? ORDER BY s.household_id,s.fee_type_id";
        String lines = "SELECT i.household_id,l.fee_type_id,l.fee_type_name,l.calculation_method,l.area_m2,l.quantity,l.unit_price,l.fee_rate_id,l.amount FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? ORDER BY i.household_id,l.fee_type_id";
        assertEquals(jdbc.queryForList(items, periodId), jdbc.queryForList(lines, periodId));
        assertEquals(630003, count("SELECT total FROM invoices WHERE period_id=" + periodId + " AND household_id=" + h1));
        assertEquals(826051, count("SELECT total FROM invoices WHERE period_id=" + periodId + " AND household_id=" + h2));
        assertEquals(940002, count("SELECT total FROM invoices WHERE period_id=" + periodId + " AND household_id=" + h3));
    }

    @Test
    void qa25_loaiTheoThanhVienKhongCoDongVanPhatHanhDuoc() throws Exception {
        jdbc.update("UPDATE residents SET residency_status='MOVED_OUT' WHERE household_id IN (?,?,?)", h1, h2, h3);
        submit();
        issue(200);
        assertEquals(0, count("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE l.fee_type_id="
                + perMember + " AND i.household_id IN (" + h1 + "," + h2 + "," + h3 + ")"));
    }

    @Test
    void qa26_xemTruocPhiBoQuaLoaiTuyChinh() throws Exception {
        var body = ok(get("/api/v1/fee-preview?householdId=" + h1 + "&period=" + PERIOD), accountant, null, 200);
        assertEquals(2, body.get("lines").size());
    }

    @Test
    void qa32_themNhanKhauSauKhiTrinhChanPhatHanh() throws Exception {
        submit();
        person(h1, "RESIDING");
        assertEquals("BILLING_INPUT_CHANGED", issue(409).get("code").asString());
        withdraw();
        submit();
        issue(200);
        String invoiceLine = " FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=" + periodId + " AND i.household_id=" + h1 + " AND l.fee_type_id=" + perMember;
        assertEquals(4, count("SELECT l.quantity" + invoiceLine));
        assertEquals(40002, count("SELECT l.amount" + invoiceLine));
    }

    @Test
    void qa32_doiSangTamVangKhongChanPhatHanh() throws Exception {
        submit();
        jdbc.update("UPDATE residents SET residency_status='TEMPORARILY_ABSENT' WHERE household_id=? AND residency_status='RESIDING'", h1);
        issue(200);
    }

    @Test
    void qa33_ngungLoaiPhi() throws Exception {
        submit();
        var stopped = ok(post("/api/v1/fee-types/" + perHome + "/stop"), accountant, null, 200);
        assertFalse(stopped.get("stoppedAt").isNull());
        assertEquals(1, count("SELECT COUNT(*) FROM audit_log WHERE action='FEE_TYPE_STOPPED' AND entity_id='" + perHome + "'"));
        assertEquals("BILLING_INPUT_CHANGED", issue(409).get("code").asString());
        withdraw();
        submit();
        issue(200);
        assertEquals(0, count("SELECT COUNT(*) FROM invoice_lines WHERE fee_type_id=" + perHome));
        code("FEE_TYPE_ALREADY_STOPPED", post("/api/v1/fee-types/" + perHome + "/stop"), accountant, null, 409);
        long management = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='MANAGEMENT_FEE'", Long.class);
        code("FEE_TYPE_NOT_CUSTOM", post("/api/v1/fee-types/" + management + "/stop"), accountant, null, 409);
        code("FEE_TYPE_STOPPED", post("/api/v1/fee-rates"), accountant,
                Map.of("feeTypeId", perHome, "unitPrice", "1", "effectiveFrom", "9002-04-01"), 409);
        createType("F_ho " + marker, "PER_HOUSEHOLD", "1");
    }

    @Test
    void qa34_ngungSauPhatHanhKhongDoiHoaDon() throws Exception {
        submit();
        issue(200);
        String lines = "SELECT l.fee_type_name,l.quantity,l.unit_price,l.amount,i.total FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? ORDER BY l.id";
        var before = jdbc.queryForList(lines, periodId);
        ok(post("/api/v1/fee-types/" + perArea + "/stop"), accountant, null, 200);
        assertEquals(before, jdbc.queryForList(lines, periodId));
        long invoice = jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, periodId, h1);
        var detail = ok(get("/api/v1/resident/invoices/" + invoice), resident, null, 200);
        assertNotNull(line(detail, "F_dt"));
        assertEquals("MEMBER", line(detail, "F_tv").get("unit").asString());
    }

    @Test
    void qa37_auditLoiThiKhongGhiLoaiPhi() throws Exception {
        int types = count("SELECT COUNT(*) FROM fee_types");
        int rates = count("SELECT COUNT(*) FROM fee_rates");
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        for (String action : new String[] {"FEE_TYPE_CREATED", "FEE_TYPE_STOPPED"}) {
            doThrow(new IllegalStateException("test audit failure")).when(target)
                    .record(anyLong(), eq(action), anyString(), anyString(), anyMap());
        }
        ok(post("/api/v1/fee-types"), accountant, type("R " + marker, "AREA", "1"), 500);
        ok(post("/api/v1/fee-types/" + perHome + "/stop"), accountant, null, 500);
        assertEquals(types, count("SELECT COUNT(*) FROM fee_types"));
        assertEquals(rates, count("SELECT COUNT(*) FROM fee_rates"));
        assertEquals(1, count("SELECT COUNT(*) FROM fee_types WHERE stopped_at IS NULL AND id=" + perHome));
    }

    @Test
    void qa24_quyenVaCsrfCuaRouteChonHo() throws Exception {
        String list = "/api/v1/billing-periods/" + periodId + "/charges";
        String one = list + "/" + perHome;
        var body = json.writeValueAsString(replacement(version(), List.of(excluded(h1, "x")), List.of()));
        long before = version();
        mvc.perform(get(list)).andExpect(r -> assertEquals(401, r.getResponse().getStatus()));
        mvc.perform(get(one)).andExpect(r -> assertEquals(401, r.getResponse().getStatus()));
        mvc.perform(put(one).with(csrf()).contentType("application/json").content(body)).andExpect(r -> assertEquals(401, r.getResponse().getStatus()));
        ok(get(list), resident, null, 403);
        ok(get(one), resident, null, 403);
        ok(put(one), resident, replacement(before, List.of(), List.of()), 403);
        ok(put(one), admin, replacement(before, List.of(), List.of()), 403);
        mvc.perform(put(one).with(authentication(accountant)).contentType("application/json").content(body))
                .andExpect(r -> assertEquals(403, r.getResponse().getStatus()));
        ok(get(list), admin, null, 200);
        ok(get(one), admin, null, 200);
        ok(get(list), accountant, null, 200);
        assertEquals(before, version());
        assertEquals(0, exclusionRows());
    }

    @Test
    void qa27_boMotHoKhoiKhoanPhi() throws Exception {
        long before = version();
        var saved = replace(perHome, List.of(excluded(h1, "  Miễn  ")), List.of(), 200);
        assertEquals(before + 1, saved.get("version").asLong());
        assertEquals(before + 1, version());
        assertEquals(before + 1, jdbc.queryForObject("SELECT version FROM billing_periods WHERE id=?", Long.class, periodId));
        var home = row(saved.get("households"), "householdId", Long.toString(h1));
        assertFalse(home.get("selected").asBoolean());
        assertEquals("Miễn", home.get("reason").asString());
        assertTrue(home.get("amount").isNull());
        assertEquals(marker + "A", home.get("householdCode").asString());
        assertEquals(marker + "A", home.get("apartmentCode").asString());
        var other = row(saved.get("households"), "householdId", Long.toString(h2));
        assertTrue(other.get("selected").asBoolean());
        assertTrue(other.get("reason").isNull());

        var list = ok(get("/api/v1/billing-periods/" + periodId + "/charges"), admin, null, 200);
        assertEquals(8, list.size(), list.toString());
        var charge = row(list, "feeTypeId", Long.toString(perHome));
        assertEquals(1, charge.get("excludedCount").asInt());
        assertTrue(charge.get("excludable").asBoolean());
        assertTrue(charge.get("importMode").isNull());
        assertEquals("PER_HOUSEHOLD", charge.get("calculationMethod").asString());
        assertFalse(row(list, "code", "MANAGEMENT_FEE").get("excludable").asBoolean());
        assertFalse(row(list, "code", "WASTE_FEE").get("excludable").asBoolean());
        assertTrue(row(list, "code", "WATER_FEE").get("excludable").asBoolean());
        assertEquals("NOT_COLLECTED", row(list, "code", "WATER_FEE").get("importMode").asString());

        var draft = ok(get("/api/v1/billing-periods/" + periodId + "/preview"), accountant, null, 200);
        assertEquals(1, draft.get("exclusions").size());
        submit();
        for (String path : new String[] {"/submissions", "/preview"}) {
            var exclusion = ok(get("/api/v1/billing-periods/" + periodId + path), admin, null, 200).get("exclusions").get(0);
            assertEquals(h1, exclusion.get("householdId").asLong());
            assertEquals("Miễn", exclusion.get("reason").asString());
            assertEquals("F_ho " + marker, exclusion.get("feeTypeName").asString());
            assertTrue(exclusion.get("feeTypeCode").asString().startsWith("CUSTOM_"));
            assertEquals(marker + "A", exclusion.get("householdCode").asString());
            assertEquals(marker + "A", exclusion.get("apartmentCode").asString());
        }
        assertEquals("610003", preview(h1).get("total").asString());
        issue(200);
        assertEquals(610003, count("SELECT total FROM invoices WHERE period_id=" + periodId + " AND household_id=" + h1));
        assertEquals(0, count("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.household_id=" + h1 + " AND l.fee_type_id=" + perHome));

        var changes = jdbc.queryForList("SELECT changes FROM audit_log WHERE action='BILLING_EXCLUSIONS_REPLACED' AND actor_user_id=?", String.class, accountantId);
        assertEquals(1, changes.size());
        var entry = json.readTree(changes.getFirst());
        assertEquals(4, entry.size());
        assertEquals(PERIOD, entry.get("period").asString());
        assertTrue(entry.get("feeTypeCode").asString().startsWith("CUSTOM_"));
        assertEquals("1", entry.get("excludedCount").asString());
        assertEquals(Long.toString(h1), entry.get("excludedHouseholdIds").asString());
        assertFalse(changes.getFirst().contains("Miễn"));
        long invoice = jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, periodId, h1);
        assertFalse(ok(get("/api/v1/resident/invoices/" + invoice), resident, null, 200).toString().contains("Miễn"));
        assertFalse(ok(get("/api/v1/resident/invoices"), resident, null, 200).toString().contains("Miễn"));
    }

    @Test
    void qa27_nhieuHoThiAuditChiaThanhNhieuDong() throws Exception {
        List<Long> bulk = new ArrayList<>();
        for (int i = 0; i < 160; i++) bulk.add(household("Z" + i, "10.00"));
        replace(perHome, bulk.stream().map(id -> excluded(id, "x")).toList(), List.of(), 200);
        var changes = jdbc.queryForList("SELECT changes FROM audit_log WHERE action='BILLING_EXCLUSIONS_REPLACED' AND actor_user_id=? ORDER BY id", String.class, accountantId);
        assertEquals(2, changes.size());
        Set<String> logged = new HashSet<>();
        for (String change : changes) {
            var entry = json.readTree(change);
            assertEquals("160", entry.get("excludedCount").asString());
            logged.addAll(List.of(entry.get("excludedHouseholdIds").asString().split(",")));
        }
        assertEquals(160, logged.size());
        assertEquals(160, exclusionRows());
    }

    @Test
    void qa28_tuChoiKhoanBatBuocVaDuLieuSai() throws Exception {
        long before = version();
        long inactive = household("I", "10.00");
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?", inactive);
        for (String code : new String[] {"MANAGEMENT_FEE", "WASTE_FEE", "MOTORBIKE_FEE", "CAR_FEE"}) {
            assertEquals("FEE_NOT_EXCLUDABLE", replace(feeType(code), List.of(excluded(h1, "x")), List.of(), 409).get("code").asString());
        }
        for (String reason : new String[] {"", "   ", null, "x".repeat(256)}) {
            assertEquals("REASON_REQUIRED", replace(perHome, List.of(excluded(h1, reason)), List.of(), 400).get("code").asString());
        }
        long electricity = feeType("ELECTRICITY_FEE");
        assertInvalid(perHome, List.of(excluded(999_999_999_999L, "x")), List.of());
        assertInvalid(perHome, List.of(excluded(inactive, "x")), List.of());
        assertInvalid(perHome, List.of(excluded(h1, "x"), excluded(h1, "y")), List.of());
        assertInvalid(perHome, List.of(), List.of(amount(h1, "1")));
        assertInvalid(electricity, List.of(excluded(h1, "x")), List.of(amount(h1, "1")));
        assertInvalid(electricity, List.of(), List.of(amount(h2, "1"), amount(h2, "2")));
        assertInvalid(electricity, List.of(), List.of(amount(inactive, "1")));
        String path = "/api/v1/billing-periods/" + periodId + "/charges/" + perHome;
        for (Object bad : new Object[] {Map.of("version", before, "excluded", List.of()), Map.of("version", before, "amounts", List.of()),
                Map.of("excluded", List.of(), "amounts", List.of()), replacement(-1, List.of(), List.of()),
                replacement(before, List.of(Map.of("reason", "x")), List.of())}) {
            code("VALIDATION", put(path), accountant, bad, 400);
        }
        assertEquals(0, exclusionRows());
        assertEquals(0, count("SELECT COUNT(*) FROM fee_import_amounts WHERE period='" + PERIOD + "'"));
        assertEquals(before, version());
        replace(perHome, List.of(excluded(h1, "đ".repeat(255))), List.of(), 200);
    }

    @Test
    void qa29_boMoiHoKhoiMotKhoan() throws Exception {
        List<Map<String, Object>> everyone = new ArrayList<>();
        for (var home : ok(get("/api/v1/billing-periods/" + periodId + "/charges/" + perMember), accountant, null, 200).get("households")) {
            everyone.add(excluded(home.get("householdId").asLong(), "Không thu"));
        }
        replace(perMember, everyone, List.of(), 200);
        replace(perHome, List.of(excluded(h1, "x")), List.of(), 200);
        replace(perArea, List.of(excluded(h1, "x")), List.of(), 200);
        submit();
        issue(200);
        assertEquals(0, count("SELECT COUNT(*) FROM invoice_lines WHERE fee_type_id=" + perMember));
        assertEquals(530000, count("SELECT total FROM invoices WHERE period_id=" + periodId + " AND household_id=" + h1));
    }

    @Test
    void qa30_trangThaiVaVersion() throws Exception {
        long stale = version();
        replace(perHome, List.of(excluded(h1, "x")), List.of(), 200);
        String path = "/api/v1/billing-periods/" + periodId + "/charges/" + perHome;
        code("STALE_VERSION", put(path), accountant, replacement(stale, List.of(), List.of()), 409);
        long beforeSubmit = version();
        submit();
        code("INVALID_STATE", put(path), accountant, replacement(version(), List.of(), List.of()), 409);
        code("INVALID_STATE", put(path), accountant, replacement(beforeSubmit, List.of(), List.of()), 409);
        assertFalse(row(ok(get(path), admin, null, 200).get("households"), "householdId", Long.toString(h1)).get("selected").asBoolean());
        withdraw();
        assertFalse(row(ok(get(path), accountant, null, 200).get("households"), "householdId", Long.toString(h1)).get("selected").asBoolean());
        replace(perHome, List.of(excluded(h1, "y")), List.of(), 200);
        submit();
        issue(200);
        code("INVALID_STATE", put(path), accountant, replacement(version(), List.of(), List.of()), 409);
        code("INVALID_STATE", get(path), accountant, null, 409);
        code("INVALID_STATE", get("/api/v1/billing-periods/" + periodId + "/charges"), accountant, null, 409);

        long old = draftPeriod("9002-02");
        code("BILLING_PERIOD_EXPIRED", put("/api/v1/billing-periods/" + old + "/charges/" + perHome), accountant,
                replacement(0, List.of(), List.of()), 409);
        code("BILLING_PERIOD_NOT_FOUND", get("/api/v1/billing-periods/9223372036854775807/charges"), accountant, null, 404);
    }

    @Test
    void qa30_khoanKhongApDung() throws Exception {
        String list = "/api/v1/billing-periods/" + periodId + "/charges";
        code("FEE_TYPE_NOT_FOUND", get(list + "/9223372036854775807"), accountant, null, 404);
        replace(perHome, List.of(excluded(h1, "x")), List.of(), 200);
        ok(post("/api/v1/fee-types/" + perHome + "/stop"), accountant, null, 200);
        assertNull(row(ok(get(list), accountant, null, 200), "feeTypeId", Long.toString(perHome)));
        code("FEE_NOT_APPLICABLE", get(list + "/" + perHome), accountant, null, 409);
        assertEquals("FEE_NOT_APPLICABLE", replace(perHome, List.of(), List.of(), 409).get("code").asString());
        code("FEE_NOT_APPLICABLE", get(list + "/" + feeType("CAR_FEE")), accountant, null, 409);
        // Loại đã ngừng không còn trong danh sách bị bỏ.
        assertEquals(0, ok(get("/api/v1/billing-periods/" + periodId + "/preview"), accountant, null, 200).get("exclusions").size());
    }

    @Test
    void qa31_boHoTheoThang() throws Exception {
        replace(perHome, List.of(excluded(h1, "x")), List.of(), 200);
        long next = draftPeriod(NEXT_PERIOD);
        var nextMonth = ok(get("/api/v1/billing-periods/" + next + "/charges/" + perHome), accountant, null, 200);
        assertTrue(row(nextMonth.get("households"), "householdId", Long.toString(h1)).get("selected").asBoolean());
        submit();
        issue(200);
        ok(post("/api/v1/billing-periods/" + periodId + "/cancel"), admin, Map.of("version", version(), "reason", "Lập lại"), 200);
        periodId = ok(post("/api/v1/billing-periods"), accountant, Map.of("period", PERIOD, "dueDate", "9002-03-31"), 201).get("id").asLong();
        var again = ok(get("/api/v1/billing-periods/" + periodId + "/charges/" + perHome), accountant, null, 200);
        assertFalse(row(again.get("households"), "householdId", Long.toString(h1)).get("selected").asBoolean());
    }

    @Test
    void qa35_nhapBangCoHoBiBo() throws Exception {
        long electricity = feeType("ELECTRICITY_FEE");
        for (String bad : new String[] {"-1", "1.5", "10000000000", "", "abc", null}) {
            assertEquals("INVALID_AMOUNT", replace(electricity, List.of(), List.of(amount(h2, bad)), 400).get("code").asString(), bad);
        }
        // Số JSON không có nháy cũng phải ra đúng mã.
        for (Object bad : new Object[] {1.5, -1, 10_000_000_000L}) {
            assertEquals("INVALID_AMOUNT", replace(electricity, List.of(), List.of(Map.of("householdId", h2, "amount", bad)), 400)
                    .get("code").asString(), bad.toString());
        }
        long before = version();
        var saved = replace(electricity, List.of(excluded(h1, "Trống")), List.of(amount(h2, "150000"), amount(h3, "0")), 200);
        assertEquals(before + 1, saved.get("version").asLong());
        assertEquals("150000", row(saved.get("households"), "householdId", Long.toString(h2)).get("amount").asString());
        assertEquals("0", row(saved.get("households"), "householdId", Long.toString(h3)).get("amount").asString());
        var home = row(saved.get("households"), "householdId", Long.toString(h1));
        assertFalse(home.get("selected").asBoolean());
        assertEquals("Trống", home.get("reason").asString());
        assertTrue(home.get("amount").isNull());
        var service = row(ok(get("/api/v1/billing-periods/" + periodId + "/imports"), accountant, null, 200), "service", "ELECTRICITY");
        assertEquals("IMPORTED", service.get("mode").asString());
        assertEquals(3, service.get("rowCount").asInt());
        assertEquals(1, count("SELECT COUNT(*) FROM fee_import_amounts WHERE amount=0 AND exclude_reason='Trống' AND household_id=" + h1));
        var charge = row(ok(get("/api/v1/billing-periods/" + periodId + "/charges"), accountant, null, 200), "feeTypeId", Long.toString(electricity));
        assertEquals(1, charge.get("excludedCount").asInt());
        assertEquals("IMPORTED", charge.get("importMode").asString());
        assertEquals(1, count("SELECT COUNT(*) FROM audit_log WHERE action='FEE_IMPORT_REPLACED' AND actor_user_id=" + accountantId));
        assertEquals(1, count("SELECT COUNT(*) FROM audit_log WHERE action='BILLING_EXCLUSIONS_REPLACED' AND actor_user_id=" + accountantId));

        var draft = ok(get("/api/v1/billing-periods/" + periodId + "/preview?size=100"), accountant, null, 200);
        assertEquals("ELECTRICITY_FEE", draft.get("exclusions").get(0).get("feeTypeCode").asString());
        assertFalse(missing(draft, "ELECTRICITY").contains(marker + "A"));
        assertNull(electricityLine(preview(h1)));
        assertEquals("150000", electricityLine(preview(h2)).get("amount").asString());
        assertNull(electricityLine(preview(h3)));
    }

    @Test
    void qa36_bangNhapThieuHoVaTaiCsvSauKhiBoHo() throws Exception {
        long electricity = feeType("ELECTRICITY_FEE");
        replace(electricity, List.of(), List.of(amount(h2, "1")), 200);
        var draft = ok(get("/api/v1/billing-periods/" + periodId + "/preview"), accountant, null, 200);
        assertTrue(missing(draft, "ELECTRICITY").contains(marker + "A"));
        assertTrue(missing(draft, "ELECTRICITY").contains(marker + "C"));
        assertFalse(missing(draft, "ELECTRICITY").contains(marker + "B"));
        code("IMPORT_INCOMPLETE", post("/api/v1/billing-periods/" + periodId + "/submit"), accountant, Map.of("version", version()), 409);

        replace(electricity, List.of(excluded(h1, "Trống")), List.of(amount(h2, "1"), amount(h3, "2")), 200);
        String csv = "household_code,period,service,amount\n" + marker + "A,9002-03,ELECTRICITY,5000\n"
                + marker + "B,9002-03,ELECTRICITY,1\n" + marker + "C,9002-03,ELECTRICITY,2\n";
        mvc.perform(put("/api/v1/billing-periods/" + periodId + "/imports/ELECTRICITY").with(authentication(accountant))
                        .with(csrf().asHeader()).contentType("text/csv").content(csv.getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .andExpect(r -> assertEquals(200, r.getResponse().getStatus()));
        String path = "/api/v1/billing-periods/" + periodId + "/charges/" + electricity;
        var home = row(ok(get(path), accountant, null, 200).get("households"), "householdId", Long.toString(h1));
        assertTrue(home.get("selected").asBoolean());
        assertTrue(home.get("reason").isNull());
        assertEquals("5000", home.get("amount").asString());
        assertEquals("5000", electricityLine(preview(h1)).get("amount").asString());

        replace(electricity, List.of(excluded(h1, "Trống")), List.of(amount(h2, "1"), amount(h3, "2")), 200);
        ok(post("/api/v1/billing-periods/" + periodId + "/imports/ELECTRICITY/not-collected"), accountant, null, 200);
        home = row(ok(get(path), accountant, null, 200).get("households"), "householdId", Long.toString(h1));
        assertTrue(home.get("selected").asBoolean());
        assertTrue(home.get("amount").isNull());
        assertEquals(0, ok(get("/api/v1/billing-periods/" + periodId + "/preview"), accountant, null, 200).get("exclusions").size());
    }

    @Test
    void qa37_auditLoiThiKhongGhiLuaChonHo() throws Exception {
        long before = version();
        long electricity = feeType("ELECTRICITY_FEE");
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("test audit failure")).when(target)
                .record(anyLong(), eq("BILLING_EXCLUSIONS_REPLACED"), anyString(), anyString(), anyMap());
        replace(perHome, List.of(excluded(h1, "x")), List.of(), 500);
        replace(electricity, List.of(excluded(h1, "x")), List.of(amount(h2, "1")), 500);
        org.mockito.Mockito.reset(target);
        doThrow(new IllegalStateException("test audit failure")).when(target)
                .record(anyLong(), eq("FEE_IMPORT_REPLACED"), anyString(), anyString(), anyMap());
        replace(electricity, List.of(excluded(h1, "x")), List.of(amount(h2, "1")), 500);
        assertEquals(0, exclusionRows());
        assertEquals(0, count("SELECT COUNT(*) FROM fee_import_amounts WHERE period='" + PERIOD + "'"));
        assertEquals(1, count("SELECT COUNT(*) FROM fee_import_services WHERE mode='NOT_COLLECTED' AND period='" + PERIOD + "' AND fee_type_id=" + electricity));
        assertEquals(before, version());
    }

    @Test
    void qa38_duaChonHoVoiTrinh() throws Exception {
        String both = "SELECT COUNT(*) FROM billing_submission_exclusions e JOIN billing_submission_items i "
                + "ON i.submission_id=e.submission_id AND i.household_id=e.household_id AND i.fee_type_id=e.fee_type_id";
        var putFirst = List.of("ok", "STALE_VERSION");
        var submitFirst = List.of("INVALID_STATE", "ok");
        var seen = new HashSet<List<String>>();
        for (int round = 0; round < ROUNDS; round++) {
            long version = version();
            var request = new ReplaceFeeChargeRequest(version,
                    round % 2 == 0 ? List.of(new ReplaceFeeChargeRequest.Excluded(h1, "x")) : List.of(), List.of());
            var result = contend(round, "BILLING_EXCLUSIONS_REPLACED", () -> charges.replace(periodId, perHome, request, accountantId),
                    "BILLING_PERIOD_SUBMITTED", () -> periodService.submit(periodId, version, accountantId));
            expect(round, putFirst, submitFirst, result);
            seen.add(result);
            if (result.equals(submitFirst)) {
                String latest = latestSubmission() + " AND household_id=" + h1 + " AND fee_type_id=" + perHome;
                assertEquals(1, count("SELECT COUNT(*) FROM billing_submission_items" + latest)
                        + count("SELECT COUNT(*) FROM billing_submission_exclusions" + latest), "round " + round);
                withdraw();
            }
            assertEquals(0, count(both));
        }
        assertEquals(Set.of(putFirst, submitFirst), seen);
    }

    @Test
    void qa38_duaNgungLoaiVoiDuyet() throws Exception {
        var stopFirst = List.of("ok", "BILLING_INPUT_CHANGED");
        var issueFirst = List.of("ok", "ok");
        var seen = new HashSet<List<String>>();
        for (int round = 0; round < ROUNDS; round++) {
            long type = feeTypes.createType(new CreateFeeTypeRequest("S" + round + " " + marker,
                    CalculationMethod.PER_HOUSEHOLD, BigDecimal.TEN), accountantId).id();
            var submitted = periodService.submit(periodId, version(), accountantId);
            long version = submitted.getVersion();
            long revision = submitted.getRevision();
            var result = contend(round, "FEE_TYPE_STOPPED", () -> feeTypes.stopType(type, accountantId),
                    "BILLING_PERIOD_ISSUED", () -> periodService.issue(periodId, version, revision, adminId));
            // Duyệt trước thì cả hai "ok"; đường tự do chỉ phân biệt được qua kết quả của duyệt.
            expect(round, stopFirst, issueFirst, result);
            seen.add(result);
            if (result.equals(issueFirst)) {
                assertTrue(count("SELECT COUNT(*) FROM invoice_lines WHERE fee_type_id=" + type) > 0, "round " + round);
                reopen();
            } else {
                withdraw();
            }
        }
        assertEquals(Set.of(stopFirst, issueFirst), seen);
    }

    @Test
    void qa38_duaChuyenDiVoiTrinh() throws Exception {
        var seen = new HashSet<Integer>();
        // Ghi cư trú khóa hộ id nhỏ nhất. Hộ đó INACTIVE (sót từ lớp khác) thì trình không phải chờ,
        // nên "chuyển đi trước" chỉ còn cách chạy lần lượt.
        boolean submitWaits = count("SELECT COUNT(*) FROM (SELECT status FROM households ORDER BY id LIMIT 1) g WHERE g.status='ACTIVE'") == 1;
        for (int round = 0; round < ROUNDS; round++) {
            person(h1, "RESIDING");
            long leaving = jdbc.queryForObject("SELECT MAX(id) FROM residents WHERE household_id=?", Long.class, h1);
            long version = version();
            Callable<?> moveOut = () -> residentService.moveOut(leaving, new MoveOutRequest(LocalDate.of(9002, 3, 15), "race"), adminId);
            Callable<?> submit = () -> periodService.submit(periodId, version, accountantId);
            var result = round < 2 && !submitWaits ? List.of(outcome(moveOut), outcome(submit))
                    : contend(round, "RESIDENT_MOVED_OUT", moveOut, "BILLING_PERIOD_SUBMITTED", submit);
            assertEquals(List.of("ok", "ok"), result, "round " + round);
            int members = count("SELECT quantity FROM billing_submission_items" + latestSubmission()
                    + " AND household_id=" + h1 + " AND fee_type_id=" + perMember);
            assertTrue(members == 3 || members == 4, "round " + round + " members " + members);
            if (round < 4) assertEquals(round < 2 ? 3 : 4, members, "round " + round);
            seen.add(members);
            withdraw();
        }
        assertEquals(Set.of(3, 4), seen);
    }

    @Test
    void qa38_duaTaoLoaiVoiTrinh() throws Exception {
        var seen = new HashSet<Boolean>();
        for (int round = 0; round < ROUNDS; round++) {
            var request = new CreateFeeTypeRequest("N" + round + " " + marker, CalculationMethod.PER_HOUSEHOLD, BigDecimal.TEN);
            long version = version();
            var result = contend(round, "FEE_TYPE_CREATED", () -> feeTypes.createType(request, accountantId),
                    "BILLING_PERIOD_SUBMITTED", () -> periodService.submit(periodId, version, accountantId));
            assertEquals(List.of("ok", "ok"), result, "round " + round);
            long type = jdbc.queryForObject("SELECT id FROM fee_types WHERE name=?", Long.class, request.name());
            boolean included = count("SELECT COUNT(*) FROM billing_submission_items" + latestSubmission() + " AND fee_type_id=" + type) > 0;
            if (round < 4) assertEquals(round < 2, included, "round " + round);
            seen.add(included);
            withdraw();
            feeTypes.stopType(type, accountantId);
        }
        assertEquals(Set.of(true, false), seen);
    }

    @Test
    void qa38_duaTaoLoaiVoiDuyet() throws Exception {
        var createFirst = List.of("ok", "BILLING_INPUT_CHANGED");
        var issueFirst = List.of("ok", "ok");
        var seen = new HashSet<List<String>>();
        for (int round = 0; round < ROUNDS; round++) {
            var request = new CreateFeeTypeRequest("M" + round + " " + marker, CalculationMethod.PER_HOUSEHOLD, BigDecimal.TEN);
            var submitted = periodService.submit(periodId, version(), accountantId);
            long version = submitted.getVersion();
            long revision = submitted.getRevision();
            var result = contend(round, "FEE_TYPE_CREATED", () -> feeTypes.createType(request, accountantId),
                    "BILLING_PERIOD_ISSUED", () -> periodService.issue(periodId, version, revision, adminId));
            expect(round, createFirst, issueFirst, result);
            seen.add(result);
            if (result.equals(issueFirst)) reopen();
            else withdraw();
            feeTypes.stopType(jdbc.queryForObject("SELECT id FROM fee_types WHERE name=?", Long.class, request.name()), accountantId);
        }
        assertEquals(Set.of(createFirst, issueFirst), seen);
    }

    /**
     * Dừng giữa hai INSERT của tạo loại, chỗ các ca qa38 dừng ở audit không chạm tới. Trình, duyệt có phải chờ
     * bên tạo hay không là tùy kế hoạch truy vấn, nên chấp nhận cả hai kết quả, miễn hóa đơn khớp bản trình.
     * Ca này KHÔNG chứng minh mọi kế hoạch đều không deadlock (xem ghi chú ở BillingSnapshotStore.rates).
     */
    @Test
    void qa38_taoLoaiDoDangKhongDeadlockVoiTrinhVaDuyet() throws Exception {
        long version = version();
        assertEquals("ok", whileHalfCreated("H1", () -> periodService.submit(periodId, version, accountantId)));
        withdraw();
        var submitted = periodService.submit(periodId, version(), accountantId);
        var issued = whileHalfCreated("H2",
                () -> periodService.issue(periodId, submitted.getVersion(), submitted.getRevision(), adminId));
        if (issued.equals("ok")) {
            long type = jdbc.queryForObject("SELECT id FROM fee_types WHERE code=?", Long.class, "H2" + marker);
            assertTrue(invoiceCount() > 0);
            assertEquals(0, count("SELECT COUNT(*) FROM invoice_lines WHERE fee_type_id=" + type));
        } else {
            assertEquals("BILLING_INPUT_CHANGED", issued);
            assertEquals(0, invoiceCount());
        }
    }

    @Test
    void qa23_haiMucGiaThiDungGiaMoiNhat() throws Exception {
        jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) "
                + "SELECT id,7000,'9002-01-01',?,NOW(6) FROM fee_types WHERE code='MANAGEMENT_FEE' OR id=?", accountantId, perHome);
        assertLatestPrices();
        submit();
        assertLatestPrices();
        issue(200);
        String line = "SELECT l.amount FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=" + periodId
                + " AND i.household_id=" + h1 + " AND l.fee_type_id=";
        assertEquals("500000", jdbc.queryForObject(line + feeType("MANAGEMENT_FEE"), BigDecimal.class).toPlainString());
        assertEquals("20000", jdbc.queryForObject(line + perHome, BigDecimal.class).toPlainString());
    }

    @Test
    void qa29_ngungLoaiDaBoHetHoLucChoDuyetThiChan() throws Exception {
        List<Object> everyone = new ArrayList<>();
        for (long id : listed(perHome)) everyone.add(excluded(id, "Miễn"));
        replace(perHome, everyone, List.of(), 200);
        submit();
        ok(post("/api/v1/fee-types/" + perHome + "/stop"), accountant, null, 200);
        assertEquals("BILLING_INPUT_CHANGED", issue(409).get("code").asString());
        assertEquals(0, invoiceCount());
    }

    @Test
    void qa29_ngungLoaiTheoNguoiKhongConDongVanPhatHanh() throws Exception {
        // Hộ sót lại của lớp khác có người thì loại vẫn có dòng, nên tạm cất đi.
        List<Long> others = jdbc.queryForList("SELECT id FROM households WHERE status='ACTIVE' AND household_code NOT LIKE ?",
                Long.class, marker + "%");
        others.forEach(id -> status(id, "INACTIVE"));
        try {
            jdbc.update("UPDATE residents SET residency_status='MOVED_OUT' WHERE household_id IN (?,?)", h1, h3);
            submit();
            ok(post("/api/v1/fee-types/" + perMember + "/stop"), accountant, null, 200);
            issue(200);
        } finally {
            others.forEach(id -> status(id, "ACTIVE"));
        }
    }

    @Test
    void qa29_csvXoaLyDoLucChoDuyetThiChan() throws Exception {
        long electricity = feeType("ELECTRICITY_FEE");
        fill(electricity, "5000", h1);
        submit();
        var csv = new StringBuilder("household_code,period,service,amount\n");
        for (long id : listed(electricity)) {
            csv.append(jdbc.queryForObject("SELECT household_code FROM households WHERE id=?", String.class, id))
                    .append(",9002-03,ELECTRICITY,").append(id == h1 ? "0" : "5000").append('\n');
        }
        csv("ELECTRICITY", csv.toString());
        assertBlockedKeepingReason();

        withdraw();
        fill(electricity, "5000", h1);
        submit();
        issue(200);
    }

    @Test
    void qa29_khongThuXoaLyDoLucChoDuyetThiChan() throws Exception {
        long water = feeType("WATER_FEE");
        fill(water, "0", h1);
        submit();
        ok(post("/api/v1/billing-periods/" + periodId + "/imports/WATER/not-collected"), accountant, null, 200);
        assertBlockedKeepingReason();

        withdraw();
        fill(water, "0", h1);
        submit();
        issue(200);
    }

    @Test
    void qa31_hoMoiDuocTickVaHoNgungHoatDongKhongLot() throws Exception {
        replace(perHome, List.of(excluded(h1, "x"), excluded(h3, "y")), List.of(), 200);
        long h4 = household("D", "10.00");
        status(h3, "INACTIVE");
        var households = ok(get("/api/v1/billing-periods/" + periodId + "/charges/" + perHome), accountant, null, 200).get("households");
        assertTrue(row(households, "householdId", Long.toString(h4)).get("selected").asBoolean());
        assertTrue(row(households, "householdId", Long.toString(h4)).get("reason").isNull());
        assertTrue(row(households, "householdId", Long.toString(h3)) == null);
        var list = ok(get("/api/v1/billing-periods/" + periodId + "/charges"), accountant, null, 200);
        assertEquals(1, row(list, "feeTypeId", Long.toString(perHome)).get("excludedCount").asInt());
        var draft = ok(get("/api/v1/billing-periods/" + periodId + "/preview?size=100"), accountant, null, 200);
        assertFalse(draft.get("exclusions").toString().contains(marker + "C"));
        submit();
        assertEquals(0, count("SELECT COUNT(*) FROM billing_submission_exclusions" + latestSubmission() + " AND household_id=" + h3));
        assertEquals(1, count("SELECT COUNT(*) FROM billing_submission_exclusions" + latestSubmission() + " AND household_id=" + h1));
        issue(200);
        assertEquals(1, billed(h4, perHome));
        assertEquals(0, billed(h1, perHome));
        assertEquals(0, billed(h3, perHome));
    }

    @Test
    void qa35_phatHanhBangNhapCoHoBiBo() throws Exception {
        long electricity = feeType("ELECTRICITY_FEE");
        fill(feeType("WATER_FEE"), "100");
        fill(feeType("INTERNET_FEE"), "200");
        String others = "SELECT CONCAT_WS('|',fee_type_id,household_id,amount,exclude_reason) FROM fee_import_amounts WHERE period='"
                + PERIOD + "' AND fee_type_id<>" + electricity + " ORDER BY fee_type_id,household_id";
        var before = jdbc.queryForList(others, String.class);
        List<Object> amounts = new ArrayList<>();
        for (long id : listed(electricity)) if (id != h1) amounts.add(amount(id, id == h2 ? "150000" : "0"));
        replace(electricity, List.of(excluded(h1, "Trống")), amounts, 200);
        assertEquals(before, jdbc.queryForList(others, String.class));
        submit();
        issue(200);
        assertInvoice(h1, "630303", null, "100", "200");
        assertInvoice(h2, "976351", "150000", "100", "200");
        assertInvoice(h3, "940302", null, "100", "200");
    }

    @Test
    void qa37_auditLoiGiuNguyenTienVaLyDoCu() throws Exception {
        long electricity = feeType("ELECTRICITY_FEE");
        replace(electricity, List.of(excluded(h1, "Cũ")), List.of(amount(h2, "1"), amount(h3, "2")), 200);
        String rows = "SELECT CONCAT_WS('|',household_id,amount,exclude_reason) FROM fee_import_amounts WHERE period='"
                + PERIOD + "' ORDER BY household_id";
        var before = jdbc.queryForList(rows, String.class);
        String imports = "SELECT COUNT(*) FROM audit_log WHERE action='FEE_IMPORT_REPLACED' AND actor_user_id=" + accountantId;
        int audited = count(imports);
        long version = version();
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("test audit failure")).when(target)
                .record(anyLong(), eq("BILLING_EXCLUSIONS_REPLACED"), anyString(), anyString(), anyMap());
        replace(electricity, List.of(excluded(h2, "Mới")), List.of(amount(h1, "9"), amount(h3, "8")), 500);
        assertEquals(before, jdbc.queryForList(rows, String.class));
        assertEquals(audited, count(imports));
        assertEquals(version, version());
    }

    @Test
    void qa31_lapLaiCungThangGiuLyDoNhapVaBoLoaiDaNgung() throws Exception {
        long electricity = feeType("ELECTRICITY_FEE");
        fill(electricity, "1", h1);
        submit();
        issue(200);
        ok(post("/api/v1/fee-types/" + perHome + "/stop"), accountant, null, 200);
        ok(post("/api/v1/billing-periods/" + periodId + "/cancel"), admin, Map.of("version", version(), "reason", "Lập lại"), 200);
        periodId = ok(post("/api/v1/billing-periods"), accountant, Map.of("period", PERIOD, "dueDate", "9002-03-31"), 201).get("id").asLong();
        var home = row(ok(get("/api/v1/billing-periods/" + periodId + "/charges/" + electricity), accountant, null, 200)
                .get("households"), "householdId", Long.toString(h1));
        assertFalse(home.get("selected").asBoolean());
        assertEquals("Miễn", home.get("reason").asString());
        var list = ok(get("/api/v1/billing-periods/" + periodId + "/charges"), accountant, null, 200);
        assertTrue(row(list, "feeTypeId", Long.toString(perHome)) == null);
        submit();
        issue(200);
        assertEquals(0, billed(h1, perHome));
        assertEquals(0, billed(h2, perHome));
        assertEquals(0, billed(h1, electricity));
        assertEquals(1, billed(h2, electricity));
    }

    @Test
    void qa33_loaiChiCoGiaThangSau() throws Exception {
        jdbc.update("UPDATE fee_rates SET effective_from='9002-04-01' WHERE fee_type_id=?", perHome);
        var list = ok(get("/api/v1/billing-periods/" + periodId + "/charges"), accountant, null, 200);
        assertTrue(row(list, "feeTypeId", Long.toString(perHome)) == null);
        assertTrue(line(preview(h1), "F_ho") == null);
        submit();
        issue(200);
        assertEquals(0, billed(h1, perHome));
        assertEquals(1, billed(h1, perArea));
    }

    private long version() throws Exception {
        return period().get("version").asLong();
    }

    private long feeType(String code) {
        return jdbc.queryForObject("SELECT id FROM fee_types WHERE code=?", Long.class, code);
    }

    private int exclusionRows() {
        return count("SELECT COUNT(*) FROM fee_exclusions WHERE period='" + PERIOD + "'");
    }

    private long draftPeriod(String month) {
        jdbc.update("INSERT INTO billing_periods(period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES(?,?,'DRAFT',0,0,0,?,NOW(6))",
                month, YearMonth.parse(month).atEndOfMonth(), accountantId);
        return jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=? AND created_by=?", Long.class, month, accountantId);
    }

    private static Map<String, Object> excluded(long household, String reason) {
        var item = new HashMap<String, Object>();
        item.put("householdId", household);
        item.put("reason", reason);
        return item;
    }

    private static Map<String, Object> amount(long household, String amount) {
        var item = new HashMap<String, Object>();
        item.put("householdId", household);
        item.put("amount", amount);
        return item;
    }

    private static Map<String, Object> replacement(long version, List<?> excluded, List<?> amounts) {
        return Map.of("version", version, "excluded", excluded, "amounts", amounts);
    }

    private JsonNode replace(long feeType, List<?> excluded, List<?> amounts, int status) throws Exception {
        return ok(put("/api/v1/billing-periods/" + periodId + "/charges/" + feeType), accountant,
                replacement(version(), excluded, amounts), status);
    }

    private void assertInvalid(long feeType, List<?> excluded, List<?> amounts) throws Exception {
        assertEquals("EXCLUSION_INVALID", replace(feeType, excluded, amounts, 400).get("code").asString());
    }

    private List<String> missing(JsonNode preview, String service) {
        List<String> codes = new ArrayList<>();
        var entry = row(preview.get("missingImports"), "service", service);
        if (entry != null) entry.get("householdCodes").forEach(code -> codes.add(code.asString()));
        return codes;
    }

    private static JsonNode electricityLine(JsonNode household) {
        return row(household.get("lines"), "feeTypeCode", "ELECTRICITY_FEE");
    }

    private static final int ROUNDS = 20;

    /**
     * Vòng 0-1: lệnh đầu giữ khóa trước; vòng 2-3: lệnh sau giữ trước; còn lại chạy tự do,
     * trễ quét từ lệnh đầu chậm 30 ms tới lệnh sau chậm 30 ms. Kết quả luôn theo thứ tự (đầu, sau).
     */
    private List<String> contend(int round, String firstAction, Callable<?> first, String secondAction, Callable<?> second)
            throws Exception {
        if (round < 2) return held(firstAction, first, second);
        if (round < 4) {
            var result = held(secondAction, second, first);
            return List.of(result.get(1), result.get(0));
        }
        long offset = (round - 12) * 4L + 2;
        return race(after(-offset, first), after(offset, second));
    }

    private static void expect(int round, List<String> firstWins, List<String> secondWins, List<String> result) {
        if (round < 4) assertEquals(round < 2 ? firstWins : secondWins, result, "round " + round);
        else assertTrue(result.equals(firstWins) || result.equals(secondWins), "round " + round + " " + result);
    }

    /** Dừng leading ngay trước khi nó ghi audit (đang giữ mọi khóa), rồi mới cho trailing chạy. */
    private List<String> held(String action, Callable<?> leading, Callable<?> trailing) throws Exception {
        var reached = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        doAnswer(invocation -> {
            reached.countDown();
            assertTrue(release.await(10, TimeUnit.SECONDS));
            return invocation.callRealMethod();
        }).when(target).record(anyLong(), eq(action), anyString(), anyString(), anyMap());
        var pool = Executors.newFixedThreadPool(2);
        try {
            var first = pool.submit(() -> outcome(leading));
            assertTrue(reached.await(10, TimeUnit.SECONDS), action);
            var second = pool.submit(() -> outcome(trailing));
            // Đủ để trailing đụng khóa; có tới muộn hơn thì thứ tự vẫn không đổi.
            Thread.sleep(200);
            release.countDown();
            return List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
        } finally {
            release.countDown();
            pool.shutdownNow();
            pool.awaitTermination(15, TimeUnit.SECONDS);
            org.mockito.Mockito.reset(target);
        }
    }

    private static Callable<?> after(long millis, Callable<?> action) {
        return () -> {
            Thread.sleep(Math.max(0, millis));
            return action.call();
        };
    }

    /** Lỗi khác ConflictException (đường ra 500, kể cả deadlock) làm ca đỏ. */
    private static String outcome(Callable<?> action) throws Exception {
        try {
            action.call();
            return "ok";
        } catch (ConflictException exception) {
            return exception.code();
        }
    }

    /** Hai lệnh chạy cùng lúc. */
    private static List<String> race(Callable<?> first, Callable<?> second) throws Exception {
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<String>> futures = new ArrayList<>();
            for (Callable<?> action : List.of(first, second)) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return outcome(action);
                }));
            }
            start.countDown();
            return List.of(futures.get(0).get(15, TimeUnit.SECONDS), futures.get(1).get(15, TimeUnit.SECONDS));
        } finally {
            pool.shutdownNow();
        }
    }

    private String whileHalfCreated(String prefix, Callable<?> billing) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try (var connection = dataSource.getConnection(); var statement = connection.createStatement()) {
            connection.setAutoCommit(false);
            statement.execute("INSERT INTO fee_types(code,name,calculation_method,is_custom) VALUES('" + prefix + marker
                    + "','" + prefix + " " + marker + "','PER_HOUSEHOLD',TRUE)");
            var other = pool.submit(() -> outcome(billing));
            // Cho lệnh kia kịp tới câu khóa bảng giá. Tới muộn thì nó chỉ không đụng loại đang tạo dở.
            Thread.sleep(500);
            statement.execute("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) "
                    + "VALUES(LAST_INSERT_ID(),1,'9002-03-01'," + accountantId + ",NOW(6))");
            connection.commit();
            return other.get(15, TimeUnit.SECONDS);
        } finally {
            // Kết nối đã đóng trước khối này; đợi lệnh kia xong rồi cleanUp mới chạy.
            pool.shutdown();
            pool.awaitTermination(15, TimeUnit.SECONDS);
        }
    }

    /** Hộ A, 50 m2: phí quản lý 10000/m2, F_ho 20000. Trước khi trình là bản nháp, sau đó là bản trình. */
    private void assertLatestPrices() throws Exception {
        var home = preview(h1);
        assertEquals("500000", row(home.get("lines"), "feeTypeCode", "MANAGEMENT_FEE").get("amount").asString());
        assertEquals("20000", line(home, "F_ho").get("amount").asString());
    }

    private String latestSubmission() {
        return " WHERE submission_id=(SELECT MAX(s.id) FROM billing_submissions s WHERE s.period_id=" + periodId + ")";
    }

    /** Hủy kỳ đã phát hành và lập lại cùng tháng. */
    private void reopen() throws Exception {
        periodService.cancel(periodId, version(), "race", adminId, "ADMIN");
        periodId = periodService.create(PERIOD, LocalDate.of(9002, 3, 31), accountantId).getId();
    }

    private List<Long> listed(long feeType) throws Exception {
        List<Long> ids = new ArrayList<>();
        ok(get("/api/v1/billing-periods/" + periodId + "/charges/" + feeType), accountant, null, 200).get("households")
                .forEach(household -> ids.add(household.get("householdId").asLong()));
        return ids;
    }

    /** Nhập cùng một số tiền cho mọi hộ ACTIVE, trừ các hộ bị bỏ với lý do "Miễn". */
    private void fill(long feeType, String value, long... skipped) throws Exception {
        List<Object> excluded = new ArrayList<>();
        List<Object> amounts = new ArrayList<>();
        for (long id : listed(feeType)) {
            if (LongStream.of(skipped).anyMatch(skip -> skip == id)) excluded.add(excluded(id, "Miễn"));
            else amounts.add(amount(id, value));
        }
        replace(feeType, excluded, amounts, 200);
    }

    private void csv(String service, String content) throws Exception {
        mvc.perform(put("/api/v1/billing-periods/" + periodId + "/imports/" + service).with(authentication(accountant))
                        .with(csrf().asHeader()).contentType("text/csv").content(content.getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .andExpect(r -> assertEquals(200, r.getResponse().getStatus()));
    }

    private void assertBlockedKeepingReason() throws Exception {
        assertEquals("BILLING_INPUT_CHANGED", issue(409).get("code").asString());
        assertEquals(1, count("SELECT COUNT(*) FROM billing_submission_exclusions" + latestSubmission()
                + " AND household_id=" + h1 + " AND reason='Miễn'"));
        assertEquals(0, invoiceCount());
    }

    private int invoiceCount() {
        return count("SELECT COUNT(*) FROM invoices WHERE period_id=" + periodId);
    }

    /** Số dòng của một loại trên hóa đơn kỳ hiện tại của hộ. */
    private int billed(long household, long feeType) {
        return count("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=" + periodId
                + " AND i.household_id=" + household + " AND l.fee_type_id=" + feeType);
    }

    private void assertInvoice(long household, String total, String electricity, String water, String internet) {
        String invoice = " FROM invoices i WHERE i.period_id=" + periodId + " AND i.household_id=" + household;
        assertEquals(total, jdbc.queryForObject("SELECT i.total" + invoice, BigDecimal.class).toPlainString());
        assertEquals(total, jdbc.queryForObject("SELECT SUM(amount) FROM invoice_lines WHERE invoice_id=(SELECT i.id" + invoice + ")",
                BigDecimal.class).toPlainString());
        var expected = new String[] {electricity, water, internet};
        var codes = new String[] {"ELECTRICITY_FEE", "WATER_FEE", "INTERNET_FEE"};
        for (int i = 0; i < codes.length; i++) {
            var amounts = jdbc.queryForList("SELECT l.amount FROM invoice_lines l WHERE l.invoice_id=(SELECT i.id" + invoice
                    + ") AND l.fee_type_code=?", BigDecimal.class, codes[i]);
            assertEquals(expected[i] == null ? List.of() : List.of(expected[i]),
                    amounts.stream().map(BigDecimal::toPlainString).toList(), codes[i]);
        }
    }

    private void status(long household, String status) {
        jdbc.update("UPDATE households SET status=? WHERE id=?", status, household);
    }

    private long household(String suffix, String area) {
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,?,'ACTIVE',NOW(6),NOW(6))",
                marker + suffix, marker + suffix, new BigDecimal(area));
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, marker + suffix);
    }

    private long user(String role, String suffix, Long household) {
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code=?),?,'test','test','ACTIVE',?,NOW(6),NOW(6))",
                role, marker + suffix, household);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker + suffix);
    }

    private UsernamePasswordAuthenticationToken token(long id, String suffix, String role, Long household) {
        var principal = new AuthenticatedUser(id, marker + suffix, "test", role, household, false);
        return UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }

    private void person(long household, String status) {
        jdbc.update("INSERT INTO residents(household_id,full_name,residency_status,created_at,updated_at) VALUES(?,'test',?,NOW(6),NOW(6))", household, status);
    }

    private void rate(String code, String price) {
        jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9002-03-01',?,NOW(6) FROM fee_types WHERE code=?",
                new BigDecimal(price), accountantId, code);
    }

    private static Map<String, String> type(String name, String method, String price) {
        return Map.of("name", name, "calculationMethod", method, "unitPrice", price);
    }

    private long createType(String name, String method, String price) throws Exception {
        return ok(post("/api/v1/fee-types"), accountant, type(name, method, price), 201).get("id").asLong();
    }

    private JsonNode ok(MockHttpServletRequestBuilder request, UsernamePasswordAuthenticationToken who, Object body, int status) throws Exception {
        // asHeader: route cư dân từ chối tham số lạ, nên token không được đi qua query.
        request.with(authentication(who)).with(csrf().asHeader());
        if (body != null) request.contentType("application/json").content(json.writeValueAsString(body));
        var response = mvc.perform(request).andReturn().getResponse();
        String content = response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertEquals(status, response.getStatus(), content);
        return content.isEmpty() ? null : json.readTree(content);
    }

    private void code(String expected, MockHttpServletRequestBuilder request, UsernamePasswordAuthenticationToken who, Object body, int status) throws Exception {
        assertEquals(expected, ok(request, who, body, status).path("code").asString());
    }

    private JsonNode period() throws Exception {
        return ok(get("/api/v1/billing-periods/" + periodId), accountant, null, 200);
    }

    private void submit() throws Exception {
        ok(post("/api/v1/billing-periods/" + periodId + "/submit"), accountant, Map.of("version", period().get("version").asLong()), 200);
    }

    private void withdraw() throws Exception {
        ok(post("/api/v1/billing-periods/" + periodId + "/withdraw"), accountant, Map.of("version", period().get("version").asLong()), 200);
    }

    private JsonNode issue(int status) throws Exception {
        var period = period();
        return ok(post("/api/v1/billing-periods/" + periodId + "/issue"), admin,
                Map.of("version", period.get("version").asLong(), "revision", period.get("latestRevision").asLong()), status);
    }

    private JsonNode preview(long household) throws Exception {
        for (int page = 0; ; page++) {
            var households = ok(get("/api/v1/billing-periods/" + periodId + "/preview?size=100&page=" + page), accountant, null, 200).get("households");
            var found = row(households.get("content"), "householdId", Long.toString(household));
            if (found != null) return found;
            assertTrue(page + 1 < households.get("totalPages").asInt(), "household missing from preview");
        }
    }

    private static JsonNode row(JsonNode array, String field, String value) {
        for (JsonNode node : array) if (node.get(field).asString().equals(value)) return node;
        return null;
    }

    private JsonNode line(JsonNode owner, String feeName) {
        return row(owner.get("lines"), "feeTypeName", feeName + " " + marker);
    }

    private int count(String sql) {
        return jdbc.queryForObject(sql, BigDecimal.class).intValueExact();
    }

    private void rejected(String constraint, String sql, Object... args) {
        var failure = assertThrows(DataAccessException.class, () -> jdbc.update(sql, args));
        assertTrue(failure.getMostSpecificCause().getMessage().contains(constraint), failure.getMostSpecificCause().getMessage());
    }

    private Flyway flyway(String schema, String target) {
        return Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema)
                .createSchemas(true).locations("classpath:db/migration").target(target).load();
    }
}
