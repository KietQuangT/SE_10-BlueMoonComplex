# Báo cáo kiểm thử chi tiết: Biên lai in được (V2-22)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-22-receipts.md`](../cases/v2-22-receipts.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 12 ca từ `RCP-01.1` đến `RCP-04.1` cho API đọc một biên lai để in (`GET /api/v1/resident/receipts/{receiptId}`, `GET /api/v1/receipts/{receiptId}`) và phần trang in/PDF tiếng Việt (Task `V2-22`, WBS `3.1.1.2`, quyết định **D45**). Phần API đã kiểm chứng; ca hộ `INACTIVE` (`RCP-03.3`) chưa có test tự động và phần trang in/PDF (`RCP-04.1`) bị chặn chờ `V2-23`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **12** |
| Số ca Đạt (Pass) | **10** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **1** |
| **Tỷ lệ Đạt** | **83.33%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt", "Bị chặn" và "Chưa thực thi".** 10 ca (`RCP-01.1` – `RCP-03.2`, tương ứng `QA-01`–`QA-10`) được xác nhận Đạt bằng bài kiểm thử integration trên MySQL thật (`ReceiptPrintIT`) chạy trực tiếp trên mã nguồn `main` tại commit `edc95a5`. Ca `RCP-03.3` (cư dân hộ `INACTIVE` đọc biên lai theo bổ sung D45) đánh dấu **Chưa thực thi (Not run)** vì chưa có bài test tự động tương ứng (và phạm vi đợt này chỉ thao tác trong `tests/`). Ca `RCP-04.1` (trang in và lưu PDF tiếng Việt) đánh dấu **Bị chặn (Blocked)** vì thuộc phạm vi `V2-23`.

- **Môi trường chạy (ngày 12/12/2026, `main` `edc95a5`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V18`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` dùng POSIX permissions không hỗ trợ Windows NTFS): **531 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify` (quyền DB như CI): **367 integration tests — 362 Đạt, 1 Không đạt** (ở ca cũ `V2-30` `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` trên MySQL `9.7.4`), **0 Lỗi, 4 Bỏ qua** (`CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01`, `qa02`).
  - Chạy riêng 4 ca nâng cấp migration (cấp `CREATE DATABASE` trên MySQL cô lập): **4/4 Đạt, 0 bỏ qua**.
- **Số liệu kiểm thử trực tiếp phân hệ V2-22 trong lượt chạy:**
  - `ReceiptPrintIT`: **10/10 Pass** (`0` failures/errors/skipped trên MySQL thật).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử (ánh xạ QA) | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `RCP-01.1` | Chưa đăng nhập gọi cả 2 endpoint biên lai (`QA-07`) | ✅ Đạt | `ReceiptPrintIT#qa07` |
| `RCP-01.2` | Sai vai trò, `ADMIN` và cư dân chưa gắn hộ (`QA-08`) | ✅ Đạt | `ReceiptPrintIT#qa08` |
| `RCP-01.3` | Cư dân đọc phiếu hộ khác (`POSTED`/`VOIDED`), `id` lạ hoặc không phải số (`QA-05`) | ✅ Đạt | `ReceiptPrintIT#qa05` |
| `RCP-01.4` | Đọc biên lai đã hủy `VOIDED` trả `409 RECEIPT_VOIDED` (`QA-06`) | ✅ Đạt | `ReceiptPrintIT#qa06` |
| `RCP-02.1` | Cư dân đọc phiếu `CASH` hộ mình: `200`, `no-store`, đúng 11 trường, `notice=null` (`QA-01`) | ✅ Đạt | `ReceiptPrintIT#qa01` |
| `RCP-02.2` | Biên lai nộp thừa trả đúng `amount`, `appliedAmount`, `creditAmount` (`QA-02`) | ✅ Đạt | `ReceiptPrintIT#qa02` |
| `RCP-02.3` | Biên lai `QR_SIM` trả `notice="MÔ PHỎNG"` (`QA-03`) | ✅ Đạt | `ReceiptPrintIT#qa03` |
| `RCP-02.4` | Kế toán đọc biên lai của hai hộ khác nhau (`QA-04`) | ✅ Đạt | `ReceiptPrintIT#qa04` |
| `RCP-03.1` | Không lộ PII trong response và log (`QA-09`) | ✅ Đạt | `ReceiptPrintIT#qa09` *(xem ghi chú mục 4 về `CapturedOutput`)* |
| `RCP-03.2` | Đọc không làm thay đổi dữ liệu và không thêm dòng `audit_log` (`QA-10`) | ✅ Đạt | `ReceiptPrintIT#qa10` |
| `RCP-03.3` | Cư dân thuộc hộ `INACTIVE` vẫn đọc được biên lai của hộ mình | ⬜ Chưa thực thi | Chưa có bài test tự động cho hộ `INACTIVE` trong `ReceiptPrintIT` (mặc dù `PaymentService` không chặn `households.status` theo chốt D45) |
| `RCP-04.1` | Trang in và lưu PDF bằng trình duyệt đúng dấu tiếng Việt | ⛔ Bị chặn | Chuyển phần trang in & xuất PDF sang `V2-23` ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md) mục `V2-23` vẫn `[ ]`) |

---

## 4. Phát hiện và quan sát

Theo đối soát mã nguồn `ReceiptPrintIT.java` và ghi nhận trong [`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md):

1. **Trang in và PDF tiếng Việt bị chặn (`RCP-04.1`):** Phần UI trang in và xuất PDF của cư dân/kế toán chuyển sang `V2-23` (chưa merge vào `main`).
2. **Ca hộ `INACTIVE` chưa có test tự động (`RCP-03.3`):** Chốt D45 ngày 11/12/2026 cho phép cư dân hộ `INACTIVE` đọc lại biên lai; hiện `ReceiptPrintIT` mới tạo hộ `ACTIVE`.
3. **Các điểm phủ còn khuyết ở mức unit/integration:**
   - Chưa có test đăng nhập/session HTTP thật (các test dùng `MockMvc` với `authentication(...)` giả lập principal).
   - Chưa có test đua đồng thời giữa hủy phiếu (`voidReceipt`) và đọc biên lai.
   - `ReceiptPrintIT#qa09` kiểm tra `CapturedOutput` nên vẫn xanh nếu không có dòng log nào được ghi (tính không rò rỉ PII được chứng minh chắc chắn nhất trên HTTP response body).
   - Từ chối `HEAD` và đường dẫn có dấu `/` cuối được suy từ cấu hình matcher chứ chưa gửi request trực tiếp; `ReceiptPrintIT` chọn kỳ ngẫu nhiên chưa kiểm trùng trước nên về lý thuyết có xác suất va chạm thấp.

---

## 5. Giới hạn đã biết

- Chưa kiểm thử thủ công trang in và xuất PDF tiếng Việt trên trình duyệt thật (chờ `V2-23`).
- Chưa có ca đua tranh đồng thời khi `void` biên lai trong lúc đọc.
- Chạy trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
