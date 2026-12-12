# Ca kiểm thử giao diện QR mô phỏng, xác nhận và biên lai in (V2-23 / WBS 3.1.1.3)

Tài liệu này định nghĩa bộ ca kiểm thử giao diện người dùng (frontend) cho luồng tạo/xem/hủy yêu cầu thanh toán QR mô phỏng phía cư dân, màn ví mô phỏng chỉ đọc, màn kế toán xác nhận/từ chối và trang biên lai in được (Task `V2-23`, WBS `3.1.1.3`, `PBI-014`).

Quy tắc nghiệp vụ tuân thủ quyết định **D40**, **D44**, **D45** trong [docs/DECISIONS.md](../../docs/DECISIONS.md):
- **Cư dân (`RESIDENT`):** từ hóa đơn/chi tiết hóa đơn tạo yêu cầu thanh toán QR sau tối đa 2 lần chạm (không gửi `amount` từ client, dùng UUID `idempotencyKey`, chặn khi có credit > 0 hoặc tổng nợ = 0); đối soát với `GET /api/v1/resident/payment-requests/current` (0 query params); xem mã QR SVG (`qrPayload` UTF-8 có quiet zone 4 module, nhãn `MÔ PHỎNG`) và trang ví mô phỏng `/resident/payment-wallet` chỉ đọc; ẩn QR & ví khi `stale`, quá hạn hoặc bị xóa (`404` trung tính theo **D44**).
- **Kế toán & Ban quản trị:** `/accountant/payment-requests` phân trang hàng đợi `PENDING` (`size=20`), xác nhận (tạo phiếu `QR_SIM` và hiện link `/accountant/receipts/:id`), xử lý `409 STALE` (khóa xác nhận, giữ từ chối, tải lại thủ công sinh UUID mới), từ chối kèm lý do bắt buộc (1–255 ký tự, ghi chú cư dân chưa xem được); `/admin/payment-requests` chỉ đọc, không có nút xác nhận/từ chối hay link in biên lai.
- **Biên lai in được:** `/resident/receipts/:id` (`RESIDENT`) và `/accountant/receipts/:id` (`ACCOUNTANT`, `ADMIN` bị 403); hiển thị nhãn `MÔ PHỎNG` với `QR_SIM` và ẩn với `CASH`; xóa sạch dữ liệu và nút in khi `409 RECEIPT_VOIDED` hoặc `404`; cô lập `@media print` theo `@page v223-receipt` khổ A4.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tự động chạy trên Vitest (`jsdom` + `@testing-library/react` + `@testing-library/user-event`) với mock `fetch` và API client; ca E2E/thiết bị thật cần trình duyệt thật kết nối backend `V2-20`/`V2-21`/`V2-22`. Tuyệt đối không dùng dữ liệu thật.
2. **Dữ liệu giả lập & Placeholder:** Dùng UUID giả lập, tài khoản/hộ/phiếu thu giả lập (`#1022`, `#501`, `#502`).
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-23-payment-ledger-ui.md](../report/v2-23-payment-ledger-ui.md).

---

## Mục lục bộ ca kiểm thử (16 ca)

- **Nhóm 1: API client, an toàn lệnh ghi & mã hóa QR SVG** (`QRU-01.1` – `QRU-01.4`)
- **Nhóm 2: Luồng cư dân tạo/xem/hủy QR & ví mô phỏng** (`QRU-02.1` – `QRU-02.4`)
- **Nhóm 3: Màn hình kế toán xử lý yêu cầu & góc nhìn chỉ đọc `ADMIN`** (`QRU-03.1` – `QRU-03.3`)
- **Nhóm 4: Biên lai in được, guard phân quyền URL & cô lập CSS in A4** (`QRU-04.1` – `QRU-04.3`)
- **Nhóm 5: Trình duyệt thật, thiết bị 360px & các nhánh phụ chưa phủ** (`QRU-05.1` – `QRU-05.2`)

---

