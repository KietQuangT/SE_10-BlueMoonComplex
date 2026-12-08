# Checklist Sprint 2 (v2)

Ngày lập: 07/12/2026. Trạng thái: **đã duyệt phạm vi (V2-00).** Chỉ tick khi có bằng chứng theo mẫu cuối file. Bối cảnh và câu hỏi Q2-xx: [PLAN.md](PLAN.md).

- Q2-01 đã chốt (D30): v2 mở; code task phụ thuộc v1 chờ S15 đóng (V2-R1).
- Q2-02 đến Q2-17 đã chốt (PLAN mục 6, D31–D34; [CONFIRM.md](CONFIRM.md)); G1 của mỗi task phải xác nhận lại câu Q của nó.
- Câu Q2-xx ghi ở cột điều kiện phải có trả lời trước G1 của task đó.
- Người phụ trách lấy theo WBS; vẫn hỏi người nhận ở G1.
- S/M/L là độ phức tạp, không phải giờ.
- "AC chung": test 401, 403, chéo hộ khi liên quan; audit cùng transaction; không PII trong log và audit; thêm FR vào SRS.

## A. Mở sprint và việc v1 còn lại

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☑ | V2-00 | S | Sơn + nhóm | Xác nhận phạm vi và Q2-01 đến Q2-17 | Không | [CONFIRM.md](CONFIRM.md) có trả lời bằng văn bản của nhóm và PO/giảng viên; D31–D34 cập nhật trạng thái; `AGENTS.md:10` cập nhật |
| ☐ | V2-R1 | S | Cả nhóm; Kiệt | Đóng S15 | S14 ☑ | `-Pintegration` trên MySQL 8.4 cô lập đạt; cài từ máy sạch; lỗi còn lại có PO chấp nhận |
| ☐ | V2-R2 | M | Tuấn | Baseline NFR-004 trước khi thêm schema v2 | Q2-16 | 10.000 hồ sơ giả; tra cứu cư dân và danh sách khoản thu; ghi máy, cấu hình, query, EXPLAIN, p95, max |
| ☐ | V2-R3 | M | Tuấn; Sơn | Bằng chứng S13 còn thiếu | Host Linux | Restore vào schema cô lập trên MySQL 8.4 đạt; timer chạy đúng lịch; DB gốc không đổi |
| ☐ | V2-R4 | S | Sơn | Sửa hồ sơ trạng thái v1 (chỉ tài liệu) | Không | S04 và S11-UI đã tick 07/12; còn rà các dòng trạng thái v1 khác và ghi bằng chứng |
| ☐ | V2-R5 | M | Tuấn | Chạy lại lỗi mở và UI chưa kiểm | V2-R1 | Chạy lại ca của BUG-001 đến 003 trên `main` hiện tại; kiểm S06 UI, S09 UI→API, S10 UI 360px; ghi VALIDATION |
| ☐ | V2-R6 | M | Sơn | Đóng race đổi mật khẩu và đăng nhập đồng thời | Q2-17 | Phiên bản mật khẩu: session lệch phiên bản bị từ chối; test đua với đăng nhập đồng thời; migration |
| ☐ | V2-R7 | S | Sơn | Vẽ lại 8 file `.drawio` đã dán nhãn lỗi thời (bản `.md` đã sửa 07/12) | Không | 8 file ở PLAN 5.1 khớp bản `.md`; gỡ nhãn; mở được bằng draw.io; mermaid render được |

## B. Phí và thanh toán (WBS 3.1)

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☑ | V2-09 | S | Quân; Sơn | Hợp đồng chung: phí xe và phí import vào hóa đơn. Không code | Q2-02, 03, 04 | Chốt mô hình xe và import, `PER_VEHICLE`, kiểm thay đổi trước duyệt (D26), xử lý sai sau phát hành (Q2-03), tác động S10 và S11; Sơn duyệt |
| ☐ | V2-10 | L | Quân | 3.1.1.1: danh sách phương tiện theo hộ và phí xe | V2-09 | ADMIN nhập, ngừng xe; cư dân chỉ xem xe hộ mình; 70.000 và 1.200.000 đúng loại; nhiều xe gộp số lượng; chốt lúc trình; hóa đơn đã phát hành không đổi; biển số không vào log, audit; AC chung |
| ☐ | V2-11 | M | Sơn; Tuấn kiểm | 3.1.1.1: import Điện, Nước, Internet | V2-09; Q2-04 | Theo Q2-04: lỗi một dòng bỏ cả file; nhập lại không nhân đôi; sau phát hành 409; thiếu hộ ACTIVE thì chặn trình; số 0 không tạo dòng; chặn formula injection; lỗi không lặp nội dung ô; AC chung |
| ☐ | V2-20 | M | Quân | 3.1.1.2, PBI-014: yêu cầu thanh toán và QR mô phỏng | Q2-06; S09 ☑ | Tổng nợ 456.789đ cho QR đúng số, mã hộ, STK giả, nhãn mô phỏng; chọn được một hóa đơn; số tiền server tính; hộ có số dư thừa 409; một yêu cầu `PENDING` mỗi hộ; hết hạn 24 giờ; chỉ hộ mình |
| ☐ | V2-21 | L | Quân; Tuấn test | 3.1.1.2: kế toán xác nhận hoặc từ chối, gạch nợ | V2-20; Q2-05, 06 | Mỗi hóa đơn một phiếu thu trong một transaction; RESIDENT xác nhận 403; gửi lặp, đồng thời không trừ nợ hai lần; nợ đã đổi thì `STALE`; test deadlock khi thu tiền mặt xen giữa; báo cáo tiền mặt không gồm `QR_SIM`, báo cáo thu theo kỳ có; AC chung |
| ☐ | V2-22 | S | Sơn (API); Kiệt (trang in) | 3.1.1.2: biên lai in được | V2-21; Q2-07 | Trang in đúng hộ, số tiền, ngày, mã; lưu PDF bằng trình duyệt, tiếng Việt đúng; chéo hộ bị từ chối; `VOIDED` bị từ chối; nhãn không phải hóa đơn thuế |
| ☐ | V2-23 | M | Kiệt | 3.1.1.3: UI QR, màn ví mô phỏng, biên lai | V2-22; Q2-08; Sơn yêu cầu UI | Ghép backend thật; số tiền, mã hộ đúng; thanh toán tối đa ba lần chạm; màn ví tĩnh; trạng thái chờ xác nhận rõ ràng; thử lỗi; PR frontend riêng |

