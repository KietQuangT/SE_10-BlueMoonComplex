# Ca kiểm thử hợp đồng chung phí xe và phí import (V2-09 / D35, D37)

Tài liệu này định nghĩa bộ ca kiểm thử đối soát hợp đồng chung cho phí gửi xe (`PER_VEHICLE`) và phí tiện ích nhập file CSV (`IMPORTED`) vào kỳ thu bắt buộc (Task `V2-09`, WBS `3.1`, quyết định **D35** và **D37** trong [docs/DECISIONS.md](../../docs/DECISIONS.md)).

Phạm vi bao gồm: tính nhất quán của hợp đồng/tài liệu, danh mục 7 loại phí, ràng buộc schema hợp nhất `V12` + `V13`, công thức làm tròn và bảo toàn `/api/v1/fee-preview`, tích hợp đủ 4 phương thức phí vào vòng đời kỳ thu (`preview` → `submit` → `issue` → `cancel`), tác động sang S09/S10/S11 và tương thích giao diện/script demo. Chi tiết từng luồng xe và import nằm ở [tests/cases/v2-10-vehicles.md](v2-10-vehicles.md) và [tests/cases/v2-11-fee-imports.md](v2-11-fee-imports.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường & Cơ sở dữ liệu:**
   - Các ca kiểm thử tích hợp yêu cầu MySQL 8.4+ cô lập, đã chạy đầy đủ migration Flyway từ `V1` đến `V13` (`V12__fee_imports.sql` trước `V13__vehicles.sql` theo **D37**).
   - Tuyệt đối không chạy trên database production, DB chung hoặc database có dữ liệu cư dân thật. Không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:**
   - Các mã định danh, mã hộ (`H1`, `H2`), kỳ `<THANG_NAY>` (`YYYY-MM`), ngày `<HOM_NAY>`, `<CUOI_THANG_NAY>` dùng giờ `Asia/Ho_Chi_Minh`.
   - Tiền tệ dùng `BigDecimal`, làm tròn `HALF_UP` về VND nguyên.
   - Tuyệt đối không ghi mật khẩu thật, cookie, `<CSRF_TOKEN>` hoặc thông tin định danh cá nhân (PII, biển số xe) vào log, audit hay báo cáo.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-09-fee-contract.md](../report/v2-09-fee-contract.md).

---

## Mục lục bộ ca kiểm thử (19 ca)

- **Nhóm 1: Hợp đồng, danh mục 7 loại phí & quy tắc đơn giá** (`CON-01.1` – `CON-01.3`)
- **Nhóm 2: Ràng buộc lược đồ CSDL hợp nhất V12 & V13** (`CON-02.1` – `CON-02.3`)
- **Nhóm 3: Công thức tính phí, làm tròn & bảo toàn `/fee-preview`** (`CON-03.1` – `CON-03.3`)
- **Nhóm 4: Tích hợp đủ 4 phương thức phí vào kỳ thu & chống trôi đầu vào** (`CON-04.1` – `CON-04.4`)
- **Nhóm 5: Tác động sang S09 (Thu tiền/Hủy kỳ), S10 (Cư dân) & S11 (Báo cáo)** (`CON-05.1` – `CON-05.4`)
- **Nhóm 6: Tương thích giao diện & script demo** (`CON-06.1` – `CON-06.2`)

---

