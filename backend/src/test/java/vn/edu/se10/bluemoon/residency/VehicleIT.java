package vn.edu.se10.bluemoon.residency;

import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.residency.api.CreateVehicleRequest;
import vn.edu.se10.bluemoon.residency.application.VehicleService;

@SpringBootTest @org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc @Transactional
@org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
class VehicleIT {
    @Autowired JdbcTemplate jdbc;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager entityManager;
    @Autowired org.springframework.test.web.servlet.MockMvc mvc;
    @Autowired VehicleService vehicles;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean vn.edu.se10.bluemoon.common.audit.AuditService audit;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean vn.edu.se10.bluemoon.residency.persistence.VehicleStore vehicleStore;
    @Test void limitsStopAndAuditKeepPlatePrivate(org.springframework.boot.test.system.CapturedOutput output) {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))", marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        var first=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29-a.12345"),actor);
        assertEquals("29A12345",first.plate());
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        var thirdBike=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12347"),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12348"),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12349"),actor);
        assertEquals("VEHICLE_LIMIT_EXCEEDED",assertThrows(ConflictException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A12350"),actor)).code());
        assertEquals("VEHICLE_LIMIT_EXCEEDED",assertThrows(ConflictException.class,()->vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor)).code());
        assertThrows(vn.edu.se10.bluemoon.common.error.BadRequestException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A/12345"),actor));
        vehicles.stop(thirdBike.id(),actor);
        assertEquals("ACTIVE",vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12351"),actor).status());
        assertEquals("VEHICLE_NOT_FOUND",assertThrows(vn.edu.se10.bluemoon.common.error.NotFoundException.class,()->vehicles.stop(Long.MAX_VALUE,actor)).code());
        assertEquals("HOUSEHOLD_NOT_FOUND",assertThrows(vn.edu.se10.bluemoon.common.error.NotFoundException.class,()->vehicles.list(Long.MAX_VALUE,false)).code());
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",home);
        entityManager.clear();
        assertEquals("HOUSEHOLD_INACTIVE",assertThrows(ConflictException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A12348"),actor)).code());
        assertEquals("INACTIVE",vehicles.stop(first.id(),actor).status());
        assertFalse(output.getAll().contains("29-a.12345"));
        assertFalse(output.getAll().contains("29A12345"));
        assertFalse(output.getAll().contains("29A/12345"));
        assertEquals(6,vehicles.list(home,false).size());
        assertEquals(4,vehicles.list(home,true).size());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='Vehicle' AND changes LIKE '%29A12345%'",Integer.class));
        assertEquals(3,jdbc.queryForObject("SELECT JSON_LENGTH(changes) FROM audit_log WHERE action='VEHICLE_CREATED' AND entity_type='Vehicle' AND entity_id=?",Integer.class,Long.toString(first.id())));
        assertEquals(actor,jdbc.queryForObject("SELECT actor_user_id FROM audit_log WHERE action='VEHICLE_CREATED' AND entity_type='Vehicle' AND entity_id=?",Long.class,Long.toString(first.id())));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='VEHICLE_STOPPED' AND entity_type='Vehicle' AND entity_id=? AND JSON_CONTAINS_PATH(changes,'all','$.householdId','$.vehicleType','$.status') AND JSON_LENGTH(changes)=3",Integer.class,Long.toString(first.id())));
    }
    @Test
    @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void concurrentSamePlateHasOneWinner(org.springframework.boot.test.system.CapturedOutput output) throws Exception {
        String marker=UUID.randomUUID().toString();
        String plate="V"+marker.replace("-", "").substring(0,10).toUpperCase(java.util.Locale.ROOT);
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"A",marker+"A");
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"B",marker+"B");
        long a=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"A");
        long b=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"B");
        try (var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var target=org.springframework.test.util.AopTestUtils.<vn.edu.se10.bluemoon.residency.persistence.VehicleStore>getUltimateTargetObject(vehicleStore);
            var bothChecked=new java.util.concurrent.CountDownLatch(2);
            org.mockito.Mockito.doAnswer(invocation->{
                boolean exists=(boolean)invocation.callRealMethod(); bothChecked.countDown();
                if (!bothChecked.await(10,java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("plate check timeout");
                return exists;
            }).when(target).plateExists(plate);
            var start=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> first=()->{start.await(); try { vehicles.create(a,new CreateVehicleRequest("CAR",plate),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            java.util.concurrent.Callable<String> second=()->{start.await(); try { vehicles.create(b,new CreateVehicleRequest("CAR",plate),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            var one=pool.submit(first); var two=pool.submit(second); start.countDown();
            assertEquals(java.util.Set.of("OK","VEHICLE_PLATE_EXISTS"),java.util.Set.of(one.get(20,java.util.concurrent.TimeUnit.SECONDS),two.get(20,java.util.concurrent.TimeUnit.SECONDS)));
            org.mockito.Mockito.reset(target);
            assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE active_plate=?",Integer.class,plate));
            long vehicleId=jdbc.queryForObject("SELECT id FROM vehicles WHERE active_plate=?",Long.class,plate);
            var stopStart=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> stop=()->{stopStart.await(); try { vehicles.stop(vehicleId,actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            var stopped1=pool.submit(stop); var stopped2=pool.submit(stop); stopStart.countDown();
            assertEquals(java.util.Set.of("OK","VEHICLE_ALREADY_STOPPED"),java.util.Set.of(stopped1.get(20,java.util.concurrent.TimeUnit.SECONDS),stopped2.get(20,java.util.concurrent.TimeUnit.SECONDS)));
            assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE action='VEHICLE_STOPPED' AND entity_type='Vehicle' AND entity_id=?",Integer.class,Long.toString(vehicleId)));
            assertEquals(actor,jdbc.queryForObject("SELECT stopped_by FROM vehicles WHERE id=?",Long.class,vehicleId));
            assertNotNull(jdbc.queryForObject("SELECT stopped_at FROM vehicles WHERE id=?",java.sql.Timestamp.class,vehicleId));
            vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"1"),actor);
            vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"2"),actor);
            var limitStart=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> bike1=()->{limitStart.await(); try { vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"3"),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            java.util.concurrent.Callable<String> bike2=()->{limitStart.await(); try { vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"4"),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            var third=pool.submit(bike1); var fourth=pool.submit(bike2); limitStart.countDown();
            assertEquals(java.util.Set.of("OK","VEHICLE_LIMIT_EXCEEDED"),java.util.Set.of(third.get(20,java.util.concurrent.TimeUnit.SECONDS),fourth.get(20,java.util.concurrent.TimeUnit.SECONDS)));
            assertEquals(3,jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE household_id=? AND vehicle_type='MOTORBIKE' AND status='ACTIVE'",Integer.class,a));
            assertFalse(output.getAll().contains(plate));
        } finally {
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?",actor);
            jdbc.update("DELETE FROM vehicles WHERE household_id IN (?,?)",a,b);
            jdbc.update("DELETE FROM households WHERE id IN (?,?)",a,b);
            jdbc.update("DELETE FROM users WHERE id=?",actor);
        }
    }

    @Test
    @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void auditFailureRollsBackCreation() {
        vn.edu.se10.bluemoon.common.audit.AuditService target=org.springframework.test.util.AopTestUtils.getUltimateTargetObject(audit);
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        try {
            org.mockito.Mockito.doThrow(new IllegalStateException("audit unavailable")).when(target).record(org.mockito.ArgumentMatchers.eq(actor),org.mockito.ArgumentMatchers.eq("VEHICLE_CREATED"),org.mockito.ArgumentMatchers.eq("Vehicle"),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyMap());
            assertThrows(IllegalStateException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor));
            assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE household_id=?",Integer.class,home));
            assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=?",Integer.class,actor));
            org.mockito.Mockito.reset(target);
            var created=vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor);
            org.mockito.Mockito.doThrow(new IllegalStateException("audit unavailable")).when(target).record(org.mockito.ArgumentMatchers.eq(actor),org.mockito.ArgumentMatchers.eq("VEHICLE_STOPPED"),org.mockito.ArgumentMatchers.eq("Vehicle"),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyMap());
            assertThrows(IllegalStateException.class,()->vehicles.stop(created.id(),actor));
            assertEquals("ACTIVE",jdbc.queryForObject("SELECT status FROM vehicles WHERE id=?",String.class,created.id()));
            assertNull(jdbc.queryForObject("SELECT stopped_at FROM vehicles WHERE id=?",java.sql.Timestamp.class,created.id()));
            assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=? AND action='VEHICLE_STOPPED'",Integer.class,actor));
        } finally {
            try {
                jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?",actor);
                jdbc.update("DELETE FROM vehicles WHERE household_id=?",home);
                jdbc.update("DELETE FROM households WHERE id=?",home);
                jdbc.update("DELETE FROM users WHERE id=?",actor);
            } finally {
                org.mockito.Mockito.reset(target);
            }
        }
    }

    @Test void residentOnlySeesActiveVehiclesForOwnHousehold() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"A",marker+"A");
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"B",marker+"B");
        long a=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"A");
        long b=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"B");
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),?,'test','test','ACTIVE',?,NOW(6),NOW(6))",marker,a);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR','29A12345','ACTIVE',?,NOW(6))",a,actor);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR','29A12346','ACTIVE',?,NOW(6))",b,actor);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at,stopped_by,stopped_at) VALUES(?,'CAR','29A12347','INACTIVE',?,NOW(6),?,NOW(6))",a,actor,actor);
        var user=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(actor,marker,"test","RESIDENT",a,false);
        var auth=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(user,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_RESIDENT")));
        var request=org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(auth);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/resident/vehicles").with(request))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.length()").value(1))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$[0].householdId").value(a));
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",a);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/resident/vehicles").with(request))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.length()").value(1));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/resident/vehicles?householdId="+b).with(request))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isBadRequest())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.code").value("INVALID_FILTER"));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/households/"+b+"/vehicles").with(request))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());
    }

    @Test void duplicatePlateCanBeReusedAfterStop() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"B",marker+"B");
        long other=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"B");
        var first=vehicles.create(home,new CreateVehicleRequest("CAR","29a-123.45"),actor);
        assertEquals("VEHICLE_PLATE_EXISTS",assertThrows(ConflictException.class,()->vehicles.create(other,new CreateVehicleRequest("CAR","29A12345"),actor)).code());
        assertEquals("INACTIVE",vehicles.stop(first.id(),actor).status());
        assertEquals("VEHICLE_ALREADY_STOPPED",assertThrows(ConflictException.class,()->vehicles.stop(first.id(),actor)).code());
        var replacement=vehicles.create(other,new CreateVehicleRequest("CAR","29A12345"),actor);
        assertEquals("ACTIVE",replacement.status());
        assertEquals(1,vehicles.list(home,false).size());
        assertEquals(0,vehicles.list(home,true).size());
        assertEquals(1,vehicles.list(other,true).size());
    }

    @Test void vehicleHttpErrorsAndUnlinkedResidentAreScoped() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        var principal=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(actor,marker,"test","ADMIN",null,false);
        var auth=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(principal,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMIN")));
        var request=org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(auth);
        var csrf=org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf();
        String plate="29A12345";
        String body="{\"vehicleType\":\"CAR\",\"plate\":\""+plate+"\"}";
        var created=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+home+"/vehicles").with(request).with(csrf).contentType("application/json").content(body)).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isCreated()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.plate").value(plate)).andReturn();
        long vehicle=tools.jackson.databind.json.JsonMapper.builder().build().readTree(created.getResponse().getContentAsString()).get("id").asLong();
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+home+"/vehicles").with(request).with(csrf).contentType("application/json").content(body)),409,"VEHICLE_PLATE_EXISTS",plate);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+home+"/vehicles").with(request).with(csrf).contentType("application/json").content("{\"vehicleType\":\"CAR\",\"plate\":\"29A12346\"}")).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isCreated());
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+home+"/vehicles").with(request).with(csrf).contentType("application/json").content(body)),409,"VEHICLE_LIMIT_EXCEEDED",plate);
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+Long.MAX_VALUE+"/vehicles").with(request).with(csrf).contentType("application/json").content(body)),404,"HOUSEHOLD_NOT_FOUND",plate);
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/vehicles/"+Long.MAX_VALUE+"/stop").with(request).with(csrf)),404,"VEHICLE_NOT_FOUND",plate);
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+home+"/vehicles").with(request).with(csrf).contentType("application/json").content("{\"vehicleType\":\"CAR\",\"plate\":\"29/12345\"}")),400,"VALIDATION","29/12345");
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/vehicles/"+vehicle+"/stop").with(request).with(csrf)).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk()).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.status").value("INACTIVE")).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.stoppedAt").exists());
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/vehicles/"+vehicle+"/stop").with(request).with(csrf)),409,"VEHICLE_ALREADY_STOPPED",plate);
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",home); entityManager.clear();
        checkVehicleError(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/households/"+home+"/vehicles").with(request).with(csrf).contentType("application/json").content(body)),409,"HOUSEHOLD_INACTIVE",plate);
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker+"R");
        long resident=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker+"R");
        var orphan=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(resident,marker+"R","test","RESIDENT",null,false);
        var orphanAuth=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(orphan,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_RESIDENT")));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/resident/vehicles").with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(orphanAuth))).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isForbidden());
    }
    private void checkVehicleError(org.springframework.test.web.servlet.ResultActions response, int status, String code, String plate) throws Exception {
        var result=response.andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().is(status)).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.code").value(code)).andReturn();
        assertFalse(result.getResponse().getContentAsString().contains(plate));
    }

}
