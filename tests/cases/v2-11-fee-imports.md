# Ca kiểm thử import phí Điện, Nước, Internet bằng CSV (V2-11 / WBS 3.1.1.1)

Tài liệu này định nghĩa bộ ca kiểm thử backend cho tính năng nhập file CSV tiền Điện, Nước, Internet theo kỳ thu và đánh dấu dịch vụ không thu trong kỳ (Task `V2-11`, WBS `3.1.1.1`). Phạm vi chỉ gồm API, phân tích CSV, đồng thời, audit và cơ sở dữ liệu; giao diện import thuộc `V2-60` nên chưa có ca giao diện.

Quy tắc nghiệp vụ tuân thủ quyết định **D35** (`H-05`–`H-14`), **D37** (`V12`) và **Q2-04** trong [docs/DECISIONS.md](../../docs/DECISIONS.md):
- Chỉ `ACCOUNTANT` upload CSV (`PUT /api/v1/billing-periods/{id}/imports/{service}`) và đánh dấu không thu (`POST /api/v1/billing-periods/{id}/imports/{service}/not-collected`) với `{service}` là `ELECTRICITY`, `WATER`, `INTERNET`; `ADMIN` chỉ đọc (`GET /api/v1/billing-periods/{id}/imports`); `RESIDENT` bị 403.
- File CSV UTF-8 (cho phép BOM), tối đa `2.097.152` byte (`2 MiB`) và `5.000` dòng dữ liệu không kể header `household_code,period,service,amount`, không hỗ trợ dấu nháy `"`, chặn CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`). Một dòng lỗi bỏ cả file; phản hồi lỗi chỉ trả `{line, code}`, không lặp nội dung ô.
- Nhập lại thay thế cả dịch vụ trước phát hành; sau phát hành trả `409 INVALID_STATE`; thiếu hộ `ACTIVE` chặn trình và duyệt (`409 IMPORT_INCOMPLETE`); số tiền `0` hợp lệ nhưng không tạo dòng hóa đơn; dữ liệu import gắn theo tháng (`period`), giữ nguyên khi hủy kỳ lập lại.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), kết quả đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V12` (`V12__fee_imports.sql`) trở lên. Không chạy trên DB dùng chung hoặc có dữ liệu cư dân thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng kỳ giả lập `<THANG_NAY>` (`YYYY-MM`), ngày `<CUOI_THANG_NAY>`, header `<CSRF_TOKEN>` cho các request `PUT`/`POST`, mã hộ giả (`ZERO`, `PAID`, `CASE`). Tuyệt đối không đưa dữ liệu thật hoặc nội dung ô nhạy cảm vào báo cáo/log.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-11-fee-imports.md](../report/v2-11-fee-imports.md).

---

## Mục lục bộ ca kiểm thử (25 ca)

- **Nhóm 1: Phân quyền, CSRF & hợp lệ request HTTP** (`IMP-01.1` – `IMP-01.4`)
- **Nhóm 2: Phân tích cú pháp CSV, giới hạn kích thước & bảo mật công thức** (`IMP-02.1` – `IMP-02.6`)
- **Nhóm 3: Kiểm tra nghiệp vụ DB & tính nguyên tử khi thay thế** (`IMP-03.1` – `IMP-03.4`)
- **Nhóm 4: Ràng buộc trạng thái kỳ, tháng cũ, hủy kỳ & đồng thời** (`IMP-04.1` – `IMP-04.4`)
- **Nhóm 5: Tích hợp vào Preview, Submit, Issue & Hóa đơn** (`IMP-05.1` – `IMP-05.4`)
- **Nhóm 6: Audit, đơn giá & tách bạch `/fee-preview`** (`IMP-06.1` – `IMP-06.3`)

---

## Nhóm 1: Phân quyền, CSRF & hợp lệ request HTTP

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `IMP-01.1` | Chưa đăng nhập gọi 3 endpoint import (`PUT .../imports/{service}`, `POST .../not-collected`, `GET .../imports`) | ANON | `PUT` thiếu CSRF trả 403; `PUT`/`POST` kèm CSRF trả 401; `GET` trả 401 |
| `IMP-01.2` | Phân quyền `ACCOUNTANT`, `ADMIN`, `RESIDENT` và kiểm tra CSRF trên thao tác ghi | ACCOUNTANT, ADMIN, RESIDENT | `ACCOUNTANT` ghi/đọc được nhưng thiếu CSRF trả 403; `ADMIN` chỉ đọc `GET .../imports` (200), ghi bị 403; `RESIDENT` bị 403 trên cả 3 endpoint |
| `IMP-01.3` | Từ chối `Content-Type` không phải `text/csv` và tham số `{service}` không hợp lệ | ACCOUNTANT | `Content-Type: application/json` trả HTTP 400 `code=IMPORT_INVALID`, `errors=[]`; `{service}` ngoài `ELECTRICITY`/`WATER`/`INTERNET` trả `400 IMPORT_INVALID` |
| `IMP-01.4` | Gọi import / not-collected / list cho kỳ thu không tồn tại | ACCOUNTANT, ADMIN | Trả HTTP 404 `code=BILLING_PERIOD_NOT_FOUND` |

