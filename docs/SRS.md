# Đặc tả yêu cầu phần mềm (SRS) — BlueMoon Complex

**Phiên bản:** 0.2 — dự thảo rà soát

**Ngày đối chiếu:** 12/11/2026

**Trạng thái:** Chưa phê duyệt baseline; không đồng nghĩa đã nghiệm thu v1.

## 1. Mục đích, phạm vi và cách đọc

Tài liệu đặc tả yêu cầu v1 của hệ thống quản lý chung cư BlueMoon và làm căn cứ thiết kế, triển khai, kiểm thử và nghiệm thu. Yêu cầu mô tả **đích cần đạt**; sự hiện diện của endpoint hoặc mã nguồn không tự chứng minh yêu cầu đã được nghiệm thu. Trạng thái thực hiện và bằng chứng được theo dõi tại [TASKS](./sprint-1/TASKS.md) và [VALIDATION](./VALIDATION.md).

Phạm vi v1 theo WBS đã chọn gồm PBI-001–004, 006–008, 010–013, 015, 021–023, cùng CRUD hộ/nhân khẩu, kỳ thu và audit cần cho các luồng này. Các tính năng QR/VNeID, phí xe/tiện ích, ticket/phản ánh, khách thăm, mượn đồ, thông báo riêng và công khai quỹ không thuộc v1 theo WBS. Không coi nhãn v1 trong backlog cũ là quyết định mở rộng phạm vi.

Nguồn ưu tiên: [DECISIONS](./DECISIONS.md) cho quyết định đã xác nhận; [REQUIREMENTS](./REQUIREMENTS.md), [ARCHITECTURE](./ARCHITECTURE.md), [kế hoạch Sprint 1](./sprint-1/PLAN.md), hợp đồng từng task và bằng chứng triển khai. [SOURCE_REVIEW](./SOURCE_REVIEW.md) ghi các mâu thuẫn trong nguồn: mã US/RAW/traceability cũ không được ghép theo số thứ tự một cách máy móc. Khi tài liệu nguồn cũ chưa cập nhật sau quyết định mới, dùng quyết định mới đã duyệt và nêu rõ điểm chưa xác nhận.

## 2. Bối cảnh và vai trò

Ứng dụng web gồm frontend React/TypeScript, backend Java 21/Spring Boot, Maven, MySQL 8.4; backend tổ chức monolith theo tính năng. Session được lưu phía server qua JDBC. Môi trường local dùng Docker Compose; frontend có chế độ Demo với dữ liệu giả, vì vậy kết quả Demo không phải bằng chứng dữ liệu hay giao dịch backend thật.

| Vai trò | Phạm vi chính |
|---|---|
| `ADMIN` (Ban quản trị) | Cấp và quản lý account; quản lý hộ, nhân khẩu và duyệt tạm vắng; duyệt kỳ thu; quản lý đợt tự nguyện; xuất báo cáo và xử lý gói dữ liệu cơ quan. |
| `ACCOUNTANT` (Kế toán) | Quản lý đơn giá; lập/trình kỳ thu; ghi và hủy thu, phân bổ số dư; ghi nhận đóng góp; xem dữ liệu và xuất báo cáo tài chính theo quyền. |
| `RESIDENT` (Cư dân) | Xem thành viên, đơn và thông tin tài chính của hộ được gán; gửi khai báo tạm vắng; xem thông tin đợt tự nguyện đã công bố. |
| Cơ quan chức năng | Bên nhận ngoài hệ thống; S12 không tạo role, account hoặc API đăng nhập cho cơ quan. BQT xử lý yêu cầu và kiểm tra giấy phép ngoài hệ thống. |

Một account cư dân thuộc đúng một hộ; server xác định hộ từ danh tính đã xác thực, không tin `householdId` do client tự đưa ra để chứng minh quyền. Account nhân sự không cần gắn hộ. Việc một người thuộc nhiều hộ chưa được chấp thuận trong mô hình hiện tại (D15).

## 3. Yêu cầu chức năng

Các mã FR được giữ ổn định khi sửa nội dung. Quyền trong bảng là quyền nghiệp vụ; quyền cụ thể của từng thao tác tuân theo quyết định và hợp đồng task tương ứng.

