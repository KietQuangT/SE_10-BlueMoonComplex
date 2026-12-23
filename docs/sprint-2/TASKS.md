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
| ☑ | V2-R1 | S | Cả nhóm; Kiệt | Đóng S15 | S14 ☑ | `-Pintegration` trên MySQL 8.4 cô lập đạt; cài từ máy sạch; lỗi còn lại có PO chấp nhận |
| ☑ | V2-R2 | M | Tuấn | Baseline NFR-004 trước khi thêm schema v2 | Q2-16 | 10.000 hồ sơ giả; tra cứu cư dân và danh sách khoản thu; ghi máy, cấu hình, query, EXPLAIN, p95, max |
| ☑ | V2-R3 | M | Tuấn; Sơn | Bằng chứng S13 còn thiếu | Host Linux | Restore vào schema cô lập trên MySQL 8.4 đạt; timer chạy đúng lịch; DB gốc không đổi |
| ☑ | V2-R4 | S | Sơn | Sửa hồ sơ trạng thái v1 (chỉ tài liệu) | Không | S04 và S11-UI đã tick 07/12; còn rà các dòng trạng thái v1 khác và ghi bằng chứng |
| ☑ | V2-R5 | M | Tuấn | Chạy lại lỗi mở và UI chưa kiểm | V2-R1 | Chạy lại ca của BUG-001 đến 003 trên `main` hiện tại; kiểm S06 UI, S09 UI→API, S10 UI 360px; ghi VALIDATION |
| ☑ | V2-R6 | M | Sơn | Đóng race đổi mật khẩu và đăng nhập đồng thời | Q2-17 | Phiên bản mật khẩu: session lệch phiên bản bị từ chối; test đua với đăng nhập đồng thời; migration |
| ☑ | V2-R7 | S | Sơn | Vẽ lại 8 file `.drawio` đã dán nhãn lỗi thời (bản `.md` đã sửa 07/12) | Không | 8 file ở PLAN 5.1 khớp bản `.md`; gỡ nhãn; mở được bằng draw.io; mermaid render được |

## B. Phí và thanh toán (WBS 3.1)

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☑ | V2-09 | S | Quân; Sơn | Hợp đồng chung: phí xe và phí import vào hóa đơn. Không code | Q2-02, 03, 04 | Chốt mô hình xe và import, `PER_VEHICLE`, kiểm thay đổi trước duyệt (D26), xử lý sai sau phát hành (Q2-03), tác động S10 và S11; Sơn duyệt |
| ☑ | V2-10 | L | Quân | 3.1.1.1: danh sách phương tiện theo hộ và phí xe | V2-09 | ADMIN nhập, ngừng xe; cư dân chỉ xem xe hộ mình; 70.000 và 1.200.000 đúng loại; nhiều xe gộp số lượng; chốt lúc trình; hóa đơn đã phát hành không đổi; biển số không vào log, audit; AC chung |
| ☑ | V2-11 | M | Sơn; Tuấn kiểm | 3.1.1.1: import Điện, Nước, Internet | V2-09; Q2-04 | Theo Q2-04: lỗi một dòng bỏ cả file; nhập lại không nhân đôi; sau phát hành 409; thiếu hộ ACTIVE thì chặn trình; số 0 không tạo dòng; chặn formula injection; lỗi không lặp nội dung ô; AC chung |
| ☑ | V2-12 | L | Sơn | Loại phí kế toán tự tạo và chọn hộ chịu phí theo kỳ, có lý do (D46); gồm UI | V2-10, V2-11; UI V2-60 lượt 1 | Ba cách tính; bỏ hộ có lý do, chỉ kỳ đó; ADMIN thấy trước khi duyệt; hộ bị loại không có dòng hóa đơn; phí quản lý, rác, xe bắt buộc; chạy với backend thật |
| ☑ | V2-20 | M | Quân | 3.1.1.2, PBI-014: yêu cầu thanh toán và QR mô phỏng | Q2-06; S09 ☑ | Tổng nợ 456.789đ cho QR đúng số, mã hộ, STK giả, nhãn mô phỏng; chọn được một hóa đơn; số tiền server tính; hộ có số dư thừa 409; một yêu cầu `PENDING` mỗi hộ; hết hạn 24 giờ; chỉ hộ mình |
| ☑ | V2-21 | L | Quân; Tuấn test | 3.1.1.2: kế toán xác nhận hoặc từ chối, gạch nợ | V2-20; Q2-05, 06 | Mỗi hóa đơn một phiếu thu trong một transaction; RESIDENT xác nhận 403; gửi lặp, đồng thời không trừ nợ hai lần; nợ đã đổi thì `STALE`; test deadlock khi thu tiền mặt xen giữa; báo cáo tiền mặt không gồm `QR_SIM`, báo cáo thu theo kỳ có; AC chung |
| ☑ | V2-22 | S | Sơn (API); Kiệt (trang in) | 3.1.1.2: biên lai in được | V2-21; Q2-07 | Trang in đúng hộ, số tiền, ngày, mã; lưu PDF bằng trình duyệt, tiếng Việt đúng; chéo hộ bị từ chối; `VOIDED` bị từ chối; nhãn không phải hóa đơn thuế |
| ☑ | V2-23 | M | Kiệt | 3.1.1.3: UI QR, màn ví mô phỏng, biên lai, màn kế toán xác nhận hoặc từ chối yêu cầu QR (V2-21) | V2-21, V2-22; Q2-08; Sơn yêu cầu UI | Ghép backend thật; số tiền, mã hộ đúng; thanh toán tối đa ba lần chạm; màn ví tĩnh; trạng thái chờ xác nhận rõ ràng; kế toán xem yêu cầu `PENDING`, xác nhận hoặc từ chối, ADMIN chỉ xem, nợ đã đổi (`STALE`) báo rõ; thử lỗi; PR frontend riêng |

## C. Thông báo, phản ánh, tiện ích (WBS 3.2)

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☑ | V2-30 | M | Sơn | 3.2.1.1, PBI-016: thông báo khẩn, chung và theo hộ | Q2-09 | ADMIN gửi cho tất cả, hộ hoặc account; đánh dấu khẩn; thu hồi có audit; cư dân chỉ thấy tin của mình; gửi lại cùng UUID không nhân đôi; demo trên điện thoại thật; AC chung |
| ☑ | V2-31 | M | Sơn | 3.2.1.1, PBI-020: job nhắc nợ kèm QR | V2-30, V2-20; Q2-10 | Quá hạn 5 ngày, lặp 30 ngày, cấu hình được (tối thiểu 7); số nợ, hạn, nút QR (US-030); xét số dư thừa; chạy trùng hoặc nhiều instance không gửi đôi; trả xong không nhắc; test bằng `Clock` giả |
| ☑ | V2-32 | L | Kiệt | 3.2.1.2, PBI-017: gửi phản ánh kèm ảnh | Q2-11; S05 ☑ | ADMIN nhận phản ánh kèm tối đa 3 ảnh; từ chối sai loại hoặc quá cỡ theo nội dung; bỏ EXIF; chỉ người gửi và ADMIN xem; ảnh có trong backup và restore; dọn theo hạn giữ; chữ tự do không vào log, audit; AC chung |
| ☑ | V2-33 | M | Kiệt | 3.2.1.2, PBI-018: tiến độ và người phụ trách | V2-32, V2-30 | Mới → Đang xử lý → Đã hoàn thành, sai bước 409; có người phụ trách (US-033); đổi trạng thái tạo thông báo cùng transaction; AC chung |
| ☑ | V2-40 | S | Kiệt | 3.2.1.3, PBI-009: đăng ký khách thăm | Q2-12; S05 ☑ | Lưu đúng hộ, thời gian, biển số; từ chối dữ liệu sai; người được cấp quyền xem được; trường thu thập đúng theo Q2-12; AC chung |
| ☑ | V2-41 | M | Kiệt | 3.2.1.3, PBI-019: đặt, hủy, trả dụng cụ | Q2-13 | Hai đơn trùng khung giờ: chỉ một thành công (test đua); hủy đúng quyền; ghi nhận trả; AC chung |

## D. Quỹ, UI, nghiệm thu (WBS 3.3)

| Xong | Mã | Cỡ | Phụ trách | Công việc | Điều kiện | Acceptance criteria |
|---|---|---|---|---|---|---|
| ☑ | V2-52 | L | Sơn | Sổ thu chi quỹ: tạo và duyệt quỹ, số dư đầu, ghi và duyệt khoản thu chi (ngoài WBS) | D52 | Số dư = đầu + thu − chi trên khoản đã duyệt; `BigDecimal`; kế toán ghi, ADMIN duyệt; khoản đã duyệt chỉ hủy kèm lý do; số âm được phép và có cảnh báo; duyệt đồng thời không tính hai lần; AC chung |
| ☑ | V2-51 | M | Sơn; Quân | 3.3.1.1: công khai quỹ theo tháng | D52; V2-52 ☑ | Số dư đầu + thu − chi = cuối; ADMIN chọn quỹ và công bố theo tháng; tháng đã công bố bị khóa; cư dân chỉ thấy tháng đã công bố; không suy từ tiền thu phí; AC chung |
| ☑ | V2-60 | L | Kiệt | UI còn lại: phí xe/import, thông báo, phản ánh. Làm cùng từng luồng, không dồn cuối kỳ | Backend tương ứng; Sơn yêu cầu UI; xong trước 29/01 | Chạy với backend thật; theo quyền server; dùng được trên điện thoại (NFR-006); PR frontend riêng |
| ☑ | V2-70 | M | Tuấn | 3.3.1.2: đo hiệu năng sau v2 | V2-R2; các task trong phạm vi đã xong | Cùng cấu hình V2-R2; ≤3 giây với 10.000 hồ sơ; ghi máy, kịch bản, kết quả |
| ☑ | V2-71 | L | Tuấn; cả nhóm | 3.3.1.2: E2E, hồi quy v1, nghiệm thu | V2-70, V2-R1 | E2E trên backend thật: phí → nhắc nợ → QR → kế toán xác nhận → biên lai; phản ánh đến hoàn thành; quyền và chéo hộ; hồi quy v1; gói local; biên bản; lỗi còn lại PO chấp nhận |

## Checklist

- [x] V2-00 — Phạm vi và quyết định
- [x] V2-R1 — Đóng S15
- [x] V2-R2 — Baseline 10.000 hồ sơ
- [x] V2-R3 — Restore thật và timer
- [x] V2-R4 — Hồ sơ trạng thái v1
- [x] V2-R5 — Lỗi mở và UI chưa kiểm
- [x] V2-R6 — Race đổi mật khẩu
- [x] V2-R7 — Vẽ lại draw.io lỗi thời
- [x] V2-09 — Hợp đồng phí mới
- [x] V2-10 — Phương tiện và phí xe
- [x] V2-11 — Import điện, nước, internet
- [x] V2-12 — Loại phí tự tạo, chọn hộ theo kỳ
- [x] V2-20 — QR động
- [x] V2-21 — Đối soát mô phỏng
- [x] V2-22 — Biên lai PDF
- [x] V2-23 — UI QR và biên lai
- [x] V2-30 — Thông báo khẩn
- [x] V2-31 — Nhắc nợ
- [x] V2-32 — Phản ánh kèm ảnh
- [x] V2-33 — Tiến độ phản ánh
- [x] V2-40 — Khách thăm (bỏ hoãn, D49)
- [x] V2-41 — Mượn dụng cụ (bỏ hoãn, D49)
- [x] V2-52 — Sổ thu chi quỹ (D52, ngoài WBS)
- [x] V2-51 — Công khai quỹ (D52, D54)
- [x] V2-60 — UI còn lại
- [x] V2-70 — Hiệu năng
- [x] V2-71 — E2E và nghiệm thu

