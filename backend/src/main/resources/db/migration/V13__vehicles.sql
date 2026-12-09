CREATE TABLE vehicles (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    household_id BIGINT NOT NULL,
    vehicle_type VARCHAR(20) NOT NULL,
    plate VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_by BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    stopped_by BIGINT NULL,
    stopped_at DATETIME(6) NULL,
    active_plate VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs
        GENERATED ALWAYS AS (CASE WHEN status = 'ACTIVE' THEN plate ELSE NULL END) STORED,
    CONSTRAINT fk_vehicle_household FOREIGN KEY (household_id) REFERENCES households(id),
    CONSTRAINT fk_vehicle_creator FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT fk_vehicle_stopper FOREIGN KEY (stopped_by) REFERENCES users(id),
    CONSTRAINT ck_vehicle_type CHECK (vehicle_type IN ('MOTORBIKE','CAR')),
    CONSTRAINT ck_vehicle_status CHECK (status IN ('ACTIVE','INACTIVE')),
    CONSTRAINT ck_vehicle_stopped CHECK ((status='ACTIVE' AND stopped_by IS NULL AND stopped_at IS NULL) OR (status='INACTIVE' AND stopped_by IS NOT NULL AND stopped_at IS NOT NULL)),
    CONSTRAINT uq_vehicle_active_plate UNIQUE (active_plate),
    INDEX idx_vehicle_household_status (household_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE fee_types DROP CHECK ck_fee_types_method_v2;
ALTER TABLE fee_types ADD CONSTRAINT ck_fee_types_method_v3 CHECK (calculation_method IN ('AREA','PER_HOUSEHOLD','IMPORTED','PER_VEHICLE'));
ALTER TABLE billing_submission_items DROP CHECK ck_submission_item_method_v2;
ALTER TABLE billing_submission_items ADD CONSTRAINT ck_submission_item_method_v3 CHECK (calculation_method IN ('AREA','PER_HOUSEHOLD','IMPORTED','PER_VEHICLE'));
ALTER TABLE invoice_lines DROP CHECK ck_invoice_line_method_v2;
ALTER TABLE invoice_lines ADD CONSTRAINT ck_invoice_line_method_v3 CHECK (calculation_method IN ('AREA','PER_HOUSEHOLD','IMPORTED','PER_VEHICLE'));
INSERT INTO fee_types (code,name,calculation_method) VALUES
('MOTORBIKE_FEE','Phí gửi xe máy','PER_VEHICLE'),
('CAR_FEE','Phí gửi ô tô','PER_VEHICLE');