### 3.1. Tài khoản, xác thực và audit

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-ACC-001 | Chỉ ADMIN cấp account ADMIN, ACCOUNTANT hoặc RESIDENT; username/email hợp lệ, không trùng; RESIDENT phải được gán hộ. | PBI-001, D14–D15, D19 |
| FR-ACC-002 | Sinh mật khẩu tạm và gửi qua email mô phỏng, không log mật khẩu; mật khẩu đăng nhập được lưu dưới dạng hash. Kênh mô phỏng lưu nội dung thư tạm thời trong `mock_emails`, cần bảo vệ quyền truy cập và xử lý nội dung theo hợp đồng S02/S03. | PBI-001, D19, D23 |
| FR-ACC-003 | Account mới phải đổi mật khẩu. Mật khẩu mới tối thiểu 8 ký tự, tối đa 72 byte UTF-8, có chữ hoa, chữ thường, số và ký tự không phải chữ/số; không trùng mật khẩu hiện tại. Đổi thành công hủy mọi session và yêu cầu đăng nhập lại; session xác thực bằng mật khẩu cũ, kể cả ghi sau lúc đổi, bị từ chối 401. | PBI-002, D23, D34 |
| FR-ACC-004 | Đăng nhập hợp lệ đổi session ID; sai thông tin xác thực trả lỗi không tiết lộ account. Thực hiện khóa tạm theo D17–D18; ADMIN không bị khóa tự động. ADMIN có thể mở khóa thủ công theo D22. | PBI-003, D17–D18, D22 |
| FR-ACC-005 | Server thực thi role, trạng thái account và quyền theo hộ cho mỗi request; chưa xác thực trả 401, thiếu quyền trả 403, trừ trường hợp hợp đồng dùng 404 để không tiết lộ tài nguyên. | PBI-003, NFR-001–002 |
| FR-ACC-006 | ADMIN vô hiệu account và hủy các session liên quan; giữ lịch sử. Account bị vô hiệu không tiếp tục truy cập; quy trình mở lại theo hợp đồng S04. | PBI-004 |
| FR-ACC-007 | Ghi audit hành động bảo mật và thay đổi nghiệp vụ quan trọng; audit thay đổi dữ liệu cùng transaction với thay đổi. Không ghi secret hoặc PII thô vào audit; bootstrap ADMIN local và cleanup S12 là các ngoại lệ actor NULL đã xác định. | NFR-003, D12 |

Bootstrap ADMIN đầu tiên bằng lệnh local riêng, không có account mặc định trong migration; lệnh không dùng được khi đã có ADMIN (D16).

### 3.2. Hộ, nhân khẩu và tạm vắng

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-RES-001 | ADMIN tạo, xem, sửa hộ và trạng thái theo hợp đồng; mã hộ và căn hộ không sửa sau khi tạo; không xóa hộ qua API. | D20 |
| FR-RES-002 | ADMIN quản lý nhiều nhân khẩu trong hộ; diện tích nhận tối đa hai chữ số thập phân, không tự làm tròn. Không tự thêm khái niệm chủ hộ. | D20–D21 |
| FR-RES-003 | ADMIN tra cứu hộ, nhân khẩu và lịch sử theo trường được hỗ trợ, có phân trang; ADMIN được xem số giấy tờ và điện thoại trong DTO nhân khẩu theo D21. | D20–D21 |
| FR-RES-004 | RESIDENT chỉ xem danh sách thành viên của hộ mình; dữ liệu trả về theo projection cư dân, không lộ số giấy tờ hoặc điện thoại. | PBI-006, D20–D21 |
| FR-RES-005 | RESIDENT gửi đơn **tạm vắng** cho nhân khẩu đủ điều kiện trong hộ; đơn ban đầu `PENDING`, tối đa một đơn chờ cho mỗi nhân khẩu. Lý do bắt buộc; ngày hiệu lực không trong quá khứ theo giờ Việt Nam; ngày kết thúc dự kiến không trước ngày hiệu lực và không tự thay đổi trạng thái. Người gửi được hủy đơn khi còn chờ. | PBI-007, D24 |
| FR-RES-006 | ADMIN duyệt/từ chối đơn; từ chối cần lý do, cư dân xem trạng thái và lý do trong danh sách đơn. Duyệt chuyển nhân khẩu sang `TEMPORARILY_ABSENT` ngay; ADMIN ghi nhận quay lại để chuyển về `RESIDING`. Không có kênh notification riêng cho luồng này. | PBI-008, D24 |
| FR-RES-007 | Chuyển đi đặt `MOVED_OUT`, giữ lịch sử và loại khỏi danh sách cư trú hiện tại; đơn tạm vắng đang chờ của nhân khẩu được hủy trong cùng transaction. | PBI-010, D24 |
| FR-RES-008 | Các thay đổi hộ, nhân khẩu và đơn cư trú quan trọng được audit cùng transaction. | NFR-003 |

Khai báo tạm trú không thuộc luồng S06 đã duyệt. Trạng thái nhân khẩu hiện dùng `RESIDING`, `TEMPORARILY_ABSENT`, `MOVED_OUT`; trạng thái đơn gồm `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`.

