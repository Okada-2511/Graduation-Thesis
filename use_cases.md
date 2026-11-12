# Tài liệu Đặc tả Use Case

> **Hệ thống:** Quản lý bồi thường bảo hiểm & bảo lãnh viện phí
> **Tài liệu:** Đặc tả chi tiết các Use Case từ UC01 đến UC30

---

## Danh mục Use Case

| STT | Bảng | Mã UC | Tên Use Case | Mức độ ưu tiên | Tác nhân chính |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Bảng 3.5 | **UC01** | Đăng nhập | Cao | Quản trị viên, Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| 2 | Bảng 3.6 | **UC02** | Đăng xuất | Trung bình | Quản trị viên, Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| 3 | Bảng 3.7 | **UC03** | Thêm cơ sở y tế | Cao | Nhân viên quản lý danh mục |
| 4 | Bảng 3.8 | **UC04** | Xem chi tiết cơ sở y tế | Trung bình | Nhân viên quản lý danh mục |
| 5 | Bảng 3.9 | **UC05** | Chỉnh sửa thông tin cơ sở y tế | Cao | Nhân viên quản lý danh mục |
| 6 | Bảng 3.10 | **UC06** | Tìm kiếm cơ sở y tế | Trung bình | Nhân viên quản lý danh mục |
| 7 | Bảng 3.11 | **UC07** | Thêm đơn vị bảo hiểm | Cao | Nhân viên quản lý danh mục |
| 8 | Bảng 3.12 | **UC08** | Xem chi tiết đơn vị bảo hiểm | Trung bình | Nhân viên quản lý danh mục |
| 9 | Bảng 3.13 | **UC09** | Chỉnh sửa thông tin đơn vị bảo hiểm | Cao | Nhân viên quản lý danh mục |
| 10 | Bảng 3.14 | **UC10** | Tìm kiếm đơn vị bảo hiểm | Trung bình | Nhân viên quản lý danh mục |
| 11 | Bảng 3.15 | **UC11** | Quản lý tài khoản | Cao | Quản trị viên |
| 12 | Bảng 3.16 | **UC12** | Phân quyền người dùng | Cao | Quản trị viên |
| 13 | Bảng 3.17 | **UC13** | Sao lưu | Cao | Quản trị viên |
| 14 | Bảng 3.18 | **UC14** | Phục hồi | Cao | Quản trị viên |
| 15 | Bảng 3.19 | **UC15** | Thêm khách hàng | Cao | Nhân viên xử lý bồi thường |
| 16 | Bảng 3.20 | **UC16** | Chỉnh sửa thông tin khách hàng | Cao | Nhân viên xử lý bồi thường |
| 17 | Bảng 3.21 | **UC17** | Tìm kiếm thông tin khách hàng | Trung bình | Nhân viên xử lý bồi thường |
| 18 | Bảng 3.22 | **UC18** | Xuất dữ liệu khách hàng | Thấp | Quản trị viên, Nhân viên xử lý bồi thường |
| 19 | Bảng 3.23 | **UC19** | Tạo hợp đồng bảo hiểm | Cao | Nhân viên quản lý danh mục |
| 20 | Bảng 3.24 | **UC20** | Xem chi tiết hợp đồng bảo hiểm | Trung bình | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| 21 | Bảng 3.25 | **UC21** | Chỉnh sửa thông tin hợp đồng bảo hiểm | Cao | Nhân viên quản lý danh mục |
| 22 | Bảng 3.26 | **UC22** | Tìm kiếm hợp đồng bảo hiểm | Trung bình | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| 23 | Bảng 3.27 | **UC23** | Xuất dữ liệu hợp đồng | Thấp | Nhân viên quản lý danh mục |
| 24 | Bảng 3.28 | **UC24** | Tạo hồ sơ bồi thường | Cao | Nhân viên xử lý bồi thường |
| 25 | Bảng 3.29 | **UC25** | Tìm kiếm thông tin hồ sơ bồi thường | Trung bình | Nhân viên xử lý bồi thường |
| 26 | Bảng 3.30 | **UC26** | Xem chi tiết hồ sơ bồi thường | Cao | Nhân viên xử lý bồi thường |
| 27 | Bảng 3.31 | **UC27** | Chỉnh sửa thông tin hồ sơ bồi thường | Cao | Nhân viên xử lý bồi thường |
| 28 | Bảng 3.32 | **UC28** | Xem chứng từ đính kèm | Trung bình | Nhân viên xử lý bồi thường |
| 29 | Bảng 3.33 | **UC29** | Tải lên chứng từ | Cao | Nhân viên xử lý bồi thường |
| 30 | Bảng 3.34 | **UC30** | Xem lịch sử xử lý hồ sơ | Trung bình | Nhân viên xử lý bồi thường |

---

## Nội dung Đặc tả Chi tiết

### Bảng 3.5: UC01 Đăng nhập

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC01</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Đăng nhập</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên, Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép người dùng truy cập vào hệ thống bằng cách xác thực tên đăng nhập và mật khẩu, sau đó được cấp quyền sử dụng các chức năng theo vai trò.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã được Quản trị viên cấp tài khoản. Hệ thống đang hoạt động bình thường.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng truy cập hệ thống và mở màn hình đăng nhập.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng truy cập vào hệ thống.<br>
      2. Hệ thống hiển thị giao diện đăng nhập.<br>
      3. Người dùng nhập tên đăng nhập, mật khẩu và nhấn “Đăng nhập”.<br>
      4. Hệ thống kiểm tra tên đăng nhập và mật khẩu.<br>
      5. Hệ thống kiểm tra tình trạng tài khoản (đang hoạt động hay bị khóa) và vai trò được gán.<br>
      6. Hệ thống tạo phiên đăng nhập, thông báo đăng nhập thành công và hiển thị trang chủ với các chức năng tương ứng vai trò.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng bỏ trống tên đăng nhập hoặc mật khẩu: hệ thống hiển thị thông báo “Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu”.<br>
      4a. Thông tin đăng nhập không chính xác: hệ thống hiển thị thông báo “Tên đăng nhập hoặc mật khẩu không đúng” và yêu cầu người dùng nhập lại.<br>
      5a. Tài khoản đang bị khóa: hệ thống hiển thị thông báo “Tài khoản đã bị khóa, vui lòng liên hệ Quản trị viên” và không cho đăng nhập.
    </td>
  </tr>
</table>

### Bảng 3.6: UC02 Đăng xuất

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC02</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Đăng xuất</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên, Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép người dùng kết thúc phiên làm việc và thoát khỏi hệ thống.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đang đăng nhập trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn nút “Đăng xuất” trên giao diện.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn chức năng “Đăng xuất”.<br>
      2. Hệ thống hiển thị hộp thoại xác nhận đăng xuất.<br>
      3. Người dùng xác nhận đăng xuất.<br>
      4. Hệ thống hủy phiên đăng nhập hiện tại.<br>
      5. Hệ thống chuyển về màn hình đăng nhập.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng chọn “Hủy”: hệ thống đóng hộp thoại và giữ nguyên phiên làm việc.<br>
      Phiên làm việc hết hạn do không thao tác trong thời gian quy định: hệ thống tự động hủy phiên, hiển thị thông báo “Phiên làm việc đã hết hạn, vui lòng đăng nhập lại” và chuyển về màn hình đăng nhập.
    </td>
  </tr>
