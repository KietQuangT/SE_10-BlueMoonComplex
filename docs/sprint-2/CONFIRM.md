# Sprint 2: câu hỏi đã được nhóm và PO/giảng viên trả lời

**Kết quả (07/12/2026):** đồng ý cả năm câu đúng như bảng đề xuất, và toàn bộ PLAN mục 6. Nhóm (Sơn, Quân, Tuấn, Kiệt) và PO/giảng viên đồng ý ngày 07/12/2026, theo Sơn báo lại; không lưu văn bản trả lời. PBI-023: PO không bắt buộc dữ liệu khiếu nại (D36, theo Sơn báo lại 08/12/2026).

Nội dung bên dưới là bản đã gửi. Chi tiết: [PLAN.md](PLAN.md) mục 6.

## Năm câu cần trả lời

1. **Hoãn** đăng ký khách thăm, mượn dụng cụ, đăng nhập VNeID, báo cáo quỹ bảo trì?
2. **Thanh toán QR mô phỏng:** cư dân tạo yêu cầu theo tổng nợ, kế toán bấm xác nhận thì mới ghi thu (không có đối soát tự động). Đồng ý?
3. **Phí xe:** 70.000đ là xe máy, 1.200.000đ là ô tô, tính mỗi xe mỗi tháng, ban quản trị nhập xe. Đúng không?
4. **Chia lại việc:** Sơn nhận import điện, nước, internet và API biên lai; Kiệt làm trang in biên lai; Tuấn viết ca test tiền sớm. Từng người đồng ý?
5. **Chấp nhận mức đạt dự kiến** ở bảng dưới?

## Trả lời đã chốt (07/12/2026)

| Câu | Đề xuất | Điều kiện kèm theo | Ai duyệt |
|---|---|---|---|
| 1 Hoãn | **Đồng ý hoãn cả bốn.** Giải phóng 24/90 giờ WBS | Backlog ghi PBI-009, 019 là "v1.0", nên PO phải đồng ý rõ. Nếu bị bác, làm lại theo thứ tự: khách thăm, mượn dụng cụ, VNeID. Báo cáo quỹ không làm được khi chưa có sổ thu chi | Nhóm, PO/giảng viên |
| 2 QR | **Đồng ý.** Theo tổng nợ (đúng AC PBI-014), cho chọn một hóa đơn; kế toán xác nhận | Tiền QR không nằm trong báo cáo tiền mặt (sửa D29). Nếu 15/01 xác nhận nhiều hóa đơn chưa qua test đua thì lùi về từng hóa đơn và PBI-014 ghi không đạt | Quân, Tuấn, PO |
| 3 Phí xe | **Đồng ý:** xe máy 70.000đ, ô tô 1.200.000đ, mỗi xe mỗi tháng, ban quản trị nhập, không chia ngày | Nguồn chỉ ghi "70k/1,2M" (WBS), việc ghép loại xe và "mỗi tháng" là suy đoán. Giá lưu ở bảng đơn giá, không viết cứng. Hỏi thêm: xe điện tính như xe cùng loại, xe đạp không thu? | PO, Quân |
| 4 Chia việc | **Đồng ý.** Quân giữ V2-09, 10, 20, 21; Sơn nhận V2-11 và API biên lai; Kiệt làm trang in (thuộc V2-23); Tuấn viết ca test tiền sớm | Nếu 05/01 V2-10 chưa merge thì Sơn nhận thêm V2-20 | Quân, Sơn, Kiệt, Tuấn |
| 5 Mức đạt | **Chấp nhận**, trừ PBI-023 để ngỏ | PO xác nhận rõ hai mục Must đạt một phần: PBI-014 và PBI-023. Trước 18/12 hỏi PBI-023 có bắt buộc dữ liệu khiếu nại không; nếu có, chỉ thêm số phản ánh theo trạng thái | PO/giảng viên |

## Mức đạt dự kiến (chưa xây, chưa kiểm)

| Yêu cầu | Ưu tiên | Dự kiến | Thiếu gì |
|---|---|---|---|
| PBI-014 QR | Must | Một phần | QR và tài khoản giả, không theo chuẩn ngân hàng; kế toán xác nhận tay |
| PBI-017 phản ánh kèm ảnh | Must | Đạt | Không gửi ẩn danh, không thời hạn xử lý |
| PBI-023 gói cơ quan (v1) | Must | Một phần | Không có dữ liệu khiếu nại |
| PBI-016 thông báo khẩn | Should | Một phần | Xem trong web, không push |
| PBI-018 tiến độ phản ánh | Should | Đạt | |
| PBI-020 nhắc nợ | Should | Đạt | Nhắc mỗi 30 ngày, không phải mỗi ngày |
| Biên lai | | Một phần | In PDF từ trình duyệt, không chữ ký số |
| PBI-005, 009, 019, quỹ | Could / WBS | Không làm | Nếu câu 1 được đồng ý |

Cũng không làm: tự báo khi có hóa đơn mới, ghi khoản chi.
