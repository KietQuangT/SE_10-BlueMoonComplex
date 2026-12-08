# Sơ đồ Hoạt động UML (Activity Diagrams) — BlueMoon Complex (Sprint 1)

Tài liệu đặc tả các luồng nghiệp vụ trọng tâm của hệ thống **BlueMoon Complex (SE_10)** dưới dạng **UML Activity Diagram** (Mermaid `flowchart TD` với phân làn trách nhiệm / swimlanes), bám sát `docs/BRD.md`, `docs/SRS.md`, `docs/DECISIONS.md` (`D01`–`D29`) và `docs/BACKUP_RESTORE.md`.

## Danh mục sơ đồ

| Mã | Tên sơ đồ | Phân hệ / Tham chiếu | Tác nhân tham gia |
| :--- | :--- | :--- | :--- |
| **AD-01** | Xác thực, chống brute-force và đổi mật khẩu bắt buộc | `identity` (`D17`–`D19`, `D22`–`D23`) | Người dùng, Security Filter Chain, AuthService, CSDL |
| **AD-02** | Quản lý hộ khẩu, nhân khẩu và ghi nhận chuyển đi | `residency` (`D20`–`D21`, `D24`) | ADMIN, HouseholdService, ResidentService, CSDL |
| **AD-03** | Khai báo tạm vắng, phê duyệt và xác nhận trở về | `residency` (`D24`) | Cư dân, ADMIN, DeclarationService, CSDL |
| **AD-04** | Thiết lập đơn giá, lập kỳ thu và đóng góp tự nguyện | `billing` (`D25`–`D26`) | Kế toán, ADMIN, BillingPeriodService, CSDL |
| **AD-05** | Thu tiền mặt, phân bổ số dư có và hủy/đảo biên lai | `payment` (`D27`–`D28`) | Kế toán, PaymentService, CSDL |
| **AD-06** | Xuất báo cáo XLSX và gói dữ liệu cơ quan (S12) | `reporting` (`D13`, `D29`) | Kế toán, ADMIN tạo gói, ADMIN duyệt, Scheduler |
| **AD-07** | Sao lưu định kỳ và diễn tập phục hồi thảm họa (S13) | `ops/backup` (`S13 Q1`–`Q5`) | Systemd Timer, Ops Script, MySQL, Cleanup Runner |

---

## AD-01: Xác thực, chống brute-force và đổi mật khẩu bắt buộc

Mô tả luồng từ lúc người dùng đăng nhập (`POST /api/v1/auth/login`), cơ chế khóa leo thang (`1/5/10/15/30/60/+60` phút, miễn trừ `ADMIN`), bắt buộc đổi mật khẩu lần đầu qua `MustChangePasswordFilter`, đến thu hồi toàn bộ `SPRING_SESSION` khi đổi mật khẩu (`D17`–`D19`, `D23`).

```mermaid
flowchart TD
    subgraph User["Người dùng (Web SPA)"]
        U1(["Bắt đầu: Mở trang đăng nhập"])
        U2["Lấy CSRF token và gửi thông tin đăng nhập"]
        U3["Xem thông báo lỗi hoặc thời gian chờ mở khóa"]
        U4["Nhập mật khẩu cũ và mật khẩu mới"]
        U5(["Truy cập dashboard theo vai trò"])
    end

    subgraph Security["Security Filter Chain & AuthService"]
        S1{"Tài khoản tồn tại và đang active?"}
        S2{"Tài khoản khác ADMIN đang bị lock tạm?"}
        S3{"Mật khẩu khớp BCrypt?"}
        S4["Tăng bộ đếm sai và tính thời gian khóa leo thang"]
        S5["Reset bộ đếm sai, xoay Session ID và gắn SecurityContext"]
        S6{"MustChangePasswordFilter: cờ mustChangePassword = true?"}
        S7{"Mật khẩu mới >= 8 ký tự và <= 72 UTF-8 bytes?"}
        S8["Cập nhật hash BCrypt mới, tắt cờ mustChangePassword"]
    end

    subgraph DB["CSDL MySQL & AuditService"]
        D1["Ghi audit_log thất bại và lưu locked_until"]
        D2["Lưu SPRING_SESSION mới và ghi audit_log đăng nhập"]
        D3["Xóa toàn bộ SPRING_SESSION của user và ghi audit_log"]
    end

    U1 --> U2 --> S1
    S1 -- "Không" --> D1 --> U3
    S1 -- "Có" --> S2
    S2 -- "Đang bị khóa" --> U3
    S2 -- "Không bị khóa" --> S3
    S3 -- "Sai mật khẩu" --> S4 --> D1
    S3 -- "Đúng mật khẩu" --> S5 --> D2 --> S6
    S6 -- "Không" --> U5
    S6 -- "Có (chặn API khác ngoài change-password)" --> U4 --> S7
    S7 -- "Không hợp lệ" --> U4
    S7 -- "Hợp lệ" --> S8 --> D3 --> U2
```