### 3.3. Phí, kỳ thu và đóng góp tự nguyện

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-BIL-001 | Hai loại phí bắt buộc được seed: `MANAGEMENT_FEE` theo diện tích và `WASTE_FEE` mức cố định mỗi hộ/tháng. ACCOUNTANT tạo và ngừng thêm loại phí tùy chỉnh (cố định mỗi hộ, theo diện tích, hoặc theo số thành viên). Đợt tự nguyện được quản lý riêng. | D25–D26, D46 |
| FR-BIL-002 | ACCOUNTANT quản lý đơn giá; ADMIN chỉ đọc. Đơn giá dương, tối đa hai chữ số thập phân; hiệu lực từ ngày đầu tháng, mỗi loại tối đa một đơn giá tại một tháng. Đơn giá áp dụng là giá gần nhất có hiệu lực không sau đầu kỳ; chỉ sửa/xóa giá từ tháng sau trở đi. | D25 |
| FR-BIL-003 | Phí quản lý = diện tích × đơn giá; phí rác = đơn giá theo hộ. Làm tròn HALF_UP từng dòng về VND nguyên, rồi cộng; thiếu giá áp dụng phải báo xung đột, không coi bằng 0. Phí theo số thành viên = số người cư trú và tạm vắng × đơn giá; hộ 0 người không có dòng. | D25, D46 |
| FR-BIL-004 | ACCOUNTANT lập nháp/trình; ADMIN duyệt phát hành kỳ tháng hiện tại theo giờ Việt Nam cho toàn bộ hộ ACTIVE, mỗi hộ một hóa đơn gồm các dòng phí áp dụng cho hộ và hạn nộp chung trong tháng, không trước phát hành. Kế toán được rút trình; ADMIN được trả lại có lý do. Trong kỳ nháp, kế toán được bỏ hộ khỏi phí tùy chỉnh, điện, nước, internet kèm lý do; ADMIN thấy danh sách trước khi duyệt. | D26, D46 |
| FR-BIL-005 | Mỗi tháng chỉ có một kỳ chưa hủy kể cả nháp. ADMIN chỉ hủy cả kỳ trong tháng hiện tại khi chưa từng có khoản thu, có lý do và giữ lịch sử; kỳ mới có ID mới. Kỳ cũ chưa phát hành chỉ được tra cứu. | D26 |
| FR-BIL-006 | Khi trình lưu revision; nếu tập hộ, diện tích hoặc giá áp dụng thay đổi thì chặn duyệt để cập nhật/trình lại. Phát hành hóa đơn snapshot bất biến và audit nguyên tử; hộ ACTIVE sau phát hành tính từ kỳ sau, tạm vắng không giảm phí. | D26 |
| FR-BIL-007 | ADMIN tạo, công bố, đóng đợt tự nguyện; ACCOUNTANT ghi/hủy đóng góp với lịch sử, lý do và idempotency. Người đóng phải có hồ sơ; số tiền VND nguyên dương, có thể đóng nhiều lần; ngày thực thu trong cửa sổ hợp lệ, không ở tương lai, nhập muộn cần lý do. Tổng loại bản hủy; không cộng vào nợ bắt buộc. | PBI-012, D26 |
| FR-BIL-008 | RESIDENT xem hóa đơn, chi tiết, lịch sử thu/phân bổ và tổng hợp của đúng hộ; lọc/phân trang theo hợp đồng S10. | PBI-013 |
| FR-BIL-009 | RESIDENT chỉ xem tên, mô tả, thời gian và trạng thái đợt tự nguyện đã công bố; không xem danh sách người đóng hoặc tổng/số tiền đóng góp. | D26 |

### 3.4. Ghi nhận thu và công nợ

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-PAY-001 | ACCOUNTANT tra cứu hóa đơn và tổng phải thu, đã thanh toán, còn nợ; ADMIN được đọc, RESIDENT chỉ dùng luồng tài chính hộ mình. | PBI-015, D27–D28 |
| FR-PAY-002 | ACCOUNTANT ghi nhận tiền mặt VND nguyên dương, một phiếu gắn một hóa đơn; server đặt method `CASH`, không nhận phương thức từ request. Cho phép nhiều lần thu, kể cả sau khi hóa đơn hết nợ. Ngày thực thu không trước phát hành hoặc sau hôm nay; nhập lùi ngày cần lý do. | D27, D44 |
| FR-PAY-003 | Thu vượt tạo số dư có của hộ; ACCOUNTANT chủ động phân bổ vào hóa đơn `ISSUED` cùng hộ, dùng nguồn credit FIFO. Thu, phân bổ/đảo và audit được xử lý nhất quán trong transaction, có khóa chống cạnh tranh. | D27 |
| FR-PAY-004 | Mỗi lệnh thay đổi dùng UUID idempotency duy nhất toàn hệ thống; cùng actor/key/payload trả kết quả cũ, khác actor hoặc payload với cùng key trả xung đột. | D27 |
| FR-PAY-005 | Phiếu sai được hủy có lý do rồi nhập lại, không sửa/xóa trực tiếp. Phải đảo hết phân bổ liên quan trước khi hủy phiếu tạo credit đã dùng; đảo phân bổ khôi phục nợ và credit. Hoàn tiền mặt thực tế ngoài phạm vi S09. | D27 |
| FR-PAY-006 | Số đã thanh toán và số còn nợ phản ánh receipt còn hiệu lực và phân bổ credit đang hiệu lực; trạng thái và lịch sử hóa đơn/phiếu theo hợp đồng S08–S10. | D26–D27 |
| FR-PAY-007 | RESIDENT tạo yêu cầu thanh toán cho một hóa đơn hoặc tổng nợ hóa đơn ISSUED; server tính số tiền, từ chối khi hộ có credit, mỗi hộ có tối đa một yêu cầu PENDING trong 24 giờ. Yêu cầu trả payload QR mô phỏng; chỉ account cùng hộ xem/hủy được; dữ liệu nợ thay đổi thì không trả payload QR. | D40 |
| FR-PAY-008 | ACCOUNTANT xác nhận hoặc từ chối yêu cầu QR mô phỏng còn `PENDING` và chưa hết hạn; ADMIN chỉ đọc danh sách yêu cầu đang chờ. Xác nhận ghi một receipt `QR_SIM` cho mỗi hóa đơn trong cùng transaction và cùng idempotency command; nếu snapshot nợ đổi thì trả `STALE` và giữ yêu cầu `PENDING`. Lý do từ chối chỉ lưu trong DB, không trả qua API. | D44 |
| FR-PAY-009 | RESIDENT đọc biên lai của hộ mình, ACCOUNTANT đọc mọi hộ, cho phiếu `POSTED` (`CASH`, `QR_SIM`); phiếu `VOIDED` bị từ chối; biên lai ghi không phải hóa đơn thuế, không chữ ký số, thêm nhãn MÔ PHỎNG với `QR_SIM`. | D32, D45 |

