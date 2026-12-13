package vn.edu.se10.bluemoon.fund;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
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
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties="app.reminder.enabled=false")
@AutoConfigureMockMvc
class FundIT {
    static final Instant NOW=Instant.parse("2026-12-12T00:00:00Z");
    static final Set<String> FUND_KEYS=Set.of("id","name","status","openingBalance","startDate","balance","negative","reason","createdAt","decidedAt");
    static final Set<String> ENTRY_KEYS=Set.of("id","fundId","type","amount","entryDate","category","voucherNo","description","lateReason","status","version","reason","createdAt","decidedAt","cancelledAt");
    @org.springframework.boot.test.web.server.LocalServerPort int port;
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired javax.sql.DataSource dataSource;
    @MockitoBean Clock clock;
    @MockitoSpyBean AuditService audit;
    final JsonMapper json=JsonMapper.builder().build();
    String marker;
    long acc1,acc2,adm1,adm2,res;
    RequestPostProcessor a1,a2,d1,d2,r;
    @BeforeEach void setup() {
        when(clock.instant()).thenReturn(NOW); when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        marker="fnd"+UUID.randomUUID().toString().replace("-", "").substring(0,16);
        acc1=user("a1","ACCOUNTANT"); acc2=user("a2","ACCOUNTANT"); adm1=user("d1","ADMIN"); adm2=user("d2","ADMIN"); res=user("r","RESIDENT");
        a1=auth(acc1,"ACCOUNTANT"); a2=auth(acc2,"ACCOUNTANT"); d1=auth(adm1,"ADMIN"); d2=auth(adm2,"ADMIN"); r=auth(res,"RESIDENT");
    }
    @AfterEach void cleanup() {
        reset(audit);
        jdbc.update("DELETE FROM fund_entries WHERE fund_id IN (SELECT id FROM funds WHERE created_by IN (?,?,?))",acc1,acc2,res);
        jdbc.update("DELETE FROM funds WHERE created_by IN (?,?,?)",acc1,acc2,res);
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)",acc1,acc2,adm1,adm2,res);
        jdbc.update("DELETE FROM SPRING_SESSION WHERE PRINCIPAL_NAME LIKE ?",marker+"%");
        jdbc.update("DELETE FROM users WHERE username LIKE ?",marker+"%");
        jdbc.update("DELETE FROM households WHERE household_code=?",marker);
    }
    long user(String suffix,String role) {
        String name=marker+suffix;
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code=?),?,?,'test','ACTIVE',NOW(6),NOW(6))",role,name,encoder.encode("test-only-pass"));
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,name);
    }
    RequestPostProcessor auth(long id,String role) {
        return authentication(UsernamePasswordAuthenticationToken.authenticated(new AuthenticatedUser(id,"test","test",role,null,false),null,List.of(new SimpleGrantedAuthority("ROLE_"+role))));
    }
    MvcResult post(RequestPostProcessor who,String path,String data) throws Exception {
        var req=org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path).with(who).with(csrf());
        if(data!=null) req.contentType(MediaType.APPLICATION_JSON).content(data);
        return mvc.perform(req).andReturn();
    }
    MvcResult put(RequestPostProcessor who,String path,String data) throws Exception { return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path).with(who).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(data)).andReturn(); }
    MvcResult delete(RequestPostProcessor who,String path) throws Exception { return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(path).with(who).with(csrf())).andReturn(); }
    MvcResult get(RequestPostProcessor who,String path) throws Exception { return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path).with(who)).andReturn(); }
    JsonNode body(MvcResult result) throws Exception { return json.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8)); }
    void status(MvcResult result,int expected) throws Exception { assertEquals(expected,result.getResponse().getStatus(),result.getResponse().getContentAsString()); }
    void code(MvcResult result,int expected,String code) throws Exception { status(result,expected); assertEquals(code,body(result).get("code").asString()); }
    String fundBody(String name,String amount,String date) { return json.writeValueAsString(Map.of("name",name,"openingBalance",amount,"startDate",date)); }
    String entryBody(String type,String amount,String date,String category,String voucher,String description,String late) {
        Map<String,Object> m=new LinkedHashMap<>(); m.put("type",type); m.put("amount",amount); m.put("entryDate",date); if(category!=null)m.put("category",category); m.put("voucherNo",voucher); m.put("description",description); if(late!=null)m.put("lateReason",late); return json.writeValueAsString(m);
    }
    String expense() { return entryBody("EXPENSE","300000","2026-12-10","Sửa chữa","PC-01","Mô tả "+marker,"Nhập bù "+marker); }
    MvcResult createFund(String name,String amount) throws Exception { return post(a1,"/api/v1/funds",fundBody(name,amount,"2026-11-01")); }
    long pendingFund() throws Exception { MvcResult v=createFund(marker,"1000000"); status(v,201); return body(v).get("id").asLong(); }
    long approvedFund() throws Exception { long id=pendingFund(); status(post(d1,"/api/v1/funds/"+id+"/approve",null),200); return id; }
    MvcResult createEntry(long f,String payload) throws Exception { return post(a1,"/api/v1/funds/"+f+"/entries",payload); }
    long entry(long f,String payload) throws Exception { MvcResult v=createEntry(f,payload); status(v,201); return body(v).get("id").asLong(); }
    MvcResult approve(long id,int version) throws Exception { return post(d1,"/api/v1/fund-entries/"+id+"/approve","{\"version\":"+version+"}"); }
    MvcResult reject(long id,int version) throws Exception { return post(d1,"/api/v1/fund-entries/"+id+"/reject","{\"version\":"+version+",\"reason\":\"Sai\"}"); }
    MvcResult cancel(long id) throws Exception { return post(d1,"/api/v1/fund-entries/"+id+"/cancel","{\"reason\":\"Sai\"}"); }
    JsonNode findFund(long id) throws Exception { for(JsonNode f:body(get(a1,"/api/v1/funds"))) if(f.get("id").asLong()==id)return f; throw new AssertionError("missing fund"); }
    long audits(String action) { return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?,?,?) AND action=?",Long.class,acc1,acc2,adm1,adm2,action); }
    long allAudits() { return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)",Long.class,acc1,acc2,adm1,adm2,res); }
    @Test void qa01_createFund() throws Exception {
        var created=createFund("  Quỹ "+marker+"  ","1000000"); status(created,201); var f=body(created); assertEquals(FUND_KEYS,f.propertyNames()); assertEquals("Quỹ "+marker,f.get("name").asString()); assertEquals("PENDING",f.get("status").asString()); assertTrue(f.get("balance").isNull()); assertFalse(f.get("negative").asBoolean());
        code(createFund("quỹ "+marker.toUpperCase(),"0"),409,"FUND_NAME_EXISTS"); status(createFund("Quy "+marker,"0"),201); status(createFund("😀".repeat(100),"0"),201);
        String changes=jdbc.queryForObject("SELECT changes FROM audit_log WHERE actor_user_id=? AND action='FUND_CREATED' ORDER BY id LIMIT 1",String.class,acc1); assertEquals(json.readTree("{\"amount\":\"1000000\"}"),json.readTree(changes));
    }
    @Test void qa02_invalidFund() throws Exception {
        for(String amount:List.of("-1","1.5","1e3","007"," 5","9999999999999999999")) code(createFund(marker,amount),400,"VALIDATION");
        for(String date:List.of("2026-12-13","2026-13-01","2026/11/01")) code(post(a1,"/api/v1/funds",fundBody(marker,"0",date)),400,"VALIDATION");
        for(String name:List.of("","   ","a".repeat(101))) code(createFund(name,"0"),400,"VALIDATION");
        for(String data:List.of("{}","[]","{\"name\":\"x\",\"openingBalance\":1,\"startDate\":\"2026-12-12\"}","{\"name\":\"x\",\"openingBalance\":\"0\",\"startDate\":\"2026-12-12\",\"extra\":1}","")) code(post(a1,"/api/v1/funds",data),400,"VALIDATION");
        for(String key:List.of("name","openingBalance","startDate")) { var m=new LinkedHashMap<String,Object>(); m.put("name",marker); m.put("openingBalance","0"); m.put("startDate","2026-12-12"); m.remove(key); code(post(a1,"/api/v1/funds",json.writeValueAsString(m)),400,"VALIDATION"); }
        String valid=fundBody(marker,"0","2026-12-12");
        code(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/funds").with(a1).with(csrf()).contentType(MediaType.TEXT_PLAIN).content(valid)).andReturn(),400,"VALIDATION");
        code(post(a1,"/api/v1/funds",valid+" ".repeat(16385-valid.getBytes(StandardCharsets.UTF_8).length)),400,"VALIDATION");
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM funds WHERE created_by=?",Integer.class,acc1)); assertEquals(0,audits("FUND_CREATED"));
        status(post(a1,"/api/v1/funds",fundBody(marker,"999999999999999999","2026-12-12")),201);
    }
    @Test void qa03_fundDecisions() throws Exception {
        long f=pendingFund(); code(createEntry(f,expense()),409,"FUND_NOT_APPROVED"); var approved=post(d1,"/api/v1/funds/"+f+"/approve",null); status(approved,200); assertEquals("APPROVED",body(approved).get("status").asString()); assertTrue(body(approved).get("reason").isNull()); assertEquals("1000000",body(approved).get("balance").asString()); assertEquals(NOW.toString(),body(approved).get("decidedAt").asString()); code(post(d1,"/api/v1/funds/"+f+"/approve",null),409,"FUND_NOT_PENDING");
        long g=body(createFund(marker+"x","0")).get("id").asLong(); code(post(d1,"/api/v1/funds/"+g+"/reject","{\"reason\":\" \"}"),400,"VALIDATION"); code(post(d1,"/api/v1/funds/"+g+"/reject",json.writeValueAsString(Map.of("reason","a".repeat(256)))),400,"VALIDATION"); var rejectedFund=post(d1,"/api/v1/funds/"+g+"/reject","{\"reason\":\"Sai\"}"); status(rejectedFund,200); assertEquals("REJECTED",body(rejectedFund).get("status").asString()); assertEquals("Sai",body(rejectedFund).get("reason").asString()); assertEquals(NOW.toString(),body(rejectedFund).get("decidedAt").asString()); assertTrue(body(rejectedFund).get("balance").isNull()); code(post(d1,"/api/v1/funds/"+g+"/approve",null),409,"FUND_NOT_PENDING"); code(createEntry(g,expense()),409,"FUND_NOT_APPROVED"); status(createFund(marker+"x","0"),201); code(post(d1,"/api/v1/funds/"+Long.MAX_VALUE+"/approve",null),404,"FUND_NOT_FOUND");
    }
    @Test void qa04_createEntry() throws Exception {
        long f=approvedFund(); var result=createEntry(f,expense()); status(result,201); var e=body(result); assertEquals(ENTRY_KEYS,e.propertyNames()); assertEquals("PENDING",e.get("status").asString()); assertEquals(f,e.get("fundId").asLong()); assertEquals("EXPENSE",e.get("type").asString()); assertEquals("300000",e.get("amount").asString()); assertEquals("2026-12-10",e.get("entryDate").asString()); assertEquals("Sửa chữa",e.get("category").asString()); assertEquals("PC-01",e.get("voucherNo").asString()); assertEquals("Mô tả "+marker,e.get("description").asString()); assertEquals("Nhập bù "+marker,e.get("lateReason").asString()); assertEquals(0,e.get("version").asInt()); assertEquals("1000000",findFund(f).get("balance").asString());
        long income=entry(f,entryBody("INCOME","2","2026-12-12",null,"V","D",null)); assertTrue(body(get(a1,"/api/v1/funds/"+f+"/entries")).get("content").get(0).get("category").isNull()); long second=entry(f,expense()); assertNotEquals(e.get("id").asLong(),second); assertTrue(income>0);
        String changes=jdbc.queryForObject("SELECT changes FROM audit_log WHERE actor_user_id=? AND action='FUND_ENTRY_CREATED' ORDER BY id LIMIT 1",String.class,acc1);
        assertEquals(json.readTree(json.writeValueAsString(Map.of("fundId",Long.toString(f),"type","EXPENSE","amount","300000","entryDate","2026-12-10"))),json.readTree(changes));
    }

    @Test void qa05_invalidEntry() throws Exception {
        long f=approvedFund();
        String before=snapshot();
        code(createEntry(f,"{\"type\":\"INCOME\",\"amount\":1,\"entryDate\":\"2026-12-12\",\"voucherNo\":\"v\",\"description\":\"d\"}"),400,"VALIDATION");
        for(String amount:List.of("0","-1","1.5","9999999999999999999")) code(createEntry(f,entryBody("EXPENSE",amount,"2026-12-12","cat","v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("X","1","2026-12-12",null,"v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12",null,"v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("INCOME","1","2026-12-12","cat","v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12","a".repeat(101),"v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12","cat","v".repeat(51),"d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12","cat","v","d".repeat(501),null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-13","cat","v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-10-31","cat","v","d",null)),409,"FUND_ENTRY_BEFORE_START");
        for(String late:Arrays.asList(null," ")) code(createEntry(f,entryBody("EXPENSE","1","2026-12-11","cat","v","d",late)),400,"LATE_REASON_REQUIRED");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-11","cat","v","d","x".repeat(256))),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12"," ","v","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12","c"," ","d",null)),400,"VALIDATION");
        code(createEntry(f,entryBody("EXPENSE","1","2026-12-12","c","v"," ",null)),400,"VALIDATION");
        assertEquals(before,snapshot());
        status(createEntry(f,entryBody("EXPENSE","1","2026-11-01","c".repeat(100),"v".repeat(50),"d".repeat(500),"late")),201);
        long e=entry(f,entryBody("INCOME","1","2026-12-12",null,"v","d",null));
        code(put(a1,"/api/v1/fund-entries/"+e,entryBody("INCOME","1","2026-12-11",null,"v","d",null)),400,"LATE_REASON_REQUIRED");
        when(clock.instant()).thenReturn(NOW.plusSeconds(86400)); status(put(a1,"/api/v1/fund-entries/"+e,entryBody("INCOME","1","2026-12-12",null,"v","d",null)),200);
    }
    @Test void qa06_balance() throws Exception {
        long f=approvedFund(); long in=entry(f,entryBody("INCOME","500000","2026-12-12",null,"v","d",null)); long out=entry(f,expense());
        status(approve(in,0),200); status(approve(out,0),200); assertEquals("1200000",findFund(f).get("balance").asString());
        entry(f,expense()); long rejected=entry(f,expense()); status(reject(rejected,0),200); status(cancel(in),200); assertEquals("700000",findFund(f).get("balance").asString());
        long extra=entry(f,entryBody("EXPENSE","800000","2026-12-12","c","v","d",null)); status(approve(extra,0),200); assertEquals("-100000",findFund(f).get("balance").asString()); assertTrue(findFund(f).get("negative").asBoolean());
        long g=body(createFund(marker+"large","0")).get("id").asLong(); status(post(d1,"/api/v1/funds/"+g+"/approve",null),200);
        for(int i=0;i<2;i++) { long e=entry(g,entryBody("INCOME","999999999999999999","2026-12-12",null,"v","d",null)); status(approve(e,0),200); }
        assertEquals("1999999999999999998",findFund(g).get("balance").asString());
    }
    @Test void qa07_updateDelete() throws Exception {
        long f=approvedFund(); long e=entry(f,expense()); var updated=put(a2,"/api/v1/fund-entries/"+e,expense()); status(updated,200); assertEquals(1,body(updated).get("version").asInt()); status(delete(a2,"/api/v1/fund-entries/"+e),204); assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM fund_entries WHERE id=?",Integer.class,e)); assertEquals(1,audits("FUND_ENTRY_DELETED"));
        long approved=entry(f,expense()),rejected=entry(f,expense()),cancelled=entry(f,expense()); status(approve(approved,0),200); status(reject(rejected,0),200); status(approve(cancelled,0),200); status(cancel(cancelled),200);
        String before=snapshot(); for(long id:List.of(approved,rejected,cancelled)) { code(put(a1,"/api/v1/fund-entries/"+id,expense()),409,"FUND_ENTRY_NOT_PENDING"); code(delete(a1,"/api/v1/fund-entries/"+id),409,"FUND_ENTRY_NOT_PENDING"); }
        code(delete(a1,"/api/v1/fund-entries/"+Long.MAX_VALUE),404,"FUND_ENTRY_NOT_FOUND"); code(put(a1,"/api/v1/fund-entries/"+Long.MAX_VALUE,expense()),404,"FUND_ENTRY_NOT_FOUND"); code(put(a1,"/api/v1/fund-entries/"+Long.MAX_VALUE,"{}"),400,"VALIDATION"); assertEquals(before,snapshot());
    }
    @Test void qa08_version() throws Exception {
        long f=approvedFund(),e=entry(f,expense()); String changed=entryBody("EXPENSE","400000","2026-12-10","Sửa chữa","PC-01","Mô tả "+marker,"Nhập bù "+marker); status(put(a1,"/api/v1/fund-entries/"+e,changed),200); String before=snapshot(); code(approve(e,0),409,"FUND_ENTRY_CHANGED"); code(reject(e,0),409,"FUND_ENTRY_CHANGED"); code(post(d1,"/api/v1/fund-entries/"+e+"/approve","{}"),400,"VALIDATION"); code(post(d1,"/api/v1/fund-entries/"+e+"/approve","{\"version\":\"1\"}"),400,"VALIDATION"); assertEquals(before,snapshot()); var approved=approve(e,1); status(approved,200); assertEquals("APPROVED",body(approved).get("status").asString()); assertEquals("400000",body(approved).get("amount").asString());
    }
    @Test void qa09_rejectCancel() throws Exception {
        long f=approvedFund(),p=entry(f,expense()),r=entry(f,expense()),a=entry(f,expense());
        for(String data:List.of("{\"version\":0}","{\"version\":0,\"reason\":\"   \"}",json.writeValueAsString(Map.of("version",0,"reason","x".repeat(256)))))
            code(post(d1,"/api/v1/fund-entries/"+r+"/reject",data),400,"VALIDATION");
        String rejection="r".repeat(255); var rejected=post(d1,"/api/v1/fund-entries/"+r+"/reject",json.writeValueAsString(Map.of("version",0,"reason",rejection))); status(rejected,200);
        assertEquals("REJECTED",body(rejected).get("status").asString()); assertEquals(rejection,body(rejected).get("reason").asString()); assertEquals(NOW.toString(),body(rejected).get("decidedAt").asString()); assertTrue(body(rejected).get("cancelledAt").isNull());
        code(approve(r,0),409,"FUND_ENTRY_NOT_PENDING"); code(cancel(p),409,"FUND_ENTRY_NOT_APPROVED"); code(cancel(r),409,"FUND_ENTRY_NOT_APPROVED");
        var approved=approve(a,0); status(approved,200); assertEquals("APPROVED",body(approved).get("status").asString()); assertTrue(body(approved).get("reason").isNull()); assertEquals(NOW.toString(),body(approved).get("decidedAt").asString()); assertTrue(body(approved).get("cancelledAt").isNull());
        when(clock.instant()).thenReturn(NOW.plusSeconds(60));
        code(post(d1,"/api/v1/fund-entries/"+a+"/cancel","{}"),400,"VALIDATION"); code(post(d1,"/api/v1/fund-entries/"+a+"/cancel",json.writeValueAsString(Map.of("reason","a".repeat(256)))),400,"VALIDATION");
        var c=post(d1,"/api/v1/fund-entries/"+a+"/cancel",json.writeValueAsString(Map.of("reason","a".repeat(255)))); status(c,200);
        assertEquals("CANCELLED",body(c).get("status").asString()); assertEquals("a".repeat(255),body(c).get("reason").asString()); assertEquals(body(approved).get("decidedAt"),body(c).get("decidedAt")); assertEquals(NOW.plusSeconds(60).toString(),body(c).get("cancelledAt").asString());
        code(cancel(a),409,"FUND_ENTRY_NOT_APPROVED"); assertEquals("1000000",findFund(f).get("balance").asString());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?,?,?) AND changes LIKE ?",Integer.class,acc1,acc2,adm1,adm2,"%"+marker+"%"));
    }

    List<MvcResult> race(java.util.concurrent.Callable<MvcResult> first,java.util.concurrent.Callable<MvcResult> second) throws Exception {
        var pool=java.util.concurrent.Executors.newFixedThreadPool(2); var start=new java.util.concurrent.CountDownLatch(1); var ready=new java.util.concurrent.CountDownLatch(2);
        try { var one=pool.submit(() -> { ready.countDown(); assertTrue(start.await(20,java.util.concurrent.TimeUnit.SECONDS)); return first.call(); });
            var two=pool.submit(() -> { ready.countDown(); assertTrue(start.await(20,java.util.concurrent.TimeUnit.SECONDS)); return second.call(); });
            assertTrue(ready.await(20,java.util.concurrent.TimeUnit.SECONDS)); start.countDown(); return List.of(one.get(20,java.util.concurrent.TimeUnit.SECONDS),two.get(20,java.util.concurrent.TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }
    void raceResult(List<MvcResult> results,String error) throws Exception {
        assertEquals(Set.of(200,409),results.stream().map(x -> x.getResponse().getStatus()).collect(java.util.stream.Collectors.toSet()));
        code(results.stream().filter(x -> x.getResponse().getStatus()==409).findFirst().orElseThrow(),409,error);
    }
    @FunctionalInterface interface SqlChange { void apply(java.sql.Connection c) throws Exception; }
    static void execute(java.sql.Connection c,String sql,Object... args) throws Exception { try(var s=c.prepareStatement(sql)) { for(int i=0;i<args.length;i++) s.setObject(i+1,args[i]); s.execute(); } }
    MvcResult whileLocked(SqlChange lock,String waiting,SqlChange change,java.util.concurrent.Callable<MvcResult> call) throws Exception {
        var pool=java.util.concurrent.Executors.newSingleThreadExecutor();
        try(var c=dataSource.getConnection()) { c.setAutoCommit(false); try {
            lock.apply(c); var result=pool.submit(call); long until=System.nanoTime()+java.util.concurrent.TimeUnit.SECONDS.toNanos(10); boolean seen=false;
            while(!seen && System.nanoTime()<until && !result.isDone()) { seen=jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID<>CONNECTION_ID() AND INFO LIKE ?",Long.class,waiting)>0; if(!seen) java.util.concurrent.locks.LockSupport.parkNanos(java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(20)); }
            assertTrue(seen,"request did not wait: "+waiting); change.apply(c); c.commit(); return result.get(20,java.util.concurrent.TimeUnit.SECONDS);
        } finally { c.rollback(); c.setAutoCommit(true); } } finally { pool.shutdownNow(); }
    }
    @Test void qa10_races() throws Exception {
        long f=approvedFund();
        for(int i=0;i<5;i++) {
            long e=entry(f,expense()); long before=audits("FUND_ENTRY_APPROVED");
            raceResult(race(() -> approve(e,0),() -> post(d2,"/api/v1/fund-entries/"+e+"/approve","{\"version\":0}")),"FUND_ENTRY_NOT_PENDING"); assertEquals(before+1,audits("FUND_ENTRY_APPROVED")); assertEquals("700000",findFund(f).get("balance").asString());
            before=audits("FUND_ENTRY_CANCELLED"); raceResult(race(() -> cancel(e),() -> post(d2,"/api/v1/fund-entries/"+e+"/cancel","{\"reason\":\"Sai\"}")),"FUND_ENTRY_NOT_APPROVED"); assertEquals(before+1,audits("FUND_ENTRY_CANCELLED")); assertEquals("1000000",findFund(f).get("balance").asString());
            long contested=entry(f,expense()); long bothBefore=audits("FUND_ENTRY_APPROVED")+audits("FUND_ENTRY_REJECTED"), allBefore=allAudits();
            raceResult(race(() -> approve(contested,0),() -> post(d2,"/api/v1/fund-entries/"+contested+"/reject","{\"version\":0,\"reason\":\"Sai\"}")),"FUND_ENTRY_NOT_PENDING");
            assertEquals(bothBefore+1,audits("FUND_ENTRY_APPROVED")+audits("FUND_ENTRY_REJECTED")); assertEquals(allBefore+1,allAudits());
            if("APPROVED".equals(jdbc.queryForObject("SELECT status FROM fund_entries WHERE id=?",String.class,contested))) status(cancel(contested),200);
            long g=body(createFund(marker+"race"+i,"0")).get("id").asLong(); before=audits("FUND_APPROVED");
            raceResult(race(() -> post(d1,"/api/v1/funds/"+g+"/approve",null),() -> post(d2,"/api/v1/funds/"+g+"/approve",null)),"FUND_NOT_PENDING"); assertEquals(before+1,audits("FUND_APPROVED")); assertEquals("APPROVED",findFund(g).get("status").asString()); assertEquals("0",findFund(g).get("balance").asString());
        }
        assertEquals("1000000",findFund(f).get("balance").asString());
    }
    @Test void qa11_conditionalUpdates() throws Exception {
        long f=approvedFund();
        for(int mode=0;mode<6;mode++) {
            long e=entry(f,expense()); int scenario=mode;
            if(mode==5) status(approve(e,0),200);
            String action=mode==0||mode==3?"FUND_ENTRY_APPROVED":mode==1?"FUND_ENTRY_UPDATED":mode==2?"FUND_ENTRY_DELETED":mode==4?"FUND_ENTRY_REJECTED":"FUND_ENTRY_CANCELLED";
            long before=audits(action), totalBefore=allAudits();
            var external=new java.util.concurrent.atomic.AtomicReference<Map<String,Object>>();
            String waiting=mode==1?"UPDATE fund_entries SET type=%":mode==2?"DELETE FROM fund_entries WHERE id=% AND status=%":"UPDATE fund_entries SET status=%";
            var result=whileLocked(c -> execute(c,"SELECT id FROM fund_entries WHERE id=? FOR UPDATE",e),waiting,c -> {
                if(scenario==0) execute(c,"UPDATE fund_entries SET status='REJECTED',reason='external',decided_by=?,decided_at=NOW(6) WHERE id=?",adm2,e);
                else if(scenario==3 || scenario==4) execute(c,"UPDATE fund_entries SET version=version+1 WHERE id=?",e);
                else if(scenario==5) execute(c,"UPDATE fund_entries SET status='CANCELLED',reason='external cancellation',cancelled_by=?,cancelled_at=NOW(6) WHERE id=?",adm2,e);
                else execute(c,"UPDATE fund_entries SET status='APPROVED',decided_by=?,decided_at=NOW(6) WHERE id=?",adm2,e);
                var externalJdbc=new JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(c,true));
                external.set(externalJdbc.queryForMap("SELECT * FROM fund_entries WHERE id=?",e));
            },() -> switch(scenario) {
                case 0,3 -> approve(e,0);
                case 1 -> put(a1,"/api/v1/fund-entries/"+e,expense());
                case 2 -> delete(a1,"/api/v1/fund-entries/"+e);
                case 4 -> reject(e,0);
                default -> cancel(e);
            });
            code(result,409,mode==3||mode==4?"FUND_ENTRY_CHANGED":mode==5?"FUND_ENTRY_NOT_APPROVED":"FUND_ENTRY_NOT_PENDING");
            assertEquals(before,audits(action)); assertEquals(totalBefore,allAudits()); assertNotNull(external.get());
            assertEquals(external.get(),jdbc.queryForMap("SELECT * FROM fund_entries WHERE id=?",e));
        }
    }
    @Test void qa12_lockedMonth() throws Exception {
        long f=approvedFund(); String nov=entryBody("EXPENSE","10","2026-11-30","c","v","d","late"); String dec=entryBody("EXPENSE","10","2026-12-01","c","v","d","late");
        long p=entry(f,nov),q=entry(f,nov),a=entry(f,nov),d=entry(f,dec); status(approve(a,0),200); jdbc.update("UPDATE funds SET locked_through='2026-11-30' WHERE id=?",f);
        code(createEntry(f,nov),409,"FUND_MONTH_LOCKED"); status(createEntry(f,dec),201); code(approve(p,0),409,"FUND_MONTH_LOCKED"); code(put(a1,"/api/v1/fund-entries/"+p,nov),409,"FUND_MONTH_LOCKED");
        code(put(a1,"/api/v1/fund-entries/"+p,dec),409,"FUND_MONTH_LOCKED"); code(cancel(a),409,"FUND_MONTH_LOCKED"); code(put(a1,"/api/v1/fund-entries/"+d,nov),409,"FUND_MONTH_LOCKED"); status(delete(a1,"/api/v1/fund-entries/"+p),204); status(reject(q,0),200);
        long g=body(post(a1,"/api/v1/funds",fundBody(marker+"older","0","2026-10-01"))).get("id").asLong(); status(post(d1,"/api/v1/funds/"+g+"/approve",null),200);
        String oct=entryBody("INCOME","10","2026-10-31",null,"v","d","late"); long priorPending=entry(g,oct),priorApproved=entry(g,oct); status(approve(priorApproved,0),200);
        jdbc.update("UPDATE funds SET locked_through='2026-11-30' WHERE id=?",g);
        code(approve(priorPending,0),409,"FUND_MONTH_LOCKED"); code(cancel(priorApproved),409,"FUND_MONTH_LOCKED");
        code(createEntry(g,entryBody("INCOME","1","2026-09-30",null,"v","d",null)),409,"FUND_ENTRY_BEFORE_START");
        code(createEntry(g,entryBody("INCOME","1","2026-10-31",null,"v","d",null)),409,"FUND_MONTH_LOCKED");
        code(createEntry(g,entryBody("INCOME","1","2026-12-01",null,"v","d",null)),400,"LATE_REASON_REQUIRED");
        status(post(d1,"/api/v1/funds/"+g+"/stop",null),200); assertEquals(LocalDate.parse("2026-11-30"),jdbc.queryForObject("SELECT locked_through FROM funds WHERE id=?",java.sql.Date.class,g).toLocalDate());
        status(post(d1,"/api/v1/funds/"+g+"/reopen",null),200); assertEquals(LocalDate.parse("2026-11-30"),jdbc.queryForObject("SELECT locked_through FROM funds WHERE id=?",java.sql.Date.class,g).toLocalDate());
        code(approve(priorPending,0),409,"FUND_MONTH_LOCKED");
    }
    @Test void qa13_lockPublication() throws Exception {
        long f=approvedFund(),e=entry(f,expense()),before=audits("FUND_ENTRY_APPROVED");
        var response=whileLocked(c -> execute(c,"UPDATE funds SET locked_through='2026-12-31' WHERE id=?",f),"SELECT status,start_date,locked_through FROM funds WHERE id=% FOR UPDATE",c -> {},() -> approve(e,0));
        code(response,409,"FUND_MONTH_LOCKED"); assertEquals("PENDING",jdbc.queryForObject("SELECT status FROM fund_entries WHERE id=?",String.class,e)); assertEquals(before,audits("FUND_ENTRY_APPROVED"));
    }
    List<Long> ids(JsonNode content) {
        List<Long> ids=new ArrayList<>(); for(JsonNode row:content) ids.add(row.get("id").asLong()); return ids;
    }
    @Test void qa14_reads() throws Exception {
        long f=approvedFund(); String nov=entryBody("INCOME","1","2026-11-30",null,"v","d","late"); String dec=entryBody("INCOME","1","2026-12-01",null,"v","d","late");
        long a=entry(f,nov), b=entry(f,dec), c=entry(f,dec), rejected=entry(f,dec), cancelled=entry(f,dec);
        status(approve(a,0),200); status(approve(c,0),200); status(reject(rejected,0),200); status(approve(cancelled,0),200); status(cancel(cancelled),200);
        long other=body(createFund(marker+"other","0")).get("id").asLong(); status(post(d1,"/api/v1/funds/"+other+"/approve",null),200); long foreign=entry(other,dec); status(post(d1,"/api/v1/funds/"+other+"/stop",null),200);
        long pendingFund=body(createFund(marker+"pending","0")).get("id").asLong();
        long rejectedFund=body(createFund(marker+"rejected","0")).get("id").asLong(); status(post(d1,"/api/v1/funds/"+rejectedFund+"/reject","{\"reason\":\"Sai quỹ\"}"),200);
        for(var who:List.of(a1,d1)) {
            var funds=get(who,"/api/v1/funds"); status(funds,200); assertTrue(funds.getResponse().getHeader("Cache-Control").contains("no-store"));
            JsonNode fundRows=body(funds); List<Long> fundIds=ids(fundRows); List<Long> sorted=new ArrayList<>(fundIds); Collections.sort(sorted); assertEquals(sorted,fundIds);
            Map<Long,JsonNode> fundById=new HashMap<>(); for(JsonNode fund:fundRows) { assertEquals(FUND_KEYS,fund.propertyNames()); fundById.put(fund.get("id").asLong(),fund); }
            assertEquals("PENDING",fundById.get(pendingFund).get("status").asString()); assertEquals("APPROVED",fundById.get(f).get("status").asString()); assertEquals("STOPPED",fundById.get(other).get("status").asString());
            assertEquals("REJECTED",fundById.get(rejectedFund).get("status").asString()); assertEquals("Sai quỹ",fundById.get(rejectedFund).get("reason").asString());
            var all=get(who,"/api/v1/funds/"+f+"/entries"); status(all,200); assertTrue(all.getResponse().getHeader("Cache-Control").contains("no-store")); var rows=body(all);
            assertEquals(0,rows.get("page").asInt()); assertEquals(20,rows.get("size").asInt()); assertEquals(5,rows.get("totalElements").asInt()); assertEquals(List.of(cancelled,rejected,c,b,a),ids(rows.get("content"))); assertFalse(ids(rows.get("content")).contains(foreign));
            Map<Long,JsonNode> byId=new HashMap<>(); for(JsonNode row:rows.get("content")) { assertEquals(ENTRY_KEYS,row.propertyNames()); byId.put(row.get("id").asLong(),row); }
            assertEquals("PENDING",byId.get(b).get("status").asString()); assertEquals("APPROVED",byId.get(c).get("status").asString());
            assertEquals("REJECTED",byId.get(rejected).get("status").asString()); assertEquals("Sai",byId.get(rejected).get("reason").asString());
            assertEquals("CANCELLED",byId.get(cancelled).get("status").asString()); assertEquals("Sai",byId.get(cancelled).get("reason").asString());
            var novRows=body(get(who,"/api/v1/funds/"+f+"/entries?month=2026-11")); assertEquals(1,novRows.get("totalElements").asInt()); assertEquals(List.of(a),ids(novRows.get("content")));
            var page=body(get(who,"/api/v1/funds/"+f+"/entries?page=1&size=1")); assertEquals(List.of(rejected),ids(page.get("content"))); assertEquals(1,page.get("page").asInt()); assertEquals(1,page.get("size").asInt()); assertEquals(5,page.get("totalElements").asInt()); assertEquals(5,page.get("totalPages").asInt());
            var approved=body(get(who,"/api/v1/funds/"+f+"/entries?status=APPROVED")); assertEquals(2,approved.get("totalElements").asInt()); assertEquals(List.of(c,a),ids(approved.get("content")));
            var pending=body(get(who,"/api/v1/funds/"+f+"/entries?status=PENDING")); assertEquals(1,pending.get("totalElements").asInt()); assertEquals(List.of(b),ids(pending.get("content")));
            var intersection=body(get(who,"/api/v1/funds/"+f+"/entries?status=APPROVED&month=2026-12")); assertEquals(1,intersection.get("totalElements").asInt()); assertEquals(List.of(c),ids(intersection.get("content")));
            for(String query:List.of("size=0","size=101","page=-1","page=abc","month=2026-13","month=1999-12","status=X","x=1")) code(get(who,"/api/v1/funds/"+f+"/entries?"+query),400,"INVALID_FILTER");
        }
        code(get(a1,"/api/v1/funds/"+Long.MAX_VALUE+"/entries"),404,"FUND_NOT_FOUND");
    }
    @Test void qa21_vietnamDay() throws Exception {
        long f=approvedFund(); when(clock.instant()).thenReturn(Instant.parse("2026-12-12T18:00:00Z"));
        status(createEntry(f,entryBody("INCOME","1","2026-12-13",null,"v","d",null)),201);
        code(createEntry(f,entryBody("INCOME","1","2026-12-12",null,"v","d",null)),400,"LATE_REASON_REQUIRED");
        status(post(a1,"/api/v1/funds",fundBody(marker+"vn","0","2026-12-13")),201);
    }

    record Route(org.springframework.http.HttpMethod method,String path,String data,String role) { }
    MvcResult call(Route route,RequestPostProcessor who,boolean csrfEnabled) throws Exception {
        var req=org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request(route.method(),java.net.URI.create(route.path()));
        if(who!=null) req.with(who); if(csrfEnabled && route.method()!=org.springframework.http.HttpMethod.GET) req.with(csrf());
        if(route.data()!=null) req.contentType(MediaType.APPLICATION_JSON).content(route.data()); return mvc.perform(req).andReturn();
    }
    void denied(MvcResult response,int expected) throws Exception {
        status(response,expected); assertFalse(response.getResponse().getContentAsString(StandardCharsets.UTF_8).contains(marker));
    }
    @Test void qa15_permissions() throws Exception {
        long f=approvedFund(),e=entry(f,expense()); String fp="/api/v1/funds/"+f, ep="/api/v1/fund-entries/"+e;
        var POST=org.springframework.http.HttpMethod.POST; var GET=org.springframework.http.HttpMethod.GET; var PUT=org.springframework.http.HttpMethod.PUT; var DELETE=org.springframework.http.HttpMethod.DELETE;
        var routes=List.of(new Route(POST,"/api/v1/funds",fundBody(marker+"new","0","2026-12-12"),"ACCOUNTANT"),new Route(GET,"/api/v1/funds",null,"BOTH"),
            new Route(POST,fp+"/approve",null,"ADMIN"),new Route(POST,fp+"/reject","{\"reason\":\"x\"}","ADMIN"),new Route(POST,fp+"/stop",null,"ADMIN"),new Route(POST,fp+"/reopen",null,"ADMIN"),
            new Route(POST,fp+"/entries",expense(),"ACCOUNTANT"),new Route(GET,fp+"/entries",null,"BOTH"),new Route(PUT,ep,expense(),"ACCOUNTANT"),new Route(DELETE,ep,null,"ACCOUNTANT"),
            new Route(POST,ep+"/approve","{\"version\":0}","ADMIN"),new Route(POST,ep+"/reject","{\"version\":0,\"reason\":\"x\"}","ADMIN"),new Route(POST,ep+"/cancel","{\"reason\":\"x\"}","ADMIN"));
        String before=snapshot();
        for(var route:routes) { denied(call(route,null,true),401); denied(call(route,r,true),403); if(!route.role().equals("BOTH")) denied(call(route,route.role().equals("ADMIN")?a1:d1,true),403); if(route.method()!=GET) denied(call(route,route.role().equals("ADMIN")?d1:a1,false),403); }
        assertEquals(before,snapshot());
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        jdbc.update("UPDATE users SET household_id=(SELECT id FROM households WHERE household_code=?) WHERE id=?",marker,res);
        var client=java.net.http.HttpClient.newHttpClient(); String root="http://127.0.0.1:"+port;
        var first=client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(root+"/api/v1/auth/csrf")).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
        String cookie=first.headers().firstValue("Set-Cookie").orElseThrow().split(";",2)[0];
        var login=client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(root+"/api/v1/auth/login")).header("Cookie",cookie).header("X-CSRF-TOKEN",json.readTree(first.body()).get("token").asString()).header("Content-Type","application/json").POST(java.net.http.HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of("username",marker+"r","password","test-only-pass")))).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
        assertEquals(200,login.statusCode()); String session=login.headers().firstValue("Set-Cookie").orElseThrow().split(";",2)[0];
        String beforeEncoded=snapshot();
        var encoded=client.send(java.net.http.HttpRequest.newBuilder(java.net.URI.create(root+"/api/v1/%66unds")).header("Cookie",session).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
        assertEquals(403,encoded.statusCode()); assertFalse(encoded.body().contains(marker)); assertEquals(beforeEncoded,snapshot());
    }
    String snapshot() {
        return jdbc.queryForList("SELECT * FROM funds WHERE created_by IN (?,?,?) ORDER BY id",acc1,acc2,res).toString()+jdbc.queryForList("SELECT * FROM fund_entries WHERE fund_id IN (SELECT id FROM funds WHERE created_by IN (?,?,?)) ORDER BY id",acc1,acc2,res).toString()+jdbc.queryForList("SELECT * FROM audit_log WHERE actor_user_id IN (?,?,?,?,?) ORDER BY id",acc1,acc2,adm1,adm2,res).toString();
    }
    void rollback(long actor,String action,java.util.concurrent.Callable<MvcResult> request,int success) throws Exception {
        AuditService target=org.springframework.test.util.AopTestUtils.getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("audit failure")).when(target).record(eq(actor),eq(action),anyString(),anyString(),any());
        String before=snapshot(); status(request.call(),500); assertEquals(before,snapshot()); reset(target); status(request.call(),success);
    }
    @Test void qa16_auditRollback() throws Exception {
        rollback(acc1,"FUND_CREATED",() -> createFund(marker+"new","0"),201);
        long f=pendingFund(); rollback(adm1,"FUND_APPROVED",() -> post(d1,"/api/v1/funds/"+f+"/approve",null),200);
        long rejected=body(createFund(marker+"reject","0")).get("id").asLong(); rollback(adm1,"FUND_REJECTED",() -> post(d1,"/api/v1/funds/"+rejected+"/reject","{\"reason\":\"x\"}"),200);
        rollback(adm1,"FUND_STOPPED",() -> post(d1,"/api/v1/funds/"+f+"/stop",null),200); rollback(adm1,"FUND_REOPENED",() -> post(d1,"/api/v1/funds/"+f+"/reopen",null),200);
        rollback(acc1,"FUND_ENTRY_CREATED",() -> createEntry(f,expense()),201);
        long updated=entry(f,expense()); rollback(acc1,"FUND_ENTRY_UPDATED",() -> put(a1,"/api/v1/fund-entries/"+updated,expense()),200);
        long deleted=entry(f,expense()); rollback(acc1,"FUND_ENTRY_DELETED",() -> delete(a1,"/api/v1/fund-entries/"+deleted),204);
        long approved=entry(f,expense()); rollback(adm1,"FUND_ENTRY_APPROVED",() -> approve(approved,0),200);
        long re=entry(f,expense()); rollback(adm1,"FUND_ENTRY_REJECTED",() -> reject(re,0),200);
        rollback(adm1,"FUND_ENTRY_CANCELLED",() -> cancel(approved),200);
    }
    void constraint(int code,String name,org.junit.jupiter.api.function.Executable operation) {
        Throwable x=assertThrows(org.springframework.dao.DataAccessException.class,operation); while(x!=null && !(x instanceof java.sql.SQLException)) x=x.getCause(); assertNotNull(x); var sql=(java.sql.SQLException)x; assertEquals(code,sql.getErrorCode()); assertTrue(sql.getMessage().contains(name),sql.getMessage());
    }
    void auditRow(long actor,String action,String type,long id,Map<String,String> changes) {
        var rows=jdbc.queryForList("SELECT actor_user_id,entity_type,entity_id,changes FROM audit_log WHERE action=? AND entity_id=? AND actor_user_id IN (?,?,?,?,?)",action,Long.toString(id),acc1,acc2,adm1,adm2,res);
        assertEquals(1,rows.size(),action+" entity="+id); var row=rows.get(0);
        assertEquals(actor,((Number)row.get("actor_user_id")).longValue()); assertEquals(type,row.get("entity_type")); assertEquals(Long.toString(id),row.get("entity_id"));
        if(changes==null) assertNull(row.get("changes"));
        else assertEquals(json.readTree(json.writeValueAsString(changes)),json.readTree((String)row.get("changes")));
    }
    @Test void qa22_allAuditFields() throws Exception {
        String name=marker+"fundName", category=marker+"category", voucher=marker+"voucher", description=marker+"description", late=marker+"lateReason";
        String fundReject=marker+"fundRejectReason", entryReject=marker+"entryRejectReason", cancelReason=marker+"cancelReason";
        long f=body(createFund(name,"123456")).get("id").asLong();
        status(post(d1,"/api/v1/funds/"+f+"/approve",null),200); status(post(d1,"/api/v1/funds/"+f+"/stop",null),200); status(post(d1,"/api/v1/funds/"+f+"/reopen",null),200);
        long rejectedFund=body(createFund(name+"other","0")).get("id").asLong();
        status(post(d1,"/api/v1/funds/"+rejectedFund+"/reject",json.writeValueAsString(Map.of("reason",fundReject))),200);
        String initial=entryBody("EXPENSE","42","2026-12-10",category,voucher,description,late);
        String changed=entryBody("EXPENSE","43","2026-12-11",category,voucher,description,late);
        long edited=entry(f,initial); status(put(a2,"/api/v1/fund-entries/"+edited,changed),200); status(delete(a2,"/api/v1/fund-entries/"+edited),204);
        long cancelled=entry(f,initial); status(approve(cancelled,0),200); status(post(d1,"/api/v1/fund-entries/"+cancelled+"/cancel",json.writeValueAsString(Map.of("reason",cancelReason))),200);
        long rejected=entry(f,initial); status(post(d1,"/api/v1/fund-entries/"+rejected+"/reject",json.writeValueAsString(Map.of("version",0,"reason",entryReject))),200);
        Map<String,String> original=Map.of("fundId",Long.toString(f),"type","EXPENSE","amount","42","entryDate","2026-12-10");
        Map<String,String> updated=Map.of("fundId",Long.toString(f),"type","EXPENSE","amount","43","entryDate","2026-12-11");
        auditRow(acc1,"FUND_CREATED","Fund",f,Map.of("amount","123456")); auditRow(adm1,"FUND_APPROVED","Fund",f,Map.of("amount","123456"));
        auditRow(adm1,"FUND_STOPPED","Fund",f,null); auditRow(adm1,"FUND_REOPENED","Fund",f,null);
        auditRow(acc1,"FUND_CREATED","Fund",rejectedFund,Map.of("amount","0")); auditRow(adm1,"FUND_REJECTED","Fund",rejectedFund,null);
        auditRow(acc1,"FUND_ENTRY_CREATED","FundEntry",edited,original); auditRow(acc2,"FUND_ENTRY_UPDATED","FundEntry",edited,updated); auditRow(acc2,"FUND_ENTRY_DELETED","FundEntry",edited,updated);
        auditRow(acc1,"FUND_ENTRY_CREATED","FundEntry",cancelled,original); auditRow(adm1,"FUND_ENTRY_APPROVED","FundEntry",cancelled,original); auditRow(adm1,"FUND_ENTRY_CANCELLED","FundEntry",cancelled,original);
        auditRow(acc1,"FUND_ENTRY_CREATED","FundEntry",rejected,original); auditRow(adm1,"FUND_ENTRY_REJECTED","FundEntry",rejected,original);
        var all=jdbc.queryForList("SELECT * FROM audit_log WHERE actor_user_id IN (?,?,?,?,?)",acc1,acc2,adm1,adm2,res); assertEquals(14,all.size());
        for(String secret:List.of(name,category,voucher,description,late,fundReject,entryReject,cancelReason)) {
            for(var row:all) assertFalse(row.toString().contains(secret),"audit contains a free-text marker");
            assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE CONCAT_WS(' ',action,entity_type,entity_id,changes) LIKE ?",Integer.class,"%"+secret+"%"));
        }
    }
    @Test void qa17_schema() throws Exception {
        long f=approvedFund(); assertEquals("25",jdbc.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class));
        constraint(1062,"uq_fund_active_name",() -> jdbc.update("INSERT INTO funds(name,opening_balance,start_date,status,created_by,created_at) VALUES(?,0,'2026-01-01','PENDING',?,NOW(6))",marker,acc1));
        constraint(3819,"ck_fund_opening",() -> jdbc.update("INSERT INTO funds(name,opening_balance,start_date,status,created_by,created_at) VALUES(?,-1,'2026-01-01','PENDING',?,NOW(6))",marker+"a",acc1));
        constraint(3819,"ck_fund_status",() -> jdbc.update("INSERT INTO funds(name,opening_balance,start_date,status,created_by,created_at,decided_by,decided_at) VALUES(?,0,'2026-01-01','X',?,NOW(6),?,NOW(6))",marker+"a",acc1,adm1));
        constraint(3819,"ck_entry_amount",() -> jdbc.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at) VALUES(?,'INCOME',0,'2026-01-01','v','d','PENDING',?,NOW(6))",f,acc1));
        constraint(3819,"ck_entry_category",() -> jdbc.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at) VALUES(?,'EXPENSE',1,'2026-01-01','v','d','PENDING',?,NOW(6))",f,acc1));
        constraint(3819,"ck_entry_reason",() -> jdbc.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at,decided_by,decided_at) VALUES(?,'INCOME',1,'2026-01-01','v','d','REJECTED',?,NOW(6),?,NOW(6))",f,acc1,adm1));
        constraint(3819,"ck_entry_decision",() -> jdbc.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at,decided_at) VALUES(?,'INCOME',1,'2026-01-01','v','d','PENDING',?,NOW(6),NOW(6))",f,acc1));
        constraint(3819,"ck_entry_cancel",() -> jdbc.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,reason,created_by,created_at,decided_by,decided_at) VALUES(?,'INCOME',1,'2026-01-01','v','d','CANCELLED','x',?,NOW(6),?,NOW(6))",f,acc1,adm1));
        constraint(1452,"fk_entry_fund",() -> jdbc.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at) VALUES(?,'INCOME',1,'2026-01-01','v','d','PENDING',?,NOW(6))",Long.MAX_VALUE,acc1));
    }

    @Test void qa18_upgradeFrom22() throws Exception {
        String schema="qa_fund_"+UUID.randomUUID().toString().replace("-","");
        try(AutoCloseable drop=() -> jdbc.execute("DROP DATABASE IF EXISTS "+schema)) {
            org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).createSchemas(true).target("22").load().migrate();
            try(var c=dataSource.getConnection()) {
                String original=c.getCatalog(); c.setCatalog(schema);
                try {
                    var old=new JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(c,true));
                    old.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES('old','old',50,'ACTIVE',NOW(6),NOW(6))");
                    old.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),'old','test','test','ACTIVE',(SELECT id FROM households LIMIT 1),NOW(6),NOW(6))");
                    old.update("INSERT INTO equipment(name) VALUES('old')");
                    old.update("INSERT INTO equipment_bookings(equipment_id,household_id,slot_start,status,created_at) VALUES((SELECT id FROM equipment LIMIT 1),(SELECT id FROM households LIMIT 1),NOW(6),'BOOKED',NOW(6))");
                    var households=old.queryForList("SELECT * FROM households"); var users=old.queryForList("SELECT * FROM users"); var equipment=old.queryForList("SELECT * FROM equipment"); var bookings=old.queryForList("SELECT * FROM equipment_bookings");
                    org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).load().migrate();
                    assertEquals("25",old.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class));
                    assertEquals(households,old.queryForList("SELECT * FROM households")); var usersAfter=old.queryForList("SELECT * FROM users"); usersAfter.forEach(row -> assertEquals(0, row.remove("password_version"))); assertEquals(users,usersAfter); assertEquals(equipment,old.queryForList("SELECT * FROM equipment")); assertEquals(bookings,old.queryForList("SELECT * FROM equipment_bookings"));
                    assertEquals(0,old.queryForObject("SELECT COUNT(*) FROM funds",Integer.class)); assertEquals(0,old.queryForObject("SELECT COUNT(*) FROM fund_entries",Integer.class));
                    old.update("INSERT INTO funds(name,opening_balance,start_date,status,created_by,created_at) VALUES('f',0,'2026-01-01','PENDING',(SELECT id FROM users LIMIT 1),NOW(6))");
                    old.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at) VALUES((SELECT id FROM funds LIMIT 1),'INCOME',1,'2026-01-01','v','d','PENDING',(SELECT id FROM users LIMIT 1),NOW(6))");
                    assertEquals(1,old.queryForObject("SELECT COUNT(*) FROM fund_entries",Integer.class));
                } finally { c.setCatalog(original); }
            }
        } catch(Exception failure) {
            for(Throwable cause=failure;cause!=null;cause=cause.getCause()) if(cause instanceof java.sql.SQLException sql && (sql.getErrorCode()==1044 || sql.getErrorCode()==1142)) Assumptions.abort("BLOCKED qa18: MySQL lacks CREATE DATABASE privilege");
            throw failure;
        }
    }
    @Test void qa19_stopReopen() throws Exception {
        long f=approvedFund(),a=entry(f,expense()),p=entry(f,expense()),q=entry(f,expense()); status(approve(a,0),200);
        long stops=audits("FUND_STOPPED"),reopens=audits("FUND_REOPENED"); var stopped=post(d1,"/api/v1/funds/"+f+"/stop",null); status(stopped,200); assertEquals(stops+1,audits("FUND_STOPPED")); assertEquals("STOPPED",body(stopped).get("status").asString()); assertEquals("700000",body(stopped).get("balance").asString());
        String before=snapshot(); code(post(d1,"/api/v1/funds/"+f+"/stop",null),409,"FUND_STOPPED"); code(createEntry(f,expense()),409,"FUND_STOPPED"); code(put(a1,"/api/v1/fund-entries/"+p,expense()),409,"FUND_STOPPED"); code(approve(p,0),409,"FUND_STOPPED"); code(cancel(a),409,"FUND_STOPPED"); assertEquals(before,snapshot());
        status(delete(a1,"/api/v1/fund-entries/"+p),204); status(reject(q,0),200); assertEquals("700000",findFund(f).get("balance").asString()); code(createFund(marker,"0"),409,"FUND_NAME_EXISTS");
        long pending=body(createFund(marker+"pending","0")).get("id").asLong(); code(post(d1,"/api/v1/funds/"+pending+"/stop",null),409,"FUND_NOT_APPROVED");
        long other=body(createFund(marker+"other","0")).get("id").asLong(); status(post(d1,"/api/v1/funds/"+other+"/approve",null),200); code(post(d1,"/api/v1/funds/"+other+"/reopen",null),409,"FUND_NOT_STOPPED");
        var reopened=post(d1,"/api/v1/funds/"+f+"/reopen",null); status(reopened,200); assertEquals("APPROVED",body(reopened).get("status").asString()); assertEquals(reopens+1,audits("FUND_REOPENED")); status(createEntry(f,expense()),201); status(cancel(a),200);
    }
    @Test void qa20_stopRace() throws Exception {
        long f=approvedFund(),e=entry(f,expense()),before=audits("FUND_ENTRY_APPROVED");
        var result=whileLocked(c -> execute(c,"UPDATE funds SET status='STOPPED' WHERE id=?",f),"SELECT status,start_date,locked_through FROM funds WHERE id=% FOR UPDATE",c -> {},() -> approve(e,0));
        code(result,409,"FUND_STOPPED"); assertEquals("PENDING",jdbc.queryForObject("SELECT status FROM fund_entries WHERE id=?",String.class,e)); assertEquals(before,audits("FUND_ENTRY_APPROVED"));
    }
}
