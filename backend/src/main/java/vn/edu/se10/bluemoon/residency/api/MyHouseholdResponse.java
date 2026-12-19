package vn.edu.se10.bluemoon.residency.api;

import java.math.BigDecimal;
import vn.edu.se10.bluemoon.residency.persistence.Household;

public record MyHouseholdResponse(
    long id,
    String householdCode,
    String apartmentCode,
    BigDecimal areaM2,
    String address,
    String status
) {
    public static MyHouseholdResponse from(Household h) {
        return new MyHouseholdResponse(
            h.getId(),
            h.getHouseholdCode(),
            h.getApartmentCode(),
            h.getAreaM2(),
            h.getAddress(),
            h.getStatus()
        );
    }
}
