# Ca kiểm thử loại phí tự tạo và chọn hộ chịu phí theo kỳ (V2-12 / WBS 3.1)

Tài liệu này định nghĩa bộ ca kiểm thử backend và giao diện người dùng (gộp cùng `V2-60` lượt 1) cho tính năng tạo/ngừng loại phí tùy chỉnh (`PER_HOUSEHOLD`, `AREA`, `PER_MEMBER`) và chọn hộ chịu phí kèm lý do theo từng kỳ thu (Task `V2-12`, WBS `3.1`).

Quy tắc nghiệp vụ tuân thủ quyết định **D46** (cập nhật **D25**–**D26**, `FR-BIL-001`, `FR-BIL-004`) trong [docs/DECISIONS.md](../../docs/DECISIONS.md) và schema `V18__custom_fees_and_exclusions.sql`:
- `ACCOUNTANT` tạo (`POST /api/v1/fee-types`) và ngừng (`POST /api/v1/fee-types/{id}/stop`) loại phí tùy chỉnh (mã sinh `CUSTOM_*`, đơn giá hiệu lực ngay tháng hiện tại, nhả tên hoạt động khi ngừng qua `uq_fee_types_active_name`); `ADMIN` chỉ xem `GET /api/v1/fee-types`.
- Trong kỳ `DRAFT`, `ACCOUNTANT` bỏ hộ kèm lý do (`PUT /api/v1/billing-periods/{id}/charges/{feeTypeId}`) cho phí tùy chỉnh hoặc phí `IMPORTED` (`ELECTRICITY_FEE`, `WATER_FEE`, `INTERNET_FEE`), không được bỏ phí bắt buộc (`MANAGEMENT_FEE`, `WASTE_FEE`, `MOTORBIKE_FEE`, `CAR_FEE` → `409 FEE_NOT_EXCLUDABLE`).
- `ADMIN` thấy danh sách hộ bị loại và lý do khi duyệt (`preview`/`submissions`); cư dân không thấy lý do loại trừ; dừng loại phí hoặc đổi danh sách hộ bị loại khi đang `PENDING_APPROVAL` chặn phát hành (`409 BILLING_INPUT_CHANGED`, ngoại trừ `PER_MEMBER` 0 dòng và 0 loại trừ).

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V18` (`V18__custom_fees_and_exclusions.sql`). Ca UI dùng Vitest (`jsdom` + `@testing-library/react`). Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng header `<CSRF_TOKEN>`, kỳ giả lập `<THANG_NAY>` (`YYYY-MM`), hộ/nhân khẩu giả lập. Tuyệt đối không đưa PII hay nội dung lý do nhạy cảm vào log hoặc `audit_log`.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-12-custom-fees.md](../report/v2-12-custom-fees.md).

---

## Mục lục bộ ca kiểm thử (28 ca)

- **Nhóm 1: Schema V18, nâng cấp V17→V18 & phân quyền API** (`CF-01.1` – `CF-01.4`)
- **Nhóm 2: Tạo, ngừng loại phí tùy chỉnh & tính phí `PER_MEMBER`** (`CF-02.1` – `CF-02.5`)
- **Nhóm 3: Bỏ hộ theo kỳ, lý do, trạng thái & phạm vi theo tháng** (`CF-03.1` – `CF-03.5`)
- **Nhóm 4: Tương tác giữa `IMPORTED` (`/charges`) với tải CSV & `not-collected`** (`CF-04.1` – `CF-04.3`)
- **Nhóm 5: Biến động chờ duyệt (`PENDING_APPROVAL`) & rollback audit** (`CF-05.1` – `CF-05.3`)
- **Nhóm 6: Đua tranh đồng thời & chống deadlock** (`CF-06.1` – `CF-06.2`)
- **Nhóm 7: Giao diện người dùng (`V2-12` / `V2-60` lượt 1)** (`CF-07.1` – `CF-07.6`)

---

## Nhóm 1: Schema V18, nâng cấp V17→V18 & phân quyền API

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-01.1` | Ràng buộc schema `V18` (`ck_*_method_v4`, `ck_fee_types_stopped`, `ck_fee_exclusion_reason`, `ck_fee_import_amount_excluded`) | CSDL | Giữ 3 check `v4` (xóa hết `v2`/`v3`); chặn ngừng phí hệ thống, lý do rỗng/trắng trong `fee_exclusions`, trùng PK `(period, fee_type_id, household_id)` và `exclude_reason` đi kèm `amount > 0` |
| `CF-01.2` | Nâng cấp schema từ `V17` có sẵn dữ liệu lên `V18` | CSDL | Dữ liệu `fee_types`, `fee_import_amounts`, `invoices` cũ giữ nguyên toàn vẹn (`is_custom=0`, `stopped_at=NULL`, `exclude_reason=NULL`) |
| `CF-01.3` | Phân quyền & CSRF cho API loại phí (`/api/v1/fee-types`, `/stop`) | ANON, RESIDENT, ADMIN, ACCOUNTANT | `401` khi ANON; `403` cho RESIDENT, ADMIN ghi hoặc thiếu `<CSRF_TOKEN>`; `ADMIN` chỉ đọc `GET /fee-types`; `stop` id lạ trả `404 FEE_TYPE_NOT_FOUND` |
| `CF-01.4` | Phân quyền & CSRF cho API chọn hộ kỳ thu (`/api/v1/billing-periods/{id}/charges[/{feeTypeId}]`) | ANON, RESIDENT, ADMIN, ACCOUNTANT | `401` khi ANON; `403` cho RESIDENT, ADMIN ghi `PUT` hoặc thiếu CSRF; `ADMIN` chỉ đọc `GET .../charges` và `GET .../charges/{feeTypeId}` |

