ALTER TABLE notifications
  MODIFY created_by BIGINT NULL,
  MODIFY idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  MODIFY request_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN reminder_date DATE NULL,
  ADD COLUMN reminder_debt DECIMAL(24,0) NULL,
  ADD COLUMN reminder_credit DECIMAL(24,0) NULL,
  ADD COLUMN reminder_due_date DATE NULL,
  ADD COLUMN reminder_archived_at DATETIME(6) NULL,
  ADD UNIQUE KEY uq_notification_household_reminder (target_household_id, reminder_date),
  ADD CONSTRAINT ck_notification_source CHECK (
    (reminder_date IS NULL AND reminder_debt IS NULL AND reminder_credit IS NULL AND reminder_due_date IS NULL
       AND reminder_archived_at IS NULL AND created_by IS NOT NULL AND idempotency_key IS NOT NULL AND request_fingerprint IS NOT NULL)
    OR
    (reminder_date IS NOT NULL AND reminder_debt IS NOT NULL AND reminder_debt > 0
       AND reminder_credit IS NOT NULL AND reminder_credit >= 0 AND reminder_due_date IS NOT NULL
       AND created_by IS NULL AND idempotency_key IS NULL AND request_fingerprint IS NULL AND target_type = 'HOUSEHOLD')
  );
