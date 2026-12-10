# Báo cáo kiểm thử chi tiết: Thông báo khẩn, chung và theo hộ (V2-30)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-30-notifications.md`](../cases/v2-30-notifications.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 24 ca từ `NTF-01.1` đến `NTF-07.1` của tính năng thông báo khẩn, chung và theo hộ (`ALL`, `HOUSEHOLD`, `ACCOUNT`) (Task `V2-30`, WBS `3.2.1.1`, `PBI-016`, quyết định **D39**, `FR-NTF-001`–`FR-NTF-003`, migration `V14__notifications.sql`). Phần backend được kiểm chứng đầy đủ; ca giao diện/điện thoại thật (`NTF-07.1`) bị chặn chờ triển khai UI tại `V2-60` theo **Q-12**.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **24** |
| Số ca Đạt (Pass) | **23** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **95.83%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Bị chặn".** 23 ca backend (`NTF-01.1` – `NTF-06.6`) được xác nhận Đạt bằng bài kiểm thử tự động (unit, `@WebMvcTest` và integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `115c3a2`. Ca `NTF-07.1` bị đánh dấu **Bị chặn (Blocked)** vì giao diện gửi/đọc thông báo và kiểm chứng trên điện thoại thật thuộc phạm vi `V2-60` (chưa có mã UI trong `frontend/src/`).

