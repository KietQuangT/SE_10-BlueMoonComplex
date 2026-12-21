# Kiến trúc và quy ước

## Tổng thể
```mermaid
flowchart TD
  W["Trình duyệt cư dân / BQT / kế toán"] --> S["Spring Security: session, CSRF, quyền"]
  S --> A["REST controller / DTO"]
  A --> B["Application service / transaction"]
  B --> R["JPA repository"]
  R --> D[("MySQL: nghiệp vụ, audit, session")]
  B --> X["Adapter dịch vụ ngoài mô phỏng"]
```
Sơ đồ là kiến trúc đích v1; hiện có config, session, health, systeminfo, audit và đăng nhập/session/khóa tài khoản của `identity` (S01). Repository/bảng nghiệp vụ khác chỉ tạo trong task có AC đã chốt.

## Luồng request
Request → request ID → CORS/security/CSRF → controller validate DTO → service kiểm tra quyền đối tượng và quy tắc → repository trong transaction → DB → response DTO.
HTTP GET metadata mẫu bỏ qua DB; controller không cần repository giả. Filter mặc định được Spring đăng ký; request ID được trả qua header, không chứa dữ liệu cá nhân.
Các write có audit phải lưu thay đổi và audit thành công trong cùng transaction; nếu rollback không có bản ghi audit thành công giả.

## Module đích
`identity` (account/role/session), `residency` (hộ/nhân khẩu/khai báo), `billing` (đơn giá/kỳ thu/hóa đơn), `payment` (thu tiền/công nợ), `reporting` (Excel và gói chia sẻ đã duyệt).
Mỗi module chỉ tạo `api`, `application`, `persistence` và `domain` nếu có quy tắc domain riêng; không sinh hàng loạt interface rỗng.
`config` cho cấu hình, `common/error`, `common/web` và `common/audit` cho cơ chế chung thật sự dùng chung; không đưa nghiệp vụ vào common.
Giao tiếp `feedback` → `notification` áp dụng mẫu **Observer** của Spring (`ApplicationEventPublisher` phát `FeedbackProgressedEvent` → `@EventListener` trong `FeedbackNotificationListener`, chạy đồng bộ trong cùng `@Transactional` để bảo toàn rollback nguyên tử theo D48).

## Quy ước
- Package lowercase; class PascalCase; method/field camelCase; SQL snake_case (trừ bảng hạ tầng SPRING_SESSION theo thư viện).
- API `/api/v1`, danh từ số nhiều, JSON camelCase; URI của từng module phải chốt bằng hợp đồng API trước frontend.
- Request/response tách entity; danh sách có pagination, giới hạn page size đề xuất 100; không fetch toàn bộ 10k để lọc trong Java.
- Constructor injection. Entity không Lombok @Data. Lazy relation; open-in-view=false; xử lý N+1 bằng query/projection khi cần.
- `Instant` UTC cho audit, `LocalDate` cho ngày nghiệp vụ, `YearMonth` cho kỳ thu; chuyển múi giờ nghiệp vụ Asia/Ho_Chi_Minh khi báo cáo.
- BigDecimal; snapshot diện tích/đơn giá vào hóa đơn để thay giá không viết lại lịch sử. Chốt rounding trước triển khai.
- Unique key theo kỳ/hộ/loại phí và idempotency key giao dịch là đề xuất cần xác định đúng nghiệp vụ; không thay khóa DB bằng kiểm tra exists đơn thuần.

## Audit
`common/audit/AuditService.record(...)` ghi bảng `audit_log` (V2) và bắt buộc chạy trong transaction của thay đổi dữ liệu (`MANDATORY`): rollback thì audit cũng rollback; caller không bắt exception quanh lời gọi. `AuditLog` bất biến, repository chỉ có `save`. Thời điểm lấy từ bean `Clock` (UTC). Từ chối khóa PII thô trong `changes`; caller chỉ được đưa trường đã cho phép (D12). Xem `identity/application/RoleService` làm mẫu (chưa có kiểm tra quyền, không gắn controller; giữ nguyên theo quyết định S01 G1). `recordBootstrap` là đường riêng cho lệnh tạo BQT đầu tiên: actor NULL, action cố định `BOOTSTRAP_ADMIN`. Ngoại lệ actor NULL thứ hai chỉ cho S12 retention cleanup: action cố định `AGENCY_PACKAGE_RETENTION_CLEANUP`, entity `RetentionBatch`, metadata batchId/thời điểm/count, ghi cùng transaction và không cho caller đặt action tùy ý (D12). Đăng nhập ghi `LOGIN_SUCCESS`, `LOGIN_FAILED`, `ACCOUNT_LOCKED` cùng transaction (D18).

