package vn.edu.se10.bluemoon.billing.application;

import java.math.BigDecimal;
import java.math.RoundingMode;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;

public class FeeCalculator {
    public BigDecimal calculate(CalculationMethod method, BigDecimal areaM2, BigDecimal quantity, BigDecimal unitPrice) {
        if (method == CalculationMethod.PER_VEHICLE && (quantity == null || quantity.signum() <= 0)) throw new IllegalArgumentException("Invalid vehicle quantity");
        BigDecimal amount = method == CalculationMethod.AREA ? areaM2.multiply(unitPrice)
                : method == CalculationMethod.PER_VEHICLE ? quantity.multiply(unitPrice) : unitPrice;
        return amount.setScale(0, RoundingMode.HALF_UP);
    }
}
