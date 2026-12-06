# Tệp mẫu kiểm thử Import danh mục

Sinh lại bằng lệnh `node scripts/generate_import_test_samples.js` (chạy từ thư mục gốc dự án).

| Tệp | Import tại | Kết quả trên CSDL seed mới (lần đầu) |
|---|---|---|
| `01_providers_valid_upsert.xlsx/.csv` | Danh mục › Cơ sở y tế | Thêm mới 3, cập nhật 2, lỗi 0 |
| `02_providers_mixed_errors.xlsx/.csv` | Danh mục › Cơ sở y tế | Thêm mới 1, lỗi 3 (dòng 3, 4, 5) |
| `03_insurers_valid_upsert.xlsx/.csv` | Danh mục › Đơn vị bảo hiểm | Thêm mới 2, cập nhật 2, lỗi 0 |
| `04_insurers_mixed_errors.xlsx/.csv` | Danh mục › Đơn vị bảo hiểm | Thêm mới 1, lỗi 3 (dòng 3, 4, 5) |
| `05_policies_valid_upsert.xlsx/.csv` | Danh mục › Hợp đồng bảo hiểm | Thêm mới 3, cập nhật 1, lỗi 0 |
| `06_policies_mixed_errors.xlsx/.csv` | Danh mục › Hợp đồng bảo hiểm | Thêm mới 1, lỗi 6 (dòng 3 → 8) |

- `.xlsx` và `.csv` của cùng một kịch bản có nội dung giống nhau, nên chỉ import **một** trong hai. Import tệp thứ hai sẽ biến các dòng "thêm mới" thành "cập nhật".
- `05_policies_valid_upsert.csv` dùng tiêu đề tiếng Anh và dấu phân cách `;`.
- Tệp hợp đồng có cột *Phiên bản đồng thuận*: có giá trị thì khách hàng mới được ghi nhận đồng thuận; để trống thì giữ nguyên đồng thuận của khách hàng cũ, còn khách hàng mới chưa được ghi nhận.
- Chỉ import trên CSDL kiểm thử. Tệp `05` cập nhật POL021/CUS021.

Kịch bản chi tiết: [`../03-ke-hoach-va-kich-ban-kiem-thu.md`](../03-ke-hoach-va-kich-ban-kiem-thu.md), nhóm TC-IMP.
