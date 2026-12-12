ALTER TABLE feedback ADD COLUMN assignee VARCHAR(100) NULL;

ALTER TABLE notifications DROP CHECK ck_notification_source;

ALTER TABLE notifications
  ADD COLUMN feedback_id BIGINT NULL,
  ADD COLUMN feedback_status VARCHAR(20) NULL,
  ADD CONSTRAINT fk_notification_feedback FOREIGN KEY (feedback_id) REFERENCES feedback (id),
  ADD UNIQUE KEY uq_notification_feedback_status (feedback_id, feedback_status),
  ADD CONSTRAINT ck_notification_feedback CHECK (
    (feedback_id IS NULL) = (feedback_status IS NULL)
    AND (feedback_status IS NULL OR feedback_status IN ('IN_PROGRESS', 'COMPLETED'))
  ),
  ADD CONSTRAINT ck_notification_source CHECK (
    (feedback_id IS NULL AND reminder_date IS NULL AND reminder_debt IS NULL AND reminder_credit IS NULL AND reminder_due_date IS NULL
       AND reminder_archived_at IS NULL AND created_by IS NOT NULL AND idempotency_key IS NOT NULL AND request_fingerprint IS NOT NULL)
    OR
    (feedback_id IS NULL AND reminder_date IS NOT NULL AND reminder_debt IS NOT NULL AND reminder_debt > 0
       AND reminder_credit IS NOT NULL AND reminder_credit >= 0 AND reminder_due_date IS NOT NULL
       AND created_by IS NULL AND idempotency_key IS NULL AND request_fingerprint IS NULL AND target_type = 'HOUSEHOLD')
    OR
    (feedback_id IS NOT NULL AND target_type = 'ACCOUNT' AND target_user_id IS NOT NULL
       AND created_by IS NULL AND idempotency_key IS NULL AND request_fingerprint IS NULL
       AND reminder_date IS NULL AND reminder_debt IS NULL AND reminder_credit IS NULL
       AND reminder_due_date IS NULL AND reminder_archived_at IS NULL)
  );