</table>

### Bảng 3.7: UC03 Thêm cơ sở y tế

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC03</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Thêm cơ sở y tế</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép thêm mới một cơ sở y tế (bệnh viện, phòng khám…) vào danh mục, bao gồm thông tin có thuộc mạng bảo lãnh viện phí (bệnh viện chi trả trực tiếp) hay không.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Thêm mới” tại màn hình danh sách cơ sở y tế.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn chức năng “Quản lý cơ sở y tế”.<br>
      2. Hệ thống hiển thị danh sách cơ sở y tế.<br>
      3. Người dùng nhấn “Thêm mới”.<br>
      4. Hệ thống hiển thị form gồm: tên cơ sở, loại cơ sở, địa chỉ, số điện thoại, ô đánh dấu thuộc mạng bảo lãnh viện phí.<br>
      5. Người dùng nhập thông tin và nhấn “Lưu”.<br>
      6. Hệ thống kiểm tra các trường bắt buộc và định dạng số điện thoại.<br>
      7. Hệ thống kiểm tra trùng cơ sở y tế (cùng tên và địa chỉ).<br>
      8. Hệ thống sinh mã cơ sở y tế, lưu dữ liệu với trạng thái mặc định “Đang hoạt động”.<br>
      9. Hệ thống thông báo “Thêm cơ sở y tế thành công” và cập nhật danh sách.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      5a. Người dùng nhấn “Hủy”: hệ thống đóng form, không lưu dữ liệu.<br>
      6a. Thiếu trường bắt buộc hoặc sai định dạng: hệ thống đánh dấu trường lỗi, hiển thị thông báo “Vui lòng kiểm tra lại thông tin” và yêu cầu nhập lại.<br>
      7a. Cơ sở y tế đã tồn tại: hệ thống hiển thị thông báo “Cơ sở y tế đã tồn tại trong hệ thống” và không lưu.
    </td>
  </tr>
</table>

### Bảng 3.8: UC04 Xem chi tiết cơ sở y tế

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC04</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xem chi tiết cơ sở y tế</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xem đầy đủ thông tin của một cơ sở y tế, bao gồm trạng thái hoạt động, tình trạng thuộc mạng bảo lãnh viện phí và mã ánh xạ tại các đơn vị bảo hiểm.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục. Cơ sở y tế cần xem đã tồn tại trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng chọn một cơ sở y tế trong danh sách.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở danh sách cơ sở y tế (hoặc kết quả tìm kiếm).<br>
      2. Người dùng chọn một cơ sở y tế và nhấn “Xem chi tiết”.<br>
      3. Hệ thống truy xuất thông tin cơ sở y tế.<br>
      4. Hệ thống hiển thị: mã, tên, loại, địa chỉ, số điện thoại, trạng thái hoạt động, tình trạng thuộc mạng bảo lãnh viện phí.<br>
      5. Hệ thống hiển thị danh sách mã ánh xạ của cơ sở y tế tại từng đơn vị bảo hiểm.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Không tìm thấy dữ liệu: hệ thống hiển thị thông báo “Không tìm thấy thông tin cơ sở y tế”.<br>
      5a. Cơ sở y tế chưa được ánh xạ với đơn vị bảo hiểm nào: hệ thống hiển thị “Chưa có mã ánh xạ”.
    </td>
  </tr>
</table>

### Bảng 3.9: UC05 Chỉnh sửa thông tin cơ sở y tế

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC05</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Chỉnh sửa thông tin cơ sở y tế</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép cập nhật tên, loại, địa chỉ, số điện thoại và tình trạng thuộc mạng bảo lãnh viện phí của cơ sở y tế đã có.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục. Cơ sở y tế cần sửa đã tồn tại trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Chỉnh sửa” tại một cơ sở y tế.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn một cơ sở y tế trong danh sách và nhấn “Chỉnh sửa”.<br>
      2. Hệ thống hiển thị form với thông tin hiện tại đã được điền sẵn.<br>
      3. Người dùng thay đổi thông tin cần thiết và nhấn “Lưu”.<br>
      4. Hệ thống kiểm tra các trường bắt buộc và định dạng dữ liệu.<br>
      5. Hệ thống kiểm tra trùng với cơ sở y tế khác.<br>
      6. Hệ thống cập nhật dữ liệu.<br>
      7. Hệ thống thông báo “Cập nhật thành công” và hiển thị thông tin mới.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng nhấn “Hủy”: hệ thống đóng form, giữ nguyên dữ liệu cũ.<br>
      4a. Dữ liệu không hợp lệ: hệ thống đánh dấu trường lỗi và yêu cầu nhập lại.<br>
      5a. Trùng với cơ sở y tế khác: hệ thống hiển thị thông báo “Cơ sở y tế đã tồn tại trong hệ thống” và không lưu.
    </td>
  </tr>
</table>

### Bảng 3.10: UC06 Tìm kiếm cơ sở y tế

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC06</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tìm kiếm cơ sở y tế</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tìm cơ sở y tế theo tên, loại, địa chỉ, trạng thái hoạt động hoặc thuộc mạng bảo lãnh viện phí.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhập điều kiện tìm kiếm tại màn hình danh sách cơ sở y tế.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách cơ sở y tế.<br>
      2. Hệ thống hiển thị ô tìm kiếm và các bộ lọc: loại, trạng thái hoạt động, thuộc mạng bảo lãnh viện phí.<br>
      3. Người dùng nhập từ khóa (tên, địa chỉ), chọn bộ lọc và nhấn “Tìm kiếm”.<br>
      4. Hệ thống truy vấn dữ liệu theo điều kiện.<br>
      5. Hệ thống hiển thị danh sách kết quả có phân trang: mã, tên, loại, địa chỉ, số điện thoại, trạng thái.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng không nhập điều kiện nào: hệ thống hiển thị toàn bộ danh sách cơ sở y tế.<br>
      4a. Không có kết quả phù hợp: hệ thống hiển thị thông báo “Không tìm thấy cơ sở y tế phù hợp”.
    </td>
  </tr>
</table>

