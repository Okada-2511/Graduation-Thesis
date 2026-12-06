# Chương 3 – Hướng Dẫn Quản Lý Danh Mục & Cấu Hình Hệ Thống

Chương này hướng dẫn sử dụng 2 phân hệ thuộc nhóm **Hệ thống** trên thanh Sidebar: **Danh mục** và **Cấu hình**.

---

## 3.1. Tab Danh mục (Cơ sở y tế, Đơn vị bảo hiểm & Hợp đồng)

> **Phân quyền truy cập:**
> - Xem, tìm kiếm, lọc và Export danh sách: `CATALOGS ≥ VIEW` (tất cả 5 vai trò mặc định).
> - Thêm mới, chỉnh sửa, tải tệp mẫu và Import hàng loạt: `CATALOGS = FULL` (**Quản trị viên `ROL001`** và **Nhân viên danh mục `ROL002`**).

Tab **Danh mục** chia thành 3 sub-tab:

### A. Danh mục Cơ sở y tế & Bệnh viện bảo lãnh (`subtab-providers`)

1. **Tra cứu & Lọc:** Tìm kiếm theo tên/địa chỉ/mã CSYT, lọc theo nhóm **Thuộc mạng lưới bảo lãnh viện phí** (`Có` / `Không`) và **Trạng thái** (`ACTIVE` / `INACTIVE`).
2. **Thêm mới / Chỉnh sửa:** Nhấn **+ Thêm cơ sở y tế** (hoặc nút **Sửa** trên dòng tương ứng) để mở hộp thoại nhập: *Tên cơ sở y tế*, *Loại hình*, *Địa chỉ*, *Số điện thoại*, chọn *Thuộc mạng lưới bảo lãnh* và *Trạng thái*, sau đó nhấn **Lưu**.

### B. Danh mục Đơn vị bảo hiểm đối tác (`subtab-insurers`)

1. **Tra cứu & Lọc:** Tìm kiếm theo mã đối tác (`BAOVIET`, `PVI`...), tên DNBH và lọc theo trạng thái (`ACTIVE` / `INACTIVE`).
2. **Thêm mới / Chỉnh sửa:** Nhấn **+ Thêm đơn vị bảo hiểm** (hoặc nút **Sửa**) để khai báo: *Mã đối tác* (duy nhất, viết hoa không dấu), *Tên doanh nghiệp bảo hiểm*, *Đường dẫn API*, *Phiên bản API*, *Loại xác thực* (`API_KEY` / `OAUTH2` / `MTLS`), *Email hỗ trợ* và *Trạng thái*.

### C. Danh mục Hợp đồng bảo hiểm (`subtab-policies`)

1. **Tra cứu & Lọc:** Tìm kiếm theo số hợp đồng, số HĐ tại DNBH, tên khách hàng hoặc CCCD; lọc theo trạng thái hợp đồng (`EFFECTIVE`, `SUSPENDED`, `EXPIRED`, `CANCELLED`).
2. **Thêm mới / Chỉnh sửa:** Nhấn **+ Thêm hợp đồng** (hoặc nút **Sửa**), chọn **Doanh nghiệp bảo hiểm**, chọn hoặc khai báo thông tin **Khách hàng**, nhập **Số hợp đồng nội bộ**, **Số HĐ tại DNBH**, **Ngày bắt đầu**, **Ngày kết thúc** và **Trạng thái hiệu lực**.

> **Lưu ý nghiệp vụ:** Chỉ các hợp đồng ở trạng thái **`EFFECTIVE`** và có ngày khám nằm trong khoảng `Ngày bắt đầu → Ngày kết thúc` mới vượt qua bước Tiền kiểm (Pre-validation) khi giải quyết bồi thường.

### D. Quy trình Import & Export hàng loạt (Excel `.xlsx` / CSV `.csv`)

Cả 3 danh mục đều dùng chung quy trình Import chuẩn:

1. **Bước 1 – Tải tệp mẫu (Template):** Tại sub-tab tương ứng, nhấn nút **Import** để mở hộp thoại *Import danh mục*, sau đó chọn **Tải tệp mẫu Excel (`.xlsx`)** hoặc **CSV (`.csv`)** để đảm bảo đúng tiêu đề cột (chi tiết quy chuẩn từng cột xem [BM06](../03-Bieu-mau-nghiep-vu/BM06-quy-chuan-bieu-mau-import-danh-muc.md)).
2. **Bước 2 – Điền dữ liệu:** Nhập dữ liệu mới hoặc điền mã/số hợp đồng cũ nếu muốn cập nhật (**Upsert**). Dung lượng tệp tối đa **10 MB**.
   - *Riêng với Import Hợp đồng:* Nếu muốn ghi nhận đồng thuận NĐ 13/2023 cho khách hàng, điền cột *Phiên bản đồng thuận* (ví dụ `v1.0`). Nếu bỏ trống, hệ thống giữ nguyên trạng thái đồng thuận hiện có của khách hàng cũ.
