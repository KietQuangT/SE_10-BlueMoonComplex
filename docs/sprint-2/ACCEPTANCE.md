# Biên bản nghiệm thu tổng thể Sprint 2 / Phiên bản v2.0 — BlueMoon Complex

- **Dự án:** Hệ thống quản lý chung cư BlueMoon Complex (`IT3180-SE_10`)
- **Ngày lập biên bản:** `21/12/2026`
- **Mã nguồn đối chiếu:** nhánh `main`, commit `d7258fb` (tổng hợp PR `#1` – `#161`, `380` non-merge commits + `148` merge commits)
- **Web online:** https://bluemooncomplex.vercel.app *(Frontend trên Vercel; Backend & MySQL tự host theo quyết định `D42`)*
- **Kho mã nguồn:** https://github.com/KietQuangT/IT3180-SE_10

---

## 1. Phạm vi bàn giao và hiện trạng kỹ thuật

| Hạng mục | Quy mô thực tế trên `main@d7258fb` | Trạng thái |
| --- | --- | --- |
| Product Backlog (`PBI`) | **22/22** PBI chính thức (`15` PBI v1 + `7` PBI v2: `PBI-009, 014, 016–020`) và `8/8` gói WBS `3.x` (mở rộng thêm `V2-12` loại phí tùy chỉnh & `V2-52` sổ thu chi quỹ theo `D46`/`D52`) | Đạt *(một số mục đạt một phần/mô phỏng theo `D31`–`D54`)* |
| Sprint 1 (`docs/sprint-1/TASKS.md`) | **19/19** task đã tick (`F00`–`F02`, `S01`–`S15`, `S11-UI`; đóng `S15` tại `V2-R1`) | Đạt |
| Sprint 2 (`docs/sprint-2/TASKS.md`) | **26/27** task đã tick (đã hoàn tất `V2-70` PR `#160`, `V2-71` PR `#150`–`#151`; còn `V2-R3` diễn tập restore/timer trên host Linux vận hành) | Hoàn tất mã nguồn & kiểm thử; còn nợ vận hành `V2-R3` |
| Backend API | **147** endpoints REST trên **27** `@RestController` (`10` module nghiệp vụ, `Java 21`, `Spring Boot 4.0.9`) | Đạt |
| Frontend UI | **75** màn hình `.tsx` / **52** route (`React 19`, `TypeScript 5.7`, `Vite 6`, đã dọn nhãn thừa tại PR `#156`) | Đạt |
| Cơ sở dữ liệu | **42** bảng MySQL `8.4` qua **25** migration Flyway (`V1`–`V25`) | Đạt |
| Sơ đồ UML (`docs/diagrams/`) | **6/6** loại sơ đồ: Use Case (`9` PNG), Activity (`7` `.drawio`), Class (`class.drawio` + PNG cập nhật `V1–V25`, PR `#158`), Sequence (`8` `.drawio`), Component (Mermaid), Deployment (`2` `.drawio` cập nhật Vercel/v2, PR `#158`) | Đạt |

---

## 2. Tổng hợp bằng chứng kiểm thử và CI chính thức

| Hạng mục kiểm thử | Môi trường & Nguồn bằng chứng | Kết quả |
| --- | --- | --- |
| Backend CI (`main@d7258fb`, sau PR `#161`) | GitHub Actions `Backend` run `#50472826757` (`2026-12-19`, `ubuntu-latest`, Temurin JDK `21`, `mysql:8.4`): `./mvnw -B -ntp -Pintegration verify` (gồm `BackupCliSafetyTest` trên Linux) | **SUCCESS** (`changes`, `backend-tests`, `verify` đều xanh) |
| Backend CI (`main@edbe40a`, sau PR `#159`) | GitHub Actions `Backend` run `#50441225154` (`2026-12-19`, `ubuntu-latest`, Temurin JDK `21`, `mysql:8.4`) | **SUCCESS** |
| Backend Unit (`V2-70`, `edbe40a`) | OpenJDK `21.0.9`, `./mvnw -B -ntp package` | **537/537 PASS** (`0` fail/error/skip, `25.589 s`) |
| Backend Integration (`V2-R6`, `94b1cb4`) | MySQL `8.4` dùng một lần (`qa-full.sh` + `qa-db.sh` có quyền `CREATE DATABASE`) | **503/503 PASS** (`11/11` ca yêu cầu `CREATE DATABASE` xanh) |
| Frontend CI & Deploy (`main@edbe40a`) | GitHub Actions `Frontend` run `#50441225159` (`2026-12-19`, `ubuntu-latest`, Node `22`): `npm ci`, `npm test`, `npm run build`, `Deploy to Vercel` | **SUCCESS** |
| Frontend hồi quy (`V2-71`, `9d97c08`) | `npm test -- --maxWorkers=1` & `npm run build` (`tsc -b && vite build`) | **75/75 tệp, 820/820 PASS** (`300.79 s`); build PASS (`3.86 s`) |
| Gói chạy local (`scripts/`) | `node --check scripts/seed-demo.mjs` + kiểm tra đủ `dev-all.sh`, `free-dev-ports.sh`, `mock-email.sh`, `restore-rehearsal.sh`, `backup.sh`, `backup-dispatch.sh` | **Đạt** (exit `0`) |

