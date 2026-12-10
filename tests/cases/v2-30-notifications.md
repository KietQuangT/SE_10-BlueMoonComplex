# Ca kiểm thử thông báo khẩn, chung và theo hộ (V2-30 / WBS 3.2.1.1)

Tài liệu này định nghĩa bộ ca kiểm thử cho tính năng gửi, liệt kê, thu hồi và xem thông báo cư dân (`ALL`, `HOUSEHOLD`, `ACCOUNT`) (Task `V2-30`, WBS `3.2.1.1`, `PBI-016`). Bao gồm phần backend API, ràng buộc CSDL (`V14__notifications.sql`), đồng thời, idempotency, audit và 1 ca đại diện giao diện/điện thoại thật (phần UI thực tế chuyển sang `V2-60` theo **Q-12**).

Quy tắc nghiệp vụ tuân thủ quyết định **D39**, **Q2-09** trong [docs/DECISIONS.md](../../docs/DECISIONS.md) và yêu cầu `FR-NTF-001`–`FR-NTF-003` trong [docs/SRS.md](../../docs/SRS.md):
- Chỉ `ADMIN` gửi (`POST /api/v1/notifications`), xem danh sách quản trị (`GET /api/v1/notifications`) và thu hồi (`POST /api/v1/notifications/{id}/revoke`); chỉ `RESIDENT` đọc thông báo của mình (`GET /api/v1/resident/notifications`); `ACCOUNTANT` bị từ chối `403` trên cả 4 endpoint.
- Văn bản thuần (`title` 1–200, `body` 1–2000 ký tự theo Unicode code point); cờ `urgent`; idempotency theo `(ADMIN, Idempotency-Key UUID)`: trùng key + trùng payload trả `200 OK` (kể cả khi tin đã thu hồi), trùng key + khác payload trả `409 IDEMPOTENCY_CONFLICT`.
- Cư dân nhận tin `ALL`, tin theo `HOUSEHOLD` hiện tại hoặc tin `ACCOUNT` của mình (tính tại thời điểm xem), ẩn tin đã thu hồi và tin cũ hơn 12 tháng lịch (múi giờ `Asia/Ho_Chi_Minh`), không lộ người gửi hay đích nhận (`createdBy`, `householdId`, `userId`); cư dân `ACTIVE` ở hộ `INACTIVE` vẫn xem được tin `ALL` và tin `ACCOUNT`.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V14` (`V14__notifications.sql`) trở lên. Không chạy trên DB dùng chung hoặc có dữ liệu cư dân thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng header `<CSRF_TOKEN>` cho các request `POST`, header `<UUID_KEY>` định dạng UUID v4 chuẩn cho `Idempotency-Key`, cùng tài khoản/hộ giả lập (`admin`, `resident`, `accountant`). Tuyệt đối không đưa dữ liệu thật hoặc nội dung nhạy cảm vào log, audit hay báo cáo.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-30-notifications.md](../report/v2-30-notifications.md).

---

## Mục lục bộ ca kiểm thử (24 ca)

- **Nhóm 1: Phân quyền, CSRF, phương thức HTTP & lọc tham số** (`NTF-01.1` – `NTF-01.4`)
- **Nhóm 2: Kiểm tra đầu vào payload & `Idempotency-Key`** (`NTF-02.1` – `NTF-02.4`)
- **Nhóm 3: Kiểm tra đích nhận & ràng buộc CSDL `V14`** (`NTF-03.1` – `NTF-03.3`)
- **Nhóm 4: Idempotency & chống nhân đôi khi gửi đồng thời** (`NTF-04.1` – `NTF-04.3`)
- **Nhóm 5: Thu hồi thông báo & đua tranh thu hồi** (`NTF-05.1` – `NTF-05.3`)
- **Nhóm 6: Phạm vi hiển thị cư dân, mốc 12 tháng, phân trang & bảo mật nội dung** (`NTF-06.1` – `NTF-06.6`)
- **Nhóm 7: Giao diện người dùng & kiểm chứng điện thoại thật** (`NTF-07.1`)

---

## Nhóm 1: Phân quyền, CSRF, phương thức HTTP & lọc tham số

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-01.1` | Chưa đăng nhập gọi cả 4 endpoint thông báo (`POST/GET /notifications`, `POST .../revoke`, `GET /resident/notifications`) | ANON | Cả 4 endpoint đều trả HTTP `401 Unauthorized` |
| `NTF-01.2` | Phân quyền giữa `ADMIN`, `RESIDENT` và `ACCOUNTANT` trên 4 endpoint | ADMIN, RESIDENT, ACCOUNTANT | `ADMIN` bị `403` ở `/resident/notifications`; `RESIDENT` bị `403` ở 3 endpoint quản trị; `ACCOUNTANT` bị `403` trên cả 4 endpoint |
| `NTF-01.3` | Thao tác ghi thiếu CSRF token và các phương thức HTTP không hỗ trợ (`PATCH`/`PUT`/`DELETE`) | ADMIN | `POST /notifications` và `POST .../revoke` thiếu `<CSRF_TOKEN>` trả `403`; `PATCH`/`PUT`/`DELETE /notifications/{id}` trả `403` |
| `NTF-01.4` | Từ chối tham số truy vấn lạ, phân trang ngoài biên và cư dân chưa gắn hộ | ADMIN, RESIDENT | `?filter=x`, `?householdId=2`, `?size=0`, `?size=101`, `?page=-1` trả `400 INVALID_FILTER`; `RESIDENT` có `householdId=null` gọi `/resident/notifications` trả `403` |

