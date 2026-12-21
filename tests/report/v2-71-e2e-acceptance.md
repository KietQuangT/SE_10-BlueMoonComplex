# Báo cáo kiểm thử chi tiết: E2E, hồi quy và nghiệm thu (V2-71)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-71-e2e-acceptance.md`](../cases/v2-71-e2e-acceptance.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 13 ca từ `E2E2-01.1` đến `E2E2-05.2` thuộc tác vụ `V2-71` (chạy lần đầu ngày `16/12/2026` trên `main@9d97c08`, đối chiếu hoàn tất ngày `21/12/2026` trên `main@d7258fb` sau các PR `#159`, `#160`, `#161` và GitHub Actions CI trên Ubuntu Linux / `mysql:8.4`). Kết quả cập nhật: **13 Đạt** (`100%`), **0 Không đạt**, **0 Bị chặn**, **0 Chưa thực thi**. *(Lượt chạy cục bộ Windows ngày `16/12/2026` trước khi đối chiếu Linux CI & `V2-70`: 10 Đạt, 2 Không đạt môi trường Windows/MySQL `9.7.4`, 1 Chưa thực thi `E2E2-05.2`.)*

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **13** |
| Số ca Đạt (Pass) | **13** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **0** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **100%** |

---

## 2. Môi trường và bằng chứng thực thi

- **Môi trường chạy thực tế (ngày 16/12/2026, `main@9d97c08`):**
  - Hệ điều hành Windows, Node.js, Vitest `3.2.7` (`jsdom`), Vite `6.4.5`, Temurin JDK `21.0.13`, Spring Boot JAR (`bluemoon-backend-0.1.0-SNAPSHOT.jar`, `--spring.profiles.active=local`, cổng `127.0.0.1:8080`, `/actuator/health` trả `UP`), MySQL cách ly `9.7.4` (cổng `127.0.0.1:3322`, `--default-time-zone=+00:00`, hai schema biệt lập `bluemoon_v271_it` và `bluemoon_v271_e2e` với Flyway `V1`–`V25`), Playwright MCP và trình duyệt điện thoại thật kết nối cùng mạng Wi-Fi qua Vite `--host 0.0.0.0:5173`.
  - Dữ liệu tổng hợp dùng riêng cho phiên E2E & điện thoại (đã dọn sạch toàn bộ daemon và thư mục tạm sau khi kiểm): 2 hộ `ACTIVE` (`V271-H01` căn `A-301` `72.00 m²`, `V271-H02` căn `A-302` `65.00 m²`), 3 nhân khẩu `RESIDING`, 4 tài khoản tổng hợp (`v271_admin`, `v271_acc`, `v271_res1`, `v271_res2`), 1 thiết bị (`Thang nhôm 3m`), 2 kỳ thu `ISSUED` (`2026-11` hạn `2026-12-05` kèm nhắc nợ quá hạn `410.000 đ` cho `V271-H01`, và `2026-12` hạn `2026-12-31` chuẩn bị cho lượt thử điện thoại).