### 3.5. Báo cáo và chia sẻ dữ liệu

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-REP-001 | Báo cáo thu theo kỳ chỉ tính invoice `ISSUED` của kỳ: đã thanh toán = phần áp dụng của receipt `POSTED` + allocation `ACTIVE`; còn nợ = phải thu − đã thanh toán; tỷ lệ = tổng đã thanh toán/tổng phải thu, HALF_UP hai chữ số, mẫu số 0 hiển thị “—”. Không tính tự nguyện. | PBI-021, D29 |
| FR-REP-002 | Báo cáo tiền mặt chỉ cộng receipt `POSTED` có method `CASH` theo ngày thực thu `paidOn` trong khoảng bao gồm hai đầu; gồm tiền nộp thừa, không cộng allocation, loại receipt `VOIDED` và không tính `QR_SIM`. Các tổng phải đối chiếu được với dữ liệu cùng snapshot đọc, tránh nhân đôi. | D29, D44 |
| FR-REP-003 | Export cư trú hiện tại chỉ gồm hộ ACTIVE, người `RESIDING` hoặc `TEMPORARILY_ABSENT`; chỉ xuất mã hộ, căn hộ, họ tên, trạng thái. | PBI-022, D29 |
| FR-REP-004 | BQT kiểm tra yêu cầu/giấy phép ngoài hệ thống. ADMIN tạo gói cho danh sách hộ ACTIVE tường minh, ADMIN khác người tạo duyệt; gói chỉ chứa các trường và đối tượng cư trú được phép. Snapshot giữ 30 ngày từ tạo; tải hết hạn ở mốc sớm hơn giữa duyệt + 7 ngày và tạo + 30 ngày; ADMIN được thu hồi lượt tải tiếp theo. Metadata và audit tối thiểu không PII giữ 5 năm theo D13; không lưu giấy phép hoặc nội dung gói trong audit. | PBI-023, D13 |
| FR-REP-005 | API/report chỉ trả DTO hoặc projection có whitelist; không cấp truy cập dữ liệu thô hay role/API cơ quan trong S12. | NFR-002, NFR-009, D13 |
| FR-REP-006 | Xuất XLSX `ThuTheoKy` (sheet `TongHop`, `HoaDon`), `TienMatTheoNgay` (`TongHop`, `PhieuThu`), `CuTruHienTai` (`CuTru`); ADMIN được xuất cả ba, ACCOUNTANT chỉ hai báo cáo tài chính. Không macro, formula hoặc external link; tối đa 50.000 dòng, không cắt âm thầm. | D29 |

Quy trình duyệt, từ chối, tải, bàn giao, thu hồi và cleanup gói cơ quan, kể cả thời điểm hết hạn độc lập với job cleanup, tuân theo D13 và hợp đồng S12. Quy định lưu 5 năm ở đây chỉ áp dụng metadata/audit S12 đã chốt, không tự mở rộng sang toàn bộ dữ liệu dự án.

### 3.6. Thông báo

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-NTF-001 | ADMIN gửi thông báo văn bản thuần tới tất cả cư dân, một hộ ACTIVE hoặc một account RESIDENT ACTIVE; có cờ khẩn và Idempotency-Key theo ADMIN. | PBI-016, D39 |
| FR-NTF-002 | ADMIN xem danh sách thông báo, thu hồi thông báo đang hiệu lực và có audit cùng transaction; nội dung không được ghi vào audit. | PBI-016, D39 |
| FR-NTF-003 | RESIDENT xem thông báo đang hiệu lực thuộc tất cả cư dân, hộ hiện tại hoặc account của mình; thông báo cũ hơn 12 tháng bị ẩn, người gửi/đích không được lộ. | PBI-016, D39 |
| FR-NTF-004 | Job 08:00 giờ Việt Nam gửi một thông báo nhắc nợ khẩn cho mỗi hộ còn khoản quá hạn; mặc định quá hạn 5 ngày, lặp 30 ngày theo hộ, xét số dư nộp thừa, và cung cấp snapshot nợ/hạn/khả năng QR. Tin nhắc không tạo audit; cư dân có thể xem tin đã lưu trữ khi hộ hết nợ quá hạn. | PBI-020, D32, D43 |

