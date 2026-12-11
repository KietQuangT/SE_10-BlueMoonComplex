package vn.edu.se10.bluemoon.billing.api;

import java.time.Instant;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;
import vn.edu.se10.bluemoon.billing.persistence.FeeType;

public record FeeTypeResponse(Long id, String code, String name, CalculationMethod calculationMethod, String unit,
                              boolean custom, Instant stoppedAt) {
    public static FeeTypeResponse from(FeeType type) {
        return new FeeTypeResponse(type.getId(), type.getCode(), type.getName(), type.getCalculationMethod(),
                type.getCalculationMethod() == CalculationMethod.AREA ? "m²/tháng" :
                        type.getCalculationMethod() == CalculationMethod.IMPORTED ? "MONTH" : type.getCalculationMethod() == CalculationMethod.PER_VEHICLE ? "VEHICLE" :
                        type.getCalculationMethod() == CalculationMethod.PER_MEMBER ? "người/tháng" : "hộ/tháng",
                type.isCustom(), type.getStoppedAt());
    }
}
