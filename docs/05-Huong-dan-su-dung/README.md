# 05 – Tài Liệu Hướng Dẫn Sử Dụng Hệ Thống (Keigo Portal)

> **Hệ thống:** Keigo Portal – Cổng trung gian Quản lý Bồi thường Bảo hiểm (Hình thức hoàn trả – Reimbursement)  
> **Đối tượng sử dụng:** Quản trị viên hệ thống, Nhân viên danh mục, Nhân viên thẩm định sơ bộ, Chuyên viên thẩm định cao cấp, Chuyên viên CSKH  
> **Phiên bản tài liệu:** `v1.0` (đối chiếu trực tiếp theo giao diện `public/index.html`, `public/js/app.js` và Backend API hiện hành)

---

## 1. Mục lục tài liệu

| STT | Chương / Chủ đề | Nội dung chính | Tệp chi tiết |
| :---: | :--- | :--- | :--- |
| 1 | **Tổng quan, Cài đặt & Đăng nhập** | Kiến trúc giao diện 6 phân hệ, yêu cầu môi trường, khởi chạy cục bộ, tài khoản demo, ma trận phân quyền RBAC và đăng nhập/đăng xuất | [01-tong-quan-cai-dat-va-dang-nhap.md](01-tong-quan-cai-dat-va-dang-nhap.md) |
| 2 | **Hướng dẫn Nghiệp vụ Hồ sơ bồi thường** | Sử dụng *Tổng quan (KPI)*, *Nộp hồ sơ mới*, *Danh sách & Chi tiết hồ sơ*, *Chứng từ & SHA-256*, luồng 3 bước *Tiền kiểm → Gửi DNBH → Ghi nhận kết quả* và *Lịch sử xử lý* | [02-huong-dan-nghiep-vu-ho-so-boi-thuong.md](02-huong-dan-nghiep-vu-ho-so-boi-thuong.md) |
| 3 | **Hướng dẫn Quản lý Danh mục & Cấu hình** | Quản trị *Cơ sở y tế*, *Đơn vị bảo hiểm*, *Hợp đồng*, quy trình Import/Export Excel/CSV; quản lý *Tài khoản*, *Phân quyền vai trò* và *Giám sát thiết bị/phiên đăng nhập* | [03-huong-dan-quan-ly-danh-muc-va-cau-hinh.md](03-huong-dan-quan-ly-danh-muc-va-cau-hinh.md) |
| 4 | **Xử lý sự cố & Câu hỏi thường gặp (FAQ)** | Tra cứu nhanh các mã lỗi `401`, `403`, `400`, lỗi tiền kiểm, cảnh báo trùng SHA-256, lỗi Import và hướng dẫn khắc phục | [04-xu-ly-su-co-va-cau-hoi-thuong-gap.md](04-xu-ly-su-co-va-cau-hoi-thuong-gap.md) |

---

## 2. Lộ trình đọc nhanh theo vai trò công việc

| Vai trò (`MaVaiTro`) | Chương nên đọc ưu tiên | Phân hệ giao diện được phép truy cập |
| :--- | :--- | :--- |
| **Quản trị viên (`ROL001`)** | Toàn bộ Chương 1 → 4 | Đầy đủ 6 tab (*Tổng quan, Hồ sơ, Nộp mới, Lịch sử, Danh mục, Cấu hình*) |
| **Nhân viên danh mục (`ROL002`)** | Chương 1, Chương 2 (mục Nộp hồ sơ), Chương 3 (phần Danh mục) | *Tổng quan, Hồ sơ (xem/sửa), Nộp mới, Lịch sử, Danh mục (toàn quyền Import/CRUD)* |
| **Nhân viên thẩm định sơ bộ (`ROL003`)** & **Chuyên viên thẩm định cao cấp (`ROL004`)** | Chương 1, Chương 2 (trọng tâm), Chương 4 | *Tổng quan, Hồ sơ (toàn quy trình chứng từ/tiền kiểm/gửi & nhận kết quả DNBH), Nộp mới, Lịch sử, Danh mục (chỉ xem)* |
| **Chuyên viên CSKH (`ROL005`)** | Chương 1, Chương 2 (xem/nộp/sửa hồ sơ & tra cứu lịch sử), Chương 4 | *Tổng quan, Hồ sơ (xem/sửa), Nộp mới, Lịch sử, Danh mục (chỉ xem)* |

---

## 3. Tài liệu nghiệp vụ liên quan

- Bộ biểu mẫu nghiệp vụ chuẩn: [03-Bieu-mau-nghiep-vu/README.md](../03-Bieu-mau-nghiep-vu/README.md)
- Tài liệu đặc tả nghiệp vụ hồ sơ bồi thường: [01-tai-lieu-nghiep-vu-ho-so-boi-thuong.md](../01-tai-lieu-nghiep-vu-ho-so-boi-thuong.md)
- Tài liệu lịch sử xử lý, liên thông DNBH & Log API: [02-tai-lieu-lich-su-lien-thong-logapi.md](../02-tai-lieu-lich-su-lien-thong-logapi.md)