### Bảng 3.11: UC07 Thêm đơn vị bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC07</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Thêm đơn vị bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép thêm mới một đơn vị bảo hiểm đối tác cùng thông tin liên hệ và cấu hình kết nối API.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Thêm mới” tại màn hình danh sách đơn vị bảo hiểm.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn chức năng “Quản lý đơn vị bảo hiểm”.<br>
      2. Hệ thống hiển thị danh sách đơn vị bảo hiểm.<br>
      3. Người dùng nhấn “Thêm mới”.<br>
      4. Hệ thống hiển thị form gồm: mã đơn vị, tên đơn vị, email liên hệ, địa chỉ endpoint API, phiên bản API, phương thức xác thực, tham chiếu thông tin xác thực.<br>
      5. Người dùng nhập thông tin và nhấn “Lưu”.<br>
      6. Hệ thống kiểm tra các trường bắt buộc, định dạng email và địa chỉ endpoint.<br>
      7. Hệ thống kiểm tra trùng mã đơn vị bảo hiểm.<br>
      8. Hệ thống lưu dữ liệu với trạng thái mặc định “Đang hoạt động”. Thông tin xác thực (secret) chỉ lưu dạng tham chiếu, không lưu giá trị trong cơ sở dữ liệu.<br>
      9. Hệ thống thông báo “Thêm đơn vị bảo hiểm thành công” và cập nhật danh sách.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      5a. Người dùng nhấn “Hủy”: hệ thống đóng form, không lưu dữ liệu.<br>
      6a. Thiếu trường bắt buộc hoặc sai định dạng: hệ thống đánh dấu trường lỗi và yêu cầu nhập lại.<br>
      7a. Mã đơn vị đã tồn tại: hệ thống hiển thị thông báo “Mã đơn vị bảo hiểm đã tồn tại” và không lưu.
    </td>
  </tr>
</table>

### Bảng 3.12: UC08 Xem chi tiết đơn vị bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC08</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xem chi tiết đơn vị bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xem đầy đủ thông tin đơn vị bảo hiểm, trạng thái hoạt động, cấu hình kết nối API và bảng ánh xạ mã cơ sở y tế.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục. Đơn vị bảo hiểm cần xem đã tồn tại trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng chọn một đơn vị bảo hiểm trong danh sách.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở danh sách đơn vị bảo hiểm (hoặc kết quả tìm kiếm).<br>
      2. Người dùng chọn một đơn vị bảo hiểm và nhấn “Xem chi tiết”.<br>
      3. Hệ thống truy xuất thông tin đơn vị bảo hiểm.<br>
      4. Hệ thống hiển thị thông tin chung: mã, tên, email liên hệ, trạng thái hoạt động.<br>
      5. Hệ thống hiển thị cấu hình kết nối API: endpoint, phiên bản, phương thức xác thực. Giá trị secret không được hiển thị.<br>
      6. Hệ thống hiển thị bảng ánh xạ mã cơ sở y tế nội bộ sang mã của đơn vị bảo hiểm.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Không tìm thấy dữ liệu: hệ thống hiển thị thông báo “Không tìm thấy thông tin đơn vị bảo hiểm”.<br>
      6a. Chưa có ánh xạ mã cơ sở y tế: hệ thống hiển thị “Chưa cấu hình ánh xạ”.
    </td>
  </tr>
</table>

### Bảng 3.13: UC09 Chỉnh sửa thông tin đơn vị bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC09</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Chỉnh sửa thông tin đơn vị bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép cập nhật thông tin chung của đơn vị bảo hiểm đã có.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục. Đơn vị bảo hiểm cần sửa đã tồn tại trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Chỉnh sửa” tại một đơn vị bảo hiểm.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn một đơn vị bảo hiểm và nhấn “Chỉnh sửa”.<br>
      2. Hệ thống hiển thị form với thông tin hiện tại đã được điền sẵn.<br>
      3. Người dùng thay đổi thông tin cần thiết và nhấn “Lưu”.<br>
      4. Hệ thống kiểm tra các trường bắt buộc và định dạng dữ liệu.<br>
      5. Hệ thống cập nhật dữ liệu.<br>
      6. Hệ thống thông báo “Cập nhật thành công” và hiển thị thông tin mới.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng nhấn “Hủy”: hệ thống đóng form, giữ nguyên dữ liệu cũ.<br>
      3b. Người dùng sửa mã đơn vị khi đơn vị đã có hợp đồng hoặc hồ sơ liên quan: hệ thống khóa trường mã, không cho thay đổi.<br>
      4a. Dữ liệu không hợp lệ: hệ thống đánh dấu trường lỗi và yêu cầu nhập lại.
    </td>
  </tr>
</table>

### Bảng 3.14: UC10 Tìm kiếm đơn vị bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC10</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tìm kiếm đơn vị bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tìm đơn vị bảo hiểm theo tên, mã hoặc trạng thái hoạt động.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhập điều kiện tìm kiếm tại màn hình danh sách đơn vị bảo hiểm.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách đơn vị bảo hiểm.<br>
      2. Hệ thống hiển thị ô tìm kiếm và bộ lọc trạng thái hoạt động.<br>
      3. Người dùng nhập tên hoặc mã, chọn trạng thái và nhấn “Tìm kiếm”.<br>
      4. Hệ thống truy vấn dữ liệu theo điều kiện.<br>
      5. Hệ thống hiển thị danh sách kết quả: mã, tên, email liên hệ, trạng thái.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng không nhập điều kiện nào: hệ thống hiển thị toàn bộ danh sách.<br>
      4a. Không có kết quả phù hợp: hệ thống hiển thị thông báo “Không tìm thấy đơn vị bảo hiểm phù hợp”.
    </td>
  </tr>
</table>

### Bảng 3.15: UC11 Quản lý tài khoản

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC11</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Quản lý tài khoản</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tạo, chỉnh sửa, khóa, mở khóa và đặt lại mật khẩu tài khoản nhân viên. Mỗi tài khoản gắn với một nhân viên và một vai trò.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Quản trị viên.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Quản trị viên chọn chức năng “Quản lý tài khoản”.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Quản trị viên chọn chức năng “Quản lý tài khoản”.<br>
      2. Hệ thống hiển thị danh sách tài khoản: tên đăng nhập, họ tên nhân viên, phòng ban, vai trò, trạng thái.<br>
      3. Quản trị viên nhấn “Tạo tài khoản”.<br>
      4. Hệ thống hiển thị form: họ tên, email, số điện thoại, phòng ban, tên đăng nhập, vai trò.<br>
      5. Quản trị viên nhập thông tin và nhấn “Lưu”.<br>
      6. Hệ thống kiểm tra dữ liệu hợp lệ và kiểm tra trùng tên đăng nhập, email.<br>
      7. Hệ thống tạo tài khoản ở trạng thái “Đang hoạt động”, sinh mật khẩu tạm thời và gửi cho nhân viên.<br>
      8. Hệ thống thông báo “Tạo tài khoản thành công” và cập nhật danh sách.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Chỉnh sửa: Quản trị viên chọn một tài khoản, nhấn “Chỉnh sửa”, cập nhật thông tin và lưu; hệ thống kiểm tra hợp lệ rồi cập nhật.<br>
      3b. Khóa/Mở khóa: Quản trị viên chọn tài khoản, nhấn “Khóa” hoặc “Mở khóa”; hệ thống yêu cầu xác nhận rồi đổi trạng thái tài khoản. Tài khoản bị khóa đang đăng nhập sẽ bị hủy phiên.<br>
      3c. Đặt lại mật khẩu: Quản trị viên chọn tài khoản, nhấn “Đặt lại mật khẩu”; hệ thống sinh mật khẩu tạm thời mới và yêu cầu đổi mật khẩu ở lần đăng nhập tiếp theo.<br>
      3d. Quản trị viên tự khóa tài khoản của chính mình: hệ thống từ chối và hiển thị thông báo “Không thể khóa tài khoản đang sử dụng”.<br>
      6a. Tên đăng nhập hoặc email đã tồn tại: hệ thống hiển thị thông báo “Tên đăng nhập hoặc email đã được sử dụng”.
    </td>
  </tr>
