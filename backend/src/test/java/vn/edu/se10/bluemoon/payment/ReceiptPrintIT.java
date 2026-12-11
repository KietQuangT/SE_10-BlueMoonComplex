package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;

@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class ReceiptPrintIT {
    private static final Set<String> FIELDS = Set.of("receiptId", "householdCode", "apartmentCode", "period", "paidOn", "method", "amount", "appliedAmount", "creditAmount", "disclaimer", "notice");
    private static final String DISCLAIMER = "Không phải hóa đơn thuế, không chữ ký số.";
    @Autowired JdbcTemplate jdbc;
    @Autowired PaymentService payments;
    @Autowired PaymentRequestService requests;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    private final List<String> keys = new ArrayList<>();
    private long h1, h2, r1, r2, accountant, admin, periodId, i1, i2;
    private String code1, code2, apartment1, period;
    private LocalDate today;

    @BeforeEach void setup() {
        String suffix = UUID.randomUUID().toString();
        code1 = "RCPT22-1-" + suffix; code2 = "RCPT22-2-" + suffix;
        apartment1 = "RCPT22-A-" + suffix;
        h1 = household(code1, apartment1); h2 = household(code2, "RCPT22-B-" + suffix);
        r1 = user("RESIDENT", h1); r2 = user("RESIDENT", h2);
        accountant = user("ACCOUNTANT", null); admin = user("ADMIN", null);
        int value = java.util.concurrent.ThreadLocalRandom.current().nextInt(9000 * 12);
        period = (1000 + value / 12) + "-" + String.format("%02d", 1 + value % 12);
        jdbc.update("INSERT INTO billing_periods (period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES (?, '9999-12-31','ISSUED',0,1,0,?,NOW(6))", period, accountant);
        periodId = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?", Long.class, period);
        i1 = invoice(h1); i2 = invoice(h2);
        today = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
    }

    @AfterEach void cleanup() {
        jdbc.update("DELETE FROM payment_request_items WHERE request_id IN (SELECT id FROM payment_requests WHERE household_id IN (?,?))", h1, h2);
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?,?,?,?)", r1, r2, accountant, admin);
        jdbc.update("DELETE FROM payment_receipts WHERE household_id IN (?,?)", h1, h2);
        jdbc.update("DELETE FROM payment_requests WHERE household_id IN (?,?)", h1, h2);
        jdbc.update("DELETE FROM payment_household_locks WHERE household_id IN (?,?)", h1, h2);
        jdbc.update("DELETE FROM residents WHERE household_id IN (?,?)", h1, h2);
        jdbc.update("DELETE FROM invoices WHERE period_id=?", periodId);
        jdbc.update("DELETE FROM billing_periods WHERE id=?", periodId);
        jdbc.update("DELETE FROM users WHERE id IN (?,?,?,?)", r1, r2, accountant, admin);
        jdbc.update("DELETE FROM households WHERE id IN (?,?)", h1, h2);
        for (String key : keys) jdbc.update("DELETE FROM payment_commands WHERE idempotency_key=?", key);
    }

    @Test void qa01() throws Exception {
        long id = cash(i1, "100000", today.minusDays(3), "late-marker");
        var response = read("resident/receipts/" + id, r1, "RESIDENT", h1);
        assertEquals(200, response.getStatus()); assertEquals("no-store", response.getHeader("Cache-Control"));
        Map<?, ?> body = body(response); assertEquals(FIELDS, body.keySet());
        assertEquals(id, ((Number) body.get("receiptId")).longValue());
        assertEquals(code1, body.get("householdCode")); assertEquals(apartment1, body.get("apartmentCode"));
        assertEquals(period, body.get("period")); assertEquals(today.minusDays(3).toString(), body.get("paidOn"));
        assertEquals("CASH", body.get("method")); assertEquals("100000", body.get("amount"));
        assertEquals("100000", body.get("appliedAmount")); assertEquals("0", body.get("creditAmount"));
        assertEquals(DISCLAIMER, body.get("disclaimer")); assertNull(body.get("notice"));
    }
    @Test void qa02() throws Exception {
        long id = cash(i1, "150000", today, null);
        for (var response : List.of(read("resident/receipts/" + id, r1, "RESIDENT", h1), read("receipts/" + id, accountant, "ACCOUNTANT", null))) {
            assertEquals(200, response.getStatus()); Map<?, ?> body = body(response);
            assertEquals("150000", body.get("amount")); assertEquals("100000", body.get("appliedAmount")); assertEquals("50000", body.get("creditAmount"));
        }
    }
    @Test void qa03() throws Exception {
        var request = requests.create(i1, key(), actor(r1, "RESIDENT", h1));
        long id = requests.confirm(request.requestId(), key(), actor(accountant, "ACCOUNTANT", null)).receipts().getFirst().receiptId();
        var response = read("resident/receipts/" + id, r1, "RESIDENT", h1); assertEquals(200, response.getStatus());
        Map<?, ?> body = body(response); assertEquals("QR_SIM", body.get("method")); assertEquals("MÔ PHỎNG", body.get("notice"));
        assertEquals("100000", body.get("amount")); assertEquals(today.toString(), body.get("paidOn")); assertEquals(DISCLAIMER, body.get("disclaimer"));
    }
    @Test void qa04() throws Exception {
        long a = cash(i1, "100000", today, null), b = cash(i2, "100000", today, null);
        for (var entry : Map.of(a, code1, b, code2).entrySet()) {
            var response = read("receipts/" + entry.getKey(), accountant, "ACCOUNTANT", null);
            assertEquals(200, response.getStatus()); assertEquals("no-store", response.getHeader("Cache-Control"));
            Map<?, ?> body = body(response); assertEquals(FIELDS, body.keySet()); assertEquals(entry.getValue(), body.get("householdCode"));
        }
    }
    @Test void qa05() throws Exception {
        long posted = cash(i1, "10000", today, null), voided = cash(i1, "10000", today, null); voidReceipt(voided, "void-marker");
        for (long id : List.of(posted, voided, Long.MAX_VALUE)) {
            var response = read("resident/receipts/" + id, r2, "RESIDENT", h2);
            assertEquals(404, response.getStatus()); assertEquals("RECEIPT_NOT_FOUND", body(response).get("code"));
            assertFalse(content(response).contains(code1)); assertFalse(content(response).contains(apartment1));
        }
        var invalid = read("resident/receipts/abc", r2, "RESIDENT", h2); assertEquals(400, invalid.getStatus()); assertFalse(body(invalid).containsKey("code"));
        assertEquals(200, read("resident/receipts/" + posted, r1, "RESIDENT", h1).getStatus());
    }
    @Test void qa06() throws Exception {
        long id = cash(i1, "100000", today, null); voidReceipt(id, "void-marker");
        for (var response : List.of(read("resident/receipts/" + id, r1, "RESIDENT", h1), read("receipts/" + id, accountant, "ACCOUNTANT", null))) {
            assertEquals(409, response.getStatus()); Map<?, ?> body = body(response); assertEquals("RECEIPT_VOIDED", body.get("code"));
            assertFalse(body.containsKey("amount")); assertFalse(body.containsKey("householdCode"));
        }
    }
    @Test void qa07() throws Exception {
        long id = cash(i1, "100000", today, null);
        for (String path : List.of("resident/receipts/" + id, "receipts/" + id)) {
            var response = mvc.perform(get("/api/v1/" + path)).andReturn().getResponse();
            assertEquals(401, response.getStatus()); assertFalse(body(response).containsKey("amount"));
        }
    }
    @Test void qa08() throws Exception {
        long id = cash(i1, "100000", today, null);
        for (var response : List.of(read("receipts/" + id, r1, "RESIDENT", h1), read("resident/receipts/" + id, accountant, "ACCOUNTANT", null),
                read("receipts/" + id, admin, "ADMIN", null), read("resident/receipts/" + id, admin, "ADMIN", null))) {
            assertEquals(403, response.getStatus()); assertFalse(body(response).containsKey("amount"));
        }
        jdbc.update("UPDATE users SET household_id=NULL WHERE id=?", r1);
        var missingHousehold = read("resident/receipts/" + id, r1, "RESIDENT", null);
        assertEquals(403, missingHousehold.getStatus()); assertFalse(body(missingHousehold).containsKey("amount"));
        assertThrows(AccessDeniedException.class, () -> payments.residentPrintableReceipt(id, 0L));
    }
    @Test void qa09(CapturedOutput output) throws Exception {
        List<String> markers = List.of("ResidentNameMarker", "resident-marker@example.test", "AccountantNameMarker", "accountant-marker@example.test", "PersonNameMarker", "IdentityMarker", "PhoneMarker", "LateReasonMarker", "VoidReasonMarker");
        jdbc.update("UPDATE users SET full_name=?, email=? WHERE id=?", markers.get(0), markers.get(1), r1);
        jdbc.update("UPDATE users SET full_name=?, email=? WHERE id=?", markers.get(2), markers.get(3), accountant);
        jdbc.update("INSERT INTO residents (household_id,full_name,identity_number,phone,residency_status,created_at,updated_at) VALUES (?,?,?,?,'RESIDING',NOW(6),NOW(6))", h1, markers.get(4), markers.get(5), markers.get(6));
        long posted = cash(i1, "10000", today.minusDays(3), markers.get(7)), voided = cash(i1, "10000", today, null); voidReceipt(voided, markers.get(8));
        int before = output.getAll().length();
        var responses = List.of(read("resident/receipts/" + posted, r1, "RESIDENT", h1), read("resident/receipts/" + voided, r1, "RESIDENT", h1),
                read("resident/receipts/" + posted, r2, "RESIDENT", h2), read("receipts/" + posted, accountant, "ACCOUNTANT", null));
        assertEquals(List.of(200, 409, 404, 200), responses.stream().map(MockHttpServletResponse::getStatus).toList());
        assertEquals("RECEIPT_VOIDED", body(responses.get(1)).get("code")); assertEquals("RECEIPT_NOT_FOUND", body(responses.get(2)).get("code"));
        String log = output.getAll().substring(before);
        for (String marker : markers) { assertFalse(log.contains(marker)); for (var response : responses) assertFalse(content(response).contains(marker)); }
    }
    @Test void qa10() throws Exception {
        long id = cash(i1, "100000", today, null);
        Long audits = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Long.class);
        Map<String, Object> receipt = jdbc.queryForMap("SELECT * FROM payment_receipts WHERE id=?", id);
        for (int i = 0; i < 2; i++) {
            assertEquals(200, read("resident/receipts/" + id, r1, "RESIDENT", h1).getStatus());
            assertEquals(200, read("receipts/" + id, accountant, "ACCOUNTANT", null).getStatus());
        }
        assertEquals(audits, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log", Long.class));
        assertEquals(receipt, jdbc.queryForMap("SELECT * FROM payment_receipts WHERE id=?", id));
    }
    private long household(String code, String apartment) {
        jdbc.update("INSERT INTO households (household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES (?,?,30,'ACTIVE',NOW(6),NOW(6))", code, apartment);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, code);
    }
    private long user(String role, Long household) {
        String name = "rcpt22-" + UUID.randomUUID();
        jdbc.update("INSERT INTO users (role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES ((SELECT id FROM roles WHERE code=?),?,'test','Test','ACTIVE',?,NOW(6),NOW(6))", role, name, household);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, name);
    }
    private long invoice(long household) {
        jdbc.update("INSERT INTO invoices (period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) SELECT ?,id,household_code,apartment_code,'9999-12-31',100000,'ISSUED',DATE_SUB(NOW(6), INTERVAL 10 DAY) FROM households WHERE id=?", periodId, household);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, periodId, household);
    }
    private String key() { String key = UUID.randomUUID().toString(); keys.add(key); return key; }
    private long cash(long invoice, String amount, LocalDate date, String reason) { return payments.receipt(invoice, new BigDecimal(amount), date, reason, key(), accountant).receiptId(); }
    private void voidReceipt(long id, String reason) { payments.voidReceipt(id, reason, key(), accountant); }
    private AuthenticatedUser actor(long id, String role, Long household) { return new AuthenticatedUser(id, "rcpt22", "Test", role, household, false); }
    private MockHttpServletResponse read(String path, long id, String role, Long household) throws Exception {
        var auth = UsernamePasswordAuthenticationToken.authenticated(actor(id, role, household), null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        return mvc.perform(get("/api/v1/" + path).with(authentication(auth))).andReturn().getResponse();
    }
    private String content(MockHttpServletResponse response) { return new String(response.getContentAsByteArray(), StandardCharsets.UTF_8); }
    private Map<?, ?> body(MockHttpServletResponse response) { return mapper.readValue(content(response), Map.class); }
}
