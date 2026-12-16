# Ca kiểm thử đăng ký khách thăm (V2-40 / WBS 3.2.1.3)

Tài liệu này định nghĩa bộ ca kiểm thử cho tính năng cư dân đăng ký khách thăm, xem danh sách khách thăm theo hộ/`ADMIN` và dọn dữ liệu quá 30 ngày (Task `V2-40`, WBS `3.2.1.3`, `PBI-009`, `US-014`).

Quy tắc nghiệp vụ tuân thủ quyết định **D50** trong [docs/DECISIONS.md](../../docs/DECISIONS.md), yêu cầu `FR-VIS-001`–`FR-VIS-005` trong [docs/SRS.md](../../docs/SRS.md) và `V21__visitors.sql`:
- `RESIDENT` có hộ `ACTIVE` đăng ký qua `POST /api/v1/resident/visitors` (`visitorName` bắt buộc 1–100 Unicode code points sau khi cắt trắng, `visitAt` ISO-8601 có offset từ `00:00` hôm nay giờ `Asia/Ho_Chi_Minh` tới `+30 ngày`, `plate` tùy chọn chuẩn hóa **D38**; trần body JSON `16.384` byte; không idempotency, không sửa/hủy, không thu CCCD/SĐT/ghi chú).
- Trần tối đa `10` lượt đăng ký mỗi hộ cho cùng một ngày đến theo giờ Việt Nam (`409 VISITOR_LIMIT_EXCEEDED`, kiểm dưới khóa `households`); hộ `INACTIVE` bị `409 HOUSEHOLD_INACTIVE` khi đăng ký mới nhưng vẫn xem được danh sách cũ.
- Cư dân cùng hộ xem `GET /api/v1/resident/visitors`; `ADMIN` xem mọi hộ qua `GET /api/v1/visitors` và xóa hẳn bản ghi quá hạn qua `POST /api/v1/visitors/purge` (mọi API đọc ẩn `visit_at <= now - 30 ngày`, không xóa `feedback`/`notifications`); `ACCOUNTANT` bị `403`. Tên khách và biển số không vào log, `audit_log` hay body lỗi.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V21__visitors.sql` trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng `<CSRF_TOKEN>`, giờ mẫu `+07:00`, biển số mẫu (`51a-123.45` → `51A12345`). Tuyệt đối không đưa tên khách thật hay biển số thật vào log/audit/báo cáo.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-40-visitors.md](../report/v2-40-visitors.md).

---

## Mục lục bộ ca kiểm thử (22 ca)

- **Nhóm 1: Schema V21, nâng cấp V20→V21+ & phân quyền/đường dẫn mã hóa** (`VIS-01.1` – `VIS-01.4`)
- **Nhóm 2: Đăng ký hợp lệ, kiểm duyệt đầu vào, Unicode & giới hạn thời gian** (`VIS-02.1` – `VIS-02.4`)
- **Nhóm 3: Trần 10 lượt/ngày, khóa hộ `INACTIVE` & không khóa idempotency/biển** (`VIS-03.1` – `VIS-03.4`)
- **Nhóm 4: Danh sách, phân trang, ẩn/dọn 30 ngày, audit & bảo mật PII** (`VIS-04.1` – `VIS-04.4`)
- **Nhóm 5: Giao diện khách thăm & kiểm thử điện thoại thật (`V2-40 UI`)** (`VIS-05.1` – `VIS-05.6`, dẫn chiếu [`v2-40-visitor-phone-checklist.md`](v2-40-visitor-phone-checklist.md))

---

## Nhóm 1: Schema V21, nâng cấp V20→V21+ & phân quyền/đường dẫn mã hóa

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VIS-01.1` | Ràng buộc schema `visitors` (`V21`), collation `utf8mb4_0900_as_cs` & version Flyway (`qa16`, `qa19`) | CSDL | Kiểm chứng cột/kiểu/nullable, collation `plate`, `ck_visitor_name` (3819), quá 100 ký tự (1406), `fk_visitor_household`/`fk_visitor_creator` (1452), cho phép trùng biển giữa 2 dòng |
| `VIS-01.2` | Nâng cấp schema từ `V20` có dữ liệu `feedback` & `notifications` lên bản mới nhất (`qa17`) | CSDL | Giữ nguyên bản ghi `V20`, bảng `visitors` tạo sạch và chèn được dòng mới |
| `VIS-01.3` | Phân quyền, CSRF và thiếu hộ (`HOUSEHOLD_REQUIRED`) trên 4 endpoint (`qa10`, `qa20`) | ANON, ACCOUNTANT, RESIDENT, ADMIN | `401` khi ANON; `403` cho `ACCOUNTANT`, `ADMIN` ghi hoặc thiếu CSRF; cư dân `householdId=null` nhận `403 HOUSEHOLD_REQUIRED` cả ở `POST` lẫn `GET`; không rò rỉ dữ liệu & không ghi DB |
| `VIS-01.4` | Chống vượt quyền qua đường dẫn mã hóa (`/api/v1/%72esident/visitors`, `%76isitors`) (`qa12`) | RESIDENT, ADMIN | `/api/v1/%72esident/visitors` trả đúng phạm vi hộ mình như `/resident/visitors`; `/api/v1/%76isitors` chặn cư dân `403` và không lộ dữ liệu hộ khác |

