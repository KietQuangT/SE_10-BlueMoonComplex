# Báo cáo kiểm thử chi tiết: Đăng ký trước khách thăm (V2-40)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-40-visitors.md`](../cases/v2-40-visitors.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 17 ca từ `VIS-01.1` đến `VIS-05.1` của phân hệ đăng ký khách thăm cho hộ, giới hạn 10 lượt/hộ/ngày giờ Việt Nam, tra cứu/ẩn/dọn dữ liệu sau 30 ngày (Task `V2-40`, `PBI-009`, `US-032`, quyết định **D50**, `V21__visitors.sql`). Toàn bộ 16 ca backend (`VIS-01.1` – `VIS-04.4`) Đạt qua `VisitorIT` (**23/23**); ca giao diện `VIS-05.1` **Bị chặn** vì phần UI thuộc `V2-60`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **17** |
| Số ca Đạt (Pass) | **16** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **94.12%** |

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
- **Số liệu trực tiếp cho V2-40:**
  - `VisitorIT`: **23/23 Đạt** (gồm cả `qa17_upgradeFrom20`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `VIS-01.1` | Ràng buộc schema `visitors` (`V21`), collation `utf8mb4_0900_as_cs` & version Flyway (`qa16`, `qa19`) | ✅ Đạt | `VisitorIT#qa16_schema`, `VisitorIT#qa19_schemaVersion` |
| `VIS-01.2` | Nâng cấp schema từ `V20` có dữ liệu `feedback` & `notifications` lên bản mới nhất (`qa17`) | ✅ Đạt | `VisitorIT#qa17_upgradeFrom20` (đã chạy với quyền `CREATE DATABASE`) |
| `VIS-01.3` | Phân quyền, CSRF và thiếu hộ (`HOUSEHOLD_REQUIRED`) trên 4 endpoint (`qa10`, `qa20`) | ✅ Đạt | `VisitorIT#qa10_roles`, `VisitorIT#qa20_residentWithoutHouseholdCannotList` |
| `VIS-01.4` | Chống vượt quyền qua đường dẫn mã hóa (`/api/v1/%72esident/visitors`, `%76isitors`) (`qa12`) | ✅ Đạt | `VisitorIT#qa12_adminAndEncodedPaths` |
| `VIS-02.1` | Đăng ký hợp lệ có biển số & không có biển số (`qa01`, `qa02`) | ✅ Đạt | `VisitorIT#qa01_registration`, `VisitorIT#qa02_noPlate` |
| `VIS-02.2` | Từ chối đầu vào sai, khóa JSON lạ, sai `Content-Type` & trần body `16.384` byte (`qa03`, `qa23`) | ✅ Đạt | `VisitorIT#qa03_invalid`, `VisitorIT#qa23_bodySizeBoundary` |
| `VIS-02.3` | Độ dài tên khách tính theo Unicode code points (`100` emoji `😀` vs `101`) (`qa04`) | ✅ Đạt | `VisitorIT#qa04_codePoints` |
| `VIS-02.4` | Cửa sổ `visitAt` từ `00:00` hôm nay giờ VN tới `+30 ngày` chính xác tới giây (`qa05`) | ✅ Đạt | `VisitorIT#qa05_timeBounds` |
| `VIS-03.1` | Trần `10` đăng ký mỗi hộ mỗi ngày theo lịch Việt Nam (`qa06`) | ✅ Đạt | `VisitorIT#qa06_dailyLimit` |
| `VIS-03.2` | Hai cư dân cùng hộ đăng ký đồng thời chạm ngưỡng 10 (5 vòng) (`qa07`) | ✅ Đạt | `VisitorIT#qa07_concurrentLimit` |
| `VIS-03.3` | Hộ `INACTIVE` (kể cả vừa đổi trạng thái dưới khóa dòng `FOR UPDATE`) bị `409`, vẫn xem cũ (`qa08`, `qa09`) | ✅ Đạt | `VisitorIT#qa08_inactive`, `VisitorIT#qa09_lockedStatus` |
| `VIS-03.4` | Gửi trùng `Idempotency-Key`/payload vẫn tạo bản ghi mới và biển không bị chặn trùng (`qa18`) | ✅ Đạt | `VisitorIT#qa18_duplicates` |
| `VIS-04.1` | Danh sách cư dân & `ADMIN`: gộp cùng hộ, cách ly hộ khác, `no-store`, lọc tham số & phân trang chuẩn (`qa11`, `qa12`, `qa22`) | ✅ Đạt | `VisitorIT#qa11_householdList`, `VisitorIT#qa12_adminAndEncodedPaths`, `VisitorIT#qa22_pageOffset` |
| `VIS-04.2` | Ẩn tự động sau 30 ngày cho cả cư dân & `ADMIN`; `POST /purge` xóa đúng mốc và tách biệt bảng khác (`qa15`, `qa21`) | ✅ Đạt | `VisitorIT#qa15_purgeBoundary`, `VisitorIT#qa21_adminHidesExpiredBeforePurge` |
| `VIS-04.3` | Rollback khi lỗi ghi audit `VISITOR_REGISTERED` và `VISITOR_PURGED` (`qa14`) | ✅ Đạt | `VisitorIT#qa14_auditRollback` |
| `VIS-04.4` | Không rò rỉ tên khách, biển số ra log, `audit_log` hay phản hồi lỗi (`qa13`) | ✅ Đạt | `VisitorIT#qa13_privateData` |
| `VIS-05.1` | Giao diện cư dân đăng ký/xem khách thăm (escape ký tự RTL/control theo **D50**) & giao diện `ADMIN` tra cứu/dọn (`V2-60`) | ⛔ Bị chặn | Giao diện cư dân & quản trị thuộc tác vụ `V2-60` chưa triển khai trên `main@f919012` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Mức đáp ứng `PBI-009`:** `V2-40` hiện đạt một phần theo quyết định **D50** (chưa có vai trò Bảo vệ / `Guard` và chưa có thông báo cho `ADMIN` khi cư dân đăng ký khách).
2. **Yêu cầu escape ở Frontend (**D50**) & giới hạn Tomcat:** Trường `visitorName` chấp nhận ký tự điều khiển RTL/control/ZWJ nên giao diện ở `V2-60` bắt buộc phải escape/render an toàn; ngoài ra cấu hình `server.tomcat.max-swallow-size=32MB` được dùng để xử lý ngưỡng payload lớn.
3. **Nguy cơ deadlock chéo phân hệ & lưu trữ backup:** Nếu cùng một tài khoản vừa gửi phản ánh (`V2-32`) vừa đăng ký khách thăm (`V2-40`) đồng thời, thứ tự khóa ngược nhau giữa bảng `users` và `households` có thể gây deadlock (`500` và rollback sạch giao dịch); đồng thời bản sao lưu CSDL trước khi chạy `purge` vẫn lưu giữ tên/biển số khách quá 30 ngày (phạm vi rà soát của `V2-R3`).
4. **Phạm vi UI (`VIS-05.1`):** Giao diện cư dân và `ADMIN` thuộc `V2-60`.
