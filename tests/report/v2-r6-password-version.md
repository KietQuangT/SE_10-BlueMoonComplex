# Báo cáo kiểm thử chi tiết: Đóng race đổi mật khẩu và đăng nhập đồng thời (V2-R6)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-r6-password-version.md`](../cases/v2-r6-password-version.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 12 ca từ `PWV-01.1` đến `PWV-03.3` của tác vụ đóng race đổi mật khẩu và đăng nhập đồng thời bằng `password_version` (Task `V2-R6`, `Q2-17`, quyết định **D34**, `V25__password_version.sql`). Toàn bộ 9 ca tự động (`PWV-01.1` – `PWV-02.5`) **Đạt** qua `PasswordChangeIT` (**13/13**, 0 bỏ qua); 3 ca biên/môi trường mở trong `TASKS.md` (`PWV-03.1`–`PWV-03.3`) giữ trạng thái **Chưa thực thi**.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **12** |
| Số ca Đạt (Pass) | **9** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **3** |
| **Tỷ lệ Đạt** | **75.00%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy (ngày 16/12/2026, `main` tại commit `40105db`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper (`mvnw.cmd`).
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3321` với `--default-time-zone=+00:00`, schema trống `bluemoon_it` (áp Flyway `V1`–`V25`, đã cấp quyền `CREATE DATABASE` để chạy `qa06` không skip, dọn sạch sau khi hoàn tất).
- **Lệnh và kết quả thực thi thực tế:**
  - Backend Unit/WebMvc (`.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`): **531/531 Đạt**, 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS`.
  - Package backend (`.\mvnw.cmd -B -ntp -DskipTests package`): **`BUILD SUCCESS`**.
  - Tổ hợp integration mục tiêu (`.\mvnw.cmd -B -ntp -Pintegration "-Dit.test=PasswordChangeIT,VisitorIT,EquipmentIT" "-DfailIfNoTests=true" failsafe:integration-test failsafe:verify`): **58/58 Đạt** (`PasswordChangeIT` **13/13**, `VisitorIT` **23/23**, `EquipmentIT` **22/22**), 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS`.
- **Số liệu trực tiếp cho V2-R6:**
  - `PasswordChangeIT`: **13/13 Đạt** (bao gồm `qa06_migrationPreservesExistingUsers`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `PWV-01.1` | Nâng cấp schema từ `V24` có dữ liệu `users` lên `V25__password_version.sql` (`qa06`) | ✅ Đạt | `PasswordChangeIT#qa06_migrationPreservesExistingUsers` (đã chạy với quyền `CREATE DATABASE`) |
| `PWV-01.2` | Đọc lại `AuthenticatedUser` được serialize từ session trước khi deploy `V25` (`qa07`) | ✅ Đạt | `PasswordChangeIT#qa07_oldSerializedSessionRemainsReadable` |
| `PWV-01.3` | Vòng đời tăng `password_version` & không rò rỉ ra JSON `/auth/login`, `/auth/me` (`qa04`) | ✅ Đạt | `PasswordChangeIT#qa04_passwordVersionLifecycle` |
| `PWV-01.4` | Rollback `password_version` & `password_hash` khi ghi `AuditService` (`SESSIONS_REVOKED`) lỗi (`qa05`, S03 rollback) | ✅ Đạt | `PasswordChangeIT#qa05_versionRollsBackWithAuditFailure`, `PasswordChangeIT#auditFailureRollsBackEverything` |
| `PWV-02.1` | Đăng nhập bằng mật khẩu cũ ngay trước đổi mật khẩu nhưng tạo session muộn (`qa01`) | ✅ Đạt | `PasswordChangeIT#qa01_lateSessionIsRejected` |
| `PWV-02.2` | Đăng nhập đồng thời phải chờ khóa hàng `FOR UPDATE` của giao dịch đổi mật khẩu (`qa02`) | ✅ Đạt | `PasswordChangeIT#qa02_loginWaitsForPasswordChange` |
| `PWV-02.3` | Vô hiệu hóa và xóa sạch mọi session lệch `password_version` trên `/auth/me` và `/change-password` (`qa03`) | ✅ Đạt | `PasswordChangeIT#qa03_staleSessionsAreInvalidated` |
| `PWV-02.4` | Cookie lệch `password_version` bị chặn ngay ở request đầu trên cả endpoint public/session (`/csrf`, `/login`, `/logout`) (`qa03b`) | ✅ Đạt | `PasswordChangeIT#qa03b_staleCookieIsRejectedOnFirstRequest` |
| `PWV-02.5` | Hồi quy luồng đổi mật khẩu `S03`: thu hồi 3 cookie + che `mock_emails`, ép đổi khi cấp mới, 2 đổi đồng thời & khóa sai pass cũ (4 ca S03) | ✅ Đạt | `PasswordChangeIT#threeCookiesAreRevokedAndTemporaryMailIsRedacted`, `provisionedAccountCanCompleteMandatoryChange`, `concurrentChangesHaveOneWinner`, `incorrectOldPasswordCommitsCounterAndLocksNonAdmin` |
| `PWV-03.1` | Vô hiệu hóa (`INACTIVE`) rồi mở lại tài khoản không làm tăng `password_version` | ⬜ Chưa thực thi | Chưa có test riêng cho chuyển trạng thái `INACTIVE → ACTIVE` ở `V2-R6` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |
| `PWV-03.2` | Thứ tự ưu tiên `403 CSRF` trước `401` trên `POST` với cookie lệch + gửi lại đúng cookie lệch sau `401` đầu tiên | ⬜ Chưa thực thi | Thứ tự `403 CSRF` trước `401` suy từ cấu hình filter; sau `401` đầu tiên `PasswordChangeIT` mới kiểm bằng đăng nhập mới ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |
| `PWV-03.3` | Deploy thực tế khi vẫn còn session đang sống trước `V25` & cơ chế tự làm mới CSRF của `frontend/src/api/client.ts` | ⬜ Chưa thực thi | Hành vi tự lấy lại token CSRF của `client.ts` mới đối chiếu bằng đọc code, chưa chạy E2E trên deploy thật có session sống trước nâng cấp ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md)) |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Hành vi skip ở CI & bảo trì ca nâng cấp:** Giống các ca nâng cấp khác, `PasswordChangeIT#qa06` sẽ tự skip (`Assumptions.abort`) khi chạy dưới tài khoản MySQL của CI không có quyền `CREATE DATABASE`; các ca nâng cấp cũ so khớp `SELECT * FROM users` cũng cần rà nếu có migration sau tiếp tục thay đổi cột của bảng `users`.
2. **Các điểm bàn giao Frontend & biên còn mở (`PWV-03.1`–`PWV-03.3`):** Theo [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md), cookie lệch `password_version` làm `POST /login` đầu tiên trả `401` `"Chưa xác thực"`, sau đó token CSRF cũ nhận `403` và `frontend/src/api/client.ts` tự lấy token mới (mới kiểm tra bằng đọc mã, chưa chạy thử trên bản deploy có session sống từ trước).
