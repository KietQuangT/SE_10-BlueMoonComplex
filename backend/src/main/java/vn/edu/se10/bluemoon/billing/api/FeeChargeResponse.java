package vn.edu.se10.bluemoon.billing.api;

import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;

public record FeeChargeResponse(long feeTypeId, String code, String name, CalculationMethod calculationMethod,
                                boolean excludable, long excludedCount, String importMode) { }
