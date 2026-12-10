# Báo cáo kiểm thử chi tiết: Import phí Điện, Nước, Internet bằng CSV (V2-11)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-11-fee-imports.md`](../cases/v2-11-fee-imports.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 25 ca từ `IMP-01.1` đến `IMP-06.3` của backend import CSV phí tiện ích (`ELECTRICITY`, `WATER`, `INTERNET`) và đánh dấu không thu (`not-collected`) (Task `V2-11`, WBS `3.1.1.1`, quyết định **D35**, **D37**, **Q2-04**). Giao diện import thuộc `V2-60` nên nằm ngoài phạm vi báo cáo này.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **25** |
| Số ca Đạt (Pass) | **24** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **96.00%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Chưa thực thi".** Các ca Đạt được xác nhận bằng bài kiểm thử tự động (unit, `@WebMvcTest` và integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `877be01`. Ca `IMP-01.4` được đánh dấu **Chưa thực thi (Not run)** vì chưa có bài kiểm thử tự động nào gọi các endpoint import với `periodId` không tồn tại (và phạm vi đợt này chỉ thao tác trong `tests/` nên chưa bổ sung test Java). Chưa có walkthrough thủ công trên trình duyệt vì giao diện import (`V2-60`) chưa được phát triển.

- **Môi trường chạy (ngày 10/12/2026, `main` `877be01`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V13`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` của S13 dùng POSIX permissions không hỗ trợ Windows NTFS): **501 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify`: **223 integration tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS** trên MySQL thật (`V1`–`V13`).
  - `node --test tests/scripts/test-seed-demo.mjs`: **10 tests — 9 Đạt, 1 Không đạt** (hồi quy mock khi PR #63 của `V2-11` cập nhật `scripts/seed-demo.mjs` gọi `not-collected`; đã ghi nhận riêng ở `CON-06.2`).
- **Số liệu kiểm thử trực tiếp phân hệ V2-11 trong lượt chạy:**
  - `FeeImportCsvTest`: **3/3 Pass**
  - `FeeImportApiTest`: **3/3 Pass**
  - `FeeImportIT`: **11/11 Pass** (integration MySQL thật, gồm kiểm tra đồng thời đa luồng và rollback audit)
  - `FeeRateServiceTest`: **5/5 Pass**, `FeeRateApiTest`: **6/6 Pass**
  - `FeeCalculationServiceTest`: **2/2 Pass**
  - `BillingInputsTest`: **4/4 Pass**, `BillingPeriodServiceTest`: **14/14 Pass**
  - `BillingSchemaIT`: **4/4 Pass**

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `IMP-01.1` | Chưa đăng nhập gọi 3 endpoint import (`PUT .../imports/{service}`, `POST .../not-collected`, `GET .../imports`) | ✅ Đạt | `FeeImportApiTest#routesRequireAccountantWriteAndStaffReadRolesAndCsrf` |
| `IMP-01.2` | Phân quyền `ACCOUNTANT`, `ADMIN`, `RESIDENT` và kiểm tra CSRF trên thao tác ghi | ✅ Đạt | `FeeImportApiTest#routesRequireAccountantWriteAndStaffReadRolesAndCsrf`, `FeeImportApiTest#rowErrorsExposeOnlyLineAndCode` *(ghi chú: kiểm tra từ chối 401/403 và luồng ghi của `ACCOUNTANT`; chưa có ca MockMvc riêng cho happy-path HTTP 200 của `GET .../imports`)* |
| `IMP-01.3` | Từ chối `Content-Type` không phải `text/csv` và tham số `{service}` không hợp lệ | ✅ Đạt | `FeeImportApiTest#rejectsWrongContentTypeAsBadRequest` (`application/json` → `400 IMPORT_INVALID`, `errors=[]`), `FeeImportIT#invalidRowsRejectWholeReplacementWithoutAuditOrChangingPriorAmounts` (`SERVICE_MISMATCH` trong CSV; *ghi chú: chưa có ca MockMvc gọi `{service}` lạ trên path URL*) |
| `IMP-01.4` | Gọi import / not-collected / list cho kỳ thu không tồn tại | ⬜ Chưa thực thi | Chưa có bài kiểm thử tự động nào trong `FeeImportApiTest`/`FeeImportIT` gọi các endpoint import với `periodId` không tồn tại |
| `IMP-02.1` | Chấp nhận CSV UTF-8 có/không BOM, đúng biên `2.097.152` byte và đúng biên `5.000` dòng dữ liệu | ✅ Đạt | `FeeImportCsvTest#acceptsByteAndRowLimitsAndBom` |
| `IMP-02.2` | Vượt quá `2.097.152` byte hoặc vượt quá `5.000` dòng dữ liệu (`5.001` dòng) | ✅ Đạt | `FeeImportCsvTest#acceptsByteAndRowLimitsAndBom` *(kiểm chứng ở tầng `FeeImportCsv`; giới hạn body HTTP tại controller/servlet chưa có ca MockMvc riêng)* |
| `IMP-02.3` | Từ chối byte UTF-8 lỗi, sai header hoặc file chỉ có header (0 dòng dữ liệu) | ✅ Đạt | `FeeImportCsvTest#rejectsInvalidUtf8AndAmountsWithoutEchoingCells` |
| `IMP-02.4` | Từ chối sai số cột, chứa dấu nháy kép `"` và chặn CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) | ✅ Đạt | `FeeImportCsvTest#rejectsInvalidUtf8AndAmountsWithoutEchoingCells` (`1,000` → `COLUMN_COUNT`), `FeeImportCsvTest#rejectsFormulaCellsAndDuplicateHouseholds` (`=`, `+`, `-`, `@`, `\t`, `\r`, `=ELECTRICITY` → `FORMULA`; *ghi chú: ký tự `"` đơn lẻ chưa có assertion tách riêng*) |
| `IMP-02.5` | Từ chối số tiền âm/thập phân/quá 10 chữ số, sai kỳ, sai dịch vụ, trùng mã hộ trong CSV | ✅ Đạt | `FeeImportCsvTest#rejectsInvalidUtf8AndAmountsWithoutEchoingCells`, `FeeImportCsvTest#rejectsFormulaCellsAndDuplicateHouseholds`, `FeeImportIT#invalidRowsRejectWholeReplacementWithoutAuditOrChangingPriorAmounts` |
| `IMP-02.6` | Phản hồi lỗi `400 IMPORT_INVALID` chỉ trả `{line, code}`, không lặp nội dung ô dữ liệu | ✅ Đạt | `FeeImportApiTest#rowErrorsExposeOnlyLineAndCode` |
| `IMP-03.1` | Lỗi nghiệp vụ ở bất kỳ dòng nào hủy bỏ toàn bộ lượt import, giữ nguyên dữ liệu cũ và không ghi audit | ✅ Đạt | `FeeImportIT#replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly`, `FeeImportIT#invalidRowsRejectWholeReplacementWithoutAuditOrChangingPriorAmounts` |
| `IMP-03.2` | Trùng mã hộ chỉ khác chữ hoa/thường theo collation MySQL (`CASE` vs `case`) | ✅ Đạt | `FeeImportIT#collationEquivalentHouseholdRowsAreRejectedAsDuplicates` |
| `IMP-03.3` | Import lại cùng dịch vụ thay thế sạch không nhân đôi và không ảnh hưởng dịch vụ khác | ✅ Đạt | `FeeImportIT#replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly` |
| `IMP-03.4` | Đánh dấu không thu (`not-collected`) xóa sạch số liệu cũ của dịch vụ; `GET .../imports` liệt kê đủ 3 dịch vụ | ✅ Đạt | `FeeImportIT#replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly` (`notCollected("WATER")` xóa dữ liệu cũ của `WATER` và `preview` không còn dòng `WATER_FEE`; *ghi chú: payload HTTP 200 của `GET .../imports` trả đủ 3 phần tử chưa có test riêng*) |
| `IMP-04.1` | Cho phép import và `not-collected` khi kỳ tháng hiện tại đang `DRAFT` hoặc `PENDING_APPROVAL` | ✅ Đạt | `FeeImportIT#replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly` (`DRAFT`), `FeeImportIT#missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass` (`PENDING_APPROVAL`, cả `importCsv` và `notCollected`) |
| `IMP-04.2` | Chặn import và `not-collected` sau khi kỳ đã phát hành (`ISSUED`) | ✅ Đạt | `FeeImportIT#replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly` |
| `IMP-04.3` | Chặn import và `not-collected` trên kỳ của tháng cũ | ✅ Đạt | `FeeImportIT#expiredPeriodRejectsImportAndNotCollectedWithoutChangingRows` |
| `IMP-04.4` | Dữ liệu import sống qua hủy kỳ & lập kỳ thay thế cùng tháng; import đồng thời giữ 1 bộ dữ liệu nguyên vẹn | ✅ Đạt | `FeeImportIT#importedAmountsSurviveCancellationAndReplacement`, `FeeImportIT#concurrentImportsLeaveOneCompleteDataset` |
| `IMP-05.1` | Thiếu dịch vụ hoặc thiếu hộ `ACTIVE` hiện trong `preview.missingImports` và chặn `submit` | ✅ Đạt | `FeeImportIT#missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass` |
| `IMP-05.2` | Số tiền `0` thỏa điều kiện đủ hộ nhưng không tạo dòng hóa đơn; chỉ `amount > 0` sinh dòng `IMPORTED` | ✅ Đạt | `FeeImportIT#replaceIsAtomicAndPreviewIssuesPositiveImportedRowsOnly` |
| `IMP-05.3` | Thay đổi import hoặc thiếu hộ khi kỳ `PENDING_APPROVAL` chặn `issue` | ✅ Đạt | `FeeImportIT#missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass`, `FeeImportIT#issueRechecksImportCompletenessBeforeSnapshotComparison` |
| `IMP-05.4` | Khôi phục bộ số liệu import khớp lại với snapshot đã trình thì `issue` thành công | ✅ Đạt | `FeeImportIT#missingImportsBlockSubmitAndChangedAmountsBlockIssueButSameValuesPass`, `FeeImportIT#issueRechecksImportCompletenessBeforeSnapshotComparison` |
| `IMP-06.1` | Audit `FEE_IMPORT_REPLACED` chỉ ghi `{period, service, rowCount}`, không lộ mã hộ hay số tiền | ✅ Đạt | `FeeImportIT#importAuditContainsOnlyApprovedSummaryAndFailureRollsBackReplacement` *(ghi chú: khẳng định trực tiếp `FEE_IMPORT_REPLACED` trên MySQL; `FEE_SERVICE_NOT_COLLECTED` chưa có assertion SQL riêng)* |
| `IMP-06.2` | Lỗi khi ghi audit `FEE_IMPORT_REPLACED` rollback toàn bộ thay thế DB | ✅ Đạt | `FeeImportIT#importAuditContainsOnlyApprovedSummaryAndFailureRollsBackReplacement` |
| `IMP-06.3` | Cấm tạo đơn giá cho loại phí `IMPORTED` và tách bạch `GET /api/v1/fee-preview` | ✅ Đạt | `FeeImportIT#importedTypesAreExcludedFromFeePreviewAndCannotHaveRates`, `FeeImportIT#feePreviewHttpReturnsOnlyTheTwoPricedLegacyFeeLines`, `FeeRateServiceTest`, `FeeRateApiTest` |

