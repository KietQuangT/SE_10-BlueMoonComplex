# Sprint 2 (v2): Kế hoạch triển khai

Ngày lập: 07/12/2026. Đối chiếu trên `main` `154799e`. Trạng thái: **phạm vi và quyết định đã chốt (V2-00); mốc và giờ vẫn là dự báo.** Danh sách việc: [TASKS.md](TASKS.md).

## 0. Ba điều cần biết trước

1. **v2 đã mở (D30, 07/12/2026, theo Sơn).** Code task phụ thuộc v1 chờ S15 đóng. Q2-02 đến Q2-17 đã chốt (mục 6, D31–D34; [CONFIRM.md](CONFIRM.md)). SRS chưa có yêu cầu nào cho v2.
2. **v1 chưa đóng.** S15 chưa tick. `docs/sprint-1/PLAN.md` ưu tiên v1 trước v2 khi tranh người.
   Cập nhật 15/12/2026: Sơn chấp nhận lỗi còn lại và yêu cầu tick S15 ngày 08/12/2026 (`docs/sprint-1/TASKS.md`); câu trên là tình trạng lúc lập kế hoạch.
3. **Phần tiền của v2 đụng thiết kế v1** ở ba chỗ (mục 3). Phải quyết trước khi code, không để worker tự chọn.

---

## 1. Phạm vi

Tám công việc WBS (`docs/sources/WBS_EXECUTION.csv`, trạng thái mọi dòng: "Đề xuất – chờ nhóm chốt"):

| WBS | Công việc | Người chính | Giờ | Lịch đề xuất | PBI |
|---|---|---|---|---|---|
| 3.1.1.1 | Phí gửi xe 70k/1,2M; import Điện, Nước, Internet | Quân | 14 | 14/12–26/01 | (FE-020) |
| 3.1.1.2 | QR động, đối soát mô phỏng, biên lai PDF | Quân | 8 | 05/01–19/01 | 014 |
| 3.1.1.3 | UI quét QR, ví mô phỏng, tải biên lai | Kiệt | 4 | 05/01–19/01 | 014 |
| 3.2.1.1 | Thông báo khẩn, job nhắc nợ | Sơn | 12 | 05/01–28/01 | 016, 020 |
| 3.2.1.2 | Phản ánh kèm ảnh, tiến độ | Kiệt | 12 | 14/12–01/02 | 017, 018 |
| 3.2.1.3 | Khách thăm, mượn dụng cụ | Kiệt | 12 | 01/02–05/02 | 009, 019 |
| 3.3.1.1 | VNeID mô phỏng, báo cáo quỹ bảo trì | Sơn | 12 | 11/12–11/02 | 005 |
| 3.3.1.2 | E2E, hiệu năng 10k, nghiệm thu | Tuấn, cả nhóm | 16 | 12/02–19/02 | |

Ưu tiên theo backlog: **Must** PBI-014, 017. **Should** 016, 018, 020. **Could** 005, 009, 019. **Đã chốt (D33):** hoãn cả 3.2.1.3 và 3.3.1.1 (PBI-005, 009, 019, quỹ). **Sửa bởi D49 (12/12/2026):** bỏ hoãn PBI-009, PBI-019 và quỹ; chỉ còn hoãn PBI-005 (VNeID).

**Ngoài phạm vi:** thanh toán, VNeID, push thật; hóa đơn thuế và ký số (FE-047); camera; thông tin liên hệ hàng xóm (FE-015); yêu cầu dịch vụ và vi phạm xe (FE-036, không phải công thức phí xe, xem `docs/SOURCE_REVIEW.md`).

**Có trong Features nhưng không có dòng WBS** (v1 hay v2): cư dân tự sửa hồ sơ và xác nhận thay đổi (FE-009, 010), thanh toán tự động (FE-024), hỏi đáp và đánh giá (FE-032), tài sản chung (FE-034), đăng ký sửa chữa (FE-035), báo cáo và bàn giao quỹ đóng góp (FE-042), lịch sử khiếu nại cho cơ quan (FE-048).

