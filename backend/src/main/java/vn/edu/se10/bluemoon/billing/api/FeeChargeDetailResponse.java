package vn.edu.se10.bluemoon.billing.api;

import java.util.List;

public record FeeChargeDetailResponse(long version, List<Household> households) {
    public record Household(long householdId, String householdCode, String apartmentCode, boolean selected,
                            String reason, String amount) { }
}