</table>

### Bảng 3.16: UC12 Phân quyền người dùng

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC12</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Phân quyền người dùng</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép quản lý vai trò, gán quyền truy cập chức năng cho từng vai trò và gán vai trò cho người dùng.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Quản trị viên.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Quản trị viên chọn chức năng “Phân quyền”.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Quản trị viên chọn chức năng “Phân quyền”.<br>
      2. Hệ thống hiển thị danh sách vai trò: tên, mô tả, trạng thái.<br>
      3. Quản trị viên chọn một vai trò có sẵn hoặc nhấn “Thêm vai trò” và nhập tên, mô tả.<br>
      4. Hệ thống hiển thị danh sách chức năng của hệ thống kèm ô chọn quyền.<br>
      5. Quản trị viên chọn các chức năng được phép và nhấn “Lưu”.<br>
      6. Hệ thống lưu cấu hình quyền của vai trò.<br>
      7. Quản trị viên chọn người dùng và gán vai trò.<br>
      8. Hệ thống lưu thay đổi, thông báo “Phân quyền thành công”. Quyền mới có hiệu lực từ phiên đăng nhập tiếp theo của người dùng.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Tên vai trò đã tồn tại: hệ thống hiển thị thông báo “Tên vai trò đã tồn tại”.<br>
      5a. Không chọn chức năng nào: hệ thống cảnh báo “Vai trò chưa được gán quyền nào” và yêu cầu xác nhận.<br>
      Quản trị viên ngừng sử dụng một vai trò đang gán cho người dùng: hệ thống cảnh báo số tài khoản bị ảnh hưởng và yêu cầu chuyển các tài khoản sang vai trò khác trước.
    </td>
  </tr>
</table>

### Bảng 3.17: UC13 Sao lưu

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC13</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Sao lưu</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tạo bản sao lưu dữ liệu hệ thống theo yêu cầu hoặc theo lịch. Hệ thống ghi nhận thời điểm và kết quả sao lưu.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Quản trị viên. Không có tiến trình sao lưu hoặc phục hồi khác đang chạy.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Quản trị viên chọn “Sao lưu ngay”, hoặc đến thời điểm sao lưu theo lịch đã cấu hình.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Quản trị viên chọn chức năng “Sao lưu”.<br>
      2. Hệ thống hiển thị lịch sử các bản sao lưu và lịch sao lưu hiện tại.<br>
      3. Quản trị viên nhấn “Sao lưu ngay”.<br>
      4. Hệ thống yêu cầu xác nhận.<br>
      5. Quản trị viên xác nhận.<br>
      6. Hệ thống thực hiện sao lưu dữ liệu.<br>
      7. Hệ thống ghi nhận thời điểm, dung lượng và kết quả sao lưu.<br>
      8. Hệ thống thông báo “Sao lưu thành công” và cập nhật lịch sử sao lưu.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Cấu hình lịch: Quản trị viên chọn “Cấu hình lịch”, nhập tần suất và thời điểm sao lưu rồi lưu. Đến thời điểm đã đặt, hệ thống tự động thực hiện các bước 6–7.<br>
      5a. Quản trị viên chọn “Hủy”: hệ thống không thực hiện sao lưu.<br>
      6a. Sao lưu thất bại (lỗi kết nối, không đủ dung lượng lưu trữ): hệ thống ghi nhận kết quả “Thất bại” kèm nguyên nhân và thông báo cho Quản trị viên.<br>
      Đang có tiến trình sao lưu khác: hệ thống hiển thị thông báo “Đang có tiến trình sao lưu, vui lòng thử lại sau”.
    </td>
  </tr>
</table>

### Bảng 3.18: UC14 Phục hồi

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC14</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Phục hồi</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép phục hồi dữ liệu hệ thống từ một bản sao lưu đã chọn. Hệ thống yêu cầu xác nhận trước khi ghi đè dữ liệu hiện tại.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Quản trị viên. Đã có ít nhất một bản sao lưu thành công.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Quản trị viên chọn chức năng “Phục hồi”.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Quản trị viên chọn chức năng “Phục hồi”.<br>
      2. Hệ thống hiển thị danh sách các bản sao lưu thành công: thời điểm, dung lượng.<br>
      3. Quản trị viên chọn một bản sao lưu và nhấn “Phục hồi”.<br>
      4. Hệ thống hiển thị cảnh báo dữ liệu hiện tại sẽ bị ghi đè và yêu cầu nhập lại mật khẩu để xác nhận.<br>
      5. Quản trị viên nhập mật khẩu và xác nhận.<br>
      6. Hệ thống kiểm tra tính toàn vẹn của bản sao lưu.<br>
      7. Hệ thống tạm ngừng nhận thao tác từ người dùng khác và thực hiện phục hồi dữ liệu.<br>
      8. Hệ thống ghi nhận thời điểm, bản sao lưu được dùng, người thực hiện và kết quả.<br>
      9. Hệ thống thông báo “Phục hồi thành công” và yêu cầu người dùng đăng nhập lại.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      5a. Quản trị viên chọn “Hủy” hoặc nhập sai mật khẩu: hệ thống không thực hiện phục hồi.<br>
      6a. Bản sao lưu bị lỗi hoặc không toàn vẹn: hệ thống hiển thị thông báo “Bản sao lưu không hợp lệ” và dừng thao tác, dữ liệu hiện tại được giữ nguyên.<br>
      7a. Phục hồi thất bại giữa chừng: hệ thống hoàn tác về dữ liệu trước khi phục hồi, ghi nhận lỗi và thông báo cho Quản trị viên.
    </td>
  </tr>
</table>

### Bảng 3.19: UC15 Thêm khách hàng

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC15</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Thêm khách hàng</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép nhập thông tin khách hàng mới và ghi nhận việc khách hàng đồng ý chia sẻ dữ liệu với đơn vị bảo hiểm.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Thêm khách hàng”.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn chức năng “Quản lý khách hàng” và nhấn “Thêm khách hàng”.<br>
      2. Hệ thống hiển thị form gồm: họ tên, ngày sinh, số điện thoại, email, địa chỉ, số định danh (CCCD/CMND) và điều khoản chia sẻ dữ liệu.<br>
      3. Người dùng nhập thông tin và đánh dấu khách hàng đã đồng ý điều khoản chia sẻ dữ liệu.<br>
      4. Người dùng nhấn “Lưu”.<br>
      5. Hệ thống kiểm tra các trường bắt buộc và định dạng (ngày sinh, số điện thoại, email, số định danh).<br>
      6. Hệ thống kiểm tra trùng số định danh.<br>
      7. Hệ thống mã hóa số định danh, lưu thông tin khách hàng kèm thời điểm đồng ý và phiên bản điều khoản.<br>
      8. Hệ thống thông báo “Thêm khách hàng thành công”.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Khách hàng chưa đồng ý chia sẻ dữ liệu: hệ thống vẫn cho lưu nhưng cảnh báo “Khách hàng chưa đồng ý chia sẻ dữ liệu, hồ sơ của khách hàng sẽ không thể gửi cho đơn vị bảo hiểm”.<br>
      5a. Thiếu hoặc sai định dạng dữ liệu (ví dụ ngày sinh lớn hơn ngày hiện tại): hệ thống đánh dấu trường lỗi và yêu cầu nhập lại.<br>
      6a. Số định danh đã tồn tại: hệ thống hiển thị thông báo “Số định danh đã tồn tại trong hệ thống” kèm liên kết tới khách hàng đã có.
    </td>
  </tr>