## Bằng chứng task

```text
Task: V2-22 (WBS 3.1.1.2) — API đọc một biên lai để in (backend)
Commit/PR: d6749b079593fe3b1378ffce5717f3f5c9e4a9c0; nhánh hhoangsonnw/feat-v2-22; chưa push, chưa PR
Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần, 11/12/2026): `-Pintegration verify` cả bộ, user DB như CI: 533 unit, 328 integration, 0 failure/error, 3 skip (`PaymentConfirmationIT.qa26`, `DebtReminderIT.qa01`, `qa02`: user thiếu CREATE DATABASE). `-Dit.test=ReceiptPrintIT`: 10/10, 0 skip
AC: dữ liệu biên lai (số phiếu, mã hộ, mã căn, kỳ, ngày thực thu, số tiền) đạt ở API (qa01–qa04); chéo hộ bị từ chối (qa05); VOIDED bị từ chối (qa06); nhãn không phải hóa đơn thuế (qa01, qa03); trang in và lưu PDF tiếng Việt: CHƯA, thuộc V2-23
QA: bluemoon-verifier chạy QA-01–QA-10 đều PASS (không dùng worker QA Codex); review Opus: đạt, không lỗi chặn
Người nhận đầu ra: Kiệt (V2-23)
Xác nhận quyết định: Sơn duyệt G1 ngày 11/12/2026 (D45); Kiệt đồng ý dạng dữ liệu theo lời Sơn
Chưa kiểm, lỗi còn lại: trang in và PDF (V2-23); đăng nhập/session thật (test dựng principal); đua hủy với đọc; test chọn kỳ thu ngẫu nhiên không kiểm trùng (có thể đỏ ngẫu nhiên, xác suất thấp); qa09 phần log vẫn đạt khi không có dòng log nào, "không PII" chỉ chứng minh trên body; HEAD và dấu / cuối bị từ chối là suy từ matcher, chưa gửi request; chưa có ca test cho cư dân hộ INACTIVE (Sơn chốt 11/12/2026: vẫn đọc được)
Kết luận: tick phần API theo C9 của hợp đồng, kèm các điểm chưa kiểm
```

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

```text
Task: V2-R1 — Đóng S15
Commit/PR: main fa17d47 (kiểm CI); phần hồ sơ chưa commit
Lệnh và kết quả: CI Backend run 48066486553 (fa17d47, mysql:8.4): ./mvnw -B -ntp -Pintegration verify; 480 unit, 193 integration, 0 lỗi, BUILD SUCCESS
AC: -Pintegration MySQL 8.4 cô lập: đạt (CI trên). Cài từ máy sạch: đạt trên máy người khác theo lời Sơn. Lỗi còn lại PO chấp nhận: cả 7 mục, theo lời Sơn
QA: không chạy worker QA (không đổi code)
Người nhận đầu ra: nhóm (mở code task v2 phụ thuộc v1)
Xác nhận quyết định: lời Sơn ngày 08/12/2026
Chưa kiểm, lỗi còn lại: không ghi tên người cài, máy, SHA, kết quả từng bước; không lưu văn bản của PO. 7 mục được chấp nhận: restore MySQL thật và timer Linux (V2-R3); race đổi mật khẩu (V2-R6); đo 10.000 hồ sơ (V2-R2) và tệp 50.000 dòng; UI chưa kiểm S06, S09, S10 360px (V2-R5), S12; BUG-001 đến 003 (V2-R5)
Kết luận: tick
```

```text
Task: V2-11 (WBS 3.1) — Import Điện, Nước, Internet
Commit/PR: nhánh feat/v2-11-fee-imports, HEAD 375eb25 (5 commit, nền fa17d47); PR #63
Lệnh và kết quả: ./mvnw -B -ntp -Pintegration verify, MySQL 8.4 dùng một lần, 490 unit + 205 integration, 0 lỗi, 0 bỏ qua; worker code và người điều phối chạy riêng, khớp
AC: lỗi một dòng bỏ cả file (QA-19); nhập lại không nhân đôi (QA-20); sau phát hành 409 (QA-21); thiếu hộ ACTIVE chặn trình và duyệt (QA-22, QA-32); số 0 không tạo dòng (QA-23); chặn formula injection, lỗi không lặp ô (QA-17, QA-18); 401/403/CSRF (QA-16); audit cùng transaction, không PII (QA-26); chéo hộ không áp dụng (route không theo hộ); thêm FR vào SRS: CHƯA
QA: Codex gpt-6-luna ở 97ac03a: 15/17 PASS; QA-31 đã có test HTTP ở 375eb25 (kiểm lại bằng lượt chạy trên); QA-29 lỗi một lần do deadlock ở đăng nhập (AccountProvisioningIT), không tái hiện, ngoài code import. Review Opus hai lượt: không lỗi chặn
Người nhận đầu ra: Tuấn (kiểm); UI import thuộc V2-60 (Kiệt)
Xác nhận quyết định: lời Sơn 08/12/2026 (hợp đồng, D37) và 09/12/2026 (duyệt kỳ kiểm lại tính đủ import, vòng sửa 3, tick)
Chưa kiểm, lỗi còn lại: FR chưa vào SRS; chưa chạy thật seed-demo.mjs; chưa đo 5.000 dòng; chưa thử nâng cấp trên DB có dữ liệu; QA Codex chưa chạy lại ở 375eb25; UI hiện tại không trình được kỳ thu sau merge (chờ V2-60); chưa có văn bản của Quân (D37, V2-10 dùng V13), Tuấn, Kiệt
Kết luận: tick theo lời Sơn, kèm các điểm chưa kiểm trên
```

```text
Task: V2-10 (WBS 3.1.1.1) — Phương tiện và phí xe
Commit/PR: f82a93044ef0ca6b82430b957288dd26f85b744b; nhánh hhoangsonnw/feat-v2-10 (3 commit từ 7f41878, 6d29a5c, 9d4dcb5, thêm f82a930); chưa push, chưa tạo PR
Lệnh và kết quả: worker `./mvnw -B -ntp verify` JDK 21: 504 unit, 0 lỗi. Người điều phối `./mvnw -B -ntp -Pintegration verify` trên MySQL 8.4 dùng một lần: 504 unit, 223 integration, 0 lỗi, 0 bỏ qua, BUILD SUCCESS (cùng SHA f82a930)
AC: ADMIN nhập, ngừng xe; cư dân chỉ xem xe hộ mình; phí 70.000 và 1.200.000 theo loại; chốt số xe lúc trình, BILLING_INPUT_CHANGED lúc duyệt; giới hạn 2 ô tô và 3 xe máy (D38); biển số không vào log, audit, lỗi; migration V13 chỉ thêm
QA: QA Codex gpt-6-luna ở 9d4dcb5: QA-33 đến QA-52 đều PASS (chưa chạy lại ở f82a930; phần đổi sau đó nằm trong integration của người điều phối). Review Opus: lượt 1 ĐẠT CÓ ĐIỀU KIỆN (NS-1 khóa, NS-2 assert yếu), lượt 2 trên delta ĐẠT, 0 lỗi chặn; năm ca QA yếu được đánh giá lại là thật
Người nhận đầu ra: Quân (chủ task), Tuấn kiểm; UI xe thuộc Kiệt (V2-60)
Xác nhận quyết định: Sơn duyệt G1 và D38 (09/12/2026), chốt Q-A (từ chối ký tự ngoài ASCII sau viết hoa) và Q-B (xe vẫn tính phí khi hộ ACTIVE) ở G2; Quân xác nhận D37 theo lời Sơn
Chưa kiểm, lỗi còn lại: kế hoạch thực thi (EXPLAIN) và deadlock NS-1 chưa tái hiện trên code cũ (test đua chỉ chứng minh code mới không chu trình); FR chưa vào docs/SRS.md; chưa chạy thật seed-demo.mjs; chưa thử nâng cấp trên DB có dữ liệu V12; chưa có văn bản xác nhận D38 của Quân, Tuấn, Kiệt; UI xe và import chờ V2-60. Ghi chú nhỏ của review: L1 (câu đếm xe đọc households theo snapshot, đúng hiện tại), NBSP trong biển bị từ chối
Kết luận: tick theo bằng chứng trên và quyết định của Sơn ở G2, kèm các điểm chưa kiểm
```

```text
Task: V2-30 (WBS 3.2.1.1) — Thông báo khẩn, chung và theo hộ (phần backend)
Commit/PR: ae94b0fd3045523d209e5b03fe535e8af9d264df; nhánh hhoangsonnw/feat-v2-30-notif (c63b54f feat, thêm 1d0919f, 3ed66c9, ae94b0f chỉ đổi test); chưa push, chưa tạo PR
Lệnh và kết quả: worker `./mvnw -B -ntp verify` JDK 21: 512 unit, 0 lỗi, BUILD SUCCESS. QA Codex vòng 4 cùng SHA: 512 unit, 234 integration, 0 lỗi, 0 bỏ qua. Verifier chạy lại cùng SHA, JDK 21: `verify` 512 unit 0/0/0 BUILD SUCCESS; `-Pintegration verify` trên MySQL 8.4 dùng một lần: 512 unit, 234 integration, 0 lỗi, 0 bỏ qua, BUILD SUCCESS, Flyway tới V14 (mốc V2-10 504/223, cộng 8 unit và 11 NotificationIT)
AC: gửi ALL/HOUSEHOLD/ACCOUNT và từ chối đích không hợp lệ (QA-55, 56, 63); đánh dấu khẩn (QA-55, 57, 64); thu hồi có audit cùng transaction, không ghi nội dung (QA-59, 61); cư dân chỉ thấy tin của mình, ẩn sau 12 tháng, hộ INACTIVE vẫn xem (QA-55, 56, 60, 65); gửi lại cùng UUID không nhân đôi, kể cả đồng thời (QA-57, 58); AC chung: 401/403/CSRF (QA-55), PII không vào log, audit, lỗi (QA-62), migration chỉ thêm V14 (QA-53, 54), không đụng billing/payment/frontend (QA-66); demo trên điện thoại thật chưa đạt, chuyển V2-60 theo Q-12 của hợp đồng V2-30
QA: QA Codex gpt-6-luna ở ae94b0f: QA-53 đến QA-67 đều PASS (vòng 1: 2 PASS 13 FAIL; vòng 2: 10/5; vòng 3: 3/12 do lỗi teardown; vòng 4: 15/15; ba vòng sửa chỉ đổi test). Review Opus 5.5 ở ae94b0f: ĐẠT KÈM LƯU Ý, 0 lỗi chặn
Người nhận đầu ra: Sơn; UI và demo điện thoại thật thuộc Kiệt (V2-60)
Xác nhận quyết định: Sơn duyệt G1 hợp đồng V2-30 ngày 09/12/2026 (gồm V14, ACCOUNTANT 403, Q-12 tick phần backend) và cho thêm vòng sửa 3 ngày 10/12/2026; D39
Chưa kiểm, lỗi còn lại: chưa demo điện thoại thật (V2-60); `CurrentAccountService.exists` ngoài danh sách file hợp đồng và `?page=abc` trả `VALIDATION` thay vì `INVALID_FILTER` (ghi D39, không chặn); `target_type` chưa `ascii_bin`; kiểm đích không khóa; Jackson với thuộc tính lạ chưa xác minh; hiệu năng câu OR (V2-70); chưa thử nâng cấp trên DB có dữ liệu V13; chưa có xác nhận bằng văn bản của Kiệt về UI thông báo
Kết luận: tick phần backend theo bằng chứng trên và Q-12, kèm các điểm chưa kiểm
```

