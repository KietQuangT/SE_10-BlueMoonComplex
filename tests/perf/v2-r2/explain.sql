-- V2-R2: EXPLAIN ANALYZE cho truy vấn của từng ca đo. SQL chép từ log hibernate/JdbcTemplate và mã ở commit fa17d47,
-- thay tham số bằng giá trị mà measure.py gửi; cột thừa của entity được rút gọn khi không đổi kế hoạch.
SET @household = (SELECT id FROM households WHERE apartment_code = 'P09999');
SET @period = (SELECT id FROM billing_periods WHERE period = '2026-12');

SELECT '-- R01 danh sách hộ, trang đầu và đếm' AS '';
EXPLAIN ANALYZE SELECT * FROM households ORDER BY id LIMIT 0, 20;
EXPLAIN ANALYZE SELECT COUNT(*) FROM households;

SELECT '-- R02 danh sách hộ, trang cuối (offset 9980)' AS '';
EXPLAIN ANALYZE SELECT * FROM households ORDER BY id LIMIT 9980, 20;

SELECT '-- R03 tìm hộ theo mã căn hộ' AS '';
EXPLAIN ANALYZE SELECT * FROM households WHERE apartment_code = 'P09999' ORDER BY id LIMIT 20;

SELECT '-- R04 gợi ý cư dân, nhiều kết quả' AS '';
EXPLAIN ANALYZE SELECT * FROM residents WHERE residency_status IN ('RESIDING', 'TEMPORARILY_ABSENT')
  AND full_name LIKE '%Văn%' ESCAPE '!' ORDER BY full_name, id LIMIT 10;

SELECT '-- R05 gợi ý cư dân, không có kết quả' AS '';
EXPLAIN ANALYZE SELECT * FROM residents WHERE residency_status IN ('RESIDING', 'TEMPORARILY_ABSENT')
  AND full_name LIKE '%Không Tồn Tại%' ESCAPE '!' ORDER BY full_name, id LIMIT 10;

SELECT '-- R06 nhân khẩu của một hộ' AS '';
EXPLAIN ANALYZE SELECT * FROM residents WHERE household_id = @household AND residency_status IN ('RESIDING', 'TEMPORARILY_ABSENT') ORDER BY id LIMIT 20;

SELECT '-- R07 tìm cư dân có phân trang: trang đầu và đếm' AS '';
EXPLAIN ANALYZE SELECT r.id, r.household_id, r.full_name, h.household_code, h.apartment_code FROM residents r JOIN households h ON h.id = r.household_id
  WHERE r.full_name LIKE '%Văn%' ESCAPE '!' ORDER BY r.full_name, r.id LIMIT 0, 20;
EXPLAIN ANALYZE SELECT COUNT(*) FROM residents r WHERE r.full_name LIKE '%Văn%' ESCAPE '!';

SELECT '-- R08 tìm cư dân có phân trang: trang cuối' AS '';
SET @donor_last = (SELECT CAST((CEIL(COUNT(*) / 20) - 1) * 20 AS UNSIGNED) FROM residents WHERE full_name LIKE '%Văn%');
PREPARE r08 FROM "EXPLAIN ANALYZE SELECT r.id, r.household_id, r.full_name, h.household_code, h.apartment_code FROM residents r JOIN households h ON h.id = r.household_id WHERE r.full_name LIKE '%Văn%' ESCAPE '!' ORDER BY r.full_name, r.id LIMIT ?, 20";
EXECUTE r08 USING @donor_last;

SELECT '-- R09 tìm cư dân có phân trang: không có kết quả' AS '';
EXPLAIN ANALYZE SELECT r.id, r.household_id, r.full_name, h.household_code, h.apartment_code FROM residents r JOIN households h ON h.id = r.household_id
  WHERE r.full_name LIKE '%Không Tồn Tại%' ESCAPE '!' ORDER BY r.full_name, r.id LIMIT 0, 20;
EXPLAIN ANALYZE SELECT COUNT(*) FROM residents r WHERE r.full_name LIKE '%Không Tồn Tại%' ESCAPE '!';

