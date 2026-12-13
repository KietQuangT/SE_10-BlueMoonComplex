# Báo cáo kiểm thử chi tiết: Mượn dụng cụ dùng chung (V2-41)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-41-equipment-bookings.md`](../cases/v2-41-equipment-bookings.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 16 ca từ `EQP-01.1` đến `EQP-06.1` của phân hệ quản lý danh mục dụng cụ dùng chung (`ADMIN`), đặt ca 1 giờ tròn giờ Việt Nam tối đa 7 ngày, giới hạn 2 đơn `BOOKED` sắp tới mỗi hộ, hủy đơn, ghi nhận trả & ngừng dụng cụ (Task `V2-41`, `PBI-010`, `US-033`, quyết định **D51**, `V22__equipment.sql`). Toàn bộ 15 ca backend (`EQP-01.1` – `EQP-05.1`) Đạt qua `EquipmentIT` (**22/22**); ca giao diện `EQP-06.1` **Bị chặn** vì phần UI thuộc `V2-60`.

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
- **Số liệu trực tiếp cho V2-41:**
  - `EquipmentIT`: **22/22 Đạt** (gồm cả `qa22_upgradeFrom21`).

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
| `EQP-06.1` | Giao diện `ADMIN` quản lý/ghi nhận trả dụng cụ & `RESIDENT` xem lịch ca trống/đặt/hủy (`V2-60`) | ⛔ Bị chặn | Giao diện quản trị & cư dân thuộc tác vụ `V2-60` chưa triển khai trên `main@f919012` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Kiểm tra không rò rỉ PII ra log:** Kiểm chứng không ghi PII ra log ở phân hệ `equipment` chủ yếu dựa trên rà soát tĩnh vì module không ghi application log.
2. **Thứ tự phản hồi & ưu tiên lỗi chưa tách ca riêng:** Thứ tự sắp xếp/bộ khóa trả về của `GET /equipment` và thứ tự ưu tiên lỗi giữa `HOUSEHOLD_INACTIVE` và `NOT_FOUND` hiện chưa có test riêng độc lập.
3. **Khả năng deadlock đồng thời & chéo luồng:** Khi `cancel` hoặc `return` chạy đồng thời với `book` trên cùng một dụng cụ, hoặc khi cùng tài khoản thực hiện luồng khóa chéo `users` → `households` đồng thời với phân hệ khác, có thể phát sinh deadlock (`500`, rollback sạch toàn bộ giao dịch).
4. **Phạm vi UI (`EQP-06.1`):** Giao diện `ADMIN` tạo/ngừng/ghi nhận trả và giao diện `RESIDENT` xem lịch slot/đặt/hủy thuộc `V2-60`.
