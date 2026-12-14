# Ca kiểm thử công khai quỹ theo tháng (V2-51 / WBS 3.3.1.1)

- **Tác vụ:** `V2-51` — Công khai quỹ theo tháng cho cư dân
- **Quyết định & Đặc tả:** **D52**, **D54** trong [docs/DECISIONS.md](../../docs/DECISIONS.md), yêu cầu `FR-FND-006`–`FR-FND-009` trong [docs/SRS.md](../../docs/SRS.md), `V24__fund_publications.sql`
- **Bằng chứng nguồn đối chiếu:** [FundPublicationIT.java](../../backend/src/test/java/vn/edu/se10/bluemoon/fund/FundPublicationIT.java) (`qa01`–`qa20`), [docs/sprint-2/TASKS.md](../../docs/sprint-2/TASKS.md)
- **Kiến trúc & Quy chuẩn:** [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), [tests/README.md](../README.md), [docs/VALIDATION.md](../../docs/VALIDATION.md)

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V24__fund_publications.sql`. Không chạy trên DB dùng chung hay dữ liệu thật.
2. **Lưu ý vận hành & Bảo mật:** Mô tả khoản chi là chữ tự do và mọi cư dân đều đọc được trong báo cáo tháng đã công bố (`ADMIN` phải rà soát trước khi công bố, ẩn sau không thu hồi được nội dung đã đọc). Không ghi chữ tự do vào `audit_log` hay log ứng dụng; dùng `<CSRF_TOKEN>` cho các thao tác ghi.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-51-fund-publications.md](../report/v2-51-fund-publications.md).

---

## Mục lục bộ ca kiểm thử (17 ca)

- **Nhóm 1: Nâng cấp `V23→V24`, phân quyền/CSRF & trạng thái hộ/tài khoản** (`FNP-01.1` – `FNP-01.3`)
- **Nhóm 2: Công thức số dư, khóa tháng sau công bố & điều kiện công bố** (`FNP-02.1` – `FNP-02.5`)
- **Nhóm 3: API cư dân, định dạng JSON, danh sách kỳ nhân viên & ẩn/công bố lại** (`FNP-03.1` – `FNP-03.4`)
- **Nhóm 4: Đồng thời dưới khóa dòng quỹ `FOR UPDATE` & an toàn rollback audit** (`FNP-04.1` – `FNP-04.3`)
- **Nhóm 5: Rà soát tách biệt nguồn thu phí & giao diện công khai quỹ** (`FNP-05.1` – `FNP-05.2`)

---

## Nhóm 1: Nâng cấp `V23→V24`, phân quyền/CSRF & trạng thái hộ/tài khoản

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FNP-01.1` | Nâng cấp schema từ `V23` có dữ liệu quỹ/khoản lên `V24` và ràng buộc bảng `fund_publications` (`qa18`) | CSDL | Giữ nguyên `users`, `funds`, `fund_entries`; bảng `fund_publications` trống, ràng buộc `PRIMARY` (`1062`), `ck_fund_publication_month`, `ck_fund_publication_hidden` (`3819`) hoạt động |
| `FNP-01.2` | Phân quyền và CSRF trên 5 endpoint công khai/ẩn/đọc quỹ (`qa12`) | ANON, RESIDENT, ACCOUNTANT, ADMIN | `401` khi ANON; chỉ `ADMIN` công bố/ẩn (`ACCOUNTANT`/`RESIDENT` `403`); `ADMIN`+`ACCOUNTANT` đọc `/publications`; chỉ `RESIDENT` đọc `/resident/funds*`; thiếu CSRF trả `403` |
| `FNP-01.3` | Quyền xem của cư dân theo trạng thái hộ (`INACTIVE`) và trạng thái tài khoản (`INACTIVE`) (`qa11`) | RESIDENT | Cư dân thuộc hộ `INACTIVE` vẫn xem được `/api/v1/resident/funds` và báo cáo tháng (`200`); tài khoản `INACTIVE` bị từ chối `401` |

