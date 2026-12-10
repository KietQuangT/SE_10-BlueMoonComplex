package vn.edu.se10.bluemoon.payment;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import tools.jackson.databind.ObjectMapper;
import vn.edu.se10.bluemoon.billing.application.PaymentInvoiceAccess;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.identity.application.AuthenticatedUser;
import vn.edu.se10.bluemoon.payment.application.PaymentRequestService;
import vn.edu.se10.bluemoon.payment.application.PaymentService;
import vn.edu.se10.bluemoon.residency.application.HouseholdLookup;

class PaymentRequestServiceTest {
    private final HouseholdLookup households = mock(HouseholdLookup.class);
    private final PaymentRequestService service = new PaymentRequestService(mock(JdbcTemplate.class), mock(PaymentService.class),
            mock(AuditService.class), mock(ObjectMapper.class), Clock.systemUTC(), mock(PaymentInvoiceAccess.class), households);

    @Test void rejectsResidentWithoutHouseholdLikeResidentInvoiceFlow() {
        var actor = new AuthenticatedUser(7,"resident","Resident","RESIDENT",null,false);
        assertThrows(AccessDeniedException.class, () -> service.current(actor));
        verifyNoInteractions(households);
    }

    @Test void rejectsResidentWhoseHouseholdNoLongerExists() {
        when(households.findStatus(12)).thenReturn(Optional.empty());
        var actor = new AuthenticatedUser(7,"resident","Resident","RESIDENT",12L,false);
        assertThrows(AccessDeniedException.class, () -> service.current(actor));
        verify(households).findStatus(12);
    }
}