### 3.7. Phản ánh

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-FBK-001 | RESIDENT có hộ ACTIVE gửi phản ánh gồm mô tả bắt buộc 1–2000 ký tự và 0–3 ảnh JPEG/PNG; tối đa 10 phản ánh gửi thành công mỗi tài khoản trong 24 giờ trượt (429); hộ INACTIVE không gửi được (409). Không ẩn danh, không phân loại, không thời hạn xử lý. | PBI-017, D47 |
| FR-FBK-002 | Ảnh được kiểm theo nội dung (không theo tên hay Content-Type), tối đa 5.242.880 byte và 20 triệu điểm ảnh, mã hóa lại để bỏ EXIF và metadata, không lưu tên file, lưu trong MySQL; không xoay theo EXIF. | PBI-017, D47, NFR-009 |
| FR-FBK-003 | Chỉ người gửi và ADMIN xem danh sách và tải ảnh, kiểm quyền ở server mỗi lần; người khác nhận 404; ảnh trả `nosniff` và `no-store`; ADMIN thấy mã hộ, response không có id hay tên người gửi. | PBI-017, D47, NFR-001 |
| FR-FBK-004 | Gửi và dọn có audit cùng transaction chỉ ghi số lượng; mô tả, ảnh và tên file không vào audit, log hay thông báo lỗi. | D47, NFR-003 |
| FR-FBK-005 | ADMIN gọi API dọn: xóa ảnh sau 90 ngày và xóa chữ mô tả sau 12 tháng kể từ khi hoàn thành (giờ Asia/Ho_Chi_Minh), giữ dòng; phản ánh chưa hoàn thành giữ nguyên; không có job tự chạy. Thời điểm hoàn thành do FR-FBK-006 ghi. | PBI-017, D47 |
| FR-FBK-006 | ADMIN nhận phản ánh (`POST /api/v1/feedback/{id}/start`, kèm người phụ trách là chữ tự do 1–100 ký tự, cắt khoảng trắng hai đầu, bắt buộc) rồi hoàn thành (`POST /api/v1/feedback/{id}/complete`). Chỉ đi tiến Mới → Đang xử lý → Đã hoàn thành; sai bước 409 `FEEDBACK_INVALID_TRANSITION`, không mở lại, không đổi người phụ trách; hai ADMIN đổi đồng thời thì một lần thành công, một lần 409. ACCOUNTANT và RESIDENT nhận 403. ADMIN đổi được cả phản ánh của hộ INACTIVE hoặc người đã đổi hộ. | PBI-018, US-033, D48 |
| FR-FBK-007 | Người gửi và ADMIN thấy trạng thái, thời điểm hoàn thành và người phụ trách trong danh sách phản ánh. Người phụ trách (chữ tự do) không vào audit, log, thông báo hay body lỗi; audit chỉ ghi trạng thái trước và sau. | PBI-018, US-033, D48, NFR-003 |
| FR-FBK-008 | Mỗi lần đổi trạng thái tạo đúng một thông báo cho tài khoản người gửi (mẫu cố định, kèm số phản ánh, không nêu mô tả hay người phụ trách) cùng transaction với đổi trạng thái và audit; lỗi ở bất kỳ phần nào hoàn tác tất cả. Tài khoản người gửi INACTIVE vẫn ghi thông báo. Danh sách ADMIN của thông báo che id người nhận ở loại tin này. | PBI-018, D48, D47 |

### 3.8. Khách thăm

