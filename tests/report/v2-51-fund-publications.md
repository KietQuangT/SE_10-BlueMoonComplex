# Báo cáo kiểm thử chi tiết: Công khai quỹ theo tháng (V2-51)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-51-fund-publications.md`](../cases/v2-51-fund-publications.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 17 ca từ `FNP-01.1` đến `FNP-05.2` của phân hệ công khai, ẩn và tra cứu báo cáo quỹ hàng tháng cho cư dân (Task `V2-51`, WBS `3.3.1.1`, quyết định **D52** & **D54**, `FR-FND-006`–`FR-FND-009`, `V24__fund_publications.sql`). Toàn bộ 15 ca kiểm thử tự động backend (`FNP-01.1` – `FNP-04.3`) Đạt qua `FundPublicationIT` (**20/20**); `FNP-05.1` mới chỉ có kiểm tĩnh SQL (**Chưa thực thi** ca tự động); `FNP-05.2` **Đạt** ngày 15/12/2026 qua giao diện trên backend thật (mục 5, một nguồn).

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **17** |
| Số ca Đạt (Pass) | **16** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **94.12%** |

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
- **Số liệu trực tiếp cho V2-51:**
  - `FundPublicationIT`: **20/20 Đạt** (bao gồm `qa18_upgradeFrom23`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `FNP-01.1` | Nâng cấp schema từ `V23` có dữ liệu quỹ/khoản lên `V24` và ràng buộc bảng `fund_publications` (`qa18`) | ✅ Đạt | `FundPublicationIT#qa18_upgradeFrom23` (đã chạy với quyền `CREATE DATABASE`) |
| `FNP-01.2` | Phân quyền và CSRF trên 5 endpoint công khai/ẩn/đọc quỹ (`qa12`) | ✅ Đạt | `FundPublicationIT#qa12_permissions` |
| `FNP-01.3` | Quyền xem của cư dân theo trạng thái hộ (`INACTIVE`) và trạng thái tài khoản (`INACTIVE`) (`qa11`) | ✅ Đạt | `FundPublicationIT#qa11_householdAndAccount` |
| `FNP-02.1` | Công thức `closingBalance = openingBalance + totalIncome - totalExpense` qua các tháng (`qa01`) | ✅ Đạt | `FundPublicationIT#qa01_formula` |
| `FNP-02.2` | Tháng không phát sinh giao dịch & cộng số tiền 18–19 chữ số không mất độ chính xác (`qa02`) | ✅ Đạt | `FundPublicationIT#qa02_emptyMonthLargeNumbers` |
| `FNP-02.3` | Công bố khóa tháng trong `funds.locked_through` và bất biến số liệu tháng đã công bố (`qa03`) | ✅ Đạt | `FundPublicationIT#qa03_lockedAfterPublication` |
| `FNP-02.4` | Chặn khi còn khoản `PENDING` và điều kiện trạng thái quỹ (`PENDING`/`REJECTED`/`STOPPED`) (`qa04`, `qa06`) | ✅ Đạt | `FundPublicationIT#qa04_pendingEntries`, `FundPublicationIT#qa06_fundStatus` |
| `FNP-02.5` | Ranh giới cuối tháng theo giờ Việt Nam `UTC+7`, nhảy cóc/trùng kỳ & validate đầu vào (`qa05`, `qa07`, `qa08`) | ✅ Đạt | `FundPublicationIT#qa05_monthBounds`, `FundPublicationIT#qa07_skipAndDuplicate`, `FundPublicationIT#qa08_invalidInput` |
| `FNP-03.1` | Cư dân chỉ thấy quỹ/tháng đang công bố; ẩn đồng nhất `404 FUND_REPORT_NOT_FOUND` & tham số lỗi (`qa09`) | ✅ Đạt | `FundPublicationIT#qa09_residentSeesOnlyPublished` |
| `FNP-03.2` | Đủ khóa JSON, sắp xếp khoản chi, tiền dạng chuỗi, bỏ trường nội bộ & `Cache-Control: no-store` (`qa10`) | ✅ Đạt | `FundPublicationIT#qa10_returnedFields` |
| `FNP-03.3` | Danh sách kỳ công bố phía nhân viên (`ADMIN`/`ACCOUNTANT`) sắp giảm dần & 4 khóa (`qa13`) | ✅ Đạt | `FundPublicationIT#qa13_staffList` |
| `FNP-03.4` | Ẩn (`hide`), giữ khóa `locked_through`, công bố lại & validate tham số ẩn (`qa19`, `qa20`) | ✅ Đạt | `FundPublicationIT#qa19_hideAndRepublish`, `FundPublicationIT#qa20_hideValidation` |
| `FNP-04.1` | Công bố chờ khóa dòng quỹ `FOR UPDATE` khi `ADMIN` khác đang duyệt khoản `PENDING` (`qa15`) | ✅ Đạt | `FundPublicationIT#qa15_publishWaitsForApproval` |
| `FNP-04.2` | Công bố chờ khóa `STOP` quỹ & đua song song công bố/duyệt/tạo khoản/cùng kỳ/khác kỳ/ẩn (5 vòng) (`qa16`, `qa17`) | ✅ Đạt | `FundPublicationIT#qa16_publishWaitsForStop`, `FundPublicationIT#qa17_races` |
| `FNP-04.3` | Lỗi ghi `AuditService` khi công bố hoặc ẩn rollback toàn bộ giao dịch & không rò rỉ `hiddenReason` (`qa14`, `qa19`) | ✅ Đạt | `FundPublicationIT#qa14_auditRollback`, `FundPublicationIT#qa19_hideAndRepublish` |
| `FNP-05.1` | Xác nhận số liệu công khai quỹ không suy từ tiền thu phí hóa đơn (chỉ đọc `funds`, `fund_entries`, `fund_publications`) | ⬜ Chưa thực thi | Không có bài test tự động tách riêng trong `FundPublicationIT`; mới chỉ kiểm tĩnh SQL theo ghi nhận tại [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md) |
| `FNP-05.2` | Giao diện `ADMIN` công bố/ẩn & giao diện `RESIDENT` xem báo cáo công khai quỹ | ✅ Đạt | E2E Chromium trên backend thật (mục 5), một nguồn: người viết code chạy, verifier chỉ đọc log; Vitest `v2-51-funds-ui.test.tsx` |

---

## 4. Phát hiện và lưu ý kỹ thuật (`docs/sprint-2/TASKS.md`)

1. **Các tiêu chí mới chỉ kiểm tĩnh (`FNP-05.1` & PII log):** Tiêu chí "không suy từ tiền thu phí" (chỉ đọc 3 bảng `funds`, `fund_entries`, `fund_publications`) và "log không chứa PII" chưa có bài test tự động, mới được xác nhận bằng kiểm tĩnh mã nguồn (Sơn chấp nhận ngày 13/12/2026).
2. **Lưu ý vận hành mô tả khoản chi:** Mô tả khoản chi là chữ tự do và mọi cư dân đều có thể đọc khi tháng đã được công bố; `ADMIN` cần rà soát kỹ danh sách khoản trước khi bấm công bố vì thao tác `hide` về sau không thu hồi được nội dung cư dân đã đọc.
3. **Điều kiện chạy `qa09` & phạm vi còn mở (`FNP-05.2`):** Ca `qa09_residentSeesOnlyPublished` yêu cầu DB test không còn dữ liệu quỹ công bố từ nguồn khác; chưa có task giao diện cho `V2-51`, chưa kiểm đăng nhập phiên thật (dựng principal trong test) và chưa kiểm restore/backup (`V2-R3`).

---

## 5. Kiểm giao diện (`FNP-05.2`, 15/12/2026)

- TREE `243862c4671b`, nền `6e048c4`, backend dựng từ `6e048c4`, MySQL 8.4 dùng một lần, Chromium headless.
- 9 bước đạt: dựng hộ, kế toán, cư dân, hai quỹ; công bố bị chặn vì còn khoản chờ rồi "Xem khoản chờ" và duyệt; công bố 11/2026 rồi 10/2026 đã khóa; cư dân xem đúng số, không thấy chứng từ hay nội dung khoản thu, số 18 chữ số và tên dài không tràn; API cư dân 403 ở sổ của ban quản lý, kế toán 403 khi công bố; ADMIN ẩn, cư dân chọn tháng vừa ẩn được báo và danh sách tải lại; công bố lại; quỹ ngừng chỉ còn ẩn.
- 70 ảnh ở 320, 360, 768, 1024, 1440px hai giao diện: không tràn ngang. Script không thấy chữ dưới ngưỡng tương phản ở hộp công bố, ẩn, kết quả, màn cư dân và tab công bố của ADMIN; không thấy nút dưới 44px ở 360px tại hộp công bố, hộp ẩn, màn cư dân, tab công bố; bàn phím ở hộp công bố và hộp ẩn: Tab không thoát, Escape đóng và trả focus.
- So ảnh với mẫu ở 360, 768, 1024, 1440px: tab công bố (ADMIN) và màn cư dân, do người viết code xem (tab công bố đủ 4 bề rộng; màn cư dân ở 360, 768, 1440px). Khác: ô chọn quỹ ghi "Chọn quỹ", không có "Danh sách quỹ · N quỹ"; màn cư dân bọc hai ô chọn trong khung; hộp cảnh báo số dư âm và dải mốc khóa nằm ngoài thẻ quỹ (như PR giao diện V2-52); nút "Tải lại" và nút trong bảng không biểu tượng; cột khóa sổ không có biểu tượng khóa; hộp công bố dùng câu khóa sổ theo đề bài thay cho khối "Khóa sổ không thể hoàn tác" của mẫu.
- Hộp công bố, hộp ẩn và tab của kế toán so ở 360px và 1440px (xem 360px hai hộp, 1440px hộp công bố và tab kế toán). Khác: hộp dùng khung xác nhận chung của app (không có nút ×, câu hệ quả nằm đầu hộp, không có hộp nhắc màu hổ phách, nhãn không có dấu *); tab kế toán không có cột "Thao tác", ghi "Chỉ đọc". Hộp kết quả, trạng thái rỗng và lỗi chưa so với mẫu.
- Script E2E chỉ chạy được trong tháng 12/2026 (dữ liệu giả định 11/2026 là tháng kết thúc mới nhất).
- Chưa kiểm: điện thoại thật, Vercel/Funnel, trình đọc màn hình, CI. E2E và so ảnh do người viết code chạy. Trạng thái "chưa xác định kết quả" mất khi rời trang hoặc tải lại.
- Cập nhật 15/12/2026: CI đã chạy, merge qua PR #137 (`599dfcf`), `Backend`, `Frontend` và `deploy` đạt. Các mục chưa kiểm còn lại giữ nguyên.

