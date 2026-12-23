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

@SpringBootTest @org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc @Import(VehicleFeeBillingIT.FixedClock.class) @Transactional
class VehicleFeeBillingIT {
    @TestConfiguration static class FixedClock {
        @Bean @Primary Clock vehicleClock() { return Clock.fixed(Instant.parse("9001-08-15T00:00:00Z"),ZoneOffset.UTC); }
    }
    @Autowired JdbcTemplate jdbc;
    @jakarta.persistence.PersistenceContext jakarta.persistence.EntityManager entityManager;
    @Autowired org.springframework.test.web.servlet.MockMvc mvc;
    @Autowired vn.edu.se10.bluemoon.reporting.persistence.FeeCollectionReportReadStore report;
    @Autowired VehicleService vehicles;
    @Autowired BillingPeriodService periods;
    @Autowired FeeImportService imports;
    @Autowired FeeCalculationService feeCalculation;
    @Autowired FeeRateService feeRates;
    @Autowired vn.edu.se10.bluemoon.residency.application.HouseholdLookup households;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Test void vehicleCountsAreSnapshottedAndIssued() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"Y",marker+"Y");
        long emptyHome=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"Y");
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"},{"CAR_FEE","1200000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        var stoppedLater=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12347"),actor);
        var retired=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12348"),actor);
        vehicles.stop(retired.id(),actor);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        var household=periods.preview(period.getId(),0,20).households().content().stream().filter(h->h.householdId()==home).findFirst().orElseThrow();
        assertEquals(0,new java.math.BigDecimal("1870000").compareTo(new java.math.BigDecimal(household.total())));
        var bike=household.lines().stream().filter(l->l.feeTypeCode().equals("MOTORBIKE_FEE")).findFirst().orElseThrow();
        assertEquals(0,new java.math.BigDecimal("2").compareTo(new java.math.BigDecimal(bike.quantity())));
        assertEquals("140000",bike.amount());
        assertEquals("VEHICLE",bike.unit());
        assertNull(bike.areaM2()); assertNotNull(bike.feeRateId());
        assertEquals(0,new java.math.BigDecimal("70000").compareTo(new java.math.BigDecimal(bike.unitPrice())));
        var car=household.lines().stream().filter(l->l.feeTypeCode().equals("CAR_FEE")).findFirst().orElseThrow();
        assertEquals(0,java.math.BigDecimal.ONE.compareTo(new java.math.BigDecimal(car.quantity())));
        assertEquals(0,new java.math.BigDecimal("1200000").compareTo(new java.math.BigDecimal(car.amount())));
        var withoutVehicles=periods.preview(period.getId(),0,20).households().content().stream().filter(h->h.householdId()==emptyHome).findFirst().orElseThrow();
        assertEquals(2,withoutVehicles.lines().size());
        assertTrue(withoutVehicles.lines().stream().noneMatch(l->l.calculationMethod()==vn.edu.se10.bluemoon.billing.persistence.CalculationMethod.PER_VEHICLE));
        var submitted=periods.submit(period.getId(),period.getVersion(),actor);
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM billing_submission_items s JOIN billing_submissions b ON b.id=s.submission_id WHERE b.period_id=? AND s.household_id=? AND s.calculation_method='PER_VEHICLE'",Integer.class,period.getId(),home));
        periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor);
        assertEquals(0,jdbc.queryForObject("SELECT SUM(total) FROM invoices WHERE period_id=?",java.math.BigDecimal.class,period.getId()).compareTo(jdbc.queryForObject("SELECT total FROM billing_submissions WHERE period_id=?",java.math.BigDecimal.class,period.getId())));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=? AND l.calculation_method='PER_VEHICLE'",Integer.class,period.getId(),home));
        assertEquals(1870000,jdbc.queryForObject("SELECT total FROM invoices WHERE period_id=? AND household_id=?",Integer.class,period.getId(),home));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoices i WHERE i.period_id=? AND i.total<>(SELECT SUM(l.amount) FROM invoice_lines l WHERE l.invoice_id=i.id)",Integer.class,period.getId()));
        long invoice=jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?",Long.class,period.getId(),home);
        String snapshotSql="SELECT fee_type_code,quantity,amount FROM invoice_lines WHERE invoice_id=? ORDER BY fee_type_code";
        var linesBefore=jdbc.queryForList(snapshotSql,invoice);
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,household_id,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='RESIDENT'),?,'test','test','ACTIVE',?,NOW(6),NOW(6))",marker+"R",home);
        long resident=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker+"R");
        var principal=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(resident,marker+"R","test","RESIDENT",home,false);
        var authentication=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(principal,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_RESIDENT")));
        var response=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/resident/invoices/"+invoice).with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(authentication)))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk()).andReturn().getResponse().getContentAsString();
        var tree=tools.jackson.databind.json.JsonMapper.builder().build().readTree(response);
        assertFalse(response.contains("29A12345")); assertFalse(response.contains("29A12346"));
        var line=java.util.stream.StreamSupport.stream(tree.get("lines").spliterator(),false).filter(row->row.get("feeTypeCode").asString().equals("MOTORBIKE_FEE")).findFirst().orElseThrow();
        assertEquals("VEHICLE",line.get("unit").asString());
        assertEquals(0,new java.math.BigDecimal("2").compareTo(new java.math.BigDecimal(line.get("quantity").asString())));
        assertEquals(0,new java.math.BigDecimal("1870000").compareTo(new java.math.BigDecimal(tree.get("remaining").asString())));
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ACCOUNTANT'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker+"C");
        long accountant=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker+"C");
        var admin=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(accountant,marker+"C","test","ACCOUNTANT",null,false);
        var adminAuth=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(admin,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ACCOUNTANT")));
        var adminJson=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/invoices/"+invoice).with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(adminAuth))).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk()).andReturn().getResponse().getContentAsString();
        assertFalse(adminJson.contains("29A12345")); assertFalse(adminJson.contains("29A12346"));
        var sum=jdbc.queryForObject("SELECT SUM(total) FROM invoices WHERE period_id=?",java.math.BigDecimal.class,period.getId());
        assertEquals(0,sum.compareTo(report.load("9001-08",Instant.now()).totals().totalDue()));
        vehicles.stop(stoppedLater.id(),actor);
        assertEquals(linesBefore,jdbc.queryForList(snapshotSql,invoice));
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12349"),actor);
        assertEquals(linesBefore,jdbc.queryForList(snapshotSql,invoice));
        long carType=jdbc.queryForObject("SELECT id FROM fee_types WHERE code='CAR_FEE'",Long.class);
        feeRates.create(new vn.edu.se10.bluemoon.billing.api.CreateFeeRateRequest(carType,new java.math.BigDecimal("1300000"),LocalDate.of(9001,9,1)),actor);
        assertEquals(linesBefore,jdbc.queryForList(snapshotSql,invoice));
        assertEquals(1870000,jdbc.queryForObject("SELECT total FROM invoices WHERE period_id=? AND household_id=?",Integer.class,period.getId(),home));
        assertEquals(0,new java.math.BigDecimal("2").compareTo(jdbc.queryForObject("SELECT l.quantity FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=? AND l.fee_type_code='MOTORBIKE_FEE'",java.math.BigDecimal.class,period.getId(),home)));
        periods.cancel(period.getId(),period.getVersion(),"Điều chỉnh",actor, "ADMIN");
        assertEquals("CANCELLED",jdbc.queryForObject("SELECT status FROM invoices WHERE id=?",String.class,invoice));
        var next=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        var nextSubmitted=periods.submit(next.getId(),next.getVersion(),actor);
        periods.issue(next.getId(),nextSubmitted.getVersion(),nextSubmitted.getRevision(),actor);
        assertEquals(0,java.math.BigDecimal.ONE.compareTo(jdbc.queryForObject("SELECT l.quantity FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=? AND l.fee_type_code='MOTORBIKE_FEE'",java.math.BigDecimal.class,next.getId(),home)));
        assertEquals(0,new java.math.BigDecimal("2").compareTo(jdbc.queryForObject("SELECT quantity FROM invoice_lines WHERE invoice_id=? AND fee_type_code='MOTORBIKE_FEE'",java.math.BigDecimal.class,invoice)));
        next.incrementReceiptCount(); entityManager.flush();
        assertEquals("PERIOD_HAS_RECEIPTS",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.cancel(next.getId(),next.getVersion(),"test",actor, "ADMIN")).code());
    }
    @Test void changedVehicleCountsBlockIssue() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        var original=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        var submitted=periods.submit(period.getId(),period.getVersion(),actor);
        vehicles.stop(original.id(),actor);
        assertEquals("BILLING_INPUT_CHANGED",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor)).code());
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12347"),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        var error=assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor));
        assertEquals("BILLING_INPUT_CHANGED",error.code());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoices WHERE period_id=?",Integer.class,period.getId()));
        long revision=submitted.getRevision();
        var withdrawn=periods.withdraw(period.getId(),submitted.getVersion(),actor);
        var resubmitted=periods.submit(period.getId(),withdrawn.getVersion(),actor);
        assertEquals(revision+1,resubmitted.getRevision());
        assertEquals("ISSUED",periods.issue(period.getId(),resubmitted.getVersion(),resubmitted.getRevision(),actor).getStatus());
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
        var car=vehicles.create(home,new CreateVehicleRequest("CAR","29A12349"),actor);
        assertEquals("BILLING_INPUT_CHANGED",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor)).code());
        vehicles.stop(car.id(),actor);
        vehicles.stop(bike.id(),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        assertEquals("ISSUED",periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor).getStatus());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND l.fee_type_code='CAR_FEE'",Integer.class,period.getId()));
    }

    @Test void missingVehicleRateBlocksOnlyWhenActiveVehiclesNeedIt() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'INACTIVE',NOW(6),NOW(6))",marker+"I",marker+"I");
        long inactive=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"I");
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR','29A12349','ACTIVE',?,NOW(6))",inactive,actor);
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        assertEquals(2,periods.preview(period.getId(),0,20).households().content().stream().filter(h->h.householdId()==home).findFirst().orElseThrow().lines().size());
        var firstSubmission=periods.submit(period.getId(),period.getVersion(),actor);
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM billing_submission_items s JOIN billing_submissions b ON b.id=s.submission_id WHERE b.period_id=? AND s.fee_type_code='CAR_FEE'",Integer.class,period.getId()));
        periods.withdraw(period.getId(),firstSubmission.getVersion(),actor);
        var car=vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor);
        assertEquals("FEE_RATE_UNAVAILABLE",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.preview(period.getId(),0,20)).code());
        assertEquals("FEE_RATE_UNAVAILABLE",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.submit(period.getId(),period.getVersion(),actor)).code());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM billing_submissions WHERE period_id=?",Integer.class,period.getId()));
        assertEquals("DRAFT",jdbc.queryForObject("SELECT status FROM billing_periods WHERE id=?",String.class,period.getId()));
        vehicles.stop(car.id(),actor);
        assertEquals(2,periods.preview(period.getId(),0,20).households().content().stream().filter(h->h.householdId()==home).findFirst().orElseThrow().lines().size());
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12346"),actor);
        jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,1200000,'9001-08-01',?,NOW(6) FROM fee_types WHERE code='CAR_FEE'",actor);
        assertEquals("PENDING_APPROVAL",periods.submit(period.getId(),period.getVersion(),actor).getStatus());
    }
    @Test void importedAndVehicleAmountsRemainSeparateAndChangesBlockIssue() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        for (String suffix : new String[]{"A","B"}) jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+suffix,marker+suffix);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"A");
        long other=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"B");
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12345"),actor);
        vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12346"),actor);
        vehicles.create(other,new CreateVehicleRequest("MOTORBIKE","29A12347"),actor);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        String header="household_code,period,service,amount\n";
        String csv=header+marker+"A,9001-08,ELECTRICITY,123456\n"+marker+"B,9001-08,ELECTRICITY,999";
        imports.importCsv(period.getId(),"ELECTRICITY",csv.getBytes(java.nio.charset.StandardCharsets.UTF_8),actor);
        imports.notCollected(period.getId(),"WATER",actor); imports.notCollected(period.getId(),"INTERNET",actor);
        var preview=periods.preview(period.getId(),0,20).households().content().stream().filter(h->h.householdId()==home).findFirst().orElseThrow();
        assertEquals(4,preview.lines().size());
        var expectedAmounts=java.util.Map.of("MANAGEMENT_FEE","500000","WASTE_FEE","30000","ELECTRICITY_FEE","123456","MOTORBIKE_FEE","140000");
        for(var line : preview.lines()) assertEquals(0,new java.math.BigDecimal(expectedAmounts.get(line.feeTypeCode())).compareTo(new java.math.BigDecimal(line.amount())));
        assertEquals(0,new java.math.BigDecimal("793456").compareTo(new java.math.BigDecimal(preview.total())));
        var electric=preview.lines().stream().filter(l->l.feeTypeCode().equals("ELECTRICITY_FEE")).findFirst().orElseThrow();
        assertNull(electric.feeRateId()); assertEquals("MONTH",electric.unit());
        assertEquals(0,java.math.BigDecimal.ONE.compareTo(new java.math.BigDecimal(electric.quantity())));
        var legacyPreview=feeCalculation.preview(home,"9001-08");
        assertEquals(2,legacyPreview.lines().size());
        assertEquals(0,new java.math.BigDecimal("530000").compareTo(legacyPreview.total()));
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ACCOUNTANT'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker+"C");
        long accountant=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker+"C");
        var principal=new vn.edu.se10.bluemoon.identity.application.AuthenticatedUser(accountant,marker+"C","test","ACCOUNTANT",null,false);
        var auth=org.springframework.security.authentication.UsernamePasswordAuthenticationToken.authenticated(principal,null,java.util.List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ACCOUNTANT")));
        var feeResponse=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/fee-preview?householdId="+home+"&period=9001-08").with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication(auth)))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.lines.length()").value(2))
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.total").value(530000)).andReturn().getResponse().getContentAsString();
        var feeJson=tools.jackson.databind.json.JsonMapper.builder().build().readTree(feeResponse);
        var expectedFees=java.util.Map.of("MANAGEMENT_FEE","500000","WASTE_FEE","30000");
        for(var line : feeJson.get("lines")) assertEquals(0,new java.math.BigDecimal(expectedFees.get(line.get("feeTypeCode").asString())).compareTo(new java.math.BigDecimal(line.get("amount").asString())));
        var submitted=periods.submit(period.getId(),period.getVersion(),actor);
        String changed=header+marker+"A,9001-08,ELECTRICITY,123457\n"+marker+"B,9001-08,ELECTRICITY,999";
        imports.importCsv(period.getId(),"ELECTRICITY",changed.getBytes(java.nio.charset.StandardCharsets.UTF_8),actor);
        assertEquals("BILLING_INPUT_CHANGED",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor)).code());
        imports.importCsv(period.getId(),"ELECTRICITY",csv.getBytes(java.nio.charset.StandardCharsets.UTF_8),actor);
        var extra=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","29A12348"),actor);
        assertEquals("BILLING_INPUT_CHANGED",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor)).code());
        vehicles.stop(extra.id(),actor);
        periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor);
        assertEquals(4,jdbc.queryForObject("SELECT COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=?",Integer.class,period.getId(),home));
        assertEquals(793456,jdbc.queryForObject("SELECT total FROM invoices WHERE period_id=? AND household_id=?",Integer.class,period.getId(),home));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoices i WHERE i.period_id=? AND i.total<>(SELECT SUM(l.amount) FROM invoice_lines l WHERE l.invoice_id=i.id)",Integer.class,period.getId()));
    }

    @Test @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void householdBillingLockBlocksAddingVehicleUntilCommit() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        String plate="V"+marker.replace("-","").substring(0,10).toUpperCase(java.util.Locale.ROOT);
        var tx=new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        tx.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_REPEATABLE_READ);
        var locked=new java.util.concurrent.CountDownLatch(1); var release=new java.util.concurrent.CountDownLatch(1); var started=new java.util.concurrent.CountDownLatch(1);
        try (var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var holder=pool.submit(()->tx.executeWithoutResult(status->{
                households.lockActiveForBilling(); locked.countDown();
                try { if(!release.await(10,java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("timeout"); }
                catch(InterruptedException ex) { Thread.currentThread().interrupt(); throw new AssertionError(ex); }
            }));
            assertTrue(locked.await(10,java.util.concurrent.TimeUnit.SECONDS));
            var writer=pool.submit(()->{ started.countDown(); return vehicles.create(home,new CreateVehicleRequest("CAR",plate),actor); });
            assertTrue(started.await(10,java.util.concurrent.TimeUnit.SECONDS));
            Thread.sleep(1000); assertFalse(writer.isDone());
            release.countDown(); holder.get(10,java.util.concurrent.TimeUnit.SECONDS); assertEquals("ACTIVE",writer.get(10,java.util.concurrent.TimeUnit.SECONDS).status());
        } finally {
            release.countDown(); jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?",actor);
            jdbc.update("DELETE FROM vehicles WHERE household_id=?",home); jdbc.update("DELETE FROM households WHERE id=?",home); jdbc.update("DELETE FROM users WHERE id=?",actor);
        }
    }

    @Test void newlyAddedVehicleWithMissingRateRejectsIssueBeforeComparison() {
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
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12346"),actor);
        assertEquals("FEE_RATE_UNAVAILABLE",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor)).code());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoices WHERE period_id=?",Integer.class,period.getId()));
    }

    @Test @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void concurrentSubmitAndVehicleMutationAlwaysChecksSnapshot() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        java.util.List<Long> createdPeriods=new java.util.ArrayList<>();
        try (var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"}})
                jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
            for (int attempt=0;attempt<20;attempt++) {
                var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor); createdPeriods.add(period.getId());
                if (attempt==0) for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
                var start=new java.util.concurrent.CountDownLatch(1);
                String plate="V"+marker.replace("-","").substring(0,8).toUpperCase(java.util.Locale.ROOT)+String.format("%02d",attempt);
                var submit=pool.submit(()->{ start.await(); return periods.submit(period.getId(),period.getVersion(),actor); });
                var add=pool.submit(()->{ start.await(); return vehicles.create(home,new CreateVehicleRequest("MOTORBIKE",plate),actor); });
                start.countDown(); var submitted=submit.get(20,java.util.concurrent.TimeUnit.SECONDS); var vehicle=add.get(20,java.util.concurrent.TimeUnit.SECONDS);
                int snapshot=jdbc.queryForObject("SELECT COALESCE(SUM(s.quantity),0) FROM billing_submission_items s JOIN billing_submissions b ON b.id=s.submission_id WHERE b.period_id=? AND s.household_id=? AND s.fee_type_code='MOTORBIKE_FEE'",Integer.class,period.getId(),home);
                int active=jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE household_id=? AND vehicle_type='MOTORBIKE' AND status='ACTIVE'",Integer.class,home);
                if (snapshot==active) {
                    periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor);
                } else {
                    assertEquals("BILLING_INPUT_CHANGED",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor)).code());
                    var withdrawn=periods.withdraw(period.getId(),submitted.getVersion(),actor);
                    var again=periods.submit(period.getId(),withdrawn.getVersion(),actor);
                    periods.issue(period.getId(),again.getVersion(),again.getRevision(),actor);
                }
                long version=jdbc.queryForObject("SELECT version FROM billing_periods WHERE id=?",Long.class,period.getId());
                periods.cancel(period.getId(),version,"test",actor, "ADMIN");
                vehicles.stop(vehicle.id(),actor);
            }
        } finally {
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?",actor);
            for (int index=createdPeriods.size()-1;index>=0;index--) {
                long id=createdPeriods.get(index);
                jdbc.update("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id=?)",id);
                jdbc.update("DELETE FROM invoices WHERE period_id=?",id);
                jdbc.update("DELETE FROM billing_submission_items WHERE submission_id IN (SELECT id FROM billing_submissions WHERE period_id=?)",id);
                jdbc.update("DELETE FROM billing_submissions WHERE period_id=?",id);
                jdbc.update("DELETE FROM billing_periods WHERE id=?",id);
            }
            jdbc.update("DELETE FROM fee_import_services WHERE updated_by=?",actor);
            jdbc.update("DELETE FROM fee_rates WHERE created_by=?",actor);
            jdbc.update("DELETE FROM vehicles WHERE household_id=?",home);
            jdbc.update("DELETE FROM households WHERE id=?",home);
            jdbc.update("DELETE FROM users WHERE id=?",actor);
        }
    }

    @Test @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void concurrentIssueAndStopNeverChangeIssuedLines() throws Exception {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        Long periodId=null;
        try (var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"},{"MOTORBIKE_FEE","70000"}})
                jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
            var vehicle=vehicles.create(home,new CreateVehicleRequest("MOTORBIKE","V"+marker.replace("-","").substring(0,10).toUpperCase(java.util.Locale.ROOT)),actor);
            var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor); periodId=period.getId();
            for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
            var submitted=periods.submit(period.getId(),period.getVersion(),actor);
            var start=new java.util.concurrent.CountDownLatch(1);
            var issue=pool.submit(()->{ start.await(); try { periods.issue(period.getId(),submitted.getVersion(),submitted.getRevision(),actor); return "ISSUED"; } catch(vn.edu.se10.bluemoon.common.error.ConflictException ex) { return ex.code(); } });
            var stop=pool.submit(()->{ start.await(); return vehicles.stop(vehicle.id(),actor); });
            start.countDown(); String outcome=issue.get(20,java.util.concurrent.TimeUnit.SECONDS); assertEquals("INACTIVE",stop.get(20,java.util.concurrent.TimeUnit.SECONDS).status());
            if ("ISSUED".equals(outcome)) {
                assertEquals(0,java.math.BigDecimal.ONE.compareTo(jdbc.queryForObject("SELECT l.quantity FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE i.period_id=? AND i.household_id=? AND l.fee_type_code='MOTORBIKE_FEE'",java.math.BigDecimal.class,period.getId(),home)));
            } else {
                assertEquals("BILLING_INPUT_CHANGED",outcome);
                assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM invoices WHERE period_id=?",Integer.class,period.getId()));
            }
        } finally {
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id=?",actor);
            if(periodId!=null) {
                jdbc.update("DELETE FROM invoice_lines WHERE invoice_id IN (SELECT id FROM invoices WHERE period_id=?)",periodId);
                jdbc.update("DELETE FROM invoices WHERE period_id=?",periodId);
                jdbc.update("DELETE FROM billing_submission_items WHERE submission_id IN (SELECT id FROM billing_submissions WHERE period_id=?)",periodId);
                jdbc.update("DELETE FROM billing_submissions WHERE period_id=?",periodId);
                jdbc.update("DELETE FROM billing_periods WHERE id=?",periodId);
            }
            jdbc.update("DELETE FROM fee_import_services WHERE updated_by=?",actor); jdbc.update("DELETE FROM fee_rates WHERE created_by=?",actor);
            jdbc.update("DELETE FROM vehicles WHERE household_id=?",home); jdbc.update("DELETE FROM households WHERE id=?",home); jdbc.update("DELETE FROM users WHERE id=?",actor);
        }
    }

    @Test void missingVehicleRateLeavesDraftWithoutSubmission() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        for (String[] rate : new String[][]{{"MANAGEMENT_FEE","10000"},{"WASTE_FEE","30000"}})
            jdbc.update("INSERT INTO fee_rates(fee_type_id,unit_price,effective_from,created_by,created_at) SELECT id,?,'9001-08-01',?,NOW(6) FROM fee_types WHERE code=?",rate[1],actor,rate[0]);
        var period=periods.create("9001-08",LocalDate.of(9001,8,31),actor);
        vehicles.create(home,new CreateVehicleRequest("CAR","29A12345"),actor);
        for (String name : new String[]{"ELECTRICITY","WATER","INTERNET"}) imports.notCollected(period.getId(),name,actor);
        assertEquals("FEE_RATE_UNAVAILABLE",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.preview(period.getId(),0,20)).code());
        assertEquals("FEE_RATE_UNAVAILABLE",assertThrows(vn.edu.se10.bluemoon.common.error.ConflictException.class,()->periods.submit(period.getId(),period.getVersion(),actor)).code());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM billing_submissions WHERE period_id=?",Integer.class,period.getId()));
        assertEquals("DRAFT",jdbc.queryForObject("SELECT status FROM billing_periods WHERE id=?",String.class,period.getId()));
    }

    @Test @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void countVehiclesDoesNotDeadlockWithStoppingVehicleOfInactiveHousehold() throws Exception {
        String marker=UUID.randomUUID().toString();
        try {
            jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
            long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
            jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker+"A",marker+"A");
            jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'INACTIVE',NOW(6),NOW(6))",marker+"I",marker+"I");
            long inactive=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker+"I");
            String plate="V"+marker.replace("-","").substring(0,10).toUpperCase(java.util.Locale.ROOT);
            jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR',?,'ACTIVE',?,NOW(6))",inactive,plate,actor);
            long vehicle=jdbc.queryForObject("SELECT id FROM vehicles WHERE active_plate=?",Long.class,plate);
            var tx=new org.springframework.transaction.support.TransactionTemplate(transactionManager);
            tx.setIsolationLevel(org.springframework.transaction.TransactionDefinition.ISOLATION_REPEATABLE_READ);
            try (var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
                for(int i=0;i<20;i++) {
                    jdbc.update("UPDATE vehicles SET status='ACTIVE',stopped_by=NULL,stopped_at=NULL WHERE id=?",vehicle);
                    var vehicleLocked=new java.util.concurrent.CountDownLatch(1);
                    var householdLocked=new java.util.concurrent.CountDownLatch(1);
                    var counter=pool.submit(()->tx.executeWithoutResult(status->{
                        households.lockActiveForBilling();
                        jdbc.queryForObject("SELECT id FROM vehicles WHERE id=? FOR SHARE",Long.class,vehicle);
                        vehicleLocked.countDown();
                        try { if(!householdLocked.await(10,java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("household lock timeout"); }
                        catch(InterruptedException ex) { Thread.currentThread().interrupt(); throw new AssertionError(ex); }
                        assertFalse(households.lockVehicleCountsForBilling().containsKey(inactive+":CAR_FEE"));
                    }));
                    var stopper=pool.submit(()->tx.executeWithoutResult(status->{
                        try { if(!vehicleLocked.await(10,java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("vehicle lock timeout"); }
                        catch(InterruptedException ex) { Thread.currentThread().interrupt(); throw new AssertionError(ex); }
                        jdbc.queryForObject("SELECT id FROM households WHERE id=? FOR UPDATE",Long.class,inactive);
                        householdLocked.countDown();
                        assertEquals("INACTIVE",vehicles.stop(vehicle,actor).status());
                    }));
                    counter.get(20,java.util.concurrent.TimeUnit.SECONDS);
                    stopper.get(20,java.util.concurrent.TimeUnit.SECONDS);
                }
            }
        } finally {
            jdbc.update("DELETE FROM audit_log WHERE actor_user_id IN (SELECT id FROM users WHERE username=?)",marker);
            jdbc.update("DELETE FROM vehicles WHERE household_id IN (SELECT id FROM households WHERE household_code IN (?,?))",marker+"A",marker+"I");
            jdbc.update("DELETE FROM households WHERE household_code IN (?,?)",marker+"A",marker+"I");
            jdbc.update("DELETE FROM users WHERE username=?",marker);
        }
    }

}