</table>

### Bảng 3.20: UC16 Chỉnh sửa thông tin khách hàng

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC16</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Chỉnh sửa thông tin khách hàng</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép cập nhật thông tin của khách hàng đã có trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Khách hàng cần sửa đã tồn tại trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Chỉnh sửa” tại một khách hàng.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng tìm và chọn khách hàng cần sửa, nhấn “Chỉnh sửa”.<br>
      2. Hệ thống hiển thị form với thông tin hiện tại đã được điền sẵn (số định danh được che một phần).<br>
      3. Người dùng thay đổi thông tin cần thiết và nhấn “Lưu”.<br>
      4. Hệ thống kiểm tra các trường bắt buộc và định dạng dữ liệu.<br>
      5. Hệ thống kiểm tra trùng số định danh nếu trường này bị thay đổi.<br>
      6. Hệ thống cập nhật dữ liệu.<br>
      7. Hệ thống thông báo “Cập nhật thành công”.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng nhấn “Hủy”: hệ thống đóng form, giữ nguyên dữ liệu cũ.<br>
      3b. Khách hàng đồng ý phiên bản điều khoản mới: người dùng đánh dấu đồng ý, hệ thống cập nhật thời điểm và phiên bản điều khoản.<br>
      4a. Dữ liệu không hợp lệ: hệ thống đánh dấu trường lỗi và yêu cầu nhập lại.<br>
      5a. Số định danh mới trùng với khách hàng khác: hệ thống hiển thị thông báo “Số định danh đã tồn tại trong hệ thống” và không lưu.
    </td>
  </tr>
</table>

### Bảng 3.21: UC17 Tìm kiếm thông tin khách hàng

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC17</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tìm kiếm thông tin khách hàng</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tìm khách hàng theo họ tên, số điện thoại, số định danh hoặc email và xem kết quả dạng danh sách.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhập điều kiện tìm kiếm tại màn hình danh sách khách hàng.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách khách hàng.<br>
      2. Hệ thống hiển thị ô tìm kiếm và lựa chọn tiêu chí: họ tên, số điện thoại, số định danh, email.<br>
      3. Người dùng nhập từ khóa, chọn tiêu chí và nhấn “Tìm kiếm”.<br>
      4. Hệ thống truy vấn dữ liệu theo điều kiện.<br>
      5. Hệ thống hiển thị danh sách kết quả có phân trang: mã, họ tên, ngày sinh, số điện thoại, email, số định danh (đã che một phần).
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Từ khóa để trống: hệ thống hiển thị thông báo “Vui lòng nhập từ khóa tìm kiếm”.<br>
      4a. Không có kết quả phù hợp: hệ thống hiển thị thông báo “Không tìm thấy khách hàng phù hợp”.
    </td>
  </tr>
</table>

### Bảng 3.22: UC18 Xuất dữ liệu khách hàng

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC18</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Thấp</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xuất dữ liệu khách hàng</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Quản trị viên, Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xuất danh sách khách hàng ra tệp Excel hoặc CSV theo điều kiện lọc. Dữ liệu định danh được che hoặc giới hạn theo quyền của người dùng.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập với vai trò Quản trị viên hoặc Nhân viên xử lý bồi thường và có quyền xuất dữ liệu.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Xuất dữ liệu” tại màn hình danh sách khách hàng.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách khách hàng và nhấn “Xuất dữ liệu”.<br>
      2. Hệ thống hiển thị form chọn điều kiện lọc và định dạng tệp (Excel hoặc CSV).<br>
      3. Người dùng chọn điều kiện, định dạng và nhấn “Xuất”.<br>
      4. Hệ thống truy vấn danh sách khách hàng theo điều kiện.<br>
      5. Hệ thống che hoặc lược bỏ dữ liệu định danh theo quyền của người dùng.<br>
      6. Hệ thống tạo tệp và cho phép người dùng tải xuống.<br>
      7. Hệ thống ghi nhận nhật ký xuất dữ liệu (người xuất, thời điểm, điều kiện lọc).
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      4a. Không có dữ liệu phù hợp: hệ thống hiển thị thông báo “Không có dữ liệu để xuất”.<br>
      4b. Số bản ghi vượt giới hạn cho phép: hệ thống yêu cầu người dùng thu hẹp điều kiện lọc.<br>
      6a. Lỗi khi tạo tệp: hệ thống hiển thị thông báo “Xuất dữ liệu thất bại, vui lòng thử lại”.
    </td>
  </tr>
</table>

### Bảng 3.23: UC19 Tạo hợp đồng bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC19</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tạo hợp đồng bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tạo hợp đồng bảo hiểm mới gắn với khách hàng và đơn vị bảo hiểm.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục. Khách hàng và đơn vị bảo hiểm đã tồn tại trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Tạo hợp đồng”.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn chức năng “Quản lý hợp đồng” và nhấn “Tạo hợp đồng”.<br>
      2. Hệ thống hiển thị form tạo hợp đồng.<br>
      3. Người dùng tìm và chọn khách hàng.<br>
      4. Người dùng chọn đơn vị bảo hiểm (chỉ hiển thị đơn vị đang hoạt động).<br>
      5. Người dùng nhập số hợp đồng do đơn vị bảo hiểm cấp, ngày hiệu lực, ngày hết hạn, trạng thái hợp đồng và nhấn “Lưu”.<br>
      6. Hệ thống kiểm tra các trường bắt buộc và ngày hết hạn phải sau ngày hiệu lực.<br>
      7. Hệ thống kiểm tra trùng số hợp đồng trong cùng đơn vị bảo hiểm.<br>
      8. Hệ thống sinh mã hợp đồng nội bộ, lưu hợp đồng kèm thời điểm tạo.<br>
      9. Hệ thống thông báo “Tạo hợp đồng thành công” và hiển thị chi tiết hợp đồng.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Không tìm thấy khách hàng: hệ thống hiển thị thông báo “Khách hàng chưa tồn tại, vui lòng thêm khách hàng trước”.<br>
      5a. Người dùng nhấn “Hủy”: hệ thống đóng form, không lưu dữ liệu.<br>
      6a. Dữ liệu không hợp lệ: hệ thống hiển thị thông báo “Ngày hết hạn phải sau ngày hiệu lực” hoặc đánh dấu trường thiếu và yêu cầu nhập lại.<br>
      7a. Số hợp đồng đã tồn tại: hệ thống hiển thị thông báo “Số hợp đồng đã tồn tại với đơn vị bảo hiểm này”.
    </td>
  </tr>