## Nhóm 2: Công thức số dư, khóa tháng sau công bố & điều kiện công bố

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FNP-02.1` | Công thức `closingBalance = openingBalance + totalIncome - totalExpense` qua các tháng (`qa01`) | ADMIN, RESIDENT | Tháng đầu tính từ `openingBalance` quỹ, tháng sau lấy `closingBalance` tháng trước làm đầu kỳ; bỏ qua khoản `REJECTED`/`CANCELLED`; tháng âm đặt `negative=true`; thu=chi đặt `"0"` |
| `FNP-02.2` | Tháng không phát sinh giao dịch & cộng số tiền 18–19 chữ số không mất độ chính xác (`qa02`) | ADMIN | Cộng hai khoản `999999999999999999` cho `"1999999999999999998"`; tháng sau giữ nguyên đầu/cuối kỳ và `expenses=[]` |
| `FNP-02.3` | Công bố khóa tháng trong `funds.locked_through` và bất biến số liệu tháng đã công bố (`qa03`) | ADMIN, ACCOUNTANT, RESIDENT | Công bố tháng `M` cập nhật `locked_through = cuối tháng M`, chặn thêm khoản hoặc hủy khoản thuộc tháng `<= M` (`409 FUND_MONTH_LOCKED`); giao dịch tháng sau không làm đổi báo cáo `M` |
| `FNP-02.4` | Chặn khi còn khoản `PENDING` và điều kiện trạng thái quỹ (`PENDING`/`REJECTED`/`STOPPED`) (`qa04`, `qa06`) | ADMIN, RESIDENT | Còn khoản `PENDING` ở `<= M` trả `409 FUND_HAS_PENDING_ENTRIES`; quỹ chưa duyệt/từ chối → `409 FUND_NOT_APPROVED`; quỹ `STOPPED` → `409 FUND_STOPPED` (mở lại mới công bố được, ngừng sau vẫn cho cư dân xem tháng đã công bố) |
| `FNP-02.5` | Ranh giới cuối tháng theo giờ Việt Nam `UTC+7`, nhảy cóc/trùng kỳ & validate đầu vào (`qa05`, `qa07`, `qa08`) | ADMIN | Trước `startDate` → `409 FUND_MONTH_BEFORE_START`; `2026-11-30T16:59:59Z` (chưa hết `30/11` VN) → `409 FUND_MONTH_NOT_ENDED`, từ `17:00:00Z` đạt `201`; công bố lại kỳ đang hiện → `409 FUND_MONTH_PUBLISHED`; công bố tháng `10` sau `11` vẫn giữ `locked_through=2026-11-30`; JSON/type/tháng sai/16.385B → `400 VALIDATION`; quỹ lạ → `404 FUND_NOT_FOUND` |

## Nhóm 3: API cư dân, định dạng JSON, danh sách kỳ nhân viên & ẩn/công bố lại

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FNP-03.1` | Cư dân chỉ thấy quỹ/tháng đang công bố; ẩn đồng nhất `404 FUND_REPORT_NOT_FOUND` & tham số lỗi (`qa09`) | RESIDENT, ADMIN | `/resident/funds` chỉ liệt kê quỹ và tháng đang công bố; tháng chưa công bố/quỹ khác/id lạ trả cùng một khung lỗi `404 FUND_REPORT_NOT_FOUND` không lộ tên quỹ ẩn; tháng/tham số sai trả `400 INVALID_FILTER` |
| `FNP-03.2` | Đủ khóa JSON, sắp xếp khoản chi, tiền dạng chuỗi, bỏ trường nội bộ & `Cache-Control: no-store` (`qa10`) | RESIDENT, ACCOUNTANT | Báo cáo có đủ 10 khóa, `expenses` đủ 4 khóa sắp theo ngày giảm dần rồi id giảm dần, `amount` là String; không lộ `voucherNo`, `lateReason`, khoản thu; mọi response mang `Cache-Control: no-store` |
| `FNP-03.3` | Danh sách kỳ công bố phía nhân viên (`ADMIN`/`ACCOUNTANT`) sắp giảm dần & 4 khóa (`qa13`) | ADMIN, ACCOUNTANT | Trả danh sách kỳ theo `month` giảm dần với 4 khóa (`month`, `publishedAt`, `hiddenAt`, `hiddenReason`); quỹ lạ trả `404 FUND_NOT_FOUND` |
| `FNP-03.4` | Ẩn (`hide`), giữ khóa `locked_through`, công bố lại & validate tham số ẩn (`qa19`, `qa20`) | ADMIN, RESIDENT, ACCOUNTANT | Ẩn trả 4 khóa kèm `hiddenReason`, xóa khỏi view cư dân nhưng giữ `locked_through`; ẩn lại → `409 FUND_MONTH_HIDDEN`; công bố lại cập nhật `publishedAt` mới và hiển thị lại; thiếu/trống/`256` lý do → `400 VALIDATION`; tháng sai → `400 INVALID_FILTER`; kỳ chưa công bố → `404 FUND_REPORT_NOT_FOUND`; quỹ `STOPPED` vẫn ẩn được nhưng không công bố lại được (`409 FUND_STOPPED`) |

## Nhóm 4: Đồng thời dưới khóa dòng quỹ `FOR UPDATE` & an toàn rollback audit

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FNP-04.1` | Công bố chờ khóa dòng quỹ `FOR UPDATE` khi `ADMIN` khác đang duyệt khoản `PENDING` (`qa15`) | ADMIN | Luồng công bố đợi giao dịch duyệt khoản commit rồi tính đúng khoản vừa duyệt vào `totalExpense` (`201`) |
| `FNP-04.2` | Công bố chờ khóa `STOP` quỹ & đua song song công bố/duyệt/tạo khoản/cùng kỳ/khác kỳ/ẩn (5 vòng) (`qa16`, `qa17`) | ADMIN, ACCOUNTANT | Công bố đợi `STOP` commit nhận `409 FUND_STOPPED`; hai request cùng tháng chỉ 1 thành công + 1 `409`; công bố 2 tháng khác nhau thành công và giữ `locked_through` ở tháng lớn hơn |
| `FNP-04.3` | Lỗi ghi `AuditService` khi công bố hoặc ẩn rollback toàn bộ giao dịch & không rò rỉ `hiddenReason` (`qa14`, `qa19`) | ADMIN | Lỗi audit ở `publish`/`hide` trả `500`, không cập nhật `fund_publications` hay `locked_through`; không có chữ tự do xuất hiện trong `audit_log` |

## Nhóm 5: Rà soát tách biệt nguồn thu phí & giao diện công khai quỹ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FNP-05.1` | Xác nhận số liệu công khai quỹ không suy từ tiền thu phí hóa đơn (chỉ lấy từ `funds`, `fund_entries`, `fund_publications`) | Kiểm tĩnh / Kỹ thuật | Truy vấn SQL của phân hệ công khai quỹ chỉ đọc 3 bảng sổ quỹ, hoàn toàn độc lập với `invoices`/`payments` |
| `FNP-05.2` | Giao diện `ADMIN` chọn quỹ/tháng công bố/ẩn & giao diện `RESIDENT` xem báo cáo công khai hàng tháng | ADMIN, RESIDENT | ADMIN công bố, ẩn, công bố lại; kế toán chỉ đọc; cư dân chỉ thấy tháng đang công bố, chỉ tổng thu và khoản chi |
