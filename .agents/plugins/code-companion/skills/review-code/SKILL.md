---
name: review-code
description: Quy trình kiểm tra chất lượng code chi tiết khi người dùng yêu cầu review mã nguồn.
---

# Quy trình Review Code

Khi người dùng gửi code hoặc yêu cầu review:
1. **Kiểm tra Logic & Bug**: Tìm các lỗi tiềm ẩn (null pointer, off-by-one, race condition).
2. **Bảo mật**: Kiểm tra các điểm yếu bảo mật (SQL Injection, XSS, rò rỉ secret/token).
3. **Hiệu năng**: Đánh giá độ phức tạp thuật toán và mức tiêu thụ bộ nhớ.
4. **Đề xuất cải tiến**: Đưa ra đoạn code so sánh (Before/After) kèm giải thích lý do cụ thể.

