package vn.edu.se10.bluemoon.equipment;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.locks.LockSupport;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "app.reminder.enabled=false")
@AutoConfigureMockMvc
class EquipmentIT {
    static final String S1 = "2026-12-13T14:00:00+07:00";
    static final String S2 = "2026-12-13T15:00:00+07:00";
    static final Instant NOW0 = Instant.parse("2026-12-12T00:00:00Z");
    static final Instant I1 = OffsetDateTime.parse(S1).toInstant();
    static final Set<String> BOOKING_KEYS = Set.of("id", "equipmentId", "equipmentName", "householdCode", "slotStart", "status", "createdAt", "returnedAt");

    @LocalServerPort int port;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired javax.sql.DataSource dataSource;
    @MockitoBean Clock clock;
    @MockitoSpyBean AuditService audit;
    final JsonMapper json = JsonMapper.builder().build();

    String marker;
    long houseA, houseB, a1, a2, b1, admin, accountant, e1, e2;
    RequestPostProcessor ra1, ra2, rb1, adm, acc;

    @BeforeEach
    void setup() {
        at(NOW0);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        marker = "equ" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        houseA = home("a");
        houseB = home("b");
        a1 = user("a1", "RESIDENT", houseA);
        a2 = user("a2", "RESIDENT", houseA);
        b1 = user("b1", "RESIDENT", houseB);
        admin = user("adm", "ADMIN", null);
        accountant = user("acc", "ACCOUNTANT", null);
        ra1 = auth(a1, "RESIDENT", houseA);
        ra2 = auth(a2, "RESIDENT", houseA);
        rb1 = auth(b1, "RESIDENT", houseB);
        adm = auth(admin, "ADMIN", null);
        acc = auth(accountant, "ACCOUNTANT", null);
        e1 = item("E1 " + marker);
        e2 = item("E2 " + marker);
    }

