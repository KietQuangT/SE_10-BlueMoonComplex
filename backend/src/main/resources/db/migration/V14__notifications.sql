CREATE TABLE notifications (
    id BIGINT NOT NULL AUTO_INCREMENT,
    title VARCHAR(200) NOT NULL,
    body VARCHAR(2000) NOT NULL,
    urgent BOOLEAN NOT NULL,
    target_type VARCHAR(20) NOT NULL,
    target_household_id BIGINT NULL,
    target_user_id BIGINT NULL,
    idempotency_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_by BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    revoked_by BIGINT NULL,
    revoked_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_notification_actor_key (created_by, idempotency_key),
    KEY idx_notification_household_created (target_household_id, created_at),
    KEY idx_notification_user_created (target_user_id, created_at),
    KEY idx_notification_type_created (target_type, created_at),
    CONSTRAINT fk_notification_household FOREIGN KEY (target_household_id) REFERENCES households (id),
    CONSTRAINT fk_notification_target_user FOREIGN KEY (target_user_id) REFERENCES users (id),
    CONSTRAINT fk_notification_created_by FOREIGN KEY (created_by) REFERENCES users (id),
    CONSTRAINT fk_notification_revoked_by FOREIGN KEY (revoked_by) REFERENCES users (id),
    CONSTRAINT ck_notification_target CHECK (
        (target_type = 'ALL' AND target_household_id IS NULL AND target_user_id IS NULL) OR
        (target_type = 'HOUSEHOLD' AND target_household_id IS NOT NULL AND target_user_id IS NULL) OR
        (target_type = 'ACCOUNT' AND target_household_id IS NULL AND target_user_id IS NOT NULL)
    ),
    CONSTRAINT ck_notification_revoked CHECK ((revoked_by IS NULL) = (revoked_at IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
