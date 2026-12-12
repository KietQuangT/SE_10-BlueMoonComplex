# Báo cáo kiểm thử chi tiết: Loại phí tự tạo và chọn hộ chịu phí theo kỳ (V2-12)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-12-custom-fees.md`](../cases/v2-12-custom-fees.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 28 ca từ `CF-01.1` đến `CF-07.6` cho tính năng tạo/ngừng loại phí tùy chỉnh (`PER_HOUSEHOLD`, `AREA`, `PER_MEMBER`) và chọn hộ chịu phí kèm lý do theo kỳ (Task `V2-12`, WBS `3.1`, gộp `V2-60` lượt 1, quyết định **D46**, `V18__custom_fees_and_exclusions.sql`).

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **28** |
| Số ca Đạt (Pass) | **27** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **96.43%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Chưa thực thi".** 27 ca (`CF-01.1` – `CF-07.5`) được xác nhận Đạt bằng bài kiểm thử tự động Backend (unit/integration trên MySQL thật) và Frontend (`Vitest` + React Testing Library) chạy trực tiếp trên mã nguồn `main` tại commit `edc95a5`. Ca `CF-07.6` đánh dấu **Chưa thực thi (Not run)** vì chưa có bài test tự động cho hộp thoại cảnh báo mất tick/lý do khi tải CSV/"Không thu", màn hình `ADMIN` ở kỳ `DRAFT`, và chưa thử thủ công trên điện thoại thật.

- **Môi trường chạy (ngày 12/12/2026, `main` `edc95a5`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper, Node.js / Vitest `3.2.7`.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V18`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` dùng POSIX permissions không hỗ trợ Windows NTFS): **531 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify` (quyền DB như CI): **367 integration tests — 362 Đạt, 1 Không đạt** (ở ca cũ `V2-30` `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` trên MySQL `9.7.4`), **0 Lỗi, 4 Bỏ qua** (các ca nâng cấp cần `CREATE DATABASE`: `CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01`, `qa02`).
  - Chạy riêng 4 ca nâng cấp migration (cấp quyền tạo schema trên MySQL cô lập): **4/4 Đạt, 0 bỏ qua** (`CustomFeeIT#qa22_nangCapTu17GiuDuLieuCu` 1/1).
  - Frontend (`cd frontend`):
    - `npm test -- --reporter=verbose src/test/v2-60-charges.test.tsx`: **30/30 Đạt** (phủ toàn bộ UI `V2-12`).
    - Toàn bộ `npm test`: **341/343 Đạt, 2 Không đạt** ở 2 tệp cũ ngoài phạm vi `V2-12` (`s10-detail.test.tsx > scopes history calls to this invoiceId`, `s12-ui-qa-round2.test.tsx > limits typed agency and reference codes at their approved boundaries` timeout `5000ms`).
- **Số liệu kiểm thử trực tiếp phân hệ V2-12 trong lượt chạy:**
  - `CustomFeeIT`: **39/39 Pass** (`38/38` ở lượt full quyền CI + `1/1` ở `qa22_nangCapTu17GiuDuLieuCu` khi cấp `CREATE DATABASE`).
  - `FeeCalculatorTest`: **4/4 Pass** (gồm `chargesEveryMemberBeforeRounding`).
  - `BillingSchemaIT`: **4/4 Pass** (kiểm chứng check `ck_*_method_v4`).
  - `AuditServiceTest`: **29/29 Pass**.
  - `frontend/src/test/v2-60-charges.test.tsx`: **30/30 Pass** (`22` ca đơn + `it.each` 8 mã lỗi `qa51`).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `CF-01.1` | Ràng buộc schema `V18` (`ck_*_method_v4`, `ck_fee_types_stopped`, `ck_fee_exclusion_reason`, `ck_fee_import_amount_excluded`) | ✅ Đạt | `CustomFeeIT#qa21_rangBuocSchemaV18`, `BillingSchemaIT#vehicleSchemaEnforcesActivePlateAndDistinctVietnameseLetter`, `BillingSchemaIT#importedFeeTypeAndNullableRateChecksMatchMethod` |