## Nhóm 2: Tạo, ngừng loại phí tùy chỉnh & tính phí `PER_MEMBER`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-02.1` | Tạo loại phí tùy chỉnh thành công (`CUSTOM_*`), kiểm tra trùng tên và validate đầu vào | ACCOUNTANT | Trim tên, sinh `code=CUSTOM_<32 hex>`, tạo đơn giá hiệu lực ngày 1 tháng hiện tại, ghi audit `FEE_TYPE_CREATED`; trùng tên đang chạy trả `409 FEE_TYPE_NAME_EXISTS`; sai method/giá/tên trả `400 VALIDATION`; `GET /fee-types` trả đúng `unit` và `custom=true` |
| `CF-02.2` | Tính phí `PER_HOUSEHOLD`, `AREA`, `PER_MEMBER` (đếm `RESIDING` + `TEMPORARILY_ABSENT`, làm tròn `HALF_UP`, chọn giá hiệu lực mới nhất) | ACCOUNTANT, ADMIN | Hộ có 0 thành viên đang cư trú/tạm vắng không phát sinh dòng (kỳ toàn bộ 0 thành viên vẫn trình và phát hành được); nhiều mức giá lấy đơn giá mới nhất `<= đầu tháng`; `FeeCalculator` nhân số lượng trước khi `HALF_UP` và từ chối `<= 0`/`null` |
| `CF-02.3` | Loại trừ phí tùy chỉnh khỏi `/api/v1/fee-preview` và ẩn loại phí chỉ có giá ở tháng sau | ACCOUNTANT | `GET /api/v1/fee-preview` chỉ trả 2 phí hệ thống (`MANAGEMENT_FEE`, `WASTE_FEE`); phí tùy chỉnh có `effectiveFrom` từ tháng sau không xuất hiện ở kỳ tháng hiện tại |
| `CF-02.4` | Ngừng loại phí tùy chỉnh, nhả tên để tạo lại và từ chối ngừng sai / thêm giá mới | ACCOUNTANT | Ngừng lần 2 trả `409 FEE_TYPE_ALREADY_STOPPED`; ngừng phí hệ thống trả `409 FEE_TYPE_NOT_CUSTOM`; `POST /fee-rates` cho loại đã ngừng trả `409 FEE_TYPE_STOPPED`; tên đã ngừng cho phép tạo loại mới trùng tên |
| `CF-02.5` | Ngừng loại phí sau khi kỳ đã `ISSUED` không làm thay đổi hóa đơn và đơn vị `MEMBER` | ADMIN, RESIDENT | Hóa đơn và các dòng `invoice_lines` (`unit="MEMBER"` cho `PER_MEMBER`) vẫn giữ nguyên cho cư dân xem sau khi loại phí bị ngừng |

