package vn.edu.se10.bluemoon.billing.api;

import java.math.BigDecimal;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;

public record BillingLineResponse(String feeTypeCode, String feeTypeName, CalculationMethod calculationMethod,
                                  String quantity, String unit, String areaM2, String unitPrice, Long feeRateId, String amount) {
    public static BillingLineResponse of(String code, String name, CalculationMethod method, BigDecimal quantity,
                                         BigDecimal area, BigDecimal price, Long rateId, BigDecimal amount) {
        return new BillingLineResponse(code, name, method, quantity.toPlainString(), method == CalculationMethod.AREA ? "M2" :
                method == CalculationMethod.IMPORTED ? "MONTH" : method == CalculationMethod.PER_VEHICLE ? "VEHICLE" : method == CalculationMethod.PER_MEMBER ? "MEMBER" : "HOUSEHOLD",
                area == null ? null : area.toPlainString(), price.toPlainString(), rateId, amount.toPlainString());
    }
}