| `CF-01.2` | Nâng cấp schema từ `V17` có sẵn dữ liệu lên `V18` | ✅ Đạt | `CustomFeeIT#qa22_nangCapTu17GiuDuLieuCu` (chạy riêng với quyền tạo schema trên MySQL cô lập) |
| `CF-01.3` | Phân quyền & CSRF cho API loại phí (`/api/v1/fee-types`, `/stop`) | ✅ Đạt | `CustomFeeIT#qa24_quyenVaCsrfCuaRouteLoaiPhi` |
| `CF-01.4` | Phân quyền & CSRF cho API chọn hộ kỳ thu (`/billing-periods/{id}/charges...`) | ✅ Đạt | `CustomFeeIT#qa24_quyenVaCsrfCuaRouteChonHo` |
| `CF-02.1` | Tạo loại phí tùy chỉnh (`CUSTOM_*`), trùng tên (`409`) và validate đầu vào | ✅ Đạt | `CustomFeeIT#qa23_taoLoaiPhiVaKiemDauVao` |
| `CF-02.2` | Tính phí `PER_HOUSEHOLD`, `AREA`, `PER_MEMBER` (kể cả 0 người & nhiều mức giá) | ✅ Đạt | `CustomFeeIT#qa25_tinhTheoHoDienTichThanhVien`, `CustomFeeIT#qa25_loaiTheoThanhVienKhongCoDongVanPhatHanhDuoc`, `CustomFeeIT#qa23_haiMucGiaThiDungGiaMoiNhat`, `FeeCalculatorTest#chargesEveryMemberBeforeRounding` |
| `CF-02.3` | Loại trừ phí tùy chỉnh khỏi `/fee-preview` và ẩn phí chỉ có giá ở tháng sau | ✅ Đạt | `CustomFeeIT#qa26_xemTruocPhiBoQuaLoaiTuyChinh`, `CustomFeeIT#qa33_loaiChiCoGiaThangSau` |
| `CF-02.4` | Ngừng loại phí tùy chỉnh, nhả tên tạo lại và từ chối ngừng sai / thêm giá mới | ✅ Đạt | `CustomFeeIT#qa33_ngungLoaiPhi` |
| `CF-02.5` | Ngừng loại phí sau `ISSUED` không đổi hóa đơn và đơn vị `MEMBER` | ✅ Đạt | `CustomFeeIT#qa34_ngungSauPhatHanhKhongDoiHoaDon` |
| `CF-03.1` | Bỏ hộ kèm lý do (`version`, ẩn với cư dân, tách lô audit >150 hộ) | ✅ Đạt | `CustomFeeIT#qa27_boMotHoKhoiKhoanPhi`, `CustomFeeIT#qa27_nhieuHoThiAuditChiaThanhNhieuDong` |
| `CF-03.2` | Từ chối bỏ phí bắt buộc (`FEE_NOT_EXCLUDABLE`), `REASON_REQUIRED`, `EXCLUSION_INVALID`, `VALIDATION` | ✅ Đạt | `CustomFeeIT#qa28_tuChoiKhoanBatBuocVaDuLieuSai` |
| `CF-03.3` | Bỏ toàn bộ hộ của một loại phí tùy chỉnh vẫn trình & phát hành được | ✅ Đạt | `CustomFeeIT#qa29_boMoiHoKhoiMotKhoan` |
| `CF-03.4` | Thứ tự lỗi trạng thái, `STALE_VERSION`, kỳ hết hạn và phí không áp dụng | ✅ Đạt | `CustomFeeIT#qa30_trangThaiVaVersion`, `CustomFeeIT#qa30_khoanKhongApDung` |
| `CF-03.5` | Phạm vi theo tháng, bảo toàn khi hủy lập lại, hộ mới tự tick & lọc `INACTIVE` | ✅ Đạt | `CustomFeeIT#qa31_boHoTheoThang`, `CustomFeeIT#qa31_lapLaiCungThangGiuLyDoNhapVaBoLoaiDaNgung`, `CustomFeeIT#qa31_hoMoiDuocTickVaHoNgungHoatDongKhongLot` |
| `CF-04.1` | Nhập bảng `IMPORTED` qua `/charges` có hộ bị loại (`amount=0`) & chặn `INVALID_AMOUNT` | ✅ Đạt | `CustomFeeIT#qa35_nhapBangCoHoBiBo` |
| `CF-04.2` | Thiếu hộ `IMPORT_INCOMPLETE`, tải CSV & `not-collected` ghi đè lý do cũ | ✅ Đạt | `CustomFeeIT#qa36_bangNhapThieuHoVaTaiCsvSauKhiBoHo` |
| `CF-04.3` | Thay thế sạch 1 dịch vụ `IMPORTED` không chạm dịch vụ khác và phát hành đúng | ✅ Đạt | `CustomFeeIT#qa35_phatHanhBangNhapCoHoBiBo` |
| `CF-05.1` | Thay đổi nhân khẩu (`RESIDING` vs `TEMPORARILY_ABSENT`) khi `PENDING_APPROVAL` | ✅ Đạt | `CustomFeeIT#qa32_themNhanKhauSauKhiTrinhChanPhatHanh`, `CustomFeeIT#qa32_doiSangTamVangKhongChanPhatHanh` |
| `CF-05.2` | Ngừng loại phí (gồm ngoại lệ `PER_MEMBER` 0 dòng) hoặc xóa lý do khi `PENDING_APPROVAL` | ✅ Đạt | `CustomFeeIT#qa29_ngungLoaiDaBoHetHoLucChoDuyetThiChan`, `CustomFeeIT#qa29_ngungLoaiTheoNguoiKhongConDongVanPhatHanh`, `CustomFeeIT#qa29_csvXoaLyDoLucChoDuyetThiChan`, `CustomFeeIT#qa29_khongThuXoaLyDoLucChoDuyetThiChan` |
| `CF-05.3` | Lỗi ghi audit rollback sạch toàn bộ thao tác loại phí, chọn hộ và bảng nhập | ✅ Đạt | `CustomFeeIT#qa37_auditLoiThiKhongGhiLoaiPhi`, `CustomFeeIT#qa37_auditLoiThiKhongGhiLuaChonHo`, `CustomFeeIT#qa37_auditLoiGiuNguyenTienVaLyDoCu` |
| `CF-06.1` | Đua `charges.replace`, `moveOut`, `createType` với `submit` (20 vòng/cặp) | ✅ Đạt | `CustomFeeIT#qa38_duaChonHoVoiTrinh`, `CustomFeeIT#qa38_duaChuyenDiVoiTrinh`, `CustomFeeIT#qa38_duaTaoLoaiVoiTrinh` |
| `CF-06.2` | Đua `stopType`, `createType` (gồm giao dịch dở dang) với `issue` | ✅ Đạt | `CustomFeeIT#qa38_duaNgungLoaiVoiDuyet`, `CustomFeeIT#qa38_duaTaoLoaiVoiDuyet`, `CustomFeeIT#qa38_taoLoaiDoDangKhongDeadlockVoiTrinhVaDuyet` |
| `CF-07.1` | UI tạo, ngừng loại phí tùy chỉnh, lọc dropdown đơn giá & điều hướng đặt giá sau | ✅ Đạt | `v2-60-charges.test.tsx`: `qa41`, `qa42` (2 ca), `opens the add-rate form for a custom fee and next month` |
| `CF-07.2` | UI mở khoản phí mặc định tick đủ, phí bắt buộc chỉ đọc & tìm kiếm giữ tick | ✅ Đạt | `v2-60-charges.test.tsx`: `qa43` (2 ca), `qa44` |
| `CF-07.3` | UI bắt buộc lý do (nhảy trang lỗi), giữ lý do cũ & điền/bỏ chọn hàng loạt mọi trang | ✅ Đạt | `v2-60-charges.test.tsx`: `qa45` (3 ca), `qa46` (3 ca) |
| `CF-07.4` | UI bảng nhập tiền tiện ích, cảnh báo rời trang, `409 STALE_VERSION` & trình lại | ✅ Đạt | `v2-60-charges.test.tsx`: `qa47`, `asks before dropping unsaved ticks...`, `rereads the household list...`, `qa48`, `keeps the fee view open...` |
| `CF-07.5` | UI `ADMIN` xem loại trừ đã trình, đơn vị `người`, lỗi preview & bảng 8 mã lỗi | ✅ Đạt | `v2-60-charges.test.tsx`: `qa49`, `qa50` *(unit-test helper `formatResidentQuantity`)*, `qa51` (`it.each` 8 mã), `shows no amount...`, `labels fees of an issued period...` |
| `CF-07.6` | UI cảnh báo mất tick khi tải CSV/`Không thu`, màn `ADMIN` ở `DRAFT` và điện thoại thật | ⬜ Chưa thực thi | Chưa có test tự động trong `v2-60-charges.test.tsx` và chưa thử thủ công trên điện thoại thật |