| ID | Yêu cầu và điều kiện kiểm chứng | Nguồn |
|---|---|---|
| FR-VIS-001 | RESIDENT có hộ đăng ký khách thăm gồm tên khách (bắt buộc, 1–100 code point sau khi cắt khoảng trắng hai đầu), giờ đến (bắt buộc, ISO-8601 có offset, từ 00:00 hôm nay giờ Asia/Ho_Chi_Minh tới +30 ngày) và biển số (tùy chọn, chuẩn hóa như D38). Không thu CCCD, số điện thoại hay ghi chú. Hộ lấy từ tài khoản; body có khóa lạ, sai kiểu hoặc lớn hơn 16 KB bị 400 `VALIDATION` và không ghi dữ liệu. | D50, PBI-009, US-014 |
| FR-VIS-002 | Mọi cư dân cùng hộ xem danh sách khách của hộ mình (phân trang); ADMIN xem mọi hộ; ACCOUNTANT nhận 403, ẩn danh 401, thiếu CSRF 403, cư dân không có hộ 403 `HOUSEHOLD_REQUIRED`. Response gồm đúng id, mã hộ, tên khách, giờ đến, biển, giờ tạo; không có tài khoản đăng ký. Không sửa, không hủy. | D50, NFR-003 |
| FR-VIS-003 | Tối đa 10 đăng ký mỗi hộ cho cùng một ngày đến (giờ VN), vượt thì 409 `VISITOR_LIMIT_EXCEEDED`; hai đăng ký đồng thời ở trần chỉ một thành công (khóa dòng hộ, đọc lại trạng thái hộ dưới khóa). Hộ INACTIVE không đăng ký mới được (409 `HOUSEHOLD_INACTIVE`) nhưng vẫn xem được dữ liệu cũ. | D50, D47 |
| FR-VIS-004 | Mọi API đọc ẩn khách có giờ đến cách hiện tại hơn 30 ngày (`visit_at <= now − 30 ngày`); ADMIN gọi API dọn để xóa hẳn các dòng đó. Không có job tự chạy. | D50 |
| FR-VIS-005 | Đăng ký và dọn có audit cùng transaction: đăng ký chỉ ghi mã hộ, dọn chỉ ghi số dòng đã xóa. Tên khách, biển và giờ đến không vào audit, log hay body lỗi. | D50, D12, NFR-003 |
| FR-EQP-001 | ADMIN quản danh mục dụng cụ dùng chung: tạo (tên 1–100 code point sau khi cắt khoảng trắng hai đầu, duy nhất giữa các món chưa ngừng, không phân biệt hoa thường, có phân biệt dấu) và ngừng. Mỗi dòng danh mục là một chiếc. Không đổi tên, không mở lại, không seed. Ngừng món không hủy đơn đã đặt, chỉ chặn đơn mới (409 `EQUIPMENT_STOPPED`). | D51, PBI-019 |
| FR-EQP-002 | RESIDENT có hộ đặt một ca một giờ tròn theo giờ Asia/Ho_Chi_Minh (cả 24 giờ), bắt đầu sau hiện tại và không quá 7 ngày. Hộ lấy từ tài khoản. Mỗi món mỗi ca chỉ một đơn chưa hủy (409 `EQUIPMENT_SLOT_TAKEN`, kể cả khi đặt đồng thời). Mỗi hộ tối đa 2 đơn `BOOKED` chưa tới giờ (409 `EQUIPMENT_BOOKING_LIMIT_EXCEEDED`). Hộ INACTIVE không đặt mới (409 `HOUSEHOLD_INACTIVE`) nhưng vẫn xem và hủy. Không phí, không thông báo. | D51, US-037 |
| FR-EQP-003 | Cư dân cùng hộ hủy đơn `BOOKED` trước giờ bắt đầu (ADMIN không hủy). ADMIN ghi trả từ giờ bắt đầu trở đi, không hạn cuối. Không trả hoặc không đến: không có trạng thái riêng, không phạt, không chặn ca sau. | D51 |
| FR-EQP-004 | Cư dân xem đơn của hộ mình (phân trang) và, theo ngày, giờ đã bị chiếm của từng món chưa ngừng mà không lộ hộ đặt; ADMIN xem mọi đơn kèm mã hộ; ACCOUNTANT 403. Đơn của hộ khác trả 404 như đơn không tồn tại. | D51, NFR-003 |
| FR-EQP-005 | Tạo, ngừng, đặt, hủy, trả đều ghi audit cùng transaction; audit đơn chỉ ghi mã hộ và mã món. | D51, D12 |
| FR-FND-001 | ACCOUNTANT tạo quỹ gồm tên (1–100 code point, duy nhất giữa quỹ chưa bị từ chối, không phân biệt hoa thường, phân biệt dấu), số dư đầu (đồng nguyên, không âm, tối đa 18 chữ số) và ngày bắt đầu không ở tương lai. ADMIN duyệt hoặc từ chối kèm lý do, một lần. Không đổi tên, không sửa số dư đầu. | D52, D53 |
| FR-FND-002 | ACCOUNTANT ghi khoản thu hoặc chi (số tiền > 0, ngày, số chứng từ, mô tả; khoản chi thêm loại chi phí) vào quỹ đã duyệt; sửa hoặc xóa được khi còn chờ duyệt. Ngày khoản từ ngày bắt đầu quỹ tới hôm nay (giờ Asia/Ho_Chi_Minh); ngày trước ngày ghi bắt buộc lý do nhập lùi. Số chứng từ được trùng. | D52, D53, US-027 |
| FR-FND-003 | ADMIN duyệt hoặc từ chối khoản chờ, gửi phiên bản đã xem (lệch thì 409); chỉ ADMIN hủy khoản đã duyệt, kèm lý do. Số dư = số dư đầu + thu − chi trên khoản đã duyệt, được phép âm và có cờ cảnh báo. Thao tác đồng thời không tính hai lần. | D52, D53, NFR-007 |
| FR-FND-004 | ADMIN ngừng và mở lại quỹ; quỹ ngừng không nhận khoản mới, không sửa, duyệt hay hủy, vẫn xem, xóa và từ chối khoản chờ được. Tháng đã khóa và mọi tháng trước chặn tạo, sửa, duyệt, hủy (việc công bố làm khóa thuộc V2-51). | D53 |
| FR-FND-005 | ACCOUNTANT và ADMIN xem mọi quỹ và khoản (lọc trạng thái, tháng; phân trang); RESIDENT 403. Mọi lệnh ghi có audit cùng transaction, không ghi chữ tự do (tên quỹ, loại chi phí, số chứng từ, mô tả, lý do). | D53, D12, NFR-003 |
| FR-FND-006 | ADMIN công bố một tháng đã kết thúc của một quỹ đã duyệt, đang hoạt động, từ tháng bắt đầu quỹ; còn khoản chờ duyệt tới cuối tháng đó thì từ chối. Công bố khóa tháng đó và mọi tháng trước. | D52, D54 |
| FR-FND-007 | ADMIN ẩn tháng đã công bố kèm lý do; tháng vẫn khóa; công bố lại cùng tháng để hiện. ACCOUNTANT và ADMIN xem danh sách tháng đã công bố hoặc ẩn. | D54 |
| FR-FND-008 | RESIDENT xem các quỹ và tháng đang hiện: số dư đầu + tổng thu − tổng chi = số dư cuối, từng khoản chi (ngày, loại, mô tả, số tiền). Tháng chưa công bố hoặc đã ẩn trả 404. | D52, D54, US-043 |
| FR-FND-009 | Công bố và ẩn ghi audit cùng transaction, chỉ ghi tháng, không ghi lý do hay chữ tự do. | D54, D12, NFR-003 |

