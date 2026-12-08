# Cấu trúc dự án

Cập nhật 07/12/2026 theo `main`.

```text
SE_10-BlueMoonComplex/
├── backend/            Spring Boot, Maven
│   └── src/main/
│       ├── java/vn/edu/se10/bluemoon/
│       │   ├── identity/    tài khoản, đăng nhập, phiên
│       │   ├── residency/   hộ, nhân khẩu, tạm vắng
│       │   ├── billing/     đơn giá, kỳ thu, hóa đơn, đóng góp
│       │   ├── payment/     phiếu thu, số dư có
│       │   ├── reporting/   export XLSX, gói dữ liệu cơ quan
│       │   ├── common/      lỗi, request ID, audit
│       │   ├── config/      security, scheduling
│       │   └── systeminfo/  module mẫu
│       └── resources/db/migration/   V1 đến V11
├── frontend/           React + TypeScript + Vite (src/api, components, screens, state)
├── scripts/            chạy local, backup, diễn tập restore, scheduler
├── tests/              ca kiểm thử, script và báo cáo
├── docs/               tài liệu; diagrams/, sources/, sprint-1/, sprint-2/, ui-wireframe-guide/
├── .github/            CODEOWNERS, PR template, CI
└── compose.yaml        backend + MySQL
```

Package theo tính năng; trong mỗi package là `api` → `application` → `persistence` (xem `ARCHITECTURE.md`). Migration đã merge không được sửa.