## C. Thông báo, phản ánh, tiện ích (WBS 3.2)

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☐ | V2-30 | M | Sơn | 3.2.1.1, PBI-016: thông báo khẩn, chung và theo hộ | Q2-09 | ADMIN gửi cho tất cả, hộ hoặc account; đánh dấu khẩn; thu hồi có audit; cư dân chỉ thấy tin của mình; gửi lại cùng UUID không nhân đôi; demo trên điện thoại thật; AC chung |
| ☐ | V2-31 | M | Sơn | 3.2.1.1, PBI-020: job nhắc nợ kèm QR | V2-30, V2-20; Q2-10 | Quá hạn 5 ngày, lặp 30 ngày, cấu hình được (tối thiểu 7); số nợ, hạn, nút QR (US-030); xét số dư thừa; chạy trùng hoặc nhiều instance không gửi đôi; trả xong không nhắc; test bằng `Clock` giả |
| ☐ | V2-32 | L | Kiệt | 3.2.1.2, PBI-017: gửi phản ánh kèm ảnh | Q2-11; S05 ☑ | ADMIN nhận phản ánh kèm tối đa 3 ảnh; từ chối sai loại hoặc quá cỡ theo nội dung; bỏ EXIF; chỉ người gửi và ADMIN xem; ảnh có trong backup và restore; dọn theo hạn giữ; chữ tự do không vào log, audit; AC chung |
| ☐ | V2-33 | M | Kiệt | 3.2.1.2, PBI-018: tiến độ và người phụ trách | V2-32, V2-30 | Mới → Đang xử lý → Đã hoàn thành, sai bước 409; có người phụ trách (US-033); đổi trạng thái tạo thông báo cùng transaction; AC chung |
| ☐ | V2-40 | S | Kiệt | **Đã hoãn (D33).** 3.2.1.3, PBI-009: đăng ký khách thăm | Q2-12; S05 ☑ | Lưu đúng hộ, thời gian, biển số; từ chối dữ liệu sai; người được cấp quyền xem được; trường thu thập đúng theo Q2-12; AC chung |
| ☐ | V2-41 | M | Kiệt | **Đã hoãn (D33).** 3.2.1.3, PBI-019: đặt, hủy, trả dụng cụ | Q2-13 | Hai đơn trùng khung giờ: chỉ một thành công (test đua); hủy đúng quyền; ghi nhận trả; AC chung |

## D. Định danh, quỹ, UI, nghiệm thu (WBS 3.3)

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☐ | V2-50 | L | Sơn | **Đã hoãn (D33).** 3.3.1.1, PBI-005: đăng nhập VNeID mô phỏng | Q2-14 | Thành công và thất bại bằng dữ liệu giả; đổi session ID; account `INACTIVE` hoặc bị khóa không vào được; không xác định được đúng một account thì từ chối; CCCD không có trong log, URL, response |
| ☐ | V2-51 | M | Sơn; Quân | **Đã hoãn (D33).** 3.3.1.1: công khai quỹ bảo trì | Q2-15; sổ ghi khoản chi chưa có task nào. **Đang bị chặn** | Số dư đầu + thu − chi = cuối; chỉ báo cáo đã duyệt được công khai; không suy từ tiền thu phí |
| ☐ | V2-60 | L | Kiệt | UI còn lại: phí xe/import, thông báo, phản ánh. Làm cùng từng luồng, không dồn cuối kỳ | Backend tương ứng; Sơn yêu cầu UI; xong trước 29/01 | Chạy với backend thật; theo quyền server; dùng được trên điện thoại (NFR-006); PR frontend riêng |
| ☐ | V2-70 | M | Tuấn | 3.3.1.2: đo hiệu năng sau v2 | V2-R2; các task trong phạm vi đã xong | Cùng cấu hình V2-R2; ≤3 giây với 10.000 hồ sơ; ghi máy, kịch bản, kết quả |
| ☐ | V2-71 | L | Tuấn; cả nhóm | 3.3.1.2: E2E, hồi quy v1, nghiệm thu | V2-70, V2-R1 | E2E trên backend thật: phí → nhắc nợ → QR → kế toán xác nhận → biên lai; phản ánh đến hoàn thành; quyền và chéo hộ; hồi quy v1; gói local; biên bản; lỗi còn lại PO chấp nhận |

