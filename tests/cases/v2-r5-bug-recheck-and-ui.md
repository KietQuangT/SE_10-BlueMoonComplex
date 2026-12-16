# Ca kiểm thử chạy lại lỗi tồn đọng và giao diện S06 / S09 / S10 (V2-R5)

- **Tác vụ:** `V2-R5` — Chạy lại `BUG-001`, `BUG-002`, `BUG-003` trên `main` hiện hành và kiểm thử trực tiếp trên trình duyệt cho `S06 UI`, `S09 UI → API`, `S10 UI 360px`
- **Tài liệu nguồn đối chiếu:** [docs/sprint-2/TASKS.md](../../docs/sprint-2/TASKS.md), [docs/VALIDATION.md](../../docs/VALIDATION.md), [tests/report/01-bao-cao-loi.md](../report/01-bao-cao-loi.md), [tests/cases/routes.md](routes.md), [tests/README.md](../README.md)
- **Tệp test tự động nền đối chiếu:** `frontend/src/test/absence-{draft,form,return,suggest}.test.tsx`, `s09-{csrf-actor,payments,routes}.test.{ts,tsx}`, `s10-{api,detail,invoices,session}.test.{ts,tsx}`

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Kết hợp chạy suite Vitest nền và dựng stack cục bộ độc lập (MySQL cách ly múi giờ `+00:00`, backend JAR Spring Boot `--spring.profiles.active=local` ghi log ra tệp tạm, frontend Vite `5173` proxy sang `8080`) rồi thao tác qua Playwright MCP với dữ liệu tổng hợp riêng của `V2-R5`.
2. **Bảo mật & Dữ liệu mẫu:** Tuyệt đối không ghi mật khẩu thật, session cookie hay token CSRF vào báo cáo; sử dụng tài khoản tổng hợp (`v2r5_admin`, `v2r5_acc`, `v2r5_res`) và hộ mẫu `V2R5-H01` (căn `A-205`).
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi được ghi tại [tests/report/v2-r5-bug-recheck-and-ui.md](../report/v2-r5-bug-recheck-and-ui.md).

---

## Mục lục bộ ca kiểm thử (12 ca)

- **Nhóm 1: Chạy lại các lỗi tồn đọng (`BUG-001`, `BUG-002`, `BUG-003`)** (`VR5-01.1` – `VR5-01.3`)
- **Nhóm 2: Kiểm thử giao diện `S06 UI` qua backend thực tế** (`VR5-02.1` – `VR5-02.3`)
- **Nhóm 3: Kiểm thử luồng `S09 UI → API` thu tiền mặt & hủy biên lai** (`VR5-03.1` – `VR5-03.3`)
- **Nhóm 4: Kiểm thử giao diện `S10 UI 360px` & bảo mật hiển thị** (`VR5-04.1` – `VR5-04.3`)

---

## Nhóm 1: Chạy lại các lỗi tồn đọng (`BUG-001`, `BUG-002`, `BUG-003`)

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VR5-01.1` | Chạy lại `BUG-001`: Đối chiếu header `X-Request-Id` của `GET /api/v1/system/info` (`200`) và `GET /api/v1/accounts` chưa xác thực (`401`) với file log backend (`RequestIdFilter.java`, `01-bao-cao-loi.md`) | Khách / Hệ thống | Cả response `200` và `401` đều trả header `X-Request-Id` UUID và tìm thấy `requestId` tương ứng trong log ứng dụng backend |
| `VR5-01.2` | Chạy lại `BUG-002`: Điều hướng `ADMIN` tới `/accountant/fee-rates` và đối chiếu `ROUTE-20.ADMIN` (`tests/cases/routes.md`, `DECISIONS.md` D25) | ADMIN | Giao diện và đặc tả `tests/cases/routes.md` thống nhất cùng hành vi được chốt theo `DECISIONS.md` D25 (không còn sai lệch giữa đặc tả 403 và trang chỉ đọc `200`) |
| `VR5-01.3` | Chạy lại `BUG-003`: Kiểm tra tham chiếu `tools/dev/` trong `tests/README.md` và hiện trạng thư mục `scripts/` (`01-bao-cao-loi.md`) | Kỹ thuật / QA | `tests/README.md` không còn chỉ dẫn tới `tools/dev/` và các script phát triển cục bộ tồn tại hợp lệ trong `scripts/` |

## Nhóm 2: Kiểm thử giao diện `S06 UI` qua backend thực tế

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VR5-02.1` | Suite nền `absence-*.test.tsx` và gửi khai báo tạm vắng từ `/resident/absence` qua API thực (`V2-R5`, `VALIDATION.md`) | RESIDENT | 4 suite Vitest S06 Đạt; gửi đơn cho nhân khẩu trong hộ thành công, hiển thị `Chờ duyệt` và ghi bản ghi `PENDING` vào `residency_changes` |
| `VR5-02.2` | Autocomplete gợi ý nhân khẩu (`GET /api/v1/residents/suggest`) và duyệt đơn tại `/admin/absence-approvals` (`absence-suggest.test.tsx`, `V2-R5`) | ADMIN | Gõ `>= 2` ký tự gọi API `/residents/suggest` và hiển thị option khớp để lọc; xác nhận duyệt chuyển trạng thái đơn sang `APPROVED` và nhân khẩu sang `TEMPORARILY_ABSENT` trong DB |
| `VR5-02.3` | Ghi nhận quay lại cư trú tại `/admin/households/1`, đóng modal bằng phím `Escape` và kiểm tra viewport `360×800` (`absence-return.test.tsx`, `VALIDATION.md`) | ADMIN | Nhấn `Escape` đóng hộp thoại xác nhận mà không làm thay đổi DB; xác nhận `Đã quay lại` cập nhật `RESIDING` và `residency_changes` (`RETURN`); `scrollWidth <= 360` ở các màn S06 |

