ALTER TABLE payment_receipts
    ADD COLUMN method VARCHAR(8) NOT NULL DEFAULT 'CASH',
    ADD COLUMN payment_request_id BIGINT NULL,
    ADD CONSTRAINT fk_receipt_payment_request FOREIGN KEY (payment_request_id) REFERENCES payment_requests (id),
    ADD CONSTRAINT uq_receipt_request_invoice UNIQUE (payment_request_id, invoice_id),
    ADD CONSTRAINT ck_receipt_method CHECK (method IN ('CASH','QR_SIM')),
    ADD CONSTRAINT ck_receipt_method_request CHECK ((method='QR_SIM') = (payment_request_id IS NOT NULL));

ALTER TABLE payment_requests
    DROP CHECK ck_payment_request_status,
    ADD COLUMN decided_by BIGINT NULL,
    ADD COLUMN reject_reason VARCHAR(255) NULL,
    ADD CONSTRAINT fk_payment_request_decider FOREIGN KEY (decided_by) REFERENCES users (id),
    ADD CONSTRAINT ck_payment_request_status_decision CHECK (status IN ('PENDING','CANCELLED','EXPIRED','CONFIRMED','REJECTED')),
    ADD CONSTRAINT ck_payment_request_decided CHECK ((status IN ('CONFIRMED','REJECTED')) = (decided_by IS NOT NULL)),
    ADD CONSTRAINT ck_payment_request_rejected_reason CHECK ((status='REJECTED') = (reject_reason IS NOT NULL));
