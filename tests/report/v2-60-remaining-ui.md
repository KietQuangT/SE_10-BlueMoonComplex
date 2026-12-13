# Báo cáo kiểm thử chi tiết: Giao diện còn lại Sprint 2 (V2-60)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-60-remaining-ui.md`](../cases/v2-60-remaining-ui.md)
- **Checklist điện thoại thật liên quan:** [`tests/cases/v2-60-feedback-phone-checklist.md`](../cases/v2-60-feedback-phone-checklist.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 18 ca từ `UIV-01.1` đến `UIV-05.2` của toàn bộ giao diện `V2-60` (Lượt 1: Import & Loại phí tự tạo; Lượt 2: Sổ phương tiện, Thông báo/Nhắc nợ QR, Phản ánh kèm ảnh & tiến độ). Toàn bộ 16 ca tự động (`UIV-01.1` – `UIV-04.5`) **Đạt** qua 10 tệp Vitest/RTL (**151/151** tests Pass); 2 ca thủ công/môi trường (`UIV-05.1` điện thoại thật chưa có nhật ký từng bước & `UIV-05.2` đối chiếu backend công khai + giới hạn proxy Vercel/Funnel) giữ trạng thái **Chưa thực thi** trong lượt chạy cục bộ này.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **18** |
| Số ca Đạt (Pass) | **16** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **2** |
| **Tỷ lệ Đạt** | **88.89%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy (ngày 13/12/2026, `main` tại commit `1527987`):**
  - Hệ điều hành: Windows, Node.js, Vitest `3.2.7` (`jsdom`), TypeScript (`tsc -b`), Vite `6.4.5`.
- **Lệnh và kết quả thực thi thực tế:**
  - `npm ci` tại `frontend/`: Thành công (`added 196 packages` trong `17s`).
  - Chạy trực tiếp 10 tệp kiểm thử `V2-60` (`npm test -- --reporter=verbose ...`): **10/10 tệp, 151/151 tests Đạt** (`Duration: 21.26s`, 0 failures):
    - `src/test/v2-60-feedback.test.tsx`: **41/41 Đạt**
    - `src/test/v2-60-charges.test.tsx`: **30/30 Đạt**
    - `src/test/v2-60-import.test.tsx`: **27/27 Đạt**
    - `src/test/feedback-api.test.ts`: **15/15 Đạt**
    - `src/test/feedback-routes.test.tsx`: **12/12 Đạt**
    - `src/test/v2-60-notifications.test.tsx`: **9/9 Đạt**
    - `src/test/feedback-draft.test.tsx`: **6/6 Đạt**
    - `src/test/v2-60-vehicles.test.tsx`: **5/5 Đạt**
    - `src/test/v2-60-reminder-qr.test.tsx`: **4/4 Đạt**
    - `src/test/feedback-recovery.test.tsx`: **2/2 Đạt**
  - Hồi quy toàn bộ suite frontend:
    - Ở lượt chạy mặc định song song đa luồng (`npm test`), 59/61 tệp Đạt (463/465 tests) và có 2 ca lỗi do tranh chấp CPU trên Windows (`src/test/s12-ui-qa-round2.test.tsx` vượt timeout `5000ms` và `src/test/v2-60-feedback.test.tsx > Admin feedback workspace > lists with household codes and selects a record by id`).
    - Chạy lại toàn bộ suite theo luồng tuần tự (`npm test -- --maxWorkers=1`): **61/61 tệp, 465/465 tests Đạt**, 0 failures.
  - Build production (`npm run build` — `tsc -b && vite build`): **Thành công** trong `3.60s` (`dist/index.html 1.39 kB`, `dist/assets/index-DsuPeTb4.css 114.22 kB`, `dist/assets/index-Co6CQUdc.js 820.25 kB`; vẫn giữ cảnh báo chunk JS > `500 kB` có sẵn).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `UIV-01.1` | Trạng thái import (chưa nhập / đã nhập / không thu), tải CSV `text/csv` + CSRF & chặn trình khi thiếu hộ | ✅ Đạt | `v2-60-import.test.tsx` (các ca `qa01`–`qa06`, `qa11`, `qa16`, `qa17`, xóa file sau gửi, hoàn tác "Không thu" — nằm trong **27/27 Pass**) |
| `UIV-01.2` | Hiển thị mã lỗi từng dòng CSV (không lộ nội dung ô), file quá cỡ/không đọc được, chỉ đọc cho `ADMIN`/kỳ hết hạn & khóa ghi khi lỗi reload | ✅ Đạt | `v2-60-import.test.tsx` (các ca `qa07`–`qa09`, `qa12`–`qa15`, `qa20` — nằm trong **27/27 Pass**) |
| `UIV-01.3` | Tạo/ngừng loại phí tự tạo có xác nhận, chọn hộ theo kỳ & bắt buộc lý do bỏ hộ qua nhiều trang | ✅ Đạt | `v2-60-charges.test.tsx` (các ca `qa41`–`qa46`, chọn/bỏ chọn đa trang, tự nhảy trang thiếu lý do — nằm trong **30/30 Pass**) |
| `UIV-01.4` | Định dạng tiền đơn giá, `version` kỳ thu khi lưu đồng thời, góc nhìn `ADMIN` xem hộ loại & giữ view khi đang lưu | ✅ Đạt | `v2-60-charges.test.tsx` (các ca `qa47`–`qa50`, kiểm rời trang, nhãn theo rule phát hành — nằm trong **30/30 Pass**) |
| `UIV-02.1` | Chuẩn hóa biển số khớp `VehiclePlate.normalize()` (`Đ`/`D`, Unicode lỗi, NBSP) & sổ xe phía `ADMIN` | ✅ Đạt | `v2-60-vehicles.test.tsx` (2 ca chuẩn hóa + lazy-load `ADMIN`, không log biển — nằm trong **5/5 Pass**) |
| `UIV-02.2` | Hộ `INACTIVE` trên màn `ADMIN` & xử lý lỗi mạng bất định không tự gửi lại mù quáng | ✅ Đạt | `v2-60-vehicles.test.tsx` (`disables registration on INACTIVE household...` — nằm trong **5/5 Pass**) |
| `UIV-02.3` | Giao diện xe phía `RESIDENT` (0 tham số, chỉ xe `ACTIVE`) & `ACCOUNTANT` tại S09 | ✅ Đạt | `v2-60-vehicles.test.tsx` (ca `RESIDENT` & `ACCOUNTANT` theo `selected.householdId` — nằm trong **5/5 Pass**) |
| `UIV-03.1` | Đếm code points khớp Java `strip()`, lọc hộ/tài khoản đủ điều kiện & tái sử dụng cache danh sách hộ đúng cách | ✅ Đạt | `v2-60-notifications.test.tsx` (4 ca đầu: Unicode/`strip()`, lọc đích, cache rỗng, nút `Thử lại` — nằm trong **9/9 Pass**) |
| `UIV-03.2` | Gửi thông báo với `UUID` ở header, khóa bản nháp khi bất định, không lưu Web Storage/console & chặn đổi actor | ✅ Đạt | `v2-60-notifications.test.tsx` (`locks draft on uncertain send...` — nằm trong **9/9 Pass**) |
| `UIV-03.3` | Bàn làm việc `ADMIN` (tin phản ánh che danh tính, đua `NOTIFICATION_ALREADY_REVOKED`) & bảng tin `RESIDENT` | ✅ Đạt | `v2-60-notifications.test.tsx` (4 ca cuối: `Admin Notification Desk`, `Resident Bulletin`, hủy race tab cũ, `ResidentNotificationsPage` — nằm trong **9/9 Pass**) |
| `UIV-03.4` | Nhắc nợ `V2-31` tích hợp nút QR `V2-23` theo công nợ hiện hành từ `/current` | ✅ Đạt | `v2-60-reminder-qr.test.tsx` (**4/4 Pass**) |
| `UIV-04.1` | Lớp API `feedback`: multipart `FormData`, endpoint danh sách/ảnh theo vai trò, `ProblemDetail` binary, đếm code points & kiểm actor | ✅ Đạt | `feedback-api.test.ts` (**15/15 Pass**) |
| `UIV-04.2` | Bản nháp `feedback` vượt `401`, xóa khi đăng xuất/đổi account & phân quyền route 3 vai trò | ✅ Đạt | `feedback-draft.test.tsx` (**6/6 Pass**), `feedback-recovery.test.tsx` (**2/2 Pass**), `feedback-routes.test.tsx` (**12/12 Pass**) |
| `UIV-04.3` | Danh sách phản ánh cư dân, phân trang 0-based, chuyển hộ vẫn giữ lịch sử & validate soạn/ảnh phía client | ✅ Đạt | `v2-60-feedback.test.tsx` (toàn bộ khối `Resident feedback list` & composer — nằm trong **41/41 Pass**) |
| `UIV-04.4` | Bàn làm việc `ADMIN` phản ánh: tiếp nhận (`assignee` 1–100 code points), hoàn thành, đua đồng thời & dọn dữ liệu | ✅ Đạt | `v2-60-feedback.test.tsx` (toàn bộ khối `Admin feedback workspace` — **41/41 Pass**) |
| `UIV-04.5` | Tải ảnh chi tiết theo dòng chọn, cô lập ảnh lỗi, trình xem ảnh lớn (xoay hiển thị, revoke URL), focus & nhãn thiết kế | ✅ Đạt | `v2-60-feedback.test.tsx` (toàn bộ khối `Evidence images` & focus — **41/41 Pass**) |
| `UIV-05.1` | Kiểm thử 16 bước phản ánh kèm ảnh trên điện thoại thật (`FBK-M-02`) | ⬜ Chưa thực thi | Sơn báo đã thử trên điện thoại thật và đạt (13/12/2026), nhưng chưa ghi model máy, trình duyệt, môi trường, kết quả từng bước và chưa lưu ảnh tại [`v2-60-feedback-phone-checklist.md`](../cases/v2-60-feedback-phone-checklist.md) |
| `UIV-05.2` | Đối chiếu 3 màn mới với backend công khai đang chạy & giới hạn body Vercel/Funnel (`3×5 MB`) | ⬜ Chưa thực thi | Chưa chạy trong đợt kiểm thử tự động cục bộ; [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md) ghi rõ còn mở giới hạn body `Vercel/Funnel` và chưa đối chiếu backend công khai với 3 màn mới |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Checklist điện thoại thật & môi trường Vercel/Funnel (`UIV-05.1`, `UIV-05.2`):** Cần điền đầy đủ bảng 16 bước và đo giới hạn kích thước request body thực tế qua Vercel rewrite / Tailscale Funnel khi gửi `3` ảnh gần `5 MB` tại [`tests/cases/v2-60-feedback-phone-checklist.md`](../cases/v2-60-feedback-phone-checklist.md), đồng thời đối chiếu 3 màn mới với backend công khai.
2. **Các mục tồn đọng UX/phiên đã ghi trong `docs/sprint-2/TASKS.md`:**
   - `sessionStorage` của `V2-23` chưa được xóa khi đăng xuất và các tab cùng trình duyệt chưa đồng bộ tài khoản (tồn tại từ trước).
   - Ở màn Thu phí, vai trò `ADMIN` hiện thấy nhãn `"Chỉ xem"`; phần đối chiếu công nợ nếu tải lỗi sẽ che cả QR hợp lệ.
3. **Độ ổn định Vitest trên Windows khi chạy song song:** Khi chạy đủ 61 tệp mặc định song song, test `v2-60-feedback.test.tsx > lists with household codes...` và `s12-ui-qa-round2.test.tsx` có thể nhạy cảm với tải CPU; chạy `--maxWorkers=1` và chạy riêng 10 tệp `V2-60` đều Pass 100%.
