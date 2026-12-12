package vn.edu.se10.bluemoon.visitor;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties="app.reminder.enabled=false")
@AutoConfigureMockMvc
@org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
class VisitorIT {
    @org.springframework.boot.test.web.server.LocalServerPort int port;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @MockitoBean Clock clock;
    @MockitoSpyBean AuditService audit;
    @MockitoSpyBean vn.edu.se10.bluemoon.visitor.persistence.VisitorStore store;
    @Autowired javax.sql.DataSource dataSource;
    final JsonMapper json=JsonMapper.builder().build();
    final Instant base=Instant.parse("2026-12-12T00:00:00Z");
    String marker; long houseA,houseB,a1,a2,b1,admin,accountant;
    RequestPostProcessor ra1,ra2,rb1,adm,acc;
    @BeforeEach void setup() {
        when(clock.instant()).thenReturn(base); when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        marker="vis"+UUID.randomUUID().toString().replace("-","").substring(0,16);
        houseA=home("a"); houseB=home("b");
        a1=user("a1","RESIDENT",houseA); a2=user("a2","RESIDENT",houseA); b1=user("b1","RESIDENT",houseB); admin=user("adm","ADMIN",null); accountant=user("acc","ACCOUNTANT",null);
        ra1=auth(a1,"RESIDENT",houseA); ra2=auth(a2,"RESIDENT",houseA); rb1=auth(b1,"RESIDENT",houseB); adm=auth(admin,"ADMIN",null); acc=auth(accountant,"ACCOUNTANT",null);
    }
    @AfterEach void cleanup() {
        reset(audit);
        jdbc.update("DELETE FROM visitors WHERE household_id IN (?,?)",houseA,houseB);
        jdbc.update("DELETE FROM vehicles WHERE household_id IN (?,?)",houseA,houseB);
        jdbc.update("DELETE FROM notifications WHERE created_by=?",admin);
        jdbc.update("DELETE FROM feedback WHERE created_by=?",a1);
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)",a1,a2,b1,admin,accountant);
        jdbc.update("DELETE FROM SPRING_SESSION WHERE PRINCIPAL_NAME LIKE ?",marker+"%");
        jdbc.update("DELETE FROM users WHERE username LIKE ?",marker+"%");
        jdbc.update("DELETE FROM households WHERE household_code LIKE ?",marker+"%");
    }
    long home(String suffix) { String code=marker+suffix; jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",code,code); return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,code); }
    long user(String suffix,String role,Long house) { String name=marker+suffix; jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code=?),?,?, 'test','ACTIVE',?,NOW(6),NOW(6))",role,name,encoder.encode("test-only-pass"),house); return jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,name); }
    RequestPostProcessor auth(long id,String role,Long house) { var principal=new AuthenticatedUser(id,"test","test",role,house,false); return authentication(UsernamePasswordAuthenticationToken.authenticated(principal,null,List.of(new SimpleGrantedAuthority("ROLE_"+role)))); }
    String payload(String name,String date,String plate) { Map<String,Object> m=new HashMap<>(); m.put("visitorName",name); m.put("visitAt",date); if (plate!=null) m.put("plate",plate); return json.writeValueAsString(m); }
    MvcResult send(RequestPostProcessor who,String body) throws Exception { return mvc.perform(post("/api/v1/resident/visitors").with(who).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body)).andReturn(); }
    MvcResult getAs(RequestPostProcessor who,String path) throws Exception { return mvc.perform(get(path).with(who)).andReturn(); }
    MvcResult purge() throws Exception { return mvc.perform(post("/api/v1/visitors/purge").with(adm).with(csrf())).andReturn(); }
    JsonNode body(MvcResult r) throws Exception { return json.readTree(r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8)); }
    void status(MvcResult r,int status) throws Exception { assertEquals(status,r.getResponse().getStatus(),r.getResponse().getContentAsString()); }
    void code(MvcResult r,int status,String code) throws Exception { status(r,status); assertEquals(code,body(r).get("code").asString()); }
    long insert(long house,long actor,Instant visit,String name,String plate) { var keys=new org.springframework.jdbc.support.GeneratedKeyHolder(); jdbc.update(c->{var p=c.prepareStatement("INSERT INTO visitors(household_id,created_by,visitor_name,visit_at,plate,created_at) VALUES(?,?,?,?,?,?)",java.sql.Statement.RETURN_GENERATED_KEYS); p.setLong(1,house); p.setLong(2,actor); p.setString(3,name); p.setTimestamp(4,Timestamp.from(visit)); p.setString(5,plate); p.setTimestamp(6,Timestamp.from(base)); return p;},keys); return keys.getKey().longValue(); }
    long count(long house) { return jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE household_id=?",Long.class,house); }
    long audits(String action) { return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?,?,?,?) AND action=?",Long.class,a1,a2,b1,admin,accountant,action); }
    String valid() { return payload("Khách "+marker,"2026-12-12T20:30:00+07:00","51a-123.45"); }
    long created(RequestPostProcessor who,String content) throws Exception { var r=send(who,content); status(r,201); return body(r).get("id").asLong(); }
    @Test void qa01_registration() throws Exception {
        var r=send(ra1,payload("  Nguyễn Văn Khách  ","2026-12-12T20:30:00+07:00","51a-123.45")); status(r,201); var b=body(r);
        assertEquals(Set.of("id","householdCode","visitorName","visitAt","plate","createdAt"),b.propertyNames());
        long id=b.get("id").asLong(); assertTrue(id>0); assertEquals(marker+"a",b.get("householdCode").asString()); assertEquals("Nguyễn Văn Khách",b.get("visitorName").asString());
        assertEquals("2026-12-12T13:30:00Z",b.get("visitAt").asString()); assertEquals("51A12345",b.get("plate").asString()); assertEquals(base.toString(),b.get("createdAt").asString());
        var row=jdbc.queryForMap("SELECT * FROM visitors WHERE id=?",id); assertEquals(houseA,((Number)row.get("household_id")).longValue()); assertEquals(a1,((Number)row.get("created_by")).longValue()); assertEquals(Instant.parse("2026-12-12T13:30:00Z"),jdbc.queryForObject("SELECT visit_at FROM visitors WHERE id=?",Timestamp.class,id).toInstant()); assertEquals("51A12345",row.get("plate")); assertEquals(base,jdbc.queryForObject("SELECT created_at FROM visitors WHERE id=?",Timestamp.class,id).toInstant()); assertEquals("2026-12-12 13:30:00.000000",jdbc.queryForObject("SELECT DATE_FORMAT(visit_at, '%Y-%m-%d %H:%i:%s.%f') FROM visitors WHERE id=?",String.class,id)); assertEquals("2026-12-12 00:00:00.000000",jdbc.queryForObject("SELECT DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s.%f') FROM visitors WHERE id=?",String.class,id));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='VISITOR_REGISTERED' AND entity_type='Visitor' AND entity_id=? AND JSON_LENGTH(changes)=1 AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.householdId'))=?",Integer.class,a1,Long.toString(id),Long.toString(houseA)));
    }
    @Test void qa02_noPlate() throws Exception {
        for (String input:List.of(payload("one","2026-12-12T20:30:00+07:00",null),"{\"visitorName\":\"two\",\"visitAt\":\"2026-12-12T20:30:00+07:00\",\"plate\":null}")) {
            var r=send(ra1,input); status(r,201); var b=body(r); assertEquals(Set.of("id","householdCode","visitorName","visitAt","plate","createdAt"),b.propertyNames()); assertTrue(b.get("plate").isNull()); assertNull(jdbc.queryForObject("SELECT plate FROM visitors WHERE id=?",String.class,b.get("id").asLong()));
        }
    }
    List<String> invalidBodies() {
        String date="\"2026-12-20T09:30:00+07:00\"";
        List<String> invalid=new ArrayList<>();
        for (String n:List.of("\"\"","\"   \"","123","null","\""+"a".repeat(101)+"\"")) invalid.add("{\"visitorName\":"+n+",\"visitAt\":"+date+"}");
        invalid.add("{\"visitAt\":"+date+"}");
        for (String t:List.of("\"khong-phai-ngay\"","\"2026-12-20T09:30:00\"","1765000000","null")) invalid.add("{\"visitorName\":\"X\",\"visitAt\":"+t+"}");
        invalid.add("{\"visitorName\":\"X\"}");
        for (String p:List.of("\"\"","\"   \"","\"AB1\"","\""+"A".repeat(16)+"\"","\"51A-123$\"","\"ß1234\"","123")) invalid.add("{\"visitorName\":\"X\",\"visitAt\":"+date+",\"plate\":"+p+"}");
        invalid.add("{\"visitorName\":\"X\",\"visitAt\":"+date+",\"householdId\":999}"); invalid.add("{\"visitorName\":\"X\",\"visitAt\":"+date+",\"status\":\"X\"}"); invalid.add("[]"); invalid.add("");
        return invalid;
    }
    @Test void qa03_invalid() throws Exception {
        String oversized="{\"visitorName\":\"X\",\"visitAt\":\"2026-12-20T09:30:00+07:00\""+" ".repeat(20_000)+"}";
        assertTrue(json.readTree(oversized).isObject()); var large=send(ra1,oversized); code(large,400,"VALIDATION"); assertEquals(0,count(houseA)); assertEquals(0,audits("VISITOR_REGISTERED"));
        for (String s:invalidBodies()) { var r=send(ra1,s); code(r,400,"VALIDATION"); for(String secret:List.of("khong-phai-ngay","51A-123$","ß1234","AB1","a".repeat(101))) assertFalse(r.getResponse().getContentAsString().contains(secret)); if (!s.isEmpty()) { var input=json.readTree(s); if(input.isObject()) for(String key:List.of("visitorName","plate")) { var value=input.get(key); if(value!=null && value.isTextual() && !value.asString().isBlank()) assertFalse(r.getResponse().getContentAsString().contains(value.asString())); } } assertEquals(0,count(houseA)); assertEquals(0,audits("VISITOR_REGISTERED")); }
        var text=mvc.perform(post("/api/v1/resident/visitors").with(ra1).with(csrf()).contentType(MediaType.TEXT_PLAIN).content("x")).andReturn(); code(text,400,"VALIDATION"); assertEquals(0,count(houseA)); assertEquals(0,audits("VISITOR_REGISTERED"));
    }
    @Test void qa04_codePoints() throws Exception {
        String name="😀".repeat(100); var r=send(ra1,payload(name,"2026-12-12T20:30:00+07:00",null)); status(r,201); assertEquals(name,body(r).get("visitorName").asString()); assertEquals(100,jdbc.queryForObject("SELECT CHAR_LENGTH(visitor_name) FROM visitors WHERE id=?",Integer.class,body(r).get("id").asLong()));
        code(send(ra1,payload(name+"😀","2026-12-12T20:30:00+07:00",null)),400,"VALIDATION"); assertEquals(1,count(houseA)); assertEquals(1,audits("VISITOR_REGISTERED")); created(ra1,payload("  "+"a".repeat(100)+"  ","2026-12-12T20:30:00+07:00",null));
    }
    @Test void qa05_timeBounds() throws Exception {
        String[] times={"2026-12-12T00:00:00+07:00","2026-12-11T23:59:59+07:00","2027-01-11T00:00:00Z","2027-01-11T00:00:01Z"};
        for (int i=0;i<times.length;i++) { var r=send(ra1,payload("X",times[i],null)); if (i%2==0) { status(r,201); assertEquals(OffsetDateTime.parse(times[i]).toInstant(),jdbc.queryForObject("SELECT visit_at FROM visitors WHERE id=?",Timestamp.class,body(r).get("id").asLong()).toInstant()); } else code(r,400,"VALIDATION"); }
        assertEquals(2,count(houseA)); assertEquals(2,audits("VISITOR_REGISTERED"));
    }
    @Test void qa06_dailyLimit() throws Exception {
        for(int i=0;i<9;i++) insert(houseA,a1,Instant.parse("2026-12-15T00:00:00Z"),"X",null);
        created(ra1,payload("X","2026-12-15T09:00:00+07:00",null)); code(send(ra1,payload("X","2026-12-15T23:59:59+07:00",null)),409,"VISITOR_LIMIT_EXCEEDED"); assertEquals(10,count(houseA)); assertEquals(1,audits("VISITOR_REGISTERED"));
        created(ra1,payload("X","2026-12-16T00:00:00+07:00",null)); created(rb1,payload("X","2026-12-15T09:00:00+07:00",null));
        long near=created(ra1,payload("X","2026-12-14T23:59:59.999999999+07:00",null)); assertEquals("2026-12-14 16:59:59.999999",jdbc.queryForObject("SELECT DATE_FORMAT(visit_at, '%Y-%m-%d %H:%i:%s.%f') FROM visitors WHERE id=?",String.class,near));
    }
    @Test void qa07_concurrentLimit() throws Exception {
        ExecutorService pool=Executors.newFixedThreadPool(2);
        try { for(int round=0;round<5;round++) { jdbc.update("DELETE FROM visitors WHERE household_id=?",houseA); for(int i=0;i<9;i++) insert(houseA,a1,Instant.parse("2026-12-15T00:00:00Z"),"X",null);
            CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
            Callable<MvcResult> first=()->{ready.countDown(); assertTrue(start.await(20,TimeUnit.SECONDS),"start latch timed out"); return send(ra1,payload("X","2026-12-15T09:00:00+07:00",null));};
            Callable<MvcResult> second=()->{ready.countDown(); assertTrue(start.await(20,TimeUnit.SECONDS),"start latch timed out"); return send(ra2,payload("X","2026-12-15T09:00:00+07:00",null));};
            var f=pool.submit(first); var g=pool.submit(second); assertTrue(ready.await(20,TimeUnit.SECONDS),"ready latch timed out"); start.countDown(); var x=f.get(20,TimeUnit.SECONDS); var y=g.get(20,TimeUnit.SECONDS); assertEquals(Set.of(201,409),Set.of(x.getResponse().getStatus(),y.getResponse().getStatus())); code(x.getResponse().getStatus()==409?x:y,409,"VISITOR_LIMIT_EXCEEDED"); assertEquals(10,count(houseA));
        } } finally { pool.shutdownNow(); }
    }
    @Test void qa08_inactive() throws Exception {
        long id=insert(houseA,a1,base,"old",null); jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",houseA);
        code(send(ra1,valid()),409,"HOUSEHOLD_INACTIVE"); code(send(ra1,payload("","2026-12-12T20:30:00+07:00",null)),400,"VALIDATION"); assertEquals(1,count(houseA)); assertEquals(0,audits("VISITOR_REGISTERED")); var r=getAs(ra1,"/api/v1/resident/visitors"); status(r,200); assertEquals(id,body(r).get("content").get(0).get("id").asLong());
    }
    @Test void qa09_lockedStatus() throws Exception {
        var entered=new CountDownLatch(1);
        doAnswer(inv->{ entered.countDown(); return inv.callRealMethod(); }).when(store).lockHousehold(houseA);
        var pool=Executors.newSingleThreadExecutor();
        try (var c=dataSource.getConnection()) {
            c.setAutoCommit(false);
            try(var lock=c.prepareStatement("SELECT status FROM households WHERE id=? FOR UPDATE")) { lock.setLong(1,houseA); lock.executeQuery().close(); }
            var result=pool.submit(()->send(ra1,valid())); assertTrue(entered.await(20,TimeUnit.SECONDS),"household lock was not entered");
            long deadline=System.nanoTime()+java.util.concurrent.TimeUnit.SECONDS.toNanos(10); String waitState=null;
            while (System.nanoTime()<deadline && !result.isDone()) { var states=jdbc.queryForList("SELECT STATE FROM information_schema.PROCESSLIST WHERE ID<>CONNECTION_ID() AND INFO LIKE 'SELECT status FROM households WHERE id=% FOR UPDATE'",String.class); if (!states.isEmpty()) { waitState=states.get(0); break; } java.util.concurrent.locks.LockSupport.parkNanos(java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(20)); }
            assertNotNull(waitState,"POST did not reach the household lock query"); System.out.println("QA09 lock query state: "+waitState); assertTrue(Set.of("statistics","updating").contains(waitState),waitState); assertFalse(result.isDone());
            try(var update=c.prepareStatement("UPDATE households SET status='INACTIVE' WHERE id=?")) { update.setLong(1,houseA); update.executeUpdate(); }
            c.commit(); code(result.get(20,TimeUnit.SECONDS),409,"HOUSEHOLD_INACTIVE"); assertEquals(0,count(houseA));
        } finally { pool.shutdownNow(); reset(store); }
    }
    void denied(MvcResult r,int expected) throws Exception {
        status(r,expected); assertFalse(r.getResponse().getContentAsString().contains("secret-"+marker)); assertFalse(r.getResponse().getContentAsString().contains("51A12345")); assertEquals(1,count(houseA)); assertEquals(0,count(houseB)); assertEquals(0,audits("VISITOR_REGISTERED")); assertEquals(0,audits("VISITOR_PURGED"));
    }
    @Test void qa10_roles() throws Exception {
        insert(houseA,a1,base,"secret-"+marker,"51A12345");
        denied(mvc.perform(post("/api/v1/resident/visitors").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(valid())).andReturn(),401);
        denied(send(adm,valid()),403); denied(send(acc,valid()),403);
        denied(mvc.perform(post("/api/v1/resident/visitors").with(ra1).contentType(MediaType.APPLICATION_JSON).content(valid())).andReturn(),403);
        long orphan=user("orphan","RESIDENT",null); var noHouse=send(auth(orphan,"RESIDENT",null),valid()); denied(noHouse,403); assertEquals("HOUSEHOLD_REQUIRED",body(noHouse).get("code").asString());
        for(String path:List.of("/api/v1/resident/visitors","/api/v1/visitors")) { denied(mvc.perform(get(path)).andReturn(),401); for(var who:path.contains("resident")?List.of(adm,acc):List.of(ra1,acc)) denied(getAs(who,path),403); }
        denied(mvc.perform(post("/api/v1/visitors/purge").with(csrf())).andReturn(),401);
        for(var who:List.of(ra1,acc)) denied(mvc.perform(post("/api/v1/visitors/purge").with(who).with(csrf())).andReturn(),403);
        denied(mvc.perform(post("/api/v1/visitors/purge").with(adm)).andReturn(),403);
    }
    @Test void qa11_householdList() throws Exception {
        long v1=created(ra1,payload("one"+marker,"2026-12-12T10:00:00+07:00","51A12345")); long v2=created(ra2,payload("two"+marker,"2026-12-12T11:00:00+07:00","51A12346")); long v3=created(rb1,payload("three"+marker,"2026-12-12T12:00:00+07:00",null));
        insert(houseA,a1,base.minus(Duration.ofDays(30)),"expired",null); long recent=insert(houseA,a1,base.minus(Duration.ofDays(30)).plusSeconds(1),"recent",null);
        var r=getAs(ra2,"/api/v1/resident/visitors"); status(r,200); assertTrue(r.getResponse().getHeader("Cache-Control").contains("no-store")); var b=body(r); assertEquals(3,b.get("totalElements").asInt()); assertEquals(0,b.get("page").asInt()); assertEquals(20,b.get("size").asInt()); assertEquals(1,b.get("totalPages").asInt()); assertEquals(List.of(v2,v1,recent),java.util.stream.Stream.of(b.get("content").get(0),b.get("content").get(1),b.get("content").get(2)).map(n->n.get("id").asLong()).toList());
        var other=getAs(rb1,"/api/v1/resident/visitors"); status(other,200); assertEquals(1,body(other).get("totalElements").asInt()); assertEquals(v3,body(other).get("content").get(0).get("id").asLong()); assertFalse(other.getResponse().getContentAsString().contains("one"+marker)); assertFalse(other.getResponse().getContentAsString().contains("51A12345")); assertFalse(other.getResponse().getContentAsString().contains("two"+marker)); assertFalse(other.getResponse().getContentAsString().contains("51A12346"));
        var paged=getAs(ra1,"/api/v1/resident/visitors?size=1"); status(paged,200); assertEquals(1,body(paged).get("content").size()); assertEquals(3,body(paged).get("totalPages").asInt());
        for(String q:List.of("householdId=1","size=0","size=101","page=-1","page=abc")) code(getAs(ra1,"/api/v1/resident/visitors?"+q),400,"INVALID_FILTER");
        long tie1=insert(houseA,a1,base.plusSeconds(3600),"tie1",null), tie2=insert(houseA,a1,base.plusSeconds(3600),"tie2",null); var tied=body(getAs(ra1,"/api/v1/resident/visitors")).get("content"); assertEquals(tie2,tied.get(2).get("id").asLong()); assertEquals(tie1,tied.get(3).get("id").asLong());
    }
    @Test void qa14_auditRollback() throws Exception {
        var target=org.springframework.test.util.AopTestUtils.<AuditService>getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("audit failure")).when(target).record(eq(a1),eq("VISITOR_REGISTERED"),eq("Visitor"),anyString(),anyMap()); status(send(ra1,valid()),500); assertEquals(0,count(houseA)); reset(target); created(ra1,valid());
        long old=insert(houseA,a1,base.minus(Duration.ofDays(31)),"old",null); doThrow(new IllegalStateException("audit failure")).when(target).record(eq(admin),eq("VISITOR_PURGED"),eq("Visitor"),isNull(),anyMap()); status(purge(),500); assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE id=?",Integer.class,old)); reset(target); status(purge(),200); assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE id=?",Integer.class,old));
    }
    @Test void qa18_duplicates() throws Exception {
        String content=payload("X","2026-12-12T20:30:00+07:00","51A00001"); long one=created(ra1,content); var r=mvc.perform(post("/api/v1/resident/visitors").with(ra1).with(csrf()).contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key","test").content(content)).andReturn(); status(r,201); assertNotEquals(one,body(r).get("id").asLong()); assertEquals(2,count(houseA)); var repeat=mvc.perform(post("/api/v1/resident/visitors").with(ra1).with(csrf()).contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key","test").content(content)).andReturn(); status(repeat,201); assertNotEquals(body(r).get("id").asLong(),body(repeat).get("id").asLong()); jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR','51A00001','ACTIVE',?,NOW(6))",houseB,admin); created(ra1,content); created(rb1,content);
    }
    @Test void qa15_purgeBoundary() throws Exception {
        jdbc.update("INSERT INTO feedback(household_id,created_by,description,status,created_at) VALUES(?,?,'control','NEW',NOW(6))",houseA,a1);
        jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,idempotency_key,request_fingerprint,created_by,created_at) VALUES('t','b',0,'ALL',?,?,?,NOW(6))",UUID.randomUUID().toString(),"f".repeat(64),admin);
        var feedbackBefore=jdbc.queryForList("SELECT * FROM feedback WHERE created_by=?",a1); var notificationBefore=jdbc.queryForList("SELECT * FROM notifications WHERE created_by=?",admin);
        Instant cutoff=base.minus(Duration.ofDays(30)); long one=insert(houseA,a1,cutoff.minusSeconds(1),"one",null), two=insert(houseB,b1,cutoff,"two",null), three=insert(houseA,a1,cutoff.plusSeconds(1),"three",null), four=insert(houseB,b1,base.plusSeconds(1),"four",null);
        var r=purge(); status(r,200); assertEquals(Set.of("deleted"),body(r).propertyNames()); assertEquals(2,body(r).get("deleted").asInt());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE id IN (?,?)",Integer.class,one,two)); assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE id IN (?,?)",Integer.class,three,four)); assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM feedback WHERE created_by=? AND description='control'",Integer.class,a1)); assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE created_by=?",Integer.class,admin)); assertEquals(feedbackBefore,jdbc.queryForList("SELECT * FROM feedback WHERE created_by=?",a1)); assertEquals(notificationBefore,jdbc.queryForList("SELECT * FROM notifications WHERE created_by=?",admin));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='VISITOR_PURGED' AND entity_type='Visitor' AND entity_id IS NULL AND JSON_LENGTH(changes)=1 AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.deleted'))='2'",Integer.class,admin));
        var second=purge(); status(second,200); assertEquals(0,body(second).get("deleted").asInt()); assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='VISITOR_PURGED' AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.deleted'))='0'",Integer.class,admin));
        var list=getAs(adm,"/api/v1/visitors"); status(list,200); assertEquals(2,body(list).get("totalElements").asInt()); assertEquals(Set.of(three,four),java.util.stream.Stream.of(body(list).get("content").get(0),body(list).get("content").get(1)).map(n->n.get("id").asLong()).collect(java.util.stream.Collectors.toSet()));
        when(clock.instant()).thenReturn(base.plusNanos(500)); long precise=insert(houseA,a1,cutoff.plusNanos(1000),"precise",null); status(purge(),200); assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE id=?",Integer.class,precise)); assertEquals(3,body(getAs(adm,"/api/v1/visitors")).get("totalElements").asInt());
    }
    void constraint(int error,String name,org.junit.jupiter.api.function.Executable action) {
        Throwable failure=assertThrows(org.springframework.dao.DataAccessException.class,action);
        while (failure!=null && !(failure instanceof java.sql.SQLException)) failure=failure.getCause();
        assertNotNull(failure); var sql=(java.sql.SQLException)failure; assertEquals(error,sql.getErrorCode()); assertTrue(sql.getMessage().contains(name),sql.getMessage());
    }
    @Test void qa16_schema() {
        assertEquals("21",jdbc.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class));
        var columns=jdbc.queryForList("SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='visitors' ORDER BY ORDINAL_POSITION");
        assertEquals(List.of("id","household_id","created_by","visitor_name","visit_at","plate","created_at"),columns.stream().map(c->c.get("COLUMN_NAME")).toList());
        assertEquals(List.of("bigint","bigint","bigint","varchar(100)","datetime(6)","varchar(20)","datetime(6)"),columns.stream().map(c->c.get("COLUMN_TYPE")).toList()); assertEquals(List.of("NO","NO","NO","NO","NO","YES","NO"),columns.stream().map(c->c.get("IS_NULLABLE")).toList()); assertEquals("utf8mb4_0900_as_cs",columns.get(5).get("COLLATION_NAME"));
        constraint(3819,"ck_visitor_name",()->insert(houseA,a1,base,"",null)); constraint(1406,"visitor_name",()->insert(houseA,a1,base,"x".repeat(101),null));
        constraint(1452,"fk_visitor_household",()->insert(Long.MAX_VALUE,a1,base,"x",null)); constraint(1452,"fk_visitor_creator",()->insert(houseA,Long.MAX_VALUE,base,"x",null)); insert(houseA,a1,base,"x","51A12345"); insert(houseA,a1,base,"x","51A12345"); assertEquals(2,count(houseA));
    }
    String loginCookie(java.net.http.HttpClient client,String root,String suffix) throws Exception {
        var first=client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(root+"/api/v1/auth/csrf")).GET().build(),java.net.http.HttpResponse.BodyHandlers.ofString()); assertEquals(200,first.statusCode());
        String cookie=first.headers().firstValue("Set-Cookie").orElseThrow().split(";",2)[0], token=json.readTree(first.body()).get("token").asString();
        var login=client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(root+"/api/v1/auth/login")).header("Cookie",cookie).header("X-CSRF-TOKEN",token).header("Content-Type","application/json").POST(java.net.http.HttpRequest.BodyPublishers.ofString("{\"username\":\""+marker+suffix+"\",\"password\":\"test-only-pass\"}")).build(),java.net.http.HttpResponse.BodyHandlers.ofString()); assertEquals(200,login.statusCode()); return login.headers().firstValue("Set-Cookie").orElseThrow().split(";",2)[0];
    }
    java.net.http.HttpResponse<String> httpGet(java.net.http.HttpClient client,String root,String cookie,String path) throws Exception {
        return client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(root+path)).header("Cookie",cookie).GET().build(),java.net.http.HttpResponse.BodyHandlers.ofString());
    }
    @Test void qa12_adminAndEncodedPaths() throws Exception {
        long one=created(ra1,payload("one"+marker,"2026-12-12T10:00:00+07:00","51A12345")), two=created(ra2,payload("two"+marker,"2026-12-12T11:00:00+07:00",null)), three=created(rb1,payload("three"+marker,"2026-12-12T12:00:00+07:00",null));
        var all=getAs(adm,"/api/v1/visitors"); status(all,200); var rows=body(all).get("content"); assertEquals(3,rows.size()); assertEquals(Set.of(one,two,three),java.util.stream.Stream.of(rows.get(0),rows.get(1),rows.get(2)).map(n->n.get("id").asLong()).collect(java.util.stream.Collectors.toSet()));
        for(var row:rows) { assertEquals(Set.of("id","householdCode","visitorName","visitAt","plate","createdAt"),row.propertyNames()); long id=row.get("id").asLong(); assertTrue(Set.of(one,two,three).contains(id)); assertEquals(marker+(id==three?"b":"a"),row.get("householdCode").asString()); }
        var client=java.net.http.HttpClient.newHttpClient(); String root="http://127.0.0.1:"+port, cookie=loginCookie(client,root,"b1");
        var normal=httpGet(client,root,cookie,"/api/v1/resident/visitors"); var encoded=httpGet(client,root,cookie,"/api/v1/%72esident/visitors"); assertEquals(200,normal.statusCode()); assertEquals(200,encoded.statusCode()); assertEquals(json.readTree(normal.body()),json.readTree(encoded.body())); assertEquals(1,json.readTree(encoded.body()).get("content").size()); assertEquals(three,json.readTree(encoded.body()).get("content").get(0).get("id").asLong());
        var forbidden=httpGet(client,root,cookie,"/api/v1/%76isitors"); assertEquals(403,forbidden.statusCode()); assertFalse(forbidden.body().contains("one"+marker)); assertFalse(forbidden.body().contains("two"+marker)); assertFalse(forbidden.body().contains("51A12345"));
    }
    @Test void qa13_privateData(org.springframework.boot.test.system.CapturedOutput output) throws Exception {
        String name="private"+marker, plate="51a-123.45";
        var ok=send(ra1,payload(name,"2026-12-12T20:30:00+07:00",plate)); status(ok,201);
        for (String invalid:invalidBodies()) { var r=send(ra1,invalid); code(r,400,"VALIDATION"); assertFalse(r.getResponse().getContentAsString().contains(name)); assertFalse(r.getResponse().getContentAsString().contains("51A-123$")); }
        var plain=mvc.perform(post("/api/v1/resident/visitors").with(ra1).with(csrf()).contentType(MediaType.TEXT_PLAIN).content("x")).andReturn(); code(plain,400,"VALIDATION");
        var bad=send(ra1,payload(name,"2026-12-12T20:30:00+07:00","51A-123$")); code(bad,400,"VALIDATION");
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",houseA); var inactive=send(ra1,payload(name,"2026-12-12T20:30:00+07:00",plate)); code(inactive,409,"HOUSEHOLD_INACTIVE"); jdbc.update("UPDATE households SET status='ACTIVE' WHERE id=?",houseA);
        for(int i=0;i<9;i++) insert(houseA,a1,Instant.parse("2026-12-12T13:30:00Z"),"x",null); var limit=send(ra1,payload(name,"2026-12-12T20:30:00+07:00",plate)); code(limit,409,"VISITOR_LIMIT_EXCEEDED"); status(purge(),200);
        for(String value:List.of(name,plate,"51A12345","51A-123$","ß1234")) { assertFalse(output.toString().contains(value)); for(var r:List.of(bad,inactive,limit)) assertFalse(r.getResponse().getContentAsString().contains(value)); for(String changes:jdbc.queryForList("SELECT changes FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)",String.class,a1,a2,b1,admin,accountant)) assertFalse(changes.contains(value)); }
        var target=org.springframework.test.util.AopTestUtils.<AuditService>getUltimateTargetObject(audit);
        verify(target).record(eq(a1),eq("VISITOR_REGISTERED"),eq("Visitor"),anyString(),eq(Map.of("householdId",Long.toString(houseA))));
        verify(target).record(eq(admin),eq("VISITOR_PURGED"),eq("Visitor"),isNull(),eq(Map.of("deleted","0"))); verifyNoMoreInteractions(target);
    }
    @Test void qa17_upgradeFrom20() throws Exception {
        String schema="qa_vis_"+UUID.randomUUID().toString().replace("-","");
        try (AutoCloseable drop=()->jdbc.execute("DROP DATABASE IF EXISTS "+schema)) {
            org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).createSchemas(true).target("20").load().migrate();
            try(var c=dataSource.getConnection()) { String original=c.getCatalog(); c.setCatalog(schema); try {
                var old=new JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(c,true));
                old.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES('old','old',50,'ACTIVE',NOW(6),NOW(6))");
                old.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),'old','test','test','ACTIVE',(SELECT id FROM households LIMIT 1),NOW(6),NOW(6))");
                old.update("INSERT INTO feedback(household_id,created_by,description,status,created_at) VALUES((SELECT id FROM households LIMIT 1),(SELECT id FROM users LIMIT 1),'d','NEW',NOW(6))");
                old.update("INSERT INTO notifications(title,body,urgent,target_type,idempotency_key,request_fingerprint,created_by,created_at) VALUES('t','b',0,'ALL',?,?,(SELECT id FROM users LIMIT 1),NOW(6))",UUID.randomUUID().toString(),"f".repeat(64));
                var feedback=old.queryForList("SELECT * FROM feedback"); var notifications=old.queryForList("SELECT * FROM notifications");
                org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).load().migrate();
                assertEquals("21",old.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class)); assertEquals(feedback,old.queryForList("SELECT * FROM feedback")); assertEquals(notifications,old.queryForList("SELECT * FROM notifications")); assertEquals(0,old.queryForObject("SELECT COUNT(*) FROM visitors",Integer.class));
                old.update("INSERT INTO visitors(household_id,created_by,visitor_name,visit_at,created_at) VALUES((SELECT id FROM households LIMIT 1),(SELECT id FROM users LIMIT 1),'x',NOW(6),NOW(6))"); assertEquals(1,old.queryForObject("SELECT COUNT(*) FROM visitors",Integer.class));
            } finally { c.setCatalog(original); } }
        } catch (Exception failure) {
            for(Throwable cause=failure;cause!=null;cause=cause.getCause()) if(cause instanceof java.sql.SQLException sql && (sql.getErrorCode()==1044 || sql.getErrorCode()==1142)) Assumptions.abort("BLOCKED qa17: MySQL lacks CREATE DATABASE privilege");
            throw failure;
        }
    }
    @Test void qa19_schemaVersion() { assertEquals("21",jdbc.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class)); }
    @Test void qa20_residentWithoutHouseholdCannotList() throws Exception {
        insert(houseA,a1,base,"secret-"+marker,"51A12345");
        long orphan=user("orphan","RESIDENT",null); var response=getAs(auth(orphan,"RESIDENT",null),"/api/v1/resident/visitors");
        code(response,403,"HOUSEHOLD_REQUIRED"); assertFalse(response.getResponse().getContentAsString().contains("secret-"+marker)); assertFalse(response.getResponse().getContentAsString().contains("51A12345"));
    }
    @Test void qa21_adminHidesExpiredBeforePurge() throws Exception {
        long expired=insert(houseA,a1,base.minus(Duration.ofDays(30)).minusSeconds(1),"expired-"+marker,null);
        long recent=insert(houseA,a1,base,"recent-"+marker,null);
        for (int pass=0;pass<2;pass++) {
            boolean found=false; int totalPages=1;
            for (int page=0;page<totalPages;page++) {
                var response=getAs(adm,"/api/v1/visitors?page="+page+"&size=100"); status(response,200); var result=body(response); totalPages=result.get("totalPages").asInt();
                for (var row:result.get("content")) { long id=row.get("id").asLong(); assertNotEquals(expired,id); if (id==recent) { found=true; assertEquals(marker+"a",row.get("householdCode").asString()); } }
                assertFalse(response.getResponse().getContentAsString().contains("expired-"+marker));
            }
            assertTrue(found,"current visitor missing on pass "+pass);
            if (pass==0) { var cleaned=purge(); status(cleaned,200); assertTrue(body(cleaned).get("deleted").asInt()>=1); assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM visitors WHERE id=?",Integer.class,expired)); }
        }
    }
    @Test void qa22_pageOffset() throws Exception {
        long oldest=insert(houseA,a1,base.plusSeconds(1),"oldest",null), middle=insert(houseA,a1,base.plusSeconds(2),"middle",null), newest=insert(houseA,a1,base.plusSeconds(3),"newest",null);
        var first=getAs(ra1,"/api/v1/resident/visitors?page=0&size=2"); status(first,200); var firstBody=body(first); assertEquals(2,firstBody.get("content").size()); assertEquals(newest,firstBody.get("content").get(0).get("id").asLong()); assertEquals(middle,firstBody.get("content").get(1).get("id").asLong());
        var page=getAs(ra1,"/api/v1/resident/visitors?page=1&size=2"); status(page,200); var result=body(page); assertEquals(1,result.get("content").size()); assertEquals(oldest,result.get("content").get(0).get("id").asLong()); assertEquals(1,result.get("page").asInt()); assertEquals(3,result.get("totalElements").asInt()); assertEquals(2,result.get("totalPages").asInt());
        var beyond=getAs(ra1,"/api/v1/resident/visitors?page=2&size=2"); status(beyond,200); assertEquals(0,body(beyond).get("content").size()); assertEquals(3,body(beyond).get("totalElements").asInt());
    }
    @Test void qa23_bodySizeBoundary() throws Exception {
        String prefix="{\"visitorName\":\"X\",\"visitAt\":\"2026-12-20T09:30:00+07:00\"";
        String exact=prefix+" ".repeat(16_384-prefix.getBytes(java.nio.charset.StandardCharsets.UTF_8).length-1)+"}";
        String over=exact.substring(0,exact.length()-1)+" }";
        assertEquals(16_384,exact.getBytes(java.nio.charset.StandardCharsets.UTF_8).length); assertEquals(16_385,over.getBytes(java.nio.charset.StandardCharsets.UTF_8).length); assertTrue(json.readTree(exact).isObject()); assertTrue(json.readTree(over).isObject());
        status(send(ra1,exact),201); assertEquals(1,count(houseA)); assertEquals(1,audits("VISITOR_REGISTERED"));
        code(send(ra1,over),400,"VALIDATION"); assertEquals(1,count(houseA)); assertEquals(1,audits("VISITOR_REGISTERED"));
    }
}
