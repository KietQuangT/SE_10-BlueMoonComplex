# Báo cáo kiểm thử chi tiết: Phương tiện theo hộ và phí gửi xe (V2-10)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-10-vehicles.md`](../cases/v2-10-vehicles.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 30 ca từ `VEH-01.1` đến `VEH-07.5` của backend quản lý phương tiện và phí gửi xe `PER_VEHICLE` (Task `V2-10`, WBS `3.1.1.1`, quyết định **D35**, **D37**, **D38**): phân quyền/CSRF/cách ly hộ, chuẩn hóa biển số, giới hạn số xe, ngừng/tái sử dụng biển, riêng tư biển số & audit nguyên tử, đua tranh đồng thời/chống deadlock và tích hợp phí xe vào kỳ thu. Giao diện xe thuộc `V2-60` nên nằm ngoài phạm vi báo cáo này.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **30** |
| Số ca Đạt (Pass) | **30** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **100.00%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt".** Toàn bộ 30 ca trong báo cáo này được xác nhận Đạt bằng các bài kiểm thử tự động (unit, `@WebMvcTest` và integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `877be01`. Chưa có thao tác thủ công trên trình duyệt vì giao diện xe (`V2-60`) chưa được phát triển.

- **Môi trường chạy (ngày 10/12/2026, `main` `877be01`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V13`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` của S13 dùng POSIX permissions không hỗ trợ Windows NTFS): **501 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify`: **223 integration tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS** trên MySQL thật (`V1`–`V13`).
- **Số liệu kiểm thử trực tiếp phân hệ V2-10 trong lượt chạy:**
  - `VehiclePlateTest`: **2/2 Pass**
  - `VehicleServiceTest`: **1/1 Pass**
  - `VehicleApiTest`: **3/3 Pass**
  - `AuditServiceTest`: **29/29 Pass** (gồm chặn khóa PII `plate`/`licensePlate`)
  - `FeeCalculatorTest`: **3/3 Pass**
  - `BillingInputsTest`: **4/4 Pass**
  - `BillingPeriodServiceTest`: **14/14 Pass**
  - `VehicleIT`: **6/6 Pass** (integration MySQL thật, gồm `CapturedOutput` & đa luồng)
  - `VehicleFeeBillingIT`: **11/11 Pass** (integration MySQL thật, gồm 20 vòng đua `submit`/`issue` & chống deadlock)
  - `BillingSchemaIT`: **4/4 Pass** (integration MySQL thật kiểm chứng schema `V13`)

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `VEH-01.1` | ANON bị từ chối trên 4 endpoint xe (401/403) | ✅ Đạt | `VehicleApiTest#accessAndCsrf` |
| `VEH-01.2` | `ADMIN` thêm/ngừng/xem xe hộ, bị 403 trên `/resident/vehicles` | ✅ Đạt | `VehicleApiTest#accessAndCsrf`, `VehicleApiTest#validationAndSuccess` |
| `VEH-01.3` | `ACCOUNTANT` chỉ đọc `/households/{id}/vehicles`, bị 403 khi ghi/đọc cư dân | ✅ Đạt | `VehicleApiTest#accessAndCsrf` |
| `VEH-01.4` | `RESIDENT` chỉ xem xe `ACTIVE` hộ mình, `no-store`, chặn query/chưa gắn hộ | ✅ Đạt | `VehicleApiTest#accessAndCsrf`, `VehicleIT#residentOnlySeesActiveVehiclesForOwnHousehold`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-01.5` | Thao tác ghi thiếu/sai `X-CSRF-TOKEN` bị 403 | ✅ Đạt | `VehicleApiTest#accessAndCsrf` |
| `VEH-02.1` | Chuẩn hóa biển số hợp lệ độc lập locale (`tr-TR`) và giữ `Đ` | ✅ Đạt | `VehiclePlateTest#normalizesAndValidates`, `VehicleIT#limitsStopAndAuditKeepPlatePrivate` |
| `VEH-02.2` | Từ chối biển rỗng, `null`, < 4 hoặc > 15 ký tự, hoặc ký tự `/`, `_` | ✅ Đạt | `VehiclePlateTest#normalizesAndValidates`, `VehicleIT#limitsStopAndAuditKeepPlatePrivate`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-02.3` | Từ chối ký tự ngoài ASCII+`Đ`/`đ` trước khi viết hoa (`ß`, `ı`, `ﬁ`, `Ê`) | ✅ Đạt | `VehiclePlateTest#rejectsNonAsciiBeforeUppercasing` |
| `VEH-02.4` | Từ chối `vehicleType` ngoài `CAR`/`MOTORBIKE` hoặc body sai | ✅ Đạt | `VehicleApiTest#validationAndSuccess`, `VehicleApiTest#errorsNeverRepeatPlate` |
| `VEH-03.1` | Đăng ký đủ 3 xe máy và 2 ô tô `ACTIVE` trong cùng một hộ | ✅ Đạt | `VehicleIT#limitsStopAndAuditKeepPlatePrivate` |
| `VEH-03.2` | Vượt quá 2 ô tô hoặc 3 xe máy `ACTIVE` trả `409 VEHICLE_LIMIT_EXCEEDED` | ✅ Đạt | `VehicleIT#limitsStopAndAuditKeepPlatePrivate`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-03.3` | Trùng biển `ACTIVE` trả `409 VEHICLE_PLATE_EXISTS` | ✅ Đạt | `VehicleIT#duplicatePlateCanBeReusedAfterStop`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-03.4` | Collation `utf8mb4_0900_as_cs` phân biệt `MĐ12345` với `MD12345` | ✅ Đạt | `BillingSchemaIT#vehicleSchemaEnforcesActivePlateAndDistinctVietnameseLetter` |
| `VEH-03.5` | Thứ tự kiểm tra lỗi (`400 → 404 → INACTIVE → LIMIT → PLATE`) | ✅ Đạt | `VehicleServiceTest#validatesBeforeHouseholdAndChecksLimitBeforeDuplicate` |
| `VEH-04.1` | Ngừng xe giải phóng slot và phân biệt góc nhìn nhân sự vs cư dân | ✅ Đạt | `VehicleIT#limitsStopAndAuditKeepPlatePrivate`, `VehicleIT#residentOnlySeesActiveVehiclesForOwnHousehold` |
| `VEH-04.2` | Ngừng xe đã dừng (409), xe lạ (404), xem hộ lạ (404) | ✅ Đạt | `VehicleIT#limitsStopAndAuditKeepPlatePrivate`, `VehicleIT#duplicatePlateCanBeReusedAfterStop`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-04.3` | Tái sử dụng biển số sau khi ngừng cho hộ khác, giữ lịch sử cũ | ✅ Đạt | `VehicleIT#duplicatePlateCanBeReusedAfterStop` |
| `VEH-04.4` | Hộ `INACTIVE` cấm thêm xe mới (409) nhưng vẫn cho ngừng xe | ✅ Đạt | `VehicleIT#limitsStopAndAuditKeepPlatePrivate`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-05.1` | Biển số không rò rỉ ra response lỗi, log ứng dụng và `audit_log` | ✅ Đạt | `VehicleApiTest#errorsNeverRepeatPlate`, `VehicleIT#limitsStopAndAuditKeepPlatePrivate`, `VehicleIT#concurrentSamePlateHasOneWinner`, `VehicleIT#vehicleHttpErrorsAndUnlinkedResidentAreScoped` |
| `VEH-05.2` | `AuditService` chặn khóa `plate` và rollback giao dịch xe khi audit lỗi | ✅ Đạt | `AuditServiceTest#tuChoiKhoaPii`, `VehicleIT#auditFailureRollsBackCreation`, `VehicleIT#limitsStopAndAuditKeepPlatePrivate` |
| `VEH-05.3` | Ràng buộc CSDL bảng `vehicles` (`V13`): type, status, stopped, `active_plate` | ✅ Đạt | `BillingSchemaIT#vehicleSchemaEnforcesActivePlateAndDistinctVietnameseLetter` |
| `VEH-06.1` | Hai luồng đồng thời đăng ký cùng biển số: đúng 1 thắng | ✅ Đạt | `VehicleIT#concurrentSamePlateHasOneWinner` |
| `VEH-06.2` | Hai luồng đồng thời ngừng cùng một xe: đúng 1 thắng, 1 audit | ✅ Đạt | `VehicleIT#concurrentSamePlateHasOneWinner` |
| `VEH-06.3` | Hai luồng đồng thời thêm xe máy chạm ngưỡng 3: đúng 1 thắng | ✅ Đạt | `VehicleIT#concurrentSamePlateHasOneWinner` |
| `VEH-06.4` | Đếm xe kỳ thu song song với ngừng xe hộ `INACTIVE` không deadlock (20 vòng) | ✅ Đạt | `VehicleFeeBillingIT#countVehiclesDoesNotDeadlockWithStoppingVehicleOfInactiveHousehold` |
| `VEH-07.1` | Kỳ thu gộp số lượng `PER_VEHICLE` (`unit=VEHICLE`), bỏ qua xe dừng & hộ 0 xe | ✅ Đạt | `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued`, `BillingPeriodServiceTest#vehicleCountsProduceOneLineAndMissingRateBlocksSubmission` |
| `VEH-07.2` | Thiếu đơn giá `PER_VEHICLE` chỉ chặn khi hộ `ACTIVE` có xe `ACTIVE` loại đó | ✅ Đạt | `VehicleFeeBillingIT#missingVehicleRateBlocksOnlyWhenActiveVehiclesNeedIt`, `VehicleFeeBillingIT#missingVehicleRateLeavesDraftWithoutSubmission` |
| `VEH-07.3` | Đổi xe khi `PENDING_APPROVAL` chặn `issue`; rút & trình lại phát hành được | ✅ Đạt | `VehicleFeeBillingIT#changedVehicleCountsBlockIssue`, `VehicleFeeBillingIT#unusedVehicleRateDoesNotBlockIssue`, `VehicleFeeBillingIT#newlyAddedVehicleWithMissingRateRejectsIssueBeforeComparison` |
| `VEH-07.4` | Hóa đơn `ISSUED` bất biến khi xe/đơn giá tháng sau đổi; hủy kỳ lập lại tính mới | ✅ Đạt | `VehicleFeeBillingIT#vehicleCountsAreSnapshottedAndIssued` |
| `VEH-07.5` | Khóa `lockActiveForBilling` chặn thêm xe và 20 vòng đua `submit`/`issue` vs xe | ✅ Đạt | `VehicleFeeBillingIT#householdBillingLockBlocksAddingVehicleUntilCommit`, `VehicleFeeBillingIT#concurrentSubmitAndVehicleMutationAlwaysChecksSnapshot`, `VehicleFeeBillingIT#concurrentIssueAndStopNeverChangeIssuedLines` |