---

## AD-02: Quản lý hộ khẩu, nhân khẩu và ghi nhận chuyển đi

Mô tả việc ADMIN tạo hộ, thêm và sửa nhân khẩu, ghi nhận chuyển đi. Chuyển đi chỉ tự hủy đơn tạm vắng đang `PENDING`. Hệ thống không có khái niệm chủ hộ (`D21`); `relationshipToHead` chỉ là thông tin mô tả.

```mermaid
flowchart TD
    subgraph Leader["Ban quản trị (ADMIN)"]
        L1(["Bắt đầu thao tác nhân khẩu học"])
        L2{"Chọn nghiệp vụ"}
        L3["Nhập thông tin căn hộ, diện tích và mã hộ"]
        L4["Nhập thông tin nhân khẩu và quan hệ với chủ hộ"]
        L5["Chọn nhân khẩu và xác nhận chuyển đi hoặc sửa thông tin"]
        L6(["Nhận kết quả cập nhật"])
    end

    subgraph Service["HouseholdService & ResidentService"]
        R1{"Mã căn hộ hợp lệ và chưa trùng?"}
        R2{"Hộ ACTIVE và số giấy tờ không trùng?"}
        R3["Lưu hộ khẩu mới với trạng thái ACTIVE"]
        R4["Lưu nhân khẩu vào hộ khẩu"]
        R5{"Thao tác là chuyển đi (move-out)?"}
        R6["Đánh dấu nhân khẩu đã chuyển đi và cập nhật lịch sử cư trú"]
        R7["Tự động hủy đơn tạm vắng đang PENDING của nhân khẩu"]
    end

    subgraph DB["CSDL MySQL & AuditService"]
        DB1["Ghi households, residency_changes và audit_log"]
        DB2["Ghi residents, residency_changes và audit_log"]
        DB3["Cập nhật residents và hủy declaration, ghi audit_log"]
    end

    L1 --> L2
    L2 -- "Tạo hộ khẩu" --> L3 --> R1
    R1 -- "Không hợp lệ" --> L3
    R1 -- "Hợp lệ" --> R3 --> DB1 --> L6
    L2 -- "Thêm nhân khẩu" --> L4 --> R2
    R2 -- "Không hợp lệ" --> L4
    R2 -- "Hợp lệ" --> R4 --> DB2 --> L6
    L2 -- "Chuyển đi / Cập nhật" --> L5 --> R5
    R5 -- "Cập nhật thường" --> DB2
    R5 -- "Chuyển đi" --> R6 --> R7 --> DB3 --> L6
```

---

## AD-03: Khai báo tạm vắng, phê duyệt và xác nhận trở về

Mô tả vòng đời khai báo tạm vắng: cư dân tạo và tự hủy khi còn `PENDING`; ADMIN duyệt, từ chối và xác nhận trở về (`POST /api/v1/residents/{id}/return`) (`D24`).

```mermaid
flowchart TD
    subgraph Resident["Cư dân (RESIDENT)"]
        C1(["Bắt đầu khai báo tạm vắng"])
        C2["Gửi đơn khai báo gồm thời gian và lý do"]
        C3{"Cư dân hủy đơn khi còn PENDING?"}
        C4(["Kết thúc luồng khai báo"])
    end

    subgraph Leader["Ban quản trị (ADMIN)"]
        T1["Xem danh sách đơn chờ duyệt"]
        T2{"Quyết định duyệt đơn?"}
        T3["Nhập lý do từ chối"]
        T4["Xác nhận nhân khẩu đã trở về địa phương"]
    end

    subgraph System["DeclarationService & MySQL + AuditService"]
        SY1{"Nhân khẩu thuộc hộ của cư dân và đang cư trú?"}
        SY2["Tạo đơn trạng thái PENDING và ghi audit_log"]
        SY3["Chuyển đơn sang CANCELLED và ghi audit_log"]
        SY4["Chuyển đơn sang APPROVED và cập nhật trạng thái tạm vắng"]
        SY5["Chuyển đơn sang REJECTED kèm lý do và ghi audit_log"]
        SY6["Kết thúc đợt tạm vắng, khôi phục trạng thái cư trú và ghi audit_log"]
    end

    C1 --> C2 --> SY1
    SY1 -- "Không hợp lệ" --> C2
    SY1 -- "Hợp lệ" --> SY2 --> C3
    C3 -- "Có hủy" --> SY3 --> C4
    C3 -- "Không hủy" --> T1 --> T2
    T2 -- "Từ chối" --> T3 --> SY5 --> C4
    T2 -- "Phê duyệt" --> SY4 --> T4 --> SY6 --> C4
```