## Nhóm 2: Kiểm tra đầu vào payload & `Idempotency-Key`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-02.1` | Gửi `POST /api/v1/notifications` hợp lệ và kiểm tra định dạng `Idempotency-Key` | ADMIN | Payload hợp lệ kèm UUID trả `201 Created` (`status="ACTIVE"`); thiếu header hoặc key sai định dạng UUID (`null`, `"bad-key"`, `"1-1-1-1-1"`) trả `400 INVALID_IDEMPOTENCY_KEY` và không gọi writer |
| `NTF-02.2` | Từ chối `targetType` không hợp lệ và sai tổ hợp `householdId`/`userId` | ADMIN | `targetType` ngoài `ALL`/`HOUSEHOLD`/`ACCOUNT`, `ALL` kèm `householdId`, `HOUSEHOLD` thiếu `householdId`, hoặc `ACCOUNT` kèm `householdId` trả `400 VALIDATION` |
| `NTF-02.3` | Từ chối `title`/`body` rỗng, chỉ khoảng trắng, thiếu `urgent` hoặc vượt quá độ dài tính theo Unicode code point | ADMIN | `title` rỗng/trắng, `urgent=null`, `title` 201 ký tự ASCII hoặc 201 emoji (`😀`), `body` 2001 ký tự trả `400 VALIDATION` |
| `NTF-02.4` | Dấu vân tay payload (`request_fingerprint`) phân biệt ranh giới giữa `title` và `body` | Hệ thống / ADMIN | Hai payload `title="x\ny", body="z"` và `title="x", body="y\nz"` tạo 2 giá trị SHA-256 khác nhau trước khi gửi xuống writer |

## Nhóm 3: Kiểm tra đích nhận & ràng buộc CSDL `V14`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-03.1` | Kiểm tra đích `HOUSEHOLD` không tồn tại hoặc đang `INACTIVE` | ADMIN | Hộ không tồn tại trả `404 HOUSEHOLD_NOT_FOUND`; hộ `INACTIVE` trả `409 HOUSEHOLD_INACTIVE`; không ghi vào `notifications` hay `audit_log` |
| `NTF-03.2` | Kiểm tra đích `ACCOUNT` không tồn tại, đang `INACTIVE` hoặc không phải `RESIDENT` | ADMIN | Account không tồn tại trả `404 ACCOUNT_NOT_FOUND`; account `INACTIVE` hoặc vai trò `ACCOUNTANT` trả `409 ACCOUNT_NOT_ELIGIBLE`; không ghi DB/audit |
| `NTF-03.3` | Ràng buộc toàn vẹn bảng `notifications` (`V14`) tại tầng CSDL | CSDL | Từ chối vi phạm `ck_notification_target`, `ck_notification_revoked`, trùng `uq_notification_actor_key(created_by, idempotency_key)` và khóa ngoại `households`/`users` |

