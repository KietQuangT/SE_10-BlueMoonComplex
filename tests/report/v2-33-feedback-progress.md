# Báo cáo kiểm thử chi tiết: Tiếp nhận và cập nhật tiến độ phản ánh (V2-33)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-33-feedback-progress.md`](../cases/v2-33-feedback-progress.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 16 ca từ `FBP-01.1` đến `FBP-05.1` của luồng tiếp nhận (`start`), cập nhật hoàn thành (`complete`), người phụ trách (`assignee`) và thông báo tiến độ phản ánh (Task `V2-33`, `PBI-008`, `US-029`, quyết định **D49**, `V20__feedback_progress.sql`). Toàn bộ 15 ca backend (`FBP-01.1` – `FBP-04.4`) Đạt qua `FeedbackProgressIT` (**15/15**); ca giao diện `FBP-05.1` **Bị chặn** vì phần UI thuộc `V2-60`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **16** |
| Số ca Đạt (Pass) | **15** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **93.75%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy (ngày 12/12/2026, `main` tại commit `f919012`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper (`mvnw.cmd`).
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp Flyway `V1`–`V22`, dọn sạch sau khi hoàn tất).
- **Lệnh và kết quả thực thi thực tế:**
  - Backend Unit/WebMvc (`.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`): **531/531 Đạt**, 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS` (`AuditServiceTest`: **29/29 Pass**).
  - Package backend (`.\mvnw.cmd -B -ntp -DskipTests package`): **`BUILD SUCCESS`**.
  - Tổ hợp integration mục tiêu với quyền `CREATE DATABASE` trên MySQL cô lập (để các bài test nâng cấp migration `qa02`/`qa17`/`qa22` chạy thay vì skip): `EquipmentIT` (**22/22**) + `FeedbackIT` (**26/26**) + `FeedbackProgressIT` (**15/15**) + `VisitorIT` (**23/23**) + 4 ca nâng cấp trước đó (`CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01+qa02`) → **90/90 Đạt, 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS`**.
  - Ngữ cảnh hồi quy toàn bộ `-Pintegration`: lượt chạy đầy đủ ban đầu (453 tests) dùng quyền CI `bluemoon_it.*` và múi giờ mặc định `UTC+7` của `mysqld` Windows sau 17:00 VN phát sinh 32 Errors + 2 Failures ở các suite hóa đơn/thanh toán (`INVALID_PAID_ON` lệch ngày UTC), 8 Skips có chủ đích (`CREATE DATABASE`) và 1 Fail môi trường đã biết trên MySQL `9.7.4` ở `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` (đạt trên MySQL `8.4` của CI). Sau khi đặt `SET GLOBAL time_zone = '+00:00'` khớp MySQL UTC của CI và chạy lại cả 5 class hóa đơn/thanh toán đạt **80/80 Pass, 0 Failures, 0 Errors** (1 Skip `PaymentConfirmationIT#qa26` dưới quyền CI).
