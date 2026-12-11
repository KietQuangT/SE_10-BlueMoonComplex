ALTER TABLE fee_types
    ADD COLUMN is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN stopped_at DATETIME(6) NULL;
ALTER TABLE fee_types ADD CONSTRAINT ck_fee_types_stopped CHECK (is_custom OR stopped_at IS NULL);

-- Tên chỉ cần duy nhất giữa các loại còn hoạt động; loại đã ngừng nhả tên.
ALTER TABLE fee_types
    ADD COLUMN active_name VARCHAR(150) GENERATED ALWAYS AS (CASE WHEN stopped_at IS NULL THEN name ELSE NULL END) STORED;
ALTER TABLE fee_types ADD CONSTRAINT uq_fee_types_active_name UNIQUE (active_name);
ALTER TABLE fee_types DROP INDEX uq_fee_types_name;

ALTER TABLE fee_types DROP CHECK ck_fee_types_method_v3;
ALTER TABLE fee_types ADD CONSTRAINT ck_fee_types_method_v4 CHECK (calculation_method IN ('AREA','PER_HOUSEHOLD','IMPORTED','PER_VEHICLE','PER_MEMBER'));
ALTER TABLE billing_submission_items DROP CHECK ck_submission_item_method_v3;
ALTER TABLE billing_submission_items ADD CONSTRAINT ck_submission_item_method_v4 CHECK (calculation_method IN ('AREA','PER_HOUSEHOLD','IMPORTED','PER_VEHICLE','PER_MEMBER'));
ALTER TABLE invoice_lines DROP CHECK ck_invoice_line_method_v3;
ALTER TABLE invoice_lines ADD CONSTRAINT ck_invoice_line_method_v4 CHECK (calculation_method IN ('AREA','PER_HOUSEHOLD','IMPORTED','PER_VEHICLE','PER_MEMBER'));

CREATE TABLE fee_exclusions (
    period CHAR(7) NOT NULL,
    fee_type_id BIGINT NOT NULL,
    household_id BIGINT NOT NULL,
    reason VARCHAR(255) NOT NULL,
    PRIMARY KEY (period, fee_type_id, household_id),
    CONSTRAINT fk_fee_exclusion_type FOREIGN KEY (fee_type_id) REFERENCES fee_types (id),
    CONSTRAINT fk_fee_exclusion_household FOREIGN KEY (household_id) REFERENCES households (id),
    CONSTRAINT ck_fee_exclusion_reason CHECK (CHAR_LENGTH(TRIM(reason)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE fee_import_amounts ADD COLUMN exclude_reason VARCHAR(255) NULL;
ALTER TABLE fee_import_amounts ADD CONSTRAINT ck_fee_import_amount_excluded CHECK (exclude_reason IS NULL OR amount = 0);

CREATE TABLE billing_submission_exclusions (
    submission_id BIGINT NOT NULL,
    household_id BIGINT NOT NULL,
    household_code VARCHAR(50) NOT NULL,
    apartment_code VARCHAR(50) NOT NULL,
    fee_type_id BIGINT NOT NULL,
    fee_type_code VARCHAR(50) NOT NULL,
    fee_type_name VARCHAR(150) NOT NULL,
    reason VARCHAR(255) NOT NULL,
    PRIMARY KEY (submission_id, fee_type_id, household_id),
    CONSTRAINT fk_submission_exclusion_submission FOREIGN KEY (submission_id) REFERENCES billing_submissions (id),
    CONSTRAINT fk_submission_exclusion_household FOREIGN KEY (household_id) REFERENCES households (id),
    CONSTRAINT fk_submission_exclusion_type FOREIGN KEY (fee_type_id) REFERENCES fee_types (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
