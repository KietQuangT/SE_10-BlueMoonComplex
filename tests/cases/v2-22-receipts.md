# V2-22 — API biên lai để in

Tự động: `backend/src/test/java/vn/edu/se10/bluemoon/payment/ReceiptPrintIT.java` (`-Pintegration verify -Dit.test=ReceiptPrintIT`, MySQL 8.4).

| Ca | Kiểm | Kết quả mong đợi |
|---|---|---|
| QA-01 | Cư dân đọc phiếu tiền mặt của hộ mình | 200, `no-store`, đúng 11 trường, `notice` null |
| QA-02 | Phiếu nộp thừa | `amount`, `appliedAmount`, `creditAmount` đúng ở cả hai route |
| QA-03 | Phiếu `QR_SIM` | `notice` = `MÔ PHỎNG` |
| QA-04 | Kế toán đọc phiếu hai hộ | 200, đúng mã hộ |
| QA-05 | Cư dân đọc phiếu hộ khác (cả phiếu hủy), id không tồn tại | 404 `RECEIPT_NOT_FOUND` |
| QA-06 | Phiếu `VOIDED` | 409 `RECEIPT_VOIDED` |
| QA-07 | Chưa đăng nhập | 401 |
| QA-08 | Sai vai trò, ADMIN, cư dân không có hộ | 403 |
| QA-09 | PII trong response và log | Không có |
| QA-10 | Đọc không đổi dữ liệu | Không thêm audit, phiếu không đổi |

Chưa có ca: trang in và PDF tiếng Việt (V2-23); đăng nhập và session thật; đua hủy với đọc.