## 4. Giao diện và dữ liệu

### 4.1. API và UI

Backend cung cấp JSON/REST dưới `/api/v1`, dùng DTO thay vì trả JPA entity. Các nhóm đã có controller trong mã nguồn tại thời điểm rà soát:

| Nhóm | Đường dẫn tiêu biểu |
|---|---|
| Identity | `/auth/csrf`, `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/change-password`, `/accounts` |
| Hộ và tạm vắng | `/households`, `/households/me/residents`, `/residents/{id}`, `/residency-declarations` |
| Phí và hóa đơn | `/fee-types`, `/fee-rates`, `/fee-preview`, `/billing-periods`, `/invoices/{id}`, `/voluntary-campaigns`, `/resident/invoices` |
| Thu tiền | `/payment-invoices`, `/invoices/{invoiceId}/receipts`, `/households/{householdId}/credit-allocations`, `/receipts/{receiptId}/void` |
| Báo cáo/chia sẻ | `/reports/fee-collection.xlsx`, `/reports/cash-receipts.xlsx`, `/reports/residency.xlsx`, `/agency-data-packages` |

Các đường dẫn trên có tiền tố `/api/v1`; đây là danh mục định hướng, không thay thế hợp đồng request/response, quyền và mã lỗi trong controller và hợp đồng task. Không suy ra toàn bộ CRUD từ tên resource. API lỗi dùng `ProblemDetail`/mã lỗi ổn định khi áp dụng; 400 cho dữ liệu sai, 401 chưa xác thực, 403 thiếu quyền, 404 khi không tồn tại/không được tiết lộ, 409 cho xung đột; lỗi nội bộ không trả stack trace hay secret. CSRF được bật cho request thay đổi; CORS chỉ cho origin cấu hình.

### 4.2. Mô hình dữ liệu logic

- Account có role và, với RESIDENT, liên kết một hộ; hộ có nhiều nhân khẩu và lịch sử biến động cư trú.
- Loại phí có các đơn giá theo tháng; kỳ thu có revision và snapshot hóa đơn theo hộ, gồm các dòng phí.
- Receipt gắn hóa đơn; phần nộp thừa tạo credit thuộc hộ; allocation gắn nguồn credit với hóa đơn cùng hộ. Đóng góp tự nguyện có đợt và sổ riêng.
- Audit và session lưu phía server; gói cơ quan có snapshot và metadata theo vòng đời S12.

Tiền và diện tích dùng `BigDecimal`/`DECIMAL`, không dùng số thực nhị phân. Ngày nghiệp vụ dùng múi giờ `Asia/Ho_Chi_Minh`; thời điểm audit dùng UTC. Ràng buộc duy nhất, khóa và transaction phải bảo vệ kỳ thu, idempotency, số dư và lịch sử. Flyway quản lý schema; không sửa migration đã chia sẻ, Hibernate dùng `validate`.

## 5. Yêu cầu phi chức năng

| ID | Yêu cầu / bằng chứng cần có |
|---|---|
| NFR-SEC-001 | Session JDBC, cookie HttpOnly/SameSite=Lax, Secure khi HTTPS; đổi session ID sau login và hủy session khi đổi mật khẩu/vô hiệu account. |
| NFR-SEC-002 | CSRF bật; deny-by-default; kiểm thử 401/403, quyền theo role và truy cập chéo hộ. |
| NFR-SEC-003 | Password được hash; không log body, cookie, Authorization, secret, CCCD, email hoặc điện thoại; audit chỉ ghi dữ liệu được phép, dùng request ID để truy vết. |
| NFR-PERF-001 | Tra cứu hồ sơ hoặc danh sách khoản thu ≤3 giây với 10.000 hồ sơ; phép đo phải ghi cấu hình, truy vấn, phân trang, warm-up và tải. Đây là mục tiêu nguồn, không phải kết quả đã đo. |
| NFR-DATA-001 | Tiền chính xác, kết quả báo cáo đối chiếu được; kiểm thử trùng, cạnh tranh và rollback cho giao dịch quan trọng. |
| NFR-DATA-002 | Audit nghiệp vụ thành công/rollback nhất quán với transaction, không thay bằng log console. |
| NFR-AVAIL-001 | Có backup tự động định kỳ và diễn tập restore; Docker volume không thay thế backup. Bằng chứng môi trường thật được theo dõi riêng. |
| NFR-RET-001 | Giữ lịch sử và chỉ purge theo chính sách được phê duyệt; thời hạn S12 cụ thể theo FR-REP-004, các dữ liệu khác chưa có một thời hạn chung được chốt. |
| NFR-API-001 | Lỗi nhất quán, không tiết lộ dữ liệu nhạy cảm; hợp đồng và thay đổi API được cập nhật cho frontend. |
| NFR-MAINT-001 | Migration Flyway có version; CI/test và hướng dẫn chạy phải có thể dùng lại; không sửa migration đã chia sẻ. |
| NFR-UX-001 | Giao diện dùng được trên trình duyệt, hỗ trợ luồng theo vai trò; mục tiêu ba thao tác trong Charter cần được đánh giá ở nghiệm thu UI, không tự coi là đã đạt. |