---

## 2. Đã có gì từ v1

| Cần cho v2 | Đã có | Còn thiếu |
|---|---|---|
| Role, quyền theo hộ, session, audit | `identity/`, `common/audit/AuditService`; RBAC và chéo hộ 156/156 pass (snapshot 08/11, `59dfdc9`) | Liên kết account với nhân khẩu |
| Hộ, nhân khẩu | `residency/` | Phương tiện |
| Loại phí, đơn giá theo tháng, kỳ thu, snapshot hóa đơn | `billing/`, V8, V9 | Cách tính theo số lượng; dữ liệu import |
| Thu tiền, credit, idempotency UUID | `payment/`, V10 | Phương thức thu; thu không do kế toán nhập |
| Cư dân xem hóa đơn | `/resident/invoices` | QR, PDF |
| Job định kỳ | `AgencyPackageRetentionScheduler`, `SchedulingConfig` | Job nhắc nợ |
| Kênh mô phỏng | `MockEmailService`, bảng `mock_emails` | Thông báo trong app |
| Xuất file | Apache POI (XLSX) | Thư viện PDF, QR (`pom.xml` không có) |
| Upload ảnh | Không có | Cấu hình multipart, nơi lưu, backup tệp |
| Backup | `scripts/backup.sh` (S13) | Chưa restore thử trên MySQL thật; ảnh nằm ngoài DB cần backup riêng |

Migration hiện có V1–V11. v2 bắt đầu từ V12.

---

## 3. Ba chỗ v2 đụng thiết kế v1

### 3.1. Phí xe và điện, nước, internet vào hóa đơn thế nào
- `uq_invoice_period_household` (V9): mỗi hộ một hóa đơn mỗi kỳ. D26: mỗi tháng một kỳ, chỉ kỳ tháng hiện tại, hóa đơn đã phát hành bất biến.
- `calculation_method` chỉ nhận `AREA`, `PER_HOUSEHOLD` (CHECK ở V8 và hai bảng của V9). Phí theo số xe hoặc số tiền import cần giá trị mới.
- `uq_invoice_line_fee`: mỗi hóa đơn một dòng cho mỗi loại phí. Nhiều xe cùng loại phải gộp thành số lượng.
- Hệ quả: dữ liệu import đến **sau** khi kỳ đã phát hành thì không thêm được vào hóa đơn.
- **Đã chốt (D31):** phí xe và số tiền import vào bản xem trước của kỳ, trước khi trình. Không tạo loại hóa đơn mới.
- Nguồn ủng hộ (a): US-020 (phí dịch vụ hiện khi tạo danh sách của kỳ thu); Traceability US-035 (hóa đơn bóc tách phí quản lý, gửi xe, rác).
- Khi đổi CHECK: không DROP và ADD cùng tên trong một `ALTER` (lỗi 3822 trên MySQL 8.4, đã gặp ở V7).

### 3.2. Đối soát QR làm sai báo cáo tiền mặt
- `payment_receipts` không có cột phương thức thu.
- `CashReceiptsReportReadStore` đọc thẳng bảng này; D29 định nghĩa báo cáo tiền mặt là tổng mọi receipt `POSTED`.
- `recorded_by` bắt buộc là một user; D27 chỉ cho ACCOUNTANT ghi thu.
- Nếu QR ghi receipt qua đường hiện có, tiền chuyển khoản sẽ nằm trong "Tiền mặt theo ngày".
- **Đã chốt (D31, sửa D29):** cột `method` do server đặt (`CASH`, `QR_SIM`); báo cáo tiền mặt chỉ lấy `CASH` ở cả hai truy vấn; kế toán xác nhận là `recorded_by` và actor audit.