</table>

### Bảng 3.24: UC20 Xem chi tiết hợp đồng bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC20</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xem chi tiết hợp đồng bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xem đầy đủ thông tin hợp đồng, khách hàng, đơn vị bảo hiểm và danh sách hồ sơ bồi thường phát sinh từ hợp đồng.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập với vai trò Nhân viên quản lý danh mục hoặc Nhân viên xử lý bồi thường. Hợp đồng cần xem đã tồn tại.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng chọn một hợp đồng trong danh sách.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở danh sách hợp đồng (hoặc kết quả tìm kiếm) và chọn một hợp đồng.<br>
      2. Hệ thống truy xuất dữ liệu hợp đồng.<br>
      3. Hệ thống hiển thị thông tin hợp đồng: mã nội bộ, số hợp đồng của đơn vị bảo hiểm, ngày hiệu lực, ngày hết hạn, trạng thái, thời điểm tạo, thời điểm đồng bộ gần nhất.<br>
      4. Hệ thống hiển thị thông tin khách hàng (số định danh đã che một phần) và đơn vị bảo hiểm.<br>
      5. Hệ thống hiển thị danh sách hồ sơ bồi thường của hợp đồng: mã hồ sơ, ngày tiếp nhận, số tiền yêu cầu, trạng thái.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      2a. Không tìm thấy hợp đồng: hệ thống hiển thị thông báo “Không tìm thấy thông tin hợp đồng”.<br>
      5a. Hợp đồng chưa có hồ sơ bồi thường: hệ thống hiển thị “Chưa có hồ sơ bồi thường”.<br>
      5b. Người dùng chọn một hồ sơ trong danh sách: hệ thống chuyển sang UC26 – Xem chi tiết hồ sơ bồi thường.
    </td>
  </tr>
</table>

### Bảng 3.25: UC21 Chỉnh sửa thông tin hợp đồng bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC21</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Chỉnh sửa thông tin hợp đồng bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép cập nhật ngày hiệu lực, ngày hết hạn và trạng thái hợp đồng. Hệ thống ghi nhận thời điểm cập nhật hoặc đồng bộ gần nhất.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục. Hợp đồng cần sửa đã tồn tại.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Chỉnh sửa” tại một hợp đồng.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở chi tiết hợp đồng và nhấn “Chỉnh sửa”.<br>
      2. Hệ thống hiển thị form với thông tin hiện tại đã được điền sẵn.<br>
      3. Người dùng thay đổi ngày hiệu lực, ngày hết hạn hoặc trạng thái và nhấn “Lưu”.<br>
      4. Hệ thống kiểm tra dữ liệu hợp lệ (ngày hết hạn sau ngày hiệu lực).<br>
      5. Hệ thống cập nhật hợp đồng và ghi nhận thời điểm cập nhật.<br>
      6. Hệ thống thông báo “Cập nhật hợp đồng thành công”.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      2a. Hợp đồng đã phát sinh hồ sơ bồi thường: hệ thống khóa trường khách hàng và đơn vị bảo hiểm, không cho thay đổi.<br>
      3a. Người dùng nhấn “Hủy”: hệ thống đóng form, giữ nguyên dữ liệu cũ.<br>
      4a. Dữ liệu không hợp lệ: hệ thống hiển thị thông báo lỗi và yêu cầu nhập lại.<br>
      4b. Chuyển hợp đồng sang trạng thái hết hiệu lực trong khi còn hồ sơ đang xử lý: hệ thống cảnh báo “Hợp đồng còn hồ sơ bồi thường đang xử lý” và yêu cầu xác nhận.
    </td>
  </tr>
</table>

### Bảng 3.26: UC22 Tìm kiếm hợp đồng bảo hiểm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC22</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tìm kiếm hợp đồng bảo hiểm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tìm hợp đồng theo số hợp đồng, tên khách hàng, đơn vị bảo hiểm hoặc trạng thái.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập với vai trò Nhân viên quản lý danh mục hoặc Nhân viên xử lý bồi thường.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhập điều kiện tìm kiếm tại màn hình danh sách hợp đồng.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách hợp đồng.<br>
      2. Hệ thống hiển thị ô tìm kiếm và bộ lọc: đơn vị bảo hiểm, trạng thái.<br>
      3. Người dùng nhập số hợp đồng hoặc tên khách hàng, chọn bộ lọc và nhấn “Tìm kiếm”.<br>
      4. Hệ thống truy vấn dữ liệu theo điều kiện.<br>
      5. Hệ thống hiển thị danh sách kết quả có phân trang: số hợp đồng, khách hàng, đơn vị bảo hiểm, ngày hiệu lực, ngày hết hạn, trạng thái.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng không nhập điều kiện nào: hệ thống hiển thị toàn bộ danh sách hợp đồng.<br>
      4a. Không có kết quả phù hợp: hệ thống hiển thị thông báo “Không tìm thấy hợp đồng phù hợp”.
    </td>
  </tr>
</table>

### Bảng 3.27: UC23 Xuất dữ liệu hợp đồng

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC23</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Thấp</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xuất dữ liệu hợp đồng</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên quản lý danh mục</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xuất danh sách hợp đồng ra tệp Excel hoặc CSV theo điều kiện lọc.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên quản lý danh mục.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Xuất dữ liệu” tại màn hình danh sách hợp đồng.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách hợp đồng và nhấn “Xuất dữ liệu”.<br>
      2. Hệ thống hiển thị form chọn điều kiện lọc (đơn vị bảo hiểm, trạng thái, khoảng ngày hiệu lực) và định dạng tệp.<br>
      3. Người dùng chọn điều kiện, định dạng và nhấn “Xuất”.<br>
      4. Hệ thống truy vấn danh sách hợp đồng theo điều kiện.<br>
      5. Hệ thống tạo tệp và cho phép người dùng tải xuống.<br>
      6. Hệ thống ghi nhận nhật ký xuất dữ liệu.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      4a. Không có dữ liệu phù hợp: hệ thống hiển thị thông báo “Không có dữ liệu để xuất”.<br>
      5a. Lỗi khi tạo tệp: hệ thống hiển thị thông báo “Xuất dữ liệu thất bại, vui lòng thử lại”.
    </td>
  </tr>
</table>

