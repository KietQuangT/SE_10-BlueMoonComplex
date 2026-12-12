# Ca kiểm thử job nhắc nợ phí kèm cờ QR (V2-31 / WBS 3.2.1.1)

Tài liệu này định nghĩa bộ ca kiểm thử cho tác vụ lập lịch nhắc nợ phí quá hạn kèm cờ hỗ trợ QR (`qrAvailable`), lưu trữ sau khi trả hết nợ quá hạn và API lọc/thu hồi thông báo nhắc nợ (Task `V2-31`, WBS `3.2.1.1`, `PBI-020`, `US-030`). Bao gồm cấu hình scheduler, nâng cấp `V15`→`V16` (`V16__debt_reminders.sql`), đồng thời, logic credit, lưu trữ động/tĩnh và 1 ca đại diện giao diện cư dân (nút QR & mục lưu trữ chuyển `V2-60`).

Quy tắc nghiệp vụ tuân thủ quyết định **D43** (`R1`–`R10`), **D39** trong [docs/DECISIONS.md](../../docs/DECISIONS.md) và `V16__debt_reminders.sql`:
- Scheduler chạy mỗi ngày lúc `08:00` múi giờ `Asia/Ho_Chi_Minh` (`cron="0 0 8 * * *"`), tắt trên profile `restore-cleanup`. Ngưỡng mặc định: quá hạn `overdue-days=5` (`@Min(1)`), lặp `repeat-days=30` (`@Min(7)`).
- Tính theo ngày lịch Việt Nam (`due_date <= today - overdueDays`), gộp toàn bộ nợ + nợ quá hạn của hộ (kể cả hộ `INACTIVE`, hộ có yêu cầu `PENDING` hoặc chưa có tài khoản cư dân); `credit >= totalDebt` bỏ qua không nhắc, `0 < credit < totalDebt` nhắc kèm hướng dẫn bù trừ với `qrAvailable=false`, `credit = 0` trả `qrAvailable=true`.
- Mỗi hộ tối đa 1 tin nhắc mỗi ngày (`uq_notification_household_reminder` + khóa `payment_household_locks`), không tạo bản ghi `audit_log` khi tạo hoặc lưu trữ nhắc nợ. Hết nợ quá hạn chuyển `archived=true` tức thì khi cư dân xem (và scheduler ghi `reminder_archived_at` ở lần chạy kế); phiếu thu bị `void` sau khi đã ghi `reminder_archived_at` vẫn giữ tin ở mục lưu trữ.

Kiến trúc tại [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md), hướng dẫn tại [tests/README.md](../README.md), tổng hợp đối soát tại [docs/VALIDATION.md](../../docs/VALIDATION.md).

### Quy ước và môi trường kiểm thử

1. **Môi trường:** Ca tích hợp yêu cầu MySQL 8.4+ cô lập đã chạy Flyway tới `V16__debt_reminders.sql` trở lên; dùng `Clock` giả định cho mốc UTC/Việt Nam. Không chạy trên DB dùng chung hay dữ liệu thật; không dùng `docker compose down -v`.
2. **Dữ liệu giả lập & Placeholder:** Dùng tài khoản/hộ/hóa đơn giả lập (vd. nợ `1.000.000 VND`, `500.000 VND`). Tuyệt đối không đưa PII thật hay nội dung tin nhắn ra log lỗi scheduler.
3. **Trạng thái mặc định** của mọi ca là **Not run**. Kết quả thực thi nằm ở [tests/report/v2-31-debt-reminders.md](../report/v2-31-debt-reminders.md).

---

## Mục lục bộ ca kiểm thử (20 ca)

- **Nhóm 1: Cấu hình scheduler, ràng buộc schema `V16` & nâng cấp `V15`→`V16+`** (`REM-01.1` – `REM-01.4`)
- **Nhóm 2: Ngưỡng quá hạn, chu kỳ lặp, ngày Việt Nam & tổng hợp nợ** (`REM-02.1` – `REM-02.4`)
- **Nhóm 3: Xử lý số dư nộp thừa (`credit`), cờ `qrAvailable` & đối tượng đặc biệt** (`REM-03.1` – `REM-03.3`)
- **Nhóm 4: Đồng thời, chống trùng, tách giao dịch lỗi & không ghi audit** (`REM-04.1` – `REM-04.3`)
- **Nhóm 5: Lưu trữ nhắc nợ, lọc `archived`, thu hồi & bảo mật API** (`REM-05.1` – `REM-05.5`)
- **Nhóm 6: Giao diện nút QR & mục lưu trữ nhắc nợ** (`REM-06.1`)