    @AfterEach
    void cleanup() {
        reset(audit);
        jdbc.update("DELETE FROM equipment_bookings WHERE household_id IN (?,?)", houseA, houseB);
        jdbc.update("DELETE FROM equipment WHERE name LIKE ?", "%" + marker + "%");
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)", a1, a2, b1, admin, accountant);
        jdbc.update("DELETE FROM SPRING_SESSION WHERE PRINCIPAL_NAME LIKE ?", marker + "%");
        jdbc.update("DELETE FROM users WHERE username LIKE ?", marker + "%");
        jdbc.update("DELETE FROM households WHERE household_code LIKE ?", marker + "%");
    }

    // ---- dữ liệu và request ----

    void at(Instant now) { when(clock.instant()).thenReturn(now); }

    long home(String suffix) {
        String code = marker + suffix;
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))", code, code);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, code);
    }

    long user(String suffix, String role, Long house) {
        String name = marker + suffix;
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code=?),?,?,'test','ACTIVE',?,NOW(6),NOW(6))",
                role, name, encoder.encode("test-only-pass"), house);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, name);
    }

    long item(String name) {
        jdbc.update("INSERT INTO equipment(name) VALUES(?)", name);
        return jdbc.queryForObject("SELECT id FROM equipment WHERE name=? AND stopped_at IS NULL", Long.class, name);
    }

    long seed(long equipment, long house, Instant slot, String status) {
        jdbc.update("INSERT INTO equipment_bookings(equipment_id,household_id,slot_start,status,created_at,returned_at) VALUES(?,?,?,?,?,?)",
                equipment, house, Timestamp.from(slot), status, Timestamp.from(NOW0), "RETURNED".equals(status) ? Timestamp.from(NOW0) : null);
        return jdbc.queryForObject("SELECT MAX(id) FROM equipment_bookings WHERE household_id=?", Long.class, house);
    }

    RequestPostProcessor auth(long id, String role, Long house) {
        var principal = new AuthenticatedUser(id, "test", "test", role, house, false);
        return authentication(UsernamePasswordAuthenticationToken.authenticated(principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }

    MvcResult postAs(RequestPostProcessor who, String path, String body) throws Exception {
        var request = post(path).with(who).with(csrf());
        if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(body);
        return mvc.perform(request).andReturn();
    }

    MvcResult getAs(RequestPostProcessor who, String path) throws Exception {
        return mvc.perform(get(path).with(who)).andReturn();
    }

    String payload(long equipment, String slot) {
        return "{\"equipmentId\":" + equipment + ",\"slotStart\":\"" + slot + "\"}";
    }

    MvcResult book(RequestPostProcessor who, long equipment, String slot) throws Exception {
        return postAs(who, "/api/v1/resident/equipment-bookings", payload(equipment, slot));
    }

    long booked(RequestPostProcessor who, long equipment, String slot) throws Exception {
        var r = book(who, equipment, slot);
        status(r, 201);
        return body(r).get("id").asLong();
    }

    MvcResult cancel(RequestPostProcessor who, long id) throws Exception {
        return postAs(who, "/api/v1/resident/equipment-bookings/" + id + "/cancel", null);
    }

    MvcResult giveBack(long id) throws Exception {
        return postAs(adm, "/api/v1/equipment-bookings/" + id + "/return", null);
    }

    MvcResult stop(long id) throws Exception {
        return postAs(adm, "/api/v1/equipment/" + id + "/stop", null);
    }

    MvcResult create(String name) throws Exception {
        return postAs(adm, "/api/v1/equipment", json.writeValueAsString(Map.of("name", name)));
    }

    JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    void status(MvcResult r, int status) throws Exception {
        assertEquals(status, r.getResponse().getStatus(), r.getResponse().getContentAsString());
    }

    void code(MvcResult r, int status, String code) throws Exception {
        status(r, status);
        assertEquals(code, body(r).get("code").asString());
    }

    long audits(String action) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?,?,?,?) AND action=?",
                Long.class, a1, a2, b1, admin, accountant, action);
    }

    /** Đúng một dòng audit, changes đúng {householdId, equipmentId}. */
    void assertChanges(long actor, String action, long bookingId, long house, long equipment) {
        var rows = jdbc.queryForList("SELECT changes FROM audit_log WHERE actor_user_id=? AND action=? AND entity_type='EquipmentBooking' AND entity_id=?",
                String.class, actor, action, Long.toString(bookingId));
        assertEquals(1, rows.size());
        assertEquals(json.readTree("{\"householdId\":\"" + house + "\",\"equipmentId\":\"" + equipment + "\"}"), json.readTree(rows.get(0)));
    }

    long bookings() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings WHERE household_id IN (?,?)", Long.class, houseA, houseB);
    }

    String stateOf(long id) {
        return jdbc.queryForObject("SELECT status FROM equipment_bookings WHERE id=?", String.class, id);
    }

    /** "DB không đổi": món, đơn của hai hộ và số audit của các actor. */
    String snapshot() {
        return jdbc.queryForList("SELECT id,name,stopped_at FROM equipment WHERE name LIKE ? ORDER BY id", "%" + marker + "%").toString()
                + jdbc.queryForList("SELECT * FROM equipment_bookings WHERE household_id IN (?,?) ORDER BY id", houseA, houseB)
                + jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)", Long.class, a1, a2, b1, admin, accountant);
    }

    List<Long> ids(JsonNode content) {
        return IntStream.range(0, content.size()).mapToObj(i -> content.get(i).get("id").asLong()).toList();
    }

    List<MvcResult> race(Callable<MvcResult> first, Callable<MvcResult> second) throws Exception {
        var pool = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        var ready = new CountDownLatch(2);
        try {
            var futures = java.util.stream.Stream.of(first, second).map(call -> pool.submit(() -> {
                ready.countDown();
                assertTrue(start.await(20, TimeUnit.SECONDS), "start latch timed out");
                return call.call();
            })).toList();
            assertTrue(ready.await(20, TimeUnit.SECONDS), "ready latch timed out");
            start.countDown();
            var results = new ArrayList<MvcResult>();
            for (var future : futures) results.add(future.get(20, TimeUnit.SECONDS));
            return results;
        } finally {
            pool.shutdownNow();
        }
    }

    void oneWins(List<MvcResult> results, String loserCode) throws Exception {
        assertEquals(Set.of(201, 409), results.stream().map(r -> r.getResponse().getStatus()).collect(Collectors.toSet()));
        code(results.stream().filter(r -> r.getResponse().getStatus() == 409).findFirst().orElseThrow(), 409, loserCode);
    }

    @FunctionalInterface
    interface Change { void apply(Connection connection) throws Exception; }

    /** Giữ khóa bằng kết nối ngoài, đợi request chờ khóa, đổi dữ liệu rồi commit. */
    MvcResult whileLocked(Change lock, String waitingSql, Change change, Callable<MvcResult> request) throws Exception {
        var pool = Executors.newSingleThreadExecutor();
        try (var connection = dataSource.getConnection()) {
            connection.setAutoCommit(false);
            try {
                lock.apply(connection);
                var result = pool.submit(request);
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
                boolean waiting = false;
                while (!waiting && System.nanoTime() < deadline && !result.isDone()) {
                    waiting = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID<>CONNECTION_ID() AND INFO LIKE ?",
                            Long.class, waitingSql) > 0;
                    if (!waiting) LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
                }
                assertTrue(waiting, "request did not reach: " + waitingSql);
                assertFalse(result.isDone());
                change.apply(connection);
                connection.commit();
                return result.get(20, TimeUnit.SECONDS);
            } finally {
                connection.rollback();
                connection.setAutoCommit(true);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    static void execute(Connection connection, String sql, Object... args) throws Exception {
        try (var statement = connection.prepareStatement(sql)) {
            for (int i = 0; i < args.length; i++) statement.setObject(i + 1, args[i]);
            statement.execute();
        }
    }

    // ---- ca QA ----

    @Test
    void qa01_createEquipment() throws Exception {
        String name = "Xe đẩy " + marker;
        var r = create("  " + name + "  ");
        status(r, 201);
        assertEquals(Set.of("id", "name", "active"), body(r).propertyNames());
        assertEquals(name, body(r).get("name").asString());
        assertTrue(body(r).get("active").asBoolean());
        long id = body(r).get("id").asLong();
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='EQUIPMENT_CREATED' AND entity_type='Equipment' AND entity_id=? AND changes IS NULL",
                Integer.class, admin, Long.toString(id)));
        code(create(name.toUpperCase(Locale.ROOT)), 409, "EQUIPMENT_NAME_EXISTS");
        status(create("Xe day " + marker), 201);
        status(stop(id), 200);
        status(create(name), 201);

        String longest = marker + "😀".repeat(100 - marker.length());
        String before = snapshot();
        for (String bad : List.of("{}", "{\"name\":\"\"}", "{\"name\":\"   \"}", "{\"name\":1}",
                json.writeValueAsString(Map.of("name", longest + "😀")),
                "{\"name\":\"x " + marker + "\",\"active\":false}", "[]", "")) {
            code(postAs(adm, "/api/v1/equipment", bad), 400, "VALIDATION");
        }
        code(mvc.perform(post("/api/v1/equipment").with(adm).with(csrf()).contentType(MediaType.TEXT_PLAIN).content("x")).andReturn(), 400, "VALIDATION");
        assertEquals(before, snapshot());
        status(create(longest), 201);
    }

    @Test
    void qa02_book() throws Exception {
        var r = book(ra1, e1, S1);
        status(r, 201);
        var b = body(r);
        assertEquals(BOOKING_KEYS, b.propertyNames());
        long id = b.get("id").asLong();
        assertEquals(e1, b.get("equipmentId").asLong());
        assertEquals("E1 " + marker, b.get("equipmentName").asString());
        assertEquals(marker + "a", b.get("householdCode").asString());
        assertEquals("2026-12-13T07:00:00Z", b.get("slotStart").asString());
        assertEquals("BOOKED", b.get("status").asString());
        assertEquals(NOW0.toString(), b.get("createdAt").asString());
        assertTrue(b.get("returnedAt").isNull());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings WHERE id=? AND equipment_id=? AND household_id=? AND status='BOOKED' AND returned_at IS NULL AND DATE_FORMAT(slot_start,'%Y-%m-%d %H:%i:%s')='2026-12-13 07:00:00'",
                Integer.class, id, e1, houseA));
        assertChanges(a1, "EQUIPMENT_BOOKED", id, houseA, e1);
    }

    @Test
    void qa03_invalidBodies() throws Exception {
        String path = "/api/v1/resident/equipment-bookings";
        String slot = "\"slotStart\":\"" + S1 + "\"";
        String id = "\"equipmentId\":" + e1;
        var invalid = new ArrayList<String>(List.of("{" + slot + "}", "{" + id + "}", "[]", "",
                "{" + id + "," + slot + ",\"householdId\":" + houseB + "}", "{" + id + "," + slot + ",\"status\":\"RETURNED\"}"));
        for (String value : List.of("\"1\"", "0", "-1", "1.5", "1e30", "99999999999999999999")) invalid.add("{\"equipmentId\":" + value + "," + slot + "}");
        for (String value : List.of("\"2026-12-13T14:00:00\"", "\"abc\"", "123", "null", "\"2026-12-13T14:30:00+07:00\"", "\"2026-12-13T14:00:01+07:00\""))
            invalid.add("{" + id + ",\"slotStart\":" + value + "}");
        String before = snapshot();
        for (String bad : invalid) code(postAs(ra1, path, bad), 400, "VALIDATION");
        code(mvc.perform(post(path).with(ra1).with(csrf()).contentType(MediaType.TEXT_PLAIN).content("x")).andReturn(), 400, "VALIDATION");
        assertEquals(before, snapshot());

        String open = "{" + id + "," + slot;
        String exact = open + " ".repeat(16_384 - open.length() - 1) + "}";
        String over = open + " ".repeat(16_385 - open.length() - 1) + "}";
        assertEquals(16_384, exact.getBytes(StandardCharsets.UTF_8).length);
        status(postAs(ra1, path, exact), 201);
        before = snapshot();
        code(postAs(ra1, path, over), 400, "VALIDATION");
        code(book(ra1, Long.MAX_VALUE, S2), 404, "EQUIPMENT_NOT_FOUND");
        assertEquals(before, snapshot());
    }

    @Test
    void qa04_timeWindow() throws Exception {
        String[] slots = {"2026-12-12T07:00:00+07:00", "2026-12-12T08:00:00+07:00", "2026-12-19T07:00:00+07:00", "2026-12-19T08:00:00+07:00",
                "2026-12-13T00:00:00+07:00", "2026-12-13T23:00:00+07:00", "2026-12-13T07:00:00Z"};
        int[] expected = {400, 201, 201, 400, 201, 201, 201};
        for (int i = 0; i < slots.length; i++) {
            jdbc.update("DELETE FROM equipment_bookings WHERE household_id=?", houseA);
            var r = book(ra1, e1, slots[i]);
            if (expected[i] == 201) {
                status(r, 201);
                assertEquals(OffsetDateTime.parse(slots[i]).toInstant().toString(), body(r).get("slotStart").asString());
            } else code(r, 400, "VALIDATION");
        }
    }

    @Test
    void qa05_slotTaken() throws Exception {
        booked(ra1, e1, S1);
        String before = snapshot();
        for (var r : List.of(book(rb1, e1, "2026-12-13T07:00:00Z"), book(ra2, e1, S1))) {
            code(r, 409, "EQUIPMENT_SLOT_TAKEN");
            assertFalse(r.getResponse().getContentAsString().contains(marker + "a"));
        }
        assertEquals(before, snapshot());
        booked(rb1, e1, S2);
        booked(rb1, e2, S1);
    }

    @Test
    void qa06_concurrentSameSlot() throws Exception {
        for (int round = 0; round < 5; round++) {
            jdbc.update("DELETE FROM equipment_bookings WHERE household_id IN (?,?)", houseA, houseB);
            long before = audits("EQUIPMENT_BOOKED");
            oneWins(race(() -> book(ra1, e1, S1), () -> book(rb1, e1, S1)), "EQUIPMENT_SLOT_TAKEN");
            assertEquals(1, bookings());
            assertEquals(before + 1, audits("EQUIPMENT_BOOKED"));
        }
    }

    @Test
    void qa07_householdLimit() throws Exception {
        Instant past = NOW0.minus(Duration.ofDays(1));
        seed(e1, houseA, past, "BOOKED");
        seed(e1, houseA, NOW0.plus(Duration.ofDays(2)), "CANCELLED");
        seed(e2, houseA, past, "RETURNED");
        long first = booked(ra1, e1, S1);
        booked(ra2, e2, S1);
        String before = snapshot();
        code(book(ra1, e1, S2), 409, "EQUIPMENT_BOOKING_LIMIT_EXCEEDED");
        code(book(ra1, e2, S1), 409, "EQUIPMENT_BOOKING_LIMIT_EXCEEDED"); // thứ tự: LIMIT trước SLOT_TAKEN
        assertEquals(before, snapshot());
        booked(rb1, e1, S2);
        status(cancel(ra2, first), 200);
        booked(ra1, e2, S2);
    }

    @Test
    void qa08_concurrentLimit() throws Exception {
        for (int round = 0; round < 5; round++) {
            jdbc.update("DELETE FROM equipment_bookings WHERE household_id=?", houseA);
            seed(e1, houseA, NOW0.plus(Duration.ofDays(3)), "BOOKED");
            oneWins(race(() -> book(ra1, e1, S1), () -> book(ra2, e2, S1)), "EQUIPMENT_BOOKING_LIMIT_EXCEEDED");
            assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings WHERE household_id=? AND status='BOOKED'", Integer.class, houseA));
        }
    }

    @Test
    void qa09_cancelThenRebook() throws Exception {
        long first = booked(ra1, e1, S1);
        var r = cancel(ra2, first);
        status(r, 200);
        assertEquals("CANCELLED", body(r).get("status").asString());
        assertEquals(BOOKING_KEYS, body(r).propertyNames());
        assertChanges(a2, "EQUIPMENT_BOOKING_CANCELLED", first, houseA, e1);
        booked(rb1, e1, S1);
        assertEquals(2, bookings());
        String before = snapshot();
        code(cancel(ra2, first), 409, "EQUIPMENT_BOOKING_NOT_ACTIVE");
        assertEquals(before, snapshot());
    }

    @Test
    void qa10_cancelDeadline() throws Exception {
        long id = booked(ra1, e1, S1);
        at(I1);
        String before = snapshot();
        code(cancel(ra1, id), 409, "EQUIPMENT_SLOT_STARTED");
        assertEquals(before, snapshot());
        at(I1.minusSeconds(1));
        status(cancel(ra1, id), 200);
    }

    @Test
    void qa11_giveBack() throws Exception {
        long id = booked(ra1, e1, S1);
        long cancelled = seed(e2, houseA, I1, "CANCELLED");
        long other = seed(e2, houseB, I1, "BOOKED");
        at(I1.minusSeconds(1));
        code(giveBack(id), 409, "EQUIPMENT_SLOT_NOT_STARTED");
        assertEquals("BOOKED", stateOf(id));
        at(I1);
        var r = giveBack(id);
        status(r, 200);
        assertEquals("RETURNED", body(r).get("status").asString());
        assertEquals(I1.toString(), body(r).get("returnedAt").asString());
        assertEquals(I1, jdbc.queryForObject("SELECT returned_at FROM equipment_bookings WHERE id=?", Timestamp.class, id).toInstant());
        assertChanges(admin, "EQUIPMENT_RETURNED", id, houseA, e1);
        code(giveBack(id), 409, "EQUIPMENT_BOOKING_NOT_ACTIVE");
        code(giveBack(cancelled), 409, "EQUIPMENT_BOOKING_NOT_ACTIVE");
        code(giveBack(Long.MAX_VALUE), 404, "EQUIPMENT_BOOKING_NOT_FOUND");
        at(I1.plus(Duration.ofDays(30)));
        status(giveBack(other), 200);
        assertEquals(2, audits("EQUIPMENT_RETURNED"));
    }

    @Test
    void qa12_conditionalUpdate() throws Exception {
        long toCancel = booked(ra1, e1, S1);
        long toReturn = booked(ra1, e2, S1);
        for (long id : List.of(toCancel, toReturn)) {
            boolean cancelling = id == toCancel;
            at(cancelling ? NOW0 : I1);
            var r = whileLocked(c -> execute(c, "SELECT id FROM equipment_bookings WHERE id=? FOR UPDATE", id),
                    "UPDATE equipment_bookings SET status=%",
                    c -> execute(c, "UPDATE equipment_bookings SET status='CANCELLED' WHERE id=?", id),
                    () -> cancelling ? cancel(ra1, id) : giveBack(id));
            code(r, 409, "EQUIPMENT_BOOKING_NOT_ACTIVE");
            assertEquals("CANCELLED", stateOf(id));
            assertNull(jdbc.queryForObject("SELECT returned_at FROM equipment_bookings WHERE id=?", Timestamp.class, id));
        }
        assertEquals(0, audits("EQUIPMENT_BOOKING_CANCELLED"));
        assertEquals(0, audits("EQUIPMENT_RETURNED"));
    }

    @Test
    void qa13_stopEquipment() throws Exception {
        long future = booked(ra1, e1, S1);
        long past = seed(e1, houseA, NOW0.minus(Duration.ofHours(1)), "BOOKED");
        var r = stop(e1);
        status(r, 200);
        assertFalse(body(r).get("active").asBoolean());
        assertEquals(1, audits("EQUIPMENT_STOPPED"));
        String before = snapshot();
        code(stop(e1), 409, "EQUIPMENT_STOPPED");
        code(stop(Long.MAX_VALUE), 404, "EQUIPMENT_NOT_FOUND");
        code(book(rb1, e1, S2), 409, "EQUIPMENT_STOPPED");
        assertEquals(before, snapshot());
        var slots = getAs(rb1, "/api/v1/resident/equipment?date=2026-12-13");
        status(slots, 200);
        assertFalse(ids(body(slots)).contains(e1));
        assertTrue(ids(body(slots)).contains(e2));
        var all = getAs(adm, "/api/v1/equipment");
        status(all, 200);
        assertTrue(ids(body(all)).containsAll(List.of(e1, e2)));
        status(cancel(ra1, future), 200);
        status(giveBack(past), 200);
    }

    @Test
    void qa14_stopWhileBooking() throws Exception {
        var r = whileLocked(c -> execute(c, "UPDATE equipment SET stopped_at=NOW(6) WHERE id=?", e1),
                "SELECT stopped_at IS NOT NULL FROM equipment WHERE id=% FOR UPDATE",
                c -> { },
                () -> book(ra1, e1, S1));
        code(r, 409, "EQUIPMENT_STOPPED");
        assertEquals(0, bookings());
        assertEquals(0, audits("EQUIPMENT_BOOKED"));
    }

    @Test
    void qa15_inactiveHousehold() throws Exception {
        long old = seed(e1, houseA, I1, "BOOKED");
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?", houseA);
        code(book(ra1, e2, S1), 409, "HOUSEHOLD_INACTIVE");
        code(postAs(ra1, "/api/v1/resident/equipment-bookings", "{}"), 400, "VALIDATION");
        status(getAs(ra1, "/api/v1/resident/equipment-bookings"), 200);
        status(getAs(ra1, "/api/v1/resident/equipment?date=2026-12-13"), 200);
        status(cancel(ra1, old), 200);

        jdbc.update("UPDATE households SET status='ACTIVE' WHERE id=?", houseA);
        var r = whileLocked(c -> execute(c, "SELECT status FROM households WHERE id=? FOR UPDATE", houseA),
                "SELECT status FROM households WHERE id=% FOR UPDATE",
                c -> execute(c, "UPDATE households SET status='INACTIVE' WHERE id=?", houseA),
                () -> book(ra1, e2, S1));
        code(r, 409, "HOUSEHOLD_INACTIVE");
        assertEquals(1, bookings());
    }

    @Test
    void qa16_takenSlots() throws Exception {
        seed(e1, houseA, Instant.parse("2026-12-13T16:00:00Z"), "BOOKED");
        seed(e1, houseA, Instant.parse("2026-12-12T17:00:00Z"), "RETURNED");
        seed(e1, houseA, Instant.parse("2026-12-13T17:00:00Z"), "BOOKED");
        seed(e1, houseA, I1, "CANCELLED");
        var r = getAs(rb1, "/api/v1/resident/equipment?date=2026-12-13");
        status(r, 200);
        assertTrue(r.getResponse().getHeader("Cache-Control").contains("no-store"));
        var rows = body(r);
        for (var row : rows) assertEquals(Set.of("id", "name", "takenSlots"), row.propertyNames());
        var first = rows.get(ids(rows).indexOf(e1)).get("takenSlots");
        assertEquals(List.of("2026-12-12T17:00:00Z", "2026-12-13T16:00:00Z"),
                IntStream.range(0, first.size()).mapToObj(i -> first.get(i).asString()).toList());
        assertEquals(0, rows.get(ids(rows).indexOf(e2)).get("takenSlots").size());
        assertFalse(r.getResponse().getContentAsString().contains(marker + "a"));
        for (String query : List.of("", "?date=abc", "?date=2026-13-01", "?date=%2B999999999-12-31", "?date=0000-01-01", "?date=2026-12-13&householdId=1"))
            code(getAs(rb1, "/api/v1/resident/equipment" + query), 400, "INVALID_FILTER");
    }

    @Test
    void qa17_lists() throws Exception {
        long one = booked(ra1, e1, S1);
        long two = booked(ra2, e1, S2);
        long three = booked(rb1, e2, S1);
        var mine = getAs(ra2, "/api/v1/resident/equipment-bookings");
        status(mine, 200);
        assertTrue(mine.getResponse().getHeader("Cache-Control").contains("no-store"));
        assertEquals(List.of(two, one), ids(body(mine).get("content")));
        assertEquals(0, body(mine).get("page").asInt());
        assertEquals(20, body(mine).get("size").asInt());
        assertEquals(2, body(mine).get("totalElements").asInt());
        assertEquals(1, body(mine).get("totalPages").asInt());
        for (var row : body(mine).get("content")) assertEquals(BOOKING_KEYS, row.propertyNames());
        var other = getAs(rb1, "/api/v1/resident/equipment-bookings");
        assertEquals(List.of(three), ids(body(other).get("content")));
        assertEquals(BOOKING_KEYS, body(other).get("content").get(0).propertyNames());
        assertEquals(1, body(other).get("totalElements").asInt());
        assertFalse(other.getResponse().getContentAsString().contains(marker + "a"));

        var all = getAs(adm, "/api/v1/equipment-bookings?size=100");
        status(all, 200);
        assertTrue(all.getResponse().getHeader("Cache-Control").contains("no-store"));
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM equipment_bookings", Long.class);
        assertEquals(0, body(all).get("page").asInt());
        assertEquals(100, body(all).get("size").asInt());
        assertEquals(total, body(all).get("totalElements").asLong());
        assertEquals((total + 99) / 100, body(all).get("totalPages").asLong());
        var rows = body(all).get("content");
        for (var row : rows) assertEquals(BOOKING_KEYS, row.propertyNames());
        // slot_start giảm dần, rồi id giảm dần: two (S2), three và one (cùng S1).
        assertEquals(List.of(two, three, one), ids(rows).stream().filter(List.of(one, two, three)::contains).toList());
        for (var row : rows) {
            long id = row.get("id").asLong();
            if (id == one || id == two) assertEquals(marker + "a", row.get("householdCode").asString());
            if (id == three) assertEquals(marker + "b", row.get("householdCode").asString());
        }
        var page = body(getAs(ra1, "/api/v1/resident/equipment-bookings?page=1&size=1"));
        assertEquals(List.of(one), ids(page.get("content")));
        assertEquals(1, page.get("page").asInt());
        assertEquals(1, page.get("size").asInt());
        assertEquals(2, page.get("totalElements").asInt());
        assertEquals(2, page.get("totalPages").asInt());
        assertEquals(List.of(two), ids(body(getAs(ra1, "/api/v1/resident/equipment-bookings?size=1")).get("content")));
        for (String query : List.of("size=0", "size=101", "page=-1", "page=abc", "householdId=1")) {
            code(getAs(ra1, "/api/v1/resident/equipment-bookings?" + query), 400, "INVALID_FILTER");
            code(getAs(adm, "/api/v1/equipment-bookings?" + query), 400, "INVALID_FILTER");
        }
    }

    record Route(HttpMethod method, String path, String body, boolean resident) { }

    MvcResult call(Route route, RequestPostProcessor who, boolean withCsrf) throws Exception {
        var request = request(route.method(), URI.create(route.path()));
        if (who != null) request.with(who);
        if (withCsrf && route.method() == HttpMethod.POST) request.with(csrf()); // csrf() thêm tham số _csrf, GET sẽ thành INVALID_FILTER
        if (route.body() != null) request.contentType(MediaType.APPLICATION_JSON).content(route.body());
        return mvc.perform(request).andReturn();
    }

    @Test
    void qa18_permissions() throws Exception {
        long id = booked(ra1, e1, S1);
        List<Route> routes = List.of(
                new Route(HttpMethod.POST, "/api/v1/equipment", "{\"name\":\"N " + marker + "\"}", false),
                new Route(HttpMethod.GET, "/api/v1/equipment", null, false),
                new Route(HttpMethod.POST, "/api/v1/equipment/" + e1 + "/stop", null, false),
                new Route(HttpMethod.GET, "/api/v1/equipment-bookings", null, false),
                new Route(HttpMethod.POST, "/api/v1/equipment-bookings/" + id + "/return", null, false),
                new Route(HttpMethod.GET, "/api/v1/resident/equipment?date=2026-12-13", null, true),
                new Route(HttpMethod.POST, "/api/v1/resident/equipment-bookings", payload(e2, S2), true),
                new Route(HttpMethod.GET, "/api/v1/resident/equipment-bookings", null, true),
                new Route(HttpMethod.POST, "/api/v1/resident/equipment-bookings/" + id + "/cancel", null, true));
        long orphan = user("orphan", "RESIDENT", null);
        var noHouse = auth(orphan, "RESIDENT", null);
        at(I1); // ghi trả đã hợp lệ về giờ: chỉ quyền mới chặn được
        String before = snapshot();
        for (Route route : routes) {
            status(call(route, null, true), 401);
            status(call(route, acc, true), 403);
            status(call(route, route.resident() ? adm : ra1, true), 403);
            if (route.method() == HttpMethod.POST) status(call(route, route.resident() ? ra1 : adm, false), 403);
            if (route.resident()) code(call(route, noHouse, true), 403, "HOUSEHOLD_REQUIRED");
        }
        code(getAs(noHouse, "/api/v1/resident/equipment-bookings?page=abc"), 403, "HOUSEHOLD_REQUIRED");
        at(NOW0);
        var foreign = cancel(rb1, id);
        var missing = cancel(rb1, Long.MAX_VALUE);
        code(foreign, 404, "EQUIPMENT_BOOKING_NOT_FOUND");
        code(missing, 404, "EQUIPMENT_BOOKING_NOT_FOUND");
        assertEquals(body(missing).propertyNames(), body(foreign).propertyNames());
        for (String field : List.of("title", "status", "detail", "code")) assertEquals(body(missing).get(field), body(foreign).get(field));
        assertEquals(before, snapshot());
    }

    HttpResponse<String> send(HttpClient client, HttpRequest.Builder request) throws Exception {
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void qa19_encodedPaths() throws Exception {
        booked(ra1, e1, S1);
        booked(rb1, e2, S1);
        var client = HttpClient.newHttpClient();
        String root = "http://127.0.0.1:" + port;
        var first = send(client, HttpRequest.newBuilder(URI.create(root + "/api/v1/auth/csrf")));
        String cookie = first.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
        var login = send(client, HttpRequest.newBuilder(URI.create(root + "/api/v1/auth/login"))
                .header("Cookie", cookie).header("X-CSRF-TOKEN", json.readTree(first.body()).get("token").asString())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"username\":\"" + marker + "b1\",\"password\":\"test-only-pass\"}")));
        assertEquals(200, login.statusCode());
        String session = login.headers().firstValue("Set-Cookie").orElseThrow().split(";", 2)[0];
        var normal = send(client, HttpRequest.newBuilder(URI.create(root + "/api/v1/resident/equipment-bookings")).header("Cookie", session));
        var encoded = send(client, HttpRequest.newBuilder(URI.create(root + "/api/v1/%72esident/equipment-bookings")).header("Cookie", session));
        assertEquals(200, normal.statusCode());
        assertEquals(200, encoded.statusCode());
        assertEquals(json.readTree(normal.body()), json.readTree(encoded.body()));
        assertFalse(encoded.body().contains(marker + "a"));
        for (String path : List.of("/api/v1/%65quipment-bookings", "/api/v1/%65quipment")) {
            var denied = send(client, HttpRequest.newBuilder(URI.create(root + path)).header("Cookie", session));
            assertEquals(403, denied.statusCode());
            assertFalse(denied.body().contains(marker + "a"));
        }
    }

    AuditService failing(long actor, String action) {
        AuditService target = AopTestUtils.getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("audit failure")).when(target).record(eq(actor), eq(action), anyString(), anyString(), any());
        return target;
    }

    @Test
    void qa20_auditRollback() throws Exception {
        var target = failing(admin, "EQUIPMENT_CREATED");
        String before = snapshot();
        status(create("New " + marker), 500);
        assertEquals(before, snapshot());
        reset(target);
        status(create("New " + marker), 201);

        target = failing(a1, "EQUIPMENT_BOOKED");
        before = snapshot();
        status(book(ra1, e1, S1), 500);
        assertEquals(before, snapshot());
        reset(target);
        long first = booked(ra1, e1, S1);
        long second = booked(ra1, e2, S1);

        target = failing(a1, "EQUIPMENT_BOOKING_CANCELLED");
        before = snapshot();
        status(cancel(ra1, first), 500);
        assertEquals(before, snapshot());
        reset(target);
        status(cancel(ra1, first), 200);

        at(I1);
        target = failing(admin, "EQUIPMENT_RETURNED");
        before = snapshot();
        status(giveBack(second), 500);
        assertEquals(before, snapshot());
        reset(target);
        status(giveBack(second), 200);

        target = failing(admin, "EQUIPMENT_STOPPED");
        before = snapshot();
        status(stop(e1), 500);
        assertEquals(before, snapshot());
        reset(target);
        status(stop(e1), 200);
    }

    void constraint(int error, String name, org.junit.jupiter.api.function.Executable action) {
        Throwable failure = assertThrows(org.springframework.dao.DataAccessException.class, action);
        while (failure != null && !(failure instanceof java.sql.SQLException)) failure = failure.getCause();
        assertNotNull(failure);
        var sql = (java.sql.SQLException) failure;
        assertEquals(error, sql.getErrorCode(), sql.getMessage());
        assertTrue(sql.getMessage().contains(name), sql.getMessage());
    }

    @Test
    void qa21_schema() {
        assertEquals("25", jdbc.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1", String.class));
        seed(e1, houseA, I1, "BOOKED");
        constraint(1062, "uq_booking_active_slot", () -> seed(e1, houseB, I1, "BOOKED"));
        seed(e2, houseA, I1, "RETURNED");
        constraint(1062, "uq_booking_active_slot", () -> seed(e2, houseB, I1, "BOOKED"));
        Instant later = I1.plusSeconds(3600);
        seed(e1, houseA, later, "CANCELLED");
        seed(e1, houseA, later, "CANCELLED");
        seed(e1, houseB, later, "BOOKED");
        constraint(3819, "ck_booking_status", () -> seed(e1, houseA, I1.plusSeconds(7200), "X"));
        constraint(3819, "ck_booking_returned", () -> jdbc.update(
                "INSERT INTO equipment_bookings(equipment_id,household_id,slot_start,status,created_at) VALUES(?,?,NOW(6),'RETURNED',NOW(6))", e1, houseA));
        constraint(1452, "fk_booking_equipment", () -> seed(Long.MAX_VALUE, houseA, later, "BOOKED"));
        constraint(1452, "fk_booking_household", () -> jdbc.update(
                "INSERT INTO equipment_bookings(equipment_id,household_id,slot_start,status,created_at) VALUES(?,?,NOW(6),'BOOKED',NOW(6))", e1, Long.MAX_VALUE));
        constraint(3819, "ck_equipment_name", () -> jdbc.update("INSERT INTO equipment(name) VALUES('')"));
        constraint(1062, "uq_equipment_active_name", () -> jdbc.update("INSERT INTO equipment(name) VALUES(?)", "E1 " + marker));
    }

    @Test
    void qa22_upgradeFrom21() throws Exception {
        String schema = "qa_equ_" + UUID.randomUUID().toString().replace("-", "");
        try (AutoCloseable drop = () -> jdbc.execute("DROP DATABASE IF EXISTS " + schema)) {
            org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).createSchemas(true).target("21").load().migrate();
            try (var connection = dataSource.getConnection()) {
                String original = connection.getCatalog();
                connection.setCatalog(schema);
                try {
                    var old = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
                    old.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES('old','old',50,'ACTIVE',NOW(6),NOW(6))");
                    old.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),'old','test','test','ACTIVE',(SELECT id FROM households LIMIT 1),NOW(6),NOW(6))");
                    old.update("INSERT INTO visitors(household_id,created_by,visitor_name,visit_at,created_at) VALUES((SELECT id FROM households LIMIT 1),(SELECT id FROM users LIMIT 1),'x',NOW(6),NOW(6))");
                    var households = old.queryForList("SELECT * FROM households");
                    var users = old.queryForList("SELECT * FROM users");
                    var visitors = old.queryForList("SELECT * FROM visitors");
                    org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).load().migrate();
                    assertEquals("25", old.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1", String.class));
                    assertEquals(households, old.queryForList("SELECT * FROM households"));
                    var usersAfter=old.queryForList("SELECT * FROM users"); usersAfter.forEach(row -> assertEquals(0, row.remove("password_version"))); assertEquals(users,usersAfter);
                    assertEquals(visitors, old.queryForList("SELECT * FROM visitors"));
                    assertEquals(0, old.queryForObject("SELECT COUNT(*) FROM equipment", Integer.class));
                    assertEquals(0, old.queryForObject("SELECT COUNT(*) FROM equipment_bookings", Integer.class));
                    old.update("INSERT INTO equipment(name) VALUES('x')");
                    old.update("INSERT INTO equipment_bookings(equipment_id,household_id,slot_start,status,created_at) VALUES((SELECT id FROM equipment LIMIT 1),(SELECT id FROM households LIMIT 1),NOW(6),'BOOKED',NOW(6))");
                    assertEquals(1, old.queryForObject("SELECT COUNT(*) FROM equipment_bookings", Integer.class));
                } finally {
                    connection.setCatalog(original);
                }
            }
        } catch (Exception failure) {
            for (Throwable cause = failure; cause != null; cause = cause.getCause())
                if (cause instanceof java.sql.SQLException sql && (sql.getErrorCode() == 1044 || sql.getErrorCode() == 1142))
                    Assumptions.abort("BLOCKED qa22: MySQL lacks CREATE DATABASE privilege");
            throw failure;
        }
    }
}
