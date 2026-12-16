# Ca kiểm thử E2E, hồi quy và nghiệm thu (V2-71)

- **Tác vụ:** `V2-71` — Kiểm thử đầu cuối (`E2E`) trên backend thật, hồi quy `v1` + `v2`, kiểm tra gói chạy local, phân quyền chéo hộ và nghiệm thu giao diện trên điện thoại thật
- **Tài liệu nguồn đối chiếu:** [docs/sprint-2/TASKS.md](../../docs/sprint-2/TASKS.md), [docs/VALIDATION.md](../../docs/VALIDATION.md), [tests/cases/e2e.md](e2e.md), [tests/cases/v2-40-visitor-phone-checklist.md](v2-40-visitor-phone-checklist.md), [tests/cases/v2-60-feedback-phone-checklist.md](v2-60-feedback-phone-checklist.md), [tests/README.md](../README.md)

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Kết hợp chạy toàn bộ suite tự động Frontend (`Vitest`) + bản dựng (`tsc -b && vite build`), suite Backend Unit + Integration (`mvnw -Pintegration verify` trên MySQL cô lập múi giờ `+00:00`), và thực thi trực tiếp UI → API → DB qua Playwright MCP lẫn thiết bị điện thoại thật qua LAN Wi-Fi trên stack cục bộ (`backend` JAR `--spring.profiles.active=local`, MySQL `9.7.4`, Vite `5173`).
2. **Bảo mật & Dữ liệu mẫu:** Tuyệt đối không ghi mật khẩu thật, mật khẩu thử nghiệm, session cookie, CSRF token hay nội dung văn bản tự do do người dùng nhập trên điện thoại vào báo cáo; dùng các định danh tổng hợp `V271-H01`, `V271-H02`, `v271_admin`, `v271_acc`, `v271_res1`, `v271_res2`.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi được ghi tại [tests/report/v2-71-e2e-acceptance.md](../report/v2-71-e2e-acceptance.md).

---

## Mục lục bộ ca kiểm thử (13 ca)

- **Nhóm 1: Hồi quy toàn phần `v1` + `v2` (`Frontend` & `Backend`)** (`E2E2-01.1` – `E2E2-01.3`)
- **Nhóm 2: Luồng E2E `Phí → Nhắc nợ → QR → Kế toán xác nhận → Biên lai`** (`E2E2-02.1` – `E2E2-02.3`)
- **Nhóm 3: Luồng E2E `Phản ánh kèm ảnh đến hoàn thành`** (`E2E2-03.1` – `E2E2-03.2`)
- **Nhóm 4: Phân quyền RBAC, cô lập chéo hộ và gói chạy local** (`E2E2-04.1` – `E2E2-04.3`)
- **Nhóm 5: Kiểm thử trực tiếp trên điện thoại thật và điều kiện nghiệm thu** (`E2E2-05.1` – `E2E2-05.2`)

---

## Nhóm 1: Hồi quy toàn phần `v1` + `v2` (`Frontend` & `Backend`)

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `E2E2-01.1` | Chạy toàn bộ suite Frontend (`npm test -- --maxWorkers=1`) và build production (`npm run build`: `tsc -b && vite build`) | Hệ thống / CI | Toàn bộ tệp test Vitest (`v1` + `v2`) đạt `0` thất bại và build TypeScript/Vite hoàn tất không lỗi |
| `E2E2-01.2` | Chạy toàn bộ Backend Unit Test (`Surefire` trong `mvnw -B -ntp -Pintegration verify`) | Hệ thống / CI | Tất cả unit test đạt, hoặc ghi rõ ngoại lệ nếu test phụ thuộc POSIX không chạy được trên Windows |
| `E2E2-01.3` | Chạy toàn bộ Backend Integration Test (`Failsafe` `-Pintegration verify`) với user MySQL cô lập có đủ quyền schema | Hệ thống / CI | Toàn bộ `*IT` chạy đủ (không skip do thiếu quyền `CREATE DATABASE`) và đạt `0` lỗi/thất bại |

## Nhóm 2: Luồng E2E `Phí → Nhắc nợ → QR → Kế toán xác nhận → Biên lai`

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `E2E2-02.1` | Cư dân mở thông báo nhắc nợ quá hạn (`/resident/notifications`) và tạo yêu cầu thanh toán QR (`/resident/payment-request`, `V2-31`, `V2-20`) | RESIDENT (`v271_res1`) | Hiển thị thẻ `"Khẩn · Nhắc nợ phí"` (`410.000 đ`); bấm `"Thanh toán bằng QR"` → tạo QR trả `POST /api/v1/resident/payment-requests => 201`, hiện nhãn `MÔ PHỎNG` |
| `E2E2-02.2` | Kế toán xác nhận yêu cầu QR tại `/accountant/payment-requests` và kiểm tra biên lai `/accountant/receipts/{id}` (`V2-21`, `V2-22`, `V2-23`) | ACCOUNTANT (`v271_acc`) | Xác nhận cập nhật `payment_requests` sang `CONFIRMED`, sinh `payment_receipts` (`QR_SIM`, `POSTED`, `debt_after=0`); trang biên lai hiển thị đủ thông tin và dòng `"Không phải hóa đơn thuế, không chữ ký số."` |
| `E2E2-02.3` | Cư dân kiểm tra lại `/resident/invoices` và mở biên lai `/resident/receipts/{id}` sau khi kế toán xác nhận (`V2-22`, `V2-23`) | RESIDENT (`v271_res1`) | Công nợ hóa đơn kỳ `11/2026` cập nhật `0 đ` (`Đã thanh toán`), phiếu thu hiện `QR mô phỏng` và trang biên lai xem/in hoạt động kèm nhãn mô phỏng |

