# Báo cáo kiểm thử chi tiết: Kế toán xác nhận hoặc từ chối yêu cầu QR (V2-21)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-21-payment-confirmation.md`](../cases/v2-21-payment-confirmation.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 20 ca từ `QRC-01.1` đến `QRC-06.1` của luồng kế toán xem yêu cầu `PENDING`, xác nhận gạch nợ tạo phiếu `QR_SIM` hoặc từ chối kèm lý do (Task `V2-21`, WBS `3.1.1.2`, quyết định **D44**, `V17__payment_request_decisions.sql`). Phần backend được kiểm chứng đầy đủ; ca giao diện kế toán (`QRC-06.1`) bị chặn chờ `V2-23`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **20** |
| Số ca Đạt (Pass) | **19** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **95.00%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Bị chặn".** 19 ca backend (`QRC-01.1` – `QRC-05.3`) được xác nhận Đạt bằng bài kiểm thử tự động (unit, `@WebMvcTest` và integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `edc95a5`. Ca `QRC-06.1` đánh dấu **Bị chặn (Blocked)** vì màn hình kế toán xử lý yêu cầu QR thuộc `V2-23` (chưa merge vào `main`).

- **Môi trường chạy (ngày 12/12/2026, `main` `edc95a5`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V18`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` dùng POSIX permissions không hỗ trợ Windows NTFS): **531 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify` (quyền DB như CI): **367 integration tests — 362 Đạt, 1 Không đạt** (ở ca cũ `V2-30` `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` trên MySQL `9.7.4`), **0 Lỗi, 4 Bỏ qua** (các ca cần `CREATE DATABASE`: `CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01`, `qa02`).
  - Chạy riêng 4 ca nâng cấp migration (cấp `CREATE DATABASE` trên MySQL cô lập): **4/4 Đạt, 0 bỏ qua** (`PaymentConfirmationIT#qa26_migrationFromV16PreservesOldReceiptsAndRequestStatuses` 1/1).