```text
Task: V2-31 (WBS 3.2.1.1, PBI-020) — Nhắc nợ phí kèm cờ QR (backend)
Commit/PR: be22bee (4abe4e1 mã; 125a084, 89cc233 merge main; d2ba0d8 và 6325756 sửa lỗi; 31eb67f test QA); nhánh hhoangsonnw/feat-v2-31-debt-reminder; chưa push, chưa PR
Lệnh và kết quả (be22bee, 10/12/2026, MySQL 8.4 dùng một lần, DB sạch, TZ=UTC): `./mvnw -B -ntp -Pintegration verify` đạt; 529 unit và 291 integration, 0 failure/error, 2 skip
AC: quá hạn 5 ngày (qa05); lặp 30 ngày và tối thiểu 7 (qa06, qa07, qa28); số nợ và hạn (qa04, qa16); số dư nộp thừa (qa17, qa18); chạy trùng không gửi đôi (qa10, qa11); trả xong không nhắc, chuyển lưu trữ (qa13, qa15, qa32–qa36); cờ qrAvailable true/false (NotificationIT, qa18); test bằng Clock giả
Review: Opus 5.5 trên 6c6842b đạt, không lỗi chặn (sau đó chỉ đổi test)
QA: worker Codex gpt-6-luna tại 31eb67f: 31 đạt, 3 lỗi, 2 bị chặn. QA-09 sửa ở 6325756; QA-30 xanh ở lượt trên; QA-31 lỗi do mốc diff cũ (so với main chỉ thêm V16, không đổi frontend)
QA-01/02: 2 skip vì user DB không có CREATE DATABASE. QA-02 chạy tay: V15 có 2 tin cũ, áp V16, cột cũ không đổi, cột mới NULL. QA-01 phủ gián tiếp: Flyway tới V16 trên DB trống, ddl-auto=validate
Đầu ra giao cho: Kiệt (V2-60: nút QR, mục lưu trữ; hợp đồng mục UI); Quân (V16 đã dùng)
Assumption đã xác nhận: D43 (R1–R10), Sơn duyệt G1 ngày 10/12/2026; nút QR và mục lưu trữ chuyển V2-60
Chưa kiểm, lỗi còn lại: chưa chạy nhiều instance thật; chưa quan sát job lúc 08:00 trên host; chưa đo hiệu năng (V2-70); rollback image sau khi đã có tin nhắc làm GET danh sách admin của bản cũ trả 500; profile restore-cleanup cần schema đã ở V16
Kết luận: tick phần backend theo bằng chứng trên, kèm các điểm chưa kiểm
```

```text
Task: V2-20 (WBS 3.1.1.2) — Yêu cầu thanh toán và QR mô phỏng (backend)
Commit/PR: b618e54, f49e176, ee001ca (mã); 3b9b4b2 (test QA); PR nhánh hhoangsonnw/feat-v2-20-qr
Lệnh và kết quả: JDK 21, `-Pintegration verify` trên MySQL 8.4 dùng một lần, SHA 3b9b4b2 (verifier chạy lại 10/12/2026): 516 test unit và 258 integration, 0 lỗi, 0 bỏ qua; Flyway lên V15, chỉ thêm V15.
AC: tổng nợ và một hóa đơn tính ở server; payload QR có số tiền, mã hộ, STK giả, nhãn mô phỏng; số dư thừa 409; một PENDING mỗi hộ; hết hạn 24 giờ; chỉ hộ mình (QA-01–QA-23 PASS, `PaymentRequestIT` 24/24).
QA: worker Codex gpt-6-luna 23/23 PASS; review Opus đạt kèm lưu ý, không lỗi chặn. Một số ca assert yếu hơn mô tả (QA-03, 10, 13, 20; nhiều ca gọi service trong transaction của test).
Người nhận đầu ra: Quân (V2-21), Kiệt (V2-23).
Xác nhận quyết định: Sơn duyệt G1 ngày 10/12/2026, D40.
Chưa kiểm, lỗi còn lại: nâng cấp DB V14 có dữ liệu; deadlock giữa tạo yêu cầu và phát hành kỳ; quét QR bằng điện thoại (V2-23); N+1 khi dựng danh sách item. Chờ Sơn chốt: replay tạo trả lại QR cũ; nợ quay về đúng snapshot thì QR hiện lại.
Kết luận: tick phần backend theo bằng chứng trên, kèm các điểm chưa kiểm.
```

```text
Task: V2-21 (WBS 3.1.1.2) — Kế toán xác nhận hoặc từ chối yêu cầu thanh toán QR mô phỏng (backend)
Commit: code 41fd579; test QA 3a33703
Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần):
  - `-Pintegration verify`, user DB như CI: 533 unit, 319 integration, 0 failure/error, 3 skip (PaymentConfirmationIT.qa26, DebtReminderIT.qa01/qa02: user thiếu CREATE DATABASE).
  - `-Pintegration -Dit.test=PaymentConfirmationIT verify`, user có quyền trên qa_*: 28/28, 0 skip (gồm nâng V16 có dữ liệu lên V17).
AC: mỗi hóa đơn một phiếu trong một transaction, 401/403, gửi lặp và đồng thời không trừ nợ hai lần, STALE, đua với thu tiền mặt không deadlock, báo cáo tiền mặt không gồm QR_SIM: qa01–qa26 trong PaymentConfirmationIT; phạm vi migration/frontend (QA-27) verifier kiểm bằng git diff.
Sau tick: c2534a9 bỏ test qa27 (chạy git diff trong test, CI checkout nông không có commit nền); số integration ở trên đo trước khi bỏ.
Đầu ra giao cho: Quân, Tuấn, V2-22 (Sơn), V2-23 (Kiệt)
Quyết định đã xác nhận: D31, D40, D44.
Chưa đạt, chưa kiểm: hợp đồng đòi cả bộ 0 skip, thực tế 3 skip (Sơn đồng ý tick ngày 10/12/2026); cả bộ đỏ 6 failure và 4 error khi user DB có quyền tạo schema, kể cả không có test V2-21 (nghi do DebtReminderIT.qa01/qa02, chưa sửa); ca đua mới chạy, chưa đo lặp; chưa có UI cho kế toán xác nhận/từ chối.
Kết luận: tick phần backend theo bằng chứng trên, kèm các điểm trên.
```

```text
Task: V2-12 (WBS 3.1) — Loại phí kế toán tự tạo và chọn hộ chịu phí theo kỳ (backend và UI, gộp PR với V2-60 lượt 1)
Commit/PR: 245845f (V2-12), 4db7000 (V2-60 lượt 1); PR #89, merge e209046 ngày 11/12/2026
Lệnh và kết quả (verifier, `main` e209046, JDK 21, MySQL 8.4 dùng một lần, 11/12/2026):
  - `-Pintegration verify` cả bộ, user DB như CI: 534 unit, 367 integration, 0 failure/error, 4 skip (CustomFeeIT.qa22, PaymentConfirmationIT.qa26, DebtReminderIT.qa01/qa02).
  - 4 ca trên chạy riêng với user có quyền tạo schema: 4/4, 0 skip (gồm nâng V17 lên V18).
  - Frontend: `npm test` 343/343; `npm run build` đạt. Migration so với 5cddc5a: chỉ thêm V18.
  - GitHub Actions trên e209046: Backend và Frontend đạt. Bản công khai: Flyway áp V17 lên V18 thành công.
AC: ba cách tính, bỏ hộ có lý do chỉ cho kỳ đó, ADMIN thấy trước khi duyệt, hộ bị loại không có dòng hóa đơn, phí quản lý/rác/xe bắt buộc: qa21-qa38 (CustomFeeIT) và qa41-qa51 (v2-60-charges.test.tsx) PASS. Chạy với backend thật: Sơn báo đã thử trên bản công khai (backend e209046) và đạt, 11/12/2026: tạo loại phí, bỏ hộ kèm lý do, trình, ban quản trị duyệt, xem hóa đơn (coordinator không quan sát).
QA: bluemoon-verifier (05_qa_report.md); prepass Codex và review Opus: không lỗi chặn tiền, quyền, migration
Người nhận đầu ra: Sơn
Xác nhận quyết định: D46; Sơn duyệt G1 ngày 11/12/2026
Chưa kiểm, lỗi còn lại: tạo loại phí hoặc đơn giá đúng lúc trình/duyệt có thể trả 500 và rollback (suy từ đọc mã, chưa tái hiện; qa38 chỉ phủ 3 cặp đua); Opus không soát code test của vòng sửa 2 và không soát vòng 3; qa43 "mọi hộ tick sẵn" chỉ assert 3 hộ; qa50 chỉ assert hàm định dạng; thiếu test cảnh báo mất tick/lý do khi tải CSV hoặc "Không thu" và màn ADMIN ở kỳ DRAFT; chưa thử điện thoại thật; PR #89 merge khi chưa báo Quân. V2-60 vẫn chưa tick (còn màn xe, thông báo, phản ánh, nút QR).
Kết luận: tick theo bằng chứng trên, kèm các điểm trên.
```

```text
Task: V2-32 (WBS 3.2.1.2, PBI-017) — Gửi phản ánh kèm ảnh (backend)
Commit/PR: nhánh hhoangsonnw/feat-v2-32-feedback, code 661f6d1 (7 commit của Codex) cộng commit tài liệu; PR #97 đã merge (2e29fcc)
Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần, 12/12/2026):
  - Worker `./mvnw verify`: 534 unit, 0 lỗi. `-Dit.test=FeedbackIT`: 26/26. 5 ca migration chạy riêng bằng user có quyền: 5/5, 0 bỏ qua (log worker, cùng SHA 661f6d1).
  - Verifier chạy lại độc lập trên cây 02fbefea: `qa-full.sh` lượt 1 ĐỎ 1 test (`IdentityCookieIT.loginRotatesCookieAndLogoutOnlyDeletesItsOwnSession`, `DeadlockLoserDataAccessException` khi đăng nhập, lớp chạy trước FeedbackIT, diff V2-32 không đụng identity); lượt 2 cùng cây, DB mới: 534 unit, 393 integration, 0 lỗi, 5 bỏ qua (`CustomFeeIT.qa22`, `PaymentConfirmationIT.qa26`, `DebtReminderIT.qa01/qa02`, `FeedbackIT.qa02`); 5 ca này chạy riêng 5/5, 0 bỏ qua.
  - V-01: chỉ thêm V19; V-02: không đụng scripts, frontend, compose, .github, pom; V-03: `backup.sh` có `--hex-blob`, chỉ bỏ hai bảng SPRING_SESSION.
  - M-01 (coordinator chạy 12/12/2026 trên MySQL dùng một lần): dump `--hex-blob` rồi nạp lại một dòng 5.242.880 byte, SHA-256 khớp.
AC: ADMIN nhận phản ánh kèm tối đa 3 ảnh; từ chối sai loại, quá cỡ, quá điểm ảnh theo nội dung; bỏ EXIF và metadata; chỉ người gửi và ADMIN xem (kể cả đường dẫn mã hóa `%72esident`); chữ tự do không vào log, audit; audit cùng transaction; giới hạn 10 phản ánh/24 giờ kể cả đồng thời; hộ INACTIVE 409; dọn ảnh 90 ngày và chữ 12 tháng; ảnh có trong backup: qa01–qa13, qa15–qa24 và 3 ca mới của vòng sửa trong `FeedbackIT` (26 test) PASS.
QA: bluemoon-verifier hai lượt (lượt 1 FAIL lỗ hổng chặn, lượt 2 PASS). Prepass Codex: 59 mục. Review Opus hai lượt: lượt 1 CHẶN B1 (cư dân đọc phản ánh và ảnh hộ khác qua `/api/v1/%72esident/feedback`, do chọn chế độ bằng đường dẫn chưa giải mã) và QUAN TRỌNG I1 (kiểm hộ INACTIVE không khóa); cả hai đã sửa ở vòng sửa 2, lượt 2 không còn CHẶN hay QUAN TRỌNG. Vòng sửa dùng 2/2 (lượt 1 Codex dừng sớm mới xong schema).
Người nhận đầu ra: Sơn; UI và demo điện thoại thật thuộc V2-60; trạng thái hoàn thành thuộc V2-33
Xác nhận quyết định: D47; Sơn duyệt hợp đồng ngày 12/12/2026 sau 3 vòng hỏi đáp; Kiệt đồng ý theo lời Sơn, không có văn bản
Chưa kiểm, lỗi còn lại: restore thật (V2-R3); chuỗi hoàn thành qua API rồi dọn (V2-33; dọn chỉ thử bằng dữ liệu dựng SQL và Clock giả); upload 3 ảnh 5 MiB qua Vercel và Funnel (V2-60); bộ nhớ JVM trong container với ảnh 20 megapixel; deadlock của lượt 1 (IdentityCookieIT) chưa tìm ra nguyên nhân, chưa lặp để đo tần suất, chưa chứng minh là lỗi có sẵn; khóa giải mã ảnh dùng chung toàn cục, một tài khoản gửi liên tục ảnh hỏng làm chậm người khác vì lần gửi lỗi không tính vào trần 10; truy vấn ảnh N+1 mỗi trang; `description` đọc được cả từ query string; CHECK của V19 không phân biệt hoa thường; test đua QA-22 phụ thuộc timeout 300 ms; ảnh điện thoại có thể nằm ngang vì không xoay EXIF (Sơn chấp nhận); hộ INACTIVE trong lúc upload (hộ lấy từ principal đầu request); chưa báo bằng văn bản cho Kiệt
Kết luận: tick phần backend theo bằng chứng trên, kèm các điểm trên.
```