---

## Nhóm 1: Cấu hình scheduler, ràng buộc schema `V16` & nâng cấp `V15`→`V16+`

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `REM-01.1` | Kiểm tra cấu hình ngưỡng hợp lệ (`repeat-days >= 7`, `overdue-days >= 1`) | Hệ thống | Khởi tạo context thất bại khi `repeat-days=6` hoặc `overdue-days=0`; thành công tại biên `repeat-days=7`, `overdue-days=1` |
| `REM-01.2` | Lịch chạy `08:00` `Asia/Ho_Chi_Minh`, tắt trên `restore-cleanup` và nhận biết lỗi trùng `1062` | Hệ thống | Cron `0 0 8 * * *` (`2026-12-10T01:00:00Z`), `application-restore-cleanup.yml` đặt `enabled=false` (không tạo bean `debtReminderScheduler`); `duplicateKey(1062)=true`, `3819=false` |
| `REM-01.3` | Ràng buộc schema bảng `notifications` (`V16`) và khởi động `ddl-auto=validate` trên schema sạch | CSDL / Hệ thống | Ràng buộc `ck_notification_source` và `uq_notification_household_reminder` từ chối trộn cột thủ công/nhắc nợ hoặc trùng ngày; ứng dụng boot sạch qua Flyway tới bản mới nhất |
| `REM-01.4` | Nâng cấp schema từ `V15` đã có thông báo thủ công lên bản mới nhất (`V16`+) | CSDL | Thông báo thủ công từ `V15` giữ nguyên `created_by`/`idempotency_key`/`request_fingerprint` và mọi cột `reminder_*` là `NULL` |

## Nhóm 2: Ngưỡng quá hạn, chu kỳ lặp, ngày Việt Nam & tổng hợp nợ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `REM-02.1` | Ngưỡng quá hạn mặc định 5 ngày và đúng cấu trúc snapshot nhắc nợ (`qa04`, `qa05`) | Hệ thống | Ngày +4 chưa tạo tin; đúng ngày +5 tạo tin `title="Nhắc nợ phí"`, `urgent=true`, `created_by=null`, đúng `reminder_debt`, `reminder_credit=0`, `reminder_due_date` và nội dung tiếng Việt |
| `REM-02.2` | Chu kỳ lặp mặc định 30 ngày và cấu hình tùy biến tối thiểu (`overdue=10`, `repeat=7`) | Hệ thống | Sau `15/11`, bỏ qua `14/12` (+29 ngày) và gửi lại đúng `15/12` (+30 ngày); cấu hình `10/7` gửi đúng `20/11` và `27/11` |
| `REM-02.3` | Ranh giới ngày theo giờ Việt Nam (`Asia/Ho_Chi_Minh`) và lưu kiểu `DATE` lịch không lệch múi giờ | Hệ thống | Lúc `2026-11-14T16:59:00Z` (`23:59` VN) gửi 0; lúc `17:30:00Z` (`00:30` VN ngày `15/11`) ghi đúng `reminder_date='2026-11-15'`, `reminder_due_date='2026-11-10'` cả trong DB và API |
| `REM-02.4` | Tổng hợp nợ quá hạn + nợ hiện tại, trừ thu một phần và bỏ qua đã trả/`CANCELLED`/`DRAFT` | Hệ thống | Gộp nợ hiện tại vào `reminder_debt` nhưng giữ nguyên `reminder_due_date` & số "quá hạn" trong `body`; chỉ tính phần nợ còn thiếu sau thu một phần; bỏ qua hóa đơn đã trả/hủy/`DRAFT` |

## Nhóm 3: Xử lý số dư nộp thừa (`credit`), cờ `qrAvailable` & đối tượng đặc biệt

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `REM-03.1` | Hộ có số dư nộp thừa `credit >= totalDebt` thì không gửi tin nhắc | Hệ thống | Không tạo dòng `notifications` nào cho hộ có `credit == debt` hoặc `credit > debt` |
| `REM-03.2` | Hộ có `0 < credit < totalDebt` nhận tin nhắc bù trừ với `qrAvailable=false` (`credit=0` → `true`) | Hệ thống / RESIDENT | Tin nhắc ghi đúng `reminder_credit`, bổ sung câu hướng dẫn liên hệ kế toán bù trừ và API trả `qrAvailable=false`; khi `credit=0` trả `qrAvailable=true` |
| `REM-03.3` | Vẫn nhắc nợ cho hộ `INACTIVE`, hộ đang có yêu cầu `PENDING` và hộ chưa có tài khoản cư dân | Hệ thống | Cả 3 nhóm hộ còn nợ quá hạn đều nhận tin nhắc nợ đúng hạn; yêu cầu QR `PENDING` không bị thay đổi trạng thái |

