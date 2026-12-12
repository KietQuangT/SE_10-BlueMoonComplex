# Ca kiểm thử yêu cầu thanh toán và QR mô phỏng (V2-20 / WBS 3.1.1.2)

Tài liệu này định nghĩa bộ ca kiểm thử cho tính năng tạo, xem và hủy yêu cầu thanh toán QR mô phỏng của cư dân (Task `V2-20`, WBS `3.1.1.2`, `PBI-014`). Bao gồm phần backend API, khóa một yêu cầu `PENDING` mỗi hộ (`V15__payment_requests.sql`), hết hạn 24 giờ, idempotency, phát hiện dữ liệu thay đổi (`stale`), audit và 1 ca đại diện giao diện/quét QR (phần UI thực tế thuộc `V2-23`).

Quy tắc nghiệp vụ tuân thủ quyết định **D40** trong [docs/DECISIONS.md](../../docs/DECISIONS.md) và `V15__payment_requests.sql`:
- Chỉ `RESIDENT` gắn hộ hợp lệ được gọi `POST /api/v1/resident/payment-requests`, `GET /api/v1/resident/payment-requests/current` (`Cache-Control: no-store`), `POST /api/v1/resident/payment-requests/{id}/cancel`; mọi thao tác `POST` bắt buộc `<CSRF_TOKEN>`.
- Server tự tính tiền từ các hóa đơn `ISSUED` thuộc kỳ `ISSUED` còn nợ (`ALL` hoặc một `invoiceId`), bỏ qua mọi `amount` phía client gửi lên; trả payload QR mô phỏng (`accountNumber="MOPHONG-000000"`, `notice="MÔ PHỎNG"`).
- Mỗi hộ chỉ giữ tối đa 1 yêu cầu `PENDING` (còn hiệu lực 24 giờ); tạo mới hủy hoặc đóng hết hạn yêu cầu cũ; khi có phiếu thu mới, credit mới hoặc hóa đơn mới (với `ALL`), `GET /current` trả `stale=true` và ẩn `qrPayload`.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V15` (`V15__payment_requests.sql`) trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng header `<CSRF_TOKEN>`, UUID hợp lệ cho `idempotencyKey`, hộ và hóa đơn giả lập (vd. tổng nợ `456789`). Tuyệt đối không đưa PII thật vào log hay báo cáo.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-20-payment-qr.md](../report/v2-20-payment-qr.md).

---

## Mục lục bộ ca kiểm thử (18 ca)

- **Nhóm 1: Phân quyền, CSRF, validate HTTP, cách ly hộ & schema V15** (`QR-01.1` – `QR-01.4`)
- **Nhóm 2: Tính toán số tiền, cấu trúc QR mô phỏng & điều kiện tạo yêu cầu** (`QR-02.1` – `QR-02.4`)
- **Nhóm 3: Khóa 1 `PENDING` mỗi hộ, đồng thời & hết hạn 24 giờ** (`QR-03.1` – `QR-03.3`)
- **Nhóm 4: Idempotency tạo/hủy & phát hiện thay đổi (`stale`)** (`QR-04.1` – `QR-04.4`)
- **Nhóm 5: Audit an toàn, rollback & tính chỉ-ý-định** (`QR-05.1` – `QR-05.2`)
- **Nhóm 6: Giao diện vẽ QR & quét trên điện thoại** (`QR-06.1`)

---

## Nhóm 1: Phân quyền, CSRF, validate HTTP, cách ly hộ & schema V15

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QR-01.1` | Phân quyền, CSRF và điều kiện cư dân gắn hộ trên 3 endpoint cư dân | ANON, ADMIN, ACCOUNTANT, RESIDENT | `401` khi ANON; `403` cho `ADMIN`, `ACCOUNTANT`, thiếu `<CSRF_TOKEN>` khi `POST`, hoặc `RESIDENT` có `householdId=null`/hộ không tồn tại |
| `QR-01.2` | Từ chối JSON/kiểu dữ liệu sai ở `POST` và tham số truy vấn lạ trên `GET /current` | RESIDENT | JSON lỗi / sai kiểu trên create/cancel trả `400 VALIDATION`; bất kỳ query param nào trên `GET .../current` đều trả `400 INVALID_FILTER` |
| `QR-01.3` | Cách ly giữa các hộ, quyền xem/hủy của cư dân thứ hai cùng hộ và hộ `INACTIVE` còn nợ | RESIDENT | Đọc/hủy/chọn hóa đơn hộ khác đều trả `404` (`PAYMENT_REQUEST_NOT_FOUND` hoặc `INVOICE_NOT_FOUND`); cư dân thứ 2 cùng hộ xem và hủy được; hộ `INACTIVE` còn nợ tạo được yêu cầu |
| `QR-01.4` | Migration `V15` và chỉ mục duy nhất `uq_payment_request_pending_household` | CSDL | Lịch sử Flyway có `V15`, bảng `payment_requests` & `payment_request_items` tồn tại, DB từ chối chèn trực tiếp bản ghi `PENDING` thứ 2 cho cùng một hộ |

