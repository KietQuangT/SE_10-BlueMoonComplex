# Báo cáo kiểm thử — BlueMoon Complex

Thư mục này chứa báo cáo theo từng bộ ca. Báo cáo tổng hợp dưới đây là **snapshot lịch sử**, không phải trạng thái CI hay báo cáo mới nhất của nhánh S09.

## Snapshot ngày 08/11/2026

- Mã nguồn đối chiếu: main, commit 59dfdc9.
- Phạm vi: 11 bộ, tổng cộng 432 ca.
- Kết quả tổng hợp: 429 Pass, 3 Fail, 0 Blocked (**99,31% Pass**).
- Môi trường lúc chạy: Windows, Java 21, MySQL cục bộ cô lập, frontend Vite và Playwright Chromium headless. Chi tiết từng môi trường/bằng chứng nằm trong các báo cáo bên dưới.

| Bộ ca | Tổng | Pass | Fail | Báo cáo |
| --- | ---: | ---: | ---: | --- |
| System | 10 | 8 | 2 | [system.md](system.md) |
| Auth | 29 | 29 | 0 | [auth.md](auth.md) |
| Accounts | 10 | 10 | 0 | [accounts.md](accounts.md) |
| Households | 11 | 11 | 0 | [households.md](households.md) |
| Residents | 15 | 15 | 0 | [residents.md](residents.md) |
| Declarations | 21 | 21 | 0 | [declarations.md](declarations.md) |
| Fees, billing và voluntary | 30 | 30 | 0 | [fees.md](fees.md) |
| RBAC và truy cập chéo hộ | 156 | 156 | 0 | [rbac.md](rbac.md) |
| Routes | 135 | 134 | 1 | [routes.md](routes.md) |
| UI chung | 12 | 12 | 0 | [ui-common.md](ui-common.md) |
| E2E liên phân hệ | 3 | 3 | 0 | [e2e.md](e2e.md) |
| **Tổng** | **432** | **429** | **3** | — |

## Findings trong snapshot

- **BUG-001, Minor:** không thấy dòng log request cho một số request thành công/401 dù request ID được đặt vào MDC.
- **BUG-002, Minor:** kỳ vọng route ADMIN trong bộ ca cũ chưa đồng bộ với quyết định D25.
- **BUG-003, Minor:** tài liệu cũ trỏ script tools/dev/; repo hiện đặt script local trong scripts/. Hướng dẫn thủ công đã được cập nhật ở [README gốc](../../README.md).

Chi tiết tái hiện và các lỗi khác: [01-bao-cao-loi.md](01-bao-cao-loi.md). Không suy ra rằng các findings lịch sử còn tồn tại trên mã hiện tại nếu chưa chạy lại đúng ca.

## QA S09 ngày 09/11/2026

QA mới nhất nằm trong [docs/VALIDATION.md](../../docs/VALIDATION.md), không gộp vào snapshot 432 ca:

- Backend verify: 227 test pass; MySQL 8.4 cô lập, integration: 146 test pass.
- Frontend: 134 test pass; TypeScript/Vite build pass.
- Chưa kiểm E2E UI→API trên browser thật, CI remote hoặc hiệu năng 10.000 hồ sơ.

## QA S10 (Feature 10: Hóa đơn & Lịch sử đóng phí cư dân) ngày 10/11/2026

Báo cáo chi tiết và kết quả thực thi tại [resident-invoices.md](resident-invoices.md):

- Phạm vi: 38 ca kiểm thử đặc tả từ `RIN-01.1` đến `RIN-09.5` (Feature 10 / S10, WBS 2.4.1.2).
- Kết quả đặc tả: **38 Pass**, 0 Fail, 0 Blocked (**100% Pass**).
- Backend unit/API: **25 test pass** (Surefire: `ResidentInvoiceApiTest`, `ResidentInvoiceServiceTest`, `ResidentInvoicePrivacyTest`).
- Frontend Vitest: **51 test pass** (5 test files: `s10-api.test.ts`, `s10-invoices.test.tsx`, `s10-detail.test.tsx`, `s10-routes.test.tsx`, `s10-session.test.tsx`).
- Giới hạn: kiểm thử tích hợp DB thật và NFR 10.000 hồ sơ xem tại `docs/VALIDATION.md` (chuyển S14).

## QA S11 (Feature 11: Xuất báo cáo Excel thu phí, tiền mặt và cư trú) ngày 10/11/2026

Báo cáo chi tiết và kết quả thực thi tại [s11-reports.md](s11-reports.md):

