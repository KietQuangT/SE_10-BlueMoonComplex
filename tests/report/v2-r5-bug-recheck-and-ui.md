# Báo cáo kiểm thử chi tiết: Chạy lại lỗi tồn đọng và giao diện S06 / S09 / S10 (V2-R5)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-r5-bug-recheck-and-ui.md`](../cases/v2-r5-bug-recheck-and-ui.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 12 ca từ `VR5-01.1` đến `VR5-04.3` thuộc tác vụ `V2-R5` trên nhánh `main` tại commit `40105db` (chạy lại `BUG-001`, `BUG-002`, `BUG-003` và thực thi trực tiếp UI → API → DB cho `S06 UI`, `S09 UI → API`, `S10 UI 360px`). Kết quả: **10 Đạt** (`83.33%`), **2 Không đạt** (`VR5-01.1` xác nhận `BUG-001` còn tái hiện; `VR5-01.2` xác nhận `BUG-002` còn sai lệch trong `tests/cases/routes.md`), **0 Bị chặn**, **0 Chưa thực thi**.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **12** |
| Số ca Đạt (Pass) | **10** |
| Số ca Không đạt (Fail) | **2** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **83.33%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy thực tế (ngày 16/12/2026, `main@40105db`):**
  - Hệ điều hành Windows, Temurin JDK `21.0.13`, Spring Boot JAR (`bluemoon-backend-0.1.0-SNAPSHOT.jar`, `--spring.profiles.active=local`, cổng `127.0.0.1:8080`, `/actuator/health` trả `UP`), MySQL cách ly `9.7.4` (cổng `127.0.0.1:3322`, `--default-time-zone=+00:00`, cơ sở dữ liệu `bluemoon_v2r5` đã chạy đủ Flyway `V1`–`V25`), Vite dev server `http://localhost:5173` proxy `/api` & `/actuator` sang `8080`, Playwright MCP.
  - Dữ liệu tổng hợp dùng riêng cho phiên kiểm thử (đã xóa sạch thư mục tạm sau khi kết thúc): hộ `V2R5-H01` (căn `A-205`, diện tích `70.00 m²`, trạng thái `ACTIVE`), 2 nhân khẩu `RESIDING` (`Nguyễn Văn Minh`, `Trần Thị Hoa`), 3 tài khoản tổng hợp (`v2r5_admin`, `v2r5_acc`, `v2r5_res`), 1 kỳ thu `2026-12` (`ISSUED`, hạn `2026-12-31`) với hóa đơn `#1` tổng `400.000 đ` (`Phí quản lý: 350.000 đ`, `Phí rác sinh hoạt: 50.000 đ`).
- **Suite tự động nền (`frontend/` Vitest `3.2.7`):**
  - Chạy **11 tệp** (`absence-draft.test.tsx`, `absence-form.test.tsx`, `absence-return.test.tsx`, `absence-suggest.test.tsx`, `s09-csrf-actor.test.ts`, `s09-payments.test.ts`, `s09-routes.test.tsx`, `s10-api.test.ts`, `s10-detail.test.tsx`, `s10-invoices.test.tsx`, `s10-session.test.tsx`): **11/11 tệp, 80/80 tests Đạt** (`Duration: 10.86s`, 0 failures).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `VR5-01.1` | Chạy lại `BUG-001` (`X-Request-Id` vs log ứng dụng) | ❌ Không đạt | `GET /api/v1/system/info` (`200`, `X-Request-Id: db9ca609-8ea6-401a-8800-971fa4c4e87e`) và `GET /api/v1/accounts` (`401`, `X-Request-Id: f40e82df-0551-40c8-975f-9799c83d835a`) đều cho **0** dòng khớp trong log backend (`78` dòng trước/sau); `RequestIdFilter.java` chỉ đặt `MDC` và response header, chưa ghi log request |
