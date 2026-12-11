CREATE TABLE feedback (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    household_id BIGINT NOT NULL,
    created_by BIGINT NOT NULL,
    description VARCHAR(2000) NULL,
    status VARCHAR(20) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    completed_at DATETIME(6) NULL,
    CONSTRAINT fk_feedback_household FOREIGN KEY (household_id) REFERENCES households (id),
    CONSTRAINT fk_feedback_creator FOREIGN KEY (created_by) REFERENCES users (id),
    CONSTRAINT ck_feedback_status CHECK (status IN ('NEW', 'IN_PROGRESS', 'COMPLETED')),
    CONSTRAINT ck_feedback_completed CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
    KEY idx_feedback_creator_created (created_by, created_at),
    KEY idx_feedback_created (created_at),
    KEY idx_feedback_completed (completed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE feedback_images (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    feedback_id BIGINT NOT NULL,
    position TINYINT NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    CONSTRAINT fk_feedback_image_feedback FOREIGN KEY (feedback_id) REFERENCES feedback (id),
    CONSTRAINT uq_feedback_image_position UNIQUE (feedback_id, position),
    CONSTRAINT ck_feedback_image_position CHECK (position BETWEEN 1 AND 3),
    CONSTRAINT ck_feedback_image_type CHECK (content_type IN ('image/jpeg', 'image/png')),
    CONSTRAINT ck_feedback_image_size CHECK (OCTET_LENGTH(content) BETWEEN 1 AND 5242880)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
