# Báo cáo kiểm thử chi tiết: Sổ thu chi quỹ (V2-52)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-52-fund-ledger.md`](../cases/v2-52-fund-ledger.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 18 ca từ `FND-01.1` đến `FND-05.1` của phân hệ sổ thu chi quỹ (Task `V2-52`, ngoài WBS, quyết định **D52** & **D53**, `FR-FND-001`–`FR-FND-005`, `V23__fund_ledger.sql`). 17 ca backend (`FND-01.1` – `FND-04.5`) Đạt qua `FundIT` (**22/22**); ca giao diện `FND-05.1` Đạt ngày 14/12/2026 (xem mục 4, điểm 3).

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **18** |
| Số ca Đạt (Pass) | **18** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **100%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy (ngày 13/12/2026, `main` tại commit `1527987`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper (`mvnw.cmd`).
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3320` với `--default-time-zone=+00:00`, schema trống `bluemoon_it` (áp Flyway `V1`–`V24`, dọn sạch sau khi hoàn tất).
- **Lệnh và kết quả thực thi thực tế:**
  - Backend Unit/WebMvc (`.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"`): **531/531 Đạt**, 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS`.
  - Package backend (`.\mvnw.cmd -B -ntp -DskipTests package`): **`BUILD SUCCESS`**.
  - Tổ hợp integration mục tiêu với quyền `CREATE DATABASE` trên MySQL cô lập (để `qa18_upgradeFrom22` và `qa18_upgradeFrom23` chạy thay vì skip): `.\mvnw.cmd -B -ntp -Pintegration "-Dit.test=FundIT,FundPublicationIT" "-DfailIfNoTests=true" failsafe:integration-test failsafe:verify` → **42/42 Đạt** (`FundIT` **22/22**, `FundPublicationIT` **20/20**), 0 failures, 0 errors, 0 skipped, `BUILD SUCCESS`.
  - Hồi quy toàn bộ `-Pintegration` dưới quyền CI (`bluemoon_it.*`) trên MySQL UTC `+00:00`: **495 integration tests — 0 Errors**, **10 Skips** có chủ đích (các ca nâng cấp thiếu quyền `CREATE DATABASE`, đã chạy đạt `0 skipped` ở lượt cấp quyền trên) và **1 Failure** môi trường đã biết trên MySQL `9.7.4` ở ca `V2-30` (`NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176`, đạt trên MySQL `8.4` của CI).
- **Số liệu trực tiếp cho V2-52:**
  - `FundIT`: **22/22 Đạt** (bao gồm `qa18_upgradeFrom22`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `FND-01.1` | Ràng buộc CSDL bảng `funds` và `fund_entries` (`V23`) (`qa17`) | ✅ Đạt | `FundIT#qa17_schema` |
| `FND-01.2` | Nâng cấp schema từ `V22` có dữ liệu hộ/người/dụng cụ lên bản mới nhất (`qa18`) | ✅ Đạt | `FundIT#qa18_upgradeFrom22` (đã chạy với quyền `CREATE DATABASE`) |
| `FND-01.3` | Phân quyền, CSRF & chống vượt quyền đường dẫn mã hóa (`/api/v1/%66unds`) trên cả 13 endpoint (`qa15`) | ✅ Đạt | `FundIT#qa15_permissions` |
| `FND-02.1` | Tạo quỹ hợp lệ, cắt trắng tên, chống trùng tên không phân biệt hoa/thường nhưng phân biệt dấu (`qa01`) | ✅ Đạt | `FundIT#qa01_createFund` |
| `FND-02.2` | Từ chối tạo quỹ sai định dạng số, ngày, tên, khóa lạ, `Content-Type` sai & trần 16 KB (`qa02`) | ✅ Đạt | `FundIT#qa02_invalidFund` |
| `FND-02.3` | `ADMIN` duyệt/từ chối quỹ & chặn ghi khoản vào quỹ chưa duyệt/bị từ chối (`qa03`) | ✅ Đạt | `FundIT#qa03_fundDecisions` |
| `FND-02.4` | `ADMIN` ngừng (`STOP`) & mở lại (`REOPEN`) quỹ cùng đua đồng thời với duyệt khoản (`qa19`, `qa20`) | ✅ Đạt | `FundIT#qa19_stopReopen`, `FundIT#qa20_stopRace` |
| `FND-03.1` | Tạo khoản thu (`INCOME`) & chi (`EXPENSE`) hợp lệ trên quỹ đã duyệt (`qa04`) | ✅ Đạt | `FundIT#qa04_createEntry` |
| `FND-03.2` | Validate khoản thu/chi (`amount`, `category`, `entryDate`, `lateReason`, giới hạn ký tự) (`qa05`) | ✅ Đạt | `FundIT#qa05_invalidEntry` |
| `FND-03.3` | Tính số dư `BigDecimal` tới 19 chữ số & cảnh báo quỹ âm (`negative=true`) (`qa06`) | ✅ Đạt | `FundIT#qa06_balance` |
| `FND-03.4` | Sửa (`PUT`), xóa (`DELETE`) khoản `PENDING` & kiểm tra khóa lạc quan `version` (`qa07`, `qa08`) | ✅ Đạt | `FundIT#qa07_updateDelete`, `FundIT#qa08_version` |
| `FND-03.5` | `ADMIN` từ chối khoản `PENDING` & hủy khoản `APPROVED` bắt buộc kèm `reason` (`qa09`) | ✅ Đạt | `FundIT#qa09_rejectCancel` |
| `FND-04.1` | Đua đồng thời 2 `ADMIN` (5 vòng) & cập nhật có điều kiện dưới khóa DB (`qa10`, `qa11`) | ✅ Đạt | `FundIT#qa10_races`, `FundIT#qa11_conditionalUpdates` |
| `FND-04.2` | Khóa tháng `locked_through` & chờ khóa dòng quỹ khi công bố (`V2-51`) (`qa12`, `qa13`) | ✅ Đạt | `FundIT#qa12_lockedMonth`, `FundIT#qa13_lockPublication` |
| `FND-04.3` | Đọc danh sách quỹ/khoản (`no-store`, lọc `month`/`status`, phân trang) & mốc ngày VN `UTC+7` (`qa14`, `qa21`) | ✅ Đạt | `FundIT#qa14_reads`, `FundIT#qa21_vietnamDay` |
| `FND-04.4` | Lỗi ghi `AuditService` rollback 100% ở cả 11 thao tác ghi quỹ và khoản (`qa16`) | ✅ Đạt | `FundIT#qa16_auditRollback` |
| `FND-04.5` | Kiểm tra đầy đủ 14 dòng `audit_log` và không rò rỉ bất kỳ chữ tự do nào (`qa22`) | ✅ Đạt | `FundIT#qa22_allAuditFields` |
| `FND-05.1` | Giao diện sổ thu chi quỹ cho `ACCOUNTANT` & `ADMIN` | ✅ Đạt | `qa09`, `qa10`, `qa15`, `qa16`, `qa18`, `qa19`, `qa26`, `qa27`, `qa30`, `review N1` trong `v2-52-fund-*.test.tsx`; E2E (mục 4, điểm 3). Verifier phán Đạt; lý do quyết định quỹ/khoản chỉ xác minh bằng đọc mã (đều qua `Free`), "không log chữ tự do" kiểm tĩnh |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Kiểm tra không rò rỉ PII ra log & các biên chưa có test riêng:** Phân hệ `fund` không ghi log nên tiêu chí "không PII trong log" mới kiểm chứng tĩnh; chưa có test riêng cho `GET /funds` kèm tham số lạ, `{id}` không phải số trên URL hoặc 2 request tạo quỹ trùng tên chạy song song (mới kiểm tuần tự qua ràng buộc unique `uq_fund_active_name`).
2. **Đột biến lớp bảo vệ `DELETE` & trùng khoản được duyệt:** Trong `qa11_conditionalUpdates`, lớp điều kiện trạng thái thứ hai của `DELETE` nằm cùng mẫu truy vấn chờ khóa nên chưa được chứng minh độc lập với lớp khóa dòng quỹ; theo quyết định **G1**, hai khoản trùng nội dung nếu cùng được duyệt sẽ được tính cả hai lần vào số dư.
3. **Giao diện (`FND-05.1`, 14/12/2026):** `npm test` 778/778, `npm run build` đạt; Vitest coverage (v8 3.2.7, cài `--no-save`) trên `screens/funds` và `api/funds.ts`: dòng 97,92%, nhánh 94,8%, hàm 91,25% (hàm ở `FundWorkspace.tsx` 77,77%; số tham khảo, không đo độ chặt của assert). E2E Chromium headless, backend `7dc271d`, MySQL 8.4 dùng một lần, 11 bước đạt: tạo/duyệt quỹ, ghi/sửa/duyệt/hủy/từ chối khoản, xung đột phiên bản, số 18 chữ số và số dư âm, quỹ ngừng, tháng khóa (công bố qua API); không tràn ngang ở 320–1440px hai giao diện. Bàn phím và focus đạt ở 3 hộp; script không thấy chữ dưới ngưỡng tương phản ở sổ, form ghi khoản, một hộp xem khoản (chỉ vai kế toán).
So ảnh với `bluemoon-fund-ledger-refined.html` ở 360, 768, 1024, 1440px hai giao diện, do người viết code xem, **chỉ màn sổ của ADMIN với khoản đã duyệt** (chưa so hộp thoại, vai kế toán, trạng thái rỗng/lỗi). Khung và thứ tự khối giống mẫu. Khác: chưa có tab "Công bố theo tháng" (V2-51); mốc khóa nằm ngoài thẻ quỹ; từ 1050px trở xuống ô chọn ghi "Chọn quỹ", không có tiêu đề "Danh sách quỹ · N quỹ"; thẻ 360px không canh phải trạng thái; nút "Xem" có viền thay vì chữ liên kết; câu phụ đề khác; "Tải lại"/"Xóa lọc" không biểu tượng hoặc khác kiểu; phân trang dùng `PaginationBar` chung; thêm hộp cảnh báo số dư âm.
4. **Giới hạn giao diện:** E2E và kiểm tay do người viết code chạy; chưa kiểm trên điện thoại thật, Vercel/Funnel, trình đọc màn hình; chưa kiểm bàn phím ở hộp của ADMIN và hộp tạo quỹ. Ô chọn số dòng (`PaginationBar` dùng chung) cao 36px. Trạng thái "chưa xác định kết quả" mất khi rời trang hoặc tải lại; tạo khoản không có khóa idempotency nên phải kiểm sổ trước khi ghi lại. `formatVnd` chỉ đúng khi số tiền không có phần thập phân (`DECIMAL(18,0)`); đổi scale phải sửa hàm này.
5. **Chưa kiểm ở mức phân hệ:** đăng nhập thật trong `FundIT` (test dựng principal; E2E giao diện đã đăng nhập thật) và restore/backup (`V2-R3`).
