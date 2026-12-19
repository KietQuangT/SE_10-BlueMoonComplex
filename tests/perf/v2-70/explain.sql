-- V2-70: EXPLAIN ANALYZE cho truy vấn của từng ca đo (R01..R09, C01..C06 và V01..V09).
-- SQL đối chiếu trực tiếp mã backend ở commit edbe40a (JPA/Hibernate + JdbcTemplate/NamedParameterJdbcTemplate),
-- thay tham số bằng đúng giá trị mà measure.py gửi; cột thừa của entity được rút gọn khi không đổi kế hoạch.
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

SET @resident = (SELECT id FROM users WHERE username = 'perf.resident');
SET @paid_invoice = (SELECT id FROM invoices WHERE household_id = @household AND period_id = @period);
SET @cutoff = UTC_TIMESTAMP(6) - INTERVAL 12 MONTH;
SET @overdue_cutoff = DATE_SUB(DATE(UTC_TIMESTAMP(6) + INTERVAL 7 HOUR), INTERVAL 5 DAY);
SET @has_overdue = (SELECT EXISTS (
    SELECT 1 FROM invoices i JOIN billing_periods p ON p.id = i.period_id
    LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
    LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
    WHERE i.household_id = @mine AND i.status = 'ISSUED' AND p.status = 'ISSUED'
      AND i.due_date <= @overdue_cutoff
      AND i.total > COALESCE(r.paid, 0) + COALESCE(a.paid, 0)
));

SELECT '-- V01 danh sách tài khoản (UserRepository.findAll + EntityGraph role): trang đầu 100 dòng và đếm' AS '';
EXPLAIN ANALYZE SELECT u.*, r.id AS role_ref_id, r.code, r.name FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id LIMIT 0, 100;
EXPLAIN ANALYZE SELECT COUNT(u.id) FROM users u;

SELECT '-- V02 danh sách tài khoản: trang cuối (offset 9900, 100 dòng) và đếm' AS '';
EXPLAIN ANALYZE SELECT u.*, r.id AS role_ref_id, r.code, r.name FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id LIMIT 9900, 100;
EXPLAIN ANALYZE SELECT COUNT(u.id) FROM users u;

SELECT '-- V03 BQT: phương tiện của một hộ (households.existsById + VehicleStore.list active=false)' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM households WHERE id = @household;
EXPLAIN ANALYZE SELECT * FROM vehicles WHERE household_id = @household ORDER BY id;

SELECT '-- V04 cư dân: phương tiện đang hoạt động của hộ mình (households.existsById + VehicleStore.list active=true)' AS '';
EXPLAIN ANALYZE SELECT COUNT(*) FROM households WHERE id = @mine;
EXPLAIN ANALYZE SELECT * FROM vehicles WHERE household_id = @mine AND status = 'ACTIVE' ORDER BY id;

SELECT '-- V05 kế toán: biên lai của một hóa đơn (BillingReadStore.invoice + PaymentService.receipts đếm và trang đầu)' AS '';
EXPLAIN ANALYZE SELECT i.*, p.period FROM invoices i JOIN billing_periods p ON p.id = i.period_id WHERE i.id = @paid_invoice;
EXPLAIN ANALYZE SELECT COUNT(*) FROM payment_receipts WHERE invoice_id = @paid_invoice;
EXPLAIN ANALYZE SELECT r.id, r.invoice_id, r.paid_on, r.amount, r.applied_amount, r.credit_amount, r.debt_after, r.method,
       r.status, r.recorded_at, r.recorded_by, r.voided_by, r.voided_at,
       r.late_reason IS NOT NULL AS has_late_reason, r.void_reason IS NOT NULL AS has_void_reason,
       (SELECT COUNT(*) FROM payment_credit_allocation_sources s
        JOIN payment_credit_allocations a ON a.id = s.allocation_id
        WHERE s.receipt_id = r.id AND a.status = 'ACTIVE') active_count
FROM payment_receipts r WHERE r.invoice_id = @paid_invoice ORDER BY r.id DESC LIMIT 20 OFFSET 0;

SELECT '-- V06 cư dân: danh sách biên lai của hộ mình (HouseholdLookup.findStatus + ResidentInvoiceReadStore.receipts đếm và trang đầu)' AS '';
EXPLAIN ANALYZE SELECT * FROM households WHERE id = @mine;
EXPLAIN ANALYZE SELECT COUNT(*)
FROM payment_receipts r
JOIN invoices i ON i.id = r.invoice_id
JOIN billing_periods p ON p.id = i.period_id
WHERE r.household_id = @mine
  AND i.household_id = @mine
  AND (NULL IS NULL OR r.invoice_id = NULL)
  AND (NULL IS NULL OR r.status = NULL)
  AND i.status IN ('ISSUED', 'CANCELLED');
