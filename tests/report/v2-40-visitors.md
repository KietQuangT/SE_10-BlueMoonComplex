# Báo cáo kiểm thử chi tiết: Đăng ký trước khách thăm (V2-40)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-40-visitors.md`](../cases/v2-40-visitors.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 22 ca từ `VIS-01.1` đến `VIS-05.6` của phân hệ đăng ký khách thăm cho hộ, giới hạn 10 lượt/hộ/ngày giờ Việt Nam, tra cứu/ẩn/dọn dữ liệu sau 30 ngày cùng toàn bộ giao diện cư dân & `ADMIN` (Task `V2-40` + PR `#133` giao diện khách thăm, `PBI-009`, `US-032`, quyết định **D50**, `V21__visitors.sql`). 16 ca backend (`VIS-01.1` – `VIS-04.4`) Đạt qua `VisitorIT` (**23/23** trên `main@40105db`); 5 ca giao diện tự động (`VIS-05.1` – `VIS-05.5`) Đạt qua 5 tệp Vitest/RTL (**148/148** tests Pass); ca `VIS-05.6` (kiểm 18 bước trên điện thoại thật tại [`v2-40-visitor-phone-checklist.md`](../cases/v2-40-visitor-phone-checklist.md)) giữ trạng thái **Chưa thực thi**.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **22** |
| Số ca Đạt (Pass) | **21** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **95.45%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Cập nhật chạy lại cả Backend + Frontend UI (ngày 16/12/2026, `main` tại commit `40105db`):**
  - **Frontend (`frontend/`):** Windows, Node.js, Vitest `3.2.7` (`jsdom`), `tsc -b`, Vite `6.4.5`.
    - Chạy trực tiếp 5 tệp kiểm thử giao diện khách thăm (`npm test -- --reporter=verbose src/test/v2-40-visitors.test.tsx src/test/visitor-validation.test.tsx src/test/visitors-api.test.ts src/test/visitors-draft.test.tsx src/test/visitors-routes.test.tsx`): **5/5 tệp, 148/148 tests Đạt** (`v2-40-visitors.test.tsx`: **60/60**, `visitor-validation.test.tsx`: **32/32**, `visitors-api.test.ts`: **26/26**, `visitors-routes.test.tsx`: **20/20**, `visitors-draft.test.tsx`: **10/10**).
    - Toàn bộ suite frontend (`npm test -- --maxWorkers=1`): **75/75 tệp, 820/820 tests Đạt**, 0 failures.
    - Build production (`npm run build` — `tsc -b && vite build`): **Thành công** trong `2.62s` (`dist/index.html 1.39 kB`, `dist/assets/index-CtfI5r8g.css 142.13 kB`, `dist/assets/index-BXjnlImr.js 933.28 kB`).
  - **Backend (`backend/`):** Windows, JDK `21.0.13` (Temurin), `mysqld 9.7.4` cô lập trên `127.0.0.1:3321` với `--default-time-zone=+00:00` (áp Flyway `V1`–`V25`, đã cấp quyền `CREATE DATABASE` để `qa17_upgradeFrom20` chạy không skip, dọn sạch sau khi hoàn tất):
    - Unit/WebMvc (`.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`): **531/531 Đạt**, `.\mvnw.cmd -B -ntp -DskipTests package`: **`BUILD SUCCESS`**.
    - Tổ hợp integration mục tiêu (`PasswordChangeIT,VisitorIT,EquipmentIT`): **58/58 Đạt** (`VisitorIT` **23/23**, `EquipmentIT` **22/22**, `PasswordChangeIT` **13/13**), 0 failures, 0 errors, 0 skipped.
- **Lịch sử nền Backend trước đó (ngày 12/12/2026, `main` tại commit `f919012`, MySQL `9.7.4` `127.0.0.1:3319`):**
  - Tổ hợp mục tiêu (`EquipmentIT` 22/22 + `FeedbackIT` 26/26 + `FeedbackProgressIT` 15/15 + `VisitorIT` 23/23 + 4 ca nâng cấp) đạt **90/90**; hồi quy full `-Pintegration` trên Windows `UTC+7` gặp 32 Errors + 2 Failures (`INVALID_PAID_ON`), sau khi đặt `SET GLOBAL time_zone = '+00:00'` chạy lại 5 class thanh toán đạt **80/80**, giữ 1 Fail môi trường đã biết trên MySQL `9.7.4` tại `NotificationIT:176`.