- Phạm vi: 22 ca kiểm thử đặc tả từ `REP-01.1` đến `REP-06.4` (Feature 11 / S11, WBS 2.4.1.3, PBI-021, PBI-022, PBI-023).
- Kết quả đặc tả: **22 Pass**, 0 Fail, 0 Blocked (**100% Pass**).
- Backend unit/API: **32 test pass** (Surefire: `ReportApiTest`, `ReportingReadStoreTest`, `ReportingServiceTest`, `ReportingWorkbookLimitQaTest`, `ReportingWorkbookQaTest`, `XlsxReportWriterTest`).
- Frontend Vitest: **31 test pass** (4 test files: `s11-ui-api.test.ts`, `s11-ui-page.test.tsx`, `s11-ui-routes.test.tsx`, `s11-ui-session.test.tsx`).
- Bằng chứng và kiểm thử tích hợp: `docs/VALIDATION.md`.

## S12 (Feature 12: Gói dữ liệu cơ quan chức năng) ngày 11/11/2026

Báo cáo chi tiết và kết quả thực thi tại [s12-agency-packages.md](s12-agency-packages.md):

- Phạm vi: 38 ca kiểm thử đặc tả từ `AGP-01.1` đến `AGP-09.4` (Feature 12 / S12, WBS 2.4.1.4, PBI-023, quyết định D13); chỉ backend, giao diện ADMIN S12 chưa có.
- Kết quả đặc tả: **38 Pass** (bằng test tự động), 0 Fail, 0 Blocked (**100% Pass**).
- Toàn bộ `./mvnw -Pintegration verify` trên MySQL 8.4 trống: **464 unit và 193 integration**, 0 lỗi; thêm 62 test (23 + 7 unit, 18 WebMvc, 14 integration). 8/8 kiểm thử đột biến làm test thất bại.
- Quan sát: nhãn metadata của tệp gói không được in đậm (`createBoldStyle` không gán font); xem mục 4 của báo cáo.

## Kiểm thử Sprint 2 (v2) cập nhật ngày 16/12/2026

Các bộ ca và báo cáo kiểm thử bổ sung đã hợp nhất vào `main` qua PR `#142`–`#151`:

| Task / Phạm vi | Tổng ca | Đạt | Không đạt | Chưa thực thi | PR | Báo cáo |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `V2-R6` (Phiên bản mật khẩu) | 12 | 9 | 0 | 3 | `#142`, `#143` | [v2-r6-password-version.md](v2-r6-password-version.md) |
| `V2-40` (Khách thăm hộ & UI) | 22 | 21 | 0 | 1 | `#144`, `#145` | [v2-40-visitors.md](v2-40-visitors.md) |
| `V2-41` (Mượn dụng cụ & UI) | 21 | 20 | 0 | 1 | `#146`, `#147` | [v2-41-equipment-bookings.md](v2-41-equipment-bookings.md) |
| `V2-R5` (Chạy lại lỗi mở & S06/S09/S10 UI) | 12 | 10 | 2 | 0 | `#148`, `#149` | [v2-r5-bug-recheck-and-ui.md](v2-r5-bug-recheck-and-ui.md) |
| `V2-71` (E2E, hồi quy & điện thoại thật) | 13 | 13 | 0 | 0 | `#150`, `#151`, `#160`, `#161` | [v2-71-e2e-acceptance.md](v2-71-e2e-acceptance.md), [v2-70-performance.md](v2-70-performance.md), [ACCEPTANCE.md](../../docs/sprint-2/ACCEPTANCE.md) |

Ghi chú: Hai ca kiểm trên điện thoại thật của `V2-40` (`VIS-05.6`) và `V2-41` (`EQP-06.6`) trong các báo cáo riêng ở thời điểm lập giữ trạng thái Chưa thực thi, sau đó đã được kiểm thực tế trên điện thoại thật qua Wi-Fi LAN trong lượt `V2-71` (`E2E2-05.1`); chi tiết xem [v2-71-e2e-acceptance.md](v2-71-e2e-acceptance.md) và [docs/VALIDATION.md](../../docs/VALIDATION.md). Cập nhật ngày `21/12/2026` trên `main@d7258fb`: `V2-71` đã hoàn tất đối chiếu Linux CI (`#50472826757`, `#50441225159`), hiệu năng `V2-70` (PR `#160`) và biên bản nghiệm thu [docs/sprint-2/ACCEPTANCE.md](../../docs/sprint-2/ACCEPTANCE.md) (**13/13 Đạt**).

