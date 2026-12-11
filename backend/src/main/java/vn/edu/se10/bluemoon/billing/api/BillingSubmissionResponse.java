package vn.edu.se10.bluemoon.billing.api;

import java.time.Instant;

public record BillingSubmissionResponse(Long revision, Instant submittedAt, Long submittedBy, long householdCount,
                                        String total, long version, PageResponse<BillingHouseholdResponse> households,
                                        java.util.List<MissingImport> missingImports, java.util.List<Exclusion> exclusions) {
    public BillingSubmissionResponse(Long revision, Instant submittedAt, Long submittedBy, long householdCount,
            String total, long version, PageResponse<BillingHouseholdResponse> households) {
        this(revision, submittedAt, submittedBy, householdCount, total, version, households, java.util.List.of(), java.util.List.of());
    }
    public record MissingImport(String service, java.util.List<String> householdCodes) { }
    public record Exclusion(String feeTypeCode, String feeTypeName, long householdId, String householdCode,
                            String apartmentCode, String reason) { }
}
