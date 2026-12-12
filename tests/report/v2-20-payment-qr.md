# Báo cáo kiểm thử chi tiết: Yêu cầu thanh toán và QR mô phỏng (V2-20)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-20-payment-qr.md`](../cases/v2-20-payment-qr.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 18 ca từ `QR-01.1` đến `QR-06.1` của tính năng tạo, xem hiện hành và hủy yêu cầu thanh toán QR mô phỏng phía cư dân (Task `V2-20`, WBS `3.1.1.2`, `PBI-014`, quyết định **D40**, `V15__payment_requests.sql`). Phần backend được kiểm chứng đầy đủ; ca giao diện vẽ/quét QR (`QR-06.1`) bị chặn chờ `V2-23`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **18** |
| Số ca Đạt (Pass) | **17** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **94.44%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Bị chặn".** 17 ca backend (`QR-01.1` – `QR-05.2`) được xác nhận Đạt bằng bài kiểm thử tự động (unit, `@WebMvcTest` và integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `edc95a5`. Ca `QR-06.1` đánh dấu **Bị chặn (Blocked)** vì giao diện cư dân vẽ mã QR, màn ví mô phỏng và quét thử trên điện thoại thuộc `V2-23` (chưa merge vào `main`).

- **Môi trường chạy (ngày 12/12/2026, `main` `edc95a5`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V18`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` dùng POSIX permissions không hỗ trợ Windows NTFS): **531 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify` (quyền DB như CI): **367 integration tests — 362 Đạt, 1 Không đạt** (ở ca cũ `V2-30` `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` trên MySQL `9.7.4`), **0 Lỗi, 4 Bỏ qua** (`CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01`, `qa02`).
  - Chạy riêng 4 ca nâng cấp migration (cấp `CREATE DATABASE` trên MySQL cô lập): **4/4 Đạt, 0 bỏ qua**.
- **Số liệu kiểm thử trực tiếp phân hệ V2-20 trong lượt chạy:**
  - `PaymentRequestApiTest`: **3/3 Pass**
  - `PaymentRequestServiceTest`: **2/2 Pass**
  - `PaymentRequestIT`: **24/24 Pass** (`0` failures/errors/skipped trên MySQL thật)
  - `AuditServiceTest`: **29/29 Pass**

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `QR-01.1` | Phân quyền, CSRF và điều kiện cư dân gắn hộ trên 3 endpoint cư dân | ✅ Đạt | `PaymentRequestIT#QA08_authenticationCsrfAndRolesProtectAllEndpoints`, `PaymentRequestServiceTest#rejectsResidentWithoutHouseholdLikeResidentInvoiceFlow`, `PaymentRequestServiceTest#rejectsResidentWhoseHouseholdNoLongerExists` |
| `QR-01.2` | Từ chối JSON/kiểu sai ở `POST` và tham số query trên `GET /current` | ✅ Đạt | `PaymentRequestApiTest#malformedRequestBodiesReturnValidationCode`, `PaymentRequestApiTest#currentRejectsAnyQueryParameter` |
| `QR-01.3` | Cách ly hộ, cư dân thứ 2 cùng hộ xem/hủy được và hộ `INACTIVE` còn nợ tạo được | ✅ Đạt | `PaymentRequestIT#QA07_otherHouseholdCannotReadOrCancel`, `PaymentRequestIT#QA15_secondResidentInSameHouseholdCanReadAndCancel`, `PaymentRequestIT#QA16_inactiveHouseholdWithDebtCanCreate` |
| `QR-01.4` | Migration `V15` và chỉ mục duy nhất `uq_payment_request_pending_household` | ✅ Đạt | `PaymentRequestIT#QA10_databaseRejectsSecondPendingForHousehold`, `PaymentRequestIT#QA22_flywayIncludesVersionFifteenAndOnlyOnePendingIndex`, `PaymentRequestIT#QA23_integrationMigrationRanAndPaymentRequestTableIsAvailable` |
| `QR-02.1` | Tạo yêu cầu `ALL`: server tính tiền, STK giả, nhãn `MÔ PHỎNG`, QR JSON, hạn 24h | ✅ Đạt | `PaymentRequestIT#QA01_totalDebtRequestHasMockQrAndTwentyFourHourExpiry` |
| `QR-02.2` | Tạo yêu cầu `SINGLE` một hóa đơn và bỏ qua `amount` phía client gửi lên | ✅ Đạt | `PaymentRequestIT#QA02_singleInvoiceRequestHasOnlyThatDebt`, `PaymentRequestIT#QA04_postAmountIsIgnoredInFavorOfServerDebt` |
| `QR-02.3` | Loại trừ phần đã thu một phần, hóa đơn đã trả/hủy/`VOIDED` và đóng góp tự nguyện | ✅ Đạt | `PaymentRequestIT#QA03_totalDebtExcludesPaidCancelledVoidedAndVoluntaryRows` |
| `QR-02.4` | Chặn hộ có credit (`409 HOUSEHOLD_HAS_CREDIT`), hóa đơn không trả được / hết nợ | ✅ Đạt | `PaymentRequestIT#QA05_creditBlocksUntilItIsFullyAllocated`, `PaymentRequestIT#QA06_paidInvoiceAndNoDebtReturnDistinctConflicts` |
| `QR-03.1` | Tạo yêu cầu mới hủy yêu cầu `PENDING` cũ, chỉ giữ 1 `PENDING` | ✅ Đạt | `PaymentRequestIT#QA09_newRequestCancelsOldAndLeavesOnePending` |
| `QR-03.2` | Hai luồng gửi `POST` tạo yêu cầu đồng thời cho cùng một hộ không lỗi `500` | ✅ Đạt | `PaymentRequestIT#QA11_twoConcurrentCreatesLeaveExactlyOnePendingWithoutServerError` |
| `QR-03.3` | Ranh giới hết hạn 24 giờ (`+86399s` còn hạn, `+86400s` đóng `EXPIRED`) | ✅ Đạt | `PaymentRequestIT#QA12_expiredRequestDisappearsAndIsExpiredOnReplacement` |
| `QR-04.1` | Idempotency tạo yêu cầu (`IDEMPOTENCY_CONFLICT`, `INVALID_IDEMPOTENCY_KEY`) | ✅ Đạt | `PaymentRequestIT#createsAndReplaysHouseholdDebtRequestThenCancels`, `PaymentRequestIT#QA13_createIdempotencyRequiresSameActorKeyAndPayload` |
| `QR-04.2` | Idempotency hủy yêu cầu, key mới báo `PAYMENT_REQUEST_NOT_PENDING` & đọc sau hủy | ✅ Đạt | `PaymentRequestIT#createsAndReplaysHouseholdDebtRequestThenCancels`, `PaymentRequestIT#QA14_cancelIdempotencyAndCurrentAfterCancellation` |
| `QR-04.3` | Thu tiền một phần hoặc phát sinh credit mới làm `/current` trả `stale=true`, ẩn `qrPayload` | ✅ Đạt | `PaymentRequestIT#QA17_receiptMakesCurrentStaleWithoutPayloadOrRowMutation`, `PaymentRequestIT#QA19_newCreditMakesPendingRequestStaleAndHidesPayload` |
| `QR-04.4` | Hóa đơn mới làm `stale` yêu cầu `ALL`, giữ nguyên `SINGLE` không `stale` | ✅ Đạt | `PaymentRequestIT#QA18_newInvoiceStalesAllScopeButNotSingleInvoiceScope` |
| `QR-05.1` | Audit `PAYMENT_REQUEST_*` đúng whitelist khóa và rollback khi lỗi audit | ✅ Đạt | `PaymentRequestIT#QA20_auditCapturesAllowedKeysAndRollbackOnAuditFailure` |
| `QR-05.2` | Tạo và hủy yêu cầu không làm thay đổi phiếu thu, phân bổ credit hay `receipt_count` | ✅ Đạt | `PaymentRequestIT#QA21_createAndCancelDoNotChangeReceiptOrAllocationCounts` |
| `QR-06.1` | Màn hình cư dân vẽ QR từ `qrPayload`, chọn trả tối đa 3 lần chạm và quét trên điện thoại | ⛔ Bị chặn | Chờ hoàn thành & merge UI `V2-23` (hiện `V2-23` vẫn `[ ]` trong [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |

---

## 4. Phát hiện và quan sát

1. **Giao diện và quét QR bị chặn (`QR-06.1`):** Phần hiển thị QR, màn ví mô phỏng và tối ưu tối đa 3 lần chạm thuộc `V2-23` đang phát triển ở nhánh riêng nên chưa kiểm thử E2E giao diện trên `main`.
2. **Lưu ý kỹ thuật từ đánh giá chất lượng (`docs/sprint-2/TASKS.md`):**
   - Trong `PaymentRequestIT`, một số ca (`QA03`, `QA10`, `QA13`, `QA20`) chạy bên trong `@Transactional` của test hoặc có assertion nhẹ hơn mô tả chi tiết; truy vấn dựng danh sách item hiện vẫn có dạng N+1.
   - Đua tranh giữa tạo yêu cầu QR và phát hành kỳ thu chưa được kiểm ở riêng `V2-20` nhưng đã được bổ sung kiểm thử trực tiếp 5 vòng trong `PaymentConfirmationIT#qa21_adminIssueRacesConfirmationAndRequestCreationFiveTimesEach` (`V2-21`, Đạt).
   - Về thiết kế sản phẩm: hiện còn mục cân nhắc cho replay tạo trả QR cũ và khi nợ quay về đúng snapshot thì QR có hiện lại hay không (đã ghi chú trong `TASKS.md`).

---

## 5. Giới hạn đã biết

- Chưa có walkthrough UI cư dân và quét thử QR bằng điện thoại thật (chờ `V2-23`).
- Chưa thử nâng cấp trực tiếp từ cơ sở dữ liệu `V14` đã có sẵn dữ liệu lên `V15` (cơ sở dữ liệu tích hợp hiện áp sạch `V1`–`V18`, và nâng cấp `V15`→`V18`, `V16`→`V18`, `V17`→`V18` đều đã kiểm chứng đạt).
- Chạy trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
