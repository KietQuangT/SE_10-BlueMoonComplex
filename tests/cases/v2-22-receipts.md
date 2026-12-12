# Ca kiểm thử biên lai in được (V2-22 / WBS 3.1.1.2)

Tài liệu này chuẩn hóa và mở rộng bộ ca kiểm thử cho API đọc một biên lai để in và phần giao diện in/xuất PDF tiếng Việt (Task `V2-22`, WBS `3.1.1.2`). Được nâng cấp từ đặc tả ngắn `QA-01`–`QA-10` ban đầu để thống nhất cấu trúc cùng toàn bộ thư mục `tests/cases/`, giữ nguyên ánh xạ tường minh sang `QA-01`–`QA-10` của `ReceiptPrintIT.java`.

Quy tắc nghiệp vụ tuân thủ quyết định **D45** (chốt thêm ngày 11/12/2026) trong [docs/DECISIONS.md](../../docs/DECISIONS.md):
- `GET /api/v1/resident/receipts/{receiptId}` dành cho `RESIDENT` đọc biên lai thuộc hộ mình (kể cả cư dân hộ `INACTIVE`); `GET /api/v1/receipts/{receiptId}` dành cho `ACCOUNTANT` đọc biên lai mọi hộ; `ADMIN` bị từ chối `403` trên cả 2 endpoint.
- Trả `Cache-Control: no-store` và đúng 11 trường (`receiptId`, `householdCode`, `apartmentCode`, `period`, `paidOn`, `method`, `amount`, `appliedAmount`, `creditAmount`, `disclaimer="Không phải hóa đơn thuế, không chữ ký số."`, `notice="MÔ PHỎNG"` nếu `QR_SIM` hoặc `null` nếu `CASH`).
- Kiểm sở hữu trước trạng thái: phiếu hộ khác (kể cả `VOIDED`) hoặc `id` không tồn tại trả `404 RECEIPT_NOT_FOUND`; phiếu hợp lệ nhưng `VOIDED` trả `409 RECEIPT_VOIDED`. Chỉ đọc, không ghi `audit_log`, không chứa PII.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V17__payment_request_decisions.sql` trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng tài khoản/hộ/phiếu thu giả lập (`CASH`, nộp thừa, `QR_SIM`, `VOIDED`). Tuyệt đối không đưa PII vào response, log hay báo cáo.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-22-receipts.md](../report/v2-22-receipts.md).

---

## Mục lục bộ ca kiểm thử (12 ca)

- **Nhóm 1: Phân quyền, cách ly hộ & xử lý lỗi trạng thái** (`RCP-01.1` – `RCP-01.4`)
- **Nhóm 2: Nội dung 11 trường, `Cache-Control`, nộp thừa & `QR_SIM`** (`RCP-02.1` – `RCP-02.4`)
- **Nhóm 3: Bảo mật PII, chỉ đọc/không audit & hộ `INACTIVE`** (`RCP-03.1` – `RCP-03.3`)
- **Nhóm 4: Trang in và lưu PDF tiếng Việt** (`RCP-04.1`)

---

## Nhóm 1: Phân quyền, cách ly hộ & xử lý lỗi trạng thái

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `RCP-01.1` | Chưa đăng nhập gọi cả 2 endpoint biên lai (`QA-07`) | ANON | Trả HTTP `401 Unauthorized` và không lộ `amount` trên cả 2 route |
| `RCP-01.2` | Sai vai trò, `ADMIN` và cư dân chưa gắn hộ (`QA-08`) | ADMIN, ACCOUNTANT, RESIDENT | `ADMIN` bị `403` cả 2 route; `RESIDENT` gọi `/receipts/{id}` bị `403`; `ACCOUNTANT` gọi `/resident/receipts/{id}` bị `403`; cư dân có `householdId=null`/`<=0` bị `403` |
| `RCP-01.3` | Cư dân đọc phiếu hộ khác (cả `POSTED` và `VOIDED`), `id` lạ hoặc `id` không phải số (`QA-05`) | RESIDENT, ACCOUNTANT | Phiếu hộ khác hoặc `id` không tồn tại trả `404 RECEIPT_NOT_FOUND` (không lộ mã hộ/căn hộ); `receiptId=abc` trả `400 Bad Request` |
| `RCP-01.4` | Đọc biên lai đã hủy (`VOIDED`) trên cả 2 endpoint (`QA-06`) | RESIDENT, ACCOUNTANT | Trả `409 RECEIPT_VOIDED` trên cả 2 route và không lộ `amount` hay `householdCode` |

## Nhóm 2: Nội dung 11 trường, `Cache-Control`, nộp thừa & `QR_SIM`

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `RCP-02.1` | Cư dân đọc phiếu thu tiền mặt `CASH` của hộ mình (`QA-01`) | RESIDENT | HTTP `200 OK`, header `Cache-Control: no-store`, JSON có đúng 11 trường, `method="CASH"`, `disclaimer="Không phải hóa đơn thuế, không chữ ký số."`, `notice=null` |
| `RCP-02.2` | Biên lai phiếu thu nộp thừa trả đúng `amount`, `appliedAmount`, `creditAmount` (`QA-02`) | RESIDENT, ACCOUNTANT | Tổng `appliedAmount + creditAmount = amount`, khớp chính xác số liệu trên cả 2 route |
| `RCP-02.3` | Biên lai xác nhận từ `QR_SIM` trả nhãn mô phỏng (`QA-03`) | RESIDENT, ACCOUNTANT | `method="QR_SIM"`, `notice="MÔ PHỎNG"`, giữ nguyên nhãn `disclaimer` không phải hóa đơn thuế |
| `RCP-02.4` | Kế toán đọc biên lai của hai hộ khác nhau (`QA-04`) | ACCOUNTANT | HTTP `200 OK`, `Cache-Control: no-store`, đủ 11 trường và đúng `householdCode` từng hộ |

## Nhóm 3: Bảo mật PII, chỉ đọc/không audit & hộ `INACTIVE`

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `RCP-03.1` | Không lộ PII (họ tên, email, CCCD, SĐT, lý do thu trễ/hủy) ra response hoặc log (`QA-09`) | RESIDENT, ACCOUNTANT | Dữ liệu PII gài sẵn không xuất hiện trong body `200`/`404`/`409` và log ứng dụng |
| `RCP-03.2` | Thao tác đọc biên lai không thay đổi dữ liệu và không tạo bản ghi `audit_log` (`QA-10`) | RESIDENT, ACCOUNTANT | Đọc lặp lại trên cả 2 route không thêm dòng vào `audit_log` và giữ nguyên dòng `payment_receipts` |
| `RCP-03.3` | Cư dân thuộc hộ `INACTIVE` vẫn đọc được biên lai đã thu của hộ mình (bổ sung **D45**) | RESIDENT | `GET /api/v1/resident/receipts/{id}` trả `200 OK` đầy đủ 11 trường cho cư dân `ACTIVE` ở hộ `INACTIVE` |

## Nhóm 4: Trang in và lưu PDF tiếng Việt

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `RCP-04.1` | Trang in biên lai hiển thị đúng số phiếu/mã hộ/số tiền/ngày và lưu PDF bằng trình duyệt giữ đúng dấu tiếng Việt | RESIDENT, ACCOUNTANT | In hoặc Save as PDF trên trình duyệt hiển thị đúng tiếng Việt có dấu, rõ nhãn không phải hóa đơn thuế và nhãn `MÔ PHỎNG` nếu là `QR_SIM` *(thuộc `V2-23`)* |