3. **Bước 3 – Tải tệp lên & Đọc báo cáo:** Chọn tệp và nhấn **Bắt đầu Import**. Hệ thống xử lý an toàn theo cơ chế cô lập lỗi từng dòng (`SAVEPOINT`) và hiển thị báo cáo:
   - Số dòng **Thêm mới**, số dòng **Cập nhật**, và số dòng **Lỗi**.
   - Nếu có lỗi, bảng chi tiết sẽ chỉ rõ **Số dòng trong tệp** và **Nguyên nhân lỗi** để người dùng sửa lại riêng các dòng lỗi rồi nạp lại.
4. **Export danh sách:** Nhấn nút **Xuất Excel** hoặc **Xuất CSV** ngay trên thanh công cụ của từng sub-tab để tải danh sách theo đúng bộ lọc đang hiển thị.

---

## 3.2. Tab Cấu hình (Dành cho Quản trị viên – `ROL001`)

> **Phân quyền truy cập:** Yêu cầu `SYSTEM_CONFIG = FULL`. Các vai trò khác sẽ không nhìn thấy tab **Cấu hình** trên Sidebar.

Tab **Cấu hình** gồm 3 sub-tab quản trị bảo mật:

### A. Danh sách tài khoản (`subtab-config-accounts`)

1. **Xem & Tìm kiếm tài khoản:** Theo dõi danh sách tài khoản nội bộ kèm vai trò, nhân viên gắn kết, trạng thái (`ACTIVE` / `LOCKED` / `INACTIVE`) và lần đăng nhập gần nhất.
2. **Tạo tài khoản mới:** Nhấn **+ Tạo tài khoản**, nhập *Tên đăng nhập*, *Mật khẩu*, *Email*, gắn *Nhân viên* và chọn *Vai trò* (`ROL001`–`ROL005`).
3. **Chỉnh sửa & Cấp quyền tùy chỉnh ngoại lệ:**
   - Chọn **Sửa** trên tài khoản để đổi vai trò, cập nhật trạng thái hoạt động, đặt lại mật khẩu hoặc cấu hình **Quyền tùy chỉnh (`QuyenTuyChinh`)** cho 5 phân hệ (dùng khi cần cấp thêm hoặc thu hẹp quyền riêng cho một nhân viên mà không làm thay đổi toàn bộ vai trò).
   - **Lưu ý:** Khi khóa tài khoản, các phiên đăng nhập đang hoạt động của tài khoản đó cần được kiểm tra và thu hồi ở mục *Giám sát thiết bị*.

### B. Phân quyền vai trò (`subtab-config-permissions`)

1. Hiển thị **Ma trận phân quyền RBAC** giữa 5 vai trò (`ROL001`–`ROL005`) và 5 phân hệ (`DASHBOARD`, `CLAIMS_INTAKE`, `CLAIMS_ASSESSMENT`, `CATALOGS`, `SYSTEM_CONFIG`).
2. Quản trị viên chọn mức quyền mong muốn (`NONE`, `VIEW`, `CREATE`, `EXECUTE`, `FULL`) ở từng ô trong ma trận rồi nhấn **Lưu phân quyền**.
3. Thay đổi có hiệu lực ngay với các yêu cầu API tiếp theo của người dùng thuộc vai trò đó.

### C. Giám sát thiết bị & Phiên đăng nhập (`subtab-config-devices`)

Chức năng này đọc dữ liệu thời gian thực từ bảng `PhienDangNhap` giúp Quản trị viên kiểm soát an toàn truy cập:

1. **Theo dõi phiên đang hoạt động:** Xem danh sách thiết bị đã và đang đăng nhập gồm: *Tài khoản*, *Tên thiết bị*, *Hệ điều hành*, *Trình duyệt*, *Địa chỉ IP*, *Hoạt động cuối*, *Thời gian hết hạn* và *Trạng thái phiên* (`ACTIVE`, `LOGGED_OUT`, `REVOKED`, `EXPIRED`).
2. **Cảnh báo cờ bảo mật:** Theo dõi các cờ bất thường (`CoBaoMat`, `GhiChuBaoMat`) khi có dấu hiệu đăng nhập từ thiết bị lạ hoặc phiên đáng ngờ.
3. **Thu hồi phiên từ xa (Revoke Session):**
   - Nhấn nút **Thu hồi phiên** trên dòng phiên cần ngắt kết nối và nhập lý do thu hồi (ví dụ: *"Nhân viên báo mất thiết bị"* hoặc *"Đổi phân quyền khẩn cấp"*).
   - Hệ thống lập tức chuyển trạng thái phiên thành `REVOKED` kèm thời điểm và người thu hồi. Mọi yêu cầu tiếp theo từ thiết bị đó sẽ bị máy chủ từ chối với mã lỗi `401 SESSION_EXPIRED` và tự động đăng xuất về màn hình đăng nhập.
