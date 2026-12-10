package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;

@SpringBootTest
@Transactional
class PaymentRequestIT {
    @Autowired JdbcTemplate jdbc;
    @Autowired PaymentRequestService requests;

    @Test void createsAndReplaysHouseholdDebtRequestThenCancels() {
        long accountant = user("ACCOUNTANT");
        long resident = user("RESIDENT");
        long household = household();
        jdbc.update("UPDATE users SET household_id=? WHERE id=?", household, resident);
        long invoice = invoice(accountant, household, "V220-" + UUID.randomUUID().toString().substring(0,8));
        var actor = new AuthenticatedUser(resident,"resident","Resident","RESIDENT",household,false);
        String key = UUID.randomUUID().toString();

        var created = requests.create(null,key,actor);
        assertEquals("PENDING",created.status());
        assertEquals("400000",created.amount());
        assertEquals("MOPHONG-000000",created.accountNumber());
        assertEquals("MÔ PHỎNG",created.notice());
        assertTrue(created.qrPayload().contains("\"amount\":\"400000\""));
        assertEquals(invoice,created.items().getFirst().invoiceId());
        assertEquals(created,requests.create(null,key,actor));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM payment_requests",Integer.class));
        var cancelled = requests.cancel(created.requestId(),UUID.randomUUID().toString(),actor);
        assertEquals("CANCELLED",cancelled.status());
        assertThrows(RuntimeException.class,()->requests.current(actor));
    }

    private long user(String role) {
        String username=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at) VALUES ((SELECT id FROM roles WHERE code=?), ?, 'test', 'test', 'ACTIVE', NOW(6), NOW(6))",role,username);
        return jdbc.queryForObject("SELECT id FROM users WHERE username=?",Long.class,username);
    }
    private long household() {
        String marker=UUID.randomUUID().toString();
        jdbc.update("INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at) VALUES (?, ?, 30, 'ACTIVE', NOW(6), NOW(6))",marker,marker);
        return jdbc.queryForObject("SELECT id FROM households WHERE household_code=?",Long.class,marker);
    }
    private long invoice(long actor,long household,String period) {
        jdbc.update("INSERT INTO billing_periods (period, due_date, status, version, revision, receipt_count, created_by, created_at) VALUES (?, '9999-12-31', 'ISSUED', 0, 1, 0, ?, NOW(6))",period,actor);
        long periodId=jdbc.queryForObject("SELECT id FROM billing_periods WHERE period=?",Long.class,period);
        jdbc.update("INSERT INTO invoices (period_id, household_id, household_code, apartment_code, due_date, total, status, issued_at) VALUES (?, ?, 'H1', 'A1', '9999-12-31', 400000, 'ISSUED', NOW(6))",periodId,household);
        return jdbc.queryForObject("SELECT id FROM invoices WHERE period_id=?",Long.class,periodId);
    }
}