- **Môi trường chạy (ngày 10/12/2026, `main` `115c3a2`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V14`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` của S13 dùng POSIX permissions không hỗ trợ Windows NTFS): **509 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify`: **234 integration tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS** trên MySQL thật (`V1`–`V14`).
- **Số liệu kiểm thử trực tiếp phân hệ V2-30 trong lượt chạy:**
  - `NotificationApiTest`: **5/5 Pass**
  - `NotificationServiceTest`: **3/3 Pass**
  - `NotificationIT`: **11/11 Pass** (integration MySQL thật, gồm `CapturedOutput`, đa luồng idempotency & thu hồi đồng thời, rollback audit)
  - `AuditServiceTest`: **29/29 Pass**

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `NTF-01.1` | ANON gọi cả 4 endpoint thông báo trả `401` | ✅ Đạt | `NotificationApiTest#allFourRoutesRequireAuthenticationAndDenyWrongRoles` |
| `NTF-01.2` | Phân quyền `ADMIN`, `RESIDENT`, `ACCOUNTANT` trên 4 endpoint | ✅ Đạt | `NotificationApiTest#allFourRoutesRequireAuthenticationAndDenyWrongRoles` |
| `NTF-01.3` | Thao tác ghi thiếu CSRF và phương thức `PATCH`/`PUT`/`DELETE` trả `403` | ✅ Đạt | `NotificationApiTest#writesRequireCsrfAndUnsupportedMethodsAreDenied` *(ghi chú: mới khẳng định thiếu CSRF trên `POST /notifications` và các phương thức `PATCH`/`PUT`/`DELETE`; `POST .../revoke` thiếu CSRF dùng chung `SecurityConfig` nhưng chưa có assertion tách riêng trong `NotificationApiTest`)* |
| `NTF-01.4` | Từ chối tham số lạ, phân trang ngoài biên và cư dân chưa gắn hộ | ✅ Đạt | `NotificationApiTest#filtersRejectUnknownAndOutOfRangeParametersAndMissingHousehold` *(ghi chú: `?page=-1` được chặn bởi `NotificationService#validatePaging`, chưa có assertion riêng trong MockMvc)* |
| `NTF-02.1` | `POST /notifications` hợp lệ trả `201`; sai/thiếu `Idempotency-Key` trả `400 INVALID_IDEMPOTENCY_KEY` | ✅ Đạt | `NotificationApiTest#validAdminPostReturns201AndInvalidIdempotencyKeysReturn400`, `NotificationServiceTest#rejectsNonCanonicalKeysAndInvalidTargets` |
| `NTF-02.2` | Từ chối `targetType` ngoài hợp đồng và sai tổ hợp `householdId`/`userId` | ✅ Đạt | `NotificationApiTest#invalidPayloadsReturnValidationCode`, `NotificationServiceTest#rejectsNonCanonicalKeysAndInvalidTargets` |
| `NTF-02.3` | Từ chối `title`/`body` rỗng, `urgent=null` hoặc vượt 200/2000 Unicode code points | ✅ Đạt | `NotificationApiTest#invalidPayloadsReturnValidationCode`, `NotificationServiceTest#titleLengthUsesUnicodeCodePoints` |
| `NTF-02.4` | Dấu vân tay payload (`request_fingerprint`) phân biệt ranh giới `title` và `body` | ✅ Đạt | `NotificationServiceTest#fingerprintUsesFieldBoundaries` |
| `NTF-03.1` | Đích `HOUSEHOLD` không tồn tại (`404`) hoặc `INACTIVE` (`409`) | ✅ Đạt | `NotificationIT#ineligibleTargetsReturnSpecifiedErrorsWithoutWrites` |
| `NTF-03.2` | Đích `ACCOUNT` không tồn tại (`404`), `INACTIVE` hoặc không phải `RESIDENT` (`409`) | ✅ Đạt | `NotificationIT#ineligibleTargetsReturnSpecifiedErrorsWithoutWrites` |
| `NTF-03.3` | Ràng buộc CSDL bảng `notifications` (`V14`): `CHECK`, `UNIQUE`, `FK` | ✅ Đạt | `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey` |
| `NTF-04.1` | Gửi lại cùng `ADMIN`, cùng UUID, cùng payload trả `200`, kể cả khi đã thu hồi | ✅ Đạt | `NotificationIT#idempotencyIsPerAdminAndIncludesAllPayloadFields` |
| `NTF-04.2` | Tái dùng UUID với payload khác (`409 IDEMPOTENCY_CONFLICT`) và tách riêng theo `ADMIN` | ✅ Đạt | `NotificationIT#idempotencyIsPerAdminAndIncludesAllPayloadFields` |
| `NTF-04.3` | Hai luồng gửi đồng thời cùng key (10 vòng): đúng 1 bản ghi `201` + 1 `200`, 1 audit | ✅ Đạt | `NotificationIT#concurrentSameKeyCreatesOneRowAndOneAudit` |
| `NTF-05.1` | `ADMIN` thu hồi tin: cư dân không còn thấy, `ADMIN` vẫn thấy trạng thái `REVOKED` | ✅ Đạt | `NotificationIT#revokeIsVisibleToAdminAndAtomicForConcurrentRequests` |
| `NTF-05.2` | Thu hồi lần 2 (`409 NOTIFICATION_ALREADY_REVOKED`), `id` lạ (`404 NOTIFICATION_NOT_FOUND`) | ✅ Đạt | `NotificationIT#revokeIsVisibleToAdminAndAtomicForConcurrentRequests` |
| `NTF-05.3` | Hai luồng đồng thời thu hồi cùng tin: đúng 1 thắng (`200`), 1 xung đột (`409`), 1 audit | ✅ Đạt | `NotificationIT#revokeIsVisibleToAdminAndAtomicForConcurrentRequests` |
| `NTF-06.1` | Cách ly tin theo `ALL`/`HOUSEHOLD`/`ACCOUNT` và ẩn `createdBy`, `householdId`, `userId` | ✅ Đạt | `NotificationIT#audienceIsScopedAndResidentJsonHidesSenderAndTarget` |
| `NTF-06.2` | Cư dân `ACTIVE` ở hộ `INACTIVE` vẫn xem được tin `ALL` và tin `ACCOUNT` | ✅ Đạt | `NotificationIT#activeResidentInInactiveHouseholdStillSeesAllAndPersonalNotifications` |
| `NTF-06.3` | Cửa sổ 12 tháng lịch (giờ VN) ẩn tin cũ với cư dân nhưng giữ DB cho `ADMIN` | ✅ Đạt | `NotificationIT#residentCutoffIsCalendarTwelveMonthsAndKeepsRows` |
| `NTF-06.4` | Phân trang mặc định (`size=20`), `totalElements` và thứ tự mới nhất trước | ✅ Đạt | `NotificationIT#paginationAndOrderingReturnTwentyThenFive` |
| `NTF-06.5` | Audit theo whitelist cho gửi/thu hồi và rollback khi `AuditService` lỗi | ✅ Đạt | `NotificationIT#auditFailureRollsBackSendAndRevokeAndSuccessUsesWhitelist` |
| `NTF-06.6` | Nội dung thông báo không xuất hiện trong log, `audit_log` hoặc body lỗi | ✅ Đạt | `NotificationIT#contentNeverAppearsInLogsAuditOrErrorBodies` |
| `NTF-07.1` | Giao diện gửi/thu hồi/đọc thông báo khẩn và kiểm chứng trên điện thoại thật (`PBI-016`) | ⛔ Bị chặn | Chưa có UI trong `frontend/src/` (kiểm tra `git grep -i "notifications" -- frontend/` không có kết quả); chuyển phạm vi giao diện & demo điện thoại sang `V2-60` theo **Q-12** (`docs/sprint-2/TASKS.md`) |

