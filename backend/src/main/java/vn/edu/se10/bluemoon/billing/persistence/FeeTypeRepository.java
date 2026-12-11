package vn.edu.se10.bluemoon.billing.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

public interface FeeTypeRepository extends JpaRepository<FeeType, Long> {
    java.util.List<FeeType> findByCalculationMethodIn(java.util.Collection<CalculationMethod> methods, org.springframework.data.domain.Sort sort);
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select t from FeeType t where t.id = :id")
    java.util.Optional<FeeType> lockById(@org.springframework.data.repository.query.Param("id") long id);
}
