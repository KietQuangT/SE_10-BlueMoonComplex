package vn.edu.se10.bluemoon.residency.application;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.se10.bluemoon.common.audit.AuditService;
import vn.edu.se10.bluemoon.common.error.*;
import vn.edu.se10.bluemoon.residency.api.*;
import vn.edu.se10.bluemoon.residency.persistence.*;

@Service
public class VehicleService {
    private final HouseholdRepository households;
    private final VehicleStore vehicles;
    private final AuditService audit;
    private final Clock clock;
    public VehicleService(HouseholdRepository households, VehicleStore vehicles, AuditService audit, Clock clock) {
        this.households=households; this.vehicles=vehicles; this.audit=audit; this.clock=clock;
    }
    @Transactional
    public VehicleResponse create(long householdId, CreateVehicleRequest request, long actor) {
        String plate = VehiclePlate.normalize(request.plate());
        String type = request.vehicleType();
        if (!"CAR".equals(type) && !"MOTORBIKE".equals(type)) throw new BadRequestException("VALIDATION");
        var household = households.lockById(householdId).orElseThrow(() -> new NotFoundException("HOUSEHOLD_NOT_FOUND"));
        if (!"ACTIVE".equals(household.getStatus())) throw new ConflictException("HOUSEHOLD_INACTIVE");
        if (vehicles.count(householdId,type) >= ("CAR".equals(type) ? 2 : 3)) throw new ConflictException("VEHICLE_LIMIT_EXCEEDED");
        if (vehicles.plateExists(plate)) throw new ConflictException("VEHICLE_PLATE_EXISTS");
        long id;
        try { id = vehicles.insert(householdId,type,plate,actor,clock.instant()); }
        catch (DuplicateKeyException ex) { throw new ConflictException("VEHICLE_PLATE_EXISTS"); }
        audit.record(actor,"VEHICLE_CREATED","Vehicle",Long.toString(id),Map.of("householdId",Long.toString(householdId),"vehicleType",type,"status","ACTIVE"));
        return response(vehicles.find(id,false));
    }
    @Transactional
    public VehicleResponse stop(long id, long actor) {
        var existing = vehicles.find(id,false);
        if (existing == null) throw new NotFoundException("VEHICLE_NOT_FOUND");
        households.lockById(existing.householdId()).orElseThrow(() -> new NotFoundException("HOUSEHOLD_NOT_FOUND"));
        var vehicle = vehicles.find(id,true);
        if (vehicle == null) throw new NotFoundException("VEHICLE_NOT_FOUND");
        if (!"ACTIVE".equals(vehicle.status())) throw new ConflictException("VEHICLE_ALREADY_STOPPED");
        vehicles.stop(id,actor,clock.instant());
        audit.record(actor,"VEHICLE_STOPPED","Vehicle",Long.toString(id),Map.of("householdId",Long.toString(vehicle.householdId()),"vehicleType",vehicle.vehicleType(),"status","INACTIVE"));
        return response(vehicles.find(id,true));
    }
    private static VehicleResponse response(VehicleStore.Vehicle vehicle) {
        return new VehicleResponse(vehicle.id(),vehicle.householdId(),vehicle.vehicleType(),vehicle.plate(),vehicle.status(),vehicle.createdAt(),vehicle.stoppedAt());
    }
    @Transactional(readOnly=true)
    public List<VehicleResponse> list(long householdId, boolean active) {
        if (!households.existsById(householdId)) throw new NotFoundException("HOUSEHOLD_NOT_FOUND");
        return vehicles.list(householdId,active).stream().map(VehicleService::response).toList();
    }
}