## Nhóm 2: Đăng ký hợp lệ, kiểm duyệt đầu vào, Unicode & giới hạn thời gian

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VIS-02.1` | Đăng ký hợp lệ có biển số & không có biển số (`qa01`, `qa02`) | RESIDENT | Trả `201 Created`, 6 trường đúng chuẩn (`householdCode`, cắt trắng `visitorName`, chuẩn hóa `plate` hoặc `null`, UTC ISO `visitAt`), ghi audit `VISITOR_REGISTERED` chỉ gồm `householdId` |
| `VIS-02.2` | Từ chối đầu vào sai, khóa JSON lạ, sai `Content-Type` & trần body `16.384` byte (`qa03`, `qa23`) | RESIDENT | Tên/ngày/biển sai, khóa lạ (`householdId`/`status`), mảng `[]`/rỗng, `text/plain`, body 16.385 byte (chấp nhận 16.384 byte) trả `400 VALIDATION` và không lặp lại giá trị lỗi hay ghi DB |
| `VIS-02.3` | Độ dài tên khách tính theo Unicode code points (`100` emoji `😀` vs `101`) (`qa04`) | RESIDENT | `100` emoji đạt (`201`, `CHAR_LENGTH=100`); `101` emoji trả `400 VALIDATION`; chuỗi `100` ký tự kèm khoảng trắng thừa đầu/cuối vẫn đạt sau cắt trắng |
| `VIS-02.4` | Cửa sổ `visitAt` từ `00:00` hôm nay giờ VN tới `+30 ngày` chính xác tới giây (`qa05`) | RESIDENT | `00:00:00+07:00` hôm nay và `+30 ngày` đạt `201`; trước 1 giây (`23:59:59+07:00` hôm qua) và sau `+30 ngày + 1s` trả `400 VALIDATION` |

## Nhóm 3: Trần 10 lượt/ngày, khóa hộ `INACTIVE` & không khóa idempotency/biển

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VIS-03.1` | Trần `10` đăng ký mỗi hộ mỗi ngày theo lịch Việt Nam (`qa06`) | RESIDENT | Từ 9 dòng trước đó, lượt 10 đạt `201`, lượt 11 trả `409 VISITOR_LIMIT_EXCEEDED`; sang `00:00` ngày VN kế tiếp hoặc hộ khác vẫn đạt `201`; kiểm làm tròn microsecond sát `23:59:59.999999+07:00` |
| `VIS-03.2` | Hai cư dân cùng hộ đăng ký đồng thời chạm ngưỡng 10 (5 vòng) (`qa07`) | RESIDENT | Mỗi vòng đúng 1 luồng `201` và 1 luồng `409 VISITOR_LIMIT_EXCEEDED`, tổng bản ghi giữ đúng `10` |
| `VIS-03.3` | Hộ `INACTIVE` (kể cả vừa đổi trạng thái dưới khóa dòng `FOR UPDATE`) bị `409`, vẫn xem cũ (`qa08`, `qa09`) | RESIDENT | Hộ `INACTIVE` bị `409 HOUSEHOLD_INACTIVE` khi đăng ký (validate `400` vẫn kiểm trước nếu body sai) và vẫn `GET` xem dòng cũ (`200`); luồng đăng ký đồng thời chờ khóa hộ rồi thấy `INACTIVE` trả `409` |
| `VIS-03.4` | Gửi trùng `Idempotency-Key`/payload vẫn tạo bản ghi mới và biển không bị chặn trùng (`qa18`) | RESIDENT | Hai lần gửi cùng key/payload trả 2 `id` khác nhau (`201`); biển số đã đăng ký ở `vehicles` của hộ khác vẫn đăng ký khách thăm được |

