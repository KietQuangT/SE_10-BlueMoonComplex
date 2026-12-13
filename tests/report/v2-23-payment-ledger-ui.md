# Báo cáo kiểm thử chi tiết: Giao diện QR mô phỏng, xác nhận và biên lai in (V2-23)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-23-payment-ledger-ui.md`](../cases/v2-23-payment-ledger-ui.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 16 ca từ `QRU-01.1` đến `QRU-05.2` cho giao diện cư dân tạo/xem/hủy QR, ví mô phỏng chỉ đọc, màn hình kế toán xác nhận/từ chối (`ADMIN` chỉ xem) và trang biên lai in được (Task `V2-23`, WBS `3.1.1.3`, `PBI-014`, quyết định **D40**, **D44**, **D45**).

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **16** |
| Số ca Đạt (Pass) | **14** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **2** |
| **Tỷ lệ Đạt** | **87.50%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Chưa thực thi".** 14 ca (`QRU-01.1` – `QRU-04.3`) được xác nhận Đạt bằng 27 test tự động trong 4 tệp `v2-23-*` (Vitest + JSDOM + React Testing Library) và lệnh build production chạy trực tiếp trên mã nguồn `main` tại commit `f919012`. Ca `QRU-05.1` (walkthrough trình duyệt thật với backend thật, in/lưu PDF qua hộp thoại thật, quét QR trên điện thoại thật) và `QRU-05.2` (các nhánh biên phụ chưa có unit test riêng) đánh dấu **Chưa thực thi (Not run)**.

- **Môi trường chạy (ngày 12/12/2026, `main` `f919012`):**
  - Hệ điều hành: Windows, Node.js, Vitest `3.2.7` (`jsdom`), TypeScript + Vite `6.4.5`.
