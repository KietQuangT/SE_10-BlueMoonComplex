# Ca kiểm thử tiến độ và người phụ trách phản ánh (V2-33 / WBS 3.2.1.2)

Tài liệu này định nghĩa bộ ca kiểm thử cho tính năng Ban quản trị tiếp nhận xử lý, gán người phụ trách và hoàn thành phản ánh, đồng thời tạo thông báo tự động cho người gửi trong cùng transaction (Task `V2-33`, WBS `3.2.1.2`, `PBI-018`, `US-033`).

Quy tắc nghiệp vụ tuân thủ quyết định **D48** (và **D39**, **D47**) trong [docs/DECISIONS.md](../../docs/DECISIONS.md), yêu cầu `FR-FBK-*` trong [docs/SRS.md](../../docs/SRS.md) và `V20__feedback_progress.sql`:
- Chỉ `ADMIN` được chuyển trạng thái (`POST /api/v1/feedback/{id}/start` kèm `{"assignee": "<1..100 Unicode code points>"}`, `POST /api/v1/feedback/{id}/complete`), bắt buộc `<CSRF_TOKEN>`; `RESIDENT` và `ACCOUNTANT` bị `403`, ANON bị `401`.
- Chỉ đi tiến một chiều `NEW → IN_PROGRESS → COMPLETED` (`assignee` không đổi được sau khi `start`, không mở lại sau `COMPLETED`); chuyển sai bước trả `409 FEEDBACK_INVALID_TRANSITION`, không tồn tại trả `404 FEEDBACK_NOT_FOUND`.
- Mỗi lần chuyển trạng thái thành công tạo đúng 1 thông báo `ACCOUNT` (không khẩn `urgent=false`, `created_by=null`, không chứa mô tả hay tên `assignee`) cho tài khoản người gửi trong cùng transaction với audit `FEEDBACK_STARTED` / `FEEDBACK_COMPLETED` (chỉ ghi `fromStatus`, `toStatus`, không ghi `NOTIFICATION_SENT`).
- `GET /api/v1/notifications` và `POST /api/v1/notifications/{id}/revoke` che `userId` (`null`) đối với thông báo trạng thái phản ánh; trạng thái hộ/tài khoản `INACTIVE` hay đổi hộ không chặn `ADMIN` xử lý phản ánh.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V20__feedback_progress.sql` trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng `<CSRF_TOKEN>`, tên người phụ trách & mô tả giả lập (`"FBP-ASSIGNEE"`). Tuyệt đối không đưa nội dung mô tả hay tên người phụ trách ra log, `audit_log` hoặc thông báo cư dân.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-33-feedback-progress.md](../report/v2-33-feedback-progress.md).

---

## Mục lục bộ ca kiểm thử (16 ca)

- **Nhóm 1: Schema V20, nâng cấp V19→V20 & phân quyền API** (`FBP-01.1` – `FBP-01.3`)
- **Nhóm 2: Chuyển trạng thái, validate `assignee` & hiển thị giữa vai trò** (`FBP-02.1` – `FBP-02.4`)
- **Nhóm 3: Thông báo tự động cho người gửi, che `userId` & người gửi đặc biệt** (`FBP-03.1` – `FBP-03.4`)
- **Nhóm 4: Bảo mật chữ tự do, rollback giao dịch, đồng thời & dọn dữ liệu** (`FBP-04.1` – `FBP-04.4`)
- **Nhóm 5: Giao diện xử lý tiến độ phản ánh (`V2-60`)** (`FBP-05.1`)

---

## Nhóm 1: Schema V20, nâng cấp V19→V20 & phân quyền API

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBP-01.1` | Ràng buộc CSDL bảng `feedback` và `notifications` (`V20`) (`qa01`) | CSDL | Kiểm chứng `assignee` > 100 ký tự (1406), `ck_notification_feedback` (`NEW`/`NULL`), nhánh 3 của `ck_notification_source`, `fk_notification_feedback`, `uq_notification_feedback_status` (1062) và cùng tồn tại với tin thủ công/nhắc nợ |
| `FBP-01.2` | Nâng cấp schema từ `V19` đã có dữ liệu phản ánh & thông báo lên `V20`+ (`qa02`) | CSDL | Bảo toàn dữ liệu cũ; `feedback.assignee=NULL`; các thông báo sẵn có giữ `feedback_id=NULL`, `feedback_status=NULL` |
| `FBP-01.3` | Phân quyền và CSRF trên `/start` và `/complete` (`qa06`) | ANON, RESIDENT, ACCOUNTANT, ADMIN | ANON trả `401` (kể cả kèm body `{}`); `RESIDENT`, `ACCOUNTANT`, hoặc `ADMIN` thiếu `<CSRF_TOKEN>` trả `403` trước bước validate body và không đổi dữ liệu |

