# Ca kiểm thử đóng race đổi mật khẩu và đăng nhập đồng thời (V2-R6 / D34)

- **Tác vụ:** `V2-R6` — Đóng race đổi mật khẩu và đăng nhập đồng thời bằng `password_version` (`Q2-17`, **D34**)
- **Quyết định & Đặc tả:** **D34** trong [docs/DECISIONS.md](../../docs/DECISIONS.md), [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), `V25__password_version.sql`
- **Bằng chứng nguồn đối chiếu:** [PasswordChangeIT.java](../../backend/src/test/java/vn/edu/se10/bluemoon/identity/PasswordChangeIT.java) (`qa01`–`qa07` + 4 ca S03), [docs/sprint-2/TASKS.md](../../docs/sprint-2/TASKS.md)
- **Kiến trúc & Quy chuẩn:** [tests/README.md](../README.md), [docs/VALIDATION.md](../../docs/VALIDATION.md)

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V25__password_version.sql`, dùng `SPRING_SESSION` lưu DB và `CurrentAccountFilter` kiểm tra phiên bản mật khẩu mỗi request.
2. **Dữ liệu giả lập & Bảo mật:** Mật khẩu mẫu dùng fixture test (`Temporary1!`, `Changed2!`), dùng `<CSRF_TOKEN>`; không ghi mật khẩu thô, token hay `password_version` ra phản hồi API/log.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-r6-password-version.md](../report/v2-r6-password-version.md).

---

## Mục lục bộ ca kiểm thử (12 ca)

- **Nhóm 1: Migration `V25`, tương thích session serialize & vòng đời `password_version`** (`PWV-01.1` – `PWV-01.4`)
- **Nhóm 2: Đóng race đăng nhập/đổi mật khẩu, thu hồi session lệch & hồi quy S03** (`PWV-02.1` – `PWV-02.5`)
- **Nhóm 3: Các ca biên & xác minh môi trường chạy thật còn mở (`TASKS.md`)** (`PWV-03.1` – `PWV-03.3`)

---

## Nhóm 1: Migration `V25`, tương thích session serialize & vòng đời `password_version`

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `PWV-01.1` | Nâng cấp schema từ `V24` có dữ liệu `users` lên `V25__password_version.sql` (`qa06`) | CSDL | Bảo toàn dữ liệu `users` (`password_hash`, `status`); cột `password_version` có kiểu `INT NOT NULL DEFAULT 0` và user cũ khởi tạo ở `0` |
| `PWV-01.2` | Đọc lại `AuthenticatedUser` được serialize từ session trước khi deploy `V25` (`qa07`) | Hệ thống | Deserialize payload Base64 cũ (không có field `passwordVersion`) thành công và gán mặc định `passwordVersion() == 0` |
| `PWV-01.3` | Vòng đời tăng `password_version` & không rò rỉ ra JSON `/auth/login`, `/auth/me` (`qa04`) | ACCOUNTANT | Sai mật khẩu cũ/mật khẩu yếu/đăng nhập sai không làm tăng `password_version`; đổi mật khẩu thành công mới tăng (`0 → 1 → 2`); `/auth/login` và `/auth/me` không chứa trường `passwordVersion` |
| `PWV-01.4` | Rollback `password_version` & `password_hash` khi ghi `AuditService` (`SESSIONS_REVOKED`) lỗi (`qa05`, S03 rollback) | Hệ thống | Lỗi audit trả `500`, `password_version` giữ nguyên `0`, `password_hash` không đổi và session hiện tại vẫn truy cập được `/auth/me` (`200`) |

## Nhóm 2: Đóng race đăng nhập/đổi mật khẩu, thu hồi session lệch & hồi quy S03

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `PWV-02.1` | Đăng nhập bằng mật khẩu cũ ngay trước đổi mật khẩu nhưng tạo session muộn (`qa01`) | ACCOUNTANT | Luồng login vượt kiểm tra mật khẩu trước khi `change-password` commit → tạo cookie mới `v=0`, nhưng request đầu tiên dùng cookie đó tới `/auth/me` bị `401` (`Chưa xác thực`), xóa sạch session trễ, chỉ cho đăng nhập lại bằng mật khẩu mới |
| `PWV-02.2` | Đăng nhập đồng thời phải chờ khóa hàng `FOR UPDATE` của giao dịch đổi mật khẩu (`qa02`) | ACCOUNTANT | Luồng login bị chặn khi `change-password` đang giữ khóa và ghi `SESSIONS_REVOKED`; sau khi đổi mật khẩu commit (`204`), login dùng mật khẩu cũ nhận `401` và `SPRING_SESSION` giữ `0` dòng |
| `PWV-02.3` | Vô hiệu hóa và xóa sạch mọi session lệch `password_version` trên `/auth/me` và `/change-password` (`qa03`) | ACCOUNTANT | Khi `password_version` tăng trong DB, mọi session cũ bị từ chối `401` `application/problem+json` (không trừ sai `failed_login_count`, không đổi mật khẩu, không ảnh hưởng session user khác) và dòng `SPRING_SESSION` bị xóa sạch |
| `PWV-02.4` | Cookie lệch `password_version` bị chặn ngay ở request đầu trên cả endpoint public/session (`/csrf`, `/login`, `/logout`) (`qa03b`) | ACCOUNTANT | Gửi cookie lệch tới `GET /api/v1/auth/csrf`, `POST /api/v1/auth/login` (dùng CSRF hợp lệ của session lệch), `POST /api/v1/auth/logout` đều trả `401` và dọn sạch `SPRING_SESSION` về `0` |
| `PWV-02.5` | Hồi quy luồng đổi mật khẩu `S03`: thu hồi 3 cookie + che `mock_emails`, ép đổi khi cấp mới, 2 đổi đồng thời & khóa sai pass cũ (4 ca S03) | ACCOUNTANT, ADMIN | Cấp mới bị `403 PASSWORD_CHANGE_REQUIRED` tới khi đổi pass; che nội dung email tạm cùng transaction; 2 yêu cầu đổi đồng thời chỉ 1 thành công `204` (`version=1`); sai pass cũ 5 lần khóa tài khoản thường nhưng không khóa `ADMIN` |

## Nhóm 3: Các ca biên & xác minh môi trường chạy thật còn mở (`TASKS.md`)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `PWV-03.1` | Vô hiệu hóa (`INACTIVE`) rồi mở lại tài khoản không làm tăng `password_version` | ADMIN | Trạng thái chuyển `INACTIVE → ACTIVE` giữ nguyên `password_version` trong bảng `users` |
| `PWV-03.2` | Thứ tự ưu tiên `403 CSRF` trước `401` trên `POST` với cookie lệch + gửi lại đúng cookie lệch sau `401` đầu tiên | Hệ thống | Request `POST` mang cookie lệch kèm thiếu/sai `X-CSRF-TOKEN` nhận `403` trước `401`; gửi lại cùng cookie lệch sau khi `401` đầu đã xóa `SPRING_SESSION` tiếp tục bị từ chối sạch |
| `PWV-03.3` | Deploy thực tế khi vẫn còn session đang sống trước `V25` & cơ chế tự làm mới CSRF của `frontend/src/api/client.ts` | Hệ thống / Frontend | Session phát hành trước deploy vẫn deserialize sạch (`version=0`); khi nhận `401`→`403` token cũ trên UI, `client.ts` tự lấy CSRF mới để đăng nhập lại không kẹt phiên |