EXPLAIN ANALYZE SELECT r.id, r.invoice_id, p.period, r.paid_on, r.recorded_at, r.amount,
       r.applied_amount, r.credit_amount, r.method, r.status, r.voided_at,
       r.late_reason IS NOT NULL AS has_late_reason,
       r.void_reason IS NOT NULL AS has_void_reason
FROM payment_receipts r
JOIN invoices i ON i.id = r.invoice_id
JOIN billing_periods p ON p.id = i.period_id
WHERE r.household_id = @mine
  AND i.household_id = @mine
  AND (NULL IS NULL OR r.invoice_id = NULL)
  AND (NULL IS NULL OR r.status = NULL)
  AND i.status IN ('ISSUED', 'CANCELLED')
ORDER BY r.id DESC LIMIT 20 OFFSET 0;

SELECT '-- V07..V09 tiền đề chung trong NotificationService.resident: HouseholdLookup.findStatus và BillingReadStore.paymentDebts' AS '';
EXPLAIN ANALYZE SELECT * FROM households WHERE id = @mine;
EXPLAIN ANALYZE SELECT i.id, i.household_id, i.period_id, p.period, i.due_date, i.status invoice_status, p.status period_status, i.total,
       i.total - COALESCE(r.paid, 0) - COALESCE(a.paid, 0) debt
FROM invoices i JOIN billing_periods p ON p.id = i.period_id
LEFT JOIN (SELECT invoice_id, SUM(applied_amount) paid FROM payment_receipts WHERE status = 'POSTED' GROUP BY invoice_id) r ON r.invoice_id = i.id
LEFT JOIN (SELECT invoice_id, SUM(amount) paid FROM payment_credit_allocations WHERE status = 'ACTIVE' GROUP BY invoice_id) a ON a.invoice_id = i.id
WHERE i.household_id = @mine AND i.status = 'ISSUED' AND p.status = 'ISSUED'
  AND i.total > COALESCE(r.paid, 0) + COALESCE(a.paid, 0)
ORDER BY p.period, i.id;

SELECT '-- V07 cư dân: thông báo OR không lọc lưu trữ (archiveFilter = -1): trang đầu và đếm' AS '';
SET @af = -1;
PREPARE v07_page FROM "EXPLAIN ANALYZE SELECT * FROM notifications n WHERE n.revoked_at IS NULL AND n.created_at >= ? AND (n.target_type = 'ALL' OR n.target_household_id = ? OR n.target_user_id = ?) AND (? = -1 OR (n.reminder_date IS NULL AND ? = 0) OR (n.reminder_date IS NOT NULL AND ((? = 1 AND (n.reminder_archived_at IS NOT NULL OR ? = 0)) OR (? = 0 AND n.reminder_archived_at IS NULL AND ? = 1)))) ORDER BY n.created_at DESC, n.id DESC LIMIT 0, 20";
EXECUTE v07_page USING @cutoff, @mine, @resident, @af, @af, @af, @has_overdue, @af, @has_overdue;
PREPARE v07_cnt FROM "EXPLAIN ANALYZE SELECT COUNT(n.id) FROM notifications n WHERE n.revoked_at IS NULL AND n.created_at >= ? AND (n.target_type = 'ALL' OR n.target_household_id = ? OR n.target_user_id = ?) AND (? = -1 OR (n.reminder_date IS NULL AND ? = 0) OR (n.reminder_date IS NOT NULL AND ((? = 1 AND (n.reminder_archived_at IS NOT NULL OR ? = 0)) OR (? = 0 AND n.reminder_archived_at IS NULL AND ? = 1))))";
EXECUTE v07_cnt USING @cutoff, @mine, @resident, @af, @af, @af, @has_overdue, @af, @has_overdue;

SELECT '-- V08 cư dân: thông báo OR đang hiệu lực (archived=false, archiveFilter = 0): trang đầu và đếm' AS '';
SET @af = 0;
EXECUTE v07_page USING @cutoff, @mine, @resident, @af, @af, @af, @has_overdue, @af, @has_overdue;
EXECUTE v07_cnt USING @cutoff, @mine, @resident, @af, @af, @af, @has_overdue, @af, @has_overdue;

SELECT '-- V09 cư dân: thông báo OR nhắc nợ đã lưu trữ (archived=true, archiveFilter = 1): trang đầu và đếm' AS '';
SET @af = 1;
EXECUTE v07_page USING @cutoff, @mine, @resident, @af, @af, @af, @has_overdue, @af, @has_overdue;
EXECUTE v07_cnt USING @cutoff, @mine, @resident, @af, @af, @af, @has_overdue, @af, @has_overdue;
