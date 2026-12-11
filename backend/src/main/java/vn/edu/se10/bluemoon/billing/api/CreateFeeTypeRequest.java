package vn.edu.se10.bluemoon.billing.api;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;

public record CreateFeeTypeRequest(@NotBlank @Size(max = 150) String name,
        @NotNull CalculationMethod calculationMethod,
        @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 10, fraction = 2) BigDecimal unitPrice) {
    public CreateFeeTypeRequest {
        name = name == null ? null : name.strip();
    }
}
