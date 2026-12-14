# Ca kiểm thử sổ thu chi quỹ (V2-52 / Ngoài WBS)

- **Tác vụ:** `V2-52` — Sổ thu chi quỹ: tạo và duyệt quỹ, số dư đầu, ghi và duyệt khoản thu/chi
- **Quyết định & Đặc tả:** **D52**, **D53** trong [docs/DECISIONS.md](../../docs/DECISIONS.md), yêu cầu `FR-FND-001`–`FR-FND-005` trong [docs/SRS.md](../../docs/SRS.md), `V23__fund_ledger.sql`
- **Bằng chứng nguồn đối chiếu:** [FundIT.java](../../backend/src/test/java/vn/edu/se10/bluemoon/fund/FundIT.java) (`qa01`–`qa22`), [docs/sprint-2/TASKS.md](../../docs/sprint-2/TASKS.md)
- **Kiến trúc & Quy chuẩn:** [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), [tests/README.md](../README.md), [docs/VALIDATION.md](../../docs/VALIDATION.md)

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V23__fund_ledger.sql` trở lên. Không chạy trên DB dùng chung hay dữ liệu thật.
2. **Dữ liệu giả lập & Bảo mật:** Tên quỹ, loại chi phí, số chứng từ, mô tả, lý do nhập bù/từ chối/hủy là chữ tự do (có thể chứa PII); tuyệt đối không ghi vào `audit_log` hay application log, và UI phải escape khi hiển thị. Dùng `<CSRF_TOKEN>` cho các thao tác ghi.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-52-fund-ledger.md](../report/v2-52-fund-ledger.md).

---

## Mục lục bộ ca kiểm thử (18 ca)

- **Nhóm 1: Schema `V23`, nâng cấp `V22→V23`+ & phân quyền/CSRF/đường dẫn mã hóa** (`FND-01.1` – `FND-01.3`)
- **Nhóm 2: Vòng đời quỹ (`CREATE`, `APPROVE`, `REJECT`, `STOP`, `REOPEN`)** (`FND-02.1` – `FND-02.4`)
- **Nhóm 3: Ghi, kiểm duyệt, tính số dư `BigDecimal`, sửa/xóa & từ chối/hủy khoản thu/chi** (`FND-03.1` – `FND-03.5`)
- **Nhóm 4: Đồng thời, khóa tháng `locked_through`, lọc ngày VN, rollback & an toàn `audit_log`** (`FND-04.1` – `FND-04.5`)
- **Nhóm 5: Giao diện sổ thu chi quỹ** (`FND-05.1`)

---

## Nhóm 1: Schema `V23`, nâng cấp `V22→V23`+ & phân quyền/CSRF/đường dẫn mã hóa

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FND-01.1` | Ràng buộc CSDL bảng `funds` và `fund_entries` (`V23`) (`qa17`) | CSDL | Kiểm chứng `uq_fund_active_name` (`1062`), `ck_fund_opening`, `ck_fund_status`, `ck_entry_amount`, `ck_entry_category`, `ck_entry_reason`, `ck_entry_decision`, `ck_entry_cancel` (`3819`) và `fk_entry_fund` (`1452`) |
| `FND-01.2` | Nâng cấp schema từ `V22` có dữ liệu hộ/người/dụng cụ lên bản mới nhất (`qa18`) | CSDL | Bảo toàn 100% bảng `households`, `users`, `equipment`, `equipment_bookings`; tạo sạch `funds` & `fund_entries` và chèn được dữ liệu quỹ/khoản mới |
| `FND-01.3` | Phân quyền, CSRF & chống vượt quyền đường dẫn mã hóa (`/api/v1/%66unds`) trên cả 13 endpoint (`qa15`) | ANON, RESIDENT, ACCOUNTANT, ADMIN | `401` khi ANON; `403` cho `RESIDENT`, sai vai (`ACCOUNTANT` vs `ADMIN`) hoặc thiếu CSRF; `/api/v1/%66unds` vẫn trả `403` cho cư dân và không ghi DB hay lộ dữ liệu |

