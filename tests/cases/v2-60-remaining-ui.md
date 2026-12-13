# Ca kiểm thử giao diện còn lại Sprint 2 (V2-60)

- **Tác vụ:** `V2-60` — UI còn lại: import điện/nước/internet, loại phí tự tạo & chọn hộ theo kỳ, sổ phương tiện, thông báo/nhắc nợ QR, phản ánh kèm ảnh & tiến độ
- **Checklist điện thoại thật liên quan (giữ nguyên, không sửa):** [`tests/cases/v2-60-feedback-phone-checklist.md`](v2-60-feedback-phone-checklist.md)
- **Tệp test nguồn đối chiếu:** `frontend/src/test/v2-60-import.test.tsx`, `v2-60-charges.test.tsx`, `v2-60-vehicles.test.tsx`, `v2-60-notifications.test.tsx`, `v2-60-reminder-qr.test.tsx`, `v2-60-feedback.test.tsx`, `feedback-api.test.ts`, `feedback-draft.test.tsx`, `feedback-recovery.test.tsx`, `feedback-routes.test.tsx`, [docs/sprint-2/TASKS.md](../../docs/sprint-2/TASKS.md)
- **Kiến trúc & Quy chuẩn:** [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), [tests/README.md](../README.md), [docs/VALIDATION.md](../../docs/VALIDATION.md)

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tự động chạy bằng Vitest + React Testing Library (`jsdom`); ca kiểm thử E2E/điện thoại thật chạy qua Vercel + Tailscale Funnel trỏ tới backend dùng dữ liệu thử (không dùng dữ liệu thật).
2. **Bảo mật & Cách ly phiên:** Biển số, nội dung thông báo, mô tả phản ánh, tên người phụ trách và danh sách ảnh không ghi vào `console.*` hay Web Storage dùng chung giữa các tài khoản; xác minh lại actor/role/hộ trước khi ghi và khi thử lại CSRF.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-60-remaining-ui.md](../report/v2-60-remaining-ui.md).

---

## Mục lục bộ ca kiểm thử (18 ca)

- **Nhóm 1: Lượt 1 — Giao diện Import Điện/Nước/Internet & Loại phí tự tạo / chọn hộ (`V2-11`, `V2-12`)** (`UIV-01.1` – `UIV-01.4`)
- **Nhóm 2: Lượt 2 — Sổ phương tiện (`V2-10`) cho `ADMIN`, `RESIDENT`, `ACCOUNTANT`** (`UIV-02.1` – `UIV-02.3`)
- **Nhóm 3: Lượt 2 — Thông báo, Nhắc nợ & Nút thanh toán QR (`V2-30`, `V2-31`, `V2-23`)** (`UIV-03.1` – `UIV-03.4`)
- **Nhóm 4: Lượt 2 — Phản ánh kèm ảnh & tiến độ (`V2-32`, `V2-33`)** (`UIV-04.1` – `UIV-04.5`)
- **Nhóm 5: Checklist điện thoại thật (`FBK-M-02`) & đối chiếu môi trường Vercel/Funnel** (`UIV-05.1` – `UIV-05.2`)

---

## Nhóm 1: Lượt 1 — Giao diện Import & Loại phí tự tạo / chọn hộ (`V2-11`, `V2-12`)

