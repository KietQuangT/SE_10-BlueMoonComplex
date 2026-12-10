# Ca kiểm thử phương tiện theo hộ và phí gửi xe (V2-10 / WBS 3.1.1.1)

Tài liệu này định nghĩa bộ ca kiểm thử backend cho tính năng quản lý danh sách phương tiện theo hộ gia đình và tích hợp phí gửi xe (`PER_VEHICLE`) vào kỳ thu bắt buộc (Task `V2-10`, WBS `3.1.1.1`). Phạm vi chỉ gồm API, nghiệp vụ, đồng thời và cơ sở dữ liệu; giao diện xe thuộc `V2-60` nên chưa có ca giao diện.

Quy tắc nghiệp vụ tuân thủ quyết định **D35** (`H-01`–`H-04`, `H-12`), **D37** (`V13`) và **D38** trong [docs/DECISIONS.md](../../docs/DECISIONS.md):
- Chỉ `ADMIN` thêm và ngừng xe (`POST /api/v1/households/{householdId}/vehicles`, `POST /api/v1/vehicles/{id}/stop`); `ACCOUNTANT` đọc xe theo hộ (`GET /api/v1/households/{householdId}/vehicles`); `RESIDENT` chỉ xem xe `ACTIVE` của hộ mình (`GET /api/v1/resident/vehicles`, không nhận query param).
- Mỗi hộ tối đa **2 ô tô** (`CAR`) và **3 xe máy** (`MOTORBIKE`) ở trạng thái `ACTIVE`, đếm riêng từng loại; không có chức năng sửa hay mở lại xe, không quản lý xe đạp hoặc cờ xe điện.
- Biển số bỏ khoảng trắng, `.`, `-`, kiểm tra trên chuỗi gốc trước khi viết hoa (`[a-zA-ZĐđ0-9]+`, dài `4..15` sau chuẩn hóa), giữ riêng `Đ` khác `D`, duy nhất giữa các xe `ACTIVE` toàn chung cư (`active_plate`), tuyệt đối không xuất hiện trong log, audit hay thông báo lỗi.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), kết quả đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway `V1`–`V13` (`V13__vehicles.sql`). Không chạy trên DB dùng chung hoặc có dữ liệu cư dân thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Sử dụng kỳ giả lập `<THANG_NAY>` (`YYYY-MM`), ngày `<CUOI_THANG_NAY>`, header `<CSRF_TOKEN>` cho các request `POST`, và biển số giả (`29A12345`, `29MĐ112345`). Tuyệt đối không ghi dữ liệu thật hoặc biển số thật vào báo cáo/log.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-10-vehicles.md](../report/v2-10-vehicles.md).

---

## Mục lục bộ ca kiểm thử (30 ca)

- **Nhóm 1: Phân quyền, CSRF & cách ly hộ** (`VEH-01.1` – `VEH-01.5`)
- **Nhóm 2: Chuẩn hóa biển số & kiểm tra đầu vào** (`VEH-02.1` – `VEH-02.4`)
- **Nhóm 3: Đăng ký xe, giới hạn số lượng, trùng biển & thứ tự lỗi** (`VEH-03.1` – `VEH-03.5`)
- **Nhóm 4: Ngừng xe, tái sử dụng biển số & hộ INACTIVE** (`VEH-04.1` – `VEH-04.4`)
- **Nhóm 5: Riêng tư biển số, Audit nguyên tử & Ràng buộc DB V13** (`VEH-05.1` – `VEH-05.3`)
- **Nhóm 6: Đua tranh đồng thời & chống deadlock** (`VEH-06.1` – `VEH-06.4`)
- **Nhóm 7: Tích hợp phí gửi xe (`PER_VEHICLE`) vào kỳ thu** (`VEH-07.1` – `VEH-07.5`)

---