```text
Task: V2-33 (WBS 3.2.1.2, PBI-018) — Tiến độ và người phụ trách phản ánh (backend)
Commit/PR: nhánh feat/v2-33-feedback-progress từ origin/main 2e29fcc; Claude viết code (không có lượt Codex viết code), CHƯA commit, chưa push, chưa PR; cây đã kiểm `git write-tree` = 1f61953b2a7a47b7e7c74817e9d2d3810a8e308d
Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần, 12/12/2026):
  - `FeedbackProgressIT` (qa01–qa14 và qa10b): 15/15, 0 bỏ qua (qa02 chạy thật vì user qa-db.sh có quyền tạo schema).
  - Verifier chạy lại độc lập trên cây 1f61953b: `qa-full.sh` 534 unit, 408 integration, 0 lỗi, 6 bỏ qua (`CustomFeeIT.qa22`, `PaymentConfirmationIT.qa26`, `DebtReminderIT.qa01/qa02`, `FeedbackIT.qa02`, `FeedbackProgressIT.qa02`); 6 ca này chạy riêng 6/6, 0 bỏ qua. `IdentityCookieIT` xanh ở cả hai lượt qa-full.
  - V-01: chỉ thêm V20; V-02: không đụng scripts, frontend, compose, .github, pom, billing, payment (main); V-03: test đổi chỉ `FeedbackProgressIT` (mới) và hai assert phiên bản `"19"→"20"` ở `DebtReminderIT`, `PaymentConfirmationIT`.
  - Đã đo trên `origin/main` nguyên bản với DB của `qa-db.sh`: `DebtReminderIT.qa11/qa12/qa27` đỏ y hệt (`No database selected`), không do V20; xanh trong `qa-full.sh`.
  - Phép thử đột biến: bỏ việc che `userId` trong `NotificationService.adminResponse` thì `qa14` đỏ.
AC: Mới → Đang xử lý → Đã hoàn thành, sai bước 409, không mở lại; người phụ trách là chữ tự do bắt buộc khi nhận (1–100 ký tự, cắt trắng), cư dân và ADMIN đều thấy; mỗi lần đổi trạng thái tạo đúng một thông báo cho người gửi cùng transaction với audit, lỗi thì hoàn tác tất cả; ACCOUNTANT/RESIDENT 403, ẩn danh 401, thiếu CSRF 403; hai ADMIN đồng thời: một 200, một 409; chuỗi hoàn thành qua API rồi dọn đúng mốc 90 ngày và 12 tháng; người phụ trách không vào log, audit, thông báo, body lỗi; ADMIN thấy tin nhưng `userId` bị che ở cả danh sách và thu hồi: qa01–qa14, qa10b PASS.
QA: bluemoon-verifier hai lượt (lượt 1 FAIL 8 ca vì assert yếu hơn hợp đồng, lượt 2 PASS sau vòng sửa 1). Prepass Codex gpt-6.2-sol: 53 mục (21 CÓ, 25 YẾU, 7 THIẾU), tìm ra lỗi thật: body sai Content-Type trả 500, đã sửa (400 `VALIDATION`). Review Opus 5.5 một lượt: không có lỗi chặn, 3 MAJOR là assert test (qa09, qa10, qa11) đã siết ở vòng sửa 1 và verifier lượt 2 chấm lại PASS; không có lượt Opus thứ hai cho phần test của vòng sửa 1. Vòng sửa dùng 1/2.
Người nhận đầu ra: Sơn; UI thuộc V2-60; chưa báo Kiệt (cần báo trước khi merge)
Xác nhận quyết định: D48; Sơn duyệt hợp đồng (G1) ngày 12/12/2026 sau 3 vòng hỏi đáp (C-1 đến C-10, số migration V20, người nhận); C-11 đến C-14 theo mặc định, duyệt cùng hợp đồng; Kiệt chưa xác nhận
Chưa kiểm, lỗi còn lại: restore thật (V2-R3); UI và điện thoại thật (V2-60); deadlock `complete` đồng thời với purge chỉ có qa10b (10 vòng, cả hai 200) và suy luận khi đọc mã, nếu optimizer quét toàn bảng ở REPEATABLE READ thì một bên có thể 500 và rollback sạch; V20 gồm ba câu DDL không nguyên tử (hỏng giữa chừng phải `flyway repair`); `GlobalExceptionHandler` giờ trả 400 thay vì 500 cho `HttpMediaTypeNotSupportedException` ở mọi endpoint (chỉ route start/complete có `code=VALIDATION`, chỉ có test đích danh ở route feedback); mã `code` chọn theo URI thô nên `/feedback/1/%73tart` sai body nhận 400 không `code`; `strip()` không cắt NBSP; thứ tự lỗi 404 trước 409 không có test riêng; qa11 chỉ kiểm khóa audit STARTED ở qa03; dòng nhắc nợ trong danh sách ADMIN không assert ở qa14 (hồi quy `NotificationIT` xanh); body thông báo có số phản ánh nên ADMIN nối được sang mã hộ qua `GET /feedback` (C-2 chấp nhận); kiểm quyền chỉ ở SecurityConfig, service không tự kiểm role (giống purge); không có `verify.log` của worker vì Claude viết code (nguồn thứ hai là verifier); chưa báo Kiệt
Kết luận: tick phần backend theo bằng chứng trên, kèm các điểm trên.
```

```text
Task: V2-23 (WBS 3.1.1.3, PBI-014) — UI QR mô phỏng, ví mô phỏng, biên lai in được, màn kế toán xác nhận hoặc từ chối (frontend)
Commit/PR: PR #91 (nhánh feat/v2-23-payment-ledger-ui, đầu nhánh 34b41a9, merge commit 94de3f1, merge 12/12/2026 03:52Z); chỉ frontend, không đổi backend, schema, migration; thêm thư viện `qrcode`
Nguồn bằng chứng: phần mô tả PR #91 do người viết UI báo (Sơn chốt tick theo đó 12/12/2026); lúc tick, coordinator chỉ đối chiếu danh sách file, trạng thái merge và CI, chưa chạy lại test hay mở app. Lời báo trong mô tả PR chưa phải lượt chạy độc lập
Lệnh và kết quả (theo PR #91): `npm ci`, `npm test`: 53 file, 368 test đạt (4 file mới `v2-23-*`, 25 test); `npm run build` đạt (`tsc -b` + vite). `./mvnw package` trên `main` của PR: 534 unit đạt. CI của PR: `build` và `verify` pass, `deploy` skipping
Chạy với backend thật (theo PR, MySQL 8.4 dùng một lần): cư dân tạo yêu cầu → ADMIN thấy trong danh sách → kế toán xác nhận → 1 phiếu thu `QR_SIM` → cư dân xem biên lai; sau xác nhận `GET /current` trả 404. Chrome headless: cư dân 360px và máy tính, kế toán, ADMIN (không có nút xác nhận/từ chối), biên lai A4 (PDF headless có tiếng Việt đúng), không tràn ngang; tạo rồi hủy yêu cầu ở màn cư dân đạt
AC: ghép backend thật đạt; số tiền và mã hộ đúng ở màn QR (số lấy từ server); nút "Thanh toán" ở hóa đơn cư dân tới QR sau 2 lần chạm; màn ví tĩnh; trạng thái chờ xác nhận hiện rõ; kế toán xem yêu cầu `PENDING`, xác nhận hoặc từ chối; ADMIN chỉ xem; nhãn `STALE` có test (nhãn khóa giữ qua tải lại tự động); biên lai in được không menu (`@media print` giới hạn theo trang biên lai)
QA: không có checklist QA riêng và không có lượt bluemoon-verifier cho UI này (theo PR). Review rủi ro Opus 5.5 trong PR: ĐẠT KÈM LƯU Ý, không lỗi chặn; ba điểm sửa ở commit 34b41a9 (nhãn STALE, CSS in, tiêu đề lịch sử phiếu thu)
Người nhận đầu ra: Sơn (V2-60 UI còn lại); Kiệt phụ trách task
Xác nhận quyết định: Sơn chốt tick theo bằng chứng PR #91 ngày 12/12/2026
Chưa kiểm, lỗi còn lại: quét QR bằng điện thoại thật; in và lưu PDF bằng hộp thoại in của trình duyệt (mới kiểm PDF headless); AC "thanh toán tối đa ba lần chạm" và "thử lỗi" chỉ có bằng chứng gián tiếp (2 lần chạm tới QR, tạo rồi hủy); kích thước bundle sau khi thêm `qrcode` (cảnh báo chunk >500 kB tăng thêm); hai tài khoản đổi qua lại trong cùng tab; quyền chỉ do backend giữ, UI chỉ ẩn nút (chưa kiểm 403 của server cho các màn này ở lượt này). Ba điểm còn mở chưa sửa: (1) lệnh chờ đối soát lưu trong `sessionStorage` kèm nguyên văn lý do từ chối, cần chốt có chấp nhận; (2) số tiền trong hộp "Tạo yêu cầu" lấy từ tóm tắt hóa đơn, có thể lệch số server tạo khi hộ có hóa đơn `ISSUED` trong kỳ chưa `ISSUED` (màn QR luôn hiện số server); (3) thanh điều hướng dưới trên điện thoại bị ẩn ở màn QR, ví, biên lai. Cần chốt có chấp nhận phụ thuộc `qrcode`
Kết luận: tick theo bằng chứng của PR #91, kèm các điểm trên
```

