# Ca kiểm thử phản ánh kèm ảnh (V2-32 / WBS 3.2.1.2)

Quy tắc theo D47 trong [docs/DECISIONS.md](../../docs/DECISIONS.md) và `FR-FBK-001`–`FR-FBK-005` trong [docs/SRS.md](../../docs/SRS.md). Backend only; UI thuộc V2-60. Ca tự động nằm ở `backend/src/test/java/vn/edu/se10/bluemoon/feedback/FeedbackIT.java` (MySQL 8.4 cô lập, Flyway tới V19), mọi ca mặc định **Not run** cho tới khi có báo cáo ở `tests/report/`.

## Ca tự động (`FeedbackIT`)

| Method | Nội dung |
|---|---|
| `qa01`–`qa02` | Ràng buộc V19 và nâng cấp từ V18 |
| `qa03`–`qa07` | Gửi, audit, quyền theo vai trò và CSRF, chéo người gửi, phân trang, header ảnh |
| `qa08`–`qa13` | Từ chối ảnh sai loại, quá cỡ, quá điểm ảnh, quá 3 ảnh, mô tả sai; bỏ EXIF và metadata |
| `qa15`–`qa17` | Hộ INACTIVE, không lộ nội dung vào log và audit, rollback khi audit lỗi |
| `qa18`–`qa20` | Dọn ảnh sau 90 ngày, dọn chữ sau 12 tháng, toàn vẹn BLOB 5 MiB |
| `qa21`–`qa24` | Multipart thật và giới hạn, trần 10 lần/24 giờ, gửi đồng thời, đổi hộ vẫn xem được |
| HTTP `%72esident` | Đường dẫn mã hóa không vượt quyền (danh sách, ảnh, cư dân không hộ) |

## Ca thủ công

- **FBK-M-01 (backup BLOB lớn):** dump bằng `mysqldump --hex-blob` rồi nạp lại một dòng 5.242.880 byte vào schema tạm, so SHA-256; chỉ chạy trên schema tạm, không đụng DB dev. Lệnh nằm trong hợp đồng V2-32 mục 12. Không thay cho restore thật (V2-R3).
- **FBK-M-02 (UI, V2-60):** gửi phản ánh kèm ảnh từ điện thoại thật qua Vercel và Funnel (giới hạn body của rewrite chưa biết); ảnh chụp điện thoại có thể nằm ngang.