## Nhóm 1: Hợp đồng, danh mục 7 loại phí & quy tắc đơn giá

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CON-01.1` | Đối chiếu hợp đồng `D35` (`H-01`–`H-15`), `D37` và quy tắc không sửa migration `V1`–`V11` | QA / Tài liệu | `docs/DECISIONS.md` có đủ `D35` (`H-01`–`H-15`) và `D37` (đảo thứ tự V2-11 dùng `V12`, V2-10 dùng `V13`); `docs/sprint-2/TASKS.md` tick `V2-09`; không thay đổi `V1`–`V11` |
| `CON-01.2` | `GET /api/v1/fee-types` trả đủ 7 loại phí v1 + v2 kèm phương thức và đơn vị | ADMIN, ACCOUNTANT | HTTP 200; đủ 7 mã: `MANAGEMENT_FEE` (`AREA`, `m²/tháng`), `WASTE_FEE` (`PER_HOUSEHOLD`, `hộ/tháng`), `ELECTRICITY_FEE`/`WATER_FEE`/`INTERNET_FEE` (`IMPORTED`, `MONTH`), `MOTORBIKE_FEE`/`CAR_FEE` (`PER_VEHICLE`, `VEHICLE`) |
| `CON-01.3` | Quy tắc tạo đơn giá: chặn `IMPORTED`, cho phép `PER_VEHICLE` | ACCOUNTANT | `POST /api/v1/fee-rates` với `ELECTRICITY_FEE`/`WATER_FEE`/`INTERNET_FEE` trả HTTP 400 `code=FEE_TYPE_NOT_PRICED`; với `MOTORBIKE_FEE`/`CAR_FEE` trả HTTP 201 |

## Nhóm 2: Ràng buộc lược đồ CSDL hợp nhất V12 & V13

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CON-02.1` | CHECK `calculation_method` (`_v3`) trên `fee_types`, `billing_submission_items`, `invoice_lines` | (DB) | Cả 3 bảng chỉ nhận `AREA`, `PER_HOUSEHOLD`, `IMPORTED`, `PER_VEHICLE`; từ chối giá trị lạ (`UNKNOWN`); không còn ràng buộc `_v2` |
| `CON-02.2` | Bất biến `fee_rate_id` theo phương thức trên `billing_submission_items` và `invoice_lines` | (DB) | `ck_submission_item_rate_method` & `ck_invoice_line_rate_method`: bắt buộc `fee_rate_id IS NULL` khi `IMPORTED` và bắt buộc `NOT NULL` khi `AREA`, `PER_HOUSEHOLD`, `PER_VEHICLE` |
| `CON-02.3` | Chuỗi Flyway `V1`–`V13` khởi tạo sạch và khớp `hibernate.ddl-auto=validate` | Hệ thống | Toàn bộ 13 migration chạy tuần tự trên schema trống không lỗi; JPA entity validation qua |

## Nhóm 3: Công thức tính phí, làm tròn & bảo toàn `/fee-preview`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CON-03.1` | `FeeCalculator` nhân trước khi làm tròn `HALF_UP` về VND nguyên và chặn `quantity <= 0` cho `PER_VEHICLE` | Unit / Service | `PER_VEHICLE`: `2 × 70000.25 → 140001`, `3 × 70000.17 → 210001`; `quantity` là `null`, `0`, `-1` ném `IllegalArgumentException`; `AREA` & `PER_HOUSEHOLD` giữ nguyên `HALF_UP` |
| `CON-03.2` | Bảo toàn `GET /api/v1/fee-preview` chỉ trả 2 loại phí cũ (H-14) | ADMIN, ACCOUNTANT | Khi hộ đã có xe và đã import tiền điện, `/api/v1/fee-preview?householdId=&period=` chỉ trả đúng 2 dòng `MANAGEMENT_FEE` và `WASTE_FEE`, tổng không gồm xe/import |
| `CON-03.3` | Điều kiện cần đơn giá `PER_VEHICLE` theo trạng thái xe của hộ `ACTIVE` | ACCOUNTANT, ADMIN | Thiếu đơn giá `CAR_FEE` chỉ trả `409 FEE_RATE_UNAVAILABLE` khi có ít nhất 1 hộ `ACTIVE` có ô tô `ACTIVE`; hộ `INACTIVE` có xe hoặc không có xe `CAR` thì `preview`/`submit`/`issue` không bị chặn |

