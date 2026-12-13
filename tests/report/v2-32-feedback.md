# Báo cáo kiểm thử chi tiết: Gửi phản ánh kèm ảnh (V2-32)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-32-feedback.md`](../cases/v2-32-feedback.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 20 ca từ `FBK-01.1` đến `FBK-06.2` của phân hệ gửi, xem, kiểm tra/chuẩn hóa ảnh và dọn dữ liệu phản ánh cư dân (Task `V2-32`, `PBI-008`, `US-028`, quyết định **D49**, `V19__feedback.sql`). 18 ca tự động (`FBK-01.1` – `FBK-05.1`) Đạt qua `FeedbackIT` (**26/26**); `FBK-06.1` (`FBK-M-01` kiểm thử tay `mysqldump --hex-blob` 5 MiB) không chạy lại trong lượt kiểm thử này (**Chưa thực thi**); `FBK-06.2` (`FBK-M-02` giao diện gửi phản ánh trên điện thoại qua Vercel/Funnel) **Bị chặn** vì UI thuộc `V2-60`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **20** |
| Số ca Đạt (Pass) | **18** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **90.00%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy (ngày 12/12/2026, `main` tại commit `f919012`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper (`mvnw.cmd`).
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp Flyway `V1`–`V22`, dọn sạch sau khi hoàn tất).
- **Lệnh và kết quả thực thi thực tế:**
  - Backend Unit/WebMvc (`.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`): **531/531 Đạt**, 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS` (`AuditServiceTest`: **29/29 Pass**).
  - Package backend (`.\mvnw.cmd -B -ntp -DskipTests package`): **`BUILD SUCCESS`**.
  - Tổ hợp integration mục tiêu với quyền `CREATE DATABASE` trên MySQL cô lập (để các bài test nâng cấp migration `qa02`/`qa17`/`qa22` chạy thay vì skip): `EquipmentIT` (**22/22**) + `FeedbackIT` (**26/26**) + `FeedbackProgressIT` (**15/15**) + `VisitorIT` (**23/23**) + 4 ca nâng cấp trước đó (`CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01+qa02`) → **90/90 Đạt, 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS`**.
  - Ngữ cảnh hồi quy toàn bộ `-Pintegration`: lượt chạy đầy đủ ban đầu (453 tests) dùng quyền CI `bluemoon_it.*` và múi giờ mặc định `UTC+7` của `mysqld` Windows sau 17:00 VN phát sinh 32 Errors + 2 Failures ở các suite hóa đơn/thanh toán (`INVALID_PAID_ON` lệch ngày UTC), 8 Skips có chủ đích (`CREATE DATABASE`) và 1 Fail môi trường đã biết trên MySQL `9.7.4` ở `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` (đạt trên MySQL `8.4` của CI). Sau khi đặt `SET GLOBAL time_zone = '+00:00'` khớp MySQL UTC của CI và chạy lại cả 5 class hóa đơn/thanh toán (`ResidentInvoiceIT`, `PaymentConcurrencyIT`, `PaymentConfirmationIT`, `PaymentFlowIT`, `PaymentRequestIT`) đạt **80/80 Pass, 0 Failures, 0 Errors** (1 Skip `PaymentConfirmationIT#qa26` dưới quyền CI).
