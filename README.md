# Hệ thống Trung gian Quản lý Bồi thường Bảo hiểm Keigo Portal

Nền tảng trung gian kết nối giữa Khách hàng, Affina và các Doanh nghiệp Bảo hiểm (DNBH)

---

## 1. Cấu trúc thư mục Backend

```text
c:\Users\GMT\Desktop\Test\
├── init_schema.sql                  
├── seed_data.sql                    
├── package.json                     
├── .env                             
├── .env.example                   
├── uploads/                        
└── src/
    ├── server.js                    
    ├── config/
    │   └── database.js              
    ├── middlewares/
    │   
    ├── routes/
    │      
    │        
    └── services/

```

---

## 2. Hướng dẫn khởi chạy hệ thống

### Bước 1: Khởi tạo Database PostgreSQL (`Insurance_VI`)
```bash
psql -U postgres -d Insurance_VI -f "init_schema_vi.sql"
psql -U postgres -d Insurance_VI -f "seed_data_vi.sql"
```

### Bước 2: Cài đặt thư viện phụ thuộc
```bash
npm install
```

### Bước 3: Khởi động máy chủ API
```bash
npm start
```

## 3. Địa chỉ
```bash
Địa chỉ : phucphan.okadaa.id.vn
```