- **Số liệu trực tiếp cho V2-33:**
  - `FeedbackProgressIT`: **15/15 Đạt** (gồm cả `qa02_migrateFrom19`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `FBP-01.1` | Ràng buộc CSDL bảng `feedback` và `notifications` (`V20`) (`qa01`) | ✅ Đạt | `FeedbackProgressIT#qa01_schemaConstraints` |
| `FBP-01.2` | Nâng cấp schema từ `V19` đã có dữ liệu phản ánh & thông báo lên `V20`+ (`qa02`) | ✅ Đạt | `FeedbackProgressIT#qa02_migrateFrom19` (đã chạy với quyền `CREATE DATABASE`) |
| `FBP-01.3` | Phân quyền và CSRF trên `/start` và `/complete` (`qa06`) | ✅ Đạt | `FeedbackProgressIT#qa06_permissions` |
| `FBP-02.1` | Luồng `NEW → IN_PROGRESS → COMPLETED` hoàn chỉnh (`qa03`) | ✅ Đạt | `FeedbackProgressIT#qa03_startThenComplete` |
| `FBP-02.2` | Từ chối sai bước (`FEEDBACK_INVALID_TRANSITION`) và `id` không tồn tại (`qa04`) | ✅ Đạt | `FeedbackProgressIT#qa04_wrongStep` |
| `FBP-02.3` | Validate body `assignee`, `Content-Type` và tham số `{id}` không phải số (`qa05`) | ✅ Đạt | `FeedbackProgressIT#qa05_assigneeValidation` |
| `FBP-02.4` | Hiển thị `assignee`, `status` và `completedAt` đúng đối tượng trên API phản ánh (`qa07`) | ✅ Đạt | `FeedbackProgressIT#qa07_visibility` |
| `FBP-03.1` | Thông báo cư dân nhận đúng thứ tự, `Cache-Control: no-store`, `urgent=false` và ẩn thông tin nhạy cảm (`qa08`) | ✅ Đạt | `FeedbackProgressIT#qa08_residentNotifications` |
| `FBP-03.2` | Danh sách & thu hồi thông báo phía `ADMIN` che `userId=null` cho tin phản ánh nhưng giữ tin thủ công (`qa14`) | ✅ Đạt | `FeedbackProgressIT#qa14_adminViewMasksSender` |
| `FBP-03.3` | Trạng thái người gửi thay đổi (chuyển hộ, hộ `INACTIVE`, tài khoản `INACTIVE`) không chặn `start`/`complete` (`qa13`) | ✅ Đạt | `FeedbackProgressIT#qa13_senderStateDoesNotBlock` |
| `FBP-03.4` | Lưu trữ người phụ trách & trạng thái `COMPLETED` bền vững qua lệnh dọn dữ liệu 90 ngày / 12 tháng (`qa12`) | ✅ Đạt | `FeedbackProgressIT#qa12_completeThenPurge` |
| `FBP-04.1` | Không rò rỉ `assignee` và `description` ra log, `audit_log`, `notifications` hay body lỗi (`qa11`) | ✅ Đạt | `FeedbackProgressIT#qa11_noFreeTextLeaks` |
| `FBP-04.2` | Rollback toàn bộ khi lỗi `AuditService`, lỗi `NotificationWriter` hoặc trùng khóa thông báo (`qa09`) | ✅ Đạt | `FeedbackProgressIT#qa09_rollback` |
| `FBP-04.3` | Hai `ADMIN` đồng thời bấm `start` hoặc `complete` cùng một phản ánh (20 vòng) (`qa10`) | ✅ Đạt | `FeedbackProgressIT#qa10_simultaneousAdmins` |
| `FBP-04.4` | Đua đồng thời giữa `complete` và `purge` (10 vòng) (`qa10b`) | ✅ Đạt | `FeedbackProgressIT#qa10b_completeRacesPurge` |
| `FBP-05.1` | Giao diện `ADMIN` tiếp nhận (`assignee`) / hoàn thành phản ánh và `RESIDENT` xem tiến độ + thông báo | ⛔ Bị chặn | Giao diện quản trị & cư dân thuộc tác vụ `V2-60` chưa triển khai trên `main@f919012` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Hành vi `HttpMediaTypeNotSupportedException` & đường dẫn mã hóa:** `GlobalExceptionHandler` hiện trả `400` thay vì `500` cho `HttpMediaTypeNotSupportedException` trên toàn ứng dụng (chỉ nhánh `/start` và `/complete` chuẩn hóa kèm `code=VALIDATION`); với đường dẫn mã hóa như `/feedback/1/%73tart` kèm body sai định dạng, phản hồi trả `400` nhưng không kèm trường `code`.
2. **Migration `V20` & chuẩn hóa khoảng trắng:** Script `V20__feedback_progress.sql` gồm 3 câu lệnh DDL không atomic trên MySQL nếu lỗi giữa chừng; hàm `strip()` của Java không cắt khoảng trắng không ngắt dòng (NBSP `U+00A0`).
3. **Thứ tự ưu tiên lỗi & nguy cơ deadlock khi đua `complete` vs `purge`:** Chưa có ca kiểm tra riêng thứ tự ưu tiên giữa `404` và `409`; dưới mức cô lập `REPEATABLE READ`, nếu `purge` quét toàn bảng (`full-table scan`) đồng thời với `complete` có thể phát sinh deadlock (hệ thống rollback sạch giao dịch).
4. **Phạm vi UI (`FBP-05.1`):** Giao diện `ADMIN` tiếp nhận/cập nhật tiến độ và màn hình `RESIDENT` xem người phụ trách, trạng thái, thông báo thuộc `V2-60`.