---

## 3. Kết quả đo hiệu năng NFR-004 (`V2-70`, PR `#160` `97a6799`)

Nguồn chi tiết: [`tests/report/v2-70-performance.md`](../../tests/report/v2-70-performance.md). Đo trên mã `edbe40a` (`V1–V25`), OpenJDK `21.0.9`, MySQL `8.4.13` (tmpfs, buffer pool `128 MiB`), `24` ca truy vấn HTTP × `2` mức dữ liệu (10 lần warm-up, 30 lần đo mỗi ca, p95 nearest-rank):

| Mức dữ liệu | Quy mô chính | p95 cao nhất (lượt chính thức) | Max cao nhất (lượt chính thức) | Lượt độc lập thứ 2 (p95 / max) | Ngưỡng (`Q2-16`/`D34`) | Kết luận |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| **Mức A** | 10.000 hộ, 30.000 nhân khẩu, 10.000 hóa đơn, 7.000 phiếu thu, 10.000 `users`, 19.000 `vehicles`, 12.000 `notifications` | `84,1 ms` (`R08`) | `96,0 ms` (`R08`) | `75,0 ms` (`R05`) / `84,5 ms` (`R07`) | `≤ 3.000 ms` | **Đạt** |
| **Mức B** | 10.000 hộ, 120.000 hóa đơn, 84.000 phiếu thu, 10.000 `users`, 19.000 `vehicles`, 12.000 `notifications` | `643,2 ms` (`C01`) | `652,5 ms` (`C01`) | `533,3 ms` (`C03`) / `533,5 ms` (`C03`) | `≤ 3.000 ms` | **Đạt** |

---

## 4. Kết quả kiểm thử E2E, phân quyền và điện thoại thật (`V2-71`)

Nguồn chi tiết: [`tests/report/v2-71-e2e-acceptance.md`](../../tests/report/v2-71-e2e-acceptance.md) (PR `#150`–`#151`, đối chiếu lại ngày `21/12/2026` trên `main@d7258fb`: **13/13 Đạt**):

- **Luồng Phí → Nhắc nợ → QR → Kế toán xác nhận → Biên lai (`E2E2-02.1`–`02.3`):** Đạt đầy đủ trên backend + MySQL thật (`payment_requests #1` → `CONFIRMED`, `payment_receipts #1` `QR_SIM`/`POSTED`, `debt_after=0`, trang biên lai kèm nhãn không phải hóa đơn thuế).
- **Luồng Phản ánh kèm ảnh → Hoàn thành (`E2E2-03.1`–`03.2`):** Đạt đầy đủ (tải ảnh PNG `1.035` byte, phân công `"Tổ kỹ thuật điện nước"`, `IN_PROGRESS` → `COMPLETED`, cư dân nhận đủ `2` thông báo tiến độ).
- **Cô lập chéo hộ & RBAC (`E2E2-04.1`–`04.2`):** Cách ly chéo hộ `3/3` HTTP `404`; ma trận RBAC 3 vai trò `7/7` HTTP `403`.
- **Thử nghiệm điện thoại thật qua Wi-Fi LAN (`E2E2-05.1`):** Người kiểm thử xác nhận đạt đủ 5 mục checklist trên điện thoại thật; DB ghi nhận `payment_requests #2`, `feedback #2` kèm ảnh JPEG `1.412.953` byte, `visitors #1`, `equipment_bookings #1`, `22` bản ghi `audit_log`.
- **Khắc phục sau QA (`PR #159`, `b7bad1a`):** Bùi Hoàng Sơn đã sửa thêm `13` lỗi E2E trên cư trú, tài khoản, báo cáo và giao diện.

---

## 5. Danh mục lỗi tồn đọng và giới hạn đã biết (chấp nhận có kiểm soát)

