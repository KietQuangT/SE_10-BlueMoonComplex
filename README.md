# BlueMoon Complex

Ứng dụng quản lý chung cư cho **Ban quản trị (ADMIN)**, **kế toán (ACCOUNTANT)** và **cư dân (RESIDENT)**: hộ và nhân khẩu, thu phí, công nợ, thông báo, phản ánh, quỹ chung cư. Backend Spring Boot + MySQL, frontend React theo vai trò. Email, QR thanh toán, ngân hàng chỉ mô phỏng, không gửi email hay chuyển tiền thật.

**Web online: https://bluemooncomplex.vercel.app**

> Giao diện chạy trên Vercel; backend và cơ sở dữ liệu tự host, nên có lúc trang mở được nhưng chưa đăng nhập được khi máy chủ đang tắt. Không có tài khoản mặc định: tài khoản do Ban quản trị cấp (xem [Tạo ADMIN đầu tiên](#tạo-admin-đầu-tiên)).

## Mục lục

1. [Ảnh chụp giao diện](#ảnh-chụp-giao-diện)
2. [Chức năng](#chức-năng)
3. [Công nghệ và thư viện](#công-nghệ-và-thư-viện)
4. [Cài đặt môi trường](#cài-đặt-môi-trường)
5. [Chạy dự án](#chạy-dự-án)
6. [Tạo ADMIN đầu tiên](#tạo-admin-đầu-tiên)
7. [Xem giao diện không cần backend (chế độ Demo)](#xem-giao-diện-không-cần-backend-chế-độ-demo)
8. [Kiểm thử](#kiểm-thử)
9. [Backup và phục hồi](#backup-và-phục-hồi)
10. [Cấu trúc thư mục và tài liệu](#cấu-trúc-thư-mục-và-tài-liệu)

## Ảnh chụp giao diện

Ảnh dưới chụp ở chế độ Demo với dữ liệu giả (căn A01, cư dân "Mẫu A/B/C"), trừ ảnh đăng nhập chụp từ web online. Các màn của v2 (quỹ, thông báo, phản ánh, khách thăm, mượn dụng cụ, yêu cầu thanh toán QR) cần backend có dữ liệu nên chưa có ảnh ở đây; xem trực tiếp trên web online sau khi đăng nhập.

| Đăng nhập | Ban quản trị: danh sách hộ |
|---|---|
| ![Đăng nhập](docs/screenshots/01-dang-nhap.png) | ![Danh sách hộ gia đình](docs/screenshots/02-ho-gia-dinh.png) |

| Ban quản trị: chi tiết hộ và nhân khẩu | Ban quản trị: duyệt khai báo tạm vắng |
|---|---|
| ![Chi tiết hộ](docs/screenshots/03-chi-tiet-ho.png) | ![Duyệt tạm vắng](docs/screenshots/04-duyet-tam-vang.png) |

| Ban quản trị: chuyển đi và lưu trữ | Kế toán: thu tiền mặt |
|---|---|
| ![Chuyển đi và lưu trữ](docs/screenshots/05-chuyen-di-luu-tru.png) | ![Thu tiền mặt](docs/screenshots/06-thu-tien-mat.png) |

| Cư dân: hóa đơn và lịch sử đóng phí | Cư dân: hộ của tôi |
|---|---|
| ![Hóa đơn cư dân](docs/screenshots/07-hoa-don-cu-dan.png) | ![Hộ của tôi](docs/screenshots/08-ho-cua-toi.png) |

## Chức năng

### v1: hộ, thu phí, báo cáo

- Đăng nhập bằng session cookie; tạo, vô hiệu hóa tài khoản, đổi mật khẩu; phân quyền ADMIN / ACCOUNTANT / RESIDENT; nhật ký nghiệp vụ.
- Quản lý hộ, nhân khẩu, biến động cư trú (chuyển đi, lưu trữ); cư dân khai báo tạm vắng, ban quản trị duyệt hoặc từ chối.
- Đơn giá phí, kỳ thu bắt buộc, đợt đóng góp tự nguyện; ghi nhận thu tiền mặt, công nợ, hóa đơn và lịch sử thu của hộ.
- Báo cáo tài chính và cư trú (XLSX); gói dữ liệu cư trú cho cơ quan, cần quản trị viên thứ hai phê duyệt trước khi bàn giao.
- Sao lưu định kỳ và diễn tập phục hồi vào cơ sở dữ liệu riêng.

### v2: phí mở rộng, thông báo, quỹ

- Phí theo phương tiện của hộ; import số điện, nước, internet từ file; loại phí do kế toán tự tạo và chọn hộ chịu phí theo kỳ.
- Yêu cầu thanh toán bằng QR mô phỏng, kế toán xác nhận hoặc từ chối, gạch nợ; biên lai in được.
- Thông báo chung, khẩn, theo hộ; nhắc nợ tự động.
- Phản ánh kèm tối đa 3 ảnh, theo dõi tiến độ và người phụ trách.
- Đăng ký khách thăm; đặt, hủy, trả dụng cụ.
- Sổ thu chi quỹ: kế toán ghi, ADMIN duyệt; công khai quỹ theo tháng cho cư dân.

Ngoài phạm vi: đăng nhập VNeID, tích hợp ngân hàng hoặc push thật. Trạng thái nghiệm thu và phần còn thiếu: [docs/VALIDATION.md](docs/VALIDATION.md). Phạm vi chi tiết: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md).

## Công nghệ và thư viện

| Phần | Công nghệ |
|---|---|
| Backend | Java 21, Spring Boot 4.0.9, Maven (wrapper có sẵn) |
| Cơ sở dữ liệu | MySQL 8.4, Flyway (migration `V1`…`V25`), session lưu trong MySQL (Spring Session JDBC) |
| Frontend | React 19, TypeScript 5.7, Vite 6, React Router 7 |
| Chạy local | Docker Compose (MySQL + backend) |
| CI/CD | GitHub Actions; frontend triển khai lên Vercel |

Thư viện cài tự động, không cần cài tay:

- **Backend** (`backend/pom.xml`, Maven tải khi build): `spring-boot-starter-webmvc`, `-validation`, `-security`, `-data-jpa`, `-session-jdbc`, `-flyway` + `flyway-mysql`, `-actuator`, `mysql-connector-j`, `poi-ooxml` 5.4.0 (xuất XLSX). Kiểm thử: `spring-boot-starter-webmvc-test`, `spring-security-test`.
- **Frontend** (`frontend/package.json`, `npm ci` tải): `react`, `react-dom`, `react-router-dom`, `qrcode`. Dev và kiểm thử: `vite`, `typescript`, `vitest`, `@testing-library/*`, `jsdom`.

## Cài đặt môi trường

Cần cài sẵn các công cụ sau; thư viện của dự án (bảng trên) được tải ở bước [Chạy dự án](#chạy-dự-án).

| Công cụ | Phiên bản | macOS (Homebrew) | Ubuntu / Debian |
|---|---|---|---|
| Docker + Compose | bản mới | `brew install --cask docker` | [docs.docker.com/engine/install](https://docs.docker.com/engine/install/) |
| JDK | **21** (JDK 25 bị từ chối) | `brew install openjdk@21` | `sudo apt install openjdk-21-jdk` |
| Node.js + npm | 22 (bản CI dùng) | `brew install node@22` | [nodejs.org](https://nodejs.org/) hoặc `nvm install 22` |
| `curl`, `lsof`, Bash | bất kỳ | có sẵn | `sudo apt install curl lsof` |

Ghi chú:

- Không cần cài Maven; dùng `./mvnw` trong `backend/`. Máy có nhiều JDK thì trỏ `JAVA_HOME` về JDK 21 trước khi chạy Maven (macOS: `export JAVA_HOME="$(/usr/libexec/java_home -v 21)"`).
- Windows: dùng WSL2 hoặc Git Bash cho các script `.sh`; dùng `mvnw.cmd` thay `./mvnw`.
- Kiểm tra: `docker compose version`, `java -version` (phải 21), `node -v`.

Cấu hình môi trường, từ thư mục gốc:

```bash
cp .env.example .env
```

Sửa các mật khẩu `MYSQL_*` trong `.env`; không commit file này. Cổng mặc định: MySQL 3306, backend 8080, frontend 5173.

## Chạy dự án

### Cách nhanh: một script

```bash
./scripts/dev-all.sh
```

Script build và chạy MySQL + backend bằng Compose, chờ health tối đa 2 phút, cài dependency frontend nếu thiếu rồi chạy Vite tại http://localhost:5173. Ctrl+C dừng frontend; `docker compose stop` dừng backend và MySQL mà giữ dữ liệu. Nếu cổng 3306, 8080 hoặc 5173 bị chiếm, chạy `./scripts/free-dev-ports.sh` (hỏi trước khi dừng từng mục) rồi chạy lại.

### Cách thủ công

1. MySQL và backend:

   ```bash
   docker compose up --build -d
   curl -fsS http://localhost:8080/actuator/health
   ```

2. Frontend (terminal khác):

   ```bash
   cd frontend
   npm ci          # cài dependency theo package-lock.json
   npm run dev     # http://localhost:5173, proxy /api tới backend 8080
   ```

   Build bản chạy thật: `npm run build` (chạy `tsc` rồi Vite, ra `frontend/dist/`).

3. Chạy backend từ máy host hoặc IDE thay cho container: `docker compose up -d db`, đặt `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` theo `.env`, rồi:

   ```bash
   cd backend
   ./mvnw -B -ntp verify
   ./mvnw spring-boot:run
   ```

   Maven và IDE không tự đọc `.env`.

4. Cơ sở dữ liệu mới chưa có tài khoản nào: tạo ADMIN đầu tiên ở mục dưới.

### Mật khẩu tạm trong email mô phỏng

Khi ADMIN tạo tài khoản, mật khẩu đăng nhập lần đầu nằm trong "email" mô phỏng. Với MySQL của Compose đang chạy:

```bash
./scripts/mock-email.sh <username>
./scripts/mock-email.sh --all      # mọi tài khoản còn mật khẩu tạm
```

Đầu ra có mật khẩu: chỉ chạy ở terminal riêng, không lưu hay chia sẻ log. Sau khi người dùng đổi mật khẩu, thư này không còn.

### Dữ liệu demo

Sau khi có tài khoản `ADMIN` và `ACCOUNTANT` đã đổi mật khẩu tạm:

```bash
node scripts/seed-demo.mjs                       # API local mặc định
node scripts/seed-demo.mjs http://127.0.0.1:8080
```

Script chỉ gọi API ở `localhost` hoặc `127.0.0.1`, hỏi mật khẩu không hiển thị, tạo hộ và nhân khẩu `DEMO-` giả. Nếu đã có hộ `DEMO-`, hộ `ACTIVE` khác hoặc kỳ thu tháng này chưa hủy, script dừng mà không ghi gì.

## Tạo ADMIN đầu tiên

Hệ thống không có tài khoản mặc định. Profile `bootstrap` tạo ADMIN đầu tiên qua terminal tương tác.

1. Bật MySQL: `docker compose up -d db` (hoặc `docker compose up --build -d`).
2. Đặt biến kết nối trong terminal. Nhập mật khẩu không echo để khỏi lưu vào lịch sử shell:

   ```bash
   export DB_HOST=127.0.0.1 DB_PORT=3306 DB_NAME=bluemoon DB_USER=bluemoon
   printf 'DB_PASSWORD: '; read -rs DB_PASSWORD; printf '\n'; export DB_PASSWORD
   ```

   Windows PowerShell: dùng `$env:DB_HOST="127.0.0.1"` … và `Get-Credential` để nhập mật khẩu có che.

3. Đóng gói và chạy:

   ```bash
   cd backend
   ./mvnw -B -ntp package
   java -jar target/bluemoon-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=bootstrap
   ```

4. Nhập lần lượt tên đăng nhập, họ tên, email, mật khẩu, nhập lại mật khẩu.

Quy tắc: tên đăng nhập 3–100 ký tự `A-Za-z0-9._-`; mật khẩu tối thiểu 8 ký tự và tối đa 72 byte UTF-8; email chuẩn hóa chữ thường, tối đa 254 ký tự. Nếu đã có bất kỳ tài khoản ADMIN nào (kể cả đã vô hiệu), lệnh in `Đã có ADMIN, bỏ qua.` và không tạo thêm.

Lệnh bắt buộc chạy trong terminal tương tác (`System.console()`); chạy qua pipe hoặc CI sẽ dừng với `Cần terminal tương tác.`. Không đưa mật khẩu vào script, log hay lịch sử shell.

## Xem giao diện không cần backend (chế độ Demo)

Muốn xem nhanh giao diện v1 với dữ liệu giả, không cần Docker hay MySQL:

```bash
cd frontend
npm ci
VITE_SHOW_DEV_TOOLS=true npm run dev
```

Mở http://localhost:5173/login, chọn tab "Demo" rồi bấm vai trò (Ban quản trị, Kế toán, Cư dân). Chế độ này chỉ có ở bản dev, kèm nhãn nội bộ của nhóm; thao tác chỉ đổi trạng thái trong trình duyệt. Các màn v2 (quỹ, phản ánh, khách thăm, dụng cụ, yêu cầu thanh toán, thông báo) cần backend thật.

## Kiểm thử

```bash
cd backend
./mvnw -B -ntp verify                       # test đơn vị
# MySQL test riêng đang chạy; export DB_* trước khi chạy:
./mvnw -B -ntp -Pintegration verify         # test tích hợp

cd ../frontend
npm test && npm run build                   # Vitest + kiểm kiểu + build
```

Test backup: `bash tests/backup/run_all_tests.sh`. Test script email: `bash tests/scripts/test-mock-email.sh`. Hướng dẫn ca thủ công và báo cáo: [tests/README.md](tests/README.md). Không dùng dữ liệu cư dân thật để kiểm thử. CI chạy trong `.github/workflows/` (`backend.yml`, `frontend.yml`).

## Backup và phục hồi

| Công cụ | Dùng khi |
|---|---|
| `scripts/backup.conf.example` | Sao chép ra ngoài repo, đặt quyền truy cập, trỏ tới ổ ngoài mã hóa |
| `scripts/backup.sh` | Backup ban đầu hoặc thủ công |
| `scripts/backup-dispatch.sh` | Dispatcher cho scheduler: lịch 02:00 và chạy bù |
| `scripts/scheduler/` | Service/timer systemd (Linux) gọi dispatcher mỗi phút |
| `scripts/restore-rehearsal.sh` | Diễn tập phục hồi vào schema thử nghiệm riêng; không dùng DB nguồn làm đích |

Giữ 7 bản backup thành công; volume Docker không thay thế backup. Hướng dẫn đầy đủ: [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md). Bằng chứng chạy trên host Linux và MySQL thật còn thiếu, xem [docs/VALIDATION.md](docs/VALIDATION.md).

## Cấu trúc thư mục và tài liệu

```text
backend/    Spring Boot: identity, residency, billing, payment, notification,
            feedback, visitor, equipment, fund, reporting (api → application → persistence)
frontend/   React + TypeScript + Vite (src/api, components, screens, state)
scripts/    chạy local, backup, restore, auto-deploy
tests/      ca kiểm thử, script, báo cáo, đo hiệu năng
docs/       tài liệu dự án
compose.yaml   MySQL + backend cho máy local
```

| Tài liệu | Nội dung |
|---|---|
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md), [docs/SRS.md](docs/SRS.md) | Yêu cầu và phạm vi |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/STRUCTURE.md](docs/STRUCTURE.md) | Kiến trúc và cấu trúc mã |
| [docs/diagrams/](docs/diagrams/) | Sơ đồ lớp, trình tự, triển khai |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Quyết định đã chốt |
| [docs/sprint-1/TASKS.md](docs/sprint-1/TASKS.md), [docs/sprint-2/TASKS.md](docs/sprint-2/TASKS.md) | Checklist và trạng thái từng task |
| [docs/VALIDATION.md](docs/VALIDATION.md) | Bằng chứng nghiệm thu |
| [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) | Cách đóng góp |

Mỗi thành viên làm trên nhánh riêng và mở PR vào `main`; `main` được bảo vệ.