| `VR5-01.2` | Chạy lại `BUG-002` (`ADMIN` tại `/accountant/fee-rates` vs `routes.md`) | ❌ Không đạt | Thực tế khi `v2r5_admin` truy cập `http://localhost:5173/accountant/fee-rates` nhận `200 OK` (`/api/v1/fee-types`, `/api/v1/fee-rates?page=0&size=10`), hiển thị `<h1>Đơn giá các loại phí</h1>` kèm banner chỉ đọc đúng `DECISIONS.md` D25; tuy nhiên `tests/cases/routes.md` (`ROUTE-20.ADMIN`) vẫn kỳ vọng trang `403` `"Bạn không có quyền truy cập trang này."` |
| `VR5-01.3` | Chạy lại `BUG-003` (`tools/dev/` vs `scripts/`) | ✅ Đạt | Rà soát `tests/README.md` cho `0` kết quả khớp `tools/dev`; thư mục gốc `scripts/` đã có đủ `dev-all.sh`, `free-dev-ports.sh`, `seed-demo.mjs`, `mock-email.sh` |
| `VR5-02.1` | Suite nền `S06` và gửi khai báo tạm vắng từ `/resident/absence` | ✅ Đạt | 4 tệp Vitest `absence-*.test.tsx` Đạt; `v2r5_res` gửi đơn cho `Trần Thị Hoa` (`2026-12-16` – `2026-12-20`) hiện `"Đã gửi đơn và đang chờ duyệt."` và ghi `residency_changes.id=1` (`TEMPORARY_ABSENCE`, `PENDING`) |
| `VR5-02.2` | Autocomplete gợi ý nhân khẩu và duyệt đơn tại `/admin/absence-approvals` | ✅ Đạt | Gõ `"Ho"` kích hoạt `GET /api/v1/residents/suggest?q=Ho => 200`, chọn option `Trần Thị Hoa · Hộ V2R5-H01 · Căn A-205`; bấm `Duyệt` → `Duyệt đơn` cập nhật MySQL `residency_changes.status='APPROVED'` và `residents.residency_status='TEMPORARILY_ABSENT'` |
| `VR5-02.3` | Ghi nhận quay lại cư trú, đóng modal bằng `Escape` & kiểm tra `360×800` | ✅ Đạt | Bấm `Escape` trên hộp thoại `Duyệt đơn` và `Đã quay lại` đều đóng modal sạch (`dialogCount=0`), không ghi dữ liệu; xác nhận `Đã quay lại` chuyển `Trần Thị Hoa` về `RESIDING` (`audit_log`: `RESIDENT_RETURNED`); `docScrollWidth=345` (`/resident/absence`, `/admin/households/1`) và `360` (`/admin/absence-approvals`) tại `360×800` |
| `VR5-03.1` | Suite nền `S09` và tra cứu hóa đơn còn nợ tại `/accountant/collections` | ✅ Đạt | 3 tệp Vitest `s09-*` Đạt; `v2r5_acc` mở `Xem A-205, kỳ 12/2026` thấy `400.000 đ` (`Phí quản lý: 350.000 đ`, `Phí rác sinh hoạt: 50.000 đ`) và mục biên lai trống |
| `VR5-03.2` | Thu tiền mặt một phần (`150.000 đ`) qua UI → API → MySQL | ✅ Đạt | `POST /api/v1/invoices/1/receipts => 201`; UI cập nhật `Đã thanh toán 150.000 đ`, `Còn nợ 250.000 đ`; `payment_receipts` `#1` (`POSTED`, `amount=150000`, `applied_amount=150000`, `debt_after=250000`) và `audit_log` (`RECEIPT_RECORDED`) khớp |
| `VR5-03.3` | Thu thêm (`50.000 đ`) và hủy biên lai `#2` kèm lý do mẫu | ✅ Đạt | `POST /api/v1/invoices/1/receipts => 201`, tiếp theo `POST /api/v1/receipts/2/void => 200`; `payment_receipts` `#2` mang `status='VOIDED'`, `voided_by=2`, `audit_log` ghi `RECEIPT_VOIDED`, UI công nợ hoàn về `250.000 đ` |
| `VR5-04.1` | Suite nền `S10` và `M-32` (`/resident/invoices`) tại `360×800` (Sáng & Tối) | ✅ Đạt | 4 tệp Vitest `s10-*` Đạt; tại `360×800`, `M-32` cho `innerWidth=360`, `docScrollWidth=345` ở cả `data-theme="light"` và `data-theme="dark"` |
| `VR5-04.2` | Lọc `Đã thanh toán một phần` trên `M-32` & kiểm tra chỉ đọc qua Network | ✅ Đạt | Chọn `Đã thanh toán một phần` + `Áp dụng` gửi `GET /api/v1/resident/invoices?page=0&size=20&paymentStatus=PARTIALLY_PAID => 200`; hiển thị `Tổng cộng 400.000 đ`, `Còn nợ 250.000 đ`; `0` request ghi phía Cư dân |
| `VR5-04.3` | Chi tiết `M-33` (`/resident/invoices/1`) tại `360×800` (Sáng/Tối) & che dữ liệu nhạy cảm | ✅ Đạt | Cả `dark` và `light` tại `360×800` đạt `docScrollWidth=345`; đủ 2 dòng phí và 2 phiếu thu; DOM và payload JSON (`/api/v1/resident/invoices/1`, `/api/v1/resident/receipts`) đều trả `false` khi kiểm tra rò rỉ tên/username người thu hay `void_reason` gốc (phiếu `#2` chỉ hiển thị `"Đã lưu lý do hủy tại BQL"`) |

---

## 4. Phát hiện và lưu ý kỹ thuật

1. **Tổng kết 3 bug cũ trên `main@40105db`:**
   - **`BUG-001` (Vẫn mở):** `RequestIdFilter.java` vẫn chưa có câu lệnh log truy cập cho request thường (`200`/`401`), nên `X-Request-Id` phản hồi cho client không đối chiếu được trong log ứng dụng.
   - **`BUG-002` (Chờ cập nhật tài liệu ngoài phạm vi `tests/` hiện tại):** Ứng dụng thực thi đúng quyết định `D25` (cho phép `ADMIN` xem chỉ đọc `/accountant/fee-rates`), nhưng dòng `ROUTE-20.ADMIN` trong `tests/cases/routes.md` vẫn giữ kỳ vọng cũ `403`. Khuyến nghị mở PR riêng cập nhật `tests/cases/routes.md` (`ROUTE-20.ADMIN` sang `200` chỉ đọc) và đồng bộ trạng thái `V2-R5` trong `docs/VALIDATION.md` & `docs/sprint-2/TASKS.md` (không sửa trong PR này để giữ ranh giới mỗi PR chỉ chứa 1 tệp `V2-R5` trong `tests/`).
   - **`BUG-003` (Đã đóng):** `tests/README.md` đã bỏ tham chiếu `tools/dev/`, khớp với bộ script trong `scripts/`.
2. **Ghi nhận ngoài lề khi kiểm tra S10 (`404` mong đợi trên `/payment-requests/current`):** Khi cư dân mở `/resident/invoices` lúc chưa tạo yêu cầu QR `V2-20`, UI gọi `GET /api/v1/resident/payment-requests/current` nhận `404 Not Found` (được xử lý êm trên giao diện, không chặn render hay tràn khung).