## Checklist

- [x] V2-00 — Phạm vi và quyết định
- [ ] V2-R1 — Đóng S15
- [ ] V2-R2 — Baseline 10.000 hồ sơ
- [ ] V2-R3 — Restore thật và timer
- [ ] V2-R4 — Hồ sơ trạng thái v1
- [ ] V2-R5 — Lỗi mở và UI chưa kiểm
- [ ] V2-R6 — Race đổi mật khẩu
- [ ] V2-R7 — Vẽ lại draw.io lỗi thời
- [x] V2-09 — Hợp đồng phí mới
- [ ] V2-10 — Phương tiện và phí xe
- [ ] V2-11 — Import điện, nước, internet
- [ ] V2-20 — QR động
- [ ] V2-21 — Đối soát mô phỏng
- [ ] V2-22 — Biên lai PDF
- [ ] V2-23 — UI QR và biên lai
- [ ] V2-30 — Thông báo khẩn
- [ ] V2-31 — Nhắc nợ
- [ ] V2-32 — Phản ánh kèm ảnh
- [ ] V2-33 — Tiến độ phản ánh
- [ ] V2-40 — Khách thăm (hoãn, D33)
- [ ] V2-41 — Mượn dụng cụ (hoãn, D33)
- [ ] V2-50 — VNeID mô phỏng (hoãn, D33)
- [ ] V2-51 — Quỹ bảo trì (hoãn, D33)
- [ ] V2-60 — UI còn lại
- [ ] V2-70 — Hiệu năng
- [ ] V2-71 — E2E và nghiệm thu

## Bằng chứng task

```text
Task: V2-00 — Xác nhận phạm vi và Q2-01 đến Q2-17
Commit/PR: chưa commit (cây làm việc trên 154799e)
AC: CONFIRM.md ghi kết quả; D31–D34 cập nhật; AGENTS.md thêm phạm vi v2
Xác nhận quyết định: lời Sơn ngày 07/12/2026 (nhóm và PO/giảng viên đồng ý, gồm cả PLAN mục 6)
Chưa kiểm, lỗi còn lại: không lưu văn bản trả lời của từng người; PBI-023 còn hỏi PO trước 18/12
Kết luận: tick theo lời Sơn
```

```text
Task: <mã> (WBS <mã>) — <tên>
Commit/PR: <SHA; nhánh; PR>
Lệnh và kết quả: <lệnh; số test; BUILD>
AC: <từng AC: đạt/không đạt, bằng chứng>
QA: <PASS/FAIL/BLOCKED; SHA>
Người nhận đầu ra: <ai, cái gì>
Xác nhận quyết định: <văn bản hoặc "lời Sơn">
Chưa kiểm, lỗi còn lại: <liệt kê>
Kết luận: <tick hay chưa, lý do>
```

```text
Task: V2-09 (WBS 3.1) — Hợp đồng chung: phí xe và phí import vào hóa đơn
Commit/PR: nhánh docs/v2-09-hop-dong-phi (nền 04ed979)
Lệnh và kết quả: QA-01 grep từ khóa hợp đồng: có đủ 4 (13 dòng); QA-02 D35 trong DECISIONS: có; QA-03 git diff 04ed979 -- backend frontend scripts: 0 file
AC: mô hình xe và import, PER_VEHICLE, kiểm thay đổi trước duyệt, xử lý sai sau phát hành, tác động S10/S11: đạt (hợp đồng mục 2–6, ngoài repo); Sơn duyệt: đạt
QA: PASS 3 ca tài liệu (coordinator chạy, không có worker QA); QA-04 đến QA-30 thuộc V2-10, V2-11
Người nhận đầu ra: Quân (V2-10), Sơn (V2-11)
Xác nhận quyết định: lời Sơn ngày 08/12/2026 (D35); Quân đồng ý nhận theo lời Sơn
Chưa kiểm, lỗi còn lại: chưa có văn bản của Quân/Tuấn/Kiệt/PO cho H-01 đến H-15; nhận định về hành vi code suy từ đọc mã, coordinator chỉ kiểm lại FeeCalculator, FeeCalculationService, BillingSnapshotStore, V8; SRS chưa thêm FR; code V2-10/11 chờ V2-R1
Kết luận: tick
```