- **Số liệu kiểm thử trực tiếp phân hệ V2-21 trong lượt chạy:**
  - `PaymentRequestDecisionOrderTest`: **2/2 Pass**
  - `PaymentRequestApiTest`: **3/3 Pass**
  - `PaymentApiTest`: **5/5 Pass** (gồm kiểm tra trường `method: "QR_SIM"`)
  - `PaymentConfirmationIT`: **27/27 Pass** (`26/26` + 1 skip ở lượt quyền CI; `1/1` cho `qa26` khi cấp `CREATE DATABASE` trên schema cô lập)
  - `AuditServiceTest`: **29/29 Pass**

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `QRC-01.1` | Phân quyền và CSRF trên 3 endpoint quyết định (`GET`, `confirm`, `reject`) | ✅ Đạt | `PaymentConfirmationIT#qa02_adminCanListButCannotDecide`, `PaymentConfirmationIT#qa03_authenticationCsrfAndResidentRoleAreEnforced`, `PaymentRequestApiTest#accountingEndpointsAreRoleGatedAndCsrfProtected` |
| `QRC-01.2` | Danh sách `GET /payment-requests` chỉ lọc `PENDING` còn hạn, không PII và validate phân trang | ✅ Đạt | `PaymentConfirmationIT#qa01_pendingListContainsOnlyCurrentRequestsAndValidatesPageSize` |
| `QRC-01.3` | Ràng buộc CSDL `V17` trên `payment_receipts` và `payment_requests` | ✅ Đạt | `PaymentConfirmationIT#qa13_receiptConstraintsRejectInvalidQrCombinations` |
| `QRC-01.4` | Nâng cấp schema từ `V16` có sẵn dữ liệu lên bản mới nhất (`V17`+) | ✅ Đạt | `PaymentConfirmationIT#qa26_migrationFromV16PreservesOldReceiptsAndRequestStatuses` (chạy riêng với quyền tạo schema trên MySQL cô lập) |
| `QRC-02.1` | Xác nhận `ALL` nhiều hóa đơn tạo đúng 1 phiếu `QR_SIM`/hóa đơn trong 1 transaction | ✅ Đạt | `PaymentConfirmationIT#qa04_confirmationCreatesOneQrReceiptPerInvoice`, `PaymentConfirmationIT#qa28_cleanSchemaSupportsApplicationValidation` |
| `QRC-02.2` | Xác nhận `SINGLE` chỉ gạch nợ hóa đơn đã chọn, giữ nợ hóa đơn còn lại | ✅ Đạt | `PaymentConfirmationIT#qa05_singleInvoiceConfirmationLeavesOtherInvoiceDebt` |
| `QRC-02.3` | Ngày thực thu `paid_on` ghi theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`) | ✅ Đạt | `PaymentConfirmationIT#qa06_confirmationUsesVietnamBusinessDate` |
| `QRC-03.1` | Từ chối `409 STALE` khi nợ đổi/credit/kỳ hủy/hóa đơn mới (`SINGLE` bỏ qua hóa đơn mới) | ✅ Đạt | `PaymentConfirmationIT#qa07_changedDebtLeavesRequestPendingAndReturnsStale`, `PaymentConfirmationIT#qa08_staleCreditAndNewAllDebtAreRejectedButSingleScopeIgnoresNewInvoice` |
| `QRC-03.2` | Ranh giới 24 giờ, yêu cầu `CANCELLED` và `id` không tồn tại (`404`) | ✅ Đạt | `PaymentConfirmationIT#qa09_expiryBoundaryAllowsBeforeAndRejectsAtExpiry`, `PaymentConfirmationIT#qa10_cancelledRequestIsNotPendingAndMissingRequestIsNotFound` |
| `QRC-03.3` | Ưu tiên `PAYMENT_REQUEST_NOT_PENDING` thắng `STALE` khi đóng/hết hạn kèm hóa đơn hủy | ✅ Đạt | `PaymentRequestDecisionOrderTest#closedRequestWinsOverCancelledInvoiceStaleError`, `PaymentRequestDecisionOrderTest#expiredRequestWinsOverCancelledInvoiceStaleError` |
| `QRC-03.4` | Từ chối yêu cầu kèm lý do (`REASON_REQUIRED`, >255 `VALIDATION`), giữ nợ & cho tạo mới | ✅ Đạt | `PaymentConfirmationIT#qa14_rejectRequiresReasonAndDoesNotChangeDebt` |
| `QRC-04.1` | Idempotency xác nhận theo `(actor, key, requestId)` | ✅ Đạt | `PaymentConfirmationIT#qa11_confirmationIdempotencyIsBoundToActorAndRequest` |
| `QRC-04.2` | Audit không lộ `rejectReason`/PII và rollback sạch khi ghi audit lỗi | ✅ Đạt | `PaymentConfirmationIT#qa15_auditContainsDecisionActionsWithoutRejectReason`, `PaymentConfirmationIT#qa16_auditFailureRollsBackConfirmationForRetry` |
| `QRC-04.3` | Hai kế toán đồng thời xác nhận cùng một yêu cầu (5 vòng lặp) | ✅ Đạt | `PaymentConfirmationIT#qa12_repeatedConcurrentConfirmationDoesNotCreateDuplicateReceipts` |
| `QRC-04.4` | Thứ tự khóa chống deadlock (`periodId` → `household` → `payment_requests`) | ✅ Đạt | `PaymentConfirmationIT#qa17_confirmLocksBothPeriodsBeforeWaitingForHousehold`, `PaymentConfirmationIT#qa18_periodIdsAreLockedBeforeHouseholdLock` |
| `QRC-04.5` | Đua xác nhận với thu tiền mặt, hủy phiếu, tạo yêu cầu và phát hành kỳ | ✅ Đạt | `PaymentConfirmationIT#qa19_confirmationAndCashReceiptSerializeWithoutOverpayment`, `PaymentConfirmationIT#qa20_confirmationRacesVoidAndNewRequestWithoutDeadlock`, `PaymentConfirmationIT#qa21_adminIssueRacesConfirmationAndRequestCreationFiveTimesEach` |
| `QRC-05.1` | Tách báo cáo tiền mặt (`cash-receipts.xlsx` loại `QR_SIM`) vs báo cáo kỳ (`fee-collection.xlsx`) | ✅ Đạt | `PaymentConfirmationIT#qa22_cashAndFeeReportsKeepQrReceiptsSeparate` |
| `QRC-05.2` | Lịch sử phiếu thu trả `method` và endpoint tiền mặt bỏ qua `method` client | ✅ Đạt | `PaymentConfirmationIT#qa23_receiptHistoryIncludesMethodAndEnforcesHouseholdPrivacy`, `PaymentConfirmationIT#qa24_receiptEndpointIgnoresClientMethod`, `PaymentApiTest#readHistoryShowsPresenceFlagsWithoutRawReasonFields` |
| `QRC-05.3` | Hủy phiếu thu `QR_SIM` khôi phục nợ nhưng giữ trạng thái `CONFIRMED` | ✅ Đạt | `PaymentConfirmationIT#qa25_voidingQrKeepsDecisionAndRestoresDebt` |
| `QRC-06.1` | Màn hình kế toán xem `PENDING`, xác nhận/từ chối và báo rõ lỗi `STALE` | ⛔ Bị chặn | Chờ hoàn thành & merge UI `V2-23` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md) mục `V2-23` vẫn `[ ]`) |

---

## 4. Phát hiện và quan sát

1. **Giao diện kế toán xử lý QR bị chặn (`QRC-06.1`):** Phần UI danh sách yêu cầu `PENDING`, thao tác xác nhận/từ chối của `ACCOUNTANT`, xem chỉ đọc của `ADMIN` và hiển thị lỗi `STALE` thuộc `V2-23` đang làm ở nhánh riêng nên chưa kiểm thử E2E trên `main`.
2. **Hành vi skip có chủ đích của `qa26` dưới quyền user CI:** Khi chạy full `-Pintegration` bằng user chỉ có quyền trên một schema (`bluemoon_it.*`), `qa26` chủ động `Assumptions.abort` (skip) thay vì báo đỏ; khi cấp quyền tạo schema và chạy tách riêng thì `qa26` Đạt `1/1` (chứng minh nâng cấp `V16`→`V18` an toàn trên dữ liệu cũ). Không cấp `CREATE DATABASE` trong lượt full để tránh xung đột chéo với fixture của `DebtReminderIT` như đã ghi trong `docs/sprint-2/TASKS.md`.
3. **Lưu ý độ phủ:** Các bài test đua (`qa19`–`qa21`) chạy 5–10 vòng theo thiết kế hiện tại, chưa đo tải lặp dài hạn; kiểm tra diff phạm vi migration/frontend (`qa27`) đã được tách khỏi suite Java từ commit `c2534a9` do CI checkout nông.

---

## 5. Giới hạn đã biết

- Chưa kiểm thử giao diện kế toán xác nhận/từ chối yêu cầu QR trên trình duyệt (chờ `V2-23`).
- Chưa đo benchmark hiệu năng hay kiểm tra `EXPLAIN` truy vấn danh sách `PENDING` trên tập dữ liệu lớn (dự kiến ở `V2-70`).
- Chạy trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