## Nhóm 2: Phân tích cú pháp CSV, giới hạn kích thước & bảo mật công thức

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `IMP-02.1` | Chấp nhận CSV UTF-8 có/không BOM, đúng biên `2.097.152` byte và đúng biên `5.000` dòng dữ liệu | ACCOUNTANT | File đúng `2.097.152` byte, file đúng `5.000` dòng và file có BOM `\uFEFF` đều parse thành công (số dòng khớp) |
| `IMP-02.2` | Vượt quá `2.097.152` byte hoặc vượt quá `5.000` dòng dữ liệu (`5.001` dòng) | ACCOUNTANT | Ném `400 IMPORT_TOO_LARGE` ở cả controller/service và parser |
| `IMP-02.3` | Từ chối byte UTF-8 lỗi, sai header hoặc file chỉ có header (0 dòng dữ liệu) | ACCOUNTANT | Ném `400 IMPORT_INVALID` với `errors=[]` |
| `IMP-02.4` | Từ chối sai số cột, chứa dấu nháy kép `"` và chặn CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) | ACCOUNTANT | Dòng `"1,000"` hoặc chứa `"` báo `COLUMN_COUNT`; ô bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r` ở bất kỳ cột nào báo `FORMULA` |
| `IMP-02.5` | Từ chối số tiền âm/thập phân/quá 10 chữ số, sai kỳ, sai dịch vụ, trùng mã hộ trong CSV | ACCOUNTANT | `-1` → `FORMULA`; `1.5` hoặc `10000000000` → `INVALID_AMOUNT`; kỳ sai → `PERIOD_MISMATCH`; dịch vụ lạ → `SERVICE_MISMATCH`; trùng mã hộ → `DUPLICATE_HOUSEHOLD` |
| `IMP-02.6` | Phản hồi lỗi `400 IMPORT_INVALID` chỉ trả `{line, code}`, không lặp nội dung ô dữ liệu | ACCOUNTANT | JSON `errors[0]` chỉ gồm đúng 2 khóa `line` và `code`; body response tuyệt đối không chứa chuỗi ô dữ liệu gốc (vd. `=SECRET_CELL_CONTENT`) |

## Nhóm 3: Kiểm tra nghiệp vụ DB & tính nguyên tử khi thay thế

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `IMP-03.1` | Lỗi nghiệp vụ ở bất kỳ dòng nào hủy bỏ toàn bộ lượt import, giữ nguyên dữ liệu cũ và không ghi audit | ACCOUNTANT | Các lỗi `UNKNOWN_HOUSEHOLD`, `HOUSEHOLD_NOT_ACTIVE`, `DUPLICATE_HOUSEHOLD`, `PERIOD_MISMATCH`, `SERVICE_MISMATCH` đều ném `400 IMPORT_INVALID`; số tiền đã import trước đó trong DB và số lượng audit không đổi |
| `IMP-03.2` | Trùng mã hộ chỉ khác chữ hoa/thường theo collation MySQL (`CASE` vs `case`) | ACCOUNTANT | Hệ thống từ chối cả file với `DUPLICATE_HOUSEHOLD`, không lưu dòng nào và không ghi audit |
| `IMP-03.3` | Import lại cùng dịch vụ thay thế sạch không nhân đôi và không ảnh hưởng dịch vụ khác | ACCOUNTANT | Import lại `ELECTRICITY` thay thế toàn bộ dòng `ELECTRICITY_FEE` của kỳ (số dòng và giá trị mới khớp, không nhân đôi) trong khi `WATER_FEE` giữ nguyên |
| `IMP-03.4` | Đánh dấu không thu (`not-collected`) xóa sạch số liệu cũ của dịch vụ; `GET .../imports` liệt kê đủ 3 dịch vụ | ACCOUNTANT, ADMIN | `POST .../not-collected` chuyển `mode="NOT_COLLECTED"`, `rowCount=0` và xóa sạch `fee_import_amounts` của dịch vụ đó; `GET .../imports` trả 3 phần tử (`ELECTRICITY`, `WATER`, `INTERNET`) |

## Nhóm 4: Ràng buộc trạng thái kỳ, tháng cũ, hủy kỳ & đồng thời

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `IMP-04.1` | Cho phép import và `not-collected` khi kỳ tháng hiện tại đang `DRAFT` hoặc `PENDING_APPROVAL` | ACCOUNTANT | Cả 2 trạng thái đều nhận thay đổi khi kỳ thuộc tháng hiện tại |
| `IMP-04.2` | Chặn import và `not-collected` sau khi kỳ đã phát hành (`ISSUED`) | ACCOUNTANT | Cả `PUT .../imports/{service}` và `POST .../not-collected` trên kỳ `ISSUED` trả `409 INVALID_STATE`, dữ liệu cũ giữ nguyên |
| `IMP-04.3` | Chặn import và `not-collected` trên kỳ của tháng cũ | ACCOUNTANT | Cả hai thao tác trên kỳ tháng trước trả `409 BILLING_PERIOD_EXPIRED`, giữ nguyên các dòng cũ |
| `IMP-04.4` | Dữ liệu import sống qua hủy kỳ & lập kỳ thay thế cùng tháng; import đồng thời giữ 1 bộ dữ liệu nguyên vẹn | ACCOUNTANT | Hủy kỳ `ISSUED` (`CANCELLED`) không xóa `fee_import_amounts`; tạo kỳ thay thế cùng tháng đọc/ghi đè sạch; 2 luồng import đồng thời kết thúc với đúng 1 bộ dòng nhất quán khớp `row_count` |

## Nhóm 5: Tích hợp vào Preview, Submit, Issue & Hóa đơn

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `IMP-05.1` | Thiếu dịch vụ hoặc thiếu hộ `ACTIVE` hiện trong `preview.missingImports` và chặn `submit` | ACCOUNTANT, ADMIN | `preview` liệt kê đúng `{service, householdCodes}` bị thiếu; `submit` trả `409 IMPORT_INCOMPLETE` trước khi tạo submission |
| `IMP-05.2` | Số tiền `0` thỏa điều kiện đủ hộ nhưng không tạo dòng hóa đơn; chỉ `amount > 0` sinh dòng `IMPORTED` | ACCOUNTANT, ADMIN | Hộ có `amount=0` không có dòng trong `preview`, `billing_submission_items` và `invoice_lines`; hộ có `amount > 0` sinh dòng `calculationMethod=IMPORTED`, `quantity=1`, `unit=MONTH`, `feeRateId=null` |
| `IMP-05.3` | Thay đổi import hoặc thiếu hộ khi kỳ `PENDING_APPROVAL` chặn `issue` | ADMIN, ACCOUNTANT | Sửa số tiền hoặc chuyển `not-collected` khi `PENDING_APPROVAL` → `issue` trả `409 BILLING_INPUT_CHANGED`; thay thế file làm thiếu hộ `ACTIVE` → `issue` kiểm tra lại tính đủ trước và trả `409 IMPORT_INCOMPLETE`, không tạo hóa đơn |
| `IMP-05.4` | Khôi phục bộ số liệu import khớp lại với snapshot đã trình thì `issue` thành công | ADMIN | Sau khi import lại đúng giá trị lúc trình, `issue` trả `ISSUED` mà không cần trình lại |

## Nhóm 6: Audit, đơn giá & tách bạch `/fee-preview`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `IMP-06.1` | Audit `FEE_IMPORT_REPLACED` chỉ ghi `{period, service, rowCount}`, không lộ mã hộ hay số tiền | ACCOUNTANT | `audit_log.changes` chứa `period`, `service`, `rowCount` và tuyệt đối không chứa mã hộ hay số tiền từng hộ |
| `IMP-06.2` | Lỗi khi ghi audit `FEE_IMPORT_REPLACED` rollback toàn bộ thay thế DB | Hệ thống / ACCOUNTANT | Dữ liệu `fee_import_amounts`, `fee_import_services` và số lượng `audit_log` quay về nguyên trạng trước lệnh import |
| `IMP-06.3` | Cấm tạo đơn giá cho loại phí `IMPORTED` và tách bạch `GET /api/v1/fee-preview` | ACCOUNTANT, ADMIN | Tạo đơn giá cho `ELECTRICITY_FEE` trả `400 FEE_TYPE_NOT_PRICED`; `GET /api/v1/fee-preview` (cả service và HTTP) chỉ trả đúng 2 dòng `MANAGEMENT_FEE` và `WASTE_FEE` |