---

## AD-04: Thiết lập đơn giá, lập kỳ thu và đóng góp tự nguyện

Mô tả đơn giá (`AREA` hoặc `PER_HOUSEHOLD`, làm tròn `HALF_UP`), vòng đời kỳ thu `DRAFT → PENDING_APPROVAL → ISSUED` (trả lại hoặc rút trình về `DRAFT`), hủy kỳ, và đóng góp tự nguyện (`D25`, `D26`).

```mermaid
flowchart TD
    subgraph Accountant["Kế toán (ACCOUNTANT)"]
        K1(["Bắt đầu nghiệp vụ thu phí"])
        K2["Thiết lập đơn giá"]
        K3["Tạo kỳ thu DRAFT và xem trước"]
        K4["Trình duyệt (PENDING_APPROVAL)"]
        K5["Rút trình hoặc sửa lại bản nháp"]
        K8["Ghi hoặc hủy khoản đóng góp"]
    end

    subgraph Admin["Ban quản trị (ADMIN)"]
        A1["Kiểm tra danh sách hộ và tổng tiền"]
        A2{"Phát hành hay trả lại?"}
        A3["Trả lại kèm lý do"]
        A4["Phát hành kỳ thu"]
        A5{"Hủy kỳ khi chưa từng có khoản thu?"}
        A6["Tạo, công bố, đóng đợt đóng góp"]
    end

    subgraph System["BillingPeriodService"]
        B2["Tính tiền theo AREA hoặc PER_HOUSEHOLD, làm tròn HALF_UP"]
        B3["Lưu revision vào billing_submission_items"]
        B4["Sinh invoices và invoice_lines trạng thái ISSUED"]
        B7["Hủy kỳ và hóa đơn của kỳ, giữ lịch sử"]
        B6(["Kết thúc"])
    end

    K1 --> K2 --> K3 --> B2 --> K4 --> B3 --> A1 --> A2
    A2 -- "Trả lại" --> A3 --> K5 --> K4
    A2 -- "Phát hành" --> A4 --> B4 --> A5
    A5 -- "Không hủy" --> B6
    A5 -- "Hủy, bắt buộc lý do" --> B7 --> B6
    A6 --> K8 --> B6
```

---

## AD-05: Thu tiền mặt, phân bổ số dư có và hủy/đảo biên lai

Mô tả giao dịch `READ_COMMITTED` có `Idempotency-Key`. Mỗi phiếu thu gắn đúng một hóa đơn; phần vượt nợ thành số dư có của hộ. Kế toán chủ động phân bổ số dư có (nguồn lấy theo FIFO), hủy phiếu thu hoặc đảo phân bổ (`D27`).

```mermaid
flowchart TD
    subgraph Accountant["Kế toán (ACCOUNTANT)"]
        P1(["Bắt đầu thu tiền hoặc xử lý số dư"])
        P2["Chọn một hóa đơn, nhập số tiền và ngày thu"]
        P3["Chọn phân bổ số dư, hủy phiếu thu hoặc đảo phân bổ"]
        P4(["Nhận kết quả và số nợ mới"])
    end

    subgraph Payment["PaymentService (Isolation.READ_COMMITTED)"]
        S1{"Idempotency-Key đã dùng?"}
        S2{"Nội dung trùng lần trước?"}
        S3["Trả lại kết quả đã lưu"]
        S4["Khóa kỳ thu rồi khóa hộ"]
        S5["Tách số tiền thành phần áp dụng và phần dư"]
        S9["Kiểm tra điều kiện phân bổ, hủy hoặc đảo"]
    end

    subgraph DB["CSDL MySQL & AuditService"]
        DB1["Lưu payment_receipts, tăng receipt_count, ghi audit"]
        DB2["Lưu phân bổ hoặc trạng thái hủy/đảo, ghi audit"]
    end

    P1 --> P2 --> S1
    S1 -- "Có" --> S2
    S2 -- "Trùng" --> S3 --> P4
    S2 -- "Khác (409)" --> P2
    S1 -- "Chưa" --> S4 --> S5 --> DB1 --> P4
    P1 --> P3 --> S9 --> DB2 --> P4
```