- **Đối chiếu bổ sung ngày `21/12/2026` trên `main@d7258fb` (môi trường chuẩn Ubuntu Linux + MySQL `8.4`):**
  - GitHub Actions `Backend` run `#50472826757` (`main@d7258fb`, `2026-12-19`, `ubuntu-latest`, Temurin JDK `21`, `mysql:8.4`): `changes`, `backend-tests` (`./mvnw -B -ntp -Pintegration verify`), `verify` đều **SUCCESS**.
  - GitHub Actions `Backend` run `#50441225154` (`main@edbe40a`, sau PR `#159` sửa 13 lỗi E2E) và `Frontend` run `#50441225159` (`ubuntu-latest`, Node `22`, `npm ci`, `npm test`, `npm run build`, `Deploy to Vercel`): đều **SUCCESS**.
  - Hiệu năng sau `v2` (`V2-70`, PR `#160` `97a6799`, báo cáo [`tests/report/v2-70-performance.md`](v2-70-performance.md)): `./mvnw -B -ntp package` đạt **537/537** unit tests PASS; 24 ca × 2 mức dữ liệu trên MySQL `8.4.13` đều dưới `3.000 ms`.
  - Biên bản nghiệm thu tổng thể đã lập tại [`docs/sprint-2/ACCEPTANCE.md`](../../docs/sprint-2/ACCEPTANCE.md).

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `E2E2-01.1` | Hồi quy toàn bộ Frontend (`Vitest` + `tsc -b && vite build`) | ✅ Đạt | `npm test -- --maxWorkers=1`: **75/75 tệp, 820/820 tests Đạt** (`300.79s`, `0` thất bại); `npm run build` thành công trong `3.86s` (`dist/index.html 1.39 kB`, `index-CtfI5r8g.css 142.13 kB`, `index-BXjnlImr.js 933.28 kB`). GitHub Actions `Frontend` run `#50441225159` (`main@edbe40a`, Node `22`) **SUCCESS** và đã deploy Vercel |
| `E2E2-01.2` | Hồi quy Backend Unit Test (`Surefire`) | ✅ Đạt | Đối chiếu Linux/OpenJDK `21`: GitHub Actions `Backend` run `#50472826757` (`main@d7258fb`, `ubuntu-latest`) **SUCCESS** (gồm `BackupCliSafetyTest` trên Linux); bản dựng `V2-70` (`edbe40a`, OpenJDK `21.0.9`) `./mvnw -B -ntp package` đạt **537/537** unit tests PASS (`0` fail/error/skip). *(Lưu ý lịch sử lượt chạy Windows `16/12/2026`: 532/534 do `Files.setPosixFilePermissions` không hỗ trợ trên Windows; loại lớp này đạt 531/531.)* |
| `E2E2-01.3` | Hồi quy Backend Integration Test (`Failsafe` `-Pintegration verify`) | ✅ Đạt | Đối chiếu stack chuẩn Linux/`mysql:8.4`: GitHub Actions `Backend` run `#50472826757` (`main@d7258fb`) và `#50441225154` (`edbe40a`) `./mvnw -B -ntp -Pintegration verify` đều **SUCCESS**; 11 ca yêu cầu quyền `CREATE DATABASE` (user CI không phải root nên skip) đã được verifier kiểm đạt **11/11** trên MySQL `8.4` (`qa-db.sh`) tại `V2-R6` (`94b1cb4`). *(Lưu ý lịch sử lượt Windows/MySQL `9.7.4` `16/12/2026`: 499/503, 3 failure + 1 error ở `NotificationIT#176` và `DebtReminderIT` `qa11/12/27`.)* |
| `E2E2-02.1` | E2E: Nhắc nợ quá hạn → tạo yêu cầu QR mô phỏng | ✅ Đạt | `v271_res1` xem nhắc nợ `"Khẩn · Nhắc nợ phí"` (`410.000 đ`) tại `/resident/notifications` → bấm `"Thanh toán bằng QR"` → tạo QR tại `/resident/payment-request` (`POST /api/v1/resident/payment-requests => 201`), hiển thị `#1`, `MÔ PHỎNG`, `MOPHONG-000000` |
| `E2E2-02.2` | E2E: Kế toán xác nhận QR & xem biên lai | ✅ Đạt | `v271_acc` xác nhận `#1` tại `/accountant/payment-requests`: MySQL ghi `payment_requests.status='CONFIRMED'` (`decided_by=2`) và `payment_receipts.id=1` (`QR_SIM`, `410000`, `debt_after=0`, `POSTED`); `/accountant/receipts/1` hiện `PHIẾU THU #1`, `MÔ PHỎNG`, `"Không phải hóa đơn thuế, không chữ ký số."` |
| `E2E2-02.3` | E2E: Cư dân đối chiếu hóa đơn đã đóng & biên lai | ✅ Đạt | `v271_res1` tại `/resident/invoices` thấy công nợ `0 đ`, kỳ `11/2026` `"Đã thanh toán"`, phiếu `#1` `QR mô phỏng`; mở `/resident/receipts/1` hiện đủ nội dung `PHIẾU THU #1` và nút `In / Lưu PDF` |
| `E2E2-03.1` | E2E: Cư dân gửi phản ánh kèm ảnh PNG & tải ảnh | ✅ Đạt | `v271_res1` gửi phản ánh `#1` kèm ảnh PNG (`POST /api/v1/resident/feedback => 201`), MySQL ghi `feedback.id=1` (`NEW`) và `feedback_images.id=1` (`image/png`, `1035` bytes); mở dòng phản ánh tải `GET /api/v1/resident/feedback/1/images/1 => 200` |
| `E2E2-03.2` | E2E: Admin xử lý đến hoàn thành & thông báo cho cư dân | ✅ Đạt | `v271_admin` mở `/admin/feedback` tải ảnh (`GET /api/v1/feedback/1/images/1 => 200`), phân công `"Tổ kỹ thuật điện nước"` (`IN_PROGRESS`) rồi hoàn thành (`COMPLETED`, lưu `completed_at`); `v271_res1` thấy `"Đã hoàn thành"` ở `/resident/feedback` và đủ `"Phản ánh đang được xử lý"`, `"Phản ánh đã hoàn thành"` ở `/resident/notifications` |
| `E2E2-04.1` | E2E: Cô lập dữ liệu chéo hộ (`V271-H02` vs `V271-H01`) | ✅ Đạt | Phiên `v271_res2` (`V271-H02`) gọi `GET /api/v1/resident/invoices/1`, `/api/v1/resident/receipts/1` và `/api/v1/resident/feedback/1/images/1` đều trả **404** |
| `E2E2-04.2` | E2E: Ma trận phân quyền RBAC 3 vai trò | ✅ Đạt | Kiểm tra HTTP trực tiếp trên `127.0.0.1:8080`: `v271_res2` gọi `/accounts`, `/payment-invoices`, `/feedback` trả **403**; `v271_acc` gọi `/accounts`, `/feedback`, `/resident/invoices` trả **403**; `v271_admin` gọi `POST /api/v1/invoices/2/receipts` trả **403** (7/7 ca **403**) |
| `E2E2-04.3` | Kiểm tra gói chạy local (`scripts/`) | ✅ Đạt | `node --check scripts/seed-demo.mjs` thoát `0`; kiểm tra có đủ `dev-all.sh`, `free-dev-ports.sh`, `mock-email.sh`, `restore-rehearsal.sh`, `seed-demo.mjs` |
| `E2E2-05.1` | Thử nghiệm trực tiếp trên điện thoại thật qua LAN Wi-Fi | ✅ Đạt | Kiểm tra LAN trước lượt thử cho `GET /`, `GET /api/v1/system/info` và `POST /api/v1/auth/login` (`Origin` LAN) đều **200 OK**. Người kiểm thử xác nhận `"tất cả đều ok"` cho 5 mục checklist; CSDL `bluemoon_v271_e2e` ghi nhận thực tế `payment_requests #2` (`410000`, `CANCELLED`), `feedback #2` (`NEW`) kèm `feedback_images #2` (`image/jpeg`, `1.412.953` bytes), `visitors #1`, `equipment_bookings #1` (`BOOKED`), tổng `22` bản ghi `audit_log`. Giới hạn: chưa ghi tên model điện thoại/trình duyệt và chưa đo qua Vercel/Tailscale Funnel |
| `E2E2-05.2` | Nghiệm thu tổng thể (`V2-70`, biên bản, xác nhận PO) | ✅ Đạt | `V2-70` đã hoàn tất & tick ngày `19/12/2026` (PR `#160` `97a6799`, báo cáo [`v2-70-performance.md`](v2-70-performance.md)): mức A max `96,0 ms` / mức B max `652,5 ms` (`<< 3.000 ms`, Sơn duyệt & chấp nhận lệch cấu hình VM, Tuấn đồng ý nhận đầu ra); PR `#159` (`b7bad1a`) sửa `13` lỗi E2E; PR `#161` (`bc7f870`) vá script backup Linux; đã lập biên bản nghiệm thu tổng thể [`docs/sprint-2/ACCEPTANCE.md`](../../docs/sprint-2/ACCEPTANCE.md) kèm danh mục lỗi tồn đọng & giới hạn đã biết |

