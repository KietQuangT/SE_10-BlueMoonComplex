CREATE TABLE payment_requests (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    household_id BIGINT NOT NULL,
    scope VARCHAR(10) NOT NULL,
    amount DECIMAL(24,0) NOT NULL,
    status VARCHAR(16) NOT NULL,
    created_by BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    closed_at DATETIME(6) NULL,
    pending_household_id BIGINT GENERATED ALWAYS AS (CASE WHEN status='PENDING' THEN household_id ELSE NULL END) STORED,
    UNIQUE KEY uq_payment_request_pending_household (pending_household_id),
    KEY idx_payment_request_household_created (household_id, created_at),
    CONSTRAINT fk_payment_request_household FOREIGN KEY (household_id) REFERENCES households (id),
    CONSTRAINT fk_payment_request_actor FOREIGN KEY (created_by) REFERENCES users (id),
    CONSTRAINT ck_payment_request_scope CHECK (scope IN ('ALL','SINGLE')),
    CONSTRAINT ck_payment_request_amount CHECK (amount > 0),
    CONSTRAINT ck_payment_request_status CHECK (status IN ('PENDING','CANCELLED','EXPIRED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE payment_request_items (
    request_id BIGINT NOT NULL,
    invoice_id BIGINT NOT NULL,
    amount DECIMAL(24,0) NOT NULL,
    PRIMARY KEY (request_id, invoice_id),
    CONSTRAINT fk_payment_request_item_request FOREIGN KEY (request_id) REFERENCES payment_requests (id),
    CONSTRAINT fk_payment_request_item_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id),
    CONSTRAINT ck_payment_request_item_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