## Nhóm 1: API client, an toàn lệnh ghi & mã hóa QR SVG

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRU-01.1` | Dựng lệnh tạo yêu cầu, `GET /current` 0 tham số, phân trang & biên lai theo vai trò | RESIDENT, ACCOUNTANT | Tạo `ALL`/`SINGLE` không gửi `amount` và sinh UUID riêng; `GET /current` không kèm query params (kể cả khi thiếu `qrPayload`); parse đúng `Decision` (nhiều `receipts[]`, trim `reason`) và danh sách `PENDING` / biên lai |
| `QRU-01.2` | Kiểm tra lại actor/hộ trước khi ghi & trước CSRF retry; cách ly `sessionStorage` với S09 | RESIDENT, ACCOUNTANT | Gọi `/auth/me` trước POST lần đầu & trước CSRF retry, ném `PaymentRequestActorChangedError` nếu đổi user hoặc đổi `householdId`; tách khóa `sessionStorage` theo actor/hộ và khỏi luồng S09 |
| `QRU-01.3` | Từ chối payload phản hồi sai cấu trúc từ server | RESIDENT | `fetchCurrentPaymentRequest` ném `MalformedPaymentResponseError` khi schema phản hồi không hợp lệ |
| `QRU-01.4` | Mã hóa `qrPayload` tiếng Việt UTF-8 thành QR SVG và ánh xạ đủ 11 mã lỗi | Hệ thống | `buildQrSvgData` sinh QR có `moduleCount >= 21`, `quietZone === 4`, `viewBoxSize === moduleCount + 8`; đủ 11 mã lỗi V2-20/21/22 hiện thông báo tiếng Việt cụ thể |

## Nhóm 2: Luồng cư dân tạo/xem/hủy QR & ví mô phỏng

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRU-02.1` | Tạo yêu cầu tổng nợ sau tối đa 2 lần chạm, đối soát `/current` & mở trang QR; chặn khi có credit/hết nợ | RESIDENT | Từ danh sách hóa đơn gửi POST không kèm `amount`/`invoiceId`, gọi `GET /current` rồi mở `/resident/payment-request` kèm QR SVG và nhãn `MÔ PHỎNG`; khi `creditBalance > 0` hoặc `totalOutstanding === 0` ẩn nút tạo và hiện thông báo |
| `QRU-02.2` | Cảnh báo thay thế yêu cầu cũ và xử lý khi `GET /current` sau tạo trả `404` | RESIDENT | Hộp thoại báo `"Yêu cầu đang chờ sẽ bị hủy"` nếu đang có lệnh chờ; nếu `GET /current` sau đó trả `404` thì không nhảy sang trang QR mà hiện banner thông báo tại trang hóa đơn |
| `QRU-02.3` | Tạo yêu cầu cho 1 hóa đơn (`invoiceId`) & thử gửi lại lệnh bất định giữ nguyên UUID | RESIDENT | Từ chi tiết hóa đơn tạo `SINGLE` (`invoiceId=42`); lỗi mạng giữ lệnh pending và bấm `"Thử gửi lại"` gửi đúng UUID cũ rồi mở QR |
| `QRU-02.4` | Trang QR & ví mô phỏng xử lý `stale`, quá hạn, trạng thái `404` D44 & hủy lệnh | RESIDENT | `stale=true` hoặc hết hạn ẩn QR & ví (vẫn giữ nút hủy ở trang QR); `404` hiện thông báo trung tính `"Không còn yêu cầu đang chờ."`; hủy đối soát lại `/current` (hiện lệnh mới nếu người cùng hộ vừa tạo); `/resident/payment-wallet` chỉ đọc, không có nút chuyển/nộp tiền |