```text
Task: V2-40 (WBS 3.2.1.3, PBI-009) — đăng ký khách thăm (backend)
Commit/PR: nhánh hhoangsonnw/feat-v2-40 từ main 9f2e5e8; worker Codex viết code, 3 commit: 754ea39 (code), c1e729d (vòng sửa 1), 2eb5640 (vòng sửa 2, chỉ test); CHƯA push, chưa PR; cây đã kiểm = 2eb5640
Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần, 12/12/2026, cùng SHA 2eb5640):
  - `verify` đơn vị: 534/534. `VisitorIT` (qa01–qa23): 23/23, 0 bỏ qua, trên DB của qa-db.sh.
  - Verifier chạy lại độc lập `qa-full.sh`: 431 IT, 0 lỗi, 7 bỏ qua (cần quyền tạo schema: `VisitorIT.qa17`, `FeedbackProgressIT.qa02`, `PaymentConfirmationIT.qa26`, `DebtReminderIT.qa01/qa02`, `FeedbackIT.qa02`, `CustomFeeIT.qa22`); 7 ca này chạy riêng trên DB có quyền: 7/7 xanh.
  - V-01: chỉ thêm V21; V-02: không đụng frontend, scripts, .github, docker/compose, pom, billing, payment (main), notification, backup.sh, docs; V-03: ba IT cũ (`DebtReminderIT`, `PaymentConfirmationIT`, `FeedbackProgressIT`) mỗi file đúng 1 dòng "20"→"21".
  - Đột biến (verifier, bản sao tạm): đọc status trước `FOR UPDATE` → qa09, qa07 đỏ; bỏ `FOR UPDATE` → qa07, qa09 đỏ; bỏ lọc 30 ngày ở đọc → qa11 đỏ; purge `<=` thành `<` → qa15 đỏ; trần `>=10` thành `>10` → qa06, qa07, qa13 đỏ; bỏ trần body → qa03 đỏ; offset = page → qa22 đỏ; bỏ riêng dòng kiểm 16.384 byte hoặc ngưỡng `>16_385` → qa23 đỏ; bỏ lọc cutoff ở GET ADMIN → qa21 đỏ.
  - `DebtReminderIT.qa11/qa12/qa27` đỏ trên DB của `qa-db.sh` y hệt `origin/main`, xanh trong `qa-full.sh`; không do V21.
AC: đăng ký lưu đúng hộ (từ tài khoản), giờ đến, biển chuẩn hóa D38 (qa01, qa02); từ chối dữ liệu sai, khóa lạ, body quá 16 KB (qa03, qa04, qa23); cửa sổ giờ theo giờ VN (qa05); trần 10 mỗi hộ mỗi ngày kể cả đua đồng thời (qa06, qa07); hộ INACTIVE 409 và đọc lại trạng thái dưới khóa (qa08, qa09); 401/403, ACCOUNTANT 403, cư dân chỉ thấy hộ mình, ADMIN thấy mọi hộ, đường dẫn mã hóa không mở rộng quyền (qa10–qa12, qa20); không PII trong log, audit, body lỗi (qa13); audit cùng transaction, lỗi audit thì hoàn tác (qa14); ẩn và dọn đúng mốc 30 ngày (qa11, qa15, qa21); schema V21 và nâng cấp từ V20 (qa16, qa17); phân trang đúng (qa11, qa22)
QA: bluemoon-verifier (Sonnet) ba lượt (754ea39 PASS qa01–qa19; c1e729d tìm ra qa22 yếu và thiếu ca biên 16.384/16.385; 2eb5640 PASS 23 ca, mọi đột biến đỏ đúng ca). Prepass Codex gpt-6.2-sol: 28 CÓ, 11 YẾU, 6 THIẾU (rủi ro làm tròn microsecond qua ngày đã được worker sửa). Review Opus 5.5: lượt 1 ĐẠT KÈM LƯU Ý (Q1 trần body, N1–N6), lượt sửa 1 ĐẠT; vòng sửa 2 chỉ sửa test, kiểm bằng đột biến của verifier, không có lượt Opus riêng. Vòng sửa dùng 2/2.
Người nhận đầu ra: Sơn (UI thuộc V2-60); Kiệt phụ trách task
Xác nhận quyết định: D50; Sơn duyệt hợp đồng (G1) ngày 12/12/2026 sau phỏng vấn Q1–Q12; Kiệt đồng ý theo lời Sơn; chưa có văn bản của Quân, Tuấn, PO/giảng viên
Lệch ngoài mô tả hợp đồng (đã duyệt trong lúc làm): qa16 dùng `DataAccessException` kèm mã MySQL 3819/1406/1452 thay cho `DataIntegrityViolationException`; qa09 quan sát chờ khóa bằng `information_schema.PROCESSLIST` (trạng thái `statistics`, hạn 10 giây) vì user QA không có quyền `performance_schema`; qa12 phần ADMIN dùng MockMvc; qa14 `doThrow` trên đối tượng đích; ẩn danh POST không CSRF theo hành vi chung (không kiểm); thêm trần body 16 KB (400 `VALIDATION`) ngoài hợp đồng gốc theo review Opus, Sơn duyệt.
Chưa kiểm, lỗi còn lại: restore thật và bản sao lưu (tên và biển còn trong backup sau 30 ngày; V2-R3); UI và điện thoại thật (V2-60); vai Bảo vệ không có nên PBI-009 chỉ đạt một phần; tên khách chấp nhận ký tự điều khiển, RTL, ZWJ (Sơn chốt giữ, UI phải escape); deadlock có thể xảy ra khi cùng một user gửi phản ánh và đăng ký khách đồng thời (thứ tự khóa ngược nhau, InnoDB hủy một bên: 500, rollback sạch; đã ghi comment `ponytail:`); đếm trần dựa vào thứ tự câu lệnh ở REPEATABLE READ (đã ghi comment); `server.tomcat.max-swallow-size` 32 MB đọc bỏ phần body thừa sau 400 (cấu hình có từ trước); chưa đối chiếu từng dòng ERROR trong log IT; `CurrentAccountFilter` và chuyển hộ hoặc khóa tài khoản khi đang có đăng ký chưa kiểm; V21 và V2-R6 cùng cần số migration: ai merge sau phải đổi số.
Kết luận: tick theo bằng chứng trên, kèm các điểm trên.
```

### V2-41 — mượn dụng cụ dùng chung (backend) — 12/12/2026 (đã tick)

- Phạm vi theo D51: `POST/GET /api/v1/equipment`, `POST /api/v1/equipment/{id}/stop`, `GET /api/v1/equipment-bookings`, `POST /api/v1/equipment-bookings/{id}/return` (ADMIN); `GET /api/v1/resident/equipment?date=`, `POST/GET /api/v1/resident/equipment-bookings`, `POST /api/v1/resident/equipment-bookings/{id}/cancel` (RESIDENT); migration `V22`; không UI (V2-60).
- Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần), cây `backend/` `ceadc12fb1af`, verifier chạy: `qa-full.sh` 534 unit, 453 integration, 0 lỗi, 8 bỏ qua (cần quyền tạo schema); 8 ca đó chạy riêng 8/8; `EquipmentIT` riêng 22/22, 0 bỏ qua.
- AC: hai đơn trùng khung giờ chỉ một thành công (`qa05`, `qa06`); hủy đúng quyền (`qa09`, `qa10`, `qa18`); ghi nhận trả (`qa11`, `qa12`); 401/403/chéo hộ (`qa18`, `qa19`); audit cùng transaction (`qa20`); audit không PII (`qa01`, `qa02`, `qa09`, `qa11`; STOPPED chỉ đọc code); log không PII chỉ kiểm tĩnh (module không ghi log, đơn không chứa PII), chưa có test; FR-EQP-001 đến 005 trong SRS. Đột biến bỏ `FOR UPDATE` ở khóa hộ: `qa08` đỏ.
- QA: `qa01`–`qa22` đạt, V-01 đến V-05 đạt (V-05 ở lượt trước, phần khóa không đổi).
- Lỗi đã bắt và sửa (2 đợt): verifier thấy `qa17`, `qa22` assert yếu hơn checklist; review Opus (đạt, không lỗi chặn) thấy cư dân không có hộ nhận 400 thay vì 403 ở danh sách và `date` nhận năm 0000.
- Review Opus đã xem cả phần code sửa sau review (cây `ceadc12fb1af`): đạt.
- Người làm: Claude viết code (task M, không có `self_review.md`); prepass Codex `gpt-6.2-sol` không ra báo cáo (màn hình worker báo model quá tải), chạy lại bằng `gpt-6-luna`: 22 CÓ, 5 YẾU, 0 THIẾU; Opus xem báo cáo, không có điểm phải sửa.
- Commit/PR: chưa commit; nhánh `feat/v2-41-muon-dung-cu`, nền `63f9445`. Người nhận: Kiệt (phụ trách). Quyết định: D51, Sơn duyệt G1; Kiệt đồng ý theo lời Sơn.
- Chưa kiểm: điện thoại và UI (V2-60); restore/backup (V2-R3); CI; thứ tự và tập khóa của `GET /equipment`; thứ tự `HOUSEHOLD_INACTIVE` trước `NOT_FOUND`; deadlock thật giữa đặt ca và luồng khóa `users` rồi `households` (chỉ suy luận, giống D50); hủy hoặc trả đồng thời với đặt cùng món có thể deadlock (500, rollback); PBI-019 và US-037 ghi "v1.0" nhưng làm ở v2 (D49, chưa có văn bản của Quân, Tuấn, PO); ca `tests/` và diagram v2 chưa làm; `V22` trùng số dự kiến của V2-R6, ai merge sau phải đổi.
- Kết luận: tick theo bằng chứng trên, kèm các điểm chưa kiểm.

### V2-52 — sổ thu chi quỹ (backend) — 13/12/2026 (đã tick)