| Mã / Mục | Mức độ | Mô tả & Trạng thái hiện tại | Hướng xử lý / Quyết định |
| --- | --- | --- | --- |
| `V2-R3` (Backup/Restore Linux) | Vận hành | Script `backup.sh` và `backup-dispatch.sh` đã vá tương thích Linux ở PR `#161` (`bc7f870`), `Backend` CI xanh | Chưa thực hiện diễn tập restore định kỳ + bật `systemd` timer trên host Linux vận hành thật |
| `BUG-001` | Minor | Một số request `200`/`401` có header `X-Request-Id` nhưng chưa ghi dòng log ứng dụng (`tests/report/v2-r5-bug-recheck-and-ui.md`) | Theo dõi và bổ sung filter logging ở bản sau |
| `BUG-002` | Minor (Tài liệu) | `tests/cases/routes.md` mục `ROUTE-20.ADMIN` vẫn kỳ vọng `403`, trong khi runtime trả `200` chế độ chỉ đọc khớp `D25` | Đồng bộ lại tài liệu ca kiểm thử cũ |
| `V2-70` (môi trường đo) | Ghi chú | Docker VM đo `V2-70` là `8 CPU / ~7,75 GiB` (khác `V2-R2` `6 CPU / 3,8 GB`), `bluemoon-public` chạy song song, DB trên `tmpfs`, chưa đo đồng thời/TLS/Vercel | Đã được Sơn (PO) chấp nhận ngày `19/12/2026` theo `docs/VALIDATION.md` |
| Phạm vi mô phỏng / một phần | Theo thiết kế | QR/ngân hàng giả (`D31`/`D40`), thông báo xem trong web không push (`D32`/`D39`), biên lai in PDF bằng trình duyệt không chữ ký số (`D32`/`D45`), `PBI-009` không có vai Bảo vệ (`D50`), `PBI-023` không bắt buộc dữ liệu khiếu nại (`D36`); mẫu `Observer` đã áp dụng cho sự kiện tiến độ phản ánh (`FeedbackProgressedEvent` → `FeedbackNotificationListener`, đồng bộ trong `@Transactional` theo `D48`) | Đã thống nhất phạm vi trong `docs/DECISIONS.md` và `docs/sprint-2/CONFIRM.md` |
| 11 ca IT cần `CREATE DATABASE` trên CI | Môi trường | User MySQL không phải root trong GitHub Actions không có quyền `CREATE DATABASE` | Đã kiểm độc lập `11/11 PASS` trên MySQL `8.4` qua `qa-db.sh` ở `V2-R6` (`94b1cb4`) |
| Model/trình duyệt điện thoại & Vercel/Funnel | Ghi chú | Lượt thử điện thoại thật qua LAN chưa ghi model máy/trình duyệt và chưa đo giới hạn upload qua Vercel/Funnel | Ghi nhận giới hạn, không chặn bàn giao local/LAN |

---

## 6. Xác nhận bàn giao nhóm `SE_10`

Các phê duyệt kỹ thuật và phạm vi dưới đây tổng hợp từ `docs/DECISIONS.md` (`D01`–`D54`), `docs/sprint-2/CONFIRM.md` và `docs/VALIDATION.md` (cập nhật tới `19/12/2026`):

| Thành viên | Tài khoản Git / GitHub | Vai trò | Phạm vi xác nhận bàn giao | Trạng thái văn bản |
| --- | --- | --- | --- | --- |
| Quảng Tuấn Kiệt | `KietQuangT` | Trưởng nhóm / PM / Frontend UI-UX | Đóng gói `S15`, UI `v1`–`v2`, `V2-32`/`33`/`40`/`41`, sơ đồ `.drawio`, biên bản nghiệm thu `21/12/2026` | Đã tổng hợp biên bản |
| Bùi Hoàng Sơn | `hhoangsonnw` | PO (BQT) / Kiến trúc & Backend | Chốt `D13`–`D54`, sửa 13 lỗi E2E (`PR #159`), duyệt & nghiệm thu `V2-70` (`19/12/2026`), sửa backup Linux (`PR #161`) | Đã xác nhận trong `VALIDATION.md` & `DECISIONS.md` |
| Nguyễn Quốc Quân | `Chenco2006` | Kế toán / Backend Tài chính | Tài chính `v1` (`S07`–`S11`), `V2-09`/`10`/`20`/`21`, `V2-51` (`V24`) | Chờ chữ ký/xác nhận văn bản khi bảo vệ |
| Vũ Minh Tuấn | `vutuan2210` | QA / Thiết kế DB gốc / Sơ đồ & Backup | Toàn bộ bộ ca & báo cáo QA `v1`–`v2`, `V2-71`, sơ đồ lớp `V1–V25` & triển khai (`PR #158`), nhận bàn giao `V2-70` (`19/12/2026`) | Chờ chữ ký/xác nhận văn bản khi bảo vệ |

> **Lưu ý:** Trước khi nộp/bảo vệ cuối kỳ, PO/giảng viên có thể ký xác nhận trực tiếp trên bản in hoặc bổ sung xác nhận văn bản cho danh mục lỗi tồn đọng ở Mục 5.