## Auth
Session lưu MySQL, cookie HttpOnly/SameSite=Lax; Secure khi có HTTPS. CSRF áp dụng cho write; frontend nhận token qua `GET /api/v1/auth/csrf` rồi gửi `X-CSRF-TOKEN` cùng credentials, và lấy token mới sau login và logout (token và session ID đổi). Các endpoint `/api/v1/auth/{csrf,login,logout,me}` đã có (S01), cùng `/api/v1/auth/change-password` (S03); chỉ `csrf` và `login` công khai. `POST /api/v1/accounts` (S02) chỉ ADMIN, CSRF mặc định (thiếu hoặc sai CSRF trả 403 trước 401); mọi đường khác `denyAll`.
Cấp account (S02, D14, D19): ADMIN tạo ADMIN/ACCOUNTANT/RESIDENT; mật khẩu tạm do server sinh, chỉ nằm trong email mô phỏng (`MockEmailService`, bảng `mock_emails`, `MANDATORY`, không có API đọc), cùng transaction với tạo user và audit `ACCOUNT_CREATED`; account mới có `must_change_password = TRUE` (cờ lưu trong session, `/auth/login` và `/auth/me` trả `mustChangePassword`). `MustChangePasswordFilter` chạy trước `AuthorizationFilter` và chặn mọi request ngoài danh sách cho phép (`/auth/me`, `/auth/csrf`, `/auth/login`, `/auth/logout`, `/auth/change-password`, health, system/info) bằng 403 `code: PASSWORD_CHANGE_REQUIRED` (fail-closed). Bootstrap BQT đầu tiên chạy bằng profile `bootstrap` qua `System.console()` (D16), tự vô hiệu khi đã có ADMIN.
Login đổi session ID (session fixation) và lưu principal là `users.username` đọc từ DB. Mọi lỗi đăng nhập trả cùng một body 401. Khóa theo account (D17, D18) và thời điểm khóa lưu `Instant` UTC; `ADMIN` không bị khóa. Quyền và `status` hiện được nạp lúc login và lưu trong session.
Đổi mật khẩu S03: `POST /api/v1/auth/change-password` yêu cầu session và CSRF, kiểm tra mật khẩu cũ, quy tắc mật khẩu mới và trạng thái khóa; thành công xóa cờ, che nội dung email mô phỏng khi cần, ghi audit và dùng `DELETE ... WHERE PRINCIPAL_NAME` trong transaction để xóa mọi dòng session của account, kể cả session đang dùng; sau commit, `SecurityContextLogoutHandler` dọn SecurityContext và cookie của request hiện tại. Client lấy CSRF mới và đăng nhập lại.

Phiên bản mật khẩu (V2-R6, D34, `V25`): `users.password_version` tăng khi đổi mật khẩu (không tăng khi vô hiệu hoặc mở lại account). Session mang phiên bản đọc từ dòng user đang khóa lúc login; `CurrentAccountFilter` so mỗi request, lệch thì hủy session và trả 401 như account bị vô hiệu. Nhờ đó session ghi muộn sau lệnh xóa vẫn bị từ chối. POST thiếu hoặc sai CSRF nhận 403 trước (D19), session bị hủy ở request qua được CSRF kế tiếp (suy từ thứ tự filter, chưa có test). Session tạo trước `V25` đọc phiên bản 0 nên không bị đăng xuất khi deploy.

