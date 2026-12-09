package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.billing.application.*;
import vn.edu.se10.bluemoon.residency.application.VehicleService;
import vn.edu.se10.bluemoon.residency.api.CreateVehicleRequest;

@SpringBootTest @Import(VehicleFeeBillingIT.FixedClock.class) @Transactional
class VehicleFeeBillingIT {
    @TestConfiguration static class FixedClock {
        @Bean @Primary Clock vehicleClock() { return Clock.fixed(Instant.parse("9001-08-15T00:00:00Z"),ZoneOffset.UTC); }
    }
    @Autowired JdbcTemplate jdbc;
    @Autowired VehicleService vehicles;
    @Autowired BillingPeriodService periods;
    @Autowired FeeImportService imports;
    @Test void vehicleCountsAreSnapshottedAndIssued() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"},{"CAR_FEE","1200000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        var stoppedLater=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12347"),actor);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        var household=periods.preview(period.getId(),0,20).households().content().stream().filter(h->h.householdId()==home).findFirst().orElseThrow();
        var bike=household.lines().stream().filter(l->l.feeTypeCode().equals("MOTORBIKE_FEE")).findFirst().orElseThrow();
        assertEquals(0,new java.math.BigDecimal("2").compareTo(new java.math.BigDecimal(bike.quantity())));
        assertEquals("140000",bike.amount());
        assertEquals("VEHICLE",bike.unit());
        var submitted=periods.submit(period.getId(),period.getVersion(),actor);
        periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor);
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=? AND l.calculation_method='PER_VEHICLE'",Integer.class,period.getId(),home));
        assertEquals(1870000,jdbc.queryForObject("SELECT total FROM invoices WHERE period_id=? AND household_id=?",Integer.class,period.getId(),home));
        vehicles.stop(stoppedLater.id(),actor);
        assertEquals(1870000,jdbc.queryForObject("SELECT total FROM invoices WHERE period_id=? AND household_id=?",Integer.class,period.getId(),home));
        assertEquals(0,new java.math.BigDecimal("2").compareTo(jdbc.queryForObject("SELECT l.quantity FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=? AND l.fee_type_code='MOTORBIKE_FEE'",java.math.BigDecimal.class,period.getId(),home)));
    }
    @Test void changedVehicleCountsBlockIssue() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        var submitted=periods.submit(period.getId(),period.getVersion(),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        var error=assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor));
        assertEquals("BILLING_INPUT_CHANGED",error.code());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoices WHERE period_id=?",Integer.class,period.getId()));
    }

    @Test void unusedVehicleRateDoesNotBlockIssue() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"CAR_FEE","1200000"},{"MOTORBIKE_FEE","70000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        var bike=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        var submitted=periods.submit(period.getId(),period.getVersion(),actor);
        vehicles.stop(bike.id(),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        assertEquals("ISSUED",periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor).getStatus());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND l.fee_type_code='CAR_FEE'",Integer.class,period.getId()));
    }

}
