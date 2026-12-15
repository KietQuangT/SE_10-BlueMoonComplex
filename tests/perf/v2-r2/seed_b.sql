-- V2-R2 mức B: thêm 11 kỳ (01..11/2026), tổng 12 kỳ = 120.000 hóa đơn. Chạy seed_invoices.sql ngay sau file này.
SET @now = UTC_TIMESTAMP(6);
SET @admin = (SELECT id FROM users WHERE username = 'perf.admin');
INSERT INTO billing_periods (period, due_date, status, revision, created_by, created_at, submitted_by, submitted_at, issued_by, issued_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 11)
SELECT CONCAT('2026-', LPAD(n, 2, '0')), CONCAT('2026-', LPAD(n, 2, '0'), '-25'), 'ISSUED', 1, @admin, @now, @admin, @now, @admin, @now FROM s;