## Nhóm 2: Chuyển trạng thái, validate `assignee` & hiển thị giữa vai trò

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBP-02.1` | Luồng `NEW → IN_PROGRESS → COMPLETED` hoàn chỉnh (`qa03`) | ADMIN | `/start` đặt `status="IN_PROGRESS"`, `assignee` cắt trắng, ghi `FEEDBACK_STARTED` + thông báo Đang xử lý; `/complete` đặt `status="COMPLETED"`, `completedAt`, ghi `FEEDBACK_COMPLETED` + thông báo Đã hoàn thành |
| `FBP-02.2` | Từ chối sai bước (`FEEDBACK_INVALID_TRANSITION`) và `id` không tồn tại (`qa04`) | ADMIN | `NEW → complete`, `IN_PROGRESS → start` (lần 2), `COMPLETED → start/complete` đều trả `409 FEEDBACK_INVALID_TRANSITION`, DB giữ nguyên; `id` lạ trả `404 FEEDBACK_NOT_FOUND` |
| `FBP-02.3` | Validate body `assignee`, `Content-Type` và tham số `{id}` không phải số (`qa05`) | ADMIN | Body rỗng/trắng/`{}`/>100 code points/thừa khóa/không phải chuỗi, sai hoặc thiếu `Content-Type` (không trả 415), body lỗi với `id` lạ, `{id}` chữ cái đều trả `400 VALIDATION`; nhận 100 emoji code points (`200`) |
| `FBP-02.4` | Hiển thị `assignee`, `status` và `completedAt` đúng đối tượng trên API phản ánh (`qa07`) | RESIDENT, ADMIN | Người gửi thấy đầy đủ cập nhật; cư dân khác cùng hộ trả danh sách rỗng; `ADMIN` thấy đủ phản ánh kèm `assignee` |

## Nhóm 3: Thông báo tự động cho người gửi, che `userId` & người gửi đặc biệt

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBP-03.1` | Thông báo cư dân nhận đúng thứ tự, `Cache-Control: no-store`, `urgent=false` và ẩn thông tin nhạy cảm (`qa08`) | RESIDENT | Chỉ tài khoản gửi (`ra1`) nhận 2 thông báo đúng mẫu tiếng Việt (`ra2` cùng hộ và `rb1` không thấy); không lộ `createdBy`/`userId`/`householdId`/`feedbackId`/mô tả/`assignee` |
| `FBP-03.2` | Danh sách & thu hồi thông báo phía `ADMIN` che `userId=null` cho tin phản ánh nhưng giữ tin thủ công (`qa14`) | ADMIN, RESIDENT | `GET /notifications` và `POST .../revoke` trả `userId=null` với tin tiến độ phản ánh (tin thủ công `ACCOUNT` vẫn giữ `userId`); thu hồi ghi `{"status":"REVOKED"}`, ẩn khỏi cư dân, thu hồi lần 2 trả `409 NOTIFICATION_ALREADY_REVOKED`, thiếu CSRF trả `403` |
| `FBP-03.3` | Trạng thái người gửi thay đổi (chuyển hộ, hộ `INACTIVE`, tài khoản `INACTIVE`) không chặn `start`/`complete` (`qa13`) | ADMIN | Cả 3 tình huống đều cho `ADMIN` tiếp nhận & hoàn thành (`200`), tạo đủ 2 thông báo |
| `FBP-03.4` | Lưu trữ người phụ trách & trạng thái `COMPLETED` bền vững qua lệnh dọn dữ liệu 90 ngày / 12 tháng (`qa12`) | ADMIN | Đúng mốc 90 ngày xóa ảnh, đúng mốc 12 tháng xóa `description=null` mà `status="COMPLETED"` và `assignee` vẫn giữ nguyên qua nhiều lần `purge` |

## Nhóm 4: Bảo mật chữ tự do, rollback giao dịch, đồng thời & dọn dữ liệu

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBP-04.1` | Không rò rỉ `assignee` và `description` ra log, `audit_log`, `notifications` hay body lỗi (`qa11`) | Hệ thống / ADMIN | Marker ở `assignee`/`description` không xuất hiện trong log, `audit_log`, bảng `notifications`, body lỗi 400/404/409 hoặc API thông báo |
| `FBP-04.2` | Rollback toàn bộ khi lỗi `AuditService`, lỗi `NotificationWriter` hoặc trùng khóa thông báo (`qa09`) | Hệ thống | Giao dịch trả `500` và hoàn tác nguyên trạng trạng thái, `assignee`, `completed_at`, `audit_log` và thông báo; gửi lại khi hết lỗi đạt `200` |
| `FBP-04.3` | Hai `ADMIN` đồng thời bấm `start` hoặc `complete` cùng một phản ánh (20 vòng) (`qa10`) | ADMIN | Khóa `FOR UPDATE` chỉ cho đúng 1 luồng `200` và 1 luồng `409 FEEDBACK_INVALID_TRANSITION`, tạo 1 audit và tổng 2 thông báo |
| `FBP-04.4` | Đua đồng thời giữa `complete` và `purge` (10 vòng) (`qa10b`) | ADMIN | Cả 2 luồng đều hoàn tất `200` không deadlock; phản ánh giữ `COMPLETED`, `assignee`, mô tả nguyên vẹn và đúng 1 thông báo |

## Nhóm 5: Giao diện xử lý tiến độ phản ánh (`V2-60`)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBP-05.1` | Giao diện `ADMIN` tiếp nhận (`assignee`) / hoàn thành phản ánh và `RESIDENT` xem tiến độ + thông báo | ADMIN, RESIDENT | Giao diện cập nhật trạng thái và hiển thị người phụ trách khớp backend thật *(thuộc phạm vi `V2-60` theo **D48**)* |