## 6. Kiểm thử, truy vết và trạng thái

Một yêu cầu chỉ được nghiệm thu khi có bằng chứng phù hợp: kiểm thử nghiệp vụ và dữ liệu sai/xung đột; kiểm thử role và chéo hộ khi liên quan; audit/rollback cho thay đổi quan trọng; MySQL integration cho migration và truy vấn quan trọng; cập nhật hợp đồng khi thay đổi. Không tick task chỉ vì có code. Các lệnh, kết quả và giới hạn được ghi tại [VALIDATION](./VALIDATION.md).

| Nhóm SRS | Truy vết theo nội dung | Task chính |
|---|---|---|
| FR-ACC-* | PBI-001–004; NFR-001–003 | S01–S04 |
| FR-RES-* | PBI-006–008, 010; NFR-001–003 | S05–S06 |
| FR-BIL-* | PBI-011–013; NFR-007 | S07–S08, S10 |
| FR-PAY-* | PBI-015; NFR-003, 007 | S09–S10 |
| FR-REP-* | PBI-021–023; NFR-001, 004, 009 | S11–S12 |
| FR-NTF-* | PBI-016; NFR-SEC-002–003; NFR-DATA-002 | V2-30 |
| FR-FBK-001 đến 005 | PBI-017; NFR-001, 003, 009 | V2-32 |
| FR-FBK-006 đến 008 | PBI-018; US-033; NFR-001, 003 | V2-33 |
| FR-VIS-001 đến 005 | PBI-009; US-014; NFR-003 | V2-40 |
| FR-EQP-001 đến 005 | PBI-019; US-037; US-047 (ma trận); NFR-003 | V2-41 |
| FR-FND-001 đến 005 | US-027, FE-027; NFR-003, 007 | V2-52 |
| FR-FND-006 đến 009 | US-043, FE-043; NFR-003, 007 | V2-51 |

Tại thời điểm đối chiếu, checklist ghi S04, S15 và S11-UI chưa hoàn thành (bảng tổng quan đánh dấu S04 khác checklist; cần đối chiếu bằng chứng UI); các task khác được đánh dấu theo bằng chứng và quyết định ghi trong TASKS. S13–S14 đã được Sơn chấp nhận ngày 11/11/2026, nhưng việc chấp nhận không xác nhận các bằng chứng còn thiếu: restore MySQL thật, scheduler Linux, E2E toàn luồng và đo 10.000 hồ sơ. Các caveat UI khác xem VALIDATION. Tình trạng tick không thay cho kết quả kiểm thử cụ thể và có thể thay đổi sau ngày tài liệu này.

Cập nhật 15/12/2026: cả 19 dòng checklist Sprint 1 đã tick (S15 theo Sơn chấp nhận ngày 08/12/2026), nên câu "chưa hoàn thành" ở trên là ghi nhận cũ. Các bằng chứng còn thiếu nêu ở trên không vì vậy mà có; lỗi và điểm chưa kiểm còn lại ghi ở khối S15 trong `docs/sprint-1/TASKS.md`.

## 7. Vấn đề còn mở

| Mã | Vấn đề / cách xử lý |
|---|---|
| SRS-TBD-01 | Quy tắc audit chung D12 còn chờ xác nhận nhóm; áp dụng các ngoại lệ đã chốt và whitelist theo từng thao tác. |
| SRS-TBD-02 | Liên kết `users.full_name` với `residents.full_name` chưa chốt; không tự suy ra cơ chế đồng bộ (D23). |
| SRS-TBD-03 | Thời hạn lưu dữ liệu chung và yêu cầu pháp lý ngoài phạm vi riêng S12 chưa được xác nhận; không tự suy diễn từ ví dụ năm năm trong nguồn. |
| SRS-TBD-04 | Xác nhận độc lập của các bên liên quan đối với một số quyết định D25–D26 còn thiếu văn bản; trạng thái xác nhận chi tiết theo DECISIONS. |
| SRS-TBD-05 | Hoàn thành và ghi bằng chứng còn thiếu cho các task/kiểm thử nêu tại mục 6; không coi dự thảo này là phê duyệt hay kết quả kiểm thử mới. |

Các quyết định về account–hộ, đơn giá/làm tròn, thu thiếu/thừa và mẫu báo cáo đã được chốt trong D15, D25, D27, D29; không tiếp tục đánh dấu các vấn đề này là chưa quyết định. Khi phát hiện quy tắc ảnh hưởng dữ liệu hoặc quyền chưa được chốt, ghi câu hỏi vào DECISIONS và dừng riêng task phụ thuộc.
