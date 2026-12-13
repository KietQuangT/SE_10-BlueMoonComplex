# V2-40 — checklist kiểm đăng ký khách thăm trên điện thoại thật (VIS-05.1)

**Trạng thái: chờ kiểm trên thiết bị thật.** Chưa có kết quả nào trên điện thoại hay qua Vercel/Funnel; giả lập di động của Chromium không thay thế bước này. Không điền kết quả suy đoán vào bảng dưới.

## Điều kiện
- Môi trường thử được cho phép. Không dùng dữ liệu thật; không đổi cấu hình Vercel, Funnel, CORS hay triển khai backend khi chưa được duyệt.
- Hai tài khoản cư dân thử cùng một hộ đang hoạt động, một cư dân hộ khác, một hộ ngừng hoạt động và một tài khoản ADMIN thử.
- Tên khách thử là dữ liệu giả. Chuẩn bị sẵn: (a) tên tiếng Việt có dấu, (b) tên có emoji, (c) tên dài đúng 100 ký tự, (d) tên có ký tự điều khiển hướng chữ (dán chuỗi `An` + U+202E + `gnirts`, nếu bàn phím không gõ được thì dán từ ghi chú).
- Ghi lại: model điện thoại, hệ điều hành, trình duyệt và phiên bản, mạng (Wi‑Fi/4G), địa chỉ môi trường, ngày giờ.

## Các bước (ghi Đạt / Không đạt / Không áp dụng và ghi chú)
| # | Việc cần kiểm | Kết quả mong đợi | Kết quả | Ghi chú |
|---|---|---|---|---|
| 1 | Đăng nhập cư dân, mở "Hộ gia đình của tôi" → "Khách thăm" | Danh sách hiện; thanh điều hướng dưới vẫn 4 mục, tab "Hộ của tôi" sáng | | |
| 2 | Bấm "Đăng ký khách" | Form một trang; không bị thanh điều hướng dưới che nút Gửi ở cuối | | |
| 3 | Chọn ngày bằng bộ chọn ngày gốc của điện thoại | Ngày trước hôm nay và sau 30 ngày không chọn được hoặc báo lỗi tiếng Việt | | |
| 4 | Chọn giờ bằng bộ chọn giờ gốc | Dòng "Giờ đến: dd/mm/yyyy hh:mm" khớp giờ đã chọn, ghi rõ giờ Việt Nam | | |
| 5 | Nhập tên (a), (b), (c) | Hiển thị đúng; bộ đếm tính theo ký tự, không theo đơn vị UTF‑16 | | |
| 6 | Nhập biển số `29-a.12345` | Dòng xem trước "29A12345"; để trống biển số vẫn gửi được | | |
| 7 | Gửi một lượt hợp lệ | Quay về danh sách, thấy "Đã đăng ký khách #…"; lượt mới nằm đúng thứ tự | | |
| 8 | Chạm "Đăng ký khách" nhiều lần liên tiếp | Chỉ tạo đúng 1 lượt (đối chiếu danh sách và ADMIN) | | |
| 9 | Đăng ký tên (d) có ký tự hướng chữ | Danh sách hiện nhãn `[U+202E]`; dòng và cột bên cạnh không bị đảo thứ tự | | |
| 10 | Đăng ký đủ 10 lượt cho một ngày rồi gửi lượt thứ 11 (có thể thêm bằng tài khoản thứ hai cùng hộ) | Thông báo "đã có đủ 10 lượt", bản nháp còn nguyên | | |
| 11 | Đăng nhập hộ ngừng hoạt động | Xem được danh sách cũ; form báo hộ ngừng hoạt động, nút gửi không dùng được | | |
| 12 | Mạng yếu / bật chế độ máy bay giữa lúc gửi | Hiện "chưa xác định kết quả"; không tự gửi lại; "Kiểm tra danh sách" đối soát đúng; "Vẫn đăng ký lại" có cảnh báo trùng | | |
| 13 | Hết phiên khi đang soạn (đợi hết hạn hoặc ADMIN xóa phiên rồi bấm Gửi) | Quay về đăng nhập; sau đăng nhập lại cùng tài khoản bản nháp còn và không tự gửi; đăng nhập tài khoản khác thì bản nháp bị xóa | | |
| 14 | Danh sách dài: đổi số dòng, bấm ‹ › | Không tràn ngang; vùng chạm ≥ 44 px; hàng xếp chồng đọc được | | |
| 15 | Đổi giao diện sáng/tối ở danh sách và form | Chữ đọc được, viền ô nhập và lỗi thấy rõ | | |
| 16 | Xoay ngang điện thoại ở form | Không mất nút Gửi, không tràn ngang | | |
| 17 | ADMIN: mở "Khách thăm", thấy lượt vừa gửi kèm mã hộ | Khớp dữ liệu đã gửi | | |
| 18 | ADMIN: "Dọn dữ liệu cũ" | Hộp xác nhận, tiêu điểm ở "Quay lại"; sau khi xác nhận báo số lượt đã xóa lấy từ máy chủ | | |

## Giới hạn
Ghi lại tại đây nếu gặp lỗi liên quan proxy hoặc mạng (mã trạng thái, hệ thống chặn). Không tự suy ra nguyên nhân.
