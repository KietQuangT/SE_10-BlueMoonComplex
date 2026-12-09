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
    @Autowired org.springframework.test.web.servlet.MockMvc mvc;
    @Autowired VehicleService vehicles;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean vn.edu.se10.bluemoon.common.audit.AuditService audit;
    @Test void limitsStopAndAuditKeepPlatePrivate() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))", marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        var first=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29-a.12345"),actor);
        assertEquals("29A12345",first.plate());
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12347"),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12348"),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12349"),actor);
        assertEquals("VEHICLE_LIMIT_EXCEEDED",assertThrows(ConflictException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A12350"),actor)).code());
        jdbc.update("UPDATE households SET status='INACTIVE' WHERE id=?",home);
        assertEquals("INACTIVE",vehicles.stop(first.id(),actor).status());
        assertEquals(5,vehicles.list(home,false).size());
        assertEquals(4,vehicles.list(home,true).size());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE entity_type='Vehicle' AND changes LIKE '%29A12345%'",Integer.class));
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
            var start=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> first=()->{start.await(); try { vehicles.create(a,new CreateVehicleRequest("CAR",plate),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            java.util.concurrent.Callable<String> second=()->{start.await(); try { vehicles.create(b,new CreateVehicleRequest("CAR",plate),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            var one=pool.submit(first); var two=pool.submit(second); start.countDown();
            assertEquals(java.util.Set.of("OK","VEHICLE_PLATE_EXISTS"),java.util.Set.of(one.get(),two.get()));
            assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE active_plate=?",Integer.class,plate));
            vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"1"),actor);
            vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"2"),actor);
            var limitStart=new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<String> bike1=()->{limitStart.await(); try { vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"3"),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            java.util.concurrent.Callable<String> bike2=()->{limitStart.await(); try { vehicles.create(a,new CreateVehicleRequest("MOTORBIKE",plate+"4"),actor); return "OK"; } catch (ConflictException ex) { return ex.code(); }};
            var third=pool.submit(bike1); var fourth=pool.submit(bike2); limitStart.countDown();
            assertEquals(java.util.Set.of("OK","VEHICLE_LIMIT_EXCEEDED"),java.util.Set.of(third.get(),fourth.get()));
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
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        try {
            vn.edu.se10.bluemoon.common.audit.AuditService target=org.springframework.test.util.AopTestUtils.getUltimateTargetObject(audit);
            org.mockito.Mockito.doThrow(new IllegalStateException("audit unavailable")).when(target).record(org.mockito.ArgumentMatchers.eq(actor),org.mockito.ArgumentMatchers.eq("VEHICLE_CREATED"),org.mockito.ArgumentMatchers.eq("Vehicle"),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyMap());
            assertThrows(IllegalStateException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor));
            assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE household_id=?",Integer.class,home));
            assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE actor_user_id=?",Integer.class,actor));
        } finally {
            org.mockito.Mockito.reset(org.springframework.test.util.AopTestUtils.getUltimateTargetObject(audit));
            jdbc.update("DELETE FROM vehicles WHERE household_id=?",home);
            jdbc.update("DELETE FROM households WHERE id=?",home);
            jdbc.update("DELETE FROM users WHERE id=?",actor);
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
        var user=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(actor,marker,"test","RESIDENT",a,false);
        var auth=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(user,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_RESIDENT")));
        var request=org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(auth);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/resident/vehicles").with(request))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.length()").value(1))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$[0].householdId").value(a));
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
        var first=vehicles.create(home,new CreateVehicleRequest("CAR","29a-123.45"),actor);
        assertEquals("VEHICLE_PLATE_EXISTS",assertThrows(ConflictException.class,()->vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor)).code());
        assertEquals("INACTIVE",vehicles.stop(first.id(),actor).status());
        assertEquals("VEHICLE_ALREADY_STOPPED",assertThrows(ConflictException.class,()->vehicles.stop(first.id(),actor)).code());
        var replacement=vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor);
        assertEquals("ACTIVE",replacement.status());
        assertEquals(2,vehicles.list(home,false).size());
        assertEquals(1,vehicles.list(home,true).size());
    }

}