## Nhóm 1: Phân quyền, CSRF & cách ly hộ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-01.1` | Chưa đăng nhập gọi 4 endpoint xe (`GET/POST /households/{id}/vehicles`, `POST /vehicles/{id}/stop`, `GET /resident/vehicles`) | ANON | `GET` trả HTTP 401; `POST` kèm CSRF hợp lệ trả HTTP 401 (thiếu CSRF trả 403) |
| `VEH-01.2` | `ADMIN` thêm, ngừng, xem xe theo hộ và bị chặn trên endpoint cư dân | ADMIN | `POST .../vehicles` (201), `POST .../stop` (200), `GET /households/{id}/vehicles` (200); `GET /api/v1/resident/vehicles` trả HTTP 403 |
| `VEH-01.3` | `ACCOUNTANT` chỉ được đọc xe theo hộ, bị chặn ghi và bị chặn endpoint cư dân | ACCOUNTANT | `GET /api/v1/households/{id}/vehicles` trả HTTP 200; `POST .../vehicles`, `POST .../stop` và `GET /api/v1/resident/vehicles` trả HTTP 403 |
| `VEH-01.4` | `RESIDENT` chỉ xem xe `ACTIVE` của hộ mình, chặn tham số lọc và chặn cư dân chưa gắn hộ | RESIDENT | `GET /api/v1/resident/vehicles` trả HTTP 200 + `Cache-Control: no-store` (chỉ xe `ACTIVE` của hộ mình, kể cả khi hộ `INACTIVE`); kèm `?householdId=...` trả 400 `INVALID_FILTER`; chưa gắn hộ (`householdId=null`) trả 403; gọi `/households/{id}/vehicles` trả 403 |
| `VEH-01.5` | Thao tác ghi thiếu hoặc sai `X-CSRF-TOKEN` | ADMIN | `POST /api/v1/households/{id}/vehicles` và `POST /api/v1/vehicles/{id}/stop` thiếu/sai CSRF trả HTTP 403, không đổi dữ liệu |

## Nhóm 2: Chuẩn hóa biển số & kiểm tra đầu vào

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-02.1` | Chuẩn hóa biển số hợp lệ độc lập locale và giữ nguyên chữ `Đ` | ADMIN | Bỏ khoảng trắng, `.`, `-` và viết hoa `Locale.ROOT`: `29-a.12345` → `29A12345`, `29mđ1 123.45` → `29MĐ112345`, `29i1234` → `29I1234` ngay cả khi default locale là `tr-TR` |
| `VEH-02.2` | Từ chối biển số rỗng, `null`, < 4 ký tự, > 15 ký tự hoặc chứa ký tự phân tách lạ | ADMIN | Các giá trị `null`, `""`, `"A-."`, `"ABC"`, `"AB/C"`, `"AB_C"`, `"ABCDEFGHIJKLMNOP"` đều trả HTTP 400 `code=VALIDATION` |
| `VEH-02.3` | Từ chối ký tự ngoài ASCII+`Đ`/`đ` trên chuỗi gốc trước khi viết hoa (D38 G2) | ADMIN | Các giá trị `"29ß123"`, `"29ı123"`, `"29ﬁ123"`, `"29Ê123"` đều trả HTTP 400 `code=VALIDATION` |
| `VEH-02.4` | Từ chối `vehicleType` không hợp lệ hoặc body thiếu trường | ADMIN | Body `{}`, `{"vehicleType":"OTHER","plate":"ABCD"}`, `{"vehicleType":"WRONG","plate":"29A12345"}` trả HTTP 400 `code=VALIDATION` trước khi truy vấn DB |

## Nhóm 3: Đăng ký xe, giới hạn số lượng, trùng biển & thứ tự lỗi

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-03.1` | Đăng ký đủ 3 xe máy và 2 ô tô `ACTIVE` trong cùng một hộ | ADMIN | Cả 5 request trả HTTP 201, `status="ACTIVE"`, đếm giới hạn tách riêng theo từng `vehicleType` |
| `VEH-03.2` | Vượt giới hạn 2 ô tô hoặc 3 xe máy `ACTIVE` trong cùng một hộ | ADMIN | Thêm ô tô thứ 3 hoặc xe máy thứ 4 trả HTTP 409 `code=VEHICLE_LIMIT_EXCEEDED` |
| `VEH-03.3` | Trùng biển số đang `ACTIVE` (kể cả khác định dạng dấu gạch/chấm/hoa thường trước chuẩn hóa) | ADMIN | Trả HTTP 409 `code=VEHICLE_PLATE_EXISTS` bất kể trùng ở cùng hộ (khi còn slot) hay ở hộ khác |
| `VEH-03.4` | Collation `utf8mb4_0900_as_cs` phân biệt `Đ` với `D` trong CSDL | (DB) / ADMIN | Hai biển `MĐ12345` và `MD12345` đều tồn tại `ACTIVE` đồng thời được; thêm lần nữa `MĐ12345` bị DB từ chối |
| `VEH-03.5` | Thứ tự kiểm tra lỗi khi thêm xe (D38) | Unit / Service | Kiểm tra nghiêm ngặt theo thứ tự: `400 VALIDATION` → `404 HOUSEHOLD_NOT_FOUND` → `409 HOUSEHOLD_INACTIVE` → `409 VEHICLE_LIMIT_EXCEEDED` → `409 VEHICLE_PLATE_EXISTS`; không chạm bước sau khi bước trước lỗi |