## Nhóm 4: Đồng thời, chống trùng, tách giao dịch lỗi & không ghi audit

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `REM-04.1` | Chạy lặp trong ngày và 2 luồng job đồng thời (20 vòng) chỉ tạo đúng 1 tin nhắc/hộ/ngày | Hệ thống | Chạy tuần tự hoặc song song đều chỉ để lại 1 bản ghi cho mỗi `(household_id, reminder_date)` |
| `REM-04.2` | Job chờ khóa `payment_household_locks` khi có giao dịch thu tiền đang diễn ra và đọc dữ liệu đã commit | Hệ thống | Job chờ tới khi giao dịch thu hết nợ commit rồi thấy nợ = 0 và không tạo tin nhắc dư thừa |
| `REM-04.3` | Lỗi 1 hộ vẫn xử lý tiếp hộ sau, log chỉ ghi `householdId` + tên exception, không ghi `audit_log` | Hệ thống | Tạo mới hay lưu trữ nhắc nợ đều ghi `0` bản ghi vào `audit_log`; khi 1 hộ ném lỗi, log chỉ chứa `householdId` và tên lớp exception (không lộ nội dung/số nợ) và các hộ sau vẫn hoàn tất |

## Nhóm 5: Lưu trữ nhắc nợ, lọc `archived`, thu hồi & bảo mật API

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `REM-05.1` | Trả hết nợ quá hạn chuyển `archived=true` tức thì; job lưu trữ `reminder_archived_at`; trả 1 phần vẫn giữ hoạt động | RESIDENT / Hệ thống | Trả đủ phần quá hạn (kể cả còn nợ chưa quá hạn) lập tức ẩn tin khỏi `archived=false` và hiện ở `archived=true`; job chạy tiếp ghi `reminder_archived_at` và không tạo tin mới; trả 1 phần giữ tin ở `archived=false` |
| `REM-05.2` | Hủy (`void`) phiếu thu sau khi tin đã ghi `reminder_archived_at` vẫn giữ tin ở mục lưu trữ | RESIDENT | Sau khi `void` phiếu thu, `reminder_archived_at` giữ nguyên non-null và tin vẫn ở `archived=true` |
| `REM-05.3` | Phân trang trộn tin nhắc đã lưu trữ với thông báo thủ công và từ chối giá trị `archived` sai | RESIDENT | 24 tin lưu trữ + 1 tin thủ công: `archived=true` trả 24 phần tử phân trang 20+4, `archived=false` trả 1 phần tử thủ công; `?archived=abc`/`TRUE`/`1` trả `400 INVALID_FILTER` |
| `REM-05.4` | Cách ly hộ cư dân, phân quyền `401`/`403` và metadata ở góc nhìn `ADMIN` | ANON, RESIDENT, ACCOUNTANT, ADMIN | Cư dân chỉ thấy tin hộ mình không chứa `createdBy`/`householdId`/`userId`; `ACCOUNTANT` bị `403`; `ADMIN` thấy `createdBy=null` và đối tượng `reminder` đầy đủ |
| `REM-05.5` | `ADMIN` thu hồi tin nhắc nợ (`POST .../revoke`): ẩn khỏi cả 2 tab cư dân và không bị job gửi lại | ADMIN, RESIDENT | Thu hồi ghi `NOTIFICATION_REVOKED`, ẩn tin khỏi cả `archived=true` & `false` của cư dân; lần chạy job ngày hôm sau vẫn thấy `latestReminderDate` nên không tạo trùng sớm |

## Nhóm 6: Giao diện nút QR & mục lưu trữ nhắc nợ

| Mã | Ca kiểm thử | Vai trò | Kỳ vọng |
| --- | --- | --- | --- |
| `REM-06.1` | Giao diện cư dân hiển thị nút thanh toán QR khi `qrAvailable=true`, ẩn/khóa khi `false` và có mục lưu trữ nhắc nợ (`US-030`) | RESIDENT | Cư dân bấm nút QR trên thông báo nhắc nợ mở luồng thanh toán và chuyển đổi được danh sách tin lưu trữ *(chuyển sang `V2-60` theo **D43**)* |
