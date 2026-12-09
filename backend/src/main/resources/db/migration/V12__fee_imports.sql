CREATE TABLE fee_import_services (
    period CHAR(7) NOT NULL,
    fee_type_id BIGINT NOT NULL,
    mode VARCHAR(20) NOT NULL,
    row_count INT NOT NULL,
    updated_by BIGINT NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (period, fee_type_id),
    CONSTRAINT fk_fee_import_service_type FOREIGN KEY (fee_type_id) REFERENCES fee_types (id),
    CONSTRAINT fk_fee_import_service_user FOREIGN KEY (updated_by) REFERENCES users (id),
    CONSTRAINT ck_fee_import_service_mode CHECK (mode IN ('IMPORTED', 'NOT_COLLECTED')),
    CONSTRAINT ck_fee_import_service_rows CHECK (row_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE fee_import_amounts (
    period CHAR(7) NOT NULL,
    fee_type_id BIGINT NOT NULL,
    household_id BIGINT NOT NULL,
    amount DECIMAL(10,0) NOT NULL,
    PRIMARY KEY (period, household_id, fee_type_id),
    CONSTRAINT fk_fee_import_amount_service FOREIGN KEY (period, fee_type_id)
        REFERENCES fee_import_services (period, fee_type_id),
    CONSTRAINT fk_fee_import_amount_household FOREIGN KEY (household_id) REFERENCES households (id),
    CONSTRAINT ck_fee_import_amount_nonnegative CHECK (amount >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE fee_types DROP CHECK ck_fee_types_method;
ALTER TABLE fee_types ADD CONSTRAINT ck_fee_types_method_v2 CHECK (calculation_method IN ('AREA', 'PER_HOUSEHOLD', 'IMPORTED'));

ALTER TABLE billing_submission_items MODIFY fee_rate_id BIGINT NULL;
ALTER TABLE billing_submission_items DROP CHECK ck_submission_item_method;
ALTER TABLE billing_submission_items ADD CONSTRAINT ck_submission_item_method_v2 CHECK (calculation_method IN ('AREA', 'PER_HOUSEHOLD', 'IMPORTED'));
ALTER TABLE billing_submission_items ADD CONSTRAINT ck_submission_item_rate_method CHECK ((calculation_method = 'IMPORTED') = (fee_rate_id IS NULL));

ALTER TABLE invoice_lines MODIFY fee_rate_id BIGINT NULL;
ALTER TABLE invoice_lines DROP CHECK ck_invoice_line_method;
ALTER TABLE invoice_lines ADD CONSTRAINT ck_invoice_line_method_v2 CHECK (calculation_method IN ('AREA', 'PER_HOUSEHOLD', 'IMPORTED'));
ALTER TABLE invoice_lines ADD CONSTRAINT ck_invoice_line_rate_method CHECK ((calculation_method = 'IMPORTED') = (fee_rate_id IS NULL));

INSERT INTO fee_types (code, name, calculation_method) VALUES
    ('ELECTRICITY_FEE', 'Tiền điện', 'IMPORTED'),
    ('WATER_FEE', 'Tiền nước', 'IMPORTED'),
    ('INTERNET_FEE', 'Tiền internet', 'IMPORTED');