- Phạm vi theo D52, D53: `POST/GET /api/v1/funds`, `POST /api/v1/funds/{id}/approve|reject|stop|reopen`, `POST/GET /api/v1/funds/{id}/entries`, `PUT/DELETE /api/v1/fund-entries/{id}`, `POST /api/v1/fund-entries/{id}/approve|reject|cancel`; migration `V23`; không công bố (V2-51), không UI.
- Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần), SHA `ad7431c`, verifier chạy: `qa-full.sh` 534 unit, 475 integration, 0 lỗi, 9 bỏ qua (cần quyền tạo schema), TREE `12b41a1fea97`; `FundIT` trên DB `qa-db.sh` 22/22, 0 bỏ qua (gồm `qa18`). 8 ca bỏ qua còn lại đã chạy xanh ở `e979bbc`; từ đó chỉ `FundIT` đổi. Worker cùng SHA: 534 unit, `FundIT` 22/22.
- AC: số dư = đầu + thu − chi trên khoản đã duyệt (`qa06`); `BigDecimal` (`qa06`, số 19 chữ số); kế toán ghi, ADMIN duyệt (`qa15`); khoản đã duyệt chỉ hủy kèm lý do (`qa07`, `qa09`); số âm có cảnh báo (`qa06`); duyệt đồng thời không tính hai lần (`qa10`, `qa11`); 401/403 (`qa15`), chéo hộ không áp dụng (RESIDENT 403); audit cùng transaction (`qa16`), audit không chứa chữ tự do (`qa22`); log không PII chỉ kiểm tĩnh (gói `fund` không ghi log), chưa có test; FR-FND-001 đến 005 trong SRS.
- QA: `qa01`–`qa20` đạt, V-01 đến V-05 đạt. Đột biến bỏ `FOR UPDATE` ở khóa quỹ: `qa13`, `qa20` đỏ; bỏ điều kiện status/version hoặc guard status: `qa11` đỏ.
- Lỗi đã bắt và sửa: prepass thấy 46 assert yếu, 8 thiếu; vòng sửa 1 làm chắc 9 nhóm rủi ro cao (không phải toàn bộ); verifier thấy `qa08`, `qa10`, `qa14`, `qa15` yếu hơn checklist (vòng sửa 2). Cả hai vòng chỉ đổi `FundIT`. Review Opus (ở `e979bbc`): đạt, không lỗi chặn; code sản phẩm không đổi sau review.
- Người làm: Codex `gpt-6.1-terra` viết code (lượt đầu dừng sau migration, được nhắn làm tiếp); prepass Codex `gpt-6.2-sol`: 32 CÓ, 46 YẾU, 8 THIẾU (dùng làm đầu vào, không phải bằng chứng).
- Commit/PR: 8 commit code và 1 commit tài liệu trên `feat/v2-52-so-quy`, nền `28f53f6`; PR vào `main`. Người nhận: Sơn. Quyết định: D52, D53, Sơn duyệt G1.
- Bàn giao cho V2-51: khóa dòng quỹ (`FundStore.lock`) rồi mới ghi `locked_through`, chỉ cho tăng; chỉ công bố quỹ đã duyệt, G1 quyết quỹ STOPPED và khoản còn chờ trong tháng công bố (sẽ treo); thêm khóa vào DTO `Fund` phải sửa assert 10 khóa; mô tả và loại chi phí là chữ tự do, có thể chứa PII, UI phải escape.
- Chưa kiểm: CI (skip `qa18` và các ca nâng cấp vì thiếu quyền tạo schema); đăng nhập thật bằng ACCOUNTANT/ADMIN (test dựng principal); UI (chưa có task); restore/backup (V2-R3); chưa có test: `GET /funds` với tham số lạ, id sai kiểu trên URL, hai request tạo cùng tên quỹ chạy song song (chỉ có ca tuần tự qua unique của DB); đột biến bỏ guard status ở DELETE làm `qa11` đỏ chỉ vì mẫu chờ khóa chứa chính guard, nên lớp điều kiện thứ hai của DELETE chưa được chứng minh (lớp thứ nhất là khóa dòng quỹ); `DebtReminderIT` `qa11/qa12/qa27` đỏ khi worker chạy gộp sáu lớp ở `36e3d07` (không chạy lại kiểu gộp ở SHA sau), xanh trong `qa-full.sh` và khi verifier chạy riêng ba ca trên DB `qa-db.sh`; khối V2-40 đã ghi ba ca này đỏ trên DB đó với `origin/main` nguyên bản; hai khoản trùng cùng được duyệt thì tính hai lần (chọn ở G1); D52, D53 chưa có văn bản của Quân, Tuấn, Kiệt, PO; `V23` phải kiểm lại nếu V2-R6 merge trước.
- Kết luận: tick theo bằng chứng trên, kèm các điểm chưa kiểm.

### V2-52 — giao diện sổ thu chi quỹ (frontend) — 14/12/2026

- Phạm vi: `/admin/funds`, `/accountant/funds` theo `bluemoon-fund-ledger-refined.html`, chỉ frontend; không đổi API, schema, quyền. Chưa có công bố theo tháng và báo cáo cư dân (PR riêng, V2-51).
- TREE mã `2faffbaf3735`, nền `7dc271d`: người viết chạy `npm test` 74 file, 778/778 (nền 674), `npm run build` đạt. Verifier: `qa01`–`qa30` đạt sau 2 vòng sửa, xác nhận cuối ở TREE `4821599f` (sau đó chỉ đổi một ký tự ẩn trong test thành `\u202E`); `FundIT` 22/22 và `FundPublicationIT` 20/20 trên MySQL dùng một lần (backend không đổi).
- Lỗi đã bắt và sửa: verifier thấy 11 ca assert yếu (vòng 1) và `qa07` thiếu cắt chữ ô lý do (vòng 2); review Opus (ở TREE `7a3e368e`, không xem hai sửa sau đó): không lỗi chặn, đã sửa tên quỹ chưa lọc ký tự đảo chiều trong ô chọn và nút form bật khi chưa tải được mốc khóa.
- E2E, giới hạn: `tests/report/v2-52-fund-ledger.md` mục 4. Chưa chạy CI, chưa deploy.
- Cập nhật 15/12/2026: merge qua PR #136 (`6e048c4`); CI `Backend`, `Frontend` và job `deploy` trên `main` đạt.
- Người làm: Claude viết code (Sơn chốt không dùng Codex, không prepass). Người nhận: Sơn.

### V2-51 — giao diện công bố theo tháng và báo cáo cư dân (frontend) — 15/12/2026

- Phạm vi: tab "Công bố theo tháng" ở `/admin/funds`, `/accountant/funds` (kế toán chỉ đọc) và `/resident/funds`, theo `bluemoon-fund-ledger-refined.html`; chỉ frontend, không đổi API, schema, quyền.
- TREE mã `243862c4671b`, nền `6e048c4`: `npm test` 75 file, 820/820 (nền 778), `npm run build` đạt. Coverage (v8 3.2.7, cài `--no-save`) trên `screens/funds` và `api/funds.ts`: dòng 98,56%, nhánh 96,49%, hàm 92,59%. Lượt coverage đầu có ca `equipment-qa-routes` UIQ-02 đỏ, chưa rõ nguyên nhân (diff không đụng phần mượn dụng cụ; chạy riêng 16/16, lượt coverage sau 820/820).
- Verifier: `qa01`–`qa22` đạt sau 1 vòng sửa (vòng 1: `qa21` thiếu assert nút cấp quỹ); `FundIT` 22/22, `FundPublicationIT` 20/20, unit 534/534 (backend không đổi). Review Opus: không lỗi chặn; đã sửa 3 lưu ý (404 cũ dựng lại thông báo, câu lỗi tháng của báo cáo, tiêu đề chế độ demo).
- Đổi một assert cũ: `s11-ui-session` từng cấm cư dân có link tên "Báo cáo"; nay chỉ cho đúng `/resident/funds`, không link nào tới `/reports` hay `/admin/reports`.
- E2E và giới hạn: `tests/report/v2-51-fund-publications.md` mục 5. Chưa chạy CI, chưa deploy.
- Cập nhật 15/12/2026: merge qua PR #137 (`599dfcf`); CI `Backend`, `Frontend` và job `deploy` trên `main` đạt.
- Người làm: Claude viết code (không Codex, không prepass). Người nhận: Sơn; V2-51 đồng phụ trách với Quân.

### V2-60 — UI phí xe/import, thông báo, phản ánh — 13/12/2026 (đã tick)

- Phạm vi: chỉ `frontend/`. Lượt 1: panel import và màn đơn giá (PR #89, merge `e209046`). Lượt 2: sổ phương tiện (PR #122), thông báo, nhắc nợ và nút QR (PR #123), phản ánh kèm ảnh (PR #124), `main` `55127c3`.
- Lệnh và kết quả: `tsc -b`, `npm test` 465/465 (61 file), `npm run build` đạt trên cây code của `55127c3`; CI và deploy Vercel của merge #124 đạt. Không chạy lại test backend (không đổi `backend/`).
- AC "chạy với backend thật": QA Codex trên bản ghép ba nhánh, backend dựng từ mã nguồn và MySQL dùng một lần, 360 và 1280 px: 12/12 ca đạt; lượt 1 Sơn thử trên backend dev.
- AC "theo quyền server": ca G1 (route theo vai, URL sai vai hiện 403) và G2 (hộ ngừng hoạt động, ba lệnh ghi trả 409) đạt; review Opus phần code đạt.
- AC "dùng được trên điện thoại" (NFR-006): theo lời Sơn ngày 13/12/2026, đã thử trên điện thoại thật và đạt. Không ghi model máy, trình duyệt, môi trường, kết quả từng bước; không lưu ảnh.
- AC "PR frontend riêng": lượt 2 đạt (ba PR); lượt 1 đi chung PR #89 với V2-12 (lệch so với AC).
- Người làm: thành viên nhóm viết ba nhánh lượt 2; Codex QA và sửa lỗi; Claude review, ghép và viết tài liệu. Người nhận: Sơn (Kiệt giao lại UI ngày 11/12/2026).
- Chưa kiểm, còn mở: giới hạn body của Vercel/Funnel khi gửi 3 ảnh 5 MB; backend công khai chưa được đối chiếu với ba màn mới; `sessionStorage` của V2-23 không xóa khi đăng xuất và các tab không đồng bộ tài khoản (có sẵn từ trước); ADMIN ở màn Thu phí thấy "Chỉ xem"; phần đối chiếu công nợ tải lỗi thì che cả QR hợp lệ.
- Kết luận: tick theo bằng chứng trên và lời Sơn về điện thoại thật, kèm các điểm chưa kiểm.

### V2-51 — công khai quỹ theo tháng (backend) — 13/12/2026 (đã tick)

- Phạm vi theo D52, D54: `POST/GET /api/v1/funds/{id}/publications`, `POST /api/v1/funds/{id}/publications/{month}/hide`, `GET /api/v1/resident/funds`, `GET /api/v1/resident/funds/{id}/reports/{month}`; migration `V24__fund_publications.sql`; FR-FND-006 đến 009. Không UI, không thông báo.
- Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần, nền `06f7c06`): `qa-full.sh` trên nội dung code cuối (TREE `9691a549ab02`): 534 unit, 495 integration, 0 lỗi, 10 bỏ qua (cần quyền tạo schema). Verifier chạy độc lập `qa-full.sh` và `FundPublicationIT` 20/20 (gồm `qa18`) ở TREE `35d3717de527`; sau đó chỉ một assert của `qa09` đổi về đúng bản verifier đã đạt trước đó, verifier không chạy lại. Codex chạy `FundPublicationIT` 20/20 sau thay đổi đó.
- AC: số dư đầu + thu − chi = cuối (`qa01`, `qa02`); ADMIN chọn quỹ, công bố theo tháng (`qa01`, `qa06`, `qa08`, `qa12`); tháng đã công bố bị khóa (`qa03`, `qa07`, `qa19`); cư dân chỉ thấy tháng đang hiện (`qa09`, `qa19`); 401/403 (`qa11`, `qa12`), chéo hộ không áp dụng (mọi cư dân cùng xem, C9); audit cùng transaction, không chữ tự do (`qa14`, `qa19`).
- "Không suy từ tiền thu phí": **không có test**, chỉ kiểm tĩnh (SQL mới chỉ đọc `funds`, `fund_entries`, `fund_publications`; verifier và review xác nhận). Sơn chấp nhận bằng chứng này ngày 13/12/2026. Log không PII cũng chỉ kiểm tĩnh.
- QA V-01 đến V-05 đạt. Đột biến: bỏ `FOR UPDATE` thì `qa15`, `qa16` đỏ (đỏ do mẫu câu chờ khóa không còn khớp); bỏ điều kiện `locked_through<?` thì `qa07` đỏ; trả tiền dạng số JSON hoặc sắp theo `id` thì `qa01`/`qa10` đỏ.
- Lỗi đã bắt và sửa (chỉ test): `qa01`, `qa02`, `qa10`, `qa20` assert yếu (vòng 1); `qa09` bị nới ở vòng 1, khôi phục ở vòng 2. Hệ quả: `qa09` đòi DB test không có quỹ công bố nào khác. Review Opus (TREE `5ce8afd7`): đạt, không lỗi chặn; code sản phẩm không đổi sau review.
- Người làm: Claude viết code và test lượt đầu (theo bảng G1); từ vòng sửa, Sơn chuyển sang Codex. Prepass `gpt-6.2-sol`: 53 CÓ, 29 YẾU, 4 THIẾU (đầu vào, không phải bằng chứng).
- Commit/PR: 1 commit code và 1 commit tài liệu trên `feat/v2-51-cong-khai-quy`, nền `06f7c06`; PR vào `main`.
- Người nhận: Quân (Sơn báo đã đồng ý ở G1). Quyết định: D52, D54.
- Chưa kiểm: CI (bỏ qua các ca cần quyền tạo schema, gồm `qa18`); đăng nhập thật (test dựng principal); UI (chưa có task); restore/backup (V2-R3). D52, D54 chưa có văn bản của Quân, Tuấn, Kiệt; PO/giảng viên chưa xác nhận.
- Lưu ý vận hành: mô tả khoản chi là chữ tự do, mọi cư dân đọc được; ADMIN phải đọc danh sách khoản trước khi công bố, ẩn sau không thu hồi được nội dung đã đọc.

