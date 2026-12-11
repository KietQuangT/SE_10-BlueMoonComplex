package vn.edu.se10.bluemoon.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import vn.edu.se10.bluemoon.billing.application.FeeCalculator;
import vn.edu.se10.bluemoon.billing.persistence.CalculationMethod;

class FeeCalculatorTest {
    @Test
    void chargesEveryVehicleBeforeRounding() {
        var calculator = new FeeCalculator();
        assertEquals(new BigDecimal("140000"), calculator.calculate(CalculationMethod.PER_VEHICLE, null, new BigDecimal("2"), new BigDecimal("70000")));
        assertEquals(new BigDecimal("140001"), calculator.calculate(CalculationMethod.PER_VEHICLE, null, new BigDecimal("2"), new BigDecimal("70000.25")));
        assertEquals(new BigDecimal("210001"), calculator.calculate(CalculationMethod.PER_VEHICLE, null, new BigDecimal("3"), new BigDecimal("70000.17")));
        assertEquals(new BigDecimal("1200000"), calculator.calculate(CalculationMethod.PER_VEHICLE, null, BigDecimal.ONE, new BigDecimal("1200000")));
    }

    @Test
    void requiresPositiveVehicleQuantity() {
        var calculator = new FeeCalculator();
        for (BigDecimal quantity : new BigDecimal[] { null, BigDecimal.ZERO, BigDecimal.ONE.negate() }) {
            assertThrows(IllegalArgumentException.class,
                    () -> calculator.calculate(CalculationMethod.PER_VEHICLE, null, quantity, BigDecimal.ONE));
        }
    }

    @Test
    void chargesEveryMemberBeforeRounding() {
        var calculator = new FeeCalculator();
        assertEquals(new BigDecimal("30002"), calculator.calculate(CalculationMethod.PER_MEMBER, null, new BigDecimal("3"), new BigDecimal("10000.50")));
        for (BigDecimal quantity : new BigDecimal[] { null, BigDecimal.ZERO }) {
            assertThrows(IllegalArgumentException.class,
                    () -> calculator.calculate(CalculationMethod.PER_MEMBER, null, quantity, BigDecimal.ONE));
        }
    }

    @Test
    void roundsEachFeeToWholeDong() {
        FeeCalculator calculator = new FeeCalculator();
        assertEquals(new BigDecimal("500000"), calculator.calculate(CalculationMethod.AREA, new BigDecimal("50"), BigDecimal.ONE, new BigDecimal("10000")));
        assertEquals(new BigDecimal("350000"), calculator.calculate(CalculationMethod.AREA, new BigDecimal("50"), BigDecimal.ONE, new BigDecimal("7000")));
        assertEquals(new BigDecimal("233310"), calculator.calculate(CalculationMethod.AREA, new BigDecimal("33.33"), BigDecimal.ONE, new BigDecimal("7000")));
        assertEquals(new BigDecimal("233467"), calculator.calculate(CalculationMethod.AREA, new BigDecimal("33.35"), BigDecimal.ONE, new BigDecimal("7000.50")));
        assertEquals(new BigDecimal("87513"), calculator.calculate(CalculationMethod.AREA, new BigDecimal("12.5"), BigDecimal.ONE, new BigDecimal("7001")));
        assertEquals(new BigDecimal("30000"), calculator.calculate(CalculationMethod.PER_HOUSEHOLD, null, BigDecimal.ONE, new BigDecimal("30000")));
        assertEquals(new BigDecimal("30001"), calculator.calculate(CalculationMethod.PER_HOUSEHOLD, null, BigDecimal.ONE, new BigDecimal("30000.50")));
    }
}
