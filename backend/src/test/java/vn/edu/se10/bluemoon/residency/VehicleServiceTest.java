package vn.edu.se10.bluemoon.residency;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import java.time.Clock;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.*;
import vn.edu.se10.bluemoon.residency.api.CreateVehicleRequest;
import vn.edu.se10.bluemoon.residency.application.VehicleService;
import vn.edu.se10.bluemoon.residency.persistence.*;

class VehicleServiceTest {
    private final HouseholdRepository households=mock(HouseholdRepository.class);
    private final VehicleStore store=mock(VehicleStore.class);
    private final AuditService audit=mock(AuditService.class);
    private final VehicleService service=new VehicleService(households,store,audit,Clock.systemUTC());
    @Test void validatesBeforeHouseholdAndChecksLimitBeforeDuplicate() {
        assertEquals("VALIDATION",assertThrows(BadRequestException.class,()->service.create(1,new CreateVehicleRequest("CAR","bad/plate"),1)).code());
        verifyNoInteractions(households);
        assertEquals("HOUSEHOLD_NOT_FOUND",assertThrows(NotFoundException.class,()->service.create(1,new CreateVehicleRequest("CAR","ABCD"),1)).code());
        Household home=mock(Household.class);
        when(households.lockById(1)).thenReturn(Optional.of(home));
        when(home.getStatus()).thenReturn("INACTIVE");
        assertEquals("HOUSEHOLD_INACTIVE",assertThrows(ConflictException.class,()->service.create(1,new CreateVehicleRequest("CAR","ABCD"),1)).code());
        when(home.getStatus()).thenReturn("ACTIVE");
        when(store.count(1,"CAR")).thenReturn(2L);
        assertEquals("VEHICLE_LIMIT_EXCEEDED",assertThrows(ConflictException.class,()->service.create(1,new CreateVehicleRequest("CAR","ABCD"),1)).code());
        verify(store,never()).plateExists(anyString());
        when(store.count(1,"CAR")).thenReturn(1L);
        when(store.plateExists("ABCD")).thenReturn(true);
        assertEquals("VEHICLE_PLATE_EXISTS",assertThrows(ConflictException.class,()->service.create(1,new CreateVehicleRequest("CAR","ABCD"),1)).code());
        verifyNoInteractions(audit);
    }
}