### V2-R6 — race đổi mật khẩu và đăng nhập đồng thời (backend) — 13/12/2026 (đã tick)

- Phạm vi theo D34: migration `V25` (`users.password_version INT NOT NULL DEFAULT 0`), đổi mật khẩu tăng phiên bản, `CurrentAccountFilter` từ chối session lệch phiên bản. API không đổi; không UI.
- Lệnh và kết quả (JDK 21, MySQL 8.4 dùng một lần), SHA `94b1cb4`, verifier chạy: `qa-full.sh` 534 unit, 503 integration, 0 lỗi, 11 bỏ qua (cần quyền tạo schema); 11 ca đó chạy riêng trên DB `qa-db.sh`: 11/11; `PasswordChangeIT` 13/13, 0 bỏ qua. Worker cùng SHA: 534 unit, 92 IT của 5 lớp.
- AC: session lệch phiên bản bị từ chối (`qa01`, `qa03`, `qa03b`); đua với đăng nhập đồng thời (`qa01`, `qa02`, log SQL cho thấy login chờ khóa dòng); migration giữ dữ liệu (`qa06`, 4 ca nâng cấp); session serialize trước deploy vẫn đọc được (`qa07`); không lộ phiên bản trong response (`qa04`).
- QA: `qa01`–`qa08` đạt, V-01 đến V-06 đạt. Đột biến bỏ vế so phiên bản: `qa01`, `qa03`, `qa03b` đỏ; bỏ lệnh tăng phiên bản: `qa01`, `qa04` đỏ.
- Lỗi đã bắt và sửa (1 vòng, chỉ đổi test): 4 ca nâng cấp cũ đỏ vì so `SELECT * FROM users` (chúng bị bỏ qua trong `qa-full.sh`, verifier chạy riêng mới thấy); thêm `qa03b` và assert body 401, phiên bản sau đổi đồng thời theo review Opus. Review Opus xem tới `e71a75c`: không lỗi chặn ở code sản phẩm; phần test thêm sau đó do coordinator đọc và verifier kiểm, Opus không xem lại.
- Người làm: Codex viết code; prepass Codex `gpt-6.2-sol`: 23 CÓ, 9 YẾU, 6 THIẾU (đầu vào cho review).
- Bàn giao UI: cookie lệch làm `POST /login` đầu tiên trả 401 "Chưa xác thực"; lần sau token cũ nhận 403 và `frontend/src/api/client.ts` tự lấy token mới (đọc code, chưa chạy thử).
- Commit/PR: 2 commit code và 1 commit tài liệu trên `feat/v2-r6-phien-ban-mat-khau`, nền `1527987`; PR vào `main`. Người nhận: Sơn; Tuấn (ghi ở PLAN mục Q2-17) chưa được báo. Quyết định: D34, Sơn duyệt G1.
- Chưa kiểm: CI (skip các ca nâng cấp vì thiếu quyền tạo schema); deploy thật với session đang sống; vô hiệu và mở lại account không tăng phiên bản chưa có ca test; sau 401 đầu tiên chỉ kiểm bằng đăng nhập mới, chưa gửi lại cookie lệch; POST thiếu hoặc sai CSRF nhận 403 trước (suy từ thứ tự filter, chưa test); ca `tests/` và diagram chưa làm; UI. Lỗi còn lại: xem ARCHITECTURE. Nợ test: assert số migration mới nhất và so `SELECT *` trên `users` sẽ đỏ ở migration kế tiếp chạm `users`.
- Kết luận: tick theo bằng chứng trên, kèm các điểm chưa kiểm.

### V2-R4 — sửa hồ sơ trạng thái v1 (chỉ tài liệu) — 15/12/2026

```
Task: V2-R4
Commit/PR: nhánh docs/v2-r4-ho-so-v1, nền 599dfcf; lúc ghi khối này chưa commit
Lệnh và kết quả: git diff --name-only, git merge-base --is-ancestor, gh pr view 38/136/137, gh run list/view, grep câu trạng thái cũ trong docs/ và tests/; không chạy mvn/npm vì không đổi code
AC: rà và cập nhật dòng trạng thái v1 đã cũ (S09, S06 UI, S15, danh sách tài khoản ADMIN, SRS, PLAN sprint 2, REQUIREMENTS, V2-51/V2-52 UI); chỉ dẫn bằng chứng S08, S10, S11, S12; không đổi ô tick nào của v1
QA: bluemoon-verifier, qa01–qa05 PASS trên cây 2ce516e sau 1 vòng sửa (qa04: một dòng "chưa merge" còn sót; qa05 vòng 1 báo FAIL do verifier đọc sai, cây không đổi). Không review Opus (chỉ tài liệu)
Người nhận đầu ra: Sơn
Xác nhận quyết định: Sơn duyệt hợp đồng ngày 15/12/2026
Chưa kiểm, lỗi còn lại: cài trên máy người khác và PO chấp nhận (V2-R1) chỉ dựa trên lời Sơn; docs/ui-wireframe-guide/ nằm ngoài git nên dòng cập nhật ở đó chỉ có trên máy Sơn; chưa rà các tiêu đề "(chưa tick)" của v2 trong VALIDATION và tests/report/v2-22-receipts.md
Kết luận: tick
```

### V2-R7 — vẽ lại draw.io lỗi thời — 15/12/2026

```
Task: V2-R7
Commit/PR: nhánh docs/v2-r7-drawio, nền 74842b6; lúc ghi khối này chưa commit
Lệnh và kết quả: tests/diagrams/check_drawio.py trên 15 file activity+sequence đạt (không kiểm bố cục, hình dạng node, chỗ fragment đóng); render cả 15 file bằng engine viewer của draw.io 32.8.8 trong Chrome headless; 17 khối mermaid render được bằng mermaid 11
AC: 8 file khớp bản .md và đã gỡ nhãn; mở được bằng draw.io (engine viewer); mermaid render được
QA: bluemoon-verifier qa01–qa06 PASS trên cây 679b563 (tự viết script đối chiếu 15/15; thử đột biến). Sau QA, người điều phối thêm vào check_drawio.py việc kiểm message đúng nhánh alt/else (verifier chỉ ra điểm mù), tự chạy lại 15/15 và đột biến; phần thêm này chưa qua verifier
Người nhận đầu ra: Sơn
Xác nhận quyết định: Sơn giao toàn quyền ngày 15/12/2026
Chưa kiểm, lỗi còn lại: chưa mở bằng ứng dụng draw.io desktop (hộp thoại mở app lần đầu chặn chạy không người); bố cục chỉ soát bằng mắt (advisor Opus 1 lượt, sửa theo, không soát lại toàn bộ); sơ đồ deployment/use case chưa đối chiếu code; nhãn "Chuyển đi / Cập nhật" ở ad-02 tràn mép swimlane (có từ trước)
Kết luận: tick
```

### V2-R2 — baseline 10.000 hồ sơ — 15/12/2026

```
Task: V2-R2 (phụ trách: Tuấn; làm thay theo yêu cầu của Sơn)
Commit/PR: nhánh test/v2-r2-baseline; mã được đo fa17d47 (main trước migration V12)
Lệnh và kết quả: mvn package tại fa17d47: 480 test, 0 fail; tests/perf/v2-r2/run.sh trên MySQL 8.4 dùng một lần: 15 ca x 2 mức dữ liệu; p95 cao nhất 504,3 ms, max cao nhất 506,8 ms
AC: 10.000 hồ sơ giả; tra cứu cư dân và danh sách khoản thu; máy, cấu hình, query, EXPLAIN, p95, max. Chi tiết: tests/report/v2-r2-baseline.md
QA: bluemoon-verifier qa01–qa06 PASS sau 2 vòng sửa báo cáo và EXPLAIN (vòng 1: thiếu EXPLAIN, 3 câu sai). Verifier tự build jar và đo lại, mọi ca dưới 3.000 ms
Review rủi ro: không chạy riêng; diff chỉ có tests/ và tài liệu, không đổi mã sản phẩm
Người nhận đầu ra: Tuấn (chưa báo); V2-70 dùng baseline này
Xác nhận quyết định: Sơn giao toàn quyền ngày 15/12/2026; ngưỡng theo Q2-16/D34
Chưa kiểm, lỗi còn lại: "máy demo" là máy của Sơn, Tuấn chưa xác nhận; DB trên tmpfs (không có I/O đĩa); chưa đo đồng thời, qua trình duyệt/TLS/Funnel, XLSX; payment_credit_allocations rỗng; một plan câu đếm C06 trong explain.txt là covering lookup còn SQL thật là lookup thường; ngoại suy khi vượt 120.000 hóa đơn chưa đo
Kết luận: tick
```

### Bổ sung bộ ca & báo cáo kiểm thử V2-R6, V2-40 UI, V2-41 UI — 16/12/2026

```text
Task: V2-R6, V2-40 (UI), V2-41 (UI) — Bổ sung bộ ca và báo cáo kiểm thử trong tests/
Commit/PR đã merge vào main:
  - V2-R6: PR #142 (2a34ded, tests/cases/v2-r6-password-version.md) và PR #143 (d7b8965, tests/report/v2-r6-password-version.md)
  - V2-40 UI: PR #144 (08358de, tests/cases/v2-40-visitors.md) và PR #145 (20a6348, tests/report/v2-40-visitors.md)
  - V2-41 UI: PR #146 (2987f7c, tests/cases/v2-41-equipment-bookings.md) và PR #147 (21e5e79, tests/report/v2-41-equipment-bookings.md)
Ghi chú: Phần thử nghiệm trên điện thoại thật cho màn khách thăm và mượn dụng cụ đã được thực hiện bổ sung trong lượt V2-71 (16/12/2026).
```

### V2-R5 — chạy lại lỗi mở và kiểm UI chưa kiểm — 16/12/2026

