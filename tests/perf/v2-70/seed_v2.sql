-- V2-70: dữ liệu v2 bổ sung, xác định (không dùng RAND), cho schema V12..V25.
-- Giữ nguyên số dòng các bảng V2-R2 (households, residents, billing_periods, invoices, invoice_lines, payment_receipts).
-- Bổ sung:
--   + 9.997 tài khoản RESIDENT cho HO00002..HO09998 (nâng tổng users từ 3 lên 10.000)
--   + 19.000 phương tiện trong vehicles (15.000 ACTIVE, 4.000 INACTIVE; 14.000 MOTORBIKE, 5.000 CAR)
--   + 12.000 thông báo trong notifications (2.000 ALL, 6.000 HOUSEHOLD [4.000 thường + 2.000 nhắc nợ], 4.000 ACCOUNT)
-- Cần trước: đã chạy seed_a.sql.
SET SESSION cte_max_recursion_depth = 200000;
SET @now = UTC_TIMESTAMP(6);
SET @admin = (SELECT id FROM users WHERE username = 'perf.admin');
SET @resident = (SELECT id FROM users WHERE username = 'perf.resident');
SET @resident_household = (SELECT household_id FROM users WHERE username = 'perf.resident');
SET @resident_role = (SELECT id FROM roles WHERE code = 'RESIDENT');
SET @pw_hash = (SELECT password_hash FROM users WHERE username = 'perf.admin');

-- 1) Tài khoản: thêm 9.997 RESIDENT cho HO00002..HO09998 -> tổng users = 10.000.
INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at, email, household_id, must_change_password)
WITH RECURSIVE s(n) AS (SELECT 2 UNION ALL SELECT n + 1 FROM s WHERE n < 9998)
SELECT @resident_role,
       CONCAT('perf.resident.', LPAD(s.n, 5, '0')),
       @pw_hash,
       CONCAT('Cư Dân Thử ', LPAD(s.n, 5, '0')),
       IF(s.n % 50 = 0, 'INACTIVE', 'ACTIVE'),
       @now, @now,
       CONCAT('perf.resident.', LPAD(s.n, 5, '0'), '@example.com'),
       h.id,
       FALSE
FROM s JOIN households h ON h.household_code = CONCAT('HO', LPAD(s.n, 5, '0'))
ORDER BY s.n;

-- 2) Phương tiện: 19.000 dòng (mỗi hộ tối đa 1 xe máy ACTIVE + 1 ô tô ACTIVE, tuân thủ giới hạn D38).
--    Hộ HO00001 (perf.resident) và HO09999 (P09999) đều có: 2 ACTIVE (1 MOTORBIKE + 1 CAR) và 1 INACTIVE (MOTORBIKE).
INSERT INTO vehicles (household_id, vehicle_type, plate, status, created_by, created_at, stopped_by, stopped_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 10000)
SELECT h.id, 'MOTORBIKE', CONCAT('XM01A', LPAD(s.n, 5, '0')), 'ACTIVE', @admin, @now, NULL, NULL
FROM s JOIN households h ON h.household_code = CONCAT('HO', LPAD(s.n, 5, '0'))
ORDER BY s.n;

INSERT INTO vehicles (household_id, vehicle_type, plate, status, created_by, created_at, stopped_by, stopped_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 2 FROM s WHERE n < 9999)
SELECT h.id, 'CAR', CONCAT('OT01A', LPAD(s.n, 5, '0')), 'ACTIVE', @admin, @now, NULL, NULL
FROM s JOIN households h ON h.household_code = CONCAT('HO', LPAD(s.n, 5, '0'))
ORDER BY s.n;

INSERT INTO vehicles (household_id, vehicle_type, plate, status, created_by, created_at, stopped_by, stopped_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 10000)
SELECT h.id, 'MOTORBIKE', CONCAT('XM02S', LPAD(s.n, 5, '0')), 'INACTIVE', @admin, @now - INTERVAL 30 DAY, @admin, @now
FROM s JOIN households h ON h.household_code = CONCAT('HO', LPAD(s.n, 5, '0'))
WHERE s.n % 5 IN (1, 4)
ORDER BY s.n;

