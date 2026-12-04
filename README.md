# Hệ thống Trung gian Quản lý Bồi thường Bảo hiểm (Backend API)

Nền tảng trung gian kết nối giữa Khách hàng, Affina và các Doanh nghiệp Bảo hiểm (DNBH) theo hình thức thanh toán hoàn trả (Reimbursement).

---

## 1. Cấu trúc thư mục Backend

```text
c:\Users\GMT\Desktop\Test\
├── init_schema.sql                  # Script DDL khởi tạo 15 bảng PostgreSQL & Index
├── seed_data.sql                    # Dữ liệu kiểm thử mẫu (Role, Employee, Insurer, Claim)
├── package.json                     # Quản lý phụ thuộc Node.js
├── .env                             # Cấu hình biến môi trường
├── .env.example                     # Mẫu biến môi trường
├── uploads/                         # Thư mục lưu trữ tệp đính kèm cục bộ
└── src/
    ├── server.js                    # Điểm khởi chạy Express Server
    ├── config/
    │   └── database.js              # Kết nối PostgreSQL Connection Pool
    ├── middlewares/
    │   └── errorHandler.js          # Xử lý lỗi tập trung & 404
    ├── routes/
    │   ├── claimRoutes.js           # API Quản lý hồ sơ bồi thường (UC24, UC25, UC26, UC29)
    │   └── catalogRoutes.js         # API Quản lý danh mục y tế, bảo hiểm, hợp đồng
    └── services/
        ├── claimService.js          # Nghiệp vụ bồi thường & Transaction trạng thái
        ├── documentService.js       # Xử lý tệp & Băm SHA-256 chống trùng hóa đơn
        ├── preValidationService.js  # Động cơ tiền kiểm tra sơ bộ (Pre-validation Engine)
        └── test-validation.js       # Script kiểm thử Pre-validation độc lập
```

---

## 2. Danh sách các API chính đã triển khai

| Phương thức | Đường dẫn API | Mô tả nghiệp vụ | Use Case tương ứng |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Kiểm tra trạng thái máy chủ & kết nối PostgreSQL | - |
| `GET` | `/api/claims` | Tìm kiếm, lọc danh sách hồ sơ bồi thường | UC25 |
| `GET` | `/api/claims/:id` | Lấy chi tiết hồ sơ (Hợp đồng, Y tế, Chi phí, Chứng từ, Lịch sử) | UC26 |
| `POST` | `/api/claims/:id/validate` | Kích hoạt tiền kiểm tra và tự động cập nhật trạng thái | UC27 |
| `POST` | `/api/claims/:id/documents` | Tải lên chứng từ, băm SHA-256 kiểm tra trùng lặp | UC29 |
| `GET` | `/api/catalogs/providers` | Tra cứu danh sách cơ sở y tế (Bệnh viện/Phòng khám) | UC06 |
| `GET` | `/api/catalogs/insurers` | Tra cứu danh sách DNBH đối tác (Bảo Việt, PVI...) | UC10 |
| `GET` | `/api/catalogs/policies` | Tra cứu danh sách hợp đồng bảo hiểm tham chiếu | UC22 |

---

## 3. Hướng dẫn khởi chạy hệ thống

### Bước 1: Khởi tạo Database PostgreSQL (`Insurance_VI`)
```bash
psql -U postgres -d Insurance_VI -f "init_schema_vi.sql"
psql -U postgres -d Insurance_VI -f "seed_data_vi.sql"
# Hoặc di trú toàn bộ dữ liệu thực tế từ DB Insurance sang Insurance_VI:
npm run db:migrate-vi
```

### Bước 2: Cài đặt thư viện phụ thuộc
```bash
npm install
```

### Bước 3: Chạy thử nghiệm Pre-validation Engine
```bash
npm run test:validation
```

### Bước 4: Khởi động máy chủ API
```bash
npm start
```
Máy chủ sẽ lắng nghe tại: `http://localhost:3000`.