## Nhóm 4: Idempotency & chống nhân đôi khi gửi đồng thời

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-04.1` | Gửi lại cùng `ADMIN`, cùng UUID (không phân biệt hoa/thường), cùng payload kể cả sau khi thu hồi | ADMIN | Lần đầu trả `201 Created`, các lần gửi lại trả `200 OK` với cùng `id`; chỉ tồn tại 1 dòng DB và 1 dòng audit `NOTIFICATION_SENT`; sau khi thu hồi vẫn trả `200 OK` và `status="REVOKED"` |
| `NTF-04.2` | Tái dùng `Idempotency-Key` với payload khác hoặc giữa 2 `ADMIN` khác nhau | ADMIN | Cùng `ADMIN` đổi `title`/`urgent`/`targetType` trên cùng key trả `409 IDEMPOTENCY_CONFLICT`; 2 `ADMIN` khác nhau dùng cùng `<UUID_KEY>` tạo 2 bản ghi độc lập (`201`) |
| `NTF-04.3` | Hai luồng gửi đồng thời cùng `ADMIN`, cùng `Idempotency-Key` và cùng payload (10 vòng) | ADMIN | Đúng 1 luồng nhận `201` và 1 luồng nhận `200` với cùng `id`; chỉ có 1 dòng `notifications` và 1 bản ghi audit `NOTIFICATION_SENT` |

## Nhóm 5: Thu hồi thông báo & đua tranh thu hồi

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-05.1` | `ADMIN` thu hồi thông báo đang `ACTIVE`: ẩn với cư dân nhưng `ADMIN` vẫn thấy | ADMIN, RESIDENT | `POST .../revoke` trả `200 OK` (`status="REVOKED"`, có `revokedAt`, `revokedBy`); cư dân không thấy tin trong danh sách; `GET /api/v1/notifications` vẫn hiển thị tin trạng thái `REVOKED` |
| `NTF-05.2` | Thu hồi thông báo đã thu hồi hoặc `id` không tồn tại | ADMIN | Thu hồi lần 2 trả `409 NOTIFICATION_ALREADY_REVOKED`; thu hồi `id` không tồn tại trả `404 NOTIFICATION_NOT_FOUND` |
| `NTF-05.3` | Hai luồng đồng thời thu hồi cùng một thông báo (`PESSIMISTIC_WRITE`) | ADMIN | Đúng 1 luồng thành công (`200`), 1 luồng nhận `409 NOTIFICATION_ALREADY_REVOKED`; chỉ ghi đúng 1 dòng audit `NOTIFICATION_REVOKED` |

## Nhóm 6: Phạm vi hiển thị cư dân, mốc 12 tháng, phân trang & bảo mật nội dung

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-06.1` | Cách ly thông báo theo đích nhận `ALL`/`HOUSEHOLD`/`ACCOUNT` và ẩn thông tin người gửi/đích | RESIDENT | Mỗi cư dân chỉ thấy tin `ALL`, tin hộ mình và tin tài khoản mình; JSON phản hồi không chứa `createdBy`, `householdId`, `userId` hay nội dung tin của hộ/tài khoản khác |
| `NTF-06.2` | Cư dân tài khoản `ACTIVE` ở hộ `INACTIVE` vẫn xem được tin `ALL` và tin `ACCOUNT` | RESIDENT | `GET /api/v1/resident/notifications` vẫn trả đủ tin `ALL` và tin `ACCOUNT` của cư dân đó |
| `NTF-06.3` | Cửa sổ hiển thị 12 tháng lịch (múi giờ Việt Nam, `created_at >= cutoff`) và giữ nguyên bản ghi DB | ADMIN, RESIDENT | Tin trước mốc 1 giây bị ẩn khỏi cư dân, tin đúng mốc và sau mốc hiển thị; bản ghi quá hạn vẫn còn trong DB và trên `GET /api/v1/notifications`; response có `Cache-Control: no-store` |
| `NTF-06.4` | Phân trang mặc định (`size=20`), tổng số phần tử và thứ tự mới nhất trước | ADMIN, RESIDENT | 25 tin chia thành trang 0 (20 tin) và trang 1 (5 tin), `totalElements=25`, sắp xếp `created_at DESC, id DESC` (cờ `urgent` không đảo thứ tự), có `Cache-Control: no-store` |
| `NTF-06.5` | Audit theo whitelist cho gửi/thu hồi và rollback giao dịch khi ghi audit thất bại | Hệ thống / ADMIN | `NOTIFICATION_SENT` chỉ ghi `{targetType, urgent, targetHouseholdId?, targetUserId?}`, `NOTIFICATION_REVOKED` chỉ ghi `{status: "REVOKED"}`; lỗi `AuditService` rollback sạch dòng `notifications` hoặc trạng thái thu hồi |
| `NTF-06.6` | Nội dung thông báo (`title`, `body`) không rò rỉ ra log ứng dụng, `audit_log` hoặc body phản hồi lỗi | Hệ thống / ADMIN | Chuỗi đánh dấu trong `title`/`body` không xuất hiện trong console log, `audit_log.changes`, hay phản hồi `400`/`409` |

## Nhóm 7: Giao diện người dùng & kiểm chứng điện thoại thật

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `NTF-07.1` | Giao diện quản trị gửi/thu hồi thông báo và giao diện cư dân xem thông báo khẩn trên điện thoại thật (`PBI-016`) | ADMIN, RESIDENT | `ADMIN` gửi/thu hồi được trên UI; `RESIDENT` xem danh sách và nhận biết tin khẩn rõ ràng trên trình duyệt điện thoại thật *(chuyển phạm vi UI sang `V2-60` theo Q-12)* |