```text
Task: V2-R5 (phụ trách: Tuấn) — Chạy lại BUG-001 đến BUG-003 và kiểm S06 UI, S09 UI→API, S10 UI 360px
Commit/PR: kiểm trên main@40105db; PR #148 (9d97c08, tests/cases/v2-r5-bug-recheck-and-ui.md, 12 ca VR5-01.1–VR5-04.3) và PR #149 (3ae53a1, tests/report/v2-r5-bug-recheck-and-ui.md), đã merge vào main
Lệnh và kết quả: 10/12 Đạt (83,33%), 2 Không đạt. Vitest mục tiêu 11 tệp S06/S09/S10: 11/11 tệp, 80/80 test Pass (10.86s). Playwright MCP nối backend JAR thật (127.0.0.1:8080) và MySQL 9.7.4 (127.0.0.1:3322, +00:00).
AC:
  - Chạy lại BUG-001 (VR5-01.1 Không đạt — vẫn tái hiện): GET /api/v1/system/info (200) và GET /api/v1/accounts (401) đều trả X-Request-Id nhưng 0 dòng log mới trên tổng 78 dòng log ứng dụng.
  - Chạy lại BUG-002 (VR5-01.2 Không đạt — còn lệch tài liệu): runtime ADMIN mở /accountant/fee-rates trả 200 OK chế độ chỉ đọc khớp D25, nhưng tests/cases/routes.md mục ROUTE-20.ADMIN vẫn kỳ vọng 403.
  - Chạy lại BUG-003 (VR5-01.3 Đạt — đã đóng): 0 vết tools/dev trong tests/README.md; scripts/ có đủ dev-all.sh, free-dev-ports.sh, seed-demo.mjs, mock-email.sh.
  - S06 UI, S09 UI→API, S10 UI 360px (VR5-02.1–VR5-04.3 Đạt): cư dân khai báo tạm vắng (PENDING), ADMIN gợi ý GET /api/v1/residents/suggest?q=Ho (200), duyệt (TEMPORARILY_ABSENT) và xác nhận trở về (RESIDING, audit RESIDENT_RETURNED), Escape đóng modal, 360×800 không tràn ngang; S09 thu tiền mặt 150.000đ + 50.000đ + hủy phiếu 200 (VOIDED, audit RECEIPT_RECORDED/RECEIPT_VOIDED, dư nợ về 250.000đ); S10 /resident/invoices và /resident/invoices/1 ở 360×800 sáng/tối (docScrollWidth=345 <= 360, lọc PARTIALLY_PAID, 0 request ghi, không lộ người thu/lý do hủy gốc). Đã ghi docs/VALIDATION.md.
Chưa kiểm, lỗi còn lại: BUG-001 vẫn mở; tests/cases/routes.md (ROUTE-20.ADMIN) chưa đồng bộ lại theo D25; không chỉnh sửa mã sản phẩm trong lượt kiểm này.
Kết luận: tick (đã hoàn thành chạy lại BUG-001–003, kiểm S06/S09/S10 UI và cập nhật VALIDATION, kèm ghi nhận 2 ca Không đạt còn mở).
```

### V2-71 — E2E, hồi quy v1 và thử nghiệm điện thoại thật — 16/12/2026

```text
Task: V2-71 (WBS 3.3.1.2, phụ trách: Tuấn; cả nhóm) — E2E, hồi quy v1, gói local và thử nghiệm điện thoại thật
Commit/PR: kiểm trên main@9d97c08; PR #150 (7dc1223, tests/cases/v2-71-e2e-acceptance.md, 13 ca E2E2-01.1–E2E2-05.2) và PR #151 (21f3777, tests/report/v2-71-e2e-acceptance.md), đã merge vào main
Lệnh và kết quả: 10/13 Đạt (76,92%), 2 Không đạt, 1 Chưa thực thi.
  - Frontend hồi quy (E2E2-01.1 Đạt): `npm test -- --maxWorkers=1` đạt 75/75 tệp, 820/820 test Pass (300.79s); `npm run build` (tsc -b && vite build) Pass (3.86s).
  - Backend Unit trên Windows (E2E2-01.2 Không đạt): Surefire 532/534 Pass, 2 error tại BackupCliSafetyTest (Files.setPosixFilePermissions không hỗ trợ trên Windows); loại trừ lớp này (`-Dtest=*Test,!BackupCliSafetyTest`) đạt 531/531.
  - Backend Integration trên MySQL 9.7.4 cục bộ (E2E2-01.3 Không đạt): `-Pintegration verify` có quyền CREATE DATABASE (0 skip) đạt 499/503, 3 failure + 1 error (`NotificationIT.schemaRejectsEveryInvalidTargetAndForeignKey:176`, `DebtReminderIT.qa11` SQL 3D000 No database selected, `qa12:364`, `qa27:506`).
  - E2E backend thật (E2E2-02.1–E2E2-04.3 Đạt): Luồng 1 (nhắc nợ 410.000đ → POST /api/v1/resident/payment-requests 201 → kế toán xác nhận CONFIRMED, phiếu thu #1 QR_SIM POSTED, debt_after=0 → biên lai /accountant/receipts/1 và /resident/receipts/1); Luồng 2 (cư dân gửi phản ánh kèm ảnh PNG 1.035 byte 201 → ADMIN tải ảnh 200, phân công "Tổ kỹ thuật điện nước" IN_PROGRESS → COMPLETED → cư dân thấy "Đã hoàn thành" và 2 thông báo tiến độ); Luồng 3 (cách ly chéo hộ 3/3 HTTP 404, RBAC 3 vai trò 7/7 HTTP 403); gói local `scripts/` (`node --check scripts/seed-demo.mjs` = 0).
  - Thử nghiệm điện thoại thật qua Wi-Fi LAN (E2E2-05.1 Đạt): kiểm trên điện thoại thật qua Vite proxy nối backend thật, đạt đủ 5 mục kiểm tra; DB bluemoon_v271_e2e ghi nhận payment_requests #2 (410000, CANCELLED), feedback #2 (NEW) kèm feedback_images #2 (image/jpeg, 1.412.953 byte), visitors #1, equipment_bookings #1 (BOOKED), 22 dòng audit_log.
Chưa kiểm, lỗi còn lại (E2E2-05.2 Chưa thực thi): chưa đo hiệu năng sau v2 (V2-70); chưa chạy lại BackupCliSafetyTest và `-Pintegration` trên host Linux/MySQL 8.4 sạch để chốt 4 lỗi IT; chưa đo giới hạn thân request qua Vercel/Funnel và chưa ghi model/trình duyệt điện thoại; chưa lập biên bản nghiệm thu và chưa có xác nhận chấp nhận lỗi mở của PO.
Kết luận: tick ngày 16/12/2026 theo xác nhận người dùng, kèm các điểm chưa kiểm/còn lại ghi ở trên.
```

### V2-70 — đo hiệu năng sau schema v2 — 19/12/2026

```
Task: V2-70 (phụ trách: Tuấn; worker thực hiện theo G1)
Commit/PR: mã sản phẩm được đo edbe40a; nhánh test/v2-70-performance
Lệnh và kết quả: ./mvnw -B -ntp package tại edbe40a (OpenJDK 21.0.9): 537 test, 0 fail (25.589 s); tests/perf/v2-70/run.sh trên MySQL 8.4.13 dùng một lần (tmpfs, buffer pool 128 MiB): 24 ca x 2 mức dữ liệu, mọi ca HTTP 200 và khớp (rows, total); lượt đo chính thức: mức A p95 cao nhất 84.1 ms / max 96.0 ms (R08), mức B p95 cao nhất 643.2 ms / max 652.5 ms (C01). Lượt đo độc lập thứ hai (build lại JAR từ 648b1d4, 537/537 test PASS): mức A p95 cao nhất 75.0 ms (R05) / max 84.5 ms (R07), mức B p95 cao nhất 533.3 ms / max 533.5 ms (C03)
AC: ≤3 giây với 10.000 hồ sơ; ghi máy, kịch bản, kết quả (lưu ý: Docker VM là 8 CPU / ~7,75 GiB, khác V2-R2 6 CPU / 3,8 GB; stack bluemoon-public chạy song song). Chi tiết: tests/report/v2-70-performance.md
QA: verifier độc lập đã chấm qa01, qa02, qa03, qa05 và phần phạm vi của qa06; qa04 và phần còn lại của qa06 do review rủi ro phủ
Review rủi ro: Claude review rủi ro: trước commit tài liệu này, diff chỉ thêm file trong tests/; bảng số liệu trong báo cáo khớp result JSON; 537 unit test và các lượt đo là kết quả chạy của worker, reviewer không chạy lại
Người nhận đầu ra: Tuấn (đồng ý nhận ngày 19/12/2026 theo Sơn báo lại; chưa xác nhận máy đo là máy demo)
Xác nhận quyết định: G1 Sơn duyệt 19/12/2026; Sơn chấp nhận lệch cấu hình so với V2-R2 ngày 19/12/2026; ngưỡng theo Q2-16/D34
Chưa kiểm, lỗi còn lại: Docker VM khác cấu hình V2-R2 (8 CPU / ~7,75 GiB vs 6 CPU / 3,8 GB) và bluemoon-public chạy song song nên không phải cấu hình giống hệt V2-R2; máy đo là máy của Sơn, Tuấn chưa xác nhận là máy demo Q2-16; DB trên tmpfs (không có I/O đĩa); chưa đo đồng thời, trình duyệt/TLS/Vercel/Funnel, XLSX, file import 50.000 dòng; payment_credit_allocations rỗng; V08 (archived=false) không đo tin nhắc nợ nào đang hiệu lực vì cả 25 tin nhắc nợ của hộ HO00001 đều đã lưu trữ; các endpoint danh sách v2 khác chưa có ca đo (notifications BQT, feedback, visitors, equipment, equipment-bookings, funds, payment-requests, imports/charges, agency-data-packages)
Kết luận: tick
```

### V2-R3 — Restore thật và timer — 23/12/2026

```text
Task: V2-R3 (phụ trách: Tuấn; Sơn) — bằng chứng S13 còn thiếu
Commit/PR: mã sửa script ở PR #161 (bc7f870, merge d7258fb); lượt kiểm chạy trên origin/main 7748be3
Máy: VM Azure Ubuntu 24.04 (B2als_v2), MySQL 8.4 qua compose, schema V1..V25, ổ backup LUKS + ext4; chỉ dữ liệu giả
Lệnh và kết quả:
  - Restore: scripts/restore-rehearsal.sh vào schema bluemoon_restore_s13_r3_03 bằng user riêng: REHEARSAL_SUCCESS 22/12 14:55:41Z -> 14:56:22Z, sha256 39a8f494d74c85e3ea502fdd935e0eb781c9b0155b223e6654f3be3009ed3865, 43 bảng / 77.042 dòng trước và sau cleanup
  - DB gốc: đếm dòng + CHECKSUM TABLE cả 43 bảng, trước = sau (không đổi) và gốc = bản restore
  - Timer: bluemoon-backup.timer tự chạy lúc 19:00:27Z (02:00 Asia/Ho_Chi_Minh 23/12), dispatcher ghi scheduled=true, catchup=false; BACKUP_SUCCESS 19:00:29Z sha256 5d9d1fd920d64c88fb752d2232a0ba463427bf21e4212229b7d426954969dce0; sha256sum -c dump.sql OK; last_scheduled_slot=2026-12-23
AC: restore vào schema cô lập trên MySQL 8.4 đạt; timer chạy đúng lịch; DB gốc không đổi
QA: Claude chạy lệnh trên VM qua az run-command; Sơn mở ổ LUKS. Không có verifier độc lập
Người nhận đầu ra: Sơn; Tuấn chưa được báo
Chưa kiểm, lỗi còn lại: VM thử, không phải host vận hành thật; mới quan sát một lượt theo lịch; chỉ restore bundle tạo tay, chưa restore bundle của lượt 02:00; ổ LUKS phải mở tay sau mỗi lần reboot, chưa mở thì không có backup; dispatcher chỉ kích hoạt khi lượt quét rơi đúng phút 02:00 (chu kỳ quét khoảng 61 giây, có thể lỡ); file trạng thái mẫu nằm ở /var/run nên mất khi reboot (trên VM đã đổi sang /var/lib/bluemoon); manifest ghi rows=17 vì đếm câu INSERT, không phải số dòng
Kết luận: tick
```
