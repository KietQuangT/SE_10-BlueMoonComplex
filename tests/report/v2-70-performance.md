# V2-70: đo hiệu năng sau schema v2 — 19/12/2026

**Kết quả: đạt ngưỡng ≤ 3.000 ms ở cả hai mức dữ liệu.** Lượt đo chính thức có p95 cao nhất 84.1 ms / max 96.0 ms ở mức A (`R08`), và p95 cao nhất 643.2 ms / max 652.5 ms ở mức B (`C01`), so với ngưỡng 3.000 ms (Q2-16, D34). Lượt đo độc lập thứ hai cũng đạt ngưỡng ở cả hai mức (mức A: p95 cao nhất 75.0 ms / max 84.5 ms; mức B: p95 cao nhất 533.3 ms / max 533.5 ms). **Lưu ý cấu hình:** Docker VM lần này là 8 CPU / ~7,75 GiB (V2-R2: 6 CPU / 3,8 GB) và stack `bluemoon-public` chạy song song, nên **không phải cấu hình giống hệt V2-R2**.

## Đo cái gì, ở đâu

| Mục | Giá trị |
|---|---|
| Mã nguồn | `edbe40a` (`main` sau PR #159, schema V1..V25); nhánh đo `934b0ce` chỉ thêm kịch bản trong `tests/perf/v2-70/`, không sửa mã sản phẩm |
| Build & kiểm thử đơn vị | OpenJDK `21.0.9`, `./mvnw -B -ntp package`: `Tests run: 537, Failures: 0, Errors: 0, Skipped: 0` (`25.589 s`) |
| Máy | MacBook Pro (`MacBookPro18,1`), Apple M1 Pro 10 nhân (8 Performance + 2 Efficiency), 16 GB RAM (`17179869184` bytes), macOS `27.0.1` (`26A434`). Đây là máy của Sơn; Tuấn chưa xác nhận là "máy demo" của Q2-16 |
| Backend | JDK 21, jar `bluemoon-backend-0.1.0-SNAPSHOT.jar` chạy trực tiếp trên máy, 1 tiến trình, cấu hình mặc định, cổng `127.0.0.1:8099` |
| MySQL | `8.4.13` trong Docker Desktop (`29.1.3`), VM **8 CPU / `8322383872` bytes (~7,75 GiB RAM)**, container `bluemoon-perf-v270` (`127.0.0.1:33970`), buffer pool `134217728` bytes (128 MiB), dữ liệu trên **tmpfs (không có I/O đĩa)** |
| Tải | một người dùng, tuần tự, qua HTTP có đăng nhập và CSRF; 10 lần warm-up, 30 lần đo; p95 nearest-rank; mọi request kiểm HTTP 200 và `(rows, total)` |
| Phân trang | 20 dòng mỗi trang; `C05`, `V01`, `V02` 100 dòng |

### Khác biệt so với V2-R2

- **Cấu hình Docker VM khác V2-R2:** V2-70 chạy trên VM **8 CPU / ~7,75 GiB RAM**, còn V2-R2 chạy trên VM **6 CPU / 3,8 GB RAM**. Do đó phép đo này **không phải cấu hình giống hệt V2-R2**.
- **Stack công khai chạy song song:** `bluemoon-public-backend-1` và `bluemoon-public-db-1` (healthy) đều ở trạng thái `Up` trong suốt lượt đo chính thức và lượt đo độc lập thứ hai (đúng quyết định G1).
- **Dữ liệu trên tmpfs:** cả V2-R2 và V2-70 đều đặt `/var/lib/mysql` trên `--tmpfs`, nên không đo I/O đĩa.
- **Schema và dữ liệu v2:** V2-70 đo trên schema V1..V25 và có thêm dữ liệu ở `users`, `vehicles`, `notifications` (chi tiết bên dưới). Báo cáo không gán nguyên nhân nhanh/chậm giữa V2-70 và V2-R2 cho bất kỳ yếu tố nào chưa được kiểm chứng tách riêng.

## Dữ liệu (giả, sinh xác định, không có PII thật)

Nguồn: `tests/report/v2-70-performance/counts.txt`.

| Mức | Hộ | Nhân khẩu | Kỳ thu | Hóa đơn | Dòng phí | Phiếu thu | `users` | `vehicles` | `notifications` |
|---|---|---|---|---|---|---|---|---|---|
| A | 10.000 | 30.000 | 1 | 10.000 | 20.000 | 7.000 | 10.000 | 19.000 | 12.000 |
| B | 10.000 | 30.000 | 12 | 120.000 | 240.000 | 84.000 | 10.000 | 19.000 | 12.000 |

Chi tiết bảng v2 mới (giống nhau ở cả mức A và mức B):
- `vehicles`: `15.000` `ACTIVE` (`10.000 MOTORBIKE` + `5.000 CAR`) và `4.000` `INACTIVE` (`MOTORBIKE`).
- `notifications`: `2.000` `ALL`, `4.000` `HOUSEHOLD` thường (`reminder_date IS NULL`), `2.000` `HOUSEHOLD` nhắc nợ (`reminder_date IS NOT NULL`), `4.000` `ACCOUNT`.
- `payment_credit_allocations` rỗng ở cả hai mức.
- Số dòng của 6 bảng cũ (`households`, `residents`, `billing_periods`, `invoices`, `invoice_lines`, `payment_receipts`) giữ nguyên so với V2-R2.

### Thay đổi seed so với V2-R2

- `seed_a.sql`, `seed_b.sql`, `seed_invoices.sql`, `bootstrap_admin.py`: **không sửa (`0 diff` so với `tests/perf/v2-r2/`)**. Các cột mới từ V12..V25 tương thích ngược qua giá trị mặc định (`users.password_version DEFAULT 0`, `payment_receipts.method DEFAULT 'CASH'`, `payment_receipts.payment_request_id NULL`).
- Thêm mới `tests/perf/v2-70/seed_v2.sql` (chạy sau `seed_a.sql` và `seed_invoices.sql` ở mức A):
  - `users`: bổ sung `9.997` tài khoản `RESIDENT` (`perf.resident.00002..09998`, dùng lại hash mật khẩu của `perf.admin`, `must_change_password = FALSE`, cứ 50 dòng thì 1 dòng `INACTIVE`), nâng tổng từ `3` (V2-R2) lên `10.000`.
  - `vehicles`: chèn `19.000` dòng (`10.000` xe máy `ACTIVE`, `5.000` ô tô `ACTIVE` cho các hộ lẻ, `4.000` xe máy `INACTIVE` cho hộ `n % 5 IN (1, 4)`).
  - `notifications`: chèn `12.000` dòng trộn đủ 3 `target_type` (`ALL`, `HOUSEHOLD` thường, `HOUSEHOLD` nhắc nợ, `ACCOUNT`), trong đó hộ `HO00001` (`perf.resident`) có `25` tin `HOUSEHOLD` thường, `25` tin nhắc nợ đã lưu trữ và `25` tin `ACCOUNT`. Kết thúc bằng `ANALYZE TABLE users, vehicles, notifications;`.

## Thời gian lượt đo chính thức (ms)

Nguồn: `tests/report/v2-70-performance/result-A.json` và `tests/report/v2-70-performance/result-B.json`. Ở mức B, `C03` dùng `page=5999` (trong bảng dưới ghi path mức A `page=499`).

| Ca | Tra cứu | Truy vấn HTTP (GET) | A p95 | A max | B p95 | B max |
|---|---|---|---|---|---|---|
| R01 | Danh sách hộ, trang đầu | `/api/v1/households?page=0&size=20` | 25.9 | 39.3 | 23.0 | 24.6 |
| R02 | Danh sách hộ, trang cuối | `/api/v1/households?page=499&size=20` | 24.5 | 31.8 | 37.1 | 62.1 |
| R03 | Tìm hộ theo mã căn hộ | `/api/v1/households?apartmentCode=P09999` | 21.7 | 24.9 | 24.5 | 32.8 |
| R04 | Gợi ý theo tên, nhiều kết quả | `/api/v1/residents/suggest?q=V%C4%83n` | 34.8 | 34.9 | 27.1 | 27.9 |
| R05 | Gợi ý theo tên, không có kết quả (quét hết) | `/api/v1/residents/suggest?q=Kh%C3%B4ng%20T%E1%BB%93n%20T%E1%BA%A1i` | 74.7 | 78.7 | 64.7 | 73.4 |
| R06 | Nhân khẩu của một hộ | `/api/v1/households/9999/residents` | 18.7 | 19.0 | 15.7 | 17.3 |
| R07 | Tìm cư dân theo tên, trang đầu | `/api/v1/voluntary-donors?q=V%C4%83n&size=20` | 32.0 | 33.2 | 34.2 | 40.6 |
| R08 | Tìm cư dân theo tên, trang cuối | `/api/v1/voluntary-donors?q=V%C4%83n&size=20&page=299` | 84.1 | 96.0 | 65.3 | 67.1 |
| R09 | Tìm cư dân theo tên, không có kết quả | `/api/v1/voluntary-donors?q=Kh%C3%B4ng%20T%E1%BB%93n%20T%E1%BA%A1i&size=20` | 65.8 | 66.0 | 63.1 | 71.8 |
| C01 | Kế toán: còn nợ, trang đầu | `/api/v1/payment-invoices` | 67.4 | 75.3 | 643.2 | 652.5 |
| C02 | Kế toán: tìm theo mã căn hộ | `/api/v1/payment-invoices?paymentStatus=ALL&q=P09999` | 57.3 | 58.1 | 487.7 | 506.4 |
| C03 | Kế toán: tất cả, trang cuối | `/api/v1/payment-invoices?paymentStatus=ALL&size=20&page=499` (B: `page=5999`) | 68.0 | 84.3 | 595.5 | 603.6 |
| C04 | Kế toán: trả một phần, một kỳ | `/api/v1/payment-invoices?paymentStatus=PARTIALLY_PAID&period=2026-12` | 65.9 | 71.0 | 270.8 | 358.5 |
| C05 | Hóa đơn của một kỳ, 100 dòng | `/api/v1/billing-periods/1/invoices?page=0&size=100` | 26.3 | 29.9 | 35.7 | 39.8 |
| C06 | Cư dân: hóa đơn của hộ mình | `/api/v1/resident/invoices` | 19.3 | 21.0 | 24.5 | 32.6 |
| V01 | BQT: danh sách tài khoản, trang đầu (100 dòng) | `/api/v1/accounts?page=0&size=100` | 38.3 | 42.6 | 72.6 | 78.6 |
| V02 | BQT: danh sách tài khoản, trang cuối (100 dòng) | `/api/v1/accounts?page=99&size=100` | 51.9 | 61.4 | 70.0 | 78.7 |
| V03 | BQT: phương tiện của một hộ (gồm đã ngừng) | `/api/v1/households/9999/vehicles` | 20.3 | 23.3 | 24.4 | 26.7 |
| V04 | Cư dân: phương tiện đang hoạt động của hộ mình | `/api/v1/resident/vehicles` | 25.5 | 26.8 | 24.6 | 28.8 |
| V05 | Kế toán: biên lai của một hóa đơn | `/api/v1/invoices/9999/receipts?page=0&size=20` | 18.5 | 22.6 | 22.3 | 36.1 |
| V06 | Cư dân: danh sách biên lai của hộ mình | `/api/v1/resident/receipts?page=0&size=20` | 26.9 | 28.3 | 65.9 | 70.7 |
| V07 | Cư dân: thông báo (OR, không lọc lưu trữ) | `/api/v1/resident/notifications?page=0&size=20` | 70.0 | 77.4 | 177.6 | 185.6 |
| V08 | Cư dân: thông báo đang hiệu lực (OR, archived=false) | `/api/v1/resident/notifications?page=0&size=20&archived=false` | 72.9 | 75.0 | 186.4 | 225.2 |
| V09 | Cư dân: thông báo nhắc nợ đã lưu trữ (OR, archived=true) | `/api/v1/resident/notifications?page=0&size=20&archived=true` | 54.0 | 55.7 | 164.2 | 169.2 |

## So sánh với baseline V2-R2 (`R01–R09`, `C01–C06`)

Giá trị trong ngoặc là `Δ = V2-70 - V2-R2` (ms). Số V2-R2 lấy từ `tests/report/v2-r2-baseline.md`.

| Ca | A p95 (V2-R2 → V2-70) | A max (V2-R2 → V2-70) | B p95 (V2-R2 → V2-70) | B max (V2-R2 → V2-70) |
|---|---|---|---|---|
| R01 | 24.4 → 25.9 (+1.5) | 28.1 → 39.3 (+11.2) | 16.3 → 23.0 (+6.7) | 17.9 → 24.6 (+6.7) |
| R02 | 26.5 → 24.5 (-2.0) | 26.8 → 31.8 (+5.0) | 15.1 → 37.1 (+22.0) | 15.4 → 62.1 (+46.7) |
| R03 | 16.5 → 21.7 (+5.2) | 17.1 → 24.9 (+7.8) | 15.9 → 24.5 (+8.6) | 16.1 → 32.8 (+16.7) |
| R04 | 30.8 → 34.8 (+4.0) | 47.0 → 34.9 (-12.1) | 22.1 → 27.1 (+5.0) | 27.0 → 27.9 (+0.9) |
| R05 | 47.4 → 74.7 (+27.3) | 49.4 → 78.7 (+29.3) | 43.9 → 64.7 (+20.8) | 44.1 → 73.4 (+29.3) |
| R06 | 13.9 → 18.7 (+4.8) | 14.1 → 19.0 (+4.9) | 14.3 → 15.7 (+1.4) | 14.5 → 17.3 (+2.8) |
| R07 | 19.9 → 32.0 (+12.1) | 24.6 → 33.2 (+8.6) | 17.6 → 34.2 (+16.6) | 17.9 → 40.6 (+22.7) |
| R08 | 53.3 → 84.1 (+30.8) | 59.3 → 96.0 (+36.7) | 47.7 → 65.3 (+17.6) | 47.8 → 67.1 (+19.3) |
| R09 | 40.3 → 65.8 (+25.5) | 44.4 → 66.0 (+21.6) | 37.6 → 63.1 (+25.5) | 39.4 → 71.8 (+32.4) |
| C01 | 54.9 → 67.4 (+12.5) | 55.6 → 75.3 (+19.7) | 479.8 → 643.2 (+163.4) | 490.6 → 652.5 (+161.9) |
| C02 | 41.4 → 57.3 (+15.9) | 43.4 → 58.1 (+14.7) | 368.0 → 487.7 (+119.7) | 368.5 → 506.4 (+137.9) |
| C03 | 52.9 → 68.0 (+15.1) | 53.4 → 84.3 (+30.9) | 504.3 → 595.5 (+91.2) | 506.8 → 603.6 (+96.8) |
| C04 | 54.2 → 65.9 (+11.7) | 60.1 → 71.0 (+10.9) | 230.4 → 270.8 (+40.4) | 238.8 → 358.5 (+119.7) |
| C05 | 18.2 → 26.3 (+8.1) | 18.6 → 29.9 (+11.3) | 16.7 → 35.7 (+19.0) | 16.8 → 39.8 (+23.0) |
| C06 | 14.7 → 19.3 (+4.6) | 15.5 → 21.0 (+5.5) | 14.2 → 24.5 (+10.3) | 14.3 → 32.6 (+18.3) |

Phần lớn ca của lượt đo chính thức chậm hơn V2-R2 từ vài ms đến khoảng `163 ms` (ở `C01` mức B), nhưng vẫn thấp hơn ngưỡng `3.000 ms` trên `4,5` lần. **Không gán nguyên nhân** cho sự chênh lệch này vì chưa đo cô lập từng biến (VM khác cấu hình, `bluemoon-public` chạy song song, mã/schema mới, dao động nền giữa các lượt chạy).

## Lượt đo độc lập thứ hai (kiểm chứng QA)

Một worker kiểm chứng khác tự build lại JAR từ commit `648b1d4` (mã sản phẩm = `edbe40a`, OpenJDK `21.0.9`, `537/537` test PASS) và chạy lại `run.sh` trên MySQL `8.4.13` dùng một lần riêng trong khi `bluemoon-public` vẫn chạy. Số liệu dưới đây là **lượt đo độc lập thứ hai** (lấy từ `05_qa_report.md`, không nằm trong `result-A.json`/`result-B.json`). `counts.txt` và `mysql.txt` khớp từng byte với lượt đo chính thức.

| Ca | Lượt 2 — A p95 | Lượt 2 — A max | Lượt 2 — B p95 | Lượt 2 — B max |
|---|---|---|---|---|
| R01 | 27.0 | 29.5 | 22.1 | 25.7 |
| R02 | 26.1 | 27.7 | 16.8 | 16.9 |
| R03 | 22.5 | 23.2 | 12.8 | 12.9 |
| R04 | 34.3 | 34.8 | 24.4 | 29.0 |
| R05 | 75.0 | 79.5 | 52.4 | 54.1 |
| R06 | 20.5 | 28.4 | 14.9 | 15.2 |
| R07 | 31.7 | 84.5 | 25.2 | 25.4 |
| R08 | 69.5 | 78.8 | 53.7 | 56.3 |
| R09 | 51.5 | 51.5 | 51.2 | 53.9 |
| C01 | 61.0 | 61.6 | 490.3 | 497.5 |
| C02 | 60.9 | 66.1 | 399.7 | 416.0 |
| C03 | 61.9 | 67.7 | 533.3 | 533.5 |
| C04 | 66.2 | 68.5 | 250.1 | 259.8 |
| C05 | 20.4 | 20.5 | 29.4 | 38.4 |
| C06 | 19.3 | 21.0 | 19.9 | 25.2 |
| V01 | 38.1 | 39.6 | 46.0 | 47.6 |
| V02 | 43.9 | 49.8 | 46.6 | 48.0 |
| V03 | 21.1 | 21.8 | 14.6 | 14.7 |
| V04 | 31.4 | 31.7 | 15.2 | 16.0 |
| V05 | 14.8 | 14.8 | 14.6 | 15.0 |
| V06 | 32.0 | 42.3 | 17.4 | 19.4 |
| V07 | 54.3 | 54.3 | 136.1 | 143.2 |
| V08 | 44.8 | 46.8 | 141.3 | 168.9 |
| V09 | 55.2 | 67.5 | 134.9 | 135.8 |

Chênh lệch lớn nhất giữa lượt 2 và lượt chính thức:
- Mức A `p95`: `V08` (`72.9 → 44.8 ms`, `-28.1 ms`); `max`: `R07` (`33.2 → 84.5 ms`, `+51.3 ms`, trong khi `p95` gần trùng: `32.0` vs `31.7 ms`).
- Mức B `p95`: `C01` (`643.2 → 490.3 ms`, `-152.9 ms`), `C02` (`487.7 → 399.7 ms`, `-88.0 ms`), `C03` (`595.5 → 533.3 ms`, `-62.2 ms`), `V06` (`65.9 → 17.4 ms`, `-48.5 ms`), `V08` (`186.4 → 141.3 ms`, `-45.1 ms`).
- Mức B `max`: `C01` (`652.5 → 497.5 ms`, `-155.0 ms`), `C04` (`358.5 → 259.8 ms`, `-98.7 ms`).

## Nhận xét từ EXPLAIN ANALYZE (trích từ `v2-70-performance/explain.txt`)

1. **Danh sách khoản thu kế toán (`C01–C04`) tăng theo tổng số hóa đơn và phiếu thu.** Ở mức B (`120.000` hóa đơn, `84.000` phiếu thu), cả `C01` lẫn `C03` đều materialize và gom toàn bộ `payment_receipts`:
   - `C01` (đếm): `Aggregate: count(0) (actual time=292..292 rows=1 loops=1)`, bên trong `Group aggregate: sum(payment_receipts.applied_amount) (actual time=0.142..64.3 rows=84000 loops=1)` và `Materialize (actual time=111..111 rows=84000 loops=1)`.
   - `C01` (trang đầu): `Limit: 20 row(s) (actual time=326..326 rows=20 loops=1)`.
   - `C02` (đếm và trang đầu): `actual time=189..189` và `actual time=192..192` — chỉ khớp 12 hóa đơn của `P09999` nhưng vẫn chạy `Materialize (actual time=104..104 rows=84000 loops=1)` và `actual time=105..105`.
   - `C03` (đếm và trang cuối): `actual time=273..273` và `Limit/Offset: 20/119980 row(s) (actual time=365..365 rows=20 loops=1)`.
   - `C04` (đếm và trang đầu): `actual time=120..120` và `actual time=122..122`.
2. **Thông báo cư dân (`V07–V09`) chạy câu OR quét bảng `notifications`, nhưng phần tăng từ mức A lên mức B nằm ở truy vấn tiền đề `BillingReadStore.paymentDebts`.**
   - Câu OR `notifications` ở mức B: `V07` trang đầu `Table scan on n (actual time=0.0157..3.91 rows=12000 loops=1)`, tổng `Limit: 20 row(s) (actual time=5.36..5.37 rows=20 loops=1)`, câu đếm `Aggregate: count(n.id) (actual time=3.46..3.46 rows=1 loops=1)`. `V08` mức B: `actual time=5.25..5.26` và `3.4..3.4`. `V09` mức A: `actual time=4.93..4.94` và `3.26..3.26`.
   - Tiền đề `BillingReadStore.paymentDebts` tăng rõ giữa mức A và mức B do gom toàn bộ `payment_receipts`: mức A `Sort: p.period, i.id (actual time=7.82..7.82 rows=0 loops=1)` (`Materialize ... actual time=7.78..7.78 rows=7000 loops=1`), mức B `Sort: p.period, i.id (actual time=104..104 rows=5 loops=1)` (`Materialize ... actual time=103..103 rows=84000 loops=1`).
3. **Danh sách tài khoản (`V01`, `V02`) quét và sắp xếp toàn bộ `users` (`10.000` dòng).** Ở mức B:
   - `V01`: `Limit: 100 row(s) (actual time=28.5..28.6 rows=100 loops=1)` với `Inner hash join` / `Table scan on u (rows=10000)`; đếm `Count rows in u (actual time=0.732..0.732 rows=1 loops=1)`.
   - `V02`: `Limit/Offset: 100/9900 row(s) (actual time=17.4..17.4 rows=100 loops=1)` qua `Nested loop inner join` trên `fk_users_role`; đếm `Count rows in u (actual time=0.67..0.67 rows=1 loops=1)`.
4. **Phương tiện và biên lai (`V03–V06`) dùng chỉ mục.** Ở mức B:
   - `V03`: `Index lookup on vehicles using idx_vehicle_household_status (household_id=(@household)) (actual time=0.0477..0.049 rows=3 loops=1)`.
   - `V04`: `Index lookup on vehicles using idx_vehicle_household_status (household_id=(@mine), status='ACTIVE') (actual time=0.0313..0.033 rows=2 loops=1)`.
   - `V05`: `Index lookup on r using idx_receipt_invoice (invoice_id=(@paid_invoice)) (reverse) (actual time=0.00892..0.0146 rows=1 loops=1)`.
   - `V06`: `Nested loop inner join` qua `fk_invoice_household` và `idx_receipt_invoice` (`actual time=0.0943..0.0955 rows=9 loops=1`); ở mức A dùng `idx_receipt_household_fifo (reverse)` (`actual time=0.0109..0.012 rows=1 loops=1`).
5. **Tra cứu cư dân (`R04`, `R05`, `R07–R09`) vẫn quét chỉ mục `idx_residents_name` với `LIKE '%q%'`.** Ở mức B: `R05` `Index scan on residents using idx_residents_name (actual time=0.0168..23.4 rows=30000 loops=1)`, `Limit: 10 row(s) (actual time=28.8..28.8 rows=0 loops=1)`; `R08` `Limit/Offset: 20/5980 row(s) (actual time=30.8..30.8 rows=20 loops=1)`; `R09` `actual time=22.4..22.4`.

Không đổi mã sản phẩm, chỉ mục hay migration trong task này.

## Chạy lại

```bash
# 1. Build jar ở commit cần đo với JDK 21
(
  cd backend
  export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  ./mvnw -B -ntp package
)

# 2. Khởi tạo MySQL 8.4 dùng một lần (env đặt ngoài repo, tránh cổng 3306/3307/8080)
ENV_FILE="${TMPDIR:-/tmp}/bluemoon-perf-v270.env"
OUT_DIR="${TMPDIR:-/tmp}/bluemoon-perf-v270-out"
tests/perf/v2-70/db.sh up "$ENV_FILE"

# 3. Chạy đo mức A + mức B và xuất EXPLAIN ANALYZE
tests/perf/v2-70/run.sh backend/target/bluemoon-backend-0.1.0-SNAPSHOT.jar "$ENV_FILE" "$OUT_DIR"

# 4. Dọn container bluemoon-perf-v270 và xóa file env tạm
tests/perf/v2-70/db.sh down
rm -f "$ENV_FILE"
```

## Chưa đo

- Nhiều người dùng đồng thời (Q2-16 không yêu cầu).
- Qua trình duyệt, TLS, Vercel/Funnel; DB trên đĩa thật (I/O đĩa); container backend có giới hạn bộ nhớ.
- Xuất XLSX (`/api/v1/reports/*.xlsx`, `/api/v1/agency-data-packages/{id}/content.xlsx`).
- File import phí `50.000` dòng.
- Cấn trừ số dư khi `payment_credit_allocations` có dữ liệu (bảng đang rỗng ở cả hai mức).
- Thông báo nhắc nợ chưa lưu trữ của hộ được đo: trong `tests/perf/v2-70/seed_v2.sql`, cả 25 tin nhắc nợ của hộ `HO00001` (`perf.resident`) đều đã đặt `reminder_archived_at`, nên ca `V08` (`archived=false`) không đo tin nhắc nợ nào đang hiệu lực.
- Xác nhận máy demo: máy đo là máy của Sơn; Tuấn chưa xác nhận đây là máy demo của Q2-16.
- Các endpoint danh sách v2 chưa có ca đo (kiểm từ `*Controller.java`):
  - Thông báo BQT: `GET /api/v1/notifications` (`NotificationController`)
  - Phản ánh: `GET /api/v1/feedback`, `GET /api/v1/resident/feedback` (`FeedbackController`)
  - Khách thăm: `GET /api/v1/visitors`, `GET /api/v1/resident/visitors` (`VisitorController`)
  - Thiết bị và đặt thiết bị: `GET /api/v1/equipment`, `GET /api/v1/resident/equipment`, `GET /api/v1/equipment-bookings`, `GET /api/v1/resident/equipment-bookings` (`EquipmentController`)
  - Quỹ thu chi: `GET /api/v1/funds`, `GET /api/v1/funds/{id}/entries`, `GET /api/v1/funds/{id}/publications`, `GET /api/v1/resident/funds` (`FundController`)
  - Yêu cầu thanh toán: `GET /api/v1/payment-requests` (`PaymentDecisionController`), `GET /api/v1/resident/payment-requests/current` (`PaymentRequestController`)
  - Import phí và khoản thu kỳ: `GET /api/v1/billing-periods/{id}/imports` (`FeeImportController`), `GET /api/v1/billing-periods/{id}/charges` (`FeeChargeController`)
  - Gói dữ liệu cơ quan: `GET /api/v1/agency-data-packages` (`AgencyDataPackageController`)