- **Số liệu trực tiếp cho V2-40:**
  - Backend `VisitorIT`: **23/23 Đạt** (gồm `qa17_upgradeFrom20` trên schema tới `V25`).
  - Frontend `V2-40`: **5/5 tệp, 148/148 tests Đạt**.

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
| `VIS-05.1` | Lớp API, chuẩn hóa/validate giờ Việt Nam & bản nháp theo tài khoản/hộ | ✅ Đạt | `visitors-api.test.ts` (**26/26 Pass**), `visitor-validation.test.tsx` (**32/32 Pass**), `visitors-draft.test.tsx` (**10/10 Pass**) |
| `VIS-05.2` | Route guard 3 vai trò, menu điều hướng, 4 tab đáy cư dân, lối tắt `Hộ gia đình của tôi` & chế độ `demo` | ✅ Đạt | `visitors-routes.test.tsx` (**20/20 Pass**) |
| `VIS-05.3` | Màn hình danh sách & form `RESIDENT`: phân trang, hộ `INACTIVE`/chưa gắn hộ, trần 10 lượt, chống gửi đôi & escape HTML/ký tự ẩn (**D50**) | ✅ Đạt | `v2-40-visitors.test.tsx` (các ca danh sách & form cư dân — nằm trong **60/60 Pass**) |
| `VIS-05.4` | Xử lý hết phiên `401` (gồm `UI-11` bỏ qua 401 muộn) & kết quả bất định không tự gửi lại | ✅ Đạt | `v2-40-visitors.test.tsx` (các ca `401`, `UI-11`, mất phản hồi/5xx — nằm trong **60/60 Pass**) |
| `VIS-05.5` | Sổ đăng ký `ADMIN` & xác nhận dọn dữ liệu quá 30 ngày | ✅ Đạt | `v2-40-visitors.test.tsx` (các ca `AdminVisitorsPage` & `Dọn dữ liệu cũ` — nằm trong **60/60 Pass**) |
| `VIS-05.6` | Kiểm thử 18 bước giao diện & thao tác thực tế trên điện thoại thật theo [`v2-40-visitor-phone-checklist.md`](../cases/v2-40-visitor-phone-checklist.md) | ⬜ Chưa thực thi | Đã lập checklist 18 bước tại [`v2-40-visitor-phone-checklist.md`](../cases/v2-40-visitor-phone-checklist.md), chờ kiểm trực tiếp trên thiết bị di động thật (`NFR-006`) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md` & `docs/VALIDATION.md`)

1. **Mức đáp ứng `PBI-009`:** `V2-40` hiện đạt một phần theo quyết định **D50** (chưa có vai trò Bảo vệ / `Guard` và chưa có thông báo cho `ADMIN` khi cư dân đăng ký khách).
2. **Yêu cầu escape ở Frontend (**D50**) & giới hạn Tomcat:** Trường `visitorName` chấp nhận ký tự điều khiển RTL/control/ZWJ nên giao diện phải escape/render an toàn (`VisitorName`, gán nhãn `[U+202E]` và ký tự ẩn như soft hyphen, Hangul filler, tag chars); cấu hình `server.tomcat.max-swallow-size=32MB` được dùng để xử lý ngưỡng payload lớn.
3. **Nguy cơ deadlock chéo phân hệ & lưu trữ backup:** Nếu cùng một tài khoản vừa gửi phản ánh (`V2-32`) vừa đăng ký khách thăm (`V2-40`) đồng thời, thứ tự khóa ngược nhau giữa bảng `users` và `households` có thể gây deadlock (`500` và rollback sạch giao dịch); đồng thời bản sao lưu CSDL trước khi chạy `purge` vẫn lưu giữ tên/biển số khách quá 30 ngày (phạm vi rà soát của `V2-R3`).
4. **Giới hạn phần giao diện (`VIS-05.6` & ghi nhận từ `docs/VALIDATION.md`):** Chưa kiểm trên điện thoại thật, qua Vercel/Tailscale Funnel hay bằng trình đọc màn hình; trong repo hiện vẫn còn lưu ý `FeedbackComposerPage` (ở `V2-60`) vẫn giữ mẫu xử lý 401 muộn kiểu cũ chưa áp dụng sửa `UI-11` như `VisitorRegistrationPage`.
