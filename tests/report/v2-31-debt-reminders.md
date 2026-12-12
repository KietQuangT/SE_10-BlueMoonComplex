# Báo cáo kiểm thử chi tiết: Job nhắc nợ phí kèm cờ QR (V2-31)

- **Tệp đặc tả nguồn:** [`tests/cases/v2-31-debt-reminders.md`](../cases/v2-31-debt-reminders.md)
- **Báo cáo tổng hợp:** [`tests/report/README.md`](README.md)
- **Danh mục lỗi liên quan:** [`tests/report/01-bao-cao-loi.md`](01-bao-cao-loi.md)
- **Phạm vi kiểm thử:** 20 ca từ `REM-01.1` đến `REM-06.1` của tác vụ nhắc nợ phí quá hạn kèm cờ `qrAvailable`, lưu trữ động/tĩnh và API lọc/thu hồi tin nhắc (Task `V2-31`, WBS `3.2.1.1`, `PBI-020`, `US-030`, quyết định **D43**, `V16__debt_reminders.sql`). Phần backend được kiểm chứng đầy đủ; ca giao diện nút QR và mục lưu trữ (`REM-06.1`) bị chặn chờ `V2-60`.

---

## 1. Thống kê kết quả

| Chỉ tiêu | Giá trị |
| --- | --- |
| Tổng số ca kiểm thử | **20** |
| Số ca Đạt (Pass) | **19** |
| Số ca Không đạt (Fail) | **0** |
| Số ca Bị chặn (Blocked) | **1** |
| Số ca Chưa thực thi (Not run) | **0** |
| **Tỷ lệ Đạt** | **95.00%** |

---

## 2. Môi trường và bằng chứng thực thi

**Ý nghĩa của "Đạt" và "Bị chặn".** 19 ca backend (`REM-01.1` – `REM-05.5`) được xác nhận Đạt bằng bài kiểm thử tự động (unit, `@WebMvcTest` và integration trên MySQL thật) chạy trực tiếp trên mã nguồn `main` tại commit `edc95a5`. Ca `REM-06.1` đánh dấu **Bị chặn (Blocked)** vì giao diện cư dân hiển thị nút QR trên tin nhắc và mục lưu trữ nhắc nợ đã chuyển sang `V2-60` theo quyết định **D43**.

- **Môi trường chạy (ngày 12/12/2026, `main` `edc95a5`):**
  - Hệ điều hành: Windows, JDK `21.0.13` (Temurin), Maven Wrapper.
  - MySQL: `mysqld 9.7.4` chạy cô lập trên `127.0.0.1:3319`, schema trống `bluemoon_it` (áp sạch `V1`–`V18`, xóa sau khi chạy).
- **Lệnh và kết quả thực thi thực tế:**
  - `.\mvnw.cmd -B -ntp test "-Dtest=!BackupCliSafetyTest,*Test"` (loại trừ `BackupCliSafetyTest` dùng POSIX permissions không hỗ trợ Windows NTFS): **531 unit/WebMvc tests, 0 failures, 0 errors, 0 skipped, BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -DskipTests package`: **BUILD SUCCESS**.
  - `.\mvnw.cmd -B -ntp -Pintegration failsafe:integration-test failsafe:verify` (quyền DB như CI): **367 integration tests — 362 Đạt, 1 Không đạt** (ở ca cũ `V2-30` `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey:176` trên MySQL `9.7.4`, xem mục 4), **0 Lỗi, 4 Bỏ qua** (`CustomFeeIT#qa22`, `PaymentConfirmationIT#qa26`, `DebtReminderIT#qa01`, `qa02`).
  - Chạy riêng 4 ca nâng cấp migration (cấp `CREATE DATABASE` trên MySQL cô lập): **4/4 Đạt, 0 bỏ qua** (`DebtReminderIT#qa01` và `qa02`: **2/2 Đạt**).