## Nhóm 4: Ngừng xe, tái sử dụng biển số & hộ INACTIVE

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-04.1` | Ngừng xe thành công giải phóng slot và phân biệt góc nhìn nhân sự vs cư dân | ADMIN, ACCOUNTANT, RESIDENT | `POST /api/v1/vehicles/{id}/stop` trả HTTP 200, `status="INACTIVE"`, có `stoppedAt`; hộ thêm được xe mới cùng loại thay thế; `/households/{id}/vehicles` trả cả `ACTIVE`+`INACTIVE`, `/resident/vehicles` chỉ trả `ACTIVE` |
| `VEH-04.2` | Ngừng xe đã `INACTIVE`, xe không tồn tại, hoặc xem hộ không tồn tại | ADMIN | Ngừng xe đã `INACTIVE` trả `409 VEHICLE_ALREADY_STOPPED`; ID xe lạ trả `404 VEHICLE_NOT_FOUND`; hộ lạ trả `404 HOUSEHOLD_NOT_FOUND` |
| `VEH-04.3` | Tái sử dụng biển số sau khi ngừng xe cho hộ khác | ADMIN | Sau khi `stop` ở hộ A, thêm lại đúng biển số đó ở hộ B trả HTTP 201 `status="ACTIVE"`, giữ nguyên lịch sử xe cũ ở hộ A (`INACTIVE`) |
| `VEH-04.4` | Hành vi trên hộ `INACTIVE`: cấm thêm mới, cho phép ngừng xe (D38) | ADMIN | `POST /households/{id}/vehicles` trên hộ `INACTIVE` trả `409 HOUSEHOLD_INACTIVE`; `POST /vehicles/{id}/stop` cho xe `ACTIVE` của hộ `INACTIVE` trả HTTP 200 `status="INACTIVE"` |

## Nhóm 5: Riêng tư biển số, Audit nguyên tử & Ràng buộc DB V13

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-05.1` | Biển số không rò rỉ ra thông báo lỗi HTTP, log ứng dụng và `audit_log` | ADMIN | Mọi lỗi `400`/`404`/`409`, log `CapturedOutput` và JSON `audit_log.changes` không chứa biển số xe (cả dạng thô lẫn sau chuẩn hóa) |
| `VEH-05.2` | `AuditService` chặn khóa `plate`/`licensePlate` và rollback giao dịch xe khi audit lỗi | Hệ thống / ADMIN | `VEHICLE_CREATED` và `VEHICLE_STOPPED` chỉ lưu đúng 3 khóa `{householdId, vehicleType, status}`; nếu `AuditService` lỗi, lệnh thêm hoặc ngừng xe rollback hoàn toàn trên MySQL |
| `VEH-05.3` | Ràng buộc CSDL bảng `vehicles` (V13) | (DB) | Từ chối `BICYCLE` (`ck_vehicle_type`), trạng thái `BROKEN` (`ck_vehicle_status`), sai cặp `stopped_by`/`stopped_at` (`ck_vehicle_stopped`), trùng `active_plate`; cho phép nhiều dòng `INACTIVE` cùng biển |

