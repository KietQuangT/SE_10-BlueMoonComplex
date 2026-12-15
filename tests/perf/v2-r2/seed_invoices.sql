-- V2-R2: hóa đơn, dòng phí và phiếu thu cho mọi kỳ ISSUED chưa có hóa đơn. Chạy lại được sau khi thêm kỳ.
-- Theo (hộ + tháng) % 10: 0-4 trả đủ, 5-6 trả một nửa, 7-9 chưa trả.
SET @now = UTC_TIMESTAMP(6);
SET @accountant = (SELECT id FROM users WHERE username = 'perf.accountant');

CREATE TEMPORARY TABLE new_periods AS
SELECT p.id, p.due_date FROM billing_periods p WHERE p.status = 'ISSUED' AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.period_id = p.id);

INSERT INTO invoices (period_id, household_id, household_code, apartment_code, due_date, total, status, issued_at)
SELECT p.id, h.id, h.household_code, h.apartment_code, p.due_date, h.area_m2 * 7000 + 30000, 'ISSUED', @now
FROM new_periods p CROSS JOIN households h ORDER BY p.id, h.id;

INSERT INTO invoice_lines (invoice_id, fee_type_id, fee_type_code, fee_type_name, calculation_method, area_m2, quantity, unit_price, fee_rate_id, amount)
SELECT i.id, t.id, t.code, t.name, t.calculation_method,
       IF(t.calculation_method = 'AREA', h.area_m2, NULL), IF(t.calculation_method = 'AREA', h.area_m2, 1),
       r.unit_price, r.id, IF(t.calculation_method = 'AREA', h.area_m2, 1) * r.unit_price
FROM new_periods p JOIN invoices i ON i.period_id = p.id JOIN households h ON h.id = i.household_id
JOIN fee_types t ON t.code IN ('MANAGEMENT_FEE', 'WASTE_FEE') JOIN fee_rates r ON r.fee_type_id = t.id;

INSERT INTO payment_receipts (invoice_id, household_id, amount, applied_amount, credit_amount, debt_after, paid_on, status, recorded_by, recorded_at)
SELECT id, household_id, paid, paid, 0, total - paid, DATE(@now), 'POSTED', @accountant, @now
FROM (SELECT i.id, i.household_id, i.total,
             CASE WHEN (i.household_id + i.period_id) % 10 < 5 THEN i.total
                  WHEN (i.household_id + i.period_id) % 10 < 7 THEN FLOOR(i.total / 2) ELSE 0 END AS paid
      FROM invoices i JOIN new_periods p ON p.id = i.period_id) x
WHERE paid > 0;

DROP TEMPORARY TABLE new_periods;
ANALYZE TABLE households, residents, billing_periods, invoices, invoice_lines, payment_receipts;