## Nhóm 3: Bỏ hộ theo kỳ, lý do, trạng thái & phạm vi theo tháng

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-03.1` | Bỏ hộ kèm lý do (`PUT .../charges/{feeTypeId}`): tăng `version`, ẩn lý do với cư dân, tách lô audit >150 hộ | ACCOUNTANT, ADMIN, RESIDENT | Tăng `version`, giảm `excludedCount`/`invoice_lines` và tổng tiền; `ADMIN` thấy lý do ở `preview` & `submissions`; `RESIDENT` không thấy `reason`; `BILLING_EXCLUSIONS_REPLACED` không ghi `reason` và tự tách lô (160 hộ → 2 bản ghi audit) |
| `CF-03.2` | Từ chối bỏ phí bắt buộc và đầu vào `excluded` không hợp lệ | ACCOUNTANT | Bỏ phí bắt buộc trả `409 FEE_NOT_EXCLUDABLE`; lý do rỗng/trắng/>255 code points trả `400 REASON_REQUIRED`; hộ lạ/`INACTIVE`/trùng hoặc gửi `amounts` cho phí không phải `IMPORTED` trả `400 EXCLUSION_INVALID`; JSON sai cấu trúc trả `400 VALIDATION`; nhận đúng 255 ký tự Unicode |
| `CF-03.3` | Bỏ toàn bộ hộ của một loại phí tùy chỉnh vẫn trình và phát hành bình thường | ACCOUNTANT, ADMIN | Kỳ `DRAFT` → `PENDING_APPROVAL` → `ISSUED` thành công, không sinh dòng `invoice_lines` cho loại phí đó |
| `CF-03.4` | Kiểm tra thứ tự lỗi trạng thái, `STALE_VERSION`, kỳ hết hạn và phí không áp dụng | ACCOUNTANT, ADMIN | `404 BILLING_PERIOD_NOT_FOUND`, `409 BILLING_PERIOD_EXPIRED` (tháng cũ), `409 INVALID_STATE` (`PENDING_APPROVAL`/`ISSUED` ưu tiên trước `STALE_VERSION`), `409 STALE_VERSION`, `404 FEE_TYPE_NOT_FOUND`, `409 FEE_NOT_APPLICABLE` (phí ngừng / `CAR_FEE` chưa có giá) |
| `CF-03.5` | Phạm vi theo tháng, bảo toàn khi hủy lập lại kỳ, hộ mới tự tick và lọc hộ `INACTIVE` | ACCOUNTANT, ADMIN | Loại trừ tháng này không lan sang tháng sau; hủy kỳ `ISSUED` và lập kỳ thay thế cùng tháng giữ nguyên `fee_exclusions`/`exclude_reason` (bỏ phí đã ngừng); hộ `ACTIVE` mới tự động `selected=true`, hộ chuyển `INACTIVE` bị loại khỏi chi tiết/preview/hóa đơn |

## Nhóm 4: Tương tác giữa `IMPORTED` (`/charges`) với tải CSV & `not-collected`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-04.1` | Nhập bảng `IMPORTED` qua `PUT .../charges/{feeTypeId}` có hộ bị loại (`amount=0`) và kiểm tra số tiền sai | ACCOUNTANT, ADMIN | Hộ bỏ chọn ghi `amount=0, exclude_reason`; hộ chọn `amount=0` hợp lệ (không sinh dòng hóa đơn) và `amount > 0` sinh dòng `IMPORTED`; cập nhật `fee_import_services.mode="IMPORTED"` và ghi cả 2 audit `FEE_IMPORT_REPLACED` + `BILLING_EXCLUSIONS_REPLACED`; sai định dạng số tiền (chuỗi hoặc số JSON) trả `400 INVALID_AMOUNT` |
| `CF-04.2` | Thiếu hộ khi lưu `IMPORTED`, ghi đè bằng tải CSV và `not-collected` xóa sạch loại trừ | ACCOUNTANT | Bảng nhập thiếu hộ `ACTIVE` chặn `submit` (`409 IMPORT_INCOMPLETE`); tải CSV cùng dịch vụ thay thế sạch `amount` lẫn `exclude_reason` cũ; `not-collected` xóa toàn bộ dòng và lý do |
| `CF-04.3` | Thay thế sạch một dịch vụ `IMPORTED` không ảnh hưởng dịch vụ khác và phát hành đúng | ACCOUNTANT, ADMIN | Sửa `ELECTRICITY_FEE` không chạm `WATER_FEE`/`INTERNET_FEE`; `issue` xuất hóa đơn chính xác (hộ bị loại và `amount=0` không có dòng điện) |

## Nhóm 5: Biến động chờ duyệt (`PENDING_APPROVAL`) & rollback audit

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-05.1` | Thay đổi nhân khẩu khi kỳ đang `PENDING_APPROVAL` | ADMIN | Thêm người `RESIDING` làm `issue` trả `409 BILLING_INPUT_CHANGED` (rút & trình lại tính số mới); đổi `RESIDING` sang `TEMPORARILY_ABSENT` giữ nguyên tổng số thành viên và phát hành `200 OK` |
| `CF-05.2` | Ngừng loại phí hoặc xóa `exclude_reason` qua CSV / `not-collected` khi kỳ đang `PENDING_APPROVAL` | ACCOUNTANT, ADMIN | Ngừng phí (kể cả phí đã bỏ hết hộ) khi `PENDING_APPROVAL` → `issue` trả `409 BILLING_INPUT_CHANGED`; ngoại lệ `PER_MEMBER` 0 dòng & 0 loại trừ vẫn `200 OK`; tải CSV `amount=0` hoặc gọi `not-collected` xóa lý do đang chờ duyệt → `issue` trả `409 BILLING_INPUT_CHANGED` và snapshot cũ giữ nguyên |
| `CF-05.3` | Lỗi ghi audit rollback toàn bộ thao tác loại phí và chọn hộ | Hệ thống / ACCOUNTANT | Lỗi `AuditService` ở `FEE_TYPE_CREATED`, `FEE_TYPE_STOPPED`, `BILLING_EXCLUSIONS_REPLACED` hoặc `FEE_IMPORT_REPLACED` đều trả `500` và rollback nguyên trạng bảng phí, bảng nhập và `version` kỳ thu |

## Nhóm 6: Đua tranh đồng thời & chống deadlock

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-06.1` | Đua đồng thời giữa `charges.replace`, `moveOut`, `createType` với `submit` (20 vòng mỗi cặp) | ACCOUNTANT | Mọi vòng hoàn tất không deadlock/500: `replace` vs `submit` chỉ cho `(ok, STALE_VERSION)` hoặc `(INVALID_STATE, ok)` và không bao giờ vừa có dòng thu vừa có bản ghi loại trừ trong 1 submission; `moveOut`/`createType` nhất quán snapshot |
| `CF-06.2` | Đua đồng thời giữa `stopType`, `createType` (gồm giao dịch dở dang) với `issue` | ACCOUNTANT, ADMIN | Mọi vòng hoàn tất không deadlock: cho kết quả `(ok, BILLING_INPUT_CHANGED)` hoặc `(ok, ok)` với hóa đơn giữ nguyên dữ liệu lúc phát hành |

