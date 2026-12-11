package vn.edu.se10.bluemoon.billing.persistence;

import jakarta.persistence.*;
import java.time.Instant;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "fee_types")
public class FeeType {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 50)
    private String code;
    @Column(nullable = false, length = 150)
    private String name;
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "calculation_method", nullable = false, length = 20)
    private CalculationMethod calculationMethod;
    @Column(name = "is_custom", nullable = false)
    private boolean custom;
    @Column(name = "stopped_at")
    private Instant stoppedAt;
    protected FeeType() { }
    /** Loại phí tùy chỉnh do kế toán tạo; loại hệ thống chỉ đến từ migration. */
    public FeeType(String code, String name, CalculationMethod calculationMethod) {
        this.code = code;
        this.name = name;
        this.calculationMethod = calculationMethod;
        this.custom = true;
    }
    public boolean isCustom() { return custom; }
    public Instant getStoppedAt() { return stoppedAt; }
    public void stop(Instant now) { this.stoppedAt = now; }
    public Long getId() { return id; }
    public String getCode() { return code; }
    public String getName() { return name; }
    public CalculationMethod getCalculationMethod() { return calculationMethod; }
}
