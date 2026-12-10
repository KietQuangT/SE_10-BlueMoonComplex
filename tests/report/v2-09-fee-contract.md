# Báo cáo kiểm thử chi tiết: Hợp đồng chung phí xe và phí import (V2-09)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-09-fee-contract.md`](../cases/v2-09-fee-contract.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 19 ca từ `CON-01.1` đến `CON-06.2` đối soát hợp đồng chung `V2-09` (WBS `3.1`, quyết định **D35** và **D37**): danh mục 7 loại phí, ràng buộc schema hợp nhất `V12` + `V13`, công thức làm tròn, bảo toàn `/api/v1/fee-preview`, tích hợp đủ 4 phương thức phí vào kỳ thu, tác động sang S09/S10/S11 và tương thích giao diện/script demo.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **19** |
| Số ca Đạt (Pass) | **17** |
| Số ca Không đạt (Fail) | **1** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **89.47%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt".** Các ca `CON-01.1` đến `CON-05.4` được xác nhận bằng rà soát tài liệu (`docs/DECISIONS.md`, `docs/sprint-2/TASKS.md`) và các bài kiểm thử tự động (unit, `@WebMvcTest`, integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `877be01`. Chưa có walkthrough thủ công trên trình duyệt vì UI Sprint 2 (`V2-60`) chưa được triển khai (`CON-06.1` ở trạng thái **Bị chặn**).