## Nhóm 4: Danh sách, phân trang, ẩn/dọn 30 ngày, audit & bảo mật PII

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VIS-04.1` | Danh sách cư dân & `ADMIN`: gộp cùng hộ, cách ly hộ khác, `no-store`, lọc tham số & phân trang chuẩn (`qa11`, `qa12`, `qa22`) | RESIDENT, ADMIN | Hai cư dân cùng hộ xem chung dữ liệu sắp `visitAt DESC, id DESC`, `Cache-Control: no-store`; hộ khác không thấy dữ liệu; tham số lạ/ngoài biên trả `400 INVALID_FILTER`; trang lớn hơn tổng số không tràn `page`/`size`/`offset` |
| `VIS-04.2` | Ẩn tự động sau 30 ngày cho cả cư dân & `ADMIN`; `POST /purge` xóa đúng mốc và tách biệt bảng khác (`qa15`, `qa21`) | ADMIN, RESIDENT | Đọc ẩn `visit_at <= now - 30d`; `purge` xóa đúng `<= cutoff` (trả `{"deleted": 2}`, lần 2 trả `{"deleted": 0}`), giữ bản `cutoff + 1s` & không chạm `feedback`/`notifications`, kiểm phân giải nanosecond |
| `VIS-04.3` | Rollback khi lỗi ghi audit `VISITOR_REGISTERED` và `VISITOR_PURGED` (`qa14`) | Hệ thống / ADMIN | Lỗi `AuditService` trả `500` và hoàn tác nguyên trạng bảng `visitors` cho cả đăng ký lẫn `purge` |
| `VIS-04.4` | Không rò rỉ tên khách, biển số ra log, `audit_log` hay phản hồi lỗi (`qa13`) | Hệ thống | Giá trị tên khách & biển không xuất hiện trong console log (`CapturedOutput`), bảng `audit_log` hay body `400`/`409`; audit chỉ ghi whitelist `householdId` / `deleted` |

## Nhóm 5: Giao diện khách thăm & kiểm thử trên điện thoại (`V2-40 UI`)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VIS-05.1` | Lớp API, chuẩn hóa/validate giờ Việt Nam & bản nháp theo tài khoản/hộ (`visitors-api.test.ts`, `visitor-validation.test.tsx`, `visitors-draft.test.tsx`) | RESIDENT, ADMIN | Gửi đúng 3 trường `POST /resident/visitors` (bỏ `plate` khi trống, không `Idempotency-Key`), `POST /visitors/purge` không body; kiểm actor/hộ trước khi ghi & khi thử lại CSRF đúng 1 lần; khớp ranh giới `00:00` hôm nay đến `+30 ngày` giờ VN; cách ly & xóa sạch bản nháp khi đăng xuất/đổi tài khoản/đổi mode |
| `VIS-05.2` | Route guard 3 vai trò, menu điều hướng, 4 tab đáy cư dân, lối tắt `Hộ gia đình của tôi` & chế độ `demo` (`visitors-routes.test.tsx`) | RESIDENT, ADMIN, ACCOUNTANT | Chặn `ACCOUNTANT` mọi màn khách thăm, tách quyền `/resident/visitors*` và `/admin/visitors`; không thêm trang chi tiết; giữ đúng 4 tab đáy cư dân (sáng mục `Hộ của tôi`); hiện lối tắt `Khách thăm` ở mode API và báo chỉ dùng mode API ở mode `demo` |
| `VIS-05.3` | Màn hình danh sách & form `RESIDENT`: phân trang, hộ `INACTIVE`/chưa gắn hộ, trần 10 lượt, chống gửi đôi & escape HTML/ký tự ẩn (**D50**) (`v2-40-visitors.test.tsx`) | RESIDENT | Tải trang 0 (20 dòng, hiển thị `a–b / tổng`), tự lùi trang cuối hợp lệ, bỏ response trễ/sau unmount; khóa đăng ký khi thiếu hộ hoặc `INACTIVE`; hiển thị an toàn HTML/chữ dài 100 ký tự, cảnh báo `[U+202E]` và ký tự ẩn (soft hyphen, Hangul filler, tag chars); nhấn liên tiếp chỉ gửi 1 request |
| `VIS-05.4` | Xử lý hết phiên `401` (gồm `UI-11` bỏ qua 401 muộn) & kết quả bất định không tự gửi lại (`v2-40-visitors.test.tsx`) | RESIDENT | `401` giữ bản nháp về luồng đăng nhập lại cùng tài khoản; `401` muộn sau khi rời màn hình/đổi tài khoản không làm rớt phiên mới (`UI-11`); mất phản hồi hoặc 5xx giữ nguyên bản nháp, khóa gửi trùng, `Kiểm tra danh sách` không tự gửi, `Vẫn đăng ký lại` hỏi xác nhận rõ ràng |
| `VIS-05.5` | Sổ đăng ký `ADMIN` & xác nhận dọn dữ liệu quá 30 ngày (`v2-40-visitors.test.tsx`) | ADMIN | Tra cứu mọi hộ kèm mã hộ, giữ thứ tự & phân trang máy chủ; bấm `Dọn dữ liệu cũ` mở hộp thoại xác nhận (focus ở `Quay lại`), hiển thị đúng số lượt xóa do máy chủ trả và tải lại danh sách; lỗi mạng/sai định dạng giữ bất định không tự dọn lại hay bịa số |
| `VIS-05.6` | Kiểm thử 18 bước giao diện & thao tác thực tế trên điện thoại thật theo [`v2-40-visitor-phone-checklist.md`](v2-40-visitor-phone-checklist.md) | RESIDENT, ADMIN | Hoàn tất 18 bước trên thiết bị thật (cùng model/OS/trình duyệt/mạng/giới hạn proxy) xác nhận bộ chọn ngày/giờ gốc, nút nổi không bị tab đáy che, hiển thị tên `[U+202E]` & `Dọn dữ liệu cũ` |