---

## 4. Phát hiện và quan sát

1. **Giao diện và demo điện thoại thật bị chặn (`NTF-07.1`):** Theo **Q-12**, phần giao diện gửi/thu hồi của `ADMIN` và xem thông báo khẩn của `RESIDENT` trên điện thoại thật được tách sang `V2-60`; hiện `frontend/src/` chưa có client API hay màn hình thông báo.
2. **Hai sai lệch nhỏ đã được ghi nhận không chặn trong `D39`:**
   - Tham số kiểu không hợp lệ như `?page=abc` rơi vào `MethodArgumentTypeMismatchException` nên `NotificationApiAdvice` trả `400 VALIDATION` thay vì `INVALID_FILTER`.
   - Bổ sung `CurrentAccountService#exists` ngoài danh sách tệp ban đầu để phân biệt `404 ACCOUNT_NOT_FOUND` và `409 ACCOUNT_NOT_ELIGIBLE`.
3. **Chi tiết phủ test và lưu ý kỹ thuật còn lại (từ đối soát mã nguồn và `TASKS.md`):**
   - Trong `NotificationApiTest`, hai nhánh phụ là `POST /api/v1/notifications/{id}/revoke` thiếu CSRF token và `?page=-1` chưa có assertion HTTP tách riêng (đang được bảo vệ gián tiếp bởi `SecurityConfig` và `NotificationService#validatePaging`).
   - Cột `target_type` chưa dùng `ascii_bin`; truy vấn `NotificationRepository#listResident` dùng điều kiện `OR` cần đo kế hoạch thực thi khi đạt ngưỡng 10.000 bản ghi ở `V2-70`; kiểm tra trạng thái hộ/tài khoản đích không dùng khóa bi quan; chưa xác minh cấu hình Jackson khi payload chứa thuộc tính JSON lạ.
4. **Điểm tốt:** `docs/SRS.md` đã được cập nhật đầy đủ `FR-NTF-001`–`FR-NTF-003` (PR #69).

---

## 5. Giới hạn đã biết

- Chưa kiểm thử thủ công trên trình duyệt và điện thoại thật (chờ `V2-60`).
- Chưa đo hiệu năng truy vấn `listResident` trên dữ liệu lớn (10.000 dòng, dự kiến kiểm ở `V2-70`).
- Chưa thử nghiệm nâng cấp Flyway trực tiếp từ cơ sở dữ liệu `V13` đã có sẵn dữ liệu lên `V14`.
- Lượt chạy thực tế thực hiện trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