- **Số liệu kiểm thử trực tiếp phân hệ V2-31 trong lượt chạy:**
  - `DebtReminderScheduleTest`: **4/4 Pass**
  - `DebtReminderServiceTest`: **2/2 Pass**
  - `DebtReminderIT`: **24/24 Pass** (`22/22` + `2 skip` ở lượt quyền CI; `2/2` cho `qa01`, `qa02` khi cấp quyền tạo schema trên schema cô lập)
  - `NotificationIT` (các ca mở rộng của `V2-31`): **9/9 ca mới `V2-31` Pass** (tổng `NotificationIT`: `19/20 Pass`, 1 fail ở ca cũ `V2-30` dòng 176 trên MySQL `9.7.4`)
  - `NotificationApiTest`: **5/5 Pass** (gồm kiểm tra `archived=abc/TRUE/1` trả `400 INVALID_FILTER`)

---

## 3. Kết quả theo từng ca

| Mã ca | Tên ca kiểm thử | Kết quả | Bằng chứng kiểm thử |
| --- | --- | --- | --- |
| `REM-01.1` | Kiểm tra cấu hình ngưỡng hợp lệ (`repeat-days >= 7`, `overdue-days >= 1`) | ✅ Đạt | `DebtReminderScheduleTest#qa28_rejectsInvalidThresholdsAndAcceptsMinimumValues`, `DebtReminderScheduleTest#runsAtEightInVietnamAndUsesValidatedThresholds` |
| `REM-01.2` | Lịch chạy `08:00` `Asia/Ho_Chi_Minh`, tắt trên `restore-cleanup`, nhận biết lỗi `1062` | ✅ Đạt | `DebtReminderScheduleTest#qa29_schedulerRunsAtEightVietnamTimeAndRestoreProfileDisablesIt`, `DebtReminderScheduleTest#runsAtEightInVietnamAndUsesValidatedThresholds`, `DebtReminderScheduleTest#disabledPropertyLeavesNoSchedulerBean` |
| `REM-01.3` | Ràng buộc schema `V16` (`ck_notification_source`, `uq_notification_household_reminder`, `ddl-auto=validate`) | ✅ Đạt | `DebtReminderIT#qa01_v17MigrationIsAppliedAndApplicationSchemaValidationStarts`, `DebtReminderIT#qa03_databaseRejectsInvalidReminderSourceRows` *(xem ghi chú mục 4 về hồi quy `NotificationIT:176` trên MySQL 9.7.4)* |
| `REM-01.4` | Nâng cấp schema từ `V15` có thông báo thủ công lên bản mới nhất (`V16`+) | ✅ Đạt | `DebtReminderIT#qa02_migrationPreservesManualNotificationsFromV15` (chạy riêng với quyền tạo schema trên MySQL cô lập) |
| `REM-02.1` | Ngưỡng quá hạn mặc định 5 ngày và đúng cấu trúc snapshot nhắc nợ (`qa04`, `qa05`) | ✅ Đạt | `DebtReminderIT#qa04_oneReminderCapturesDebtCreditDueDateAndContent`, `DebtReminderIT#qa05_waitsUntilOverdueThresholdDate`, `DebtReminderServiceTest#usesClockAndSendsOneSnapshotWithAllDebtAndOverdueBreakdown` |
| `REM-02.2` | Chu kỳ lặp mặc định 30 ngày và cấu hình tùy biến tối thiểu (`10/7`) | ✅ Đạt | `DebtReminderIT#qa06_repeatsAtThirtyDaysFromPreviousReminder`, `DebtReminderIT#qa07_usesConfiguredMinimumRepeatAndOverdueDays` |
| `REM-02.3` | Ranh giới ngày theo giờ Việt Nam và lưu kiểu `DATE` lịch không lệch múi giờ | ✅ Đạt | `DebtReminderIT#qa08_schedulerUsesVietnamCalendarDateAtUtcBoundary`, `DebtReminderIT#qa09_persistsReminderDatesAsCalendarDates` |
| `REM-02.4` | Tổng hợp nợ quá hạn + nợ hiện tại, trừ thu một phần, bỏ qua đã trả/`CANCELLED`/`DRAFT` | ✅ Đạt | `DebtReminderIT#qa13_paidCancelledAndUnissuedInvoicesDoNotTriggerReminders`, `DebtReminderIT#qa14_partialReceiptLeavesOnlyRemainingDebtInReminder`, `DebtReminderIT#qa16_newCurrentDebtDoesNotChangeOverdueAmountOrDueDateInReminder`, `DebtReminderServiceTest#archivesWhenNoDebtMeetsOverdueCutoff` |
| `REM-03.1` | Hộ có số dư nộp thừa `credit >= totalDebt` thì không gửi tin nhắc | ✅ Đạt | `DebtReminderIT#qa17_creditAtOrAboveTotalDebtSuppressesReminder` |
| `REM-03.2` | Hộ có `0 < credit < totalDebt` nhận tin bù trừ với `qrAvailable=false` (`credit=0` → `true`) | ✅ Đạt | `DebtReminderIT#qa18_positiveCreditBelowTotalDebtSendsWithoutQr`, `NotificationIT#qa19_residentReminderResponseIsHouseholdScopedAndOmitsPrivateFields` |
| `REM-03.3` | Vẫn nhắc nợ cho hộ `INACTIVE`, hộ có yêu cầu `PENDING` và hộ chưa có tài khoản cư dân | ✅ Đạt | `DebtReminderIT#qa24_inactiveHouseholdWithOverdueDebtIsReminded`, `DebtReminderIT#qa25_pendingPaymentRequestDoesNotSuppressDebtReminder`, `DebtReminderIT#qa26_householdWithoutResidentAccountWithOverdueDebtIsReminded` |
| `REM-04.1` | Chạy lặp trong ngày và 2 luồng đồng thời (20 vòng) chỉ tạo đúng 1 tin/hộ/ngày | ✅ Đạt | `DebtReminderIT#qa10_repeatedRunOnSameDateKeepsOneReminder`, `DebtReminderIT#qa11_twoConcurrentJobCallsCreateOneReminderForEachHousehold` |
| `REM-04.2` | Job chờ khóa `payment_household_locks` khi thu tiền và đọc dữ liệu đã commit | ✅ Đạt | `DebtReminderIT#qa12_jobWaitsForPaymentLockAndReadsCommittedReceipt` |
| `REM-04.3` | Lỗi 1 hộ xử lý tiếp hộ sau, log an toàn (`householdId` + tên lỗi), không ghi `audit_log` | ✅ Đạt | `DebtReminderIT#qa27_schedulerContinuesAfterOneHouseholdWriteFails`, `DebtReminderIT#qa23_reminderCreateAndArchiveDoNotWriteAuditRows`, `DebtReminderIT#oneReminderPerHouseholdDateThenArchiveAfterOverdueDebtIsPaidWithoutAudit` |
| `REM-05.1` | Trả hết nợ quá hạn chuyển `archived=true` tức thì; job lưu trữ không nhắc lại; trả 1 phần giữ hoạt động | ✅ Đạt | `DebtReminderIT#qa15_paidReminderIsArchivedWithoutCreatingAnotherReminder`, `NotificationIT#qa32_residentSeesUnpersistedArchiveStateAndCanFilterBothLists`, `NotificationIT#qa34_currentDebtDoesNotKeepReminderActiveAfterOverdueInvoiceIsPaid`, `NotificationIT#qa35_partialOverduePaymentKeepsReminderActiveAfterResidentViewAndJob` |
| `REM-05.2` | Hủy (`void`) phiếu thu sau khi đã ghi `reminder_archived_at` vẫn giữ tin ở mục lưu trữ | ✅ Đạt | `NotificationIT#qa33_archivedReminderStaysArchivedAfterReceiptIsVoided` |
| `REM-05.3` | Phân trang trộn tin lưu trữ với tin thủ công và từ chối `?archived=abc/TRUE/1` (`400 INVALID_FILTER`) | ✅ Đạt | `NotificationIT#qa36_residentArchiveFilterPaginatesMixedRowsAndRejectsUnknownValue`, `NotificationApiTest#filtersRejectUnknownAndOutOfRangeParametersAndMissingHousehold` |
| `REM-05.4` | Cách ly hộ cư dân, phân quyền `401`/`403` và góc nhìn `ADMIN` (`createdBy=null`, `reminder`) | ✅ Đạt | `NotificationIT#qa19_residentReminderResponseIsHouseholdScopedAndOmitsPrivateFields`, `NotificationIT#qa20_adminResponseIncludesNullableCreatorAndReminderMetadata`, `NotificationIT#qa22_notificationEndpointsEnforceAuthenticationAndRoles` |
| `REM-05.5` | `ADMIN` thu hồi tin nhắc (`POST .../revoke`): ẩn cả 2 tab cư dân và không gửi lại | ✅ Đạt | `NotificationIT#qa21_adminCanRevokeReminderAndResidentsNoLongerSeeIt` |
| `REM-06.1` | Giao diện cư dân hiển thị nút QR (`qrAvailable`) và mục lưu trữ nhắc nợ (`US-030`) | ⛔ Bị chặn | Chuyển phần nút QR và mục lưu trữ sang `V2-60` theo **D43** ([`docs/sprint-2/TASKS.md`](../../docs/sprint-2/TASKS.md) mục `V2-60` vẫn `[ ]`) |

