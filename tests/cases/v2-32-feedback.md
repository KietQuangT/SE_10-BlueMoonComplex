# Ca kiểm thử gửi phản ánh kèm ảnh (V2-32 / WBS 3.2.1.2)

Tài liệu này chuẩn hóa và mở rộng bộ ca kiểm thử cho tính năng cư dân gửi phản ánh kèm tối đa 3 ảnh, kiểm duyệt định dạng/kích thước/điểm ảnh, xóa siêu dữ liệu EXIF, bảo mật sở hữu theo tài khoản gửi và dọn dữ liệu theo hạn giữ (Task `V2-32`, WBS `3.2.1.2`, `PBI-017`). Được nâng cấp từ bản tóm tắt ban đầu để thống nhất cấu trúc cùng toàn bộ thư mục `tests/cases/`, giữ nguyên ánh xạ sang `qa01`–`qa24` của `FeedbackIT.java` cùng `FBK-M-01` và `FBK-M-02`.

Quy tắc nghiệp vụ tuân thủ quyết định **D47** trong [docs/DECISIONS.md](../../docs/DECISIONS.md), yêu cầu `FR-FBK-001`–`FR-FBK-005` trong [docs/SRS.md](../../docs/SRS.md) và `V19__feedback.sql`:
- Chỉ `RESIDENT` có hộ `ACTIVE` được gửi (`POST /api/v1/resident/feedback`, `multipart/form-data`, mô tả bắt buộc 1–2000 Unicode code points, `0`–`3` ảnh `images`, `<CSRF_TOKEN>`); tối đa 10 lần gửi thành công mỗi tài khoản trong 24 giờ trượt (`429 FEEDBACK_RATE_LIMITED`); hộ `INACTIVE` trả `409 HOUSEHOLD_INACTIVE`, không gắn hộ trả `403 HOUSEHOLD_REQUIRED`.
- Ảnh JPEG/PNG kiểm theo nội dung (không tin header MIME), tối đa `5.242.880` byte (`5 MiB`) cả đầu vào lẫn đầu ra sau mã hóa lại và `<= 20.000.000` điểm ảnh (bỏ EXIF/`tEXt`, không xoay theo EXIF); lưu `MEDIUMBLOB` trong MySQL (`feedback_images`).
- Quyền sở hữu gắn theo `created_by` (giữ nguyên khi đổi hộ, không cho cư dân khác cùng hộ xem/tải ảnh → `404 FEEDBACK_NOT_FOUND`); `ADMIN` xem toàn bộ và gọi `POST /api/v1/feedback/purge` (xóa ảnh sau 90 ngày, xóa chữ `description` sau 12 tháng lịch giờ VN kể từ `completed_at`, giữ nguyên dòng; tin chưa hoàn thành không bị dọn).

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V19` (`V19__feedback.sql`) trở lên. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng `<CSRF_TOKEN>`, mô tả/ảnh JPEG & PNG giả lập. Tuyệt đối không đưa nội dung mô tả hay tên file nhạy cảm vào log, `audit_log` hoặc body lỗi.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-32-feedback.md](../report/v2-32-feedback.md).

---

## Mục lục bộ ca kiểm thử (20 ca)

- **Nhóm 1: Schema V19, nâng cấp V18→V19, phân quyền & cách ly sở hữu** (`FBK-01.1` – `FBK-01.4`)
- **Nhóm 2: Kiểm duyệt mô tả, tệp ảnh, điểm ảnh & gỡ EXIF** (`FBK-02.1` – `FBK-02.5`)
- **Nhóm 3: Trần 10 lần/24 giờ, hộ `INACTIVE`, đổi hộ & đồng thời** (`FBK-03.1` – `FBK-03.4`)
- **Nhóm 4: Bảo mật nội dung, rollback audit & dọn dữ liệu theo hạn giữ** (`FBK-04.1` – `FBK-04.4`)
- **Nhóm 5: Phân trang, phản hồi HTTP & tải ảnh chuẩn** (`FBK-05.1` – `FBK-05.1`)
- **Nhóm 6: Kiểm thử thủ công backup BLOB & giao diện/điện thoại (`FBK-M-01`, `FBK-M-02`)** (`FBK-06.1` – `FBK-06.2`)

---

## Nhóm 1: Schema V19, nâng cấp V18→V19, phân quyền & cách ly sở hữu

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBK-01.1` | Ràng buộc CSDL bảng `feedback` và `feedback_images` (`V19`) (`qa01`) | CSDL | Kiểm chứng CHECK `ck_feedback_status`, `ck_feedback_completed`, `ck_feedback_image_position` (`1..3`), `ck_feedback_image_type`, `ck_feedback_image_size` (`1..5.242.880`), `UNIQUE(feedback_id, position)` và khóa ngoại |
| `FBK-01.2` | Nâng cấp schema từ `V18` có dữ liệu hộ/tài khoản lên `V19`+ (`qa02`) | CSDL | Giữ nguyên dữ liệu `V18`; tạo sạch bảng `feedback` và `feedback_images` |
| `FBK-01.3` | Phân quyền, CSRF và thiếu hộ (`HOUSEHOLD_REQUIRED`) trên cả 6 endpoint (`qa04`) | ANON, ACCOUNTANT, RESIDENT, ADMIN | `401` khi ANON; `403` cho `ACCOUNTANT`, sai vai trò, thiếu CSRF khi `POST`; cư dân `householdId=null` nhận `403 HOUSEHOLD_REQUIRED`; không ghi DB khi bị từ chối |
| `FBK-01.4` | Cách ly sở hữu theo tài khoản gửi và chống lách qua đường dẫn mã hóa `%72esident` (`qa05`, HTTP `%72esident`) | RESIDENT, ADMIN | Cư dân khác (kể cả cùng hộ) không thấy phản ánh ở danh sách và tải ảnh trả `404 FEEDBACK_NOT_FOUND`; `/api/v1/%72esident/feedback` giữ nguyên phân quyền/cách ly; `ADMIN` xem được toàn bộ |

