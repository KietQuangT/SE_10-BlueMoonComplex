package vn.edu.se10.bluemoon.billing.api;

import java.time.Instant;

public record FeeImportResponse(String service, String mode, int rowCount, Instant updatedAt) { }