## Nhóm 3: Luồng E2E `Phản ánh kèm ảnh đến hoàn thành`

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `E2E2-03.1` | Cư dân gửi phản ánh kèm tệp PNG tại `/resident/feedback/new` và xem ảnh đã lưu (`V2-32`) | RESIDENT (`v271_res1`) | `POST /api/v1/resident/feedback => 201`, lưu `feedback` (`NEW`) và ảnh `image/png` vào `feedback_images`; mở lại dòng tải ảnh `200 OK` |
| `E2E2-03.2` | Ban quản trị tiếp nhận (`Bắt đầu xử lý`), hoàn thành tại `/admin/feedback` và cư dân kiểm tra kết quả + thông báo (`V2-33`, `V2-30`) | ADMIN (`v271_admin`), RESIDENT (`v271_res1`) | `ADMIN` tải được ảnh (`200`), gán người phụ trách chuyển `IN_PROGRESS` rồi `COMPLETED` (lưu `completed_at`); `RESIDENT` thấy `"Đã hoàn thành"` ở danh sách phản ánh và đủ 2 thông báo tiến độ tại `/resident/notifications` |

## Nhóm 4: Phân quyền RBAC, cô lập chéo hộ và gói chạy local

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `E2E2-04.1` | Cô lập chéo hộ: `RESIDENT` hộ khác (`v271_res2`, `V271-H02`) truy cập hóa đơn, biên lai và ảnh phản ánh của `V271-H01` | RESIDENT (`v271_res2`) | Tất cả endpoint `/api/v1/resident/invoices/{id}`, `/receipts/{id}`, `/feedback/{id}/images/{imgId}` của `V271-H01` đều trả `403` hoặc `404`, không rò rỉ dữ liệu |
| `E2E2-04.2` | Kiểm tra ma trận phân quyền RBAC giữa 3 vai trò (`RESIDENT`, `ACCOUNTANT`, `ADMIN`) trên backend thật (`SecurityConfig.java`) | RESIDENT, ACCOUNTANT, ADMIN | `RESIDENT` bị chặn (`403`) ở API `ADMIN`/`ACCOUNTANT`; `ACCOUNTANT` bị chặn (`403`) ở `/api/v1/accounts`, `/feedback`, `/resident/invoices`; `ADMIN` bị chặn (`403`) khi gọi thu tiền mặt `POST /api/v1/invoices/{id}/receipts` |
| `E2E2-04.3` | Kiểm tra gói chạy local trong `scripts/` (`seed-demo.mjs`, `dev-all.sh`, `free-dev-ports.sh`, `mock-email.sh`, `restore-rehearsal.sh`) | Kỹ thuật / QA | `node --check scripts/seed-demo.mjs` thoát mã `0`; đủ các script khởi tạo, seed và kiểm tra sao lưu/khôi phục trong `scripts/` |

## Nhóm 5: Kiểm thử trực tiếp trên điện thoại thật và điều kiện nghiệm thu

| Mã | Ca kiểm thử (ánh xạ nguồn) | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `E2E2-05.1` | Kiểm thử trực tiếp trên điện thoại thật qua LAN Wi-Fi (`5173 → 8080`): đăng nhập, QR & In/Lưu PDF, gửi phản ánh kèm ảnh thật, đăng ký khách thăm (`V2-40`) và mượn dụng cụ (`V2-41`) | Người kiểm thử (`v271_res1`) | Truy cập được trang qua LAN, các thao tác chính hiển thị và lưu dữ liệu thành công xuống MySQL mà không vỡ/che thanh điều hướng |
| `E2E2-05.2` | Nghiệm thu tổng thể: hoàn tất đo hiệu năng sau `v2` (`V2-70`), lập biên bản nghiệm thu và xác nhận của PO đối với lỗi tồn đọng (`docs/sprint-2/TASKS.md`) | Cả nhóm & PO | Có kết quả `V2-70` (≤ 3 giây trên 10.000 hồ sơ), biên bản nghiệm thu và ghi nhận chấp thuận của PO |