## Nhóm 2: Kiểm duyệt mô tả, tệp ảnh, điểm ảnh & gỡ EXIF

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBK-02.1` | Gửi phản ánh hợp lệ (có 0 hoặc nhiều ảnh) và ghi audit `FEEDBACK_SUBMITTED` (`qa03`) | RESIDENT | Trả `201 Created`, `status="NEW"`, `completedAt=null`, cắt trắng đầu/cuối `description`; ghi audit chỉ chứa `{householdId, imageCount}` |
| `FBK-02.2` | Từ chối ảnh sai định dạng/rỗng và chuẩn hóa JPEG/PNG giả mạo header (`qa08`) | RESIDENT | Text/GIF/BMP/JPEG hỏng/PNG cụt/file 0 byte trả `400 FEEDBACK_IMAGE_INVALID`; PNG gắn nhầm `Content-Type: image/jpeg` vẫn lưu đúng `image/png` theo nội dung |
| `FBK-02.3` | Giới hạn đầu vào `5.242.880` byte, `20.000.000` pixel, bom giải nén và đầu ra sau mã hóa (`qa09`, `qa10`) | RESIDENT | Biên `5.242.880` B và `5000x4000` đạt (`201`); vượt byte, `5000x4001`, bom `30000x30000`, hoặc ảnh sau nén quality `0.9f` phình > 5 MiB đều trả `400 FEEDBACK_IMAGE_TOO_LARGE` và không ghi DB |
| `FBK-02.4` | Giới hạn multipart HTTP thật (`5 MiB`/file, `16 MiB`/request → `400 UPLOAD_TOO_LARGE`), số lượng 0–3 ảnh & phần tử sai (`qa11`, `qa21`) | RESIDENT | `3 x 5.242.880` B + UTF-8 đạt (`201`); `4` ảnh → `400 FEEDBACK_TOO_MANY_IMAGES`; 2 ảnh đúng + 1 ảnh lỗi hủy cả lượt (`400 FEEDBACK_IMAGE_INVALID`); sai tên part `image` → `400 VALIDATION`; vượt ngưỡng HTTP Tomcat/Spring trả `400 UPLOAD_TOO_LARGE` |
| `FBK-02.5` | Validate `description`, từ chối `application/json` (`400 VALIDATION`) và xóa sạch EXIF/tEXt (`qa12`, `qa13`) | RESIDENT | Null/trắng/>2000 code points hoặc `application/json` trả `400 VALIDATION` (nhận 1999 ASCII + 1 emoji); byte lưu DB không còn chuỗi `"Exif"` hay `"QA13-GPS"` mà vẫn giải mã đúng kích thước |

## Nhóm 3: Trần 10 lần/24 giờ, hộ `INACTIVE`, đổi hộ & đồng thời

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBK-03.1` | Trần 10 phản ánh/24 giờ trượt theo tài khoản (`qa22`) | RESIDENT | Lần lỗi không tính vào trần; đủ 10 lần thành công, lần 11 trả `429 FEEDBACK_RATE_LIMITED` (người khác cùng hộ vẫn gửi được); hết cửa sổ đúng mốc `base+24h` gửi lại được `201` |
| `FBK-03.2` | Gửi đồng thời chạm ngưỡng 10 bằng khóa hàng `users` (`FOR UPDATE`) (`qa23`) | RESIDENT | 20 vòng đua 2 luồng từ mốc 9 lần gửi trước đó: mỗi vòng đúng `{201, 429}` và tổng bản ghi luôn = 10 |
| `FBK-03.3` | Hộ `INACTIVE` (kể cả khi bị đổi trạng thái giữa giao dịch) bị `409`, vẫn xem phản ánh cũ (`qa15` + 2 ca race khóa hộ) | RESIDENT | Hộ `INACTIVE` hoặc vừa chuyển `INACTIVE` trong giao dịch trả `409 HOUSEHOLD_INACTIVE` (khóa `FOR SHARE` chặn `UPDATE households` đến khi submit commit); phản ánh/ảnh cũ vẫn tải `200` |
| `FBK-03.4` | Cư dân chuyển sang hộ mới vẫn giữ quyền xem phản ánh cũ (`qa24`) | RESIDENT | Đổi `users.household_id` sang hộ B: tài khoản gửi vẫn thấy phản ánh (giữ mã hộ A) và tải ảnh `200`; cư dân khác của hộ B không thấy và tải ảnh bị `404` |

