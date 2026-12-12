CREATE TABLE equipment (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci NOT NULL,
  stopped_at DATETIME(6) NULL,
  -- NULL khi đã ngừng: cho tạo lại cùng tên.
  active_name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci
    GENERATED ALWAYS AS (CASE WHEN stopped_at IS NULL THEN name ELSE NULL END) STORED,
  CONSTRAINT ck_equipment_name CHECK (CHAR_LENGTH(name) BETWEEN 1 AND 100),
  CONSTRAINT uq_equipment_active_name UNIQUE (active_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE equipment_bookings (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  equipment_id BIGINT NOT NULL,
  household_id BIGINT NOT NULL,
  slot_start DATETIME(6) NOT NULL,
  status VARCHAR(20) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  returned_at DATETIME(6) NULL,
  -- NULL khi đã hủy: ca được đặt lại.
  active_slot DATETIME(6)
    GENERATED ALWAYS AS (CASE WHEN status <> 'CANCELLED' THEN slot_start ELSE NULL END) STORED,
  CONSTRAINT fk_booking_equipment FOREIGN KEY (equipment_id) REFERENCES equipment(id),
  CONSTRAINT fk_booking_household FOREIGN KEY (household_id) REFERENCES households(id),
  CONSTRAINT ck_booking_status CHECK (status IN ('BOOKED','CANCELLED','RETURNED')),
  CONSTRAINT ck_booking_returned CHECK ((status='RETURNED' AND returned_at IS NOT NULL) OR (status<>'RETURNED' AND returned_at IS NULL)),
  CONSTRAINT uq_booking_active_slot UNIQUE (equipment_id, active_slot),
  KEY idx_booking_household_slot (household_id, slot_start),
  KEY idx_booking_slot (slot_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