---

## 4. Phát hiện và quan sát

1. **Khoảng trống kiểm thử giao diện & phần còn lại (`CF-07.6`):** Trong `v2-60-charges.test.tsx`, `qa43` ("tick đủ hộ") chạy trên tập mock 3 hộ; `qa50` mới unit-test trực tiếp hàm `formatResidentQuantity` chứ chưa render màn hình hóa đơn cư dân; chưa có test cảnh báo mất tick/lý do khi tải CSV hoặc bấm "Không thu", chưa có test góc nhìn `ADMIN` ở kỳ `DRAFT` và chưa kiểm thử trên điện thoại thật (`V2-60` còn mở cho màn xe, thông báo, phản ánh, nút QR).
2. **Rủi ro đua tranh tạo loại phí/đơn giá với trình/duyệt:** Theo ghi chú từ `BillingSnapshotStore.rates` và `docs/sprint-2/TASKS.md`, tạo loại phí hoặc đơn giá đồng thời với `submit`/`issue` vẫn có thể gặp lỗi 500 và rollback tùy kế hoạch khóa của MySQL optimizer (suy từ đọc mã; `qa38` mới kiểm các cặp đua chính).
3. **2 ca Vitest thất bại ở tệp cũ ngoài phạm vi `V2-12`:** Khi chạy toàn bộ `npm test` trên `main@edc95a5` (`341/343 Đạt`), hai ca ngoài `V2-12` thất bại ngay cả khi chạy đơn luồng `--maxWorkers=1`: `src/test/s10-detail.test.tsx > scopes history calls to this invoiceId` (assertion mock không được gọi) và `src/test/s12-ui-qa-round2.test.tsx > limits typed agency and reference codes at their approved boundaries` (vượt timeout `5000ms`). Riêng `v2-60-charges.test.tsx` của `V2-12` đạt **30/30**.
4. **Hồi quy môi trường tích hợp ngoài `V2-12`:** Trong lượt chạy full `-Pintegration` trên MySQL `9.7.4` Windows, ca `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` (thuộc `V2-30` sau `V16`) không đạt (chi tiết ghi ở báo cáo `V2-31`). Toàn bộ `CustomFeeIT` (39/39 sau chạy `qa22`), `FeeCalculatorTest` (4/4) và `BillingSchemaIT` (4/4) đều đạt.

---

## 5. Giới hạn đã biết

- Chưa kiểm thử thủ công trình duyệt với backend đang chạy và chưa thử trên điện thoại thật.
- Chạy Backend trên MySQL `9.7.4` Windows (CI chạy MySQL `8.4` Linux).
- Cần giữ lại phần test nâng cấp `qa22` khi chạy với tài khoản MySQL có quyền `CREATE DATABASE` để bảo đảm kiểm chứng `V17`→`V18`.