---

## 4. Phát hiện và quan sát

Không có ca Không đạt. Ghi nhận 3 điểm ngoài phạm vi backend hiện tại:

1. **Chưa có giao diện phương tiện (`V2-60`):** `frontend/src/` chưa có client API và màn hình cho `ADMIN` thêm/ngừng xe hay `RESIDENT` xem xe hộ mình; màn hình chi tiết hóa đơn cư dân (`ResidentBillingHistory.tsx:93-107`) hiện gắn cứng đơn vị `m²` cho mọi dòng ngoài `PER_HOUSEHOLD`.
2. **Xử lý khoảng trắng không ngắt (NBSP) trong biển số:** `VehiclePlate.normalize` dùng `\p{javaWhitespace}` nên ký tự `NBSP` (`\u00A0`) không bị loại bỏ trước bước kiểm tra và sẽ bị từ chối `400 VALIDATION` (đã ghi nhận từ review G2 `V2-10` trong `docs/sprint-2/TASKS.md`).
3. **Tài liệu chưa cập nhật sau merge:** `docs/SRS.md` chưa bổ sung các yêu cầu chức năng `FR` cho quản lý phương tiện và phí gửi xe.

---

## 5. Giới hạn đã biết

- Chưa có walkthrough giao diện trên trình duyệt (chờ `V2-60`).
- Chưa đo kế hoạch thực thi SQL (`EXPLAIN`) trên dữ liệu lớn cho truy vấn đếm/liệt kê xe, và chưa thử nâng cấp trực tiếp trên DB đã chứa sẵn dữ liệu `V12`.
- Chưa chạy `scripts/seed-demo.mjs` trực tiếp với backend đang chạy để kiểm chứng tạo đơn giá `MOTORBIKE_FEE`/`CAR_FEE` trên môi trường thật.
- Chạy trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