| Mã | Ca kiểm thử (ánh xạ tệp test) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `UIV-01.1` | Trạng thái import (chưa nhập / đã nhập / không thu), tải CSV `text/csv` + CSRF & chặn trình khi thiếu hộ (`v2-60-import.test.tsx`: `qa01`–`qa06`, `qa11`, `qa16`, `qa17`) | ACCOUNTANT | Upload đúng nguyên tệp CSV kèm CSRF (retry đúng 1 lần với chính tệp đó nếu CSRF từ chối); xóa file chọn sau gửi; xác nhận trước khi thay thế hoặc đánh dấu "Không thu" kèm hướng dẫn hoàn tác; thiếu hộ chặn trình |
| `UIV-01.2` | Hiển thị mã lỗi từng dòng CSV (không lộ nội dung ô), file quá cỡ/không đọc được, chỉ đọc cho `ADMIN`/kỳ hết hạn & khóa ghi khi lỗi reload (`v2-60-import.test.tsx`: `qa07`–`qa09`, `qa12`–`qa15`, `qa20`) | ACCOUNTANT, ADMIN | Ánh xạ đủ mã lỗi từng dòng tiếng Việt chỉ giữ dòng + mã; hiển thị đúng đơn vị xe & phí import; `ADMIN` và kỳ quá hạn chỉ đọc; không cho ghi trước khi biết trạng thái import |
| `UIV-01.3` | Tạo/ngừng loại phí tự tạo có xác nhận, chọn hộ theo kỳ & bắt buộc lý do bỏ hộ qua nhiều trang (`v2-60-charges.test.tsx`: `qa41`–`qa46`) | ACCOUNTANT, ADMIN | Phí bắt buộc ở chế độ chỉ đọc; tìm kiếm/tick/bỏ tick giữ nguyên qua phân trang và bộ lọc; điền lý do hàng loạt cho các hộ bỏ tick; nhảy tới trang của hộ đầu tiên thiếu lý do |
| `UIV-01.4` | Định dạng tiền đơn giá, `version` kỳ thu khi lưu đồng thời, góc nhìn `ADMIN` xem hộ loại & giữ view khi đang lưu (`v2-60-charges.test.tsx`: `qa47`–`qa50`) | ACCOUNTANT, ADMIN | Cấm số thập phân, tính đầu người theo nhân khẩu (`people`), đọc lại kỳ nếu server đổi version, hỏi xác nhận trước khi rời màn khi còn tick chưa lưu; hiển thị nhãn đúng rule ở kỳ đã phát hành |

## Nhóm 2: Lượt 2 — Sổ phương tiện (`V2-10`) cho `ADMIN`, `RESIDENT`, `ACCOUNTANT`

| Mã | Ca kiểm thử (ánh xạ tệp test) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `UIV-02.1` | Chuẩn hóa biển số khớp `VehiclePlate.normalize()` (`Đ`/`D`, Unicode lỗi, NBSP) & sổ xe phía `ADMIN` (`v2-60-vehicles.test.tsx`) | ADMIN | Tải danh sách xe theo hộ khi mở chi tiết; áp dụng trần số xe, đăng ký/ngừng không gửi `Idempotency-Key`, xử lý xung đột và tuyệt đối không log biển số |
| `UIV-02.2` | Hộ `INACTIVE` trên màn `ADMIN` & xử lý lỗi mạng bất định không tự gửi lại mù quáng (`v2-60-vehicles.test.tsx`) | ADMIN | Khóa nút đăng ký xe mới khi hộ `INACTIVE` nhưng vẫn giữ nút ngừng hoạt động; lỗi mạng bất định yêu cầu đối soát lại thay vì retry tự động |
| `UIV-02.3` | Giao diện xe phía `RESIDENT` (0 tham số, chỉ xe `ACTIVE`) & `ACCOUNTANT` tại S09 (`v2-60-vehicles.test.tsx`) | RESIDENT, ACCOUNTANT | Cư dân gọi `GET /api/v1/resident/vehicles` không query param; kế toán mở xem chỉ đọc bằng `selected.householdId` (không dùng `invoiceId`) và lỗi tải xe không làm hỏng màn thu tiền |

## Nhóm 3: Lượt 2 — Thông báo, Nhắc nợ & Nút thanh toán QR (`V2-30`, `V2-31`, `V2-23`)

| Mã | Ca kiểm thử (ánh xạ tệp test) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `UIV-03.1` | Đếm code points khớp Java `strip()`, lọc hộ/tài khoản đủ điều kiện & tái sử dụng cache danh sách hộ đúng cách (`v2-60-notifications.test.tsx`) | ADMIN | Giữ nguyên xuống dòng giữa đoạn, tải danh sách hộ rỗng đúng 1 lần kể cả đóng mở lại picker; nếu lỗi tải thì cho bấm `Thử lại` gọi lại API |
| `UIV-03.2` | Gửi thông báo với `UUID` ở header, khóa bản nháp khi bất định, không lưu Web Storage/console & chặn đổi actor (`v2-60-notifications.test.tsx`) | ADMIN | Gửi thông báo `ACCOUNT` đúng header `Idempotency-Key`; retry giữ nguyên `UUID` kể cả khi bản nháp gặp `REVOKED`; chặn khi đổi actor hoặc gặp `IDEMPOTENCY_CONFLICT` |
| `UIV-03.3` | Bàn làm việc `ADMIN` (tin phản ánh che danh tính, đua `NOTIFICATION_ALREADY_REVOKED`) & bảng tin `RESIDENT` (`v2-60-notifications.test.tsx`) | ADMIN, RESIDENT | Bảng tin cư dân không có bộ đếm chưa đọc/mutation khi mở rộng, hủy response tab cũ đến trễ; kiểm soát role guard & hiển thị chuông đúng vai trò |
| `UIV-03.4` | Nhắc nợ `V2-31` tích hợp nút QR `V2-23` theo công nợ hiện hành từ `/current` (`v2-60-reminder-qr.test.tsx`) | RESIDENT | Chỉ hiện nút QR ở tin nhắc hiện hành đủ điều kiện; điều hướng sang V2-23 dùng số nợ mới từ `/current`, không tự tạo yêu cầu khi mount; xử lý `STALE`/hết hạn/`credit`/nợ 0 an toàn |