---

## 4. Phát hiện và quan sát

1. **Hồi quy trên MySQL `9.7.4` sau migration `V16__debt_reminders.sql` (ở ca cũ `NotificationIT:176`):**
   - Trong lượt chạy thực tế trên MySQL `9.7.4` Windows sau khi áp `V1`–`V18`, ca `NotificationIT#schemaRejectsEveryInvalidTargetAndForeignKey` (dòng 176, thuộc `V2-30`) thất bại với `Expected DataAccessException to be thrown, but nothing was thrown` khi chèn `target_household_id = Long.MAX_VALUE` không tồn tại.
   - Đã kiểm chứng tái hiện trực tiếp trên `bluemoon_it` (`foreign_key_checks=ON`): sau lệnh `ALTER TABLE notifications ... ADD UNIQUE KEY uq_notification_household_reminder (target_household_id, reminder_date)` của `V16`, MySQL `9.7.4` không chặn khóa ngoại `fk_notification_household` khi chèn `target_household_id` lạ (`999999` và `Long.MAX_VALUE`), trong khi khóa ngoại `fk_notification_target_user` vẫn chặn bình thường (`ERROR 1452`). Trên MySQL `8.4` chuẩn CI (như các lần chạy PR #82/#89/#90), ca này vẫn Đạt.
2. **Giao diện nút QR và mục lưu trữ bị chặn (`REM-06.1`):** Phần hiển thị nút thanh toán QR từ tin nhắc và tab tin lưu trữ chuyển sang `V2-60` theo D43.
3. **Hành vi skip có chủ đích của `qa01`/`qa02` dưới quyền user CI:** Khi chạy full `-Pintegration` bằng user không có quyền `CREATE DATABASE`, `DebtReminderIT#qa01` và `qa02` chủ động `Assumptions.abort` (skip); khi cấp quyền tạo schema và chạy tách riêng thì cả `2/2` Đạt.
4. **Rủi ro tương thích lùi đã ghi trong `docs/sprint-2/TASKS.md`:** Nếu rollback container ứng dụng về phiên bản cũ trước `V2-31` sau khi bảng `notifications` đã chứa tin nhắc (`created_by=NULL`), endpoint `GET /api/v1/notifications` của bản cũ có thể trả `500` vì kỳ vọng `created_by NOT NULL`; ngoài ra cấu hình `restore-cleanup` yêu cầu schema đã ở `V16` trở lên.

---

## 5. Giới hạn đã biết

- Chưa kiểm thử giao diện nút QR và mục lưu trữ nhắc nợ trên trình duyệt / điện thoại thật (chờ `V2-60`).
- Chưa chạy nhiều instance đồng thời thật trên môi trường deploy và chưa quan sát cron `08:00` thực tế trên host.
- Chưa đo hiệu năng truy vấn danh sách thông báo & quét nhắc nợ ở quy mô lớn (dự kiến ở `V2-70`).
- Lượt chạy thực tế thực hiện trên MySQL `9.7.4` cục bộ Windows (CI chạy MySQL `8.4` Linux).