## Nhóm 2: Tính toán số tiền, cấu trúc QR mô phỏng & điều kiện tạo yêu cầu

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QR-02.1` | Tạo yêu cầu `ALL` tổng nợ: server tự tính, STK giả, nhãn mô phỏng, QR JSON và hạn 24h | RESIDENT | Trả `201 Created`, `amount="456789"`, `accountNumber="MOPHONG-000000"`, `notice="MÔ PHỎNG"`, `stale=false`, `qrPayload` chứa đủ `mode`/`account`/`amount`/`householdCode`/`requestId`, `expiresAt - createdAt = 86400s` |
| `QR-02.2` | Tạo yêu cầu `SINGLE` theo `invoiceId` cụ thể và bỏ qua `amount` do client gửi | RESIDENT | Truyền `invoiceId` chỉ snapshot và tính nợ đúng hóa đơn đó (`items.length=1`); client gửi kèm `"amount":1` vẫn bị bỏ qua để lấy số nợ từ server |
| `QR-02.3` | Tính nợ chính xác: loại trừ phần đã thu một phần, hóa đơn đã trả/hủy/`VOIDED` và đóng góp tự nguyện | RESIDENT | Chỉ cộng phần nợ còn lại của các hóa đơn `ISSUED` thuộc kỳ `ISSUED`, tuyệt đối không gộp khoản đóng góp tự nguyện hay dòng đã hủy |
| `QR-02.4` | Chặn khi hộ có credit thừa, hóa đơn không thể trả hoặc hết nợ | RESIDENT | Có số dư credit > 0 trả `409 HOUSEHOLD_HAS_CREDIT` (hết credit sau phân bổ thì tạo được); hóa đơn đã trả/`DRAFT`/`CANCELLED` trả `409 INVOICE_NOT_PAYABLE`; hộ hết nợ (`ALL`) trả `409 NOTHING_TO_PAY` |

## Nhóm 3: Khóa 1 `PENDING` mỗi hộ, đồng thời & hết hạn 24 giờ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QR-03.1` | Tạo yêu cầu mới tự động hủy yêu cầu `PENDING` cũ, chỉ giữ đúng 1 `PENDING` | RESIDENT | Yêu cầu cũ chuyển `CANCELLED` (có `closed_at`), chỉ còn 1 dòng `PENDING` mới nhất, đủ audit tạo/hủy |
| `QR-03.2` | Hai luồng gửi `POST` tạo yêu cầu đồng thời cho cùng một hộ | RESIDENT | Cả 2 luồng hoàn tất không lỗi `500`/deadlock; DB kết thúc với đúng 1 `PENDING` và 1 `CANCELLED` |
| `QR-03.3` | Ranh giới hết hạn 24 giờ (`23:59:59` còn hiệu lực, đúng `24:00:00` hết hạn) | RESIDENT | Tại `+86399s` `/current` còn `200`; tại `+86400s` `/current` trả `404 PAYMENT_REQUEST_NOT_FOUND`, `/cancel` trả `409 PAYMENT_REQUEST_NOT_PENDING`, tạo mới đóng bản cũ thành `EXPIRED` |

## Nhóm 4: Idempotency tạo/hủy & phát hiện thay đổi (`stale`)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QR-04.1` | Idempotency tạo yêu cầu theo `(user, key, payload)` và từ chối key sai định dạng | RESIDENT | Gửi lại cùng user + key + payload trả lại đúng `requestId` cũ; khác payload/scope trên cùng key trả `409 IDEMPOTENCY_CONFLICT`; key sai UUID trả `400 INVALID_IDEMPOTENCY_KEY` |
| `QR-04.2` | Idempotency hủy yêu cầu, chặn hủy lần 2 với key mới và đọc `/current` sau khi hủy | RESIDENT | Hủy lại với cùng key trả `CANCELLED` không ghi thêm audit; hủy với key mới trả `409 PAYMENT_REQUEST_NOT_PENDING`; `GET /current` sau khi hủy trả `404 PAYMENT_REQUEST_NOT_FOUND` |
| `QR-04.3` | Thu tiền mặt một phần hoặc phát sinh credit mới làm `GET /current` trả `stale=true` và ẩn `qrPayload` | RESIDENT | Yêu cầu vẫn `PENDING`, nhưng `/current` (`Cache-Control: no-store`) trả `stale=true` và không có `qrPayload` |
| `QR-04.4` | Hóa đơn mới phát hành làm `stale` yêu cầu `ALL` nhưng không làm `stale` yêu cầu `SINGLE` | RESIDENT | Với hộ có thêm hóa đơn `ISSUED` mới: `/current` của yêu cầu `ALL` trả `stale=true` (ẩn QR), còn của yêu cầu `SINGLE` vẫn `stale=false` và giữ nguyên `qrPayload` |

## Nhóm 5: Audit an toàn, rollback & tính chỉ-ý-định

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QR-05.1` | Audit `PAYMENT_REQUEST_CREATED` / `PAYMENT_REQUEST_CANCELLED` chỉ chứa whitelist khóa và rollback khi lỗi | Hệ thống / RESIDENT | `audit_log.changes` chỉ chứa `householdId`, `amount`, `itemCount`; lỗi `AuditService` rollback toàn bộ giao dịch thay thế/tạo mới |
| `QR-05.2` | Tạo và hủy yêu cầu thanh toán QR không làm thay đổi phiếu thu, phân bổ credit hay `receipt_count` | Hệ thống | Số lượng `payment_receipts`, `payment_credit_allocations` và `billing_periods.receipt_count` không đổi |

## Nhóm 6: Giao diện vẽ QR & quét trên điện thoại

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QR-06.1` | Màn hình cư dân vẽ QR từ `qrPayload`, chọn toàn bộ/1 hóa đơn, tối đa 3 lần chạm và kiểm thử hiển thị/quét QR | RESIDENT | UI vẽ QR khớp số tiền & mã hộ từ server, trạng thái chờ xác nhận rõ ràng *(phần UI thuộc `V2-23`)* |
