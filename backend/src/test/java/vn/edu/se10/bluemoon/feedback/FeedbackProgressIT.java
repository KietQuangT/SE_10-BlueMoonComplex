package vn.edu.se10.bluemoon.feedback;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.imageio.ImageIO;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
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

/** V2-33: tiến độ và người phụ trách phản ánh (qa01..qa15 của hợp đồng). */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties="app.reminder.enabled=false")
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class FeedbackProgressIT {
    static final String START_TITLE="Phản ánh đang được xử lý", DONE_TITLE="Phản ánh đã hoàn thành";
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;
    @Autowired PasswordEncoder encoder;
    @MockitoBean Clock clock;
    @MockitoSpyBean AuditService audit;
    @MockitoSpyBean vn.edu.se10.bluemoon.notification.application.NotificationWriter writer;
    final JsonMapper json=JsonMapper.builder().build();
    final Instant base=Instant.parse("2026-12-12T00:00:00Z");
    String marker; long houseA,houseB,a1,a2,b1,admin,admin2,accountant;
    RequestPostProcessor ra1,ra2,rb1,adm,adm2,acc;

    @BeforeEach void setup() {
        when(clock.instant()).thenReturn(base);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        marker="fp"+UUID.randomUUID().toString().replace("-","").substring(0,16);
        houseA=home("a"); houseB=home("b");
        a1=user("a1","RESIDENT",houseA); a2=user("a2","RESIDENT",houseA); b1=user("b1","RESIDENT",houseB);
        admin=user("adm","ADMIN",null); admin2=user("adm2","ADMIN",null); accountant=user("acc","ACCOUNTANT",null);
        ra1=auth(a1,"RESIDENT",houseA); ra2=auth(a2,"RESIDENT",houseA); rb1=auth(b1,"RESIDENT",houseB);
        adm=auth(admin,"ADMIN",null); adm2=auth(admin2,"ADMIN",null); acc=auth(accountant,"ACCOUNTANT",null);
    }
    @AfterEach void cleanup() {
        reset(audit);
        String mine="(SELECT id FROM users WHERE username LIKE ?)";
        jdbc.update("DELETE FROM notifications WHERE target_user_id IN "+mine+" OR created_by IN "+mine,marker+"%",marker+"%");
        jdbc.update("DELETE FROM notifications WHERE target_household_id IN (SELECT id FROM households WHERE household_code LIKE ?)",marker+"%");
        jdbc.update("DELETE FROM notifications WHERE feedback_id IN (SELECT id FROM feedback WHERE created_by IN "+mine+")",marker+"%");
        jdbc.update("DELETE FROM SPRING_SESSION WHERE PRINCIPAL_NAME LIKE ?",marker+"%");
        jdbc.update("DELETE i FROM feedback_images i JOIN feedback f ON i.feedback_id=f.id WHERE f.created_by IN "+mine,marker+"%");
        jdbc.update("DELETE FROM feedback WHERE created_by IN "+mine,marker+"%");
        jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN "+mine,marker+"%");
        jdbc.update("DELETE FROM users WHERE username LIKE ?",marker+"%");
        jdbc.update("DELETE FROM households WHERE household_code LIKE ?",marker+"%");
    }
    long home(String suffix) { String code=marker+suffix; jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",code,code); return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,code); }
    long user(String suffix,String role,Long house) { String name=marker+suffix; jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code=?),?,?, 'test','ACTIVE',?,NOW(6),NOW(6))",role,name,encoder.encode("test-only-pass"),house); return jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,name); }
    RequestPostProcessor auth(long id,String role,Long house) { var principal=new AuthenticatedUser(id,"test","test",role,house,false); return authentication(UsernamePasswordAuthenticationToken.authenticated(principal,null,List.of(new SimpleGrantedAuthority("ROLE_"+role)))); }
    byte[] png() throws Exception { var out=new ByteArrayOutputStream(); assertTrue(ImageIO.write(new BufferedImage(5,5,BufferedImage.TYPE_INT_RGB),"png",out)); return out.toByteArray(); }
    MvcResult submit(RequestPostProcessor who,String text,boolean withImage) throws Exception {
        var req=multipart("/api/v1/resident/feedback").param("description",text);
        if (withImage) req.file(new MockMultipartFile("images","x.png","image/png",png()));
        return mvc.perform(req.with(who).with(csrf().asHeader())).andReturn();
    }
    long sent(RequestPostProcessor who,String text,boolean withImage) throws Exception { var r=submit(who,text,withImage); status(r,201); return body(r).get("id").asLong(); }
    MvcResult start(RequestPostProcessor who,long id,String content) throws Exception { var req=post("/api/v1/feedback/"+id+"/start").with(who).with(csrf()); if (content!=null) req.contentType(MediaType.APPLICATION_JSON).content(content); return mvc.perform(req).andReturn(); }
    MvcResult start(RequestPostProcessor who,long id,String assignee,boolean ignored) throws Exception { return start(who,id,"{\"assignee\":"+json.writeValueAsString(assignee)+"}"); }
    MvcResult complete(RequestPostProcessor who,long id) throws Exception { return mvc.perform(post("/api/v1/feedback/"+id+"/complete").with(who).with(csrf())).andReturn(); }
    MvcResult getAs(RequestPostProcessor who,String path) throws Exception { return mvc.perform(get(path).with(who)).andReturn(); }
    JsonNode body(MvcResult r) throws Exception { return json.readTree(r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8)); }
    void status(MvcResult r,int status) throws Exception { assertEquals(status,r.getResponse().getStatus(),r.getResponse().getContentAsString()); }
    void code(MvcResult r,int status,String code) throws Exception { status(r,status); assertEquals(code,body(r).get("code").asString()); }
    long insertFeedback(long owner,long house,String state,String assignee,Instant completed) { jdbc.update("INSERT INTO feedback(household_id,created_by,description,status,created_at,completed_at,assignee) VALUES(?,?,'desc',?,?,?,?)",house,owner,state,Timestamp.from(base),completed==null?null:Timestamp.from(completed),assignee); return jdbc.queryForObject("SELECT LAST_INSERT_ID()",Long.class); }
    void insertNotification(String type,Long house,Long user,Long createdBy,Long feedback,String fstatus) {
        jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,target_user_id,idempotency_key,request_fingerprint,created_by,created_at,feedback_id,feedback_status) VALUES('t','b',0,?,?,?,?,?,?,NOW(6),?,?)",
                type,house,user,createdBy==null?null:UUID.randomUUID().toString(),createdBy==null?null:"f".repeat(64),createdBy,feedback,fstatus);
    }
    Map<String,Object> row(long id) { return jdbc.queryForMap("SELECT status,assignee,completed_at FROM feedback WHERE id=?",id); }
    int notifications(long feedback) { return jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE feedback_id=?",Integer.class,feedback); }
    int audits(long feedback,String action) { return jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='Feedback' AND entity_id=? AND action=?",Integer.class,Long.toString(feedback),action); }
    void untouched(long feedback,String status,String assignee) { assertEquals(status,row(feedback).get("status")); assertEquals(assignee,row(feedback).get("assignee")); assertEquals("COMPLETED".equals(status),row(feedback).get("completed_at")!=null); assertEquals(0,notifications(feedback)); assertEquals(0,audits(feedback,"FEEDBACK_STARTED")+audits(feedback,"FEEDBACK_COMPLETED")); }
    void constraint(int errorCode,String constraint,org.junit.jupiter.api.function.Executable action) {
        var failure=assertThrows(org.springframework.dao.DataAccessException.class,action);
        Throwable cause=failure;
        while (cause!=null && !(cause instanceof java.sql.SQLException)) cause=cause.getCause();
        assertInstanceOf(java.sql.SQLException.class,cause);
        var sql=(java.sql.SQLException)cause;
        assertEquals(errorCode,sql.getErrorCode()); assertTrue(sql.getMessage().contains(constraint),sql.getMessage());
    }

    @Test void qa01_schemaConstraints() {
        long f=insertFeedback(a1,houseA,"NEW",null,null);
        constraint(1406,"assignee",()->jdbc.update("UPDATE feedback SET assignee=? WHERE id=?","x".repeat(101),f));
        constraint(3819,"ck_notification_feedback",()->insertNotification("ACCOUNT",null,a1,null,f,null));
        constraint(3819,"ck_notification_feedback",()->insertNotification("ACCOUNT",null,a1,null,f,"NEW"));
        constraint(3819,"ck_notification_source",()->insertNotification("ACCOUNT",null,a1,admin,f,"IN_PROGRESS"));
        constraint(3819,"ck_notification_source",()->insertNotification("HOUSEHOLD",houseA,null,null,f,"IN_PROGRESS"));
        constraint(1452,"fk_notification_feedback",()->insertNotification("ACCOUNT",null,a1,null,Long.MAX_VALUE,"IN_PROGRESS"));
        insertNotification("ACCOUNT",null,a1,null,f,"IN_PROGRESS");
        constraint(1062,"uq_notification_feedback_status",()->insertNotification("ACCOUNT",null,a1,null,f,"IN_PROGRESS"));
        insertNotification("ACCOUNT",null,a1,null,f,"COMPLETED");
        insertNotification("ACCOUNT",null,a1,admin,null,null);
        jdbc.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,created_at,reminder_date,reminder_debt,reminder_credit,reminder_due_date) VALUES('t','b',1,'HOUSEHOLD',?,NOW(6),'2026-12-01',100,0,'2026-11-01')",houseA);
        assertEquals(2,notifications(f));
    }
    @Test void qa02_migrateFrom19() throws Exception {
        String schema="qa_progress_"+UUID.randomUUID().toString().replace("-","");
        try (AutoCloseable dropSchema=()->jdbc.execute("DROP DATABASE IF EXISTS "+schema)) {
            Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).createSchemas(true).target("19").load().migrate();
            try(var c=dataSource.getConnection()) {
                String original=c.getCatalog(); c.setCatalog(schema);
                try {
                    var old=new JdbcTemplate(new org.springframework.jdbc.datasource.SingleConnectionDataSource(c,true));
                    old.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES('old','old',50,'ACTIVE',NOW(6),NOW(6))");
                    old.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),'old','test','test','ACTIVE',(SELECT id FROM households LIMIT 1),NOW(6),NOW(6))");
                    old.update("INSERT INTO feedback(household_id,created_by,description,status,created_at) VALUES((SELECT id FROM households LIMIT 1),(SELECT id FROM users LIMIT 1),'d','NEW',NOW(6))");
                    old.update("INSERT INTO notifications(title,body,urgent,target_type,idempotency_key,request_fingerprint,created_by,created_at) VALUES('t','b',0,'ALL',?,?,(SELECT id FROM users LIMIT 1),NOW(6))",UUID.randomUUID().toString(),"f".repeat(64));
                    old.update("INSERT INTO notifications(title,body,urgent,target_type,target_household_id,created_at,reminder_date,reminder_debt,reminder_credit,reminder_due_date) VALUES('t','b',1,'HOUSEHOLD',(SELECT id FROM households LIMIT 1),NOW(6),'2026-12-01',100,0,'2026-11-01')");
                    var h=old.queryForList("SELECT * FROM households"); var u=old.queryForList("SELECT * FROM users"); var f=old.queryForList("SELECT * FROM feedback");
                    var n=old.queryForList("SELECT id,title,body,urgent,target_type,created_by,reminder_date,reminder_debt FROM notifications ORDER BY id");
                    Flyway.configure().dataSource(dataSource).schemas(schema).defaultSchema(schema).load().migrate();
                    assertEquals("25",old.queryForObject("SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1",String.class));
                    assertEquals(h,old.queryForList("SELECT * FROM households")); var usersAfter=old.queryForList("SELECT * FROM users"); usersAfter.forEach(row -> assertEquals(0, row.remove("password_version"))); assertEquals(u,usersAfter);
                    assertEquals(n,old.queryForList("SELECT id,title,body,urgent,target_type,created_by,reminder_date,reminder_debt FROM notifications ORDER BY id"));
                    var after=old.queryForMap("SELECT * FROM feedback"); assertNull(after.remove("assignee")); assertEquals(f.get(0),after);
                    assertEquals(0,old.queryForObject("SELECT COUNT(*) FROM notifications WHERE feedback_id IS NOT NULL OR feedback_status IS NOT NULL",Integer.class));
                } finally { c.setCatalog(original); }
            }
        } catch (Exception failure) {
            for (Throwable cause=failure;cause!=null;cause=cause.getCause()) {
                if (cause instanceof java.sql.SQLException sql && (sql.getErrorCode()==1044 || sql.getErrorCode()==1142))
                    Assumptions.abort("BLOCKED qa02: MySQL lacks CREATE DATABASE privilege");
                if (cause.getMessage()!=null && cause.getMessage().toLowerCase(Locale.ROOT).contains("access denied") && cause.getMessage().toLowerCase(Locale.ROOT).contains("database"))
                    Assumptions.abort("BLOCKED qa02: MySQL lacks CREATE DATABASE privilege");
            }
            throw failure;
        }
    }
    @Test void qa03_startThenComplete() throws Exception {
        long f=sent(ra1,"leak",true);
        var s=start(adm,f,"  Tổ kỹ thuật  ",true); status(s,200);
        assertEquals("IN_PROGRESS",body(s).get("status").asString()); assertEquals("Tổ kỹ thuật",body(s).get("assignee").asString()); assertTrue(body(s).get("completedAt").isNull());
        assertEquals("leak",body(s).get("description").asString()); assertEquals(1,body(s).get("images").size());
        assertEquals("IN_PROGRESS",row(f).get("status")); assertEquals("Tổ kỹ thuật",row(f).get("assignee")); assertNull(row(f).get("completed_at"));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEEDBACK_STARTED' AND entity_type='Feedback' AND entity_id=? AND JSON_LENGTH(changes)=2 AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.fromStatus'))='NEW' AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.toStatus'))='IN_PROGRESS'",Integer.class,admin,Long.toString(f)));
        var n=jdbc.queryForMap("SELECT * FROM notifications WHERE feedback_id=? AND feedback_status='IN_PROGRESS'",f);
        assertEquals("ACCOUNT",n.get("target_type")); assertEquals(a1,((Number)n.get("target_user_id")).longValue()); assertNull(n.get("created_by")); assertNull(n.get("idempotency_key")); assertFalse(jdbc.queryForObject("SELECT urgent FROM notifications WHERE id=?",Boolean.class,n.get("id")));
        assertEquals(START_TITLE,n.get("title")); assertEquals("Phản ánh số "+f+" của bạn đã chuyển sang trạng thái Đang xử lý.",n.get("body"));
        when(clock.instant()).thenReturn(base.plus(Duration.ofHours(1)));
        var c=complete(adm,f); status(c,200);
        assertEquals("COMPLETED",body(c).get("status").asString()); assertEquals("Tổ kỹ thuật",body(c).get("assignee").asString()); assertEquals(base.plus(Duration.ofHours(1)),Instant.parse(body(c).get("completedAt").asString()));
        assertEquals(base.plus(Duration.ofHours(1)),jdbc.queryForObject("SELECT completed_at FROM feedback WHERE id=?",Timestamp.class,f).toInstant());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='FEEDBACK_COMPLETED' AND entity_id=? AND JSON_LENGTH(changes)=2 AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.fromStatus'))='IN_PROGRESS' AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.toStatus'))='COMPLETED'",Integer.class,admin,Long.toString(f)));
        var done=jdbc.queryForMap("SELECT title,body FROM notifications WHERE feedback_id=? AND feedback_status='COMPLETED'",f);
        assertEquals(DONE_TITLE,done.get("title")); assertEquals("Phản ánh số "+f+" của bạn đã chuyển sang trạng thái Đã hoàn thành.",done.get("body")); assertEquals(2,notifications(f));
    }
    @Test void qa04_wrongStep() throws Exception {
        long n=insertFeedback(a1,houseA,"NEW",null,null), p=insertFeedback(a1,houseA,"IN_PROGRESS","x",null), d=insertFeedback(a1,houseA,"COMPLETED","x",base);
        code(complete(adm,n),409,"FEEDBACK_INVALID_TRANSITION"); untouched(n,"NEW",null);
        code(start(adm,p,"y",true),409,"FEEDBACK_INVALID_TRANSITION"); untouched(p,"IN_PROGRESS","x");
        code(start(adm,d,"y",true),409,"FEEDBACK_INVALID_TRANSITION"); code(complete(adm,d),409,"FEEDBACK_INVALID_TRANSITION"); untouched(d,"COMPLETED","x");
        assertEquals(base,jdbc.queryForObject("SELECT completed_at FROM feedback WHERE id=?",Timestamp.class,d).toInstant()); assertEquals("desc",jdbc.queryForObject("SELECT description FROM feedback WHERE id=?",String.class,d));
        status(start(adm,n,"first",true),200); code(start(adm,n,"again",true),409,"FEEDBACK_INVALID_TRANSITION"); assertEquals("first",row(n).get("assignee")); assertEquals(1,notifications(n)); assertEquals(1,audits(n,"FEEDBACK_STARTED"));
        code(start(adm,Long.MAX_VALUE,"y",true),404,"FEEDBACK_NOT_FOUND"); code(complete(adm,Long.MAX_VALUE),404,"FEEDBACK_NOT_FOUND");
    }
    @Test void qa05_assigneeValidation() throws Exception {
        long f=insertFeedback(a1,houseA,"NEW",null,null);
        for (String content:new String[]{null,"{}","{\"assignee\":null}","{\"assignee\":\"\"}","{\"assignee\":\"   \"}","{\"assignee\":\""+"x".repeat(101)+"\"}","{\"assignee\":\"x\",\"status\":\"COMPLETED\"}","not json","{\"assignee\":7}"}) {
            var r=start(adm,f,content); assertEquals(400,r.getResponse().getStatus(),content+" -> "+r.getResponse().getContentAsString()); assertEquals("VALIDATION",body(r).path("code").asString(),content+" -> "+r.getResponse().getContentAsString()); untouched(f,"NEW",null);
        }
        for (var type:new MediaType[]{MediaType.TEXT_PLAIN,MediaType.APPLICATION_FORM_URLENCODED,MediaType.APPLICATION_XML}) {
            var r=mvc.perform(post("/api/v1/feedback/"+f+"/start").with(adm).with(csrf()).contentType(type).content("{\"assignee\":\"x\"}")).andReturn();
            assertEquals(400,r.getResponse().getStatus(),type+" -> "+r.getResponse().getContentAsString()); assertEquals("VALIDATION",body(r).path("code").asString()); untouched(f,"NEW",null);
        }
        var noType=mvc.perform(post("/api/v1/feedback/"+f+"/start").with(adm).with(csrf()).content("{\"assignee\":\"x\"}")).andReturn();
        assertEquals(400,noType.getResponse().getStatus(),noType.getResponse().getContentAsString()); assertEquals("VALIDATION",body(noType).path("code").asString()); untouched(f,"NEW",null);
        code(start(adm,Long.MAX_VALUE,"{}"),400,"VALIDATION");
        var badId=mvc.perform(post("/api/v1/feedback/abc/start").with(adm).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"assignee\":\"x\"}")).andReturn(); code(badId,400,"VALIDATION");
        code(mvc.perform(post("/api/v1/feedback/abc/complete").with(adm).with(csrf())).andReturn(),400,"VALIDATION");
        String hundred="😀".repeat(100); var ok=start(adm,f,hundred,true); status(ok,200); assertEquals(hundred,body(ok).get("assignee").asString()); assertEquals(hundred,row(f).get("assignee"));
    }
    @Test void qa06_permissions() throws Exception {
        long n=insertFeedback(a1,houseA,"NEW",null,null), p=insertFeedback(a1,houseA,"IN_PROGRESS","x",null);
        for (var who:new RequestPostProcessor[]{acc,ra1,rb1}) { status(start(who,n,"y",true),403); status(complete(who,p),403); }
        status(mvc.perform(post("/api/v1/feedback/"+n+"/start").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"assignee\":\"y\"}")).andReturn(),401);
        status(mvc.perform(post("/api/v1/feedback/"+p+"/complete").with(csrf())).andReturn(),401);
        status(mvc.perform(post("/api/v1/feedback/"+n+"/start").with(adm).contentType(MediaType.APPLICATION_JSON).content("{\"assignee\":\"y\"}")).andReturn(),403);
        status(mvc.perform(post("/api/v1/feedback/"+p+"/complete").with(adm)).andReturn(),403);
        status(mvc.perform(post("/api/v1/feedback/"+n+"/start").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{}")).andReturn(),401);
        status(start(acc,n,"{}"),403); status(start(ra1,Long.MAX_VALUE,"{}"),403);
        untouched(n,"NEW",null); untouched(p,"IN_PROGRESS","x");
    }
    @Test void qa07_visibility() throws Exception {
        var created=submit(ra1,"mine",false); status(created,201); assertTrue(body(created).get("assignee").isNull()); long f=body(created).get("id").asLong();
        long other=sent(rb1,"theirs",false);
        var fresh=body(getAs(ra1,"/api/v1/resident/feedback")).get("content").get(0); assertTrue(fresh.get("assignee").isNull()); assertEquals("NEW",fresh.get("status").asString());
        status(start(adm,f,"Tổ A",true),200);
        var seen=body(getAs(ra1,"/api/v1/resident/feedback")).get("content"); assertEquals(1,seen.size()); assertEquals("IN_PROGRESS",seen.get(0).get("status").asString()); assertEquals("Tổ A",seen.get(0).get("assignee").asString()); assertTrue(seen.get(0).get("completedAt").isNull());
        when(clock.instant()).thenReturn(base.plus(Duration.ofMinutes(5)));
        status(complete(adm,f),200);
        seen=body(getAs(ra1,"/api/v1/resident/feedback")).get("content"); assertEquals("COMPLETED",seen.get(0).get("status").asString()); assertEquals("Tổ A",seen.get(0).get("assignee").asString()); assertEquals(base.plus(Duration.ofMinutes(5)),Instant.parse(seen.get(0).get("completedAt").asString()));
        assertEquals(0,body(getAs(ra2,"/api/v1/resident/feedback")).get("content").size());
        var theirs=body(getAs(rb1,"/api/v1/resident/feedback")).get("content"); assertEquals(1,theirs.size()); assertEquals(other,theirs.get(0).get("id").asLong()); assertTrue(theirs.get(0).get("assignee").isNull());
        boolean found=false; for (var item:body(getAs(adm,"/api/v1/feedback?size=100")).get("content")) if (item.get("id").asLong()==f) { found=true; assertEquals("Tổ A",item.get("assignee").asString()); }
        assertTrue(found);
    }
    @Test void qa08_residentNotifications() throws Exception {
        long f=sent(ra1,"desc-QA08",false); status(start(adm,f,"Người-QA08",true),200);
        var r=getAs(ra1,"/api/v1/resident/notifications"); status(r,200); assertTrue(r.getResponse().getHeader("Cache-Control").contains("no-store"));
        var mine=new ArrayList<JsonNode>(); for (var item:body(r).get("content")) if (item.get("body").asString().contains("số "+f+" ")) mine.add(item);
        assertEquals(1,mine.size()); assertEquals(START_TITLE,mine.get(0).get("title").asString()); assertFalse(mine.get(0).get("urgent").asBoolean());
        assertEquals("Phản ánh số "+f+" của bạn đã chuyển sang trạng thái Đang xử lý.",mine.get(0).get("body").asString());
        for (String leaked:new String[]{"createdBy","userId","householdId","feedbackId","QA08"}) assertFalse(r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8).contains(leaked),leaked);
        status(complete(adm,f),200);
        mine.clear(); r=getAs(ra1,"/api/v1/resident/notifications"); for (var item:body(r).get("content")) if (item.get("body").asString().contains("số "+f+" ")) mine.add(item);
        status(r,200); assertTrue(r.getResponse().getHeader("Cache-Control").contains("no-store"));
        assertEquals(2,mine.size()); assertEquals(DONE_TITLE,mine.get(0).get("title").asString()); assertEquals(START_TITLE,mine.get(1).get("title").asString());
        assertEquals("Phản ánh số "+f+" của bạn đã chuyển sang trạng thái Đã hoàn thành.",mine.get(0).get("body").asString()); assertFalse(mine.get(0).get("urgent").asBoolean()); assertFalse(mine.get(1).get("urgent").asBoolean());
        String text=r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        for (String leaked:new String[]{"createdBy","userId","householdId","feedbackId","QA08"}) assertFalse(text.contains(leaked),leaked);
        for (var who:new RequestPostProcessor[]{ra2,rb1}) for (var item:body(getAs(who,"/api/v1/resident/notifications")).get("content")) assertFalse(item.get("body").asString().contains("số "+f+" "));
    }
    @Test void qa09_rollback() throws Exception {
        var target=org.springframework.test.util.AopTestUtils.<AuditService>getUltimateTargetObject(audit);
        long n=insertFeedback(a1,houseA,"NEW",null,null), p=insertFeedback(a1,houseA,"IN_PROGRESS","x",null);
        doThrow(new IllegalStateException("audit failure")).when(target).record(eq(admin),eq("FEEDBACK_STARTED"),eq("Feedback"),eq(Long.toString(n)),anyMap());
        status(start(adm,n,"y",true),500); untouched(n,"NEW",null); verify(target).record(eq(admin),eq("FEEDBACK_STARTED"),eq("Feedback"),eq(Long.toString(n)),anyMap());
        doThrow(new IllegalStateException("audit failure")).when(target).record(eq(admin),eq("FEEDBACK_COMPLETED"),eq("Feedback"),eq(Long.toString(p)),anyMap());
        status(complete(adm,p),500); untouched(p,"IN_PROGRESS","x"); verify(target).record(eq(admin),eq("FEEDBACK_COMPLETED"),eq("Feedback"),eq(Long.toString(p)),anyMap());
        reset(target);
        status(start(adm,n,"y",true),200); status(complete(adm,p),200);
        // hàm ghi thông báo ném lỗi: hoàn tác tất cả, bỏ lỗi thì cùng request 200
        var writerTarget=org.springframework.test.util.AopTestUtils.<vn.edu.se10.bluemoon.notification.application.NotificationWriter>getUltimateTargetObject(writer);
        long n3=insertFeedback(a1,houseA,"NEW",null,null), p3=insertFeedback(a1,houseA,"IN_PROGRESS","x",null);
        doThrow(new IllegalStateException("notification failure")).when(writerTarget).feedbackStatus(eq(n3),eq(a1),eq("IN_PROGRESS"),any());
        status(start(adm,n3,"y",true),500); untouched(n3,"NEW",null); verify(writerTarget).feedbackStatus(eq(n3),eq(a1),eq("IN_PROGRESS"),any());
        doThrow(new IllegalStateException("notification failure")).when(writerTarget).feedbackStatus(eq(p3),eq(a1),eq("COMPLETED"),any());
        status(complete(adm,p3),500); untouched(p3,"IN_PROGRESS","x"); verify(writerTarget).feedbackStatus(eq(p3),eq(a1),eq("COMPLETED"),any());
        reset(writerTarget);
        status(start(adm,n3,"y",true),200); status(complete(adm,p3),200); assertEquals(1,notifications(n3)); assertEquals(1,notifications(p3));
        // lỗi thật của DB (trùng khóa duy nhất) cũng phải hoàn tác trạng thái và audit
        long n2=insertFeedback(a1,houseA,"NEW",null,null); insertNotification("ACCOUNT",null,a1,null,n2,"IN_PROGRESS");
        var failed=start(adm,n2,"y",true); status(failed,500);
        assertEquals("NEW",row(n2).get("status")); assertNull(row(n2).get("assignee")); assertEquals(1,notifications(n2)); assertEquals(0,audits(n2,"FEEDBACK_STARTED"));
        long p2=insertFeedback(a1,houseA,"IN_PROGRESS","x",null); insertNotification("ACCOUNT",null,a1,null,p2,"COMPLETED");
        failed=complete(adm,p2); status(failed,500);
        assertEquals("IN_PROGRESS",row(p2).get("status")); assertNull(row(p2).get("completed_at")); assertEquals(1,notifications(p2)); assertEquals(0,audits(p2,"FEEDBACK_COMPLETED"));
    }
    @Test void qa10_simultaneousAdmins() throws Exception {
        long f=insertFeedback(a1,houseA,"NEW",null,null);
        try(var executor=Executors.newFixedThreadPool(2)) {
            for (int round=0;round<20;round++) {
                rewind(f);
                var go=new CountDownLatch(1);
                Callable<MvcResult> t1=()->{ go.await(); return start(adm,f,"one",true); }, t2=()->{ go.await(); return start(adm2,f,"two",true); };
                var one=executor.submit(t1); var two=executor.submit(t2); go.countDown();
                var r1=one.get(30,TimeUnit.SECONDS); var r2=two.get(30,TimeUnit.SECONDS);
                assertEquals(Set.of(200,409),Set.of(r1.getResponse().getStatus(),r2.getResponse().getStatus()));
                var winner=r1.getResponse().getStatus()==200?r1:r2; var loser=winner==r1?r2:r1;
                assertEquals("FEEDBACK_INVALID_TRANSITION",body(loser).get("code").asString());
                assertEquals(body(winner).get("assignee").asString(),row(f).get("assignee")); assertEquals(1,audits(f,"FEEDBACK_STARTED")); assertEquals(1,notifications(f));
                var ticks=new java.util.concurrent.atomic.AtomicLong(); when(clock.instant()).thenAnswer(i->base.plusSeconds(ticks.incrementAndGet()));
                var go2=new CountDownLatch(1);
                Callable<MvcResult> c1=()->{ go2.await(); return complete(adm,f); }, c2=()->{ go2.await(); return complete(adm2,f); };
                var three=executor.submit(c1); var four=executor.submit(c2); go2.countDown();
                var r3=three.get(30,TimeUnit.SECONDS); var r4=four.get(30,TimeUnit.SECONDS);
                assertEquals(Set.of(200,409),Set.of(r3.getResponse().getStatus(),r4.getResponse().getStatus()));
                var won=r3.getResponse().getStatus()==200?r3:r4; var lost=won==r3?r4:r3;
                assertEquals("FEEDBACK_INVALID_TRANSITION",body(lost).get("code").asString());
                assertEquals(Instant.parse(body(won).get("completedAt").asString()),jdbc.queryForObject("SELECT completed_at FROM feedback WHERE id=?",Timestamp.class,f).toInstant());
                when(clock.instant()).thenReturn(base);
                assertEquals("COMPLETED",row(f).get("status")); assertEquals(1,audits(f,"FEEDBACK_COMPLETED")); assertEquals(2,notifications(f));
            }
        }
    }
    void rewind(long f) {
        jdbc.update("DELETE FROM notifications WHERE feedback_id=?",f); jdbc.update("DELETE FROM audit_log WHERE entity_type='Feedback' AND entity_id=?",Long.toString(f));
        jdbc.update("UPDATE feedback SET status='NEW',assignee=NULL,completed_at=NULL WHERE id=?",f);
    }
    @Test void qa10b_completeRacesPurge() throws Exception {
        long f=insertFeedback(a1,houseA,"IN_PROGRESS","x",null);
        try(var executor=Executors.newFixedThreadPool(2)) {
            for (int round=0;round<10;round++) {
                rewind(f); jdbc.update("UPDATE feedback SET status='IN_PROGRESS',assignee='x' WHERE id=?",f);
                var go=new CountDownLatch(1);
                var c=executor.submit(()->{ go.await(); return complete(adm,f); });
                var p=executor.submit(()->{ go.await(); return mvc.perform(post("/api/v1/feedback/purge").with(adm2).with(csrf())).andReturn(); });
                go.countDown();
                status(c.get(30,TimeUnit.SECONDS),200); status(p.get(30,TimeUnit.SECONDS),200);
                assertEquals("COMPLETED",row(f).get("status")); assertEquals("x",row(f).get("assignee")); assertEquals("desc",jdbc.queryForObject("SELECT description FROM feedback WHERE id=?",String.class,f)); assertEquals(1,notifications(f));
            }
        }
    }
    @Test void qa11_noFreeTextLeaks(CapturedOutput output) throws Exception {
        String tag="QA11-MARKER"; long f=sent(ra1,"QA11-DESC",false);
        var s1=start(adm,f,tag,true); status(s1,200); assertEquals(tag,body(s1).get("assignee").asString());
        var errors=new MvcResult[]{start(adm,f,tag,true),start(adm,f,tag.repeat(20),true),start(adm,Long.MAX_VALUE,tag,true),complete(adm,Long.MAX_VALUE)};
        int[] expected={409,400,404,404};
        for (int i=0;i<errors.length;i++) { status(errors[i],expected[i]); String text=errors[i].getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8); assertFalse(text.contains(tag)); assertFalse(text.contains("QA11-DESC")); }
        var c=complete(adm,f); status(c,200); assertEquals(tag,body(c).get("assignee").asString());
        var adminList=body(getAs(adm,"/api/v1/feedback?size=100")).get("content"); var residentList=body(getAs(ra1,"/api/v1/resident/feedback")).get("content"); boolean inAdmin=false, inResident=false;
        for (var item:adminList) if (item.get("id").asLong()==f) { inAdmin=true; assertEquals(tag,item.get("assignee").asString()); }
        for (var item:residentList) if (item.get("id").asLong()==f) { inResident=true; assertEquals(tag,item.get("assignee").asString()); }
        assertTrue(inAdmin && inResident);
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_id=? AND action IN ('FEEDBACK_STARTED','FEEDBACK_COMPLETED') AND JSON_LENGTH(changes)=2 AND JSON_CONTAINS_PATH(changes,'all','$.fromStatus','$.toStatus') AND action='FEEDBACK_COMPLETED'",Integer.class,Long.toString(f)));
        assertFalse(output.getAll().contains(tag)); assertFalse(output.getAll().contains("QA11-DESC"));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id IN (?,?) AND (changes LIKE ? OR changes LIKE ?)",Integer.class,a1,admin,"%"+tag+"%","%QA11-DESC%"));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE feedback_id=? AND (title LIKE ? OR body LIKE ? OR title LIKE ? OR body LIKE ?)",Integer.class,f,"%QA11%","%QA11%","%desc%","%desc%"));
        for (var resident:new String[]{getAs(ra1,"/api/v1/resident/notifications").getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8),getAs(adm,"/api/v1/notifications?size=100").getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8)}) assertFalse(resident.contains("QA11"));
    }
    @Test void qa12_completeThenPurge() throws Exception {
        long f=sent(ra1,"purge me",true); long image=jdbc.queryForObject("SELECT id FROM feedback_images WHERE feedback_id=?",Long.class,f);
        status(start(adm,f,"Tổ",true),200); status(complete(adm,f),200);
        Instant image90=base.plus(Duration.ofDays(90)), month12=Instant.parse("2027-12-12T00:00:00Z"); String imagePath="/api/v1/feedback/"+f+"/images/"+image;
        when(clock.instant()).thenReturn(image90.minusSeconds(1)); status(mvc.perform(post("/api/v1/feedback/purge").with(adm).with(csrf())).andReturn(),200); status(getAs(adm,imagePath),200);
        when(clock.instant()).thenReturn(image90); status(mvc.perform(post("/api/v1/feedback/purge").with(adm).with(csrf())).andReturn(),200); code(getAs(adm,imagePath),404,"FEEDBACK_NOT_FOUND");
        assertEquals("purge me",jdbc.queryForObject("SELECT description FROM feedback WHERE id=?",String.class,f));
        when(clock.instant()).thenReturn(month12.minusSeconds(1)); status(mvc.perform(post("/api/v1/feedback/purge").with(adm).with(csrf())).andReturn(),200);
        assertEquals("purge me",jdbc.queryForObject("SELECT description FROM feedback WHERE id=?",String.class,f));
        when(clock.instant()).thenReturn(month12); status(mvc.perform(post("/api/v1/feedback/purge").with(adm).with(csrf())).andReturn(),200);
        assertNull(jdbc.queryForObject("SELECT description FROM feedback WHERE id=?",String.class,f)); assertEquals("COMPLETED",row(f).get("status")); assertEquals("Tổ",row(f).get("assignee"));
        status(mvc.perform(post("/api/v1/feedback/purge").with(adm).with(csrf())).andReturn(),200); assertEquals("COMPLETED",row(f).get("status")); assertEquals("Tổ",row(f).get("assignee"));
    }
    @Test void qa13_senderStateDoesNotBlock() throws Exception {
        // (b) người gửi đổi hộ
        long moved=sent(ra1,"moved",false); jdbc.update("UPDATE users SET household_id=? WHERE id=?",houseB,a1);
        status(start(adm,moved,"x",true),200); status(complete(adm,moved),200);
        var moved1=auth(a1,"RESIDENT",houseB); assertEquals(2,visible(moved1,moved)); assertEquals(0,visible(rb1,moved));
        // (a) hộ INACTIVE
        long inactive=sent(ra2,"inactive house",false); jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",houseA);
        status(start(adm,inactive,"x",true),200); status(complete(adm,inactive),200); assertEquals(2,visible(ra2,inactive)); assertEquals(0,visible(rb1,inactive));
        // (c) account INACTIVE
        long locked=sent(rb1,"locked account",false); jdbc.update("UPDATE users SET status='INACTIVE' WHERE id=?",b1);
        status(start(adm,locked,"x",true),200); status(complete(adm,locked),200); assertEquals(2,notifications(locked));
    }
    int visible(RequestPostProcessor who,long feedback) throws Exception { int n=0; for (var item:body(getAs(who,"/api/v1/resident/notifications")).get("content")) if (item.get("body").asString().contains("số "+feedback+" ")) n++; return n; }
    static void assertNoId(JsonNode node,long id) {
        if (node.isObject()) { for (var entry:node.properties()) if (!entry.getKey().equals("id")) assertNoId(entry.getValue(),id); return; }
        if (node.isArray()) { for (var child:node) assertNoId(child,id); return; }
        if (node.isNumber()) assertNotEquals(id,node.asLong());
        if (node.isString()) assertNotEquals(Long.toString(id),node.asString());
    }
    @Test void qa14_adminViewMasksSender() throws Exception {
        long f=sent(ra1,"x",false); status(start(adm,f,"y",true),200);
        long notification=jdbc.queryForObject("SELECT id FROM notifications WHERE feedback_id=?",Long.class,f);
        JsonNode listed=null;
        for (int page=0;listed==null && page<50;page++) { var r=body(getAs(adm,"/api/v1/notifications?size=100&page="+page)); for (var item:r.get("content")) if (item.get("id").asLong()==notification) listed=item; if (r.get("content").isEmpty()) break; }
        assertNotNull(listed); assertTrue(listed.get("userId").isNull()); assertEquals("ACTIVE",listed.get("status").asString()); assertNoId(listed,a1);
        var revoked=mvc.perform(post("/api/v1/notifications/"+notification+"/revoke").with(adm).with(csrf())).andReturn(); status(revoked,200);
        assertEquals("REVOKED",body(revoked).get("status").asString()); assertTrue(body(revoked).get("userId").isNull()); assertNoId(body(revoked),a1);
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='NOTIFICATION_REVOKED' AND entity_id=? AND JSON_LENGTH(changes)=1 AND JSON_UNQUOTE(JSON_EXTRACT(changes,'$.status'))='REVOKED' AND changes NOT LIKE ?",Integer.class,admin,Long.toString(notification),"%"+a1+"%"));
        assertEquals(0,visible(ra1,f)); code(mvc.perform(post("/api/v1/notifications/"+notification+"/revoke").with(adm).with(csrf())).andReturn(),409,"NOTIFICATION_ALREADY_REVOKED");
        // tin gửi tay vẫn giữ userId
        var manual=mvc.perform(post("/api/v1/notifications").with(adm).with(csrf()).header("Idempotency-Key",UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"t\",\"body\":\"b\",\"urgent\":false,\"targetType\":\"ACCOUNT\",\"userId\":"+a2+"}")).andReturn(); status(manual,201);
        assertEquals(a2,body(manual).get("userId").asLong());
        long manualId=body(manual).get("id").asLong(); JsonNode manualListed=null;
        for (var item:body(getAs(adm,"/api/v1/notifications?size=100")).get("content")) if (item.get("id").asLong()==manualId) manualListed=item;
        assertNotNull(manualListed); assertEquals(a2,manualListed.get("userId").asLong());
        status(mvc.perform(post("/api/v1/notifications/"+notification+"/revoke").with(adm)).andReturn(),403);
    }
}
