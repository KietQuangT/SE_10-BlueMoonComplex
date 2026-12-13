package vn.edu.se10.bluemoon.fund;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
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
import tools.jackson.databind.node.ObjectNode;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;

@SpringBootTest(properties="app.reminder.enabled=false")
@AutoConfigureMockMvc
class FundPublicationIT {
    static final Instant NOW=Instant.parse("2026-12-12T00:00:00Z");
    static final Set<String> REPORT_KEYS=Set.of("fundId","fundName","month","openingBalance","totalIncome","totalExpense","closingBalance","negative","publishedAt","expenses");
    static final Set<String> EXPENSE_KEYS=Set.of("entryDate","category","description","amount");
    static final Set<String> PUBLICATION_KEYS=Set.of("month","publishedAt","hiddenAt","hiddenReason");
    static final String LOCK_SQL="SELECT status,start_date,locked_through FROM funds WHERE id=% FOR UPDATE";
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired javax.sql.DataSource dataSource;
    @MockitoBean Clock clock;
    @MockitoSpyBean AuditService audit;
    final JsonMapper json=JsonMapper.builder().build();
    String marker;
    long acc,adm1,adm2,res;
    RequestPostProcessor a,d1,d2,r;

    @BeforeEach void setup() {
        when(clock.instant()).thenReturn(NOW); when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        marker="pub"+UUID.randomUUID().toString().replace("-","").substring(0,16);
        acc=user("a","ACCOUNTANT"); adm1=user("d1","ADMIN"); adm2=user("d2","ADMIN"); res=user("r","RESIDENT");
        a=auth(acc,"ACCOUNTANT"); d1=auth(adm1,"ADMIN"); d2=auth(adm2,"ADMIN"); r=auth(res,"RESIDENT");
    }
    @AfterEach void cleanup() {
        reset(audit);
        jdbc.update("DELETE FROM fund_publications WHERE fund_id IN (SELECT id FROM funds WHERE created_by=?)",acc);
        jdbc.update("DELETE FROM fund_entries WHERE fund_id IN (SELECT id FROM funds WHERE created_by=?)",acc);
        jdbc.update("DELETE FROM funds WHERE created_by=?",acc);
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (?,?,?,?)",acc,adm1,adm2,res);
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

    // --- HTTP ---
    MvcResult call(HttpMethod method,RequestPostProcessor who,String path,String data,boolean token) throws Exception {
        var req=request(method,path);
        if(who!=null) req.with(who);
        if(token) req.with(csrf());
        if(data!=null) req.contentType(MediaType.APPLICATION_JSON).content(data);
        return mvc.perform(req).andReturn();
    }
    MvcResult post(RequestPostProcessor who,String path,String data) throws Exception { return call(HttpMethod.POST,who,path,data,true); }
    MvcResult get(RequestPostProcessor who,String path) throws Exception { return call(HttpMethod.GET,who,path,null,false); }
    JsonNode body(MvcResult v) throws Exception { return json.readTree(v.getResponse().getContentAsString(StandardCharsets.UTF_8)); }
    JsonNode ok(MvcResult v,int status) throws Exception { assertEquals(status,v.getResponse().getStatus(),v.getResponse().getContentAsString()); return body(v); }
    void code(MvcResult v,int status,String code) throws Exception { assertEquals(code,ok(v,status).get("code").asString()); }

    String publications(long f) { return "/api/v1/funds/"+f+"/publications"; }
    String hidePath(long f,String month) { return publications(f)+"/"+month+"/hide"; }
    String reportPath(long f,String month) { return "/api/v1/resident/funds/"+f+"/reports/"+month; }
    MvcResult publish(RequestPostProcessor who,long f,String month) throws Exception { return post(who,publications(f),json.writeValueAsString(Map.of("month",month))); }
    JsonNode published(long f,String month) throws Exception { return ok(publish(d1,f,month),201); }
    MvcResult hide(RequestPostProcessor who,long f,String month) throws Exception { return post(who,hidePath(f,month),json.writeValueAsString(Map.of("reason","Ẩn "+marker))); }
    JsonNode report(long f,String month) throws Exception { return ok(get(r,reportPath(f,month)),200); }

    // --- dữ liệu ---
    long pendingFund(String suffix,String opening) throws Exception {
        var data=json.writeValueAsString(Map.of("name",marker+suffix,"openingBalance",opening,"startDate","2026-10-15"));
        return ok(post(a,"/api/v1/funds",data),201).get("id").asLong();
    }
    long fund(String suffix,String opening) throws Exception { long f=pendingFund(suffix,opening); ok(post(d1,"/api/v1/funds/"+f+"/approve",null),200); return f; }
    long fund() throws Exception { return fund("","1000000"); }
    String entryBody(String type,String amount,String date,String voucher,String description,String late) {
        Map<String,Object> m=new LinkedHashMap<>(); m.put("type",type); m.put("amount",amount); m.put("entryDate",date);
        if(type.equals("EXPENSE")) m.put("category","Sửa chữa");
        m.put("voucherNo",voucher); m.put("description",description); m.put("lateReason",late); return json.writeValueAsString(m);
    }
    MvcResult createEntry(long f,String type,String amount,String date) throws Exception { return post(a,"/api/v1/funds/"+f+"/entries",entryBody(type,amount,date,"v","d","nhập bù")); }
    long pending(long f,String type,String amount,String date) throws Exception { return ok(createEntry(f,type,amount,date),201).get("id").asLong(); }
    MvcResult approve(long e) throws Exception { return post(d1,"/api/v1/fund-entries/"+e+"/approve","{\"version\":0}"); }
    MvcResult cancel(long e) throws Exception { return post(d1,"/api/v1/fund-entries/"+e+"/cancel","{\"reason\":\"Sai\"}"); }
    long approved(long f,String type,String amount,String date) throws Exception { long e=pending(f,type,amount,date); ok(approve(e),200); return e; }

    // --- quan sát DB ---
    String snapshot() {
        return jdbc.queryForList("SELECT * FROM funds WHERE created_by=? ORDER BY id",acc).toString()
            +jdbc.queryForList("SELECT * FROM fund_entries WHERE fund_id IN (SELECT id FROM funds WHERE created_by=?) ORDER BY id",acc)
            +jdbc.queryForList("SELECT * FROM fund_publications WHERE fund_id IN (SELECT id FROM funds WHERE created_by=?) ORDER BY fund_id,month_start",acc)
            +jdbc.queryForList("SELECT * FROM audit_log WHERE actor_user_id IN (?,?,?,?) ORDER BY id",acc,adm1,adm2,res);
    }
    String lockedThrough(long f) { return jdbc.queryForObject("SELECT CAST(locked_through AS CHAR) FROM funds WHERE id=?",String.class,f); }
    long publicationRows(long f) { return jdbc.queryForObject("SELECT COUNT(*) FROM fund_publications WHERE fund_id=?",Long.class,f); }
    long audits(String action) { return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?) AND action=?",Long.class,adm1,adm2,action); }
    void figures(JsonNode v,String opening,String income,String expense,String closing,boolean negative) {
        for(String key:List.of("openingBalance","totalIncome","totalExpense","closingBalance")) assertTrue(v.get(key).isString(),key);
        assertEquals(opening,v.get("openingBalance").asString()); assertEquals(income,v.get("totalIncome").asString());
        assertEquals(expense,v.get("totalExpense").asString()); assertEquals(closing,v.get("closingBalance").asString());
        assertEquals(negative,v.get("negative").asBoolean());
    }
    List<String> months(JsonNode rows) { List<String> out=new ArrayList<>(); for(JsonNode x:rows) out.add(x.get("month").asString()); return out; }

    // --- đồng thời ---
    List<MvcResult> race(Callable<MvcResult> first,Callable<MvcResult> second) throws Exception {
        var pool=Executors.newFixedThreadPool(2); var start=new CountDownLatch(1); var ready=new CountDownLatch(2);
        try {
            var one=pool.submit(() -> { ready.countDown(); assertTrue(start.await(20,TimeUnit.SECONDS)); return first.call(); });
            var two=pool.submit(() -> { ready.countDown(); assertTrue(start.await(20,TimeUnit.SECONDS)); return second.call(); });
            assertTrue(ready.await(20,TimeUnit.SECONDS)); start.countDown();
            return List.of(one.get(20,TimeUnit.SECONDS),two.get(20,TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }
    static int http(MvcResult v) { return v.getResponse().getStatus(); }
    static void execute(java.sql.Connection c,String sql,Object... args) throws Exception {
        try(var s=c.prepareStatement(sql)) { for(int i=0;i<args.length;i++) s.setObject(i+1,args[i]); s.execute(); }
    }
    @FunctionalInterface interface SqlChange { void apply(java.sql.Connection c) throws Exception; }
    /** Giữ khóa dòng quỹ, đợi request bị chặn ở đúng câu FOR UPDATE, đổi dữ liệu rồi commit. */
    MvcResult whileFundLocked(long f,SqlChange change,Callable<MvcResult> request) throws Exception {
        var pool=Executors.newSingleThreadExecutor();
        try(var c=dataSource.getConnection()) { c.setAutoCommit(false); try {
            execute(c,"SELECT id FROM funds WHERE id=? FOR UPDATE",f);
            var result=pool.submit(request); long until=System.nanoTime()+TimeUnit.SECONDS.toNanos(10); boolean seen=false;
            while(!seen && System.nanoTime()<until && !result.isDone()) {
                seen=jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID<>CONNECTION_ID() AND INFO LIKE ?",Long.class,LOCK_SQL)>0;
                if(!seen) java.util.concurrent.locks.LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(20));
            }
            assertTrue(seen,"request did not wait for the fund lock");
            change.apply(c); c.commit(); return result.get(20,TimeUnit.SECONDS);
        } finally { c.rollback(); c.setAutoCommit(true); } } finally { pool.shutdownNow(); }
    }

    @Test void qa01_formula() throws Exception {
        long f=fund();
        approved(f,"INCOME","500000","2026-10-20"); approved(f,"EXPENSE","300000","2026-10-31");
        approved(f,"INCOME","200000","2026-11-01"); approved(f,"EXPENSE","2000000","2026-11-30"); approved(f,"INCOME","50000","2026-12-01");
        long rejected=pending(f,"EXPENSE","77","2026-11-15"); ok(post(d1,"/api/v1/fund-entries/"+rejected+"/reject","{\"version\":0,\"reason\":\"Sai\"}"),200);
        long cancelled=approved(f,"INCOME","88","2026-11-15"); ok(cancel(cancelled),200);
        var october=published(f,"2026-10"); assertEquals(REPORT_KEYS,october.propertyNames());
        assertEquals(f,october.get("fundId").asLong()); assertEquals(marker,october.get("fundName").asString()); assertEquals("2026-10",october.get("month").asString()); assertEquals(NOW.toString(),october.get("publishedAt").asString());
        figures(october,"1000000","500000","300000","1200000",false);
        var november=published(f,"2026-11"); figures(november,"1200000","200000","2000000","-600000",true);
        assertEquals(1,november.get("expenses").size()); assertTrue(november.get("expenses").get(0).get("amount").isString()); assertEquals("2000000",november.get("expenses").get(0).get("amount").asString());
        assertEquals("2026-11-30",lockedThrough(f));
        assertEquals(november,report(f,"2026-11"));
        long zero=fund("zero","100"); approved(zero,"EXPENSE","100","2026-10-20");
        figures(published(zero,"2026-10"),"100","0","100","0",false);
    }
    @Test void qa02_emptyMonthLargeNumbers() throws Exception {
        long f=fund("","0"); approved(f,"INCOME","999999999999999999","2026-10-20"); approved(f,"INCOME","999999999999999999","2026-10-20");
        figures(published(f,"2026-10"),"0","1999999999999999998","0","1999999999999999998",false);
        var november=published(f,"2026-11"); figures(november,"1999999999999999998","0","0","1999999999999999998",false);
        assertTrue(november.get("expenses").isArray()); assertEquals(0,november.get("expenses").size());
    }
    @Test void qa03_lockedAfterPublication() throws Exception {
        long f=fund(),e=approved(f,"EXPENSE","100","2026-11-10"); published(f,"2026-11"); var before=report(f,"2026-11");
        code(createEntry(f,"EXPENSE","5","2026-11-30"),409,"FUND_MONTH_LOCKED");
        long later=pending(f,"EXPENSE","5","2026-12-01");
        code(cancel(e),409,"FUND_MONTH_LOCKED");
        ok(approve(later),200); assertEquals(before,report(f,"2026-11"));
    }
    @Test void qa04_pendingEntries() throws Exception {
        long f=fund(),october=pending(f,"EXPENSE","1","2026-10-20"); pending(f,"EXPENSE","1","2026-12-01");
        String before=snapshot(); code(publish(d1,f,"2026-11"),409,"FUND_HAS_PENDING_ENTRIES"); assertEquals(before,snapshot());
        ok0(call(HttpMethod.DELETE,a,"/api/v1/fund-entries/"+october,null,true),204);
        figures(published(f,"2026-11"),"1000000","0","0","1000000",false);
    }
    void ok0(MvcResult v,int status) throws Exception { assertEquals(status,http(v),v.getResponse().getContentAsString()); }
    @Test void qa05_monthBounds() throws Exception {
        long f=fund();
        code(publish(d1,f,"2026-12"),409,"FUND_MONTH_NOT_ENDED"); code(publish(d1,f,"2027-01"),409,"FUND_MONTH_NOT_ENDED");
        code(publish(d1,f,"2026-09"),409,"FUND_MONTH_BEFORE_START"); published(f,"2026-10");
        long g=fund("g","0");
        when(clock.instant()).thenReturn(Instant.parse("2026-11-30T16:59:59Z")); code(publish(d1,g,"2026-11"),409,"FUND_MONTH_NOT_ENDED");
        when(clock.instant()).thenReturn(Instant.parse("2026-11-30T17:00:00Z")); published(g,"2026-11");
    }
    @Test void qa06_fundStatus() throws Exception {
        long p=pendingFund("p","0"); code(publish(d1,p,"2026-11"),409,"FUND_NOT_APPROVED");
        ok(post(d1,"/api/v1/funds/"+p+"/reject","{\"reason\":\"Sai\"}"),200); code(publish(d1,p,"2026-11"),409,"FUND_NOT_APPROVED");
        long f=fund(); ok(post(d1,"/api/v1/funds/"+f+"/stop",null),200); code(publish(d1,f,"2026-11"),409,"FUND_STOPPED"); assertEquals(0,publicationRows(f));
        ok(post(d1,"/api/v1/funds/"+f+"/reopen",null),200); published(f,"2026-11");
        ok(post(d1,"/api/v1/funds/"+f+"/stop",null),200); report(f,"2026-11");
    }
    @Test void qa07_skipAndDuplicate() throws Exception {
        long f=fund(); published(f,"2026-11");
        String before=snapshot(); code(publish(d1,f,"2026-11"),409,"FUND_MONTH_PUBLISHED"); assertEquals(before,snapshot());
        published(f,"2026-10"); assertEquals("2026-11-30",lockedThrough(f));
    }
    @Test void qa08_invalidInput() throws Exception {
        long f=fund(); String before=snapshot();
        for(String data:List.of("{}","{\"month\":202611}","{\"month\":\"2026-13\"}","{\"month\":\"2026-1\"}","{\"month\":\"1999-12\"}","{\"month\":\"2026-11\",\"x\":1}","[]"))
            code(post(d1,publications(f),data),400,"VALIDATION");
        String valid="{\"month\":\"2026-11\"}";
        code(mvc.perform(request(HttpMethod.POST,publications(f)).with(d1).with(csrf()).contentType(MediaType.TEXT_PLAIN).content(valid)).andReturn(),400,"VALIDATION");
        code(post(d1,publications(f),valid+" ".repeat(16385-valid.length())),400,"VALIDATION");
        code(publish(d1,Long.MAX_VALUE,"2026-11"),404,"FUND_NOT_FOUND");
        assertEquals(before,snapshot());
    }
    @Test void qa09_residentSeesOnlyPublished() throws Exception {
        long f=fund(),g=fund("hidden","0"); published(f,"2026-11");
        var list=ok(get(r,"/api/v1/resident/funds"),200);
        assertEquals(json.readTree(json.writeValueAsString(List.of(Map.of("id",f,"name",marker,"months",List.of("2026-11"))))),list);
        Set<String> bodies=new HashSet<>();
        for(String path:List.of(reportPath(f,"2026-10"),reportPath(g,"2026-11"),reportPath(Long.MAX_VALUE,"2026-11"))) {
            var v=get(r,path); code(v,404,"FUND_REPORT_NOT_FOUND");
            var node=(ObjectNode)body(v); node.remove("requestId"); node.remove("timestamp"); node.remove("path"); node.remove("instance"); bodies.add(node.toString());
            assertFalse(v.getResponse().getContentAsString().contains(marker+"hidden"));
        }
        assertEquals(1,bodies.size(),bodies.toString());
        code(get(r,reportPath(f,"abc")),400,"INVALID_FILTER");
        code(get(r,reportPath(f,"2026-11")+"?x=1"),400,"INVALID_FILTER");
        code(get(r,"/api/v1/resident/funds?x=1"),400,"INVALID_FILTER");
        code(get(a,publications(f)+"?x=1"),400,"INVALID_FILTER");
    }
    @Test void qa10_returnedFields() throws Exception {
        long f=fund();
        String path="/api/v1/funds/"+f+"/entries";
        long in=ok(post(a,path,entryBody("INCOME","5","2026-11-20","VOUIN"+marker,"INDESC"+marker,"LATEIN"+marker)),201).get("id").asLong();
        long first=ok(post(a,path,entryBody("EXPENSE","1","2026-11-20","VOU"+marker,"DESC1"+marker,"LATE"+marker)),201).get("id").asLong();
        long second=ok(post(a,path,entryBody("EXPENSE","2","2026-11-20","VOU"+marker,"DESC2"+marker,"LATE"+marker)),201).get("id").asLong();
        long newer=ok(post(a,path,entryBody("EXPENSE","3","2026-11-25","VOU"+marker,"DESC3"+marker,"LATE"+marker)),201).get("id").asLong();
        long oldest=ok(post(a,path,entryBody("EXPENSE","4","2026-11-18","VOU"+marker,"DESC4"+marker,"LATE"+marker)),201).get("id").asLong();
        for(long e:List.of(in,first,second,newer,oldest)) ok(approve(e),200);
        published(f,"2026-11");
        var v=get(r,reportPath(f,"2026-11")); var report=ok(v,200);
        assertEquals(REPORT_KEYS,report.propertyNames());
        List<String> amounts=new ArrayList<>();
        for(JsonNode x:report.get("expenses")) { assertEquals(EXPENSE_KEYS,x.propertyNames()); assertTrue(x.get("amount").isString()); amounts.add(x.get("amount").asString()); }
        assertEquals(List.of("3","2","1","4"),amounts);
        assertEquals("DESC3"+marker,report.get("expenses").get(0).get("description").asString());
        assertEquals("Sửa chữa",report.get("expenses").get(0).get("category").asString());
        assertEquals("2026-11-25",report.get("expenses").get(0).get("entryDate").asString());
        String raw=v.getResponse().getContentAsString(StandardCharsets.UTF_8);
        for(String secret:List.of("VOU","LATE","INDESC")) assertFalse(raw.contains(secret),secret);
        for(var response:List.of(v,get(r,"/api/v1/resident/funds"),get(a,publications(f))))
            assertEquals("no-store",response.getResponse().getHeader("Cache-Control"));
    }
    @Test void qa11_householdAndAccount() throws Exception {
        long f=fund(); published(f,"2026-11");
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'INACTIVE',NOW(6),NOW(6))",marker,marker);
        jdbc.update("UPDATE users SET household_id=(SELECT id FROM households WHERE household_code=?) WHERE id=?",marker,res);
        ok(get(r,"/api/v1/resident/funds"),200); report(f,"2026-11");
        jdbc.update("UPDATE users SET status='INACTIVE' WHERE id=?",res);
        ok0(get(r,"/api/v1/resident/funds"),401); ok0(get(r,reportPath(f,"2026-11")),401);
    }
    record Route(HttpMethod method,String path,String data,Set<String> roles) { }
    @Test void qa12_permissions() throws Exception {
        long f=fund(); published(f,"2026-10");
        var routes=List.of(new Route(HttpMethod.POST,publications(f),"{\"month\":\"2026-11\"}",Set.of("ADMIN")),
            new Route(HttpMethod.GET,publications(f),null,Set.of("ADMIN","ACCOUNTANT")),
            new Route(HttpMethod.POST,hidePath(f,"2026-10"),"{\"reason\":\"x\"}",Set.of("ADMIN")),
            new Route(HttpMethod.GET,"/api/v1/resident/funds",null,Set.of("RESIDENT")),
            new Route(HttpMethod.GET,reportPath(f,"2026-10"),null,Set.of("RESIDENT")));
        String before=snapshot();
        Map<String,RequestPostProcessor> users=Map.of("ADMIN",d1,"ACCOUNTANT",a,"RESIDENT",r);
        for(var route:routes) {
            denied(call(route.method(),null,route.path(),route.data(),true),401);
            for(var user:users.entrySet()) if(!route.roles().contains(user.getKey())) denied(call(route.method(),user.getValue(),route.path(),route.data(),true),403);
            if(route.method()==HttpMethod.POST) denied(call(route.method(),d1,route.path(),route.data(),false),403);
        }
        assertEquals(before,snapshot());
    }
    void denied(MvcResult v,int status) throws Exception { ok0(v,status); assertFalse(v.getResponse().getContentAsString().contains(marker)); }
    @Test void qa13_staffList() throws Exception {
        long f=fund(); published(f,"2026-10"); published(f,"2026-11");
        for(var who:List.of(a,d1)) {
            var list=ok(get(who,publications(f)),200); assertEquals(List.of("2026-11","2026-10"),months(list));
            for(JsonNode x:list) { assertEquals(PUBLICATION_KEYS,x.propertyNames()); assertEquals(NOW.toString(),x.get("publishedAt").asString()); assertTrue(x.get("hiddenAt").isNull()); assertTrue(x.get("hiddenReason").isNull()); }
        }
        code(get(a,publications(Long.MAX_VALUE)),404,"FUND_NOT_FOUND");
    }
    @Test void qa14_auditRollback() throws Exception {
        long f=fund();
        AuditService target=org.springframework.test.util.AopTestUtils.getUltimateTargetObject(audit);
        doThrow(new IllegalStateException("audit failure")).when(target).record(anyLong(),eq("FUND_MONTH_PUBLISHED"),anyString(),anyString(),any());
        String before=snapshot(); ok0(publish(d1,f,"2026-11"),500); assertEquals(before,snapshot()); assertNull(lockedThrough(f));
        reset(target); published(f,"2026-11"); assertEquals(1,audits("FUND_MONTH_PUBLISHED"));
        var row=jdbc.queryForMap("SELECT entity_type,entity_id,changes FROM audit_log WHERE actor_user_id=? AND action='FUND_MONTH_PUBLISHED'",adm1);
        assertEquals("Fund",row.get("entity_type")); assertEquals(Long.toString(f),row.get("entity_id")); assertEquals(json.readTree("{\"month\":\"2026-11\"}"),json.readTree((String)row.get("changes")));
        doThrow(new IllegalStateException("audit failure")).when(target).record(anyLong(),eq("FUND_MONTH_HIDDEN"),anyString(),anyString(),any());
        before=snapshot(); ok0(hide(d1,f,"2026-11"),500); assertEquals(before,snapshot()); report(f,"2026-11");
        reset(target); ok(hide(d1,f,"2026-11"),200);
        doThrow(new IllegalStateException("audit failure")).when(target).record(anyLong(),eq("FUND_MONTH_PUBLISHED"),anyString(),anyString(),any());
        before=snapshot(); ok0(publish(d1,f,"2026-11"),500); assertEquals(before,snapshot());
        code(get(r,reportPath(f,"2026-11")),404,"FUND_REPORT_NOT_FOUND");
    }
    @Test void qa15_publishWaitsForApproval() throws Exception {
        long f=fund(),e=pending(f,"EXPENSE","300","2026-11-10");
        var result=whileFundLocked(f,c -> execute(c,"UPDATE fund_entries SET status='APPROVED',decided_by=?,decided_at=NOW(6) WHERE id=?",adm2,e),() -> publish(d1,f,"2026-11"));
        assertEquals("300",ok(result,201).get("totalExpense").asString());
    }
    @Test void qa16_publishWaitsForStop() throws Exception {
        long f=fund(),before=audits("FUND_MONTH_PUBLISHED");
        var result=whileFundLocked(f,c -> execute(c,"UPDATE funds SET status='STOPPED' WHERE id=?",f),() -> publish(d1,f,"2026-11"));
        code(result,409,"FUND_STOPPED"); assertEquals(0,publicationRows(f)); assertNull(lockedThrough(f)); assertEquals(before,audits("FUND_MONTH_PUBLISHED"));
    }
    @Test void qa17_races() throws Exception {
        for(int i=0;i<5;i++) {
            long f=fund("a"+i,"1000"),e=pending(f,"EXPENSE","300","2026-11-10");
            var results=race(() -> publish(d1,f,"2026-11"),() -> approve(e));
            ok0(results.get(1),200);
            if(http(results.get(0))==201) assertEquals("300",body(results.get(0)).get("totalExpense").asString()); else code(results.get(0),409,"FUND_HAS_PENDING_ENTRIES");

            long g=fund("b"+i,"1000");
            results=race(() -> publish(d1,g,"2026-11"),() -> createEntry(g,"EXPENSE","1","2026-11-10"));
            if(http(results.get(0))==201) code(results.get(1),409,"FUND_MONTH_LOCKED"); else { code(results.get(0),409,"FUND_HAS_PENDING_ENTRIES"); ok0(results.get(1),201); }

            long h=fund("c"+i,"0"),before=audits("FUND_MONTH_PUBLISHED");
            results=race(() -> publish(d1,h,"2026-11"),() -> publish(d2,h,"2026-11"));
            assertEquals(List.of(201,409),results.stream().map(FundPublicationIT::http).sorted().toList());
            code(results.stream().filter(x -> http(x)==409).findFirst().orElseThrow(),409,"FUND_MONTH_PUBLISHED");
            assertEquals(before+1,audits("FUND_MONTH_PUBLISHED"));

            long k=fund("d"+i,"0");
            results=race(() -> publish(d1,k,"2026-10"),() -> publish(d2,k,"2026-11"));
            ok0(results.get(0),201); ok0(results.get(1),201); assertEquals("2026-11-30",lockedThrough(k));

            long hidden=audits("FUND_MONTH_HIDDEN");
            results=race(() -> hide(d1,k,"2026-11"),() -> hide(d2,k,"2026-11"));
            assertEquals(List.of(200,409),results.stream().map(FundPublicationIT::http).sorted().toList());
            code(results.stream().filter(x -> http(x)==409).findFirst().orElseThrow(),409,"FUND_MONTH_HIDDEN");
            assertEquals(hidden+1,audits("FUND_MONTH_HIDDEN"));
        }
    }
    void constraint(int code,String name,org.junit.jupiter.api.function.Executable operation) {
        Throwable x=assertThrows(org.springframework.dao.DataAccessException.class,operation);
        while(x!=null && !(x instanceof java.sql.SQLException)) x=x.getCause();
        var sql=(java.sql.SQLException)Objects.requireNonNull(x); assertEquals(code,sql.getErrorCode(),sql.getMessage()); assertTrue(sql.getMessage().contains(name),sql.getMessage());
    }
    @Test void qa18_upgradeFrom23() throws Exception {
        String schema="qa_pub_"+UUID.randomUUID().toString().replace("-","");
        try(AutoCloseable drop=() -> jdbc.execute("DROP DATABASE IF EXISTS "+schema)) {
            org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).createSchemas(true).target("23").load().migrate();
            try(var c=dataSource.getConnection()) {
                String original=c.getCatalog(); c.setCatalog(schema);
                try {
                    var old=new JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(c,true));
                    old.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),'old','test','test','ACTIVE',NOW(6),NOW(6))");
                    old.update("INSERT INTO funds(name,opening_balance,start_date,status,locked_through,created_by,created_at) VALUES('f',0,'2026-01-01','PENDING',NULL,(SELECT id FROM users LIMIT 1),NOW(6))");
                    old.update("INSERT INTO fund_entries(fund_id,type,amount,entry_date,voucher_no,description,status,created_by,created_at) VALUES((SELECT id FROM funds LIMIT 1),'INCOME',1,'2026-01-01','v','d','PENDING',(SELECT id FROM users LIMIT 1),NOW(6))");
                    var users=old.queryForList("SELECT * FROM users"); var funds=old.queryForList("SELECT * FROM funds"); var entries=old.queryForList("SELECT * FROM fund_entries");
                    org.flywaydb.core.Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).load().migrate();
                    assertEquals("25",old.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class));
                    var usersAfter=old.queryForList("SELECT * FROM users"); usersAfter.forEach(row -> assertEquals(0, row.remove("password_version"))); assertEquals(users,usersAfter); assertEquals(funds,old.queryForList("SELECT * FROM funds")); assertEquals(entries,old.queryForList("SELECT * FROM fund_entries"));
                    assertEquals(0,old.queryForObject("SELECT COUNT(*) FROM fund_publications",Integer.class));
                    String insert="INSERT INTO fund_publications(fund_id,month_start,published_by,published_at) VALUES((SELECT id FROM funds LIMIT 1),?,(SELECT id FROM users LIMIT 1),NOW(6))";
                    old.update(insert,"2026-01-01");
                    constraint(1062,"PRIMARY",() -> old.update(insert,"2026-01-01"));
                    constraint(3819,"ck_fund_publication_month",() -> old.update(insert,"2026-02-02"));
                    constraint(3819,"ck_fund_publication_hidden",() -> old.update("UPDATE fund_publications SET hidden=TRUE"));
                } finally { c.setCatalog(original); }
            }
        } catch(Exception failure) {
            for(Throwable cause=failure;cause!=null;cause=cause.getCause()) if(cause instanceof java.sql.SQLException sql && (sql.getErrorCode()==1044 || sql.getErrorCode()==1142)) Assumptions.abort("BLOCKED qa18: MySQL lacks CREATE DATABASE privilege");
            throw failure;
        }
    }
    @Test void qa19_hideAndRepublish() throws Exception {
        long f=fund(); approved(f,"EXPENSE","300","2026-11-10"); published(f,"2026-11"); var before=report(f,"2026-11");
        var hidden=ok(hide(d1,f,"2026-11"),200); assertEquals(PUBLICATION_KEYS,hidden.propertyNames()); assertEquals("Ẩn "+marker,hidden.get("hiddenReason").asString());
        for(JsonNode item:ok(get(r,"/api/v1/resident/funds"),200)) assertNotEquals(f,item.get("id").asLong());
        code(get(r,reportPath(f,"2026-11")),404,"FUND_REPORT_NOT_FOUND");
        code(createEntry(f,"EXPENSE","1","2026-11-30"),409,"FUND_MONTH_LOCKED"); assertEquals("2026-11-30",lockedThrough(f));
        var row=ok(get(a,publications(f)),200).get(0); assertEquals(NOW.toString(),row.get("hiddenAt").asString()); assertEquals("Ẩn "+marker,row.get("hiddenReason").asString());
        String snapshot=snapshot(); code(hide(d1,f,"2026-11"),409,"FUND_MONTH_HIDDEN"); assertEquals(snapshot,snapshot());
        when(clock.instant()).thenReturn(NOW.plusSeconds(60));
        var again=ok(publish(d2,f,"2026-11"),201); assertEquals(NOW.plusSeconds(60).toString(),again.get("publishedAt").asString());
        var dbRow=jdbc.queryForMap("SELECT published_by,hidden,hidden_by,hidden_at,hidden_reason FROM fund_publications WHERE fund_id=? AND month_start=?",f,"2026-11-01");
        assertEquals(adm2,((Number)dbRow.get("published_by")).longValue()); assertEquals(false,dbRow.get("hidden"));
        assertEquals(adm1,((Number)dbRow.get("hidden_by")).longValue()); assertNotNull(dbRow.get("hidden_at")); assertEquals("Ẩn "+marker,dbRow.get("hidden_reason"));
        var expected=(ObjectNode)before.deepCopy(); expected.put("publishedAt",again.get("publishedAt").asString()); assertEquals(expected,report(f,"2026-11"));
        row=ok(get(a,publications(f)),200).get(0); assertTrue(row.get("hiddenAt").isNull()); assertTrue(row.get("hiddenReason").isNull());
        assertEquals(1,audits("FUND_MONTH_HIDDEN")); assertEquals(2,audits("FUND_MONTH_PUBLISHED"));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?) AND changes LIKE ?",Integer.class,adm1,adm2,"%"+marker+"%"));
    }
    @Test void qa20_hideValidation() throws Exception {
        long f=fund(); published(f,"2026-11"); String before=snapshot();
        for(String data:List.of("{}","{\"reason\":\"\"}","{\"reason\":\"  \"}",json.writeValueAsString(Map.of("reason","a".repeat(256))),"{\"reason\":\"x\",\"y\":1}"))
            code(post(d1,hidePath(f,"2026-11"),data),400,"VALIDATION");
        code(hide(d1,f,"abc"),400,"INVALID_FILTER");
        code(hide(d1,f,"2026-10"),404,"FUND_REPORT_NOT_FOUND");
        code(hide(d1,Long.MAX_VALUE,"2026-11"),404,"FUND_NOT_FOUND");
        assertEquals(before,snapshot());
        ok(post(d1,"/api/v1/funds/"+f+"/stop",null),200);
        ok(post(d1,hidePath(f,"2026-11"),json.writeValueAsString(Map.of("reason","a".repeat(255)))),200);
        code(publish(d1,f,"2026-11"),409,"FUND_STOPPED");
    }
}
