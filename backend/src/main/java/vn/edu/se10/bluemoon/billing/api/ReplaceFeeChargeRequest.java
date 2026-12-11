package vn.edu.se10.bluemoon.billing.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.List;
import vn.edu.se10.bluemoon.billing.application.FeeImportCsv;

/** Lý do và số tiền kiểm ở service để trả đúng mã REASON_REQUIRED, INVALID_AMOUNT. */
public record ReplaceFeeChargeRequest(@NotNull @PositiveOrZero Long version,
        @NotNull @Size(max = FeeImportCsv.MAX_ROWS) List<@NotNull @Valid Excluded> excluded,
        @NotNull @Size(max = FeeImportCsv.MAX_ROWS) List<@NotNull @Valid Amount> amounts) {
    public record Excluded(@NotNull Long householdId, String reason) { }
    public record Amount(@NotNull Long householdId, String amount) { }
}