SELECT '-- C01 kế toán: còn nợ, đếm và trang đầu' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED') d WHERE d.settled < d.total;
EXPLAIN ANALYZE SELECT d.* FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED') d WHERE d.settled < d.total ORDER BY d.period DESC, d.id DESC LIMIT 0, 20;

SELECT '-- C02 kế toán: tìm theo mã căn hộ, đếm và trang đầu' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED' AND (i.household_code LIKE '%P09999%' ESCAPE '!' OR i.apartment_code LIKE '%P09999%' ESCAPE '!')) d;
EXPLAIN ANALYZE SELECT d.* FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED' AND (i.household_code LIKE '%P09999%' ESCAPE '!' OR i.apartment_code LIKE '%P09999%' ESCAPE '!')) d ORDER BY d.period DESC, d.id DESC LIMIT 0, 20;

SELECT '-- C03 kế toán: tất cả, đếm và trang cuối' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED') d;
SET @last = (SELECT CAST((CEIL(COUNT(*) / 20) - 1) * 20 AS UNSIGNED) FROM invoices);
PREPARE c03 FROM "EXPLAIN ANALYZE SELECT d.* FROM ( SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled FROM invoices i JOIN billing_periods p ON p.id = i.period_id LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id WHERE i.status = 'ISSUED' AND p.status = 'ISSUED') d ORDER BY d.period DESC, d.id DESC LIMIT ?, 20";
EXECUTE c03 USING @last;

SELECT '-- C04 kế toán: trả một phần trong một kỳ, đếm và trang đầu' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED' AND p.period = '2026-12') d WHERE d.settled > 0 AND d.settled < d.total;
EXPLAIN ANALYZE SELECT d.* FROM (
    SELECT i.id, i.household_code, i.apartment_code, i.total, p.period, COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.status = 'ISSUED' AND p.status = 'ISSUED' AND p.period = '2026-12') d WHERE d.settled > 0 AND d.settled < d.total ORDER BY d.period DESC, d.id DESC LIMIT 0, 20;

SELECT '-- C05 hóa đơn của một kỳ: đếm, 100 dòng và dòng phí' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM invoices WHERE period_id = @period;
EXPLAIN ANALYZE SELECT i.*, p.period FROM invoices i JOIN billing_periods p ON p.id = i.period_id WHERE i.period_id = @period ORDER BY i.household_id LIMIT 100 OFFSET 0;
SET SESSION group_concat_max_len = 65535;
SET @ids = (SELECT GROUP_CONCAT(id) FROM (SELECT id FROM invoices WHERE period_id = @period ORDER BY household_id LIMIT 100) t);
SET @lines = CONCAT('EXPLAIN ANALYZE SELECT * FROM invoice_lines WHERE invoice_id IN (', @ids, ') ORDER BY invoice_id, fee_type_id');
PREPARE c05 FROM @lines;
EXECUTE c05;

SELECT '-- C06 cư dân: hóa đơn của hộ mình, đếm và trang đầu' AS '';
SET @mine = (SELECT MIN(id) FROM households);
EXPLAIN ANALYZE SELECT COUNT(*) FROM (
    SELECT i.id, i.total, p.period, i.status AS invoice_status,
           COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled, i.total - (COALESCE(r.paid, 0) + COALESCE(a.paid, 0)) AS remaining
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) AS paid FROM payment_receipts WHERE household_id = @mine AND status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM payment_credit_allocations WHERE household_id = @mine AND status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.household_id = @mine AND i.status IN ('ISSUED', 'CANCELLED')) d;
EXPLAIN ANALYZE SELECT d.* FROM (
    SELECT i.id, i.total, p.period, i.status AS invoice_status,
           COALESCE(r.paid, 0) + COALESCE(a.paid, 0) AS settled, i.total - (COALESCE(r.paid, 0) + COALESCE(a.paid, 0)) AS remaining
    FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) AS paid FROM payment_receipts WHERE household_id = @mine AND status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM payment_credit_allocations WHERE household_id = @mine AND status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.household_id = @mine AND i.status IN ('ISSUED', 'CANCELLED')) d ORDER BY d.period DESC, d.id DESC LIMIT 0, 20;
