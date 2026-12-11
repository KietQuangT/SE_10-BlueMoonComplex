package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Transactional
class BillingSchemaIT {
    @Autowired JdbcTemplate jdbc;

    @Test
    void vehicleSchemaEnforcesActivePlateAndDistinctVietnameseLetter() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(role_id,username,password_hash,full_name,status,created_at,updated_at) VALUES((SELECT id FROM roles WHERE code='ADMIN'),?,'test','test','ACTIVE',NOW(6),NOW(6))",marker);
        Long actor=jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,marker);
        jdbc.update("INSERT INTO households(household_code,apartment_code,area_m2,status,created_at,updated_at) VALUES(?,?,50,'ACTIVE',NOW(6),NOW(6))",marker,marker);
        Long home=jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
        String insert="INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?, 'CAR', ?, 'ACTIVE', ?, NOW(6))";
        jdbc.update(insert,home,"MĐ12345",actor);
        jdbc.update(insert,home,"MD12345",actor);
        assertThrows(DataIntegrityViolationException.class,()->jdbc.update(insert,home,"MĐ12345",actor));
        assertThatThrownBy(()->jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'BICYCLE','XX1234','ACTIVE',?,NOW(6))",home,actor)).isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_vehicle_type");
        assertThatThrownBy(()->jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR','XX1234','INACTIVE',?,NOW(6))",home,actor)).isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_vehicle_stopped");
        assertThatThrownBy(()->jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at) VALUES(?,'CAR','XX1234','BROKEN',?,NOW(6))",home,actor)).isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_vehicle_status");
        assertThatThrownBy(()->jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at,stopped_by,stopped_at) VALUES(?,'CAR','XX1234','ACTIVE',?,NOW(6),?,NOW(6))",home,actor,actor)).isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_vehicle_stopped");
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at,stopped_by,stopped_at) VALUES(?,'CAR','MĐ12345','INACTIVE',?,NOW(6),?,NOW(6))",home,actor,actor);
        jdbc.update("INSERT INTO vehicles(household_id,vehicle_type,plate,status,created_by,created_at,stopped_by,stopped_at) VALUES(?,'CAR','MĐ12345','INACTIVE',?,NOW(6),?,NOW(6))",home,actor,actor);
        org.junit.jupiter.api.Assertions.assertEquals(3,jdbc.queryForObject("SELECT COUNT(*) FROM vehicles WHERE plate='MĐ12345' COLLATE utf8mb4_0900_as_cs",Integer.class));
        org.junit.jupiter.api.Assertions.assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM fee_types WHERE code IN ('MOTORBIKE_FEE','CAR_FEE') AND calculation_method='PER_VEHICLE'",Integer.class));
        org.junit.jupiter.api.Assertions.assertEquals(3,jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND constraint_name IN ('ck_fee_types_method_v4','ck_submission_item_method_v4','ck_invoice_line_method_v4')",Integer.class));
        org.junit.jupiter.api.Assertions.assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND constraint_name IN ('ck_fee_types_method_v2','ck_submission_item_method_v2','ck_invoice_line_method_v2','ck_fee_types_method_v3','ck_submission_item_method_v3','ck_invoice_line_method_v3')",Integer.class));
    }

    @Test
    void onlyOneNonCancelledPeriodPerMonthButCancelledHistoryCanRemain() {
        String marker = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", marker);
        Long actor = jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
        String month = "9999-12";
        insertPeriod(actor, month, "CANCELLED");
        insertPeriod(actor, month, "CANCELLED");
        insertPeriod(actor, month, "DRAFT");
        assertThrows(DataIntegrityViolationException.class, () -> insertPeriod(actor, month, "PENDING_APPROVAL"));
    }

    @Test
    void mysqlEnforcesChecksAndForeignKeys() {
        String marker = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", marker);
        Long actor = jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at) VALUES ('9998-01', '9998-01-31', 'DRAFT', 0, 0, -1, ?, NOW(6))", actor))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_billing_period_counters");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at) VALUES ('9998-02', '9998-02-28', 'DRAFT', 0, 0, 0, 9223372036854775807, NOW(6))"))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("fk_billing_period_creator");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO voluntary_campaigns (name, opens_on, closes_on, status, version, created_by, created_at) VALUES ('test', '9998-02-02', '9998-02-01', 'DRAFT', 0, ?, NOW(6))", actor))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_campaign_dates");
    }

    @Test
    void importedFeeTypeAndNullableRateChecksMatchMethod() {
        String marker = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code='ACCOUNTANT'), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))", marker);
        Long actor = jdbc.queryForObject("SELECT id FROM users WHERE username=?", Long.class, marker);
        String householdCode = "schema-" + marker;
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 10, 'ACTIVE', NOW(6), NOW(6))", householdCode, householdCode);
        Long household = jdbc.queryForObject("SELECT id FROM households WHERE household_code=?", Long.class, householdCode);
        jdbc.update("INSERT INTO billing_periods (period,due_date,status,version,revision,receipt_count,created_by,created_at) VALUES ('9997-01','9997-01-31','DRAFT',0,0,0,?,NOW(6))", actor);
        Long periodId = jdbc.queryForObject("SELECT id FROM billing_periods WHERE period='9997-01' AND created_by=?", Long.class, actor);
        jdbc.update("INSERT INTO billing_submissions (period_id,revision,submitted_by,submitted_at,household_count,total) VALUES (?,1,?,NOW(6),1,1)", periodId, actor);
        Long submission = jdbc.queryForObject("SELECT id FROM billing_submissions WHERE period_id=?", Long.class, periodId);
        Long electricity = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='ELECTRICITY_FEE'", Long.class);
        Long water = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='WATER_FEE'", Long.class);
        Long management = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='MANAGEMENT_FEE'", Long.class);
        Long waste = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='WASTE_FEE'", Long.class);
        Long bike = jdbc.queryForObject("SELECT id FROM fee_types WHERE code='MOTORBIKE_FEE'", Long.class);
        jdbc.update("INSERT INTO fee_rates (fee_type_id,unit_price,effective_from,created_by,created_at) VALUES (?,1,'9997-01-01',?,NOW(6))", management, actor);
        Long rate = jdbc.queryForObject("SELECT id FROM fee_rates WHERE fee_type_id=? AND effective_from='9997-01-01'", Long.class, management);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO fee_types(code,name,calculation_method) VALUES(?,?,'UNKNOWN')", "bad-"+marker, "bad-"+marker))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_fee_types_method_v4");
        jdbc.update("INSERT INTO billing_submission_items(submission_id,household_id,household_code,apartment_code,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,?,?,?,'ELECTRICITY_FEE','Tiền điện','IMPORTED',1,1,NULL,1)", submission, household, householdCode, householdCode, electricity);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO billing_submission_items(submission_id,household_id,household_code,apartment_code,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,?,?,?,'WATER_FEE','Tiền nước','IMPORTED',1,1,?,1)", submission, household, householdCode, householdCode, water, rate))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_submission_item_rate_method");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO billing_submission_items(submission_id,household_id,household_code,apartment_code,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,?,?,?,'MANAGEMENT_FEE','Phí quản lý','AREA',1,1,NULL,1)", submission, household, householdCode, householdCode, management))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_submission_item_rate_method");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO billing_submission_items(submission_id,household_id,household_code,apartment_code,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,?,?,?,'WASTE_FEE','Phí rác','UNKNOWN',1,1,?,1)", submission, household, householdCode, householdCode, waste, rate))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_submission_item_method_v4");

        assertThatThrownBy(() -> jdbc.update("INSERT INTO billing_submission_items(submission_id,household_id,household_code,apartment_code,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,?,?,?,'MOTORBIKE_FEE','Bike','PER_VEHICLE',1,1,NULL,1)",submission,household,householdCode,householdCode,bike)).isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_submission_item_rate_method");
        jdbc.update("INSERT INTO billing_submission_items(submission_id,household_id,household_code,apartment_code,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,?,?,?,'MOTORBIKE_FEE','Bike','PER_VEHICLE',1,1,?,1)",submission,household,householdCode,householdCode,bike,rate);
        jdbc.update("INSERT INTO invoices(period_id,household_id,household_code,apartment_code,due_date,total,status,issued_at) VALUES(?,?,?,?, '9997-01-31',1,'ISSUED',NOW(6))", periodId, household, householdCode, householdCode);
        Long invoice = jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=? AND household_id=?", Long.class, periodId, household);
        jdbc.update("INSERT INTO invoice_lines(invoice_id,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?, 'ELECTRICITY_FEE','Tiền điện','IMPORTED',1,1,NULL,1)", invoice, electricity);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO invoice_lines(invoice_id,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,'MOTORBIKE_FEE','Bike','PER_VEHICLE',1,1,NULL,1)",invoice,bike)).isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_invoice_line_rate_method");
        jdbc.update("INSERT INTO invoice_lines(invoice_id,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?,'MOTORBIKE_FEE','Bike','PER_VEHICLE',1,1,?,1)",invoice,bike,rate);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO invoice_lines(invoice_id,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?, 'WATER_FEE','Tiền nước','IMPORTED',1,1,?,1)", invoice, water, rate))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_invoice_line_rate_method");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO invoice_lines(invoice_id,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?, 'MANAGEMENT_FEE','Phí quản lý','AREA',1,1,NULL,1)", invoice, management))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_invoice_line_rate_method");
        assertThatThrownBy(() -> jdbc.update("INSERT INTO invoice_lines(invoice_id,fee_type_id,fee_type_code,fee_type_name,calculation_method,quantity,unit_price,fee_rate_id,amount) VALUES(?,?, 'WASTE_FEE','Phí rác','UNKNOWN',1,1,?,1)", invoice, waste, rate))
                .isInstanceOf(DataAccessException.class).hasStackTraceContaining("ck_invoice_line_method_v4");
    }

    private void insertPeriod(Long actor, String month, String status) {
        jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at) VALUES (?, '9999-12-31', ?, 0, 0, 0, ?, NOW(6))", month, status, actor);
    }
}