- **Môi trường chạy (ngày 10/12/2026, `main` `877be01`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Node.js `v24.12.0`.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (đã áp sạch `V1`–`V13`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  1. **Backend không lọc (`.\mvnw.cmd -B -ntp -Pintegration verify`):** Surefire chạy `504` tests: **501 Pass**, **1 Failure + 2 Errors** đều nằm ở `BackupCliSafetyTest` (3/3 lỗi trên Windows do `Files.setPosixFilePermissions` không hỗ trợ NTFS và `bash` guard POSIX), nên pha Failsafe không chạy tiếp ở lượt này.
  2. **Backend theo đúng pha (loại trừ `BackupCliSafetyTest` không tương thích Windows):**
     - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`: **501 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
     - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
     - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify`: **223 integration tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS** trên MySQL thật (`V1`–`V13`).
  3. **Frontend Vitest (`cd frontend && npm test`):** **42 file, 248 tests Pass** (chỉ phủ UI v1; chưa có UI V2-60).
  4. **Script kiểm thử demo (`node --test tests/scripts/test-seed-demo.mjs`):** **10 tests: 9 Pass, 1 Fail** (`uses the documented session, CSRF, billing, issue, and receipt order` lỗi `Đánh dấu không thu ELECTRICITY: HTTP 500; đã dừng.`).
  5. **Đối soát tài liệu hợp đồng (`Select-String`):** xác nhận `D35`, `D37`, `D38` trong `docs/DECISIONS.md` (dòng `41`, `43`, `44`) và trạng thái tick `V2-09`, `V2-10`, `V2-11` trong `docs/sprint-2/TASKS.md` (dòng `29–31`, `68–70`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `CON-01.1` | Đối chiếu hợp đồng `D35` (`H-01`–`H-15`), `D37` và migration `V1`–`V11` bất biến | ✅ Đạt | Rà soát `docs/DECISIONS.md:41,43`, `docs/sprint-2/TASKS.md:29-31`, `backend/src/main/resources/db/migration/V1..V13` |
| `CON-01.2` | `GET /api/v1/fee-types` trả đủ 7 loại phí v1 + v2 kèm method & unit | ✅ Đạt | `FeeRateIntegrationIT#constraintsAndSeedsAreEnforced` (7 loại phí), `FeeRateApiTest#permitsReadsAndAccountantWrites` |
| `CON-01.3` | Chặn tạo đơn giá cho `IMPORTED`, cho phép `PER_VEHICLE` | ✅ Đạt | `FeeRateServiceTest#refusesPricingAnImportedFeeType`, `FeeRateApiTest#importedFeeTypesReturnNotPricedErrorWhenRateCreationIsAttempted`, `FeeImportIT#importedTypesAreExcludedFromFeePreviewAndCannotHaveRates`, `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued` |
| `CON-02.1` | CHECK `calculation_method` (`_v3`) trên 3 bảng và bỏ `_v2` | ✅ Đạt | `BillingSchemaIT#vehicleSchemaEnforcesActivePlateAndDistinctVietnameseLetter`, `BillingSchemaIT#importedFeeTypeAndNullableRateChecksMatchMethod` |
| `CON-02.2` | Bất biến `fee_rate_id` (`NULL` cho `IMPORTED`, `NOT NULL` cho loại khác) | ✅ Đạt | `BillingSchemaIT#importedFeeTypeAndNullableRateChecksMatchMethod` |
| `CON-02.3` | Chuỗi Flyway `V1`–`V13` áp sạch và qua `ddl-auto=validate` | ✅ Đạt | Toàn bộ `223/223` `*IT` trên schema trống `bluemoon_it` (`Successfully validated 13 migrations`) |
| `CON-03.1` | `FeeCalculator` làm tròn `HALF_UP` và chặn `quantity <= 0` cho `PER_VEHICLE` | ✅ Đạt | `FeeCalculatorTest#chargesEveryVehicleBeforeRounding`, `FeeCalculatorTest#requiresPositiveVehicleQuantity`, `FeeCalculatorTest#roundsEachFeeToWholeDong` |
| `CON-03.2` | Bảo toàn `/api/v1/fee-preview` chỉ trả 2 dòng phí cũ (H-14) | ✅ Đạt | `FeeImportIT#feePreviewHttpReturnsOnlyTheTwoPricedLegacyFeeLines`, `FeeImportIT#importedTypesAreExcludedFromFeePreviewAndCannotHaveRates`, `VehicleFeeBillingIT#importedAndVehicleAmountsRemainSeparateAndChangesBlockIssue` |
| `CON-03.3` | Thiếu đơn giá `PER_VEHICLE` chỉ chặn khi hộ `ACTIVE` có xe `ACTIVE` | ✅ Đạt | `VehicleFeeBillingIT#missingVehicleRateBlocksOnlyWhenActiveVehiclesNeedIt`, `VehicleFeeBillingIT#unusedVehicleRateDoesNotBlockIssue` |
| `CON-04.1` | Vòng đời kỳ thu có đủ 4 phương thức phí (`AREA`, `PER_HOUSEHOLD`, `PER_VEHICLE`, `IMPORTED`) | ✅ Đạt | `VehicleFeeBillingIT#importedAndVehicleAmountsRemainSeparateAndChangesBlockIssue` (tổng `793456`, 4 dòng) |
| `CON-04.2` | `BillingInputs.matches(...)` kiểm cả 4 chiều đầu vào và bỏ qua scale/thứ tự | ✅ Đạt | `BillingInputsTest#orderingAndDecimalScaleDoNotCauseFalseConflict`, `BillingInputsTest#changedVehicleCountsCauseConflict`, `BillingInputsTest#onlyChangedPositiveImportedAmountsCauseConflict`, `BillingInputsTest#sameTotalWithDifferentHouseholdOrRateStillConflicts` |
| `CON-04.3` | Chặn `issue` khi import hoặc số xe thay đổi lúc `PENDING_APPROVAL` | ✅ Đạt | `VehicleFeeBillingIT#importedAndVehicleAmountsRemainSeparateAndChangesBlockIssue` (`BILLING_INPUT_CHANGED`), `FeeImportIT#missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass` |
| `CON-04.4` | Khôi phục dữ liệu import và xe về đúng snapshot thì `issue` thành công | ✅ Đạt | `VehicleFeeBillingIT#importedAndVehicleAmountsRemainSeparateAndChangesBlockIssue`, `FeeImportIT#missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass` |
| `CON-05.1` | API cư dân S10 đọc đúng hóa đơn mới và không lộ biển số | ✅ Đạt | `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued` (`GET /api/v1/resident/invoices/{id}`) |
| `CON-05.2` | API nhân sự đọc đúng hóa đơn mới và không lộ biển số | ✅ Đạt | `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued` (`GET /api/v1/invoices/{id}`) |
| `CON-05.3` | Báo cáo thu phí kỳ S11 khớp `SUM(invoices.total)` gồm phí xe/import | ✅ Đạt | `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued` (`FeeCollectionReportReadStore#load`), `ReportingIT#ac1_financialWalkthroughAndPrecision` |
| `CON-05.4` | Hủy kỳ giữ import theo tháng; có phiếu thu S09 thì chặn hủy | ✅ Đạt | `FeeImportIT#importedAmountsSurviveCancellationAndReplacement`, `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued` (`PERIOD_HAS_RECEIPTS`), `PaymentFlowIT` |
| `CON-06.1` | Giao diện Frontend hỗ trợ trình kỳ có import & hiển thị đơn vị `VEHICLE`/`MONTH` | ⚠️ Bị chặn (Blocked) | UI Sprint 2 (`V2-60`) chưa làm; `ApiBillingPage.tsx` chưa gọi endpoint import/`not-collected`, `ResidentBillingHistory.tsx:93-107` đang gắn cứng `m²` cho dòng ngoài `PER_HOUSEHOLD` |
| `CON-06.2` | Bộ test script demo `tests/scripts/test-seed-demo.mjs` tương thích hợp đồng V2-09/V2-11 | ❌ Không đạt (Fail) | `node --test tests/scripts/test-seed-demo.mjs`: 9/10 pass, ca `uses the documented session, CSRF, billing, issue, and receipt order` fail với `Error: Đánh dấu không thu ELECTRICITY: HTTP 500; đã dừng.` |

---

## 4. Phát hiện và quan sát

1. **Lỗi hồi quy trong `tests/scripts/test-seed-demo.mjs` (`CON-06.2` — Fail):**
   - PR #63 (`V2-11`) đã cập nhật `scripts/seed-demo.mjs:194-196` để gọi `POST /api/v1/billing-periods/{id}/imports/{service}/not-collected` cho `ELECTRICITY`, `WATER`, `INTERNET` trước khi `submit`, nhưng mock `fetch` trong `tests/scripts/test-seed-demo.mjs:91-116` chưa có nhánh xử lý route này nên trả về `500` mặc định. Cần bổ sung mock cho `/imports/*/not-collected` trong `tests/scripts/test-seed-demo.mjs` (thuộc phạm vi `tests/` — có thể sửa ở PR riêng sau).
2. **Độ trễ tương thích của giao diện hiện tại (`CON-06.1` — Blocked):**
   - Sau khi hợp nhất `V12` và `V13`, `frontend/src/screens/s08/ApiBillingPage.tsx` chưa hỗ trợ import hay đánh dấu `not-collected` nên không trình được kỳ thu trên backend thật cho đến khi hoàn thành `V2-60`.
   - `frontend/src/api/fees.ts`, `frontend/src/api/residentBilling.ts` và `frontend/src/screens/resident/ResidentBillingHistory.tsx` đang định nghĩa hẹp `AREA | PER_HOUSEHOLD` nên cần mở rộng thêm `PER_VEHICLE` và `IMPORTED` tại `V2-60`.
3. **Các bộ ca v1 bị cũ so với `V12` + `V13`:**
   - `tests/cases/fees.md` (`FEE-01.1`, `FEE-01.2`, `FEE-08.2`) và `tests/cases/rbac.md` (`RBAC-24.1`) vẫn kỳ vọng `GET /api/v1/fee-types` chỉ trả 2 loại phí (thực tế đã lên 7 loại).
   - `tests/cases/billing.md` (`BIL-04.1`, `BIL-06.2`, `BIL-06.3`) vẫn kỳ vọng mỗi hóa đơn luôn có đúng 2 dòng (`2 × N`).
   - `docs/SRS.md` chưa bổ sung FR cho `V2-10` và `V2-11`.

---

## 5. Giới hạn đã biết

- Các ca `Pass` được xác nhận qua bộ kiểm thử tự động trên backend (unit/WebMvc/MySQL IT), chưa thao tác thủ công qua trình duyệt do UI `V2-60` chưa có.
- Cơ sở dữ liệu chạy kiểm thử lần này là MySQL `9.7.4` cục bộ trên Windows (CI dùng MySQL `8.4` trên Linux); `BackupCliSafetyTest` (S13) không chạy được trên Windows NTFS.
- Chưa có bằng chứng chạy `scripts/seed-demo.mjs` trực tiếp trên backend đang chạy, và chưa kiểm nâng cấp Flyway `V11 → V12 → V13` trên DB đã có dữ liệu v1 sẵn.