## Nhóm 6: Đua tranh đồng thời & chống deadlock

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-06.1` | Hai luồng đồng thời đăng ký cùng một biển số cho 2 hộ khác nhau | ADMIN | Đúng 1 luồng thành công (`OK`), 1 luồng trả `409 VEHICLE_PLATE_EXISTS`; DB chỉ có 1 dòng `active_plate` |
| `VEH-06.2` | Hai luồng đồng thời ngừng cùng một xe | ADMIN | Đúng 1 luồng thành công, 1 luồng trả `409 VEHICLE_ALREADY_STOPPED`; chỉ có 1 dòng audit `VEHICLE_STOPPED` |
| `VEH-06.3` | Hai luồng đồng thời thêm xe máy chạm ngưỡng 3 trong cùng một hộ | ADMIN | Đúng 1 luồng thành công, 1 luồng trả `409 VEHICLE_LIMIT_EXCEEDED`; DB có đúng 3 xe máy `ACTIVE` |
| `VEH-06.4` | Đếm xe kỳ thu (`lockActiveForBilling` + `FOR SHARE OF v`) song song với ngừng xe hộ `INACTIVE` | Hệ thống | Lặp 20 vòng không phát sinh deadlock; số lượng xe đếm cho kỳ thu không bao gồm xe của hộ `INACTIVE` |

## Nhóm 7: Tích hợp phí gửi xe (`PER_VEHICLE`) vào kỳ thu

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `VEH-07.1` | Preview, submit và phát hành kỳ thu gộp nhiều xe cùng loại theo `PER_VEHICLE` | ACCOUNTANT, ADMIN | Hộ có 2 xe máy (70k) + 1 ô tô (1.2M) + 1 xe máy đã ngừng sinh 2 dòng xe (`MOTORBIKE_FEE` `quantity=2`, `amount=140000`; `CAR_FEE` `quantity=1`, `amount=1200000`; `unit=VEHICLE`, `areaM2=null`, `feeRateId!=null`); hộ 0 xe không có dòng phí xe |
| `VEH-07.2` | Thiếu đơn giá `CAR_FEE` hoặc `MOTORBIKE_FEE` chỉ chặn khi có hộ `ACTIVE` sở hữu xe loại đó | ACCOUNTANT, ADMIN | Có ô tô `ACTIVE` ở hộ `ACTIVE` mà thiếu đơn giá `CAR_FEE` → `preview`/`submit` trả `409 FEE_RATE_UNAVAILABLE` và giữ kỳ ở `DRAFT`; ô tô thuộc hộ `INACTIVE` không gây chặn |
| `VEH-07.3` | Chặn `issue` khi số xe thay đổi sau lúc trình; rút và trình lại thì thành công | ADMIN, ACCOUNTANT | Ngừng hoặc thêm xe khi kỳ `PENDING_APPROVAL` → `issue` trả `409 BILLING_INPUT_CHANGED` (hoặc `409 FEE_RATE_UNAVAILABLE` nếu thiếu đơn giá cho loại xe mới thêm); không tạo hóa đơn; rút kỳ (`withdraw`) rồi `submit` (`revision + 1`) và `issue` thành công |
| `VEH-07.4` | Hóa đơn đã phát hành bất biến khi xe hoặc đơn giá tháng sau đổi; hủy kỳ lập lại nhận số xe mới | ADMIN, ACCOUNTANT | Ngừng xe, thêm xe mới hoặc thêm đơn giá tháng sau không làm đổi hóa đơn `ISSUED`; hủy kỳ chưa có phiếu thu (`CANCELLED`) rồi tạo/phát hành kỳ thay thế mới phản ánh số xe mới, hóa đơn cũ vẫn giữ snapshot cũ |
| `VEH-07.5` | Khóa `lockActiveForBilling` chặn thêm xe tới khi commit và đua tranh `submit`/`issue` với biến động xe | Hệ thống | Giao dịch thêm xe đợi `lockActiveForBilling` commit; 20 vòng đua `submit` vs thêm xe và đua `issue` vs ngừng xe luôn giữ nhất quán giữa submission snapshot và hóa đơn phát hành |