---

## 4. Phát hiện và lưu ý kỹ thuật

1. **Khác biệt môi trường lịch sử trên Windows/MySQL `9.7.4` vs stack chuẩn Linux/MySQL `8.4`:**
   - Lượt chạy `16/12/2026` trên Windows ghi nhận 2 lỗi POSIX ở `BackupCliSafetyTest` và 4 lỗi trên MySQL `9.7.4` cục bộ; khi đối chiếu trên stack chuẩn `ubuntu-latest` + Temurin JDK `21` + `mysql:8.4` qua GitHub Actions (`#50472826757` `main@d7258fb`, `#50441225154` `main@edbe40a`), toàn bộ CI đều **SUCCESS** (`537/537` unit tests tại `edbe40a`; `11/11` ca IT cần `CREATE DATABASE` đã xanh ở `V2-R6` `94b1cb4` trên MySQL `8.4`).
2. **Các điểm tồn đọng đã ghi nhận có kiểm soát (xem chi tiết tại [`docs/sprint-2/ACCEPTANCE.md`](../../docs/sprint-2/ACCEPTANCE.md)):**
   - `V2-R3`: script backup đã sửa tương thích Linux ở PR `#161`, còn diễn tập restore định kỳ + `systemd` timer trên host Linux vận hành thật.
   - `BUG-001` (Minor, logging `X-Request-Id`), `BUG-002` (tài liệu `routes.md` mục `ROUTE-20.ADMIN` chưa đồng bộ `D25`), chưa ghi tên model điện thoại/trình duyệt và chưa đo upload qua Vercel/Funnel.
   - Xác nhận bằng chữ ký văn bản của PO/giảng viên & các thành viên còn chờ ký trực tiếp khi bảo vệ cuối kỳ.