---

## AD-06: Xuất báo cáo XLSX và gói dữ liệu cơ quan (S12)

Mô tả: (a) ba báo cáo XLSX, giới hạn `50.000` dòng (báo cáo cư trú chỉ ADMIN); (b) gói dữ liệu cơ quan: ADMIN tạo, ADMIN **khác** duyệt, tải file XLSX tối đa 7 ngày, xóa nội dung sau 30 ngày kể từ khi tạo (`D13`, `D29`).

```mermaid
flowchart TD
    subgraph Reporter["Kế toán / ADMIN"]
        Q1(["Yêu cầu báo cáo"])
        Q2["Tải báo cáo XLSX"]
    end

    subgraph Creator["ADMIN tạo gói"]
        C1["Tạo gói cho các hộ ACTIVE được chọn"]
        C2["Tải content.xlsx và ghi nhận bàn giao"]
    end

    subgraph Approver["ADMIN khác người tạo"]
        A1{"Duyệt gói DRAFT?"}
        A3["Từ chối"]
    end

    subgraph System["Reporting & AgencyPackageRetentionScheduler"]
        R1{"Số dòng <= 50.000?"}
        R2["Trả file .xlsx"]
        R7["Báo lỗi vượt giới hạn"]
        R3["Sinh XLSX, tính SHA-256, lưu trạng thái DRAFT"]
        R4["Chuyển APPROVED, hạn tải tối đa 7 ngày"]
        R5["Job mỗi 60 giây kiểm tra hạn"]
        R6["Xóa nội dung sau 30 ngày, giữ metadata và audit"]
    end

    Q1 --> Q2 --> R1
    R1 -- "Đạt" --> R2
    R1 -- "Vượt" --> R7
    C1 --> R3 --> A1
    A1 -- "Từ chối" --> A3
    A1 -- "Duyệt" --> R4 --> C2
    R3 --> R5 --> R6
```

---

## AD-07: Sao lưu định kỳ và diễn tập phục hồi thảm họa (S13)

Mô tả quy trình sao lưu lúc 02:00 `Asia/Ho_Chi_Minh` (`backup-dispatch.sh` + `backup.sh`, loại trừ `SPRING_SESSION*`, giữ 7 bản, tạo SHA-256 + `COMPLETED`) và quy trình diễn tập phục hồi sang CSDL tách biệt `bluemoon_restore_s13_*` kèm dọn dẹp gói quá hạn bằng profile `restore-cleanup` (`docs/BACKUP_RESTORE.md`).

```mermaid
flowchart TD
    subgraph Scheduler["Systemd Timer & Dispatcher"]
        T1(["Kích hoạt 02:00 Asia/Ho_Chi_Minh hoặc catch-up >24h"])
        T2["Gọi backup.sh đọc cấu hình backup.conf"]
    end

    subgraph Backup["Backup Script & Storage"]
        B1["Dump MySQL ngoại trừ SPRING_SESSION và SPRING_SESSION_ATTRIBUTES"]
        B2["Tạo tệp .sql.gz, checksum SHA-256 và marker COMPLETED"]
        B3["Xoay vòng giữ lại tối đa 7 bản sao lưu gần nhất"]
    end

    subgraph Rehearsal["Restore Rehearsal & RestoreRetentionCleanupRunner"]
        H1(["Chạy restore-rehearsal.sh kiểm chứng bản sao lưu"])
        H2{"Xác nhận SHA-256, marker và DB đích khác DB nguồn?"}
        H3["Tạo DB tạm bluemoon_restore_s13_* và nạp dữ liệu dump"]
        H4["Chạy Flyway V1 tạo lại bảng SPRING_SESSION rỗng"]
        H5["Kích hoạt Spring profile restore-cleanup dọn gói S12 quá hạn"]
        H6(["Xuất JSON bằng chứng Q5 và giữ hoặc xóa DB diễn tập"])
    end

    T1 --> T2 --> B1 --> B2 --> B3
    B3 --> H1 --> H2
    H2 -- "Sai lệch hoặc trùng DB nguồn (Fail)" --> H1
    H2 -- "An toàn" --> H3 --> H4 --> H5 --> H6
```
