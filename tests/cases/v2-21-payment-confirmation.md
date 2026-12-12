# Ca kiểm thử kế toán xác nhận hoặc từ chối yêu cầu QR (V2-21 / WBS 3.1.1.2)

Tài liệu này định nghĩa bộ ca kiểm thử cho tính năng kế toán xem danh sách yêu cầu thanh toán QR `PENDING`, xác nhận gạch nợ hoặc từ chối yêu cầu kèm lý do (Task `V2-21`, WBS `3.1.1.2`). Bao gồm phần backend API, đồng thời/chống deadlock, báo cáo tiền mặt vs kỳ thu, nâng cấp schema `V16`→`V17` (`V17__payment_request_decisions.sql`) và 1 ca đại diện giao diện kế toán (phần UI thuộc `V2-23`).

Quy tắc nghiệp vụ tuân thủ quyết định **D44** trong [docs/DECISIONS.md](../../docs/DECISIONS.md) và `V17__payment_request_decisions.sql`:
- `GET /api/v1/payment-requests` chỉ cho `ACCOUNTANT` và `ADMIN` đọc yêu cầu `PENDING` còn hạn (`expires_at > now`, không trả `rejectReason`); `POST .../confirm` và `POST .../reject` chỉ `ACCOUNTANT` được gọi (`ADMIN` và `RESIDENT` bị `403`, bắt buộc `<CSRF_TOKEN>`).
- Xác nhận tạo mỗi hóa đơn 1 phiếu thu `QR_SIM` `POSTED` trong cùng một transaction (`paid_on` theo múi giờ Việt Nam `Asia/Ho_Chi_Minh`), tăng `receipt_count`, chuyển yêu cầu sang `CONFIRMED`.
- Yêu cầu hết hạn/đã hủy/đã quyết định trả `409 PAYMENT_REQUEST_NOT_PENDING` (ưu tiên trước `STALE`); nợ/credit thay đổi hoặc kỳ/hóa đơn bị hủy trả `409 STALE`, rollback nguyên trạng và giữ yêu cầu `PENDING`.
- Báo cáo tiền mặt (`cash-receipts.xlsx`) loại trừ `QR_SIM`, báo cáo thu theo kỳ (`fee-collection.xlsx`) bao gồm `QR_SIM`.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V17` (`V17__payment_request_decisions.sql`) trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng `<CSRF_TOKEN>`, UUID `idempotencyKey`, lý do giả (`"Sai nội dung"`). Tuyệt đối không đưa `rejectReason` hay PII ra log, `audit_log` hoặc API phản hồi.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-21-payment-confirmation.md](../report/v2-21-payment-confirmation.md).

---

## Mục lục bộ ca kiểm thử (20 ca)

- **Nhóm 1: Phân quyền, danh sách `PENDING`, schema `V17` & nâng cấp `V16`→`V17+`** (`QRC-01.1` – `QRC-01.4`)
- **Nhóm 2: Xác nhận thanh toán `QR_SIM` (`ALL` / `SINGLE` / ngày Việt Nam)** (`QRC-02.1` – `QRC-02.3`)
- **Nhóm 3: Từ chối `STALE`, ranh giới hết hạn, ưu tiên lỗi & từ chối kèm lý do** (`QRC-03.1` – `QRC-03.4`)
- **Nhóm 4: Idempotency, audit an toàn, đồng thời & chống deadlock** (`QRC-04.1` – `QRC-04.5`)
- **Nhóm 5: Tách báo cáo tiền mặt/kỳ thu, lịch sử phiếu & hủy phiếu `QR_SIM`** (`QRC-05.1` – `QRC-05.3`)
- **Nhóm 6: Giao diện kế toán xử lý yêu cầu QR** (`QRC-06.1`)

---

## Nhóm 1: Phân quyền, danh sách `PENDING`, schema `V17` & nâng cấp `V16`→`V17+`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRC-01.1` | Phân quyền và CSRF trên 3 endpoint quyết định (`/api/v1/payment-requests`, `/confirm`, `/reject`) | ANON, RESIDENT, ADMIN, ACCOUNTANT | `401` khi ANON; `403` cho `RESIDENT` cả 3 endpoint; `ADMIN` đọc `GET` (`200`) nhưng bị `403` ở `confirm`/`reject`; thiếu `<CSRF_TOKEN>` bị `403` |
| `QRC-01.2` | Danh sách `GET /api/v1/payment-requests` chỉ lọc `PENDING` còn hạn, không PII và validate phân trang | ACCOUNTANT, ADMIN | Trả đúng schema danh sách, ẩn tin đã hết hạn/hủy/xác nhận, không chứa `rejectReason`/PII; `size=0` hoặc âm trả `400 VALIDATION` |
| `QRC-01.3` | Ràng buộc CSDL `V17` trên `payment_receipts` và `payment_requests` | CSDL | Từ chối trùng `(payment_request_id, invoice_id)` (`uq_receipt_request_invoice`), sai `method` (`ck_receipt_method`), sai ràng buộc `QR_SIM` ↔ `payment_request_id` (`ck_receipt_method_request`) |
| `QRC-01.4` | Nâng cấp schema từ `V16` có sẵn dữ liệu lên bản mới nhất (`V17`+) | CSDL | Dữ liệu `payment_receipts` cũ nhận mặc định `method='CASH'`, `payment_request_id=NULL`; trạng thái `payment_requests` cũ giữ nguyên |

