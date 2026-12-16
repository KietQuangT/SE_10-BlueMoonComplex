# Ca kiểm thử mượn dụng cụ dùng chung (V2-41 / WBS 3.2.1.3)

Tài liệu này định nghĩa bộ ca kiểm thử cho tính năng quản lý danh mục dụng cụ dùng chung (`ADMIN`) và đặt/hủy/ghi nhận trả dụng cụ theo ca 1 giờ tròn (`RESIDENT`, `ADMIN`) (Task `V2-41`, WBS `3.2.1.3`, `PBI-019`, `US-037`).

Quy tắc nghiệp vụ tuân thủ quyết định **D51** trong [docs/DECISIONS.md](../../docs/DECISIONS.md), yêu cầu `FR-EQP-001`–`FR-EQP-005` trong [docs/SRS.md](../../docs/SRS.md) và `V22__equipment_bookings.sql`:
- `ADMIN` tạo (`POST /api/v1/equipment`, tên 1–100 code points, duy nhất không phân biệt hoa/thường nhưng phân biệt dấu giữa các món đang hoạt động), xem (`GET /api/v1/equipment`) và ngừng món (`POST /api/v1/equipment/{id}/stop` — giữ đơn cũ, chặn đơn mới `409 EQUIPMENT_STOPPED`, nhả tên để tạo lại).
- `RESIDENT` có hộ xem ca đã chiếm theo ngày (`GET /api/v1/resident/equipment?date=YYYY-MM-DD`, năm `2000`–`2999`, ẩn hộ đặt), đặt ca 1 giờ tròn giờ `Asia/Ho_Chi_Minh` (`POST /api/v1/resident/equipment-bookings`, sau hiện tại và `<= +7 ngày`), xem đơn hộ mình và hủy trước giờ bắt đầu (`POST .../cancel`).
- Ràng buộc chống trùng (`uq_booking_active_slot` trên `(equipment_id, active_slot)` → `409 EQUIPMENT_SLOT_TAKEN`, cho đặt lại ca đã hủy), tối đa `2` đơn `BOOKED` sắp tới mỗi hộ (`409 EQUIPMENT_BOOKING_LIMIT_EXCEEDED`, kiểm dưới khóa `households`), hộ `INACTIVE` bị `409 HOUSEHOLD_INACTIVE` khi đặt mới nhưng vẫn xem và hủy được; `ADMIN` ghi nhận trả từ giờ bắt đầu (`POST /api/v1/equipment-bookings/{id}/return`); `ACCOUNTANT` bị `403`.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V22__equipment_bookings.sql` trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng `<CSRF_TOKEN>`, dụng cụ & giờ đặt mẫu `+07:00`. Tuyệt đối không đưa PII vào log/audit/báo cáo.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-41-equipment-bookings.md](../report/v2-41-equipment-bookings.md).

---

## Mục lục bộ ca kiểm thử (21 ca)

- **Nhóm 1: Schema V22, nâng cấp V21→V22 & phân quyền/đường dẫn mã hóa** (`EQP-01.1` – `EQP-01.3`)
- **Nhóm 2: Quản lý danh mục dụng cụ (`ADMIN`) & đồng thời khi ngừng món** (`EQP-02.1` – `EQP-02.3`)
- **Nhóm 3: Đặt ca 1 giờ, validate, trùng slot & trần 2 đơn/hộ** (`EQP-03.1` – `EQP-03.4`)
- **Nhóm 4: Hủy đơn, ghi nhận trả, hộ `INACTIVE` & danh sách lịch bận** (`EQP-04.1` – `EQP-04.4`)
- **Nhóm 5: Audit nguyên tử, rollback & ẩn thông tin hộ khác** (`EQP-05.1`)
- **Nhóm 6: Giao diện mượn dụng cụ dùng chung (`V2-41 UI`)** (`EQP-06.1` – `EQP-06.6`)

---

## Nhóm 1: Schema V22, nâng cấp V21→V22 & phân quyền/đường dẫn mã hóa

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `EQP-01.1` | Ràng buộc schema `equipment` và `equipment_bookings` (`V22`) (`qa21`) | CSDL | Kiểm chứng `uq_booking_active_slot` (1062 với `BOOKED`/`RETURNED`, cho phép nhiều `CANCELLED` cùng slot), `ck_booking_status`, `ck_booking_returned`, `fk_booking_equipment`/`fk_booking_household`, `ck_equipment_name`, `uq_equipment_active_name` |
| `EQP-01.2` | Nâng cấp schema từ `V21` có dữ liệu hộ/người/khách thăm lên `V22` (`qa22`) | CSDL | Giữ nguyên toàn bộ dữ liệu `V21`; bảng `equipment` & `equipment_bookings` tạo sạch ở version `22` |
| `EQP-01.3` | Phân quyền, CSRF, `HOUSEHOLD_REQUIRED`, ẩn 404 hộ khác & chống vượt quyền qua `%72esident`/`%65quipment` (`qa18`, `qa19`) | ANON, ACCOUNTANT, RESIDENT, ADMIN | Cả 9 endpoint đúng quy tắc `401`/`403`/CSRF/`HOUSEHOLD_REQUIRED` (kể cả khi `page=abc`); hủy đơn hộ khác trả `404 EQUIPMENT_BOOKING_NOT_FOUND` giống hệt đơn lạ; đường dẫn mã hóa giữ nguyên phạm vi hộ |

## Nhóm 2: Quản lý danh mục dụng cụ (`ADMIN`) & đồng thời khi ngừng món

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `EQP-02.1` | `ADMIN` tạo dụng cụ (trùng tên không phân biệt hoa/thường → `409 EQUIPMENT_NAME_EXISTS`, phân biệt dấu) (`qa01`) | ADMIN | Trả `201 Created`, `active=true`, audit `EQUIPMENT_CREATED`; trùng hoa/thường báo `409`, khác dấu hoặc >100 code points xử lý đúng |
| `EQP-02.2` | Ngừng dụng cụ giữ đơn cũ, chặn đặt mới (`EQUIPMENT_STOPPED`), cho tạo lại cùng tên (`qa13`) | ADMIN, RESIDENT | `POST .../stop` trả `active=false`, audit `EQUIPMENT_STOPPED`; ngừng lần 2 trả `409 EQUIPMENT_STOPPED`; đặt mới bị `409` nhưng đơn đã đặt trước vẫn tồn tại/hủy/trả bình thường; tên cũ tạo mới lại được |
| `EQP-02.3` | Đua đồng thời giữa ngừng món (`stop`) và đặt ca (`book`) (`qa14`) | ADMIN, RESIDENT | Khi `ADMIN` vừa ngừng món trước khi `book` chạy xong bước khóa món (`FOR UPDATE`), đặt ca trả `409 EQUIPMENT_STOPPED` và không ghi đơn/audit |

## Nhóm 3: Đặt ca 1 giờ, validate, trùng slot & trần 2 đơn/hộ

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `EQP-03.1` | Đặt ca thành công, từ chối body sai, thiếu/sai kiểu JSON, khóa lạ & trần 16 KB (`qa02`, `qa03`) | RESIDENT | Đặt hợp lệ trả `201 Created` (`status="BOOKED"`, audit `EQUIPMENT_BOOKED` gồm `householdId`/`equipmentId`); đầu vào sai/khóa lạ/body > 16 KB trả `400 VALIDATION`; không idempotency hay phí |
| `EQP-03.2` | Cửa sổ đặt ca: 1 giờ tròn giờ VN, sau hiện tại và tối đa `+7 ngày` (`qa04`) | RESIDENT | Chấp nhận ca đầu giờ tròn từ `+1s` sau hiện tại đến đúng `+7 ngày`; từ chối phút/giây lẻ, ca đã bắt đầu hoặc `> +7 ngày` (`400 VALIDATION`) |
| `EQP-03.3` | Chống trùng khung giờ (`EQUIPMENT_SLOT_TAKEN`) và 2 luồng đặt đồng thời cùng ca (`qa05`, `qa06`) | RESIDENT | Đặt trùng giờ trả `409 EQUIPMENT_SLOT_TAKEN`; 2 luồng đặt đồng thời cùng món/giờ cho đúng 1 `201` và 1 `409 EQUIPMENT_SLOT_TAKEN` |
| `EQP-03.4` | Trần `2` đơn `BOOKED` sắp tới mỗi hộ và đua đồng thời chạm ngưỡng 2 (`qa07`, `qa08`) | RESIDENT | Đơn thứ 3 trả `409 EQUIPMENT_BOOKING_LIMIT_EXCEEDED` (đơn đã hủy/đã qua giờ không tính vào trần); 2 luồng cùng hộ đặt đồng thời ở ngưỡng 1/2 cho đúng 1 `201` và 1 `409` dưới khóa `households` |

## Nhóm 4: Hủy đơn, ghi nhận trả, hộ `INACTIVE` & danh sách lịch bận

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `EQP-04.1` | Hủy đơn trước giờ bắt đầu nhả slot cho đặt lại và chặn hủy từ giờ bắt đầu (`qa09`, `qa10`) | RESIDENT | Hủy trước giờ đặt trả `200` (`status="CANCELLED"`, audit `EQUIPMENT_BOOKING_CANCELLED`), ca đó đặt lại được ngay; đúng/sau giờ bắt đầu trả `409 EQUIPMENT_SLOT_STARTED`; hủy lần 2 trả `409 EQUIPMENT_BOOKING_NOT_ACTIVE` |
| `EQP-04.2` | `ADMIN` ghi nhận trả từ giờ bắt đầu, chặn trả sớm và cập nhật có điều kiện (`qa11`, `qa12`) | ADMIN | Trước giờ bắt đầu trả `409 EQUIPMENT_SLOT_NOT_STARTED`; từ giờ bắt đầu trả `200` (`status="RETURNED"`, `returnedAt`, audit `EQUIPMENT_RETURNED`); trả lần 2 báo `409 EQUIPMENT_BOOKING_NOT_ACTIVE`; đơn đã hủy/lạ báo `409`/`404` |
| `EQP-04.3` | Hộ `INACTIVE` (kể cả chuyển `INACTIVE` lúc đang khóa) cấm đặt mới nhưng vẫn xem & hủy (`qa15`) | RESIDENT | Đặt mới trả `409 HOUSEHOLD_INACTIVE` (kể cả khi `FOR UPDATE` hộ vừa chuyển `INACTIVE`); `GET` lịch bận/đơn và `POST .../cancel` đơn cũ vẫn `200 OK` |
| `EQP-04.4` | Lịch slot đã chiếm (`?date=YYYY-MM-DD`, ẩn hộ) và danh sách đơn cư dân/`ADMIN` kèm phân trang/lọc (`qa16`, `qa17`) | RESIDENT, ADMIN | `/resident/equipment?date=` trả `takenSlots` (chỉ món chưa ngừng, ẩn mã hộ khác), năm ngoài `2000..2999` hoặc thiếu `date` trả `400 INVALID_FILTER`; danh sách sắp `slotStart DESC, id DESC`, `Cache-Control: no-store`, tách hộ, lọc tham số sai trả `400 INVALID_FILTER` |

## Nhóm 5: Audit nguyên tử & rollback giao dịch

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `EQP-05.1` | Lỗi ghi audit ở cả 5 thao tác (`CREATE`, `BOOK`, `CANCEL`, `RETURN`, `STOP`) đều rollback hoàn toàn (`qa20`) | Hệ thống / ADMIN / RESIDENT | Cả 5 trường hợp khi `AuditService.record` ném lỗi đều trả `500`, dữ liệu DB quay về y nguyên snapshot trước giao dịch, thực hiện lại khi hết lỗi đạt `200`/`201` |

## Nhóm 6: Giao diện mượn dụng cụ dùng chung (`V2-41 UI`)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `EQP-06.1` | Hợp đồng API mượn dụng cụ, chuẩn hóa giờ Việt Nam & hỗ trợ `safeText` (`equipment-api.test.ts`, `equipment-time.test.ts`) | RESIDENT, ADMIN | Gọi đủ 4 endpoint GET phân trang `0-based`, `POST` tạo món/đặt ca đúng JSON (không khóa lạ), `cancel`/`stop`/`return` không body; kiểm actor trước `POST`; ánh xạ đủ mã lỗi V2-41 tiếng Việt; tính cửa sổ 8 ngày `+07:00`, ranh giới `> now` và `<= now + 168h`, đủ `strip` và escape ký tự bidi/control |
| `EQP-06.2` | Màn hình cư dân: lưới 24 ca theo 4 khung giờ, `EQUIPMENT_SLOT_TAKEN`, hộ thiếu/`INACTIVE` & hủy đơn (`equipment-booking.test.tsx`, `equipment-qa-routes.test.tsx`) | RESIDENT | Hiển thị đủ 24 ca chia 4 nhóm, tự khóa slot quá `+168h` (`UIQ-02`); làm mới slot khi trùng ca (`EQUIPMENT_SLOT_TAKEN`); khóa đặt khi `HOUSEHOLD_REQUIRED` hoặc `INACTIVE` nhưng vẫn cho xem lịch/hủy đơn trước `slotStart`; phân trang `1-based → 0-based` `[10,20,50,100]` |
| `EQP-06.3` | Màn hình `ADMIN`: tạo/ngừng dụng cụ (100 Unicode code points) & danh sách đơn chỉ cho `Ghi trả` từ `slotStart` (`equipment-booking.test.tsx`, `equipment-qa-writes.test.tsx`) | ADMIN | Kiểm 0/101 code point và cắt trắng `1` code point khi tạo món (`UIQ-04`); cho phép ngừng dụng cụ đang hoạt động; bảng đơn `ADMIN` chỉ hiện nút `Ghi trả` từ `slotStart` trở đi và không bao giờ hiện `Hủy đơn` |
| `EQP-06.4` | Route guard 3 vai trò, hết phiên `401`, ép đổi mật khẩu, `403`, chế độ `demo`, render text thuần & giữ 4 tab đáy (`equipment-qa-routes.test.tsx`) | RESIDENT, ADMIN, ACCOUNTANT | Chặn `ACCOUNTANT` cả 4 đường dẫn (`/admin/equipment*`, `/resident/equipment*`), tách quyền `ADMIN` vs `RESIDENT` trước khi gọi API (`UIQ-05`); `401` giữ luồng quay lại sau đăng nhập, phát hiện `PASSWORD_CHANGE_REQUIRED` đưa sang Đổi mật khẩu (`UIQ-06`); escape markup XSS/HTML (`UIQ-10`); giữ trang Hộ & 4 tab đáy (`UIQ-11`) |
| `EQP-06.5` | Xử lý ghi bất định (mạng / `HTTP 503` không retry), cách ly cờ bất định theo tài khoản/hộ & không lưu token vào storage (`equipment-qa-writes.test.tsx`) | RESIDENT, ADMIN | Cả 5 thao tác `book`/`cancel`/`create`/`stop`/`return` khi rớt mạng hoặc `503` chỉ gửi đúng 1 `POST` kèm CSRF và không tự retry (`UIQ-08`); ánh xạ chuẩn thông báo 403/404/409 kèm bước tiếp theo (`UIQ-07`); không ghi token/định danh vào `localStorage`/`sessionStorage` và cô lập cờ bất định theo tài khoản/hộ (`UIQ-09`) |
| `EQP-06.6` | Kiểm thử thực tế trên điện thoại thật (`NFR-006`) & chạy lại ma trận hiển thị/bàn phím đầy đủ trên bản gộp `main` | RESIDENT, ADMIN | Xác nhận thao tác đặt/hủy/ngừng/trả mượt mà trên thiết bị di động thật (`NFR-006`) và xác nhận lại toàn bộ ma trận responsive/keyboard trên mã nguồn sau khi gộp `main` (`0badcc5` trở đi) |