## Nhóm 3: Kiểm thử luồng `S09 UI → API` thu tiền mặt & hủy biên lai

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VR5-03.1` | Suite nền `s09-*.test.{ts,tsx}` và tra cứu hóa đơn còn nợ của hộ `V2R5-H01` tại `/accountant/collections` (`V2-R5`) | ACCOUNTANT | 3 suite Vitest S09 Đạt; mở chi tiết hóa đơn kỳ `12/2026` hiển thị đủ tổng tiền (`400.000 đ`), dòng phí thành phần và lịch sử biên lai trống |
| `VR5-03.2` | Thu tiền mặt một phần (`150.000 đ`) qua modal tại `/accountant/collections` (`V2-R5`, `VALIDATION.md`) | ACCOUNTANT | Gọi `POST /api/v1/invoices/1/receipts` trả `201`; UI hiển thị `#1` `150.000 đ`, `Còn nợ 250.000 đ`; MySQL ghi `payment_receipts` (`POSTED`, `debt_after=250000`) và `audit_log` (`RECEIPT_RECORDED`) |
| `VR5-03.3` | Thu thêm (`50.000 đ`) rồi hủy biên lai `#2` kèm lý do mẫu tại `/accountant/collections` (`V2-R5`) | ACCOUNTANT | Gọi `POST /api/v1/invoices/1/receipts` (`201`) và `POST /api/v1/receipts/2/void` (`200`); `#2` chuyển `VOIDED` trong DB kèm `void_reason` và `audit_log` (`RECEIPT_VOIDED`), công nợ UI hoàn về `250.000 đ` |

## Nhóm 4: Kiểm thử giao diện `S10 UI 360px` & bảo mật hiển thị

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VR5-04.1` | Suite nền `s10-*.test.{ts,tsx}` và danh sách hóa đơn `M-32` (`/resident/invoices`) tại `360×800` ở giao diện Sáng (`light`) và Tối (`dark`) (`VALIDATION.md`) | RESIDENT | 4 suite Vitest S10 Đạt; trên `360×800` cả Sáng và Tối có `documentElement.scrollWidth <= 360`, không tràn ngang |
| `VR5-04.2` | Lọc trạng thái `Đã thanh toán một phần` trên `M-32` và kiểm tra chỉ đọc qua Network (`s10-invoices.test.tsx`, `V2-R5`) | RESIDENT | Hiển thị đúng `Tổng cộng 400.000 đ`, `Còn nợ 250.000 đ`; áp dụng lọc gửi `GET /api/v1/resident/invoices?...paymentStatus=PARTIALLY_PAID => 200`; `0` request ghi (`POST`/`PUT`/`PATCH`/`DELETE`) |
| `VR5-04.3` | Chi tiết hóa đơn `M-33` (`/resident/invoices/1`) tại `360×800` (Sáng/Tối) và kiểm tra che thông tin nhạy cảm (`s10-detail.test.tsx`, `VALIDATION.md`) | RESIDENT | Cả Sáng và Tối đều có `scrollWidth <= 360`; hiển thị đủ 2 dòng phí (`350.000 đ`, `50.000 đ`) và 2 phiếu thu; DOM và payload JSON không lộ tên/username người thu hay `void_reason` gốc (hiển thị `"Đã lưu lý do hủy tại BQL"`) |