## Nhóm 2: Vòng đời quỹ (`CREATE`, `APPROVE`, `REJECT`, `STOP`, `REOPEN`)

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FND-02.1` | Tạo quỹ hợp lệ, cắt trắng tên, chống trùng tên không phân biệt hoa/thường nhưng phân biệt dấu (`qa01`) | ACCOUNTANT | `201 Created`, 10 khóa JSON (`balance=null`, `negative=false`, `status=PENDING`); trùng tên khác hoa/thường trả `409 FUND_NAME_EXISTS`; khác dấu/emoji 100 ký tự đạt `201`; ghi `audit_log` `FUND_CREATED` chỉ có `amount` |
| `FND-02.2` | Từ chối tạo quỹ sai định dạng số, ngày, tên, khóa lạ, `Content-Type` sai & trần 16 KB (`qa02`) | ACCOUNTANT | Âm/thập phân/khoa học/`007`/19 chữ số, ngày tương lai/sai format, tên rỗng/`101` ký tự, số JSON thay vì chuỗi, khóa lạ, `text/plain`, body 16.385 byte → `400 VALIDATION` (nhận 18 chữ số `"999999999999999999"`) |
| `FND-02.3` | `ADMIN` duyệt/từ chối quỹ & chặn ghi khoản vào quỹ chưa duyệt/bị từ chối (`qa03`) | ADMIN, ACCOUNTANT | Duyệt chuyển `APPROVED`, `balance=openingBalance`; duyệt lại trả `409 FUND_NOT_PENDING`; từ chối bắt buộc `reason` (`1–255`), chuyển `REJECTED`, giải phóng tên cho phép tạo quỹ mới cùng tên; ghi khoản vào `PENDING`/`REJECTED` → `409 FUND_NOT_APPROVED`; id lạ → `404 FUND_NOT_FOUND` |
| `FND-02.4` | `ADMIN` ngừng (`STOP`) & mở lại (`REOPEN`) quỹ cùng đua đồng thời với duyệt khoản (`qa19`, `qa20`) | ADMIN, ACCOUNTANT | Ngừng chuyển `STOPPED` giữ số dư, chặn tạo/sửa/duyệt/hủy khoản (`409 FUND_STOPPED`), giữ nguyên khóa tên, vẫn cho xóa/từ chối khoản `PENDING`; mở lại chuyển `APPROVED`; luồng duyệt khoản đang đợi khóa `FOR UPDATE` của `STOP` nhận `409 FUND_STOPPED` |

## Nhóm 3: Ghi, kiểm duyệt, tính số dư `BigDecimal`, sửa/xóa & từ chối/hủy khoản thu/chi

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FND-03.1` | Tạo khoản thu (`INCOME`) & chi (`EXPENSE`) hợp lệ trên quỹ đã duyệt (`qa04`) | ACCOUNTANT | `201 Created`, 15 khóa JSON (`status=PENDING`, `version=0`), không đổi số dư quỹ khi chưa duyệt; `INCOME` trả `category=null`; ghi `audit_log` `FUND_ENTRY_CREATED` chỉ gồm `fundId`, `type`, `amount`, `entryDate` |
| `FND-03.2` | Validate khoản thu/chi (`amount`, `category`, `entryDate`, `lateReason`, giới hạn ký tự) (`qa05`) | ACCOUNTANT | Số `<=0`/19 chữ số/JSON number, `EXPENSE` thiếu `category`, `INCOME` có `category`, ngày tương lai/rỗng → `400 VALIDATION`; trước `startDate` → `409 FUND_ENTRY_BEFORE_START`; ngày quá khứ thiếu `lateReason` → `400 LATE_REASON_REQUIRED` (kể cả khi `PUT` sang ngày cũ hơn) |
| `FND-03.3` | Tính số dư `BigDecimal` tới 19 chữ số & cảnh báo quỹ âm (`negative=true`) (`qa06`) | ADMIN, ACCOUNTANT | `balance = openingBalance + approved INCOME - approved EXPENSE` (bỏ qua `PENDING`, `REJECTED`, `CANCELLED`); chi vượt tồn đặt `negative=true` vẫn hợp lệ; cộng hai khoản `999999999999999999` cho `"1999999999999999998"` |
| `FND-03.4` | Sửa (`PUT`), xóa (`DELETE`) khoản `PENDING` & kiểm tra khóa lạc quan `version` (`qa07`, `qa08`) | ACCOUNTANT, ADMIN | Sửa tăng `version` lên `1`, xóa `PENDING` trả `204` & ghi `FUND_ENTRY_DELETED`; sửa/xóa khoản khác `PENDING` → `409 FUND_ENTRY_NOT_PENDING`; duyệt/từ chối sai `version` → `409 FUND_ENTRY_CHANGED`; id lạ → `404 FUND_ENTRY_NOT_FOUND` |
| `FND-03.5` | `ADMIN` từ chối khoản `PENDING` & hủy khoản `APPROVED` bắt buộc kèm `reason` (`qa09`) | ADMIN | Từ chối `PENDING` chuyển `REJECTED` (`decidedAt != null`), `reason` `1–255` (trống/256 → `400 VALIDATION`); hủy `APPROVED` chuyển `CANCELLED` (`cancelledAt != null`), hoàn trả số dư và không lọt chữ tự do vào `audit_log` |