## Nhóm 2: Xác nhận thanh toán `QR_SIM` (`ALL` / `SINGLE` / ngày Việt Nam)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRC-02.1` | Xác nhận yêu cầu `ALL` nhiều hóa đơn tạo đúng 1 phiếu thu `QR_SIM` cho mỗi hóa đơn trong 1 transaction | ACCOUNTANT | `status="CONFIRMED"`, ghi `decided_by` & `closed_at`, tạo đúng số phiếu `method='QR_SIM'`, tăng `billing_periods.receipt_count`, đưa nợ các hóa đơn về `0` |
| `QRC-02.2` | Xác nhận yêu cầu `SINGLE` chỉ gạch nợ hóa đơn đã chọn, giữ nguyên nợ hóa đơn còn lại | ACCOUNTANT | Hóa đơn trong `SINGLE` được gạch nợ về `0`; các hóa đơn khác của cùng hộ giữ nguyên số dư nợ |
| `QRC-02.3` | Ngày thực thu `paid_on` tính theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`) | ACCOUNTANT | Tại `2026-12-10T18:00:00Z` (`01:00` ngày `11/12` giờ VN), phiếu thu ghi `paid_on='2026-12-11'` |

## Nhóm 3: Từ chối `STALE`, ranh giới hết hạn, ưu tiên lỗi & từ chối kèm lý do

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRC-03.1` | Từ chối `409 STALE` khi nợ đổi, có credit, kỳ hủy hoặc có hóa đơn mới (riêng `SINGLE` bỏ qua hóa đơn mới) | ACCOUNTANT | Khi thu tiền mặt một phần, thêm credit, hủy kỳ hoặc thêm hóa đơn mới (với `ALL`): `confirm` trả `409 STALE`, rollback sạch và giữ nguyên `PENDING`; `SINGLE` vẫn xác nhận được khi có hóa đơn mới |
| `QRC-03.2` | Ranh giới hết hạn 24 giờ, yêu cầu đã hủy và `id` không tồn tại | ACCOUNTANT | Trước hạn (`+86399s`) xác nhận được; đúng hạn (`+86400s`) hoặc đã `CANCELLED` trả `409 PAYMENT_REQUEST_NOT_PENDING`; `id` lạ trả `404 PAYMENT_REQUEST_NOT_FOUND` |
| `QRC-03.3` | Thứ tự ưu tiên lỗi: `PAYMENT_REQUEST_NOT_PENDING` thắng `STALE` khi yêu cầu đóng hoặc hết hạn kèm hóa đơn hủy | ACCOUNTANT | Yêu cầu đã `CANCELLED` hoặc hết hạn dù hóa đơn/kỳ đã hủy vẫn trả `409 PAYMENT_REQUEST_NOT_PENDING` thay vì `STALE` |
| `QRC-03.4` | Từ chối yêu cầu (`POST .../reject`): validate lý do, giữ nguyên nợ và cho phép cư dân tạo lại | ACCOUNTANT, RESIDENT | Thiếu/rỗng lý do trả `400 REASON_REQUIRED`; lý do > 255 ký tự trả `400 VALIDATION`; từ chối hợp lệ đặt `status="REJECTED"`, nợ không đổi, khóa `confirm`/`cancel`, cư dân tạo được yêu cầu mới |