## Nhóm 3: Màn hình kế toán xử lý yêu cầu & góc nhìn chỉ đọc `ADMIN`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRU-03.1` | Giữ lựa chọn qua refresh, xác nhận không auto-focus & hiện link biên lai khớp kỳ | ACCOUNTANT | Danh sách giữ mục đang chọn khi tải lại; nút xác nhận trong dialog không auto-focus; sau xác nhận hiển thị các biên lai kèm đúng `period` và link `/accountant/receipts/:id` |
| `QRU-03.2` | Xử lý `409 STALE` (tự làm mới giữ STALE, tải lại thủ công cấp UUID mới) & validate từ chối | ACCOUNTANT | Lỗi `409 STALE` khóa nút xác nhận kể cả sau auto-refresh và vẫn cho phép từ chối (bắt buộc nhập lý do 1–255 ký tự, hiện cảnh báo cư dân chưa xem được lý do); bấm `"Tải lại"` thủ công mở lại thao tác với UUID mới |
| `QRU-03.3` | Khôi phục xác nhận bất định bằng đúng UUID cũ, tự lùi trang rỗng & màn `ADMIN` chỉ đọc | ACCOUNTANT, ADMIN | Lỗi chưa rõ kết quả giữ nguyên UUID để retry; trang trống lùi về trang trước; `ADMIN` ở `/admin/payment-requests` chỉ xem và không có nút xác nhận/từ chối hay link in |

## Nhóm 4: Biên lai in được, guard phân quyền URL & cô lập CSS in A4

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRU-04.1` | Hiển thị biên lai `QR_SIM` (`MÔ PHỎNG`) vs `CASH` (ẩn `MÔ PHỎNG`, hiện `creditAmount`) và gọi `window.print()` | RESIDENT, ACCOUNTANT | Route gọi đúng endpoint theo vai trò, bấm `"In / Lưu PDF"` gọi `window.print()`; đổi `:id` trên route xóa ngay dữ liệu và nút in của phiếu cũ trong lúc chờ tải |
| `QRU-04.2` | Xử lý `409 RECEIPT_VOIDED` và `404 RECEIPT_NOT_FOUND` trên trang biên lai | RESIDENT, ACCOUNTANT | Hiển thị card lỗi rõ ràng, xóa dữ liệu cũ và không hiển thị nút `"In / Lưu PDF"` |
| `QRU-04.3` | Guard đường dẫn theo vai trò, link `In biên lai` ở màn S09 chỉ cho kế toán & cô lập CSS in A4 | ADMIN, RESIDENT, ACCOUNTANT | `ADMIN` truy cập trực tiếp `/accountant/receipts/:id` hoặc `/resident/receipts/:id` bị `403`; `RESIDENT` vào `/accountant/payment-requests` bị `403`; `/resident/payment-request` gắn `.v223-focused-shell`; S09 chỉ hiện link in cho `ACCOUNTANT`; mọi selector `@media print` giới hạn trong `(html\|body):has(.v223-receipt-paper)` và `@page v223-receipt` A4 |

## Nhóm 5: Trình duyệt thật, thiết bị 360px & các nhánh phụ chưa phủ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `QRU-05.1` | Walkthrough trên trình duyệt thật (hộp thoại In/Save as PDF tiếng Việt, giao diện `360px`, quét QR điện thoại thật & backend thật) | RESIDENT, ACCOUNTANT, ADMIN | Toàn luồng hoạt động ổn định với backend thật; không vỡ bố cục ở `360px`; bản in/PDF giữ đúng dấu tiếng Việt và không dính menu; quét thử QR trên điện thoại đọc đúng chuỗi payload |
| `QRU-05.2` | Các nhánh biên UI phụ (`:id=abc`, điều hướng chéo từ `ResidentBillingHistory`, chế độ `demo`, đổi 2 tài khoản cùng tab) | RESIDENT, ACCOUNTANT, ADMIN | `:id` không hợp lệ báo `"Mã phiếu thu không hợp lệ"`; link xem biên lai từ lịch sử cư dân mở đúng phiếu; chế độ `demo` báo chỉ hỗ trợ API; không rò rỉ dữ liệu khi chuyển tài khoản |