## Nhóm 7: Giao diện người dùng (`V2-12` / `V2-60` lượt 1)

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `CF-07.1` | UI tạo, ngừng loại phí tùy chỉnh, lọc loại đã ngừng và điều hướng đặt giá tháng sau (`qa41`–`qa42`) | ACCOUNTANT, ADMIN | Hỏi xác nhận trước khi gửi `POST /fee-types` và `POST /stop`; giữ dữ liệu nhập khi `409 FEE_TYPE_NAME_EXISTS`; ẩn loại đã ngừng khỏi dropdown đơn giá; `ADMIN` thấy huy hiệu `Đã ngừng` và không có nút ghi |
| `CF-07.2` | UI mở khoản phí chọn hộ mặc định tick đủ, hiển thị phí bắt buộc chỉ đọc và tìm kiếm giữ tick (`qa43`–`qa44`) | ACCOUNTANT | Khoản phí chọn được tick sẵn mọi hộ; phí bắt buộc (`Phí quản lý`) hiện thông báo bắt buộc & không có checkbox/lưu/gọi `GET /charges/{id}`; lọc theo mã hộ/căn hộ không phân biệt hoa/thường vẫn giữ trạng thái chọn |
| `CF-07.3` | UI bắt buộc nhập lý do (tự nhảy tới trang hộ thiếu), giữ lý do cũ và điền/bỏ chọn hàng loạt mọi trang (`qa45`–`qa46`) | ACCOUNTANT | Bỏ chọn không lý do chặn `PUT`, tự bỏ lọc, nhảy tới trang hộ lỗi đầu tiên và focus ô lý do; điền lý do chung chỉ áp dụng cho các hộ đang lọc & đang bỏ chọn; chọn/bỏ chọn tất cả tác động toàn bộ trang khớp lọc |
| `CF-07.4` | UI bảng nhập tiền tiện ích, giữ trạng thái rời trang, xử lý `409 STALE_VERSION` và trình lại với version mới (`qa47`–`qa48`) | ACCOUNTANT | Cho điền số nguyên/0, ẩn ô tiền khi bỏ tick, chặn thập phân (`1.5`); cảnh báo rời trang/đóng khi chưa lưu; khi `409 STALE_VERSION` tự tải lại danh sách hộ; sau khi lưu thành công tải lại `version` mới trước khi trình |
| `CF-07.5` | UI `ADMIN` xem hộ loại trừ đã trình, hiển thị đơn vị `người`, xử lý lỗi preview và bảng mã lỗi (`qa49`–`qa51`) | ADMIN, RESIDENT | `ADMIN` trên kỳ `PENDING_APPROVAL`/`ISSUED` chỉ xem bảng "Hộ được loại trừ" không có nút sửa; `PER_MEMBER` hiển thị `X người` thay `m²`; `409 FEE_RATE_UNAVAILABLE` hiện `Chưa tính được` (không bịa `0 đ`); ánh xạ đủ 8 mã lỗi `V2-12`; khóa nút quay lại khi đang lưu |
| `CF-07.6` | UI cảnh báo mất tick/lý do khi tải CSV hoặc nhấn "Không thu", màn `ADMIN` ở kỳ `DRAFT` và kiểm thử trên điện thoại thật | ADMIN, ACCOUNTANT | Xác nhận cảnh báo trước khi tải CSV/"Không thu" ghi đè loại trừ; `ADMIN` xem được kỳ `DRAFT` đúng quyền; thao tác trơn tru trên điện thoại thật |