### Bảng 3.28: UC24 Tạo hồ sơ bồi thường

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC24</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tạo hồ sơ bồi thường</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tiếp nhận yêu cầu bồi thường mới gồm thông tin chung, thông tin y tế và danh sách chi phí. Hồ sơ được tạo với trạng thái “Đã tiếp nhận”.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Khách hàng đã có hợp đồng bảo hiểm trong hệ thống.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Tạo hồ sơ bồi thường”.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng chọn chức năng “Quản lý hồ sơ bồi thường” và nhấn “Tạo hồ sơ”.<br>
      2. Người dùng tìm và chọn hợp đồng bảo hiểm.<br>
      3. Hệ thống hiển thị thông tin hợp đồng, khách hàng và đơn vị bảo hiểm.<br>
      4. Người dùng nhập thông tin chung: loại yêu cầu, ngày xảy ra sự kiện, mô tả, kênh tiếp nhận.<br>
      5. Người dùng nhập thông tin y tế: cơ sở y tế (chọn từ danh mục), mã chẩn đoán ICD, mô tả chẩn đoán, ngày nhập viện, ngày xuất viện, loại điều trị.<br>
      6. Người dùng nhập danh sách chi phí theo từng khoản: loại chi phí, số tiền yêu cầu.<br>
      7. Hệ thống tự động tính tổng số tiền yêu cầu.<br>
      8. Người dùng nhấn “Lưu”.<br>
      9. Hệ thống kiểm tra dữ liệu: trường bắt buộc, ngày xảy ra sự kiện nằm trong thời hạn hợp đồng, ngày xuất viện không trước ngày nhập viện, số tiền lớn hơn 0.<br>
      10. Hệ thống sinh mã hồ sơ, lưu hồ sơ với trạng thái “Đã tiếp nhận”, ngày tiếp nhận và người tạo.<br>
      11. Hệ thống ghi bản ghi đầu tiên vào lịch sử xử lý hồ sơ.<br>
      12. Hệ thống thông báo “Tạo hồ sơ thành công” kèm mã hồ sơ và gợi ý tải lên chứng từ (UC29).
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Hợp đồng không ở trạng thái hiệu lực: hệ thống hiển thị thông báo “Hợp đồng không còn hiệu lực, không thể tạo hồ sơ”.<br>
      3b. Khách hàng chưa đồng ý chia sẻ dữ liệu với đơn vị bảo hiểm: hệ thống cảnh báo và yêu cầu cập nhật đồng ý (UC16) trước khi tạo hồ sơ.<br>
      5a. Cơ sở y tế không có trong danh mục hoặc đã ngừng hoạt động: hệ thống không cho chọn, người dùng cần liên hệ Nhân viên quản lý danh mục.<br>
      8a. Người dùng nhấn “Hủy”: hệ thống yêu cầu xác nhận và không lưu dữ liệu.<br>
      9a. Dữ liệu không hợp lệ: hệ thống đánh dấu trường lỗi, hiển thị thông báo tương ứng (ví dụ “Ngày xảy ra sự kiện nằm ngoài thời hạn hợp đồng”) và yêu cầu nhập lại.
    </td>
  </tr>
</table>

### Bảng 3.29: UC25 Tìm kiếm thông tin hồ sơ bồi thường

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC25</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tìm kiếm thông tin hồ sơ bồi thường</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tìm hồ sơ theo mã hồ sơ, mã hồ sơ của đơn vị bảo hiểm, khách hàng, hợp đồng, trạng thái, đơn vị bảo hiểm hoặc khoảng thời gian tiếp nhận.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhập điều kiện tìm kiếm tại màn hình danh sách hồ sơ bồi thường.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở màn hình danh sách hồ sơ bồi thường.<br>
      2. Hệ thống hiển thị ô tìm kiếm và bộ lọc: trạng thái, đơn vị bảo hiểm, khoảng thời gian tiếp nhận.<br>
      3. Người dùng nhập mã hồ sơ, mã hồ sơ của đơn vị bảo hiểm, tên khách hàng hoặc số hợp đồng, chọn bộ lọc và nhấn “Tìm kiếm”.<br>
      4. Hệ thống truy vấn dữ liệu theo điều kiện.<br>
      5. Hệ thống hiển thị danh sách kết quả có phân trang: mã hồ sơ, khách hàng, số hợp đồng, đơn vị bảo hiểm, ngày tiếp nhận, số tiền yêu cầu, trạng thái, người xử lý.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Ngày bắt đầu lớn hơn ngày kết thúc: hệ thống hiển thị thông báo “Khoảng thời gian không hợp lệ”.<br>
      4a. Không có kết quả phù hợp: hệ thống hiển thị thông báo “Không tìm thấy hồ sơ phù hợp”.
    </td>
  </tr>
</table>

### Bảng 3.30: UC26 Xem chi tiết hồ sơ bồi thường

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC26</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xem chi tiết hồ sơ bồi thường</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xem toàn bộ thông tin hồ sơ: thông tin chung, thông tin y tế, chi phí, chứng từ, trạng thái, kết quả thẩm định và các yêu cầu bổ sung.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Hồ sơ cần xem đã tồn tại.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng chọn một hồ sơ trong danh sách.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở danh sách hồ sơ (hoặc kết quả tìm kiếm) và chọn một hồ sơ.<br>
      2. Hệ thống truy xuất dữ liệu hồ sơ.<br>
      3. Hệ thống hiển thị thông tin chung: mã hồ sơ, mã hồ sơ của đơn vị bảo hiểm, hợp đồng, khách hàng, loại yêu cầu, ngày tiếp nhận, ngày xảy ra sự kiện, kênh tiếp nhận, trạng thái hiện tại, người xử lý.<br>
      4. Hệ thống hiển thị thông tin y tế và danh sách chi phí (số tiền yêu cầu, được chấp nhận, bị từ chối, được duyệt).<br>
      5. Hệ thống hiển thị danh sách chứng từ đính kèm.<br>
      6. Hệ thống hiển thị kết quả thẩm định của đơn vị bảo hiểm và các yêu cầu bổ sung (nếu có).
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      2a. Không tìm thấy hồ sơ: hệ thống hiển thị thông báo “Không tìm thấy hồ sơ bồi thường”.<br>
      6a. Hồ sơ chưa gửi hoặc chưa có kết quả thẩm định: hệ thống hiển thị “Chưa có kết quả”.<br>
      6b. Có yêu cầu bổ sung đang mở: hệ thống hiển thị nổi bật nội dung yêu cầu và hạn nộp bổ sung.
    </td>
  </tr>
</table>

### Bảng 3.31: UC27 Chỉnh sửa thông tin hồ sơ bồi thường

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC27</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Chỉnh sửa thông tin hồ sơ bồi thường</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép cập nhật thông tin hồ sơ khi hồ sơ chưa được gửi cho đơn vị bảo hiểm. Sau khi gửi, chỉ được bổ sung chứng từ theo yêu cầu. Mọi thay đổi được ghi vào lịch sử xử lý.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Hồ sơ cần sửa đã tồn tại.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Chỉnh sửa” tại màn hình chi tiết hồ sơ.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở chi tiết hồ sơ và nhấn “Chỉnh sửa”.<br>
      2. Hệ thống kiểm tra hồ sơ chưa được gửi cho đơn vị bảo hiểm.<br>
      3. Hệ thống hiển thị form với thông tin chung, thông tin y tế và chi phí hiện tại đã được điền sẵn.<br>
      4. Người dùng thay đổi thông tin cần thiết và nhấn “Lưu”.<br>
      5. Hệ thống kiểm tra dữ liệu hợp lệ như khi tạo hồ sơ.<br>
      6. Hệ thống cập nhật hồ sơ và tính lại tổng số tiền yêu cầu.<br>
      7. Hệ thống ghi thay đổi vào lịch sử xử lý hồ sơ.<br>
      8. Hệ thống thông báo “Cập nhật hồ sơ thành công”.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      2a. Hồ sơ đã gửi cho đơn vị bảo hiểm và có yêu cầu bổ sung đang mở: hệ thống chỉ cho phép bổ sung chứng từ, chuyển sang UC29 – Tải lên chứng từ.<br>
      2b. Hồ sơ đã gửi và không có yêu cầu bổ sung: hệ thống hiển thị thông báo “Hồ sơ đã gửi đơn vị bảo hiểm, không thể chỉnh sửa”.<br>
      4a. Người dùng nhấn “Hủy”: hệ thống đóng form, giữ nguyên dữ liệu cũ.<br>
      5a. Dữ liệu không hợp lệ: hệ thống đánh dấu trường lỗi và yêu cầu nhập lại.
    </td>
  </tr>
