package vn.edu.se10.bluemoon.residency.application;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.List;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;
import vn.edu.se10.bluemoon.residency.persistence.HouseholdRepository;

@Service
public class HouseholdLookupService implements HouseholdLookup {
    private final HouseholdRepository repository;
    private final vn.edu.se10.bluemoon.residency.persistence.VehicleStore vehicles;
    private final vn.edu.se10.bluemoon.residency.persistence.ResidentRepository residents;
    public HouseholdLookupService(HouseholdRepository repository, vn.edu.se10.bluemoon.residency.persistence.VehicleStore vehicles,
            vn.edu.se10.bluemoon.residency.persistence.ResidentRepository residents) {
        this.residents = residents;
        this.vehicles = vehicles;
        this.repository = repository;
    }
    @Transactional(propagation = Propagation.MANDATORY)
    public List<BillingHousehold> lockActiveForBilling() {
        return repository.lockActiveForBilling().stream()
                .map(h -> new BillingHousehold(h.getId(), h.getHouseholdCode(), h.getApartmentCode(), h.getAreaM2()))
                .toList();
    }
    @Transactional(readOnly = true)
    public List<BillingHousehold> listActiveForBilling() {
        return repository.listActiveForBilling().stream()
                .map(h -> new BillingHousehold(h.getId(), h.getHouseholdCode(), h.getApartmentCode(), h.getAreaM2()))
                .toList();
    }
    @Transactional(propagation = Propagation.MANDATORY)
    public java.util.Map<String, Long> lockVehicleCountsForBilling() { return vehicles.activeCounts(true); }
    @Transactional(readOnly = true)
    public java.util.Map<String, Long> listVehicleCountsForBilling() { return vehicles.activeCounts(false); }
    @Transactional(readOnly = true)
    public java.util.Map<Long, Long> memberCountsForBilling() {
        return residents.countCurrentByHousehold().stream()
                .collect(java.util.stream.Collectors.toMap(row -> (Long) row[0], row -> (Long) row[1]));
    }
    public Optional<String> findStatus(long id) {
        return repository.findById(id).map(h -> h.getStatus());
    }
    public Optional<BigDecimal> findAreaM2(long householdId) {
        return repository.findById(householdId).map(h -> h.getAreaM2());
    }
}