-- 3) Thông báo: 12.000 dòng trộn cả 3 loại đích (ALL: 2.000, HOUSEHOLD: 6.000, ACCOUNT: 4.000).
-- 3a) 2.000 thông báo ALL (seq 1..2000)
INSERT INTO notifications (title, body, urgent, target_type, target_household_id, target_user_id,
                           idempotency_key, request_fingerprint, created_by, created_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 2000)
SELECT CONCAT('Thông báo chung #', s.n),
       CONCAT('Nội dung thông báo chung thử nghiệm hiệu năng số ', s.n),
       (s.n % 10 = 0),
       'ALL', NULL, NULL,
       CONCAT('00000000-0000-4000-8000-', LPAD(s.n, 12, '0')),
       SHA2(CONCAT('all-', s.n), 256),
       @admin,
       @now - INTERVAL s.n MINUTE
FROM s ORDER BY s.n;

-- 3b) 4.000 thông báo HOUSEHOLD thường (seq 2001..6000): 25 tin cho hộ của perf.resident, 3.975 tin cho HO00002..HO03976
INSERT INTO notifications (title, body, urgent, target_type, target_household_id, target_user_id,
                           idempotency_key, request_fingerprint, created_by, created_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 4000)
SELECT CONCAT('Thông báo hộ #', s.n),
       CONCAT('Nội dung thông báo theo hộ thử nghiệm hiệu năng số ', s.n),
       (s.n % 5 = 0),
       'HOUSEHOLD',
       IF(s.n <= 25, @resident_household, h.id),
       NULL,
       CONCAT('00000000-0000-4000-8000-', LPAD(2000 + s.n, 12, '0')),
       SHA2(CONCAT('hh-', s.n), 256),
       @admin,
       @now - INTERVAL (2000 + s.n) MINUTE
FROM s LEFT JOIN households h ON s.n > 25 AND h.household_code = CONCAT('HO', LPAD(s.n - 24, 5, '0'))
ORDER BY s.n;

-- 3c) 2.000 thông báo HOUSEHOLD nhắc nợ: 25 tin đã lưu trữ cho hộ của perf.resident, 1.975 tin cho HO00002..HO01976
INSERT INTO notifications (title, body, urgent, target_type, target_household_id, target_user_id,
                           idempotency_key, request_fingerprint, created_by, created_at,
                           reminder_date, reminder_debt, reminder_credit, reminder_due_date, reminder_archived_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 2000)
SELECT 'Nhắc nợ phí',
       CONCAT('Thông báo nhắc nợ thử nghiệm hiệu năng số ', s.n),
       TRUE,
       'HOUSEHOLD',
       IF(s.n <= 25, @resident_household, h.id),
       NULL,
       NULL, NULL, NULL,
       @now - INTERVAL (6000 + s.n) MINUTE,
       IF(s.n <= 25, DATE_SUB('2026-12-01', INTERVAL s.n DAY), DATE('2026-12-01')),
       380000,
       0,
       DATE('2026-11-25'),
       IF(s.n <= 25 OR s.n % 2 = 0, @now, NULL)
FROM s LEFT JOIN households h ON s.n > 25 AND h.household_code = CONCAT('HO', LPAD(s.n - 24, 5, '0'))
ORDER BY s.n;

-- 3d) 4.000 thông báo ACCOUNT thường (seq 6001..10000): 25 tin cho perf.resident, 3.975 tin cho perf.resident.00002..03976
INSERT INTO notifications (title, body, urgent, target_type, target_household_id, target_user_id,
                           idempotency_key, request_fingerprint, created_by, created_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 4000)
SELECT CONCAT('Thông báo tài khoản #', s.n),
       CONCAT('Nội dung thông báo cá nhân thử nghiệm hiệu năng số ', s.n),
       (s.n % 8 = 0),
       'ACCOUNT',
       NULL,
       IF(s.n <= 25, @resident, u.id),
       CONCAT('00000000-0000-4000-8000-', LPAD(6000 + s.n, 12, '0')),
       SHA2(CONCAT('acc-', s.n), 256),
       @admin,
       @now - INTERVAL (8000 + s.n) MINUTE
FROM s LEFT JOIN users u ON s.n > 25 AND u.username = CONCAT('perf.resident.', LPAD(s.n - 24, 5, '0'))
ORDER BY s.n;

ANALYZE TABLE users, vehicles, notifications;