</table>

### Bảng 3.32: UC28 Xem chứng từ đính kèm

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC28</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xem chứng từ đính kèm</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xem danh sách và nội dung chứng từ của hồ sơ, kèm loại chứng từ, nguồn tải lên, thời điểm tải lên và trạng thái xác minh.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Hồ sơ cần xem đã tồn tại.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng chọn mục “Chứng từ” tại màn hình chi tiết hồ sơ.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở chi tiết hồ sơ và chọn mục “Chứng từ”.<br>
      2. Hệ thống hiển thị danh sách chứng từ: loại chứng từ, tên tệp, kích thước, nguồn tải lên (khách hàng, nhân viên, đơn vị bảo hiểm), thời điểm tải lên, trạng thái xác minh, thời điểm gửi đơn vị bảo hiểm.<br>
      3. Người dùng chọn một chứng từ để xem.<br>
      4. Hệ thống kiểm tra tính toàn vẹn của tệp bằng mã băm.<br>
      5. Hệ thống hiển thị nội dung chứng từ ở chế độ xem trước.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      2a. Hồ sơ chưa có chứng từ: hệ thống hiển thị “Chưa có chứng từ đính kèm”.<br>
      4a. Mã băm không khớp: hệ thống cảnh báo “Tệp có thể đã bị thay đổi hoặc hư hỏng”.<br>
      5a. Định dạng tệp không hỗ trợ xem trước: hệ thống cho phép người dùng tải tệp về để xem.
    </td>
  </tr>
</table>

### Bảng 3.33: UC29 Tải lên chứng từ

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC29</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Cao</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Tải lên chứng từ</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép tải tệp chứng từ lên hồ sơ và chọn loại chứng từ. Hệ thống kiểm tra định dạng, dung lượng, lưu thông tin tệp và phát hiện tệp trùng.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Hồ sơ chưa gửi cho đơn vị bảo hiểm, hoặc đã gửi và đang có yêu cầu bổ sung.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng nhấn “Tải lên chứng từ” tại màn hình chi tiết hồ sơ.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở chi tiết hồ sơ và nhấn “Tải lên chứng từ”.<br>
      2. Hệ thống hiển thị form chọn tệp và loại chứng từ.<br>
      3. Người dùng chọn tệp, chọn loại chứng từ và nhấn “Tải lên”.<br>
      4. Hệ thống kiểm tra định dạng tệp (PDF, JPG, PNG…) và dung lượng tối đa cho phép.<br>
      5. Hệ thống tính mã băm SHA-256 của tệp.<br>
      6. Hệ thống kiểm tra trùng tệp trong hồ sơ dựa trên mã băm.<br>
      7. Hệ thống lưu tệp và ghi thông tin: loại chứng từ, loại tệp, kích thước, mã băm, nguồn tải lên, thời điểm tải lên, trạng thái xác minh “Chưa xác minh”.<br>
      8. Hệ thống thông báo “Tải lên thành công” và cập nhật danh sách chứng từ.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      1a. Hồ sơ đã gửi và không có yêu cầu bổ sung: hệ thống không cho tải lên và hiển thị thông báo “Hồ sơ đã gửi đơn vị bảo hiểm, không thể bổ sung chứng từ”.<br>
      4a. Sai định dạng: hệ thống hiển thị thông báo “Định dạng tệp không được hỗ trợ”.<br>
      4b. Vượt dung lượng: hệ thống hiển thị thông báo “Tệp vượt quá dung lượng cho phép”.<br>
      6a. Tệp đã tồn tại trong hồ sơ: hệ thống hiển thị thông báo “Tệp đã tồn tại trong hồ sơ” và không lưu.<br>
      7a. Lỗi khi lưu tệp: hệ thống hiển thị thông báo “Tải lên thất bại, vui lòng thử lại”.
    </td>
  </tr>
</table>

### Bảng 3.34: UC30 Xem lịch sử xử lý hồ sơ

<table border="1" cellpadding="6" cellspacing="0" style="border-collapse: collapse; width: 100%;">
  <tr>
    <td width="25%"><b>Mã Use Case</b></td>
    <td width="35%"><b>UC30</b></td>
    <td width="40%"><b>Mức độ ưu tiên:</b> Trung bình</td>
  </tr>
  <tr>
    <td><b>Tên Use Case</b></td>
    <td colspan="2">Xem lịch sử xử lý hồ sơ</td>
  </tr>
  <tr>
    <td><b>Tác nhân</b></td>
    <td colspan="2">Nhân viên xử lý bồi thường</td>
  </tr>
  <tr>
    <td><b>Mô tả chức năng</b></td>
    <td colspan="2">Cho phép xem các lần thay đổi trạng thái của hồ sơ theo thời gian: trạng thái cũ, trạng thái mới, người hoặc hệ thống thực hiện và ghi chú.</td>
  </tr>
  <tr>
    <td><b>Điều kiện tiên quyết</b></td>
    <td colspan="2">Người dùng đã đăng nhập thành công với vai trò Nhân viên xử lý bồi thường. Hồ sơ cần xem đã tồn tại.</td>
  </tr>
  <tr>
    <td><b>Trigger (Điều kiện kích hoạt)</b></td>
    <td colspan="2">Người dùng chọn mục “Lịch sử xử lý” tại màn hình chi tiết hồ sơ.</td>
  </tr>
  <tr>
    <td><b>Kịch bản chính (Luồng sự kiện chính)</b></td>
    <td colspan="2">
      1. Người dùng mở chi tiết hồ sơ và chọn mục “Lịch sử xử lý”.<br>
      2. Hệ thống truy xuất lịch sử thay đổi của hồ sơ.<br>
      3. Hệ thống hiển thị danh sách theo thứ tự thời gian: thời điểm, trạng thái cũ, trạng thái mới, loại tác nhân (nhân viên, hệ thống, đơn vị bảo hiểm), người thực hiện, ghi chú.
    </td>
  </tr>
  <tr>
    <td><b>Kịch bản phụ (Luồng thay thế)</b></td>
    <td colspan="2">
      3a. Người dùng lọc theo loại tác nhân hoặc khoảng thời gian: hệ thống hiển thị các bản ghi phù hợp.<br>
      3b. Hồ sơ mới tạo: hệ thống chỉ hiển thị bản ghi “Đã tiếp nhận” với trạng thái cũ để trống.
    </td>
  </tr>
</table>