### 3.3. QR theo "tổng nợ" trong khi receipt gắn một hóa đơn
- PBI-014: tổng nợ 456.789đ sinh một QR đúng số tiền.
- D27: một receipt gắn đúng một hóa đơn; phần vượt thành credit, ACCOUNTANT phân bổ tay.
- Nợ nhiều kỳ thì một giao dịch QR phải tách thành nhiều receipt, hoặc QR chỉ cho từng hóa đơn.
- Nguồn không thống nhất: US-022 ("chọn một khoản phải nộp") và Traceability US-033 ("hóa đơn tháng 10") nói QR theo từng khoản; PBI-014 nói theo tổng nợ.
- **Đã chốt (D31):** mặc định QR theo tổng nợ, cho chọn một hóa đơn; kế toán xác nhận thì một transaction tạo mỗi hóa đơn một phiếu thu (giữ D27). Không lặp `receipt()` hiện có: fingerprint idempotency gồm `invoiceId`, nên cần lệnh mới.

---

## 4. Khoảng trống khác

- **VNeID:** `users` chỉ có `household_id`, không trỏ tới nhân khẩu. PBI-005 đòi đối chiếu CCCD rồi cấp quyền, nhưng một hộ có thể có nhiều account. `identity_number` không bắt buộc (D20). Liên kết tên account với nhân khẩu còn mở (SRS-TBD-02).
- **Phản ánh:** US-033 và EP-05 đòi hiển thị cả **người phụ trách**, không chỉ trạng thái. EP-05 còn để ngỏ thời hạn xử lý (SLA). Traceability US-050 đòi gửi **ẩn danh**.
- **Phí xe:** FE-036 và RAW-36 (wish list) nói **cư dân đăng ký** gửi xe; chưa nguồn nào chốt ai duyệt.
- **Biên lai:** Traceability US-036 đòi PDF **có chữ ký số**, trái với việc để ký số ngoài phạm vi (BRD 5.2). Traceability US-014 đòi biên lai riêng cho đóng góp quỹ.
- **Dễ dùng:** thanh toán tối đa ba lần chạm (Traceability US-045; REQUIREMENTS, mục tiêu Charter).
- **Nhắc nợ:** US-030 đòi số tiền, hạn nộp và **mã QR**, nên nhắc nợ phụ thuộc QR. Tần suất mâu thuẫn: RawLog RAW-39 và Traceability US-039 đòi nhắc tiếp đến khi trả đủ (US-039: quá hạn 5 ngày, 8 giờ sáng, mỗi ngày một tin); RAW-40 và FE-030 đòi không làm phiền.
- **Audit của việc chạy tự động:** audit không có người thực hiện (actor NULL) hiện chỉ cho bootstrap và dọn gói S12. Job nhắc nợ (V2-31) và callback ngân hàng mô phỏng (V2-21) cần quyết định mới về actor trước G1. Phần callback gộp vào Q2-05, phần job gộp vào Q2-10.
- **Báo hóa đơn mới:** As-Is (ASIS-06, 07) nêu việc soạn, in và phát thông báo thu tiền là điểm đau; RawLog RAW-17, 38 muốn tự gửi. WBS 3.2.1.1 **không** có việc này.
- **Thông báo:** Traceability US-040, 041 nêu cư dân được tắt tin cộng đồng, tin khẩn có đánh dấu ưu tiên.
- **Mượn dụng cụ:** US-037 ghi cần chốt cả mượn, **trả** và trùng giờ.
- **Quỹ:** không có sổ thu–chi. Ghi nhận khoản chi (FE-027, US-027) **không có dòng nào trong WBS**, nhưng báo cáo quỹ cần nó (Traceability US-044: số dư và hạng mục đã chi trong tháng). US-043 chỉ công khai báo cáo **đã được duyệt**. Không suy số quỹ từ tiền thu phí.
- **PBI-023 (Must):** có nhắc "khiếu nại"; v1 đã tạm bỏ (câu Q22 của wireframe guide, cần PO). Khi v2 có phản ánh, phải quyết gói cơ quan có thêm phần này không.
- **UI:** WBS chỉ có dòng UI riêng cho QR (3.1.1.3). UI cho các luồng còn lại không có dòng và giờ riêng, nhưng không có UI thì E2E và nghiệm thu không chạy được trên trình duyệt (NFR-006).