---

## 4. Phát hiện và quan sát

1. **Khoảng trống độ phủ test tự động:** Ca `IMP-01.4` (`404 BILLING_PERIOD_NOT_FOUND` trên các endpoint import) chưa có test tự động (`Not run`), đồng thời còn một số nhánh phụ chưa được khẳng định trực tiếp bằng assertion tự động: tham số `{service}` không hợp lệ qua HTTP (`IMP-01.3`), happy-path HTTP 200 của `GET /api/v1/billing-periods/{id}/imports` (`IMP-03.4`), và bản ghi `audit_log` cho `FEE_SERVICE_NOT_COLLECTED` (`IMP-06.1`).
2. **Hồi quy bộ kiểm thử script `tests/scripts/test-seed-demo.mjs`:** Khi chạy `node --test tests/scripts/test-seed-demo.mjs`, có **9 Đạt / 1 Không đạt** ở ca `uses the documented session, CSRF, billing, issue, and receipt order` với lỗi `Đánh dấu không thu ELECTRICITY: HTTP 500; đã dừng.` do PR #63 (`V2-11`) đã bổ sung luồng `not-collected` vào `scripts/seed-demo.mjs` nhưng mock HTTP trong `tests/scripts/test-seed-demo.mjs` chưa được cập nhật tương ứng (đã ghi nhận tại `CON-06.2` trong báo cáo `V2-09`).
3. **Chưa có giao diện import (`V2-60`):** `ApiBillingPage.tsx` hiện chưa hỗ trợ tải CSV hoặc đánh dấu không thu, nên việc trình kỳ thu từ giao diện web sẽ bị chặn `409 IMPORT_INCOMPLETE` cho tới khi `V2-60` được triển khai.
4. **Tài liệu chưa cập nhật sau merge:** `docs/SRS.md` chưa bổ sung các yêu cầu chức năng `FR` cho import phí tiện ích và đánh dấu không thu.

---

## 5. Giới hạn đã biết

- Chưa có walkthrough giao diện trên trình duyệt (chờ `V2-60`).
- Chưa đo hiệu năng/thời gian thực thi ghi 5.000 dòng thật qua endpoint HTTP vào MySQL dưới tải thực tế (`FeeImportCsvTest` mới kiểm chứng 5.000 dòng ở tầng parser).
- Chưa thử nghiệm nâng cấp trực tiếp từ cơ sở dữ liệu `V11` đã có dữ liệu sẵn lên `V12`.
- Chạy trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