## Nhóm 4: Bảo mật nội dung, rollback audit & dọn dữ liệu theo hạn giữ

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBK-04.1` | Không rò rỉ chữ tự do/tên file/metadata ảnh ra log, `audit_log` hay lỗi (`qa16`) | Hệ thống / RESIDENT | Marker bí mật trong mô tả, tên file, PNG `tEXt` không xuất hiện trong response lỗi, console log hay `audit_log.changes` |
| `FBK-04.2` | Lỗi ghi audit `FEEDBACK_SUBMITTED` / `FEEDBACK_PURGED` rollback toàn bộ giao dịch (`qa17`) | Hệ thống | Ném lỗi `AuditService` trả `500` và hoàn tác sạch phản ánh, ảnh và thay đổi dọn dẹp |
| `FBK-04.3` | Dọn ảnh sau 90 ngày hoàn thành (`qa18`) | ADMIN | Phản ánh `COMPLETED` trước/tại mốc 90 ngày bị xóa ảnh (`404` khi tải), giữ nguyên mô tả; bản `cutoff+1s`, `NEW`, `IN_PROGRESS` (kể cả 800 ngày) giữ nguyên ảnh |
| `FBK-04.4` | Dọn chữ mô tả sau 12 tháng lịch giờ Việt Nam và giữ nguyên dòng (`qa19`) | ADMIN | Đạt đúng biên năm nhuận/múi giờ `Asia/Ho_Chi_Minh`: phản ánh tại/trước mốc bị đặt `description=null` mà vẫn giữ dòng/trạng thái; chạy purge lần 2 trả `{0, 0}` và ghi audit `FEEDBACK_PURGED` |

## Nhóm 5: Phân trang, phản hồi HTTP & tải ảnh chuẩn

| Mã | Ca kiểm thử (ánh xạ QA) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBK-05.1` | Phân trang, lọc tham số, header phản hồi ảnh và toàn vẹn BLOB >4 MiB (`qa06`, `qa07`, `qa20`) | RESIDENT, ADMIN | Danh sách sắp `createdAt DESC, id DESC`, `size=20`, `Cache-Control: no-store`; `size=0/101` hoặc `?householdId=1` trả `400 INVALID_FILTER`; tải ảnh trả `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, SHA-256 byte tải về khớp `SHA2(content, 256)` trong MySQL (`>4 MB`) |

## Nhóm 6: Kiểm thử thủ công backup BLOB & giao diện/điện thoại (`FBK-M-01`, `FBK-M-02`)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `FBK-06.1` | `FBK-M-01` — Backup & nạp lại BLOB `5.242.880` byte bằng `mysqldump --hex-blob` trên schema tạm | Quản trị DB | Dump `--hex-blob` rồi nạp lại vào schema cô lập không lỗi `max_allowed_packet`, SHA-256 khớp tuyệt đối trước/sau *(không thay cho V2-R3)* |
| `FBK-06.2` | `FBK-M-02` — Giao diện gửi phản ánh kèm tối đa 3 ảnh trên điện thoại thật qua Vercel & Funnel (`V2-60`) | RESIDENT, ADMIN | Cư dân chọn và gửi tối đa 3 ảnh `5 MiB` trơn tru trên điện thoại thật (chú ý ảnh có thể nằm ngang do không xoay EXIF); `ADMIN` xem phản ánh và ảnh rõ ràng *(chuyển UI sang `V2-60`)* |
