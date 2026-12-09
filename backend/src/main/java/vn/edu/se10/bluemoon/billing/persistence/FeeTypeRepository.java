package vn.edu.se10.bluemoon.billing.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

public interface FeeTypeRepository extends JpaRepository<FeeType, Long> {
    java.util.List<FeeType> findByCalculationMethodIn(java.util.Collection<CalculationMethod> methods, org.springframework.data.domain.Sort sort);
}