Lỗi còn lại: request đã qua filter trước lúc commit vẫn chạy tiếp; session sinh trong khe hở của lệnh vô hiệu account dùng lại được sau khi mở lại nếu chưa gửi request nào lúc INACTIVE; chạy xen bản cũ và mới (rolling deploy hoặc rollback) thì bản cũ đổi mật khẩu không tăng phiên bản. S04 kiểm tra lại trạng thái account mỗi request; không hứa hủy một request đã bắt đầu trước khi khóa.
Không thêm endpoint public bằng wildcard `/api/**`. Theo phạm vi S12 được Sơn duyệt ngày 10/11/2026, cơ quan là bên nhận ngoài hệ thống, không có account/API/role đăng nhập; BQT xử lý yêu cầu/giấy phép ngoài hệ thống, ADMIN tạo gói cho danh sách hộ ACTIVE được chọn rõ và ADMIN khác duyệt snapshot rồi BQT chuyển; người tạo được từ chối gói DRAFT nhưng không tự duyệt. Template cư trú chỉ có mã hộ, căn hộ, họ tên, trạng thái cho người RESIDING/TEMPORARILY_ABSENT; không lấy trường PII/dữ liệu phí khác. Snapshot mọi trạng thái giữ 30 ngày từ lúc tạo; tải hết hạn ở mốc sớm hơn giữa duyệt+7 ngày và tạo+30 ngày. ADMIN có thể thu hồi lượt tải tiếp theo nhưng không xóa được bản ngoài hệ thống. Metadata/scope/reference hết hạn sau 5 năm từ createdAt; audit sau 5 năm từ occurredAt UTC. Cleanup chạy mỗi 60 giây; authorization kiểm tra deadline đồng bộ nên job trễ không kéo dài quyền. Ngoại lệ D12 chỉ cho action hệ thống cố định AGENCY_PACKAGE_RETENTION_CLEANUP, actor NULL, entity RetentionBatch, metadata batchId/thời điểm/count, cùng transaction; không PII/recipient/giấy phép. Cleanup marker giữ riêng và không purge backup S13. API/schema/storage/error mapping cụ thể đã được Sơn duyệt trong contract G1 ngày 11/11/2026. Backend implementation và MySQL integration đã đạt, được merge qua PR #40; UI PR #42 vẫn mở. Xem bằng chứng và giới hạn UI trong VALIDATION.md.

## Error / logging
ProblemDetail JSON: type/title/status/detail phù hợp. 400 validation, 401 chưa login, 403 sai quyền, 404 không tìm thấy, 409 xung đột phiên bản/đã tạo, 500 lỗi nội bộ. Hiện skeleton đã có security 401/403 và handler cơ bản; bổ sung handler 400/409 theo module và test, không bắt mọi lỗi thành 500. S02 thêm 400 (`HOUSEHOLD_REQUIRED`, `HOUSEHOLD_INVALID`, `HOUSEHOLD_NOT_ALLOWED`) và 409 (`EMAIL_ALREADY_USED`, `USERNAME_ALREADY_USED`, `ACCOUNT_CONFLICT`) qua `BadRequestException`/`ConflictException` có `code`; `detail` là chuỗi cố định, không chứa giá trị người dùng. Logger Hibernate `org.hibernate.orm.jdbc.error` đặt `OFF` để lỗi trùng khóa không in email (mất log lỗi SQL của Hibernate; bind TRACE vẫn lộ, không bật).
Log kỹ thuật dùng SLF4J và requestId; không log body/PII/secret. Audit nghiệp vụ là bảng riêng, gồm actor, action, entity, thời điểm và thay đổi được phép ghi; mask dữ liệu nhạy cảm.

## NFR
NFR-004 đã có ngưỡng ≤3 giây với 10.000 hồ sơ cho tra cứu cư dân/danh sách khoản thu. Cần ghi máy, query, phân trang, số lần đo, warm-up và tải đồng thời. Đề xuất chạy 30 lần sau warm-up, công bố p95/max; cách chấp nhận cuối phải được duyệt, không tự đổi yêu cầu thành p95.
NFR-008 backup/restore và NFR-010 retention phải có task/bằng chứng; Docker volume không phải backup.