## Nhóm 4: Đồng thời, khóa tháng `locked_through`, lọc ngày VN, rollback & an toàn `audit_log`

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FND-04.1` | Đua đồng thời 2 `ADMIN` (5 vòng) & cập nhật có điều kiện dưới khóa DB (`qa10`, `qa11`) | ADMIN, ACCOUNTANT | Đua `approve`/`approve`, `cancel`/`cancel`, `approve`/`reject`, `fund approve`/`approve`: đúng 1 `200` + 1 `409`, audit +1; 6 kịch bản sửa DB ngoài dưới khóa `FOR UPDATE` trả `409` đúng mã và không ghi audit |
| `FND-04.2` | Khóa tháng `locked_through` & chờ khóa dòng quỹ khi công bố (`V2-51`) (`qa12`, `qa13`) | ACCOUNTANT, ADMIN | Tháng `<= locked_through` chặn tạo/sửa/duyệt/hủy (`409 FUND_MONTH_LOCKED`), vẫn cho xóa/từ chối `PENDING`; `STOP`/`REOPEN` giữ `locked_through`; luồng duyệt khoản đợi khóa `FOR UPDATE` của công bố nhận `409 FUND_MONTH_LOCKED` |
| `FND-04.3` | Đọc danh sách quỹ/khoản (`no-store`, lọc `month`/`status`, phân trang) & mốc ngày VN `UTC+7` (`qa14`, `qa21`) | ACCOUNTANT, ADMIN | `Cache-Control: no-store`, lọc & phân trang chính xác, tham số sai → `400 INVALID_FILTER`; tại `2026-12-12T18:00:00Z` (`01:00` ngày `13/12` giờ VN) `2026-12-13` là hôm nay hợp lệ, `2026-12-12` yêu cầu `LATE_REASON_REQUIRED` |
| `FND-04.4` | Lỗi ghi `AuditService` rollback 100% ở cả 11 thao tác ghi quỹ và khoản (`qa16`) | ACCOUNTANT, ADMIN | Mọi thao tác (`FUND_*`, `FUND_ENTRY_*`) trả `500` và snapshot DB (`funds`, `fund_entries`, `audit_log`) trước/sau giữ nguyên |
| `FND-04.5` | Kiểm tra đầy đủ 14 dòng `audit_log` và không rò rỉ bất kỳ chữ tự do nào (`qa22`) | ACCOUNTANT, ADMIN | Đối chiếu đủ `actor_user_id`, `entity_type`, `entity_id`, `changes` của 14 sự kiện; không có tên quỹ, loại chi, chứng từ, mô tả, lý do xuất hiện trong `audit_log` |

## Nhóm 5: Giao diện sổ thu chi quỹ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FND-05.1` | Giao diện sổ thu chi quỹ cho `ACCOUNTANT` & `ADMIN` (`v2-52-fund-*.test.tsx`, E2E) | ACCOUNTANT, ADMIN | Nút theo vai và trạng thái; cư dân không vào được; chữ tự do (có thể chứa PII) hiển thị dạng chữ, lộ ký tự đảo chiều, có cảnh báo có thể công khai; tiền giữ nguyên chuỗi; số dư chưa có không hiện `0 đ`; lỗi ghi không rõ kết quả thì không tự gửi lại |
