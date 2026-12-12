CREATE TABLE visitors (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  household_id BIGINT NOT NULL,
  created_by BIGINT NOT NULL,
  visitor_name VARCHAR(100) NOT NULL,
  visit_at DATETIME(6) NOT NULL,
  plate VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs NULL,
  created_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_visitor_household FOREIGN KEY (household_id) REFERENCES households(id),
  CONSTRAINT fk_visitor_creator FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT ck_visitor_name CHECK (CHAR_LENGTH(visitor_name) BETWEEN 1 AND 100),
  KEY idx_visitor_household_visit (household_id, visit_at),
  KEY idx_visitor_visit (visit_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
