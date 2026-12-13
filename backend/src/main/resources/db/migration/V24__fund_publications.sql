CREATE TABLE fund_publications (
  fund_id BIGINT NOT NULL,
  month_start DATE NOT NULL,
  published_by BIGINT NOT NULL,
  published_at DATETIME(6) NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_by BIGINT NULL,
  hidden_at DATETIME(6) NULL,
  hidden_reason VARCHAR(255) NULL,
  PRIMARY KEY (fund_id, month_start),
  CONSTRAINT ck_fund_publication_month CHECK (DAYOFMONTH(month_start) = 1),
  CONSTRAINT ck_fund_publication_hidden CHECK (NOT hidden OR (hidden_by IS NOT NULL AND hidden_at IS NOT NULL AND hidden_reason IS NOT NULL)),
  CONSTRAINT fk_publication_fund FOREIGN KEY (fund_id) REFERENCES funds(id),
  CONSTRAINT fk_publication_user FOREIGN KEY (published_by) REFERENCES users(id),
  CONSTRAINT fk_publication_hider FOREIGN KEY (hidden_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
