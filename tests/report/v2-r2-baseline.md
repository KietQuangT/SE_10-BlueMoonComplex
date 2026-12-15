# V2-R2: baseline NFR-PERF-001 trước schema v2 — 15/12/2026

**Kết quả: đạt ở cả hai mức dữ liệu.** p95 cao nhất 504.3 ms, max cao nhất 506.8 ms, so với ngưỡng 3.000 ms (Q2-16, D34).

## Đo cái gì, ở đâu

| Mục | Giá trị |
|---|---|
| Mã nguồn | `fa17d47`: `main` ngay trước migration v2 đầu tiên (V12, PR #63); schema V1..V11 |
| Máy | MacBook Apple M1 Pro 10 nhân, 16 GB, macOS 27.0.1. Máy đang tự host bản demo (backend sau Tailscale Funnel), nên coi là "máy demo" của Q2-16; nhóm chọn máy khác thì đo lại |
| Backend | JDK 21, jar chạy trực tiếp trên máy, 1 tiến trình, cấu hình mặc định, cổng 127.0.0.1:8099 |
| MySQL | 8.4.13 trong Docker (VM 6 CPU, 3,8 GB), buffer pool 128 MB, dữ liệu trên **tmpfs (không có I/O đĩa)** |
| Tải | một người dùng, tuần tự, qua HTTP có đăng nhập và CSRF; 10 lần warm-up, 30 lần đo; p95 nearest-rank |
| Phân trang | 20 dòng mỗi trang; C05 100 dòng |

## Dữ liệu (giả, sinh xác định, không có PII thật)

| Mức | Hộ | Nhân khẩu | Kỳ thu | Hóa đơn | Dòng phí | Phiếu thu |
|---|---|---|---|---|---|---|
| A | 10.000 | 30.000 | 1 | 10.000 | 20.000 | 7.000 |
| B | 10.000 | 30.000 | 12 | 120.000 | 240.000 | 84.000 |

"10.000 hồ sơ" không nói rõ là hộ, nhân khẩu hay hóa đơn, nên hộ, nhân khẩu, hóa đơn và dòng phí đều có ít nhất 10.000 dòng ở cả hai mức. Mức A có 7.000 phiếu thu và 1 kỳ thu. `payment_credit_allocations` rỗng ở cả hai mức. Mức B là một năm lịch sử.

## Thời gian (ms)

| Ca | Tra cứu | Truy vấn HTTP (GET) | A p95 | A max | B p95 | B max |
|---|---|---|---|---|---|---|
| R01 | Danh sách hộ, trang đầu | `/api/v1/households?page=0&size=20` | 24.4 | 28.1 | 16.3 | 17.9 |
| R02 | Danh sách hộ, trang cuối | `/api/v1/households?page=499&size=20` | 26.5 | 26.8 | 15.1 | 15.4 |
| R03 | Tìm hộ theo mã căn hộ | `/api/v1/households?apartmentCode=P09999` | 16.5 | 17.1 | 15.9 | 16.1 |
| R04 | Gợi ý theo tên, nhiều kết quả | `/api/v1/residents/suggest?q=Văn` | 30.8 | 47.0 | 22.1 | 27.0 |
| R05 | Gợi ý theo tên, không có kết quả (quét hết) | `/api/v1/residents/suggest?q=Không Tồn Tại` | 47.4 | 49.4 | 43.9 | 44.1 |
| R06 | Nhân khẩu của một hộ | `/api/v1/households/9999/residents` | 13.9 | 14.1 | 14.3 | 14.5 |
| R07 | Tìm cư dân theo tên, trang đầu | `/api/v1/voluntary-donors?q=Văn&size=20` | 19.9 | 24.6 | 17.6 | 17.9 |
| R08 | Tìm cư dân theo tên, trang cuối | `/api/v1/voluntary-donors?q=Văn&size=20&page=299` | 53.3 | 59.3 | 47.7 | 47.8 |
| R09 | Tìm cư dân theo tên, không có kết quả | `/api/v1/voluntary-donors?q=Không Tồn Tại&size=20` | 40.3 | 44.4 | 37.6 | 39.4 |
| C01 | Kế toán: còn nợ, trang đầu | `/api/v1/payment-invoices` | 54.9 | 55.6 | 479.8 | 490.6 |
| C02 | Kế toán: tìm theo mã căn hộ | `/api/v1/payment-invoices?paymentStatus=ALL&q=P09999` | 41.4 | 43.4 | 368.0 | 368.5 |
| C03 | Kế toán: tất cả, trang cuối | `/api/v1/payment-invoices?paymentStatus=ALL&size=20&page=499` (B: `page=5999`) | 52.9 | 53.4 | 504.3 | 506.8 |
| C04 | Kế toán: trả một phần, một kỳ | `/api/v1/payment-invoices?paymentStatus=PARTIALLY_PAID&period=2026-12` | 54.2 | 60.1 | 230.4 | 238.8 |
| C05 | Hóa đơn của một kỳ, 100 dòng | `/api/v1/billing-periods/1/invoices?page=0&size=100` | 18.2 | 18.6 | 16.7 | 16.8 |
| C06 | Cư dân: hóa đơn của hộ mình | `/api/v1/resident/invoices` | 14.7 | 15.5 | 14.2 | 14.3 |

## Nhận xét từ EXPLAIN ANALYZE (mức B; đầy đủ ở `v2-r2-baseline/explain.txt`)

1. **Danh sách khoản thu của kế toán tăng theo tổng số hóa đơn.** C01 và C03 gom toàn bộ `payment_receipts` và ghép mọi hóa đơn đã phát hành rồi mới sắp xếp, cắt trang (C01 còn lọc theo trạng thái sau khi ghép); câu đếm làm lại việc đó một lần nữa. Ở 120.000 hóa đơn mỗi câu khoảng 0,25–0,33 giây. C02 lọc mã căn hộ ngay khi đọc `invoices` (chỉ 12 dòng được ghép) nhưng vẫn gom toàn bộ phiếu thu, mỗi câu khoảng 0,18 giây. Ngoại suy thì chạm 3 giây khi hóa đơn lên cỡ vài trăm nghìn đến một triệu; **ngoại suy này chưa đo**.
2. Tìm cư dân theo tên dùng `LIKE '%q%'`. Khi không có kết quả (R05, R09) MySQL đi hết 30.000 dòng, khoảng 19–25 ms mỗi câu. Khi có nhiều kết quả, trang đầu dừng sớm (R04, R07: vài ms); trang cuối (R08) khoảng 23 ms. R07 và R08 có thêm câu đếm quét toàn bảng, khoảng 5 ms. Khối R09 trong `explain.txt` có một câu đếm mà request R09 không chạy (Spring Data bỏ `COUNT` khi trang đầu chưa đầy).
3. Danh sách hộ, hóa đơn của một kỳ và hóa đơn của cư dân dùng chỉ mục, không đáng kể.

Không đổi mã, chỉ mục hay migration trong task này.

## Chạy lại

```bash
# jar build từ đúng commit cần đo; DB là MySQL 8.4 TRỐNG dùng một lần, env có DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD
tests/perf/v2-r2/run.sh <jar> <db.env> <thư mục kết quả>
```

`seed_*.sql` viết cho schema V1..V11. V2-70 đo sau v2 cần kiểm lại cột mới bắt buộc trước khi dùng.

## Chưa đo

- Nhiều người dùng đồng thời (Q2-16 không yêu cầu).
- Qua trình duyệt, TLS, Vercel/Funnel; DB trên đĩa thật; container backend có giới hạn bộ nhớ.
- Trang khoản thu dưới quyền ADMIN (cùng truy vấn với kế toán); API xuất XLSX.
- Cấn trừ số dư khi `payment_credit_allocations` có dữ liệu: C01–C04 và C06 có ghép bảng này nhưng bảng đang rỗng.