## Nhóm 4: Lượt 2 — Phản ánh kèm ảnh & tiến độ (`V2-32`, `V2-33`)

| Mã | Ca kiểm thử (ánh xạ tệp test) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `UIV-04.1` | Lớp API `feedback`: multipart `FormData`, endpoint danh sách/ảnh theo vai trò, `ProblemDetail` binary, đếm code points & kiểm actor (`feedback-api.test.ts`) | RESIDENT, ADMIN | Chặn ghi/CSRF retry nếu tài khoản hoặc vai trò hoặc hộ đã đổi; phân biệt mạng/5xx (bất định) với 4xx (dứt khoát); đọc ảnh `Blob` không cache |
| `UIV-04.2` | Bản nháp `feedback` vượt `401`, xóa khi đăng xuất/đổi account & phân quyền route 3 vai trò (`feedback-draft.test.tsx`, `feedback-recovery.test.tsx`, `feedback-routes.test.tsx`) | RESIDENT, ADMIN, ACCOUNTANT | Khôi phục text khi cùng account đăng nhập lại sau `401` (không tự submit); xóa sạch khi logout/đổi mode/đổi account; chặn `ACCOUNTANT` khỏi `/feedback*`; giữ đúng 4 tab đáy cư dân |
| `UIV-04.3` | Danh sách phản ánh cư dân, phân trang 0-based, chuyển hộ vẫn giữ lịch sử & validate soạn/ảnh phía client (`v2-60-feedback.test.tsx`) | RESIDENT | Chặn chuỗi trắng, 2000 emoji đạt / 2001 chặn, tối đa 3 ảnh, chặn ảnh `>5 MB` / `>20M pixel` / rỗng / đang giải mã; thu hồi URL ảnh khi bỏ; xử lý `401`/`409 HOUSEHOLD_INACTIVE`/`5xx`/rớt mạng giữ bản nháp |
| `UIV-04.4` | Bàn làm việc `ADMIN` phản ánh: tiếp nhận (`assignee` 1–100 code points), hoàn thành, đua đồng thời & dọn dữ liệu (`v2-60-feedback.test.tsx`) | ADMIN | Sau `start` chỉ cho `complete`, sau `complete` không còn nút sửa; xử lý xung đột/bất định bằng tải lại dữ liệu gốc, không retry hay bịa số lượng `purge` |
| `UIV-04.5` | Tải ảnh chi tiết theo dòng chọn, cô lập ảnh lỗi, trình xem ảnh lớn (xoay hiển thị, revoke URL), focus & nhãn thiết kế (`v2-60-feedback.test.tsx`) | RESIDENT, ADMIN | Tải ảnh chỉ khi chọn bản ghi; ảnh lỗi không tự nhận là đã `purge`; giữ tiêu điểm trên nút chuyển trang khi đổi trang, chuyển tiêu điểm hợp lý khi mở/đóng chi tiết |

## Nhóm 5: Checklist điện thoại thật (`FBK-M-02`) & đối chiếu môi trường Vercel/Funnel

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `UIV-05.1` | Kiểm thử 16 bước phản ánh kèm ảnh trên điện thoại thật (`FBK-M-02`) theo [`v2-60-feedback-phone-checklist.md`](v2-60-feedback-phone-checklist.md) | RESIDENT, ADMIN | Ghi đầy đủ model máy, OS, trình duyệt, mạng, URL môi trường, kết quả Đạt/Không đạt từng bước `1–16` và giới hạn body thực tế của Vercel/Funnel |
| `UIV-05.2` | Đối chiếu 3 màn mới (`V2-10`, `V2-30/31`, `V2-32/33`) với backend công khai đang chạy & xóa `sessionStorage` V2-23 khi đăng xuất | QA / Toàn đội | Xác nhận đồng bộ đường dẫn/mã lỗi với backend công khai (kể cả giới hạn body upload `3×5 MB`) và rà các mục mở ghi tại `docs/sprint-2/TASKS.md` |