## Nhóm 4: Idempotency, audit an toàn, đồng thời & chống deadlock

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRC-04.1` | Idempotency xác nhận gắn với `(actor, key, requestId)` | ACCOUNTANT | Gửi lại cùng user + key + request trả kết quả cũ; khác request hoặc khác user trên cùng key trả `409 IDEMPOTENCY_CONFLICT`; key lỗi trả `400 INVALID_IDEMPOTENCY_KEY`; key mới sau khi `CONFIRMED` trả `409 PAYMENT_REQUEST_NOT_PENDING` |
| `QRC-04.2` | Audit `PAYMENT_REQUEST_CONFIRMED` / `PAYMENT_REQUEST_REJECTED` không lộ `rejectReason` và rollback khi lỗi audit | Hệ thống / ACCOUNTANT | Audit chỉ chứa khóa whitelist (`householdId`, `amount`, `itemCount`) cộng `RECEIPT_RECORDED`; `rejectReason` không xuất hiện trong audit/API; lỗi `AuditService` rollback sạch để gửi lại với cùng key vẫn thành công |
| `QRC-04.3` | Hai kế toán đồng thời xác nhận cùng một yêu cầu (5 vòng lặp) | ACCOUNTANT | Đúng 1 luồng `CONFIRMED`, 1 luồng `409 PAYMENT_REQUEST_NOT_PENDING`, tạo đúng số phiếu thu cho từng hóa đơn |
| `QRC-04.4` | Thứ tự khóa chống deadlock (`periodId` tăng dần → `household` → `payment_requests`) | Hệ thống | Giữ khóa hộ vẫn khóa trước các kỳ; giữ khóa kỳ 1 chặn xác nhận trước khi khóa kỳ 2 và hộ, bảo đảm thứ tự khóa đồng nhất |
| `QRC-04.5` | Đua xác nhận với thu tiền mặt (10 vòng), hủy phiếu (10 vòng), tạo yêu cầu (10 vòng) và phát hành kỳ (5+5 vòng) | Hệ thống | Không deadlock/lỗi 500; không thu quá số tiền (`applied <= total`); mọi giao dịch kết thúc nhất quán |

## Nhóm 5: Tách báo cáo tiền mặt/kỳ thu, lịch sử phiếu & hủy phiếu `QR_SIM`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRC-05.1` | Báo cáo tiền mặt loại trừ `QR_SIM` trong khi báo cáo thu theo kỳ bao gồm `QR_SIM` | ACCOUNTANT, ADMIN | `cash-receipts.xlsx` chỉ đếm phiếu `CASH`; `fee-collection.xlsx` cộng cả phiếu `QR_SIM` vào tổng đã thu |
| `QRC-05.2` | Lịch sử phiếu thu trả trường `method` (`CASH`/`QR_SIM`) và endpoint tiền mặt bỏ qua `method` từ client | ACCOUNTANT, RESIDENT | Lịch sử phiếu của nhân sự & cư dân hiển thị đúng `method`; `POST /invoices/{id}/receipts` kèm `"method":"QR_SIM"` vẫn ghi `method='CASH', payment_request_id=NULL` |
| `QRC-05.3` | Hủy phiếu thu `QR_SIM` (`void`) khôi phục công nợ nhưng vẫn giữ trạng thái `CONFIRMED` của yêu cầu | ACCOUNTANT, RESIDENT | Sau khi `void` phiếu `QR_SIM`, nợ hóa đơn và báo cáo kỳ tăng lại, yêu cầu cũ vẫn `CONFIRMED` (`confirm` lại bị 409) và cư dân tạo được yêu cầu QR mới |

## Nhóm 6: Giao diện kế toán xử lý yêu cầu QR

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRC-06.1` | Màn hình kế toán xem danh sách `PENDING`, xác nhận/từ chối và hiển thị rõ lỗi `STALE` (`ADMIN` chỉ xem) | ACCOUNTANT, ADMIN | Kế toán xác nhận/từ chối được với backend thật, nhận thông báo rõ khi `STALE`; `ADMIN` chỉ xem *(phần UI thuộc `V2-23`)* |