- **Lệnh và kết quả thực thi thực tế (`cd frontend`):**
  - `npm test -- --reporter=verbose src/test/v2-23-api.test.ts src/test/v2-23-resident.test.tsx src/test/v2-23-workspace.test.tsx src/test/v2-23-receipt-and-routes.test.tsx`: **4 files, 27/27 tests Pass, BUILD/RUN SUCCESS**:
    - `src/test/v2-23-api.test.ts`: **10/10 Pass**
    - `src/test/v2-23-resident.test.tsx`: **6/6 Pass**
    - `src/test/v2-23-workspace.test.tsx`: **5/5 Pass**
    - `src/test/v2-23-receipt-and-routes.test.tsx`: **6/6 Pass**
  - Toàn bộ `npm test`: **370/371 Pass (52/53 files)**; `1` ca timeout `>5000ms` ở tệp cũ ngoài phạm vi `V2-23` (`src/test/s12-ui-qa-round2.test.tsx > limits typed agency and reference codes at their approved boundaries`).
  - `npm run build` (`tsc -b && vite build`): **Thành công** trong `2.65s` (xuất `dist/assets/index-C5SiNy2F.js` `723.04 kB`, có cảnh báo chunk `> 500 kB`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `QRU-01.1` | Dựng lệnh tạo yêu cầu không gửi `amount`, `GET /current` 0 param, phân trang & biên lai | ✅ Đạt | `v2-23-api.test.ts`: `builds create commands...`, `fetches current request with zero query params...`, `fetches paginated pending requests and role-specific printable receipts`, `parses Decision objects...` |
| `QRU-01.2` | Kiểm tra lại actor/hộ trước khi ghi & CSRF retry; cách ly `sessionStorage` với S09 | ✅ Đạt | `v2-23-api.test.ts`: `revalidates actor before initial write and before automatic CSRF retry`, `keeps V2-23 pending command storage strictly isolated from S09 and scoped by householdId`, `blocks resident writes when actor household changes` |
| `QRU-01.3` | Từ chối payload phản hồi sai cấu trúc từ server | ✅ Đạt | `v2-23-api.test.ts`: `rejects malformed server responses cleanly` |
| `QRU-01.4` | Mã hóa `qrPayload` UTF-8 thành QR SVG quiet zone 4 & ánh xạ 11 mã lỗi | ✅ Đạt | `v2-23-api.test.ts`: `encodes exact Vietnamese UTF-8 qrPayload with a 4-module quiet zone`, `maps verified V2-20/21/22 backend error codes to Vietnamese messages` |
| `QRU-02.1` | Tạo yêu cầu tổng nợ sau tối đa 2 chạm, mở QR; chặn khi có credit/hết nợ | ✅ Đạt | `v2-23-resident.test.tsx`: `creates an all-debt payment request in 2 taps, reconciles with GET /current, and opens QR page`, `blocks QR creation when household has credit balance or zero debt` |
| `QRU-02.2` | Cảnh báo thay thế yêu cầu cũ & xử lý `GET /current` sau tạo trả `404` | ✅ Đạt | `v2-23-resident.test.tsx`: `shows replacement warning inside create dialog and does not resurrect stale replay when GET /current returns 404` |
| `QRU-02.3` | Tạo yêu cầu 1 hóa đơn & thử gửi lại lệnh bất định giữ nguyên UUID | ✅ Đạt | `v2-23-resident.test.tsx`: `supports single-invoice payment from ApiInvoiceDetailPage and retries uncertain command with same UUID` |
| `QRU-02.4` | Trang QR & ví mô phỏng xử lý `stale`, quá hạn, `404` D44 & hủy lệnh | ✅ Đạt | `v2-23-resident.test.tsx`: `removes QR and disables wallet when request is stale, and handles D44 missing state & cancellation`, `renders read-only mock wallet from live API with zero mutation controls and hides stale/missing requests` |
| `QRU-03.1` | Giữ lựa chọn qua refresh, xác nhận không auto-focus & link biên lai khớp kỳ | ✅ Đạt | `v2-23-workspace.test.tsx`: `keeps stable selection across refresh, confirms a request, and renders real receipt links with joined periods` |
| `QRU-03.2` | Xử lý `409 STALE` (tự làm mới giữ STALE, tải lại thủ công cấp UUID mới) & từ chối | ✅ Đạt | `v2-23-workspace.test.tsx`: `marks request known-stale on 409 STALE, disables confirm, keeps reject available, and validates reject reason`, `keeps STALE after automatic refresh and uses a new key after manual reload` |
| `QRU-03.3` | Khôi phục xác nhận bất định cùng UUID, tự lùi trang rỗng & `ADMIN` chỉ đọc | ✅ Đạt | `v2-23-workspace.test.tsx`: `recovers from uncertain confirmation with the exact same UUID and recovers empty page to previous page`, `renders admin workspace strictly read-only without confirm, reject, or receipt links` |
| `QRU-04.1` | Hiển thị `QR_SIM` vs `CASH`, gọi `window.print()`, xóa dữ liệu cũ khi đổi `:id` | ✅ Đạt | `v2-23-receipt-and-routes.test.tsx`: `renders QR_SIM and CASH printable receipts from role-specific endpoints and triggers window.print()`, `clears previous receipt immediately when route id changes before next fetch resolves` |
| `QRU-04.2` | Xử lý `409 RECEIPT_VOIDED` và `404 RECEIPT_NOT_FOUND` (ẩn nút in) | ✅ Đạt | `v2-23-receipt-and-routes.test.tsx`: `prohibits printing and clears receipt data on RECEIPT_VOIDED and RECEIPT_NOT_FOUND` |
| `QRU-04.3` | Guard URL theo vai trò, link `In biên lai` S09 chỉ cho kế toán & cô lập CSS in A4 | ✅ Đạt | `v2-23-receipt-and-routes.test.tsx`: `enforces role guards on direct URL navigation...`, `shows In biên lai link in S09 ApiCollectionsPage for ACCOUNTANT only and never for ADMIN`, `scopes print selectors to receipts and uses a named A4 page` |
| `QRU-05.1` | Walkthrough trình duyệt thật + backend thật, thiết bị `360px`, hộp thoại in & quét QR điện thoại | ⬜ Chưa thực thi | Chưa chạy kiểm thử trình duyệt thật/điện thoại thật trên lượt này (mô tả PR `#91` trước đó mới thử Chrome headless + PDF headless trên backend tạm) |
| `QRU-05.2` | Các nhánh biên UI phụ (`:id=abc`, `ResidentBillingHistory`, chế độ `demo`, đổi tài khoản cùng tab) | ⬜ Chưa thực thi | Đã có xử lý trong `App.tsx`/`PrintableReceiptPage.tsx` nhưng chưa có test tự động bao phủ trong `v2-23-*.test.tsx` |

---

## 4. Phát hiện và quan sát

1. **Tất cả 27 ca unit/component của `V2-23` Đạt trên Vitest**, kèm build production (`tsc -b && vite build`) thành công. Tuy nhiên toàn bộ `v2-23-*` đang chạy trên JSDOM với API/context giả lập; ca thực tế trình duyệt/điện thoại (`QRU-05.1`) và nhánh biên phụ (`QRU-05.2`) chưa thực thi trong lượt chạy này.
2. **Các điểm mở kỹ thuật ghi nhận từ [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md) và đối soát mã nguồn:**
   - Lệnh chờ đối soát phía kế toán được lưu trong `sessionStorage` kèm nguyên văn lý do từ chối `rejectReason` (cần chốt chấp nhận về bảo mật lưu tạm phía client).
   - Hộp thoại "Tạo yêu cầu" ước tính số tiền từ tóm tắt hóa đơn nên có thể lệch với số tiền server tạo nếu hộ có hóa đơn `ISSUED` thuộc kỳ chưa `ISSUED` (khi mở màn QR vẫn hiển thị đúng số tiền server).
   - Thanh điều hướng dưới trên mobile (`<= 680px`) bị ẩn ở màn QR, ví mô phỏng và biên lai (`.v223-focused-shell`); ở `<= 600px`, nhãn `MÔ PHỎNG` trên banner đầu bị ẩn (vẫn giữ nhãn `MÔ PHỎNG` ngay dưới mã QR).
   - Trong `PaymentRequestsWorkspacePage.tsx` (`loadQueue`, dòng 174–176), `selectedId` được đọc nhưng chưa nằm trong dependency array của `useCallback` (`[navigate, page]`), có thể làm trạng thái `mobileInspect` bị lệch sau làm mới danh sách nếu `selectedId` vừa đổi.
   - Gói JS build đạt `723.04 kB` (> ngưỡng cảnh báo `500 kB` của Vite sau khi thêm thư viện `qrcode`).
3. **1 ca Vitest thất bại ngoài phạm vi `V2-23`:** `src/test/s12-ui-qa-round2.test.tsx > limits typed agency and reference codes at their approved boundaries` vượt timeout `5000ms` khi chạy toàn bộ `npm test` (`370/371` Đạt).

---

## 5. Giới hạn đã biết

- `window.print()` được mock trong JSDOM và quy tắc in A4 (`@page v223-receipt`, `:has(.v223-receipt-paper)`) mới kiểm chứng bằng regex tĩnh trên `paymentLedger.css`.
- Chưa thử quét QR thực tế từ màn hình điện thoại thật và chưa thử luồng đổi qua lại giữa 2 tài khoản trong cùng một tab trình duyệt.
- Chưa xác minh thao tác giải mã ngược chuỗi `qrPayload` UTF-8 từ thẻ `<svg>` được tạo ra (mới kiểm hình học module QR và quiet zone 4).