## Nhóm 4: Tích hợp đủ 4 phương thức phí vào kỳ thu & chống trôi đầu vào

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CON-04.1` | Vòng đời `preview` → `submit` → `issue` khi một hộ có đủ 4 phương thức phí (`AREA` + `PER_HOUSEHOLD` + `PER_VEHICLE` + `IMPORTED`) | ACCOUNTANT, ADMIN | Hóa đơn sinh đủ 4 dòng; dòng `IMPORTED` có `quantity="1"`, `unit="MONTH"`, `unitPrice=amount`, `feeRateId=null`; dòng `PER_VEHICLE` có `unit="VEHICLE"`, `areaM2=null`, `feeRateId!=null`; tổng hóa đơn khớp tổng dòng và khớp `billing_submissions.total` |
| `CON-04.2` | `BillingInputs.matches(...)` kiểm tra cả 4 chiều dữ liệu đầu vào | Unit | Đổi tập hộ/diện tích, đơn giá, tiền import dương hoặc số lượng xe đều trả `false`; chỉ khác thứ tự hoặc decimal scale (`50.00` vs `50`) vẫn trả `true` |
| `CON-04.3` | Chặn `issue` khi tiền import hoặc số lượng xe đổi sau lúc trình (`PENDING_APPROVAL`) | ADMIN | Đổi số tiền import hoặc thêm/ngừng xe khi kỳ đang `PENDING_APPROVAL` làm `POST /api/v1/billing-periods/{id}/issue` trả `409 BILLING_INPUT_CHANGED`, không tạo hóa đơn |
| `CON-04.4` | Khôi phục cả import và số xe về đúng trạng thái lúc trình cho phép `issue` thành công | ADMIN | Sau khi trả dữ liệu import và xe về đúng snapshot đã trình, `issue` trả HTTP 200 (`status="ISSUED"`) không cần trình lại |

## Nhóm 5: Tác động sang S09 (Thu tiền/Hủy kỳ), S10 (Cư dân) & S11 (Báo cáo)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CON-05.1` | API cư dân `GET /api/v1/resident/invoices/{id}` (S10) đọc đúng dòng phí mới, không lộ biển số | RESIDENT | Trả đúng dòng `PER_VEHICLE` (`unit="VEHICLE"`, `quantity` đúng số xe) và `IMPORTED` (`unit="MONTH"`), tổng/còn nợ khớp, không chứa biển số xe |
| `CON-05.2` | API nhân sự `GET /api/v1/invoices/{id}` trả đúng chi tiết hóa đơn mới, không lộ biển số | ADMIN, ACCOUNTANT | HTTP 200, đầy đủ các dòng phí mới và tổng tiền khớp; response không chứa biển số xe |
| `CON-05.3` | Báo cáo thu phí kỳ `FeeCollectionReportReadStore` (S11) tổng hợp đúng tổng phải thu gồm phí xe và import | ADMIN, ACCOUNTANT | `totals.totalDue` của báo cáo khớp `SUM(invoices.total)` của kỳ đã phát hành có hóa đơn v2 |
| `CON-05.4` | Tương tác hủy kỳ (S08/H-05) và thu tiền (S09): giữ import theo tháng và khóa hủy khi đã có phiếu thu | ADMIN, ACCOUNTANT | Kỳ `ISSUED` chưa có phiếu thu hủy được (`CANCELLED`), dữ liệu import tháng đó giữ nguyên cho kỳ thay thế; khi `receipt_count > 0` hủy kỳ bị chặn `409 PERIOD_HAS_RECEIPTS` |

## Nhóm 6: Tương thích giao diện & script demo

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CON-06.1` | Giao diện Frontend hỗ trợ trình kỳ thu có dịch vụ import và hiển thị đơn vị `VEHICLE` / `MONTH` trên hóa đơn | ACCOUNTANT, ADMIN, RESIDENT | `ApiBillingPage.tsx` có luồng import/`not-collected` để trình kỳ thành công trên backend V12+; `ResidentBillingHistory.tsx` hiển thị đúng đơn vị `xe`/`tháng` thay vì gắn cứng `m²` |
| `CON-06.2` | Bộ test script demo `tests/scripts/test-seed-demo.mjs` tương thích luồng `not-collected` của `scripts/seed-demo.mjs` | QA / Script | `node --test tests/scripts/test-seed-demo.mjs` chạy đạt 100% sau khi cập nhật `scripts/seed-demo.mjs` theo V2-11/V2-10 |
