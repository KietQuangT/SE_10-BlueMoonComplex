package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.billing.application.BillingInputs;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;

class BillingInputsTest {
    private BillingInputs.Household household(long id, String area) {
        return new BillingInputs.Household(id, new BigDecimal(area));
    }
    private BillingInputs.Rate rate(long id, String price) {
        return new BillingInputs.Rate("MANAGEMENT_FEE", id, new BigDecimal(price), CalculationMethod.AREA);
    }
    private BillingInputs inputs(List<BillingInputs.Household> households, BillingInputs.Rate rate) {
        return new BillingInputs(households, List.of(rate));
    }

    @Test
    void orderingAndDecimalScaleDoNotCauseFalseConflict() {
        var before = inputs(List.of(household(1, "50.00"), household(2, "30.00")), rate(3, "1.00"));
        var after = inputs(List.of(household(2, "30"), household(1, "50")), rate(3, "1"));
        assertTrue(before.matches(after));
    }

    @Test
    void sameTotalWithDifferentHouseholdOrRateStillConflicts() {
        var before = inputs(List.of(household(1, "50")), rate(3, "10"));
        assertFalse(before.matches(inputs(List.of(household(2, "50")), rate(3, "10"))));
        assertFalse(before.matches(inputs(List.of(household(1, "50")), rate(4, "10"))));
        assertFalse(before.matches(inputs(List.of(household(1, "40")), rate(3, "12.50"))));
    }

    @Test
    void changedVehicleCountsCauseConflict() {
        var first = new BillingInputs(List.of(household(1,"50")), List.of(rate(3,"10")), Map.of(), Map.of("1:CAR_FEE", 1L));
        var same = new BillingInputs(List.of(household(1,"50")), List.of(rate(3,"10")), Map.of(), Map.of("1:CAR_FEE", 1L));
        var changed = new BillingInputs(List.of(household(1,"50")), List.of(rate(3,"10")), Map.of(), Map.of("1:CAR_FEE", 2L));
        assertTrue(first.matches(same));
        assertFalse(first.matches(changed));
    }

    @Test
    void onlyChangedPositiveImportedAmountsCauseConflict() {
        var household = List.of(household(1, "50"));
        var rates = List.of(rate(3, "10"));
        var before = new BillingInputs(household, rates, Map.of("1:ELECTRICITY_FEE", new BigDecimal("123")));
        var unchanged = new BillingInputs(household, rates, Map.of("1:ELECTRICITY_FEE", new BigDecimal("123")));
        var changed = new BillingInputs(household, rates, Map.of("1:ELECTRICITY_FEE", new BigDecimal("124")));
        assertTrue(before.matches(unchanged));
        assertFalse(before.matches(changed));
        assertFalse(before.matches(new BillingInputs(household, rates)));
    }
}
