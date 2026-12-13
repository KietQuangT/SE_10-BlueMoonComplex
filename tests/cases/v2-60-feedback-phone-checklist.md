# V2-60 — checklist kiểm phản ánh trên điện thoại thật (FBK-M-02)

**Trạng thái: Sơn báo đã thử trên điện thoại thật, đạt (13/12/2026); không ghi kết quả từng bước nên bảng dưới để trống, giới hạn body của proxy vẫn chưa biết.** Giả lập di động của Chromium không thay thế bước này. Chưa có kết quả nào trên thiết bị thật hay qua Vercel/Funnel; không ghi kết quả suy đoán vào bảng dưới.

## Điều kiện
- Môi trường thử được cho phép (Vercel + Funnel trỏ tới backend thử). Không dùng dữ liệu thật; không đổi cấu hình Vercel, Funnel, giới hạn tải lên, CORS hay triển khai backend khi chưa được duyệt.
- Tài khoản cư dân thử (hộ đang hoạt động) và một tài khoản ADMIN thử để đối chiếu.
- Ảnh thử không nhạy cảm, chuẩn bị sẵn trên điện thoại: (a) ảnh chụp dọc từ camera, (b) ảnh chụp ngang, (c) 3 ảnh JPEG/PNG bất kỳ, (d) một ảnh gần 5 MB (4,5–4,9 MB), (e) một ảnh trên 5 MB để kiểm lỗi, (f) một tệp không phải ảnh đổi đuôi `.jpg`.
- Ghi lại: model điện thoại, hệ điều hành, trình duyệt và phiên bản, mạng (Wi‑Fi/4G), địa chỉ môi trường, ngày giờ.

## Các bước (ghi Đạt / Không đạt / Không áp dụng và ghi chú)
| # | Việc cần kiểm | Kết quả mong đợi | Kết quả | Ghi chú |
|---|---|---|---|---|
| 1 | Đăng nhập cư dân trên điện thoại | Vào được trang chủ cư dân | | |
| 2 | Mở Phản ánh từ "Hộ gia đình của tôi" → "Phản ánh của tôi" | Danh sách hiện, thanh điều hướng dưới giữ 4 mục | | |
| 3 | "Gửi phản ánh" → nhập mô tả tiếng Việt có dấu và emoji | Hiển thị đúng, bộ đếm `n/2.000` đúng | | |
| 4 | Chọn 1 ảnh từ thư viện | Xem trước đúng hướng, gửi được | | |
| 5 | Chụp ảnh mới bằng camera (chọn "Chụp ảnh") | Chọn được, xem trước đúng hướng | | |
| 6 | Gửi 3 ảnh cùng lúc | Gửi được; ảnh thứ 4 bị chặn có thông báo | | |
| 7 | Ảnh gần 5 MB | Gửi được hoặc ghi lại lỗi và giới hạn body của proxy | | |
| 8 | Ảnh trên 5 MB / tệp giả ảnh | Thông báo lỗi tiếng Việt, bản nháp còn nguyên | | |
| 9 | Ảnh chụp ngang xem trong danh sách chi tiết và trình xem lớn | Không bị cắt/méo; xoay ảnh chỉ đổi cách xem | | |
| 10 | Trình xem lớn: Trước/Sau, Xoay, đóng bằng nút | Nút đủ lớn để chạm; tiêu điểm trở về ảnh nhỏ | | |
| 11 | Hết phiên khi đang soạn (đợi hết hạn hoặc ADMIN xóa phiên rồi bấm Gửi) | Quay về đăng nhập; sau đăng nhập lại bản nháp còn, không tự gửi | | |
| 12 | Mạng yếu / chuyển chế độ máy bay giữa lúc gửi | Hiện "chưa xác định kết quả", không tự gửi lại; "Kiểm tra danh sách" đối soát đúng | | |
| 13 | Chạm "Gửi" nhiều lần liên tiếp | Chỉ tạo đúng 1 phản ánh (đối chiếu danh sách và ADMIN) | | |
| 14 | Đổi giao diện sáng/tối ở màn danh sách, soạn, chi tiết | Chữ đọc được, không vỡ bố cục | | |
| 15 | Thanh điều hướng dưới ở các màn phản ánh | Không che nút Gửi ở cuối form | | |
| 16 | ADMIN thấy phản ánh và ảnh vừa gửi; bắt đầu/hoàn thành; cư dân thấy tiến độ | Khớp dữ liệu đã gửi | | |

## Giới hạn body của proxy
Ghi lại tại đây nếu gặp (mã trạng thái, kích thước tệp, hệ thống chặn: Vercel rewrite hay Funnel). Không tự suy ra giới hạn.

- Vercel rewrite: _chưa biết_
- Funnel: _chưa biết_
