# Báo cáo kiểm thử chi tiết: Mượn dụng cụ dùng chung (V2-41)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-41-equipment-bookings.md`](../cases/v2-41-equipment-bookings.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 21 ca từ `EQP-01.1` đến `EQP-06.6` của phân hệ quản lý danh mục dụng cụ dùng chung (`ADMIN`), đặt ca 1 giờ tròn giờ Việt Nam tối đa 7 ngày, giới hạn 2 đơn `BOOKED` sắp tới mỗi hộ, hủy đơn, ghi nhận trả, ngừng dụng cụ và toàn bộ giao diện cư dân & `ADMIN` (Task `V2-41` + PR `#135` giao diện mượn dụng cụ, `PBI-010`, `US-033`, quyết định **D51**, `V22__equipment.sql`). 15 ca backend (`EQP-01.1` – `EQP-05.1`) Đạt qua `EquipmentIT` (**22/22** trên `main@40105db`); 5 ca giao diện tự động (`EQP-06.1` – `EQP-06.5`) Đạt qua 5 tệp Vitest/RTL (**61/61** tests Pass); ca `EQP-06.6` (điện thoại thật `NFR-006` & rà lại ma trận hiển thị/bàn phím trên bản gộp `main`) giữ trạng thái **Chưa thực thi**.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **21** |
| Số ca Đạt (Pass) | **20** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **95.24%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Cập nhật chạy lại cả Backend + Frontend UI (ngày 16/12/2026, `main` tại commit `40105db`):**
  - **Frontend (`frontend/`):** Windows, Node.js, Vitest `3.2.7` (`jsdom`), `tsc -b`, Vite `6.4.5`.
    - Chạy trực tiếp 5 tệp kiểm thử giao diện mượn dụng cụ (`npm test -- --reporter=verbose src/test/equipment-api.test.ts src/test/equipment-booking.test.tsx src/test/equipment-qa-routes.test.tsx src/test/equipment-qa-writes.test.tsx src/test/equipment-time.test.ts`): **5/5 tệp, 61/61 tests Đạt** (`equipment-qa-writes.test.tsx`: **22/22**, `equipment-qa-routes.test.tsx`: **16/16**, `equipment-time.test.ts`: **9/9**, `equipment-booking.test.tsx`: **8/8**, `equipment-api.test.ts`: **6/6**).
    - Toàn bộ suite frontend (`npm test -- --maxWorkers=1`): **75/75 tệp, 820/820 tests Đạt**, 0 failures.
    - Build production (`npm run build` — `tsc -b && vite build`): **Thành công** trong `2.62s` (`dist/index.html 1.39 kB`, `dist/assets/index-CtfI5r8g.css 142.13 kB`, `dist/assets/index-BXjnlImr.js 933.28 kB`).
  - **Backend (`backend/`):** Windows, JDK `21.0.13` (Temurin), `mysqld 9.7.4` cô lập trên `127.0.0.1:3321` với `--default-time-zone=+00:00` (áp Flyway `V1`–`V25`, đã cấp quyền `CREATE DATABASE` để `qa22_upgradeFrom21` chạy không skip, dọn sạch sau khi hoàn tất):
    - Unit/WebMvc (`.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`): **531/531 Đạt**, `.\mvnw.cmd -B -ntp -DskipTests package`: **`BUILD SUCCESS`**.
    - Tổ hợp integration mục tiêu (`PasswordChangeIT,VisitorIT,EquipmentIT`): **58/58 Đạt** (`EquipmentIT` **22/22**, `VisitorIT` **23/23**, `PasswordChangeIT` **13/13**), 0 failures, 0 errors, 0 skipped.
- **Lịch sử nền Backend trước đó (ngày 12/12/2026, `main` tại commit `f919012`, MySQL `9.7.4` `127.0.0.1:3319`):**
  - Tổ hợp mục tiêu (`EquipmentIT` 22/22 + `FeedbackIT` 26/26 + `FeedbackProgressIT` 15/15 + `VisitorIT` 23/23 + 4 ca nâng cấp) đạt **90/90**; hồi quy full `-Pintegration` trên Windows `UTC+7` gặp 32 Errors + 2 Failures (`INVALID_PAID_ON`), sau khi đặt `SET GLOBAL time_zone = '+00:00'` chạy lại 5 class thanh toán đạt **80/80**, giữ 1 Fail môi trường đã biết trên MySQL `9.7.4` tại `NotificationIT:176`.
