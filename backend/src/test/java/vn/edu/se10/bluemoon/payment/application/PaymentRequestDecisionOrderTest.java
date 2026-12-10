package vn.edu.se10.bluemoon.payment.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.ConflictException;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;

class PaymentRequestDecisionOrderTest {
    private static final long REQUEST_ID = 71L;
    private static final long HOUSEHOLD_ID = 15L;
    private static final long INVOICE_ID = 22L;
    private static final Instant NOW = Instant.parse("2026-12-10T03:00:00Z");

    @Test void closedRequestWinsOverCancelledInvoiceStaleError() {
        assertNotPendingBeforeStale("CANCELLED", NOW.plusSeconds(600));
    }

    @Test void expiredRequestWinsOverCancelledInvoiceStaleError() {
        assertNotPendingBeforeStale("PENDING", NOW.minusSeconds(1));
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private void assertNotPendingBeforeStale(String status, Instant expiresAt) {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        PaymentService payments = mock(PaymentService.class);
        PaymentInvoiceAccess billing = mock(PaymentInvoiceAccess.class);
        var service = new PaymentRequestService(jdbc, payments, mock(AuditService.class), mock(ObjectMapper.class),
                Clock.fixed(NOW, ZoneOffset.UTC), billing, mock(HouseholdLookup.class));
        String key = "00000000-0000-0000-0000-000000000071";
        when(payments.command(eq(key), anyList(), eq(PaymentRequestService.Decision.class), any(Supplier.class)))
                .thenAnswer(invocation -> ((Supplier<?>) invocation.getArgument(3)).get());
        doAnswer(invocation -> null).when(payments).lockHousehold(HOUSEHOLD_ID);
        when(billing.paymentDebtInvoice(INVOICE_ID)).thenReturn(new PaymentInvoiceAccess.PaymentDebtInvoice(
                INVOICE_ID, HOUSEHOLD_ID, 5L, "2026-11", LocalDate.of(2026, 11, 30), "ISSUED", "CANCELLED",
                new BigDecimal("456789"), new BigDecimal("456789")));
        when(billing.lockIssued(INVOICE_ID)).thenThrow(new ConflictException("INVALID_STATE"));
        doAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            RowMapper mapper = invocation.getArgument(1);
            ResultSet rs = mock(ResultSet.class);
            if (sql.contains("payment_request_items")) {
                when(rs.getLong("invoice_id")).thenReturn(INVOICE_ID);
                when(rs.getBigDecimal("amount")).thenReturn(new BigDecimal("456789"));
            } else {
                when(rs.getLong("id")).thenReturn(REQUEST_ID);
                when(rs.getLong("household_id")).thenReturn(HOUSEHOLD_ID);
                when(rs.getString("scope")).thenReturn("ALL");
                when(rs.getBigDecimal("amount")).thenReturn(new BigDecimal("456789"));
                when(rs.getString("status")).thenReturn(status);
                when(rs.getLong("created_by")).thenReturn(9L);
                when(rs.getTimestamp("created_at")).thenReturn(Timestamp.from(NOW.minusSeconds(300)));
                when(rs.getTimestamp("expires_at")).thenReturn(Timestamp.from(expiresAt));
                when(rs.getString("household_code")).thenReturn("H-15");
            }
            return List.of(mapper.mapRow(rs, 0));
        }).when(jdbc).query(anyString(), any(RowMapper.class), any(Object[].class));

        var error = assertThrows(ConflictException.class, () -> service.confirm(REQUEST_ID, key,
                new AuthenticatedUser(9L, "accountant", "Accountant", "ACCOUNTANT", null, false)));
        assertEquals("PAYMENT_REQUEST_NOT_PENDING", error.code());
    }
}
