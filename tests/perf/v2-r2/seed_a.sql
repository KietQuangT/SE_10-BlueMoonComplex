-- V2-R2: dữ liệu giả, xác định (không dùng RAND), cho schema v1 (V1..V11).
-- Mức A: 10.000 hộ, 30.000 nhân khẩu, 1 kỳ thu (10.000 hóa đơn). CHỈ chạy trên MySQL dùng một lần.
-- Cần trước: Flyway đã chạy và đã bootstrap ADMIN 'perf.admin'.
SET SESSION cte_max_recursion_depth = 200000;
SET @now = UTC_TIMESTAMP(6);
SET @admin = (SELECT id FROM users WHERE username = 'perf.admin');

INSERT INTO households (household_code, apartment_code, area_m2, status, created_at, updated_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 10000)
SELECT CONCAT('HO', LPAD(n, 5, '0')), CONCAT('P', LPAD(n, 5, '0')), 50 + n % 80, IF(n % 100 = 0, 'INACTIVE', 'ACTIVE'), @now, @now FROM s;

INSERT INTO residents (household_id, full_name, relationship_to_head, residency_status, created_at, updated_at)
WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 30000)
SELECT h.id,
       CONCAT(ELT(1 + s.n % 10, 'Nguyễn','Trần','Lê','Phạm','Hoàng','Vũ','Đặng','Bùi','Đỗ','Hồ'), ' ',
              ELT(1 + (s.n DIV 10) % 5, 'Văn','Thị','Đức','Minh','Thu'), ' ',
              ELT(1 + (s.n DIV 50) % 20, 'An','Bình','Chi','Dũng','Giang','Hà','Hải','Hạnh','Khoa','Lan','Linh','Long','Mai','Nam','Nga','Phúc','Quân','Sơn','Trang','Tú')),
       ELT(1 + (s.n - 1) % 3, 'Chủ hộ', 'Vợ/chồng', 'Con'),
       CASE s.n % 20 WHEN 0 THEN 'MOVED_OUT' WHEN 1 THEN 'TEMPORARILY_ABSENT' ELSE 'RESIDING' END,
       @now, @now
FROM s JOIN households h ON h.household_code = CONCAT('HO', LPAD((s.n - 1) DIV 3 + 1, 5, '0'));

-- Kế toán và một cư dân dùng lại hash của ADMIN thử, nên không cần xử lý mật khẩu ở đây.
INSERT INTO users (role_id, username, password_hash, full_name, status, created_at, updated_at, email, household_id, must_change_password)
SELECT r.id, x.username, a.password_hash, x.full_name, 'ACTIVE', @now, @now, x.email, x.household_id, FALSE
FROM (SELECT 'ACCOUNTANT' AS role, 'perf.accountant' AS username, 'Kế Toán Thử' AS full_name, 'perf.accountant@example.com' AS email, NULL AS household_id
      UNION ALL
      SELECT 'RESIDENT', 'perf.resident', 'Cư Dân Thử', 'perf.resident@example.com', (SELECT MIN(id) FROM households)) x
JOIN roles r ON r.code = x.role
JOIN users a ON a.username = 'perf.admin';

INSERT INTO fee_rates (fee_type_id, unit_price, effective_from, created_by, created_at)
SELECT id, IF(code = 'MANAGEMENT_FEE', 7000, 30000), '2026-01-01', @admin, @now FROM fee_types WHERE code IN ('MANAGEMENT_FEE', 'WASTE_FEE');

INSERT INTO billing_periods (period, due_date, status, revision, created_by, created_at, submitted_by, submitted_at, issued_by, issued_at)
VALUES ('2026-12', '2026-12-25', 'ISSUED', 1, @admin, @now, @admin, @now, @admin, @now);