- **Số liệu trực tiếp cho V2-32:**
  - `FeedbackIT`: **26/26 Đạt** (gồm cả `qa02_migrateFrom18`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `FBK-01.1` | Ràng buộc CSDL bảng `feedback` và `feedback_images` (`V19`) (`qa01`) | ✅ Đạt | `FeedbackIT#qa01_schemaConstraints` |
| `FBK-01.2` | Nâng cấp schema từ `V18` có dữ liệu hộ/tài khoản lên `V19`+ (`qa02`) | ✅ Đạt | `FeedbackIT#qa02_migrateFrom18` (đã chạy với quyền `CREATE DATABASE`) |
| `FBK-01.3` | Phân quyền, CSRF và thiếu hộ (`HOUSEHOLD_REQUIRED`) trên cả 6 endpoint (`qa04`) | ✅ Đạt | `FeedbackIT#qa04_rolesAndCsrf` |
| `FBK-01.4` | Cách ly sở hữu theo tài khoản gửi và chống lách qua đường dẫn mã hóa `%72esident` (`qa05`, HTTP `%72esident`) | ✅ Đạt | `FeedbackIT#qa05_ownerAndAdmin`, `FeedbackIT#encodedResidentPathsRespectOwner` |
| `FBK-02.1` | Gửi phản ánh hợp lệ (có 0 hoặc nhiều ảnh) và ghi audit `FEEDBACK_SUBMITTED` (`qa03`) | ✅ Đạt | `FeedbackIT#qa03_submitAndAudit` |
| `FBK-02.2` | Từ chối ảnh sai định dạng/rỗng và chuẩn hóa JPEG/PNG giả mạo header (`qa08`) | ✅ Đạt | `FeedbackIT#qa08_invalidImageAndMimeSpoof` |
| `FBK-02.3` | Giới hạn đầu vào `5.242.880` byte, `20.000.000` pixel, bom giải nén và đầu ra sau mã hóa (`qa09`, `qa10`) | ✅ Đạt | `FeedbackIT#qa09_inputAndPixelLimits`, `FeedbackIT#qa10_encodedSizeLimit` |
| `FBK-02.4` | Giới hạn multipart HTTP thật (`5 MiB`/file, `16 MiB`/request → `400 UPLOAD_TOO_LARGE`), số lượng 0–3 ảnh & phần tử sai (`qa11`, `qa21`) | ✅ Đạt | `FeedbackIT#qa11_imageCountAndParts`, `FeedbackIT#qa21_realMultipartLimits` |
| `FBK-02.5` | Validate `description`, từ chối `application/json` (`400 VALIDATION`) và xóa sạch EXIF/tEXt (`qa12`, `qa13`) | ✅ Đạt | `FeedbackIT#qa12_descriptionValidation`, `FeedbackIT#qa13_stripMetadata` |
| `FBK-03.1` | Trần 10 phản ánh/24 giờ trượt theo tài khoản (`qa22`) | ✅ Đạt | `FeedbackIT#qa22_rateLimitRollingWindow` |
| `FBK-03.2` | Gửi đồng thời chạm ngưỡng 10 bằng khóa hàng `users` (`FOR UPDATE`) (`qa23`) | ✅ Đạt | `FeedbackIT#qa23_simultaneousSubmissions` |
| `FBK-03.3` | Hộ `INACTIVE` (kể cả khi bị đổi trạng thái giữa giao dịch) bị `409`, vẫn xem phản ánh cũ (`qa15` + 2 ca race khóa hộ) | ✅ Đạt | `FeedbackIT#qa15_inactiveHousehold`, `FeedbackIT#inactiveCommittedAfterSnapshotIsRejected`, `FeedbackIT#householdStatusLockHeldUntilSubmitCommits` |
| `FBK-03.4` | Cư dân chuyển sang hộ mới vẫn giữ quyền xem phản ánh cũ (`qa24`) | ✅ Đạt | `FeedbackIT#qa24_movingHouseholdKeepsOwnership` |
| `FBK-04.1` | Không rò rỉ chữ tự do/tên file/metadata ảnh ra log, `audit_log` hay lỗi (`qa16`) | ✅ Đạt | `FeedbackIT#qa16_noSensitiveLogs` |
| `FBK-04.2` | Lỗi ghi audit `FEEDBACK_SUBMITTED` / `FEEDBACK_PURGED` rollback toàn bộ giao dịch (`qa17`) | ✅ Đạt | `FeedbackIT#qa17_auditRollback` |
| `FBK-04.3` | Dọn ảnh sau 90 ngày hoàn thành (`qa18`) | ✅ Đạt | `FeedbackIT#qa18_imageRetention` |
| `FBK-04.4` | Dọn chữ mô tả sau 12 tháng lịch giờ Việt Nam và giữ nguyên dòng (`qa19`) | ✅ Đạt | `FeedbackIT#qa19_descriptionRetention` |
| `FBK-05.1` | Phân trang, lọc tham số, header phản hồi ảnh và toàn vẹn BLOB >4 MiB (`qa06`, `qa07`, `qa20`) | ✅ Đạt | `FeedbackIT#qa06_paginationAndFilters`, `FeedbackIT#qa07_imageHeadersAndBytes`, `FeedbackIT#qa20_blobIntegrity` |
| `FBK-06.1` | `FBK-M-01` — Backup & nạp lại BLOB `5.242.880` byte bằng `mysqldump --hex-blob` trên schema tạm | ⬜ Chưa thực thi | Không chạy lại lệnh `mysqldump --hex-blob` thủ công trong đợt xác minh cục bộ ngày 12/12 này (theo [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md), mục này đã từng được kiểm chứng ngày 12/12) |
| `FBK-06.2` | `FBK-M-02` — Giao diện gửi phản ánh kèm tối đa 3 ảnh trên điện thoại thật qua Vercel & Funnel (`V2-60`) | ⛔ Bị chặn | Giao diện cư dân thuộc tác vụ `V2-60` chưa triển khai trên `main@f919012` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Khóa giải mã ảnh toàn cục (`synchronized`):** Giải mã ảnh dùng khóa `synchronized` dùng chung toàn tiến trình để giữ trần bộ nhớ ~`160 MB`; ảnh sai định dạng không bị tính vào hạn mức 10 phản ánh/24 giờ.
2. **Truy vấn N+1 và độ nhạy timeout test đồng thời:** Danh sách phản ánh phân trang truy vấn danh sách ảnh theo từng dòng (tối đa 20 phản ánh/trang, chưa gom batch); bài test `qa22` và khóa hộ sử dụng timeout `300ms` để kiểm chứng hành vi đồng thời.
3. **Truyền `description` qua query string & xử lý ảnh EXIF:** Spring `@RequestParam` vẫn chấp nhận `description` truyền qua query string nếu không gửi trong multipart body; quá trình mã hóa lại xóa sạch EXIF/tEXt nhưng **không tự xoay ảnh theo EXIF orientation**, nên ảnh chụp dọc từ điện thoại có thể hiển thị nằm ngang.
4. **Ràng buộc `CHECK` `V19` theo collation & khoảng trống chưa kiểm:** Ràng buộc `CHECK` ở `V19` không phân biệt hoa/thường theo collation của cột; kịch bản phục hồi backup (`V2-R3`) và luồng upload thực tế tối đa `3×5 MiB` qua Vercel/Tailscale Funnel (`V2-60`) hiện chưa kiểm chứng end-to-end.