---

## 5. Việc v1 còn lại

| Việc | Hiện trạng đã kiểm | Task |
|---|---|---|
| S15 đóng gói | Nhánh `s15` đã merge (PR #47). VALIDATION: chưa chạy `-Pintegration`, chưa cài từ máy sạch. Cập nhật 15/12/2026: tick 08/12 theo Sơn; khối V2-R1 cùng ngày ghi `-Pintegration` đạt trên CI `fa17d47` và, theo lời Sơn, cài từ máy sạch đạt trên máy người khác (không lưu tên, máy, SHA) | V2-R1 |
| Đo 10.000 hồ sơ | Đã đo baseline trước v2 ngày 15/12/2026, đạt ≤3 giây (`tests/report/v2-r2-baseline.md`); chưa đo sau v2 | V2-R2 (xong), V2-70 |
| Restore MySQL thật, timer Linux | Chưa có kết quả; S13–S14 được Sơn chấp nhận 11/11 không kèm hai bằng chứng này | V2-R3 |
| Hồ sơ trạng thái lệch | Đã xử lý 07/12: S04 và S11-UI được tick theo xác nhận của Sơn, giới hạn ghi trong `sprint-1/TASKS.md`. Cập nhật 15/12/2026: đã rà các dòng trạng thái v1 còn lại | V2-R4 |
| Lỗi mở, UI chưa kiểm | BUG-001 đến 003 (Minor, trên `59dfdc9`, chưa chạy lại); S06 UI, S09 UI→API, S10 UI 360px | V2-R5 |
| Race đổi mật khẩu | Ghi ở S03 "Lỗi còn lại" | V2-R6 |
| Diagram v1 trái code | Xem mục 5.1 | V2-R7 |

### 5.1. Diagram trái code: đã sửa bản `.md` ngày 07/12/2026

Đã vẽ lại hoặc sửa trong `activity-diagram.md` và `sequence-diagram.md`, đối chiếu với `SecurityConfig`, controller và service:

- Thu tiền: một phiếu một hóa đơn, đường dẫn thật, `receipt_count` không giảm.
- Kỳ thu và đóng góp: `PENDING_APPROVAL`; ADMIN phát hành và mở đợt; xem trước là `GET`.
- Gói cơ quan: một lần duyệt, file XLSX, `content.xlsx`.
- Vai và audit: bỏ `LEADER`, chủ hộ duy nhất; 14 tên audit action không có trong code đã thay hoặc bỏ.
- Chuyển đi chỉ hủy đơn `PENDING`; đăng nhập sai trả 401; mở khóa, vô hiệu trả 204.

`.drawio`: đã sửa nhãn `sd-01`, `sd-03`, `sd-07`, `ad-03`. **Còn 8 file dán nhãn "LỖI THỜI", chưa vẽ lại:** `ad-02`, `ad-04`, `ad-05`, `ad-06`, `sd-04`, `sd-05`, `sd-06`, `sd-08` (V2-R7). `STRUCTURE.md` và BRD mục 6 đã sửa. Chưa đối chiếu lại sơ đồ deployment; chưa render thử mermaid và draw.io. Mọi diagram chỉ mô tả v1.

Cập nhật 15/12/2026 (V2-R7): 8 file đã vẽ lại và gỡ nhãn; sửa thêm nhãn lệch ở `ad-01`, `sd-01`, `sd-02`, `sd-03`, `sd-07` và phần idempotency/chữ ký hàm trong mermaid `SD-05`, `SD-06`. Kiểm lại: `tests/diagrams/check_drawio.py`. Sơ đồ deployment và use case chưa đối chiếu; mọi diagram vẫn chỉ mô tả v1.

---

## 6. Quyết định (V2-00)

Hội đồng AI đề xuất; nhóm và PO/giảng viên đồng ý ngày 07/12/2026 (theo Sơn báo lại). Mỗi mục vẫn xác nhận lại ở G1 của task liên quan. Q2-01 đã chốt ở D30.

### Tiền (D31)

| Mã | Quyết định | Lệch AC hoặc nguồn | Ai xác nhận |
|---|---|---|---|
| Q2-02 xe | Xe máy 70k, ô tô 1,2M mỗi xe mỗi tháng; xe điện tính như xe cùng loại, xe đạp không thu; giá lưu ở bảng đơn giá; hai loại phí, `calculation_method` mới `PER_VEHICLE`. ADMIN nhập và ngừng xe, cư dân chỉ xem xe hộ mình, ACCOUNTANT đọc. Chốt số xe lúc trình, không chia ngày. Không xóa cứng. Biển số không vào log, audit | FE-036, RAW-36 (cư dân đăng ký). Ghép giá với loại xe là suy đoán | PO, Quân |
| Q2-03 hóa đơn | Vào bản xem trước. Số xe hoặc import đổi sau khi trình thì chặn duyệt (D26). Thiếu đơn giá chỉ 409 khi có hộ cần loại phí đó. Phát hành sai, chưa có phiếu thu: hủy kỳ trong tháng, lập lại. Đã có phiếu thu: không sửa; tiền import thiếu hoặc thừa chỉnh vào file kỳ sau, phần không trừ được xử lý ngoài hệ thống; phí xe sai không truy thu | Không có luồng điều chỉnh | Quân, Tuấn, PO |
| Q2-04 import | ACCOUNTANT nhập CSV UTF-8 (mã hộ, kỳ, dịch vụ, số VND nguyên), tối đa 2 MB và 5.000 dòng. Một dòng lỗi bỏ cả file; chặn formula injection; lỗi chỉ nêu số dòng, mã lỗi; không lưu file gốc. Unique (kỳ, hộ, dịch vụ); nhập lại thay cả dịch vụ trước phát hành, sau đó 409. Số 0 hợp lệ, không tạo dòng phí. File thiếu hộ ACTIVE thì chặn trình; dịch vụ không có file phải đánh dấu "kỳ này không thu". Audit người nhập, số dòng | Không | Quân, Tuấn |
| Q2-05 phương thức | Cột `method` do server đặt (`CASH` mặc định, `QR_SIM`). Cư dân chỉ tạo, hủy yêu cầu. ACCOUNTANT xác nhận hoặc từ chối kèm lý do; là `recorded_by` và actor; ngày thu là ngày xác nhận; RESIDENT xác nhận bị 403. Không callback. Báo cáo thu theo kỳ vẫn tính `QR_SIM`; lịch sử hiện phương thức | Đối soát không tự động (WBS 3.1.1.2). Sửa D27, D29 | Quân, Tuấn, PO |
| Q2-06 QR | Mặc định tổng nợ mọi hóa đơn `ISSUED`, cho chọn một hóa đơn. Yêu cầu lưu danh sách (hóa đơn, số tiền); STK giả, mã hộ; payload không theo chuẩn ngân hàng, ghi "MÔ PHỎNG". Hộ còn số dư thừa thì 409 tới khi kế toán bù trừ. Mỗi hộ một yêu cầu `PENDING` (ràng buộc DB), hết hạn 24 giờ, yêu cầu mới hủy cũ. Xác nhận: khóa các kỳ theo id rồi khóa hộ, đọc lại nợ; nợ đã đổi thì `STALE`, 409. Một transaction, mỗi hóa đơn một phiếu thu cùng mã yêu cầu; một UUID idempotency. Không trả thiếu, thừa. Hủy phiếu theo luồng void hiện có | "VietQR chuẩn", "đúng STK" chỉ đạt ở mức mô phỏng | Quân, PO/giảng viên |

### Biên lai, thông báo, phản ánh (D32)

| Mã | Quyết định | Lệch AC hoặc nguồn | Ai xác nhận |
|---|---|---|---|
| Q2-07 biên lai | Trang in, lưu PDF bằng trình duyệt, không thêm thư viện. Mỗi phiếu `POSTED`, cả tiền mặt; cư dân chỉ hộ mình, ACCOUNTANT mọi hộ; `VOIDED` bị từ chối. Ghi "không phải hóa đơn thuế, không chữ ký số", thêm "MÔ PHỎNG" nếu là QR | Traceability US-036, US-014; không tải file trực tiếp | Giảng viên, Kiệt |
| Q2-08 ví | Một màn tĩnh có nhãn mô phỏng, không lưu gì, không nút trả | FE-023 chỉ minh họa | Kiệt |
| Q2-09 thông báo | Trong app; đích tất cả, một hộ hoặc một account. ADMIN gửi, đánh dấu khẩn, thu hồi (ẩn, có audit); không sửa, không tắt loại tin. Gửi lại cùng UUID không nhân đôi. Ẩn sau 12 tháng. Không tự báo hóa đơn mới | PBI-016 "push": chỉ demo web trên điện thoại; US-040, 041; RAW-17, 38 | PO/giảng viên |
| Q2-10 nhắc nợ | Quét 08:00 giờ Việt Nam; bắt đầu khi quá hạn 5 ngày, lặp mỗi 30 ngày, cả hai cấu hình được (tối thiểu 7). Một tin mỗi hộ: số nợ, hạn, nút mở QR; unique (hộ, ngày gửi). Số dư thừa đủ trả thì không nhắc; thiếu thì ghi cả hai số, không kèm nút QR. Dòng tin là dấu vết, **không** ghi `audit_log` | US-039 (mỗi ngày); US-030 (QR trong tin); `AGENTS.md` về audit | Tuấn, PO |
| Q2-11 phản ánh | Mới → Đang xử lý → Đã hoàn thành, sai bước 409. Người phụ trách là ô chữ, bắt buộc khi nhận. Đổi trạng thái tạo thông báo cho người gửi cùng transaction. Không SLA, không ẩn danh. Tối đa 3 ảnh JPEG/PNG, 5 MB, 20 megapixel, mã hóa lại để bỏ EXIF, lưu BLOB trong MySQL. Chỉ người gửi và ADMIN xem; kiểm quyền mỗi lần tải; `nosniff`, `no-store`; không lưu tên file gốc; chữ tự do không vào log, audit. ADMIN dọn ảnh sau 90 ngày, mô tả sau 12 tháng kể từ khi hoàn thành. PBI-023: hỏi PO trước 18/12; nếu bắt buộc, gói chỉ thêm số lượng theo trạng thái | US-050; PBI-023 thiếu khiếu nại; SLA còn ngỏ | Kiệt, PO |

### Hoãn (D33, sửa phạm vi D30)

| Mã | Quyết định | Nếu sau này mở lại thì làm theo | Ai xác nhận |
|---|---|---|---|
| Q2-12 khách (PBI-009) | Bỏ hoãn (D49); đã chốt ở D50 (V2-40) với quy tắc đầy đủ, khác đề xuất bên dưới ở giờ đến, trần 10 khách mỗi hộ mỗi ngày và ẩn dữ liệu quá 30 ngày kể từ giờ khách đến | Cư dân khai tên, giờ, biển số tùy chọn; không CCCD; hộ đó và ADMIN xem; dọn sau 30 ngày | Kiệt, nhóm, giảng viên |
| Q2-13 dụng cụ (PBI-019) | Bỏ hoãn (D49); đã chốt ở D51 (V2-41), đề xuất bên dưới được giữ và bổ sung | ADMIN quản danh mục; ca một giờ; unique (món, ca); hộ hủy trước giờ; ADMIN ghi trả; không phí | Kiệt, nhóm, giảng viên |
| Q2-14 VNeID (PBI-005) | Hoãn | ADMIN nối account với nhân khẩu; dữ liệu giả; không khớp đúng một account `ACTIVE` thì từ chối; đổi session ID; CCCD không vào log, URL, response | Sơn, nhóm, giảng viên |
| Q2-15 quỹ | Đã chốt ở D52: thêm task sổ thu chi V2-52 (ngoài WBS), rồi V2-51 | Kế toán ghi, ADMIN duyệt, công bố theo tháng | Sơn (quyết thay nhóm); PO/giảng viên chưa xác nhận |

### Kỹ thuật (D34)

| Mã | Quyết định | Ai xác nhận |
|---|---|---|
| Q2-16 đo | Máy demo, 10.000 hồ sơ giả, một người dùng, 30 lần sau warm-up; p95 và max ≤3 giây; ghi cấu hình, phân trang, EXPLAIN. Không tuyên bố tải đồng thời | Tuấn |
| Q2-17 race | Sửa: thêm phiên bản mật khẩu, session lệch phiên bản bị từ chối; có test đua | Sơn, Tuấn |

---

## 7. Thứ tự và mốc (đề xuất)

| Mốc | Việc |
|---|---|
| 11/12 | Nhóm và PO/giảng viên trả lời [CONFIRM.md](CONFIRM.md). Im lặng không phải chấp thuận |
| 18/12 | Mục tiêu đóng S15 (chưa ai cam kết); V2-R2 đến R4; xong hợp đồng V2-09, V2-20; hỏi xong PBI-023 |
| 05/01 | V2-10 chưa merge thì Sơn nhận thêm V2-20 |
| 15/01 | Xong thông báo (V2-30). Nếu xác nhận QR nhiều hóa đơn chưa qua test đua: lùi về từng hóa đơn, ghi PBI-014 không đạt, xin PO chấp nhận |
| 22/01 | Xong phản ánh (V2-32, 33). QR chưa xong thì nhắc nợ không có nút QR, ghi lệch US-030 |
| **29/01** | **Đóng băng tính năng** |
| 01/02–05/02 | Sửa lỗi, hồi quy v1 |
| 12/02–19/02 | V2-70, V2-71: E2E, hiệu năng, nghiệm thu |

- Code task phụ thuộc v1 vẫn chờ S15 (D30).
- UI nằm trong định nghĩa "xong" của từng luồng, không dồn cuối kỳ.
- Test quá hạn dùng `Clock` giả; demo dùng dữ liệu giả. Số migration gán ở G1.

---

## 8. Definition of Done (đề xuất)

- Hợp đồng được duyệt ở G1, có "Checklist QA".
- Endpoint mới: test 401, 403, chéo hộ khi liên quan.
- Thao tác ghi: audit cùng transaction, không PII.
- Tiền: `BigDecimal`, test trùng, đua, rollback. Báo cáo v1 vẫn ra đúng số sau thay đổi.
- Migration từ V12, không sửa V1–V11, chạy trên MySQL 8.4.
- Kênh ngoài gắn nhãn mô phỏng trong API và UI.
- Thêm FR của v2 vào `docs/SRS.md`; cập nhật ca trong `tests/`; vẽ bổ sung use case, sequence, class cho phần v2 (diagram hiện chỉ có v1).
- Tick chỉ khi có bằng chứng (lệnh, kết quả, SHA).

---

## 9. Nguồn lực và lịch

| Người | Giờ WBS |
|---|---|
| Sơn | 26 |
| Kiệt | 24 |
| Tuấn | 22 |
| Quân | 18 |
| **Tổng** | **90** |

**Nút cổ chai là Quân:** WBS cho Quân 6 giờ ở 3.1.1.1 và 6 giờ ở 3.1.1.2, nhưng đang đứng tên V2-09, 10, 11, 20, 21, 22 (hai task L), và QR tổng nợ làm tăng việc. Đã chốt: Quân giữ V2-09, 10, 20, 21; Sơn nhận V2-11 và API biên lai; Kiệt làm trang in; Tuấn viết ca test tiền sớm. Hoãn 3.2.1.3 và 3.3.1.1 giải phóng Sơn 8, Tuấn 8, Kiệt 6, Quân chỉ 2 giờ.

Giả định của Sprint 1 (4,4 giờ kỹ thuật mỗi người mỗi tuần) cho khoảng 170 giờ từ 14/12 đến 19/02. Con số này chưa trừ thi, nghỉ, Tết (quanh 06/02/2027, trùng đoạn cuối lịch), việc v1 còn lại, UI không có trong WBS (V2-60) và các việc phát sinh ở mục 3. Chưa ai xác nhận. 3.2.1.3 chỉ có năm ngày (01–05/02) sát Tết.

---

## 10. Rủi ro

| Rủi ro | Giảm thiểu | Người giữ |
|---|---|---|
| Phí mới làm sai tổng hóa đơn hoặc báo cáo v1 | V2-09 chốt trước; chạy lại test S07–S11 | Quân, Tuấn |
| QR ghi thu trùng hoặc lẫn tiền mặt | Idempotency theo mã giao dịch; cột phương thức; test báo cáo | Quân |
| Ảnh và CCCD làm lộ PII | Kiểm loại và cỡ tệp theo nội dung, kiểm quyền khi tải, không log | Sơn |
| Mô phỏng bị hiểu là thật | Nhãn mô phỏng, ca QA riêng | Tuấn |
| Thiếu giờ trước Tết | Làm Must trước, cắt Could | Kiệt (tổng hợp) |
| Migration song song trùng số | Gán số ở G1, merge tuần tự | Sơn |
| QR hoặc nhắc nợ đòi tiền hộ đang có số dư | Chặn QR, đổi nội dung nhắc (Q2-06, Q2-10) | Quân |
| Hóa đơn sai sau phiếu thu đầu tiên không sửa được | Xem trước liệt kê hộ thiếu dữ liệu; giới hạn đã ghi ở Q2-03 | Quân, Tuấn |
| PO/giảng viên bác việc hoãn hoặc AC lệch | Gửi CONFIRM.md sớm; phương án làm ghi sẵn ở D33 | Sơn |

---

## 11. Ngoài kế hoạch này

`Checklist SE092025I.xlsx` ở thư mục gốc liệt kê sản phẩm môn học (test plan, UML, design pattern, báo cáo kiểm thử, deploy…). Bản gốc ghi tên người không thuộc nhóm này, có vẻ là mẫu. Các đầu mục đó **chưa** được xếp thành task ở đây vì không thuộc WBS 3.x. Bản đối chiếu cũ: `outputs/checklist-20261112-recheck/`.

## 12. Nguồn đã dùng và chưa dùng

- **Đọc đủ:** Epics, Features, UserStory, VisionScenario, RawLog, Traceability, Client wish list, As-Is, NFR; SOURCE_REVIEW, SRS, BRD, ARCHITECTURE, STRUCTURE, BACKUP_RESTORE; ba file `.md` của activity, sequence, deployment; ảnh use case (9) và class diagram.
- **Đọc phần liên quan:** ProductBacklog (AC của PBI v2 và PBI-023), WBS_EXECUTION và DEPENDENCIES (dòng 3.x), REQUIREMENTS, DECISIONS, sprint-1 PLAN và TASKS, VALIDATION, `tests/report/`, migration V8–V10.
- **Chỉ tìm theo từ khóa:** wireframe guide, các file `.drawio`.
- **Chưa đọc:** `CONTRIBUTING.md`.
- Traceability và RawLog dùng bộ mã US, FE khác bộ Features/UserStory. `SOURCE_REVIEW` không coi chúng là hợp đồng: ở đây chỉ dẫn để nêu mâu thuẫn.
- Lượt này không chạy test hay ứng dụng.
- Mục 6, 7, 9 lấy từ hội đồng AI (5 cố vấn, 5 bình duyệt, 1 chủ tọa) ngày 07/12/2026; đã kiểm lại các điểm về WBS, backlog và code mà quyết định dựa vào.