- **Số liệu trực tiếp cho V2-41:**
  - Backend `EquipmentIT`: **22/22 Đạt** (gồm `qa22_upgradeFrom21` trên schema tới `V25`).
  - Frontend `V2-41`: **5/5 tệp, 61/61 tests Đạt**.

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `EQP-01.1` | Ràng buộc schema `equipment` và `equipment_bookings` (`V22`) (`qa21`) | ✅ Đạt | `EquipmentIT#qa21_schema` |
| `EQP-01.2` | Nâng cấp schema từ `V21` có dữ liệu hộ/người/khách thăm lên `V22` (`qa22`) | ✅ Đạt | `EquipmentIT#qa22_upgradeFrom21` (đã chạy với quyền `CREATE DATABASE`) |
| `EQP-01.3` | Phân quyền, CSRF, `HOUSEHOLD_REQUIRED`, ẩn 404 hộ khác & chống vượt quyền qua `%72esident`/`%65quipment` (`qa18`, `qa19`) | ✅ Đạt | `EquipmentIT#qa18_permissions`, `EquipmentIT#qa19_encodedPaths` |
| `EQP-02.1` | `ADMIN` tạo dụng cụ (trùng tên không phân biệt hoa/thường → `409 EQUIPMENT_NAME_EXISTS`, phân biệt dấu) (`qa01`) | ✅ Đạt | `EquipmentIT#qa01_createEquipment` |
| `EQP-02.2` | Ngừng dụng cụ giữ đơn cũ, chặn đặt mới (`EQUIPMENT_STOPPED`), cho tạo lại cùng tên (`qa13`) | ✅ Đạt | `EquipmentIT#qa13_stopEquipment` |
| `EQP-02.3` | Đua đồng thời giữa ngừng món (`stop`) và đặt ca (`book`) (`qa14`) | ✅ Đạt | `EquipmentIT#qa14_stopWhileBooking` |
| `EQP-03.1` | Đặt ca thành công, từ chối body sai, thiếu/sai kiểu JSON, khóa lạ & trần 16 KB (`qa02`, `qa03`) | ✅ Đạt | `EquipmentIT#qa02_book`, `EquipmentIT#qa03_invalidBodies` |
| `EQP-03.2` | Cửa sổ đặt ca: 1 giờ tròn giờ VN, sau hiện tại và tối đa `+7 ngày` (`qa04`) | ✅ Đạt | `EquipmentIT#qa04_timeWindow` |
| `EQP-03.3` | Chống trùng khung giờ (`EQUIPMENT_SLOT_TAKEN`) và 2 luồng đặt đồng thời cùng ca (`qa05`, `qa06`) | ✅ Đạt | `EquipmentIT#qa05_slotTaken`, `EquipmentIT#qa06_concurrentSameSlot` |
| `EQP-03.4` | Trần `2` đơn `BOOKED` sắp tới mỗi hộ và đua đồng thời chạm ngưỡng 2 (`qa07`, `qa08`) | ✅ Đạt | `EquipmentIT#qa07_householdLimit`, `EquipmentIT#qa08_concurrentLimit` |
| `EQP-04.1` | Hủy đơn trước giờ bắt đầu nhả slot cho đặt lại và chặn hủy từ giờ bắt đầu (`qa09`, `qa10`) | ✅ Đạt | `EquipmentIT#qa09_cancelThenRebook`, `EquipmentIT#qa10_cancelDeadline` |
| `EQP-04.2` | `ADMIN` ghi nhận trả từ giờ bắt đầu, chặn trả sớm và cập nhật có điều kiện (`qa11`, `qa12`) | ✅ Đạt | `EquipmentIT#qa11_giveBack`, `EquipmentIT#qa12_conditionalUpdate` |
| `EQP-04.3` | Hộ `INACTIVE` (kể cả chuyển `INACTIVE` lúc đang khóa) cấm đặt mới nhưng vẫn xem & hủy (`qa15`) | ✅ Đạt | `EquipmentIT#qa15_inactiveHousehold` |
| `EQP-04.4` | Lịch slot đã chiếm (`?date=YYYY-MM-DD`, ẩn hộ) và danh sách đơn cư dân/`ADMIN` kèm phân trang/lọc (`qa16`, `qa17`) | ✅ Đạt | `EquipmentIT#qa16_takenSlots`, `EquipmentIT#qa17_lists` |
| `EQP-05.1` | Lỗi ghi audit ở cả 5 thao tác (`CREATE`, `BOOK`, `CANCEL`, `RETURN`, `STOP`) đều rollback hoàn toàn (`qa20`) | ✅ Đạt | `EquipmentIT#qa20_auditRollback` |
| `EQP-06.1` | Hợp đồng API mượn dụng cụ, chuẩn hóa giờ Việt Nam & hỗ trợ `safeText` | ✅ Đạt | `equipment-api.test.ts` (**6/6 Pass**), `equipment-time.test.ts` (**9/9 Pass**) |
| `EQP-06.2` | Màn hình cư dân: lưới 24 ca theo 4 khung giờ, `EQUIPMENT_SLOT_TAKEN`, hộ thiếu/`INACTIVE` & hủy đơn | ✅ Đạt | `equipment-booking.test.tsx` (các ca `ResidentEquipmentPage` & `ResidentEquipmentBookings` — nằm trong **8/8 Pass**), `equipment-qa-routes.test.tsx` (`UIQ-02`, `UIQ-03`) |
| `EQP-06.3` | Màn hình `ADMIN`: tạo/ngừng dụng cụ (100 Unicode code points) & danh sách đơn chỉ cho `Ghi trả` từ `slotStart` | ✅ Đạt | `equipment-booking.test.tsx` (các ca `AdminEquipmentBookings & AdminEquipmentPage` — nằm trong **8/8 Pass**), `equipment-qa-writes.test.tsx` (`UIQ-04`) |
| `EQP-06.4` | Route guard 3 vai trò, hết phiên `401`, ép đổi mật khẩu, `403`, chế độ `demo`, render text thuần & giữ 4 tab đáy | ✅ Đạt | `equipment-qa-routes.test.tsx` (**16/16 Pass**, gồm `UIQ-05`, `UIQ-06`, `UIQ-10`, `UIQ-11`) |
| `EQP-06.5` | Xử lý ghi bất định (mạng / `HTTP 503` không retry), cách ly cờ bất định theo tài khoản/hộ & không lưu token vào storage | ✅ Đạt | `equipment-qa-writes.test.tsx` (**22/22 Pass**, gồm `UIQ-07`, `UIQ-08`, `UIQ-09`) |
| `EQP-06.6` | Kiểm thử thực tế trên điện thoại thật (`NFR-006`) & chạy lại ma trận hiển thị/bàn phím đầy đủ trên bản gộp `main` | ⬜ Chưa thực thi | Chưa thử trên thiết bị di động thật (`NFR-006`), và ma trận hiển thị/bàn phím đầy đủ trước đó mới chạy ở bản trước gộp `main` (`15bb03c`) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md` & `docs/VALIDATION.md`)

1. **Kiểm tra không rò rỉ PII ra log:** Kiểm chứng không ghi PII ra log ở phân hệ `equipment` chủ yếu dựa trên rà soát tĩnh vì module không ghi application log.
2. **Thứ tự phản hồi & ưu tiên lỗi chưa tách ca riêng:** Thứ tự sắp xếp/bộ khóa trả về của `GET /equipment` và thứ tự ưu tiên lỗi giữa `HOUSEHOLD_INACTIVE` và `NOT_FOUND` hiện chưa có test riêng độc lập.
3. **Khả năng deadlock đồng thời & chéo luồng:** Khi `cancel` hoặc `return` chạy đồng thời với `book` trên cùng một dụng cụ, hoặc khi cùng tài khoản thực hiện luồng khóa chéo `users` → `households` đồng thời với phân hệ khác, có thể phát sinh deadlock (`500`, rollback sạch toàn bộ giao dịch).
4. **Giới hạn phần giao diện (`EQP-06.6` & ghi nhận từ `docs/VALIDATION.md`):** Chưa thử trên thiết bị điện thoại thật (`NFR-006`); ma trận hiển thị/bàn phím đầy đủ chạy ở commit `15bb03c` trước khi gộp `main`; màn `ADMIN` trên desktop dùng nút `36px` theo quy ước chung của thanh phân trang; và `npm audit` vẫn ghi nhận 4 lỗ hổng có sẵn từ thư viện `main` (`package*.json` không đổi).
