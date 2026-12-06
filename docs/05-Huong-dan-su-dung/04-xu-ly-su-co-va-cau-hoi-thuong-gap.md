# Chương 4 – Xử Lý Sự Cố & Câu Hỏi Thường Gặp (FAQ)

Chương này tổng hợp các thông báo lỗi phổ biến nhất trong quá trình sử dụng **Keigo Portal**, nguyên nhân theo logic hệ thống và cách khắc phục nhanh.

---

## 4.1. Bảng tra cứu lỗi thường gặp & Cách khắc phục

| Mã HTTP / Nhóm lỗi | Thông báo / Biểu hiện trên giao diện | Nguyên nhân | Cách khắc phục |
| :--- | :--- | :--- | :--- |
| **401** `AUTH_REQUIRED` / `SESSION_EXPIRED` | Hệ thống tự động đưa về màn hình đăng nhập hoặc báo *"Phiên đăng nhập đã hết hạn"* | Token hết hạn (sau 24 giờ), phiên đã bị Quản trị viên thu hồi (`REVOKED`), hoặc trình duyệt bị xóa dữ liệu phiên | Đăng nhập lại bằng tên đăng nhập và mật khẩu hợp lệ. Nếu vẫn không vào được, liên hệ Quản trị viên (`ROL001`) kiểm tra trạng thái tài khoản |
| **403** `Forbidden` | Không thấy nút *Tiền kiểm*, *Gửi DNBH*, *Tải chứng từ* hoặc bị báo *"không có quyền thực hiện thao tác"* | Tài khoản không đủ mức quyền theo ma trận RBAC (ví dụ `ROL002` hoặc `ROL005` không có quyền `CLAIMS_ASSESSMENT`) | Chuyển hồ sơ cho Chuyên viên thẩm định (`ROL003`/`ROL004`) xử lý, hoặc đề nghị Quản trị viên cấp quyền bổ sung |
| **400** Chặn chỉnh sửa | Nút *Chỉnh sửa* bị ẩn hoặc báo *"Hồ sơ đang ở trạng thái ... nên không thể chỉnh sửa"* | Hồ sơ đang ở `PendingVerification`, `SubmittedToInsurer`, `Approved`, `PartiallyApproved` hoặc `Rejected` | Chỉ sửa được hồ sơ ở 4 trạng thái: `Received`, `PreValidationOk`, `NeedMoreInfo`, `FailedSubmission`. Nếu DNBH yêu cầu sửa, hãy ghi nhận kết quả `NEED_MORE_INFO` trước |
| **400** Chặn Gửi DNBH | Nút *Gửi DNBH* bị khóa, di chuột hiện *"Hồ sơ cần đạt tiền kiểm trước khi gửi sang DNBH"* | Hồ sơ chưa ở trạng thái `PreValidationOk` (ví dụ mới tạo `Received`, vừa sửa lại thông tin, hoặc đang `NeedMoreInfo`) | Chạy **Tiền kiểm tra** và đảm bảo đạt 0 lỗi (`PreValidationOk`) rồi mới bấm **Gửi DNBH** |
| **400** Chặn Ghi kết quả DNBH | Không thể lưu kết quả thẩm định DNBH | Hồ sơ chưa có lượt gửi thành công (`Sent` / `Acknowledged`) hoặc đang chờ gửi lại | Phải hoàn thành Bước 2 (*Gửi DNBH*) thành công trước khi thực hiện Bước 3 (*Xác nhận kết quả DNBH*) |
| **Lỗi Tiền kiểm** Nhóm 1 (NĐ 13) | *"Khách hàng chưa hoàn tất ký thỏa thuận đồng thuận..."* hoặc *"Thiếu số CCCD"* | Cột `ThoiGianDongY`, `PhienBanDongY` hoặc `SoCCCD` của khách hàng bị trống | Thu thập Phiếu đồng thuận **BM02** từ khách hàng và cập nhật thông tin khách hàng/hợp đồng tại tab *Danh mục* (hoặc Import có cột *Phiên bản đồng thuận*), sau đó chạy tiền kiểm lại |
| **Lỗi Tiền kiểm** Nhóm 2 (Hợp đồng) | *"Hợp đồng bảo hiểm không ở trạng thái hiệu lực"* hoặc *"Ngày sự kiện nằm ngoài thời hạn hợp đồng"* | Hợp đồng đang `SUSPENDED`/`EXPIRED` hoặc `NgaySuCo` không nằm giữa `NgayBatDau` và `NgayKetThuc` | Đối chiếu lại ngày khám trên chứng từ y tế (chỉnh sửa hồ sơ nếu nhập nhầm) hoặc kiểm tra trạng thái hợp đồng tại tab *Danh mục › Hợp đồng* |
| **Lỗi Tiền kiểm** Nhóm 3 (ICD-10) | *"Mã chẩn đoán bệnh không đúng định dạng ICD-10"* | Mã bệnh không khớp chuẩn `^[A-Z][0-9]{2}(\.[0-9]{1,2})?$` (ví dụ gõ `K2` hoặc `K29.123`) | Mở *Chỉnh sửa hồ sơ*, chọn lại mã bệnh chuẩn từ danh mục ICD-10 (VD: `K29.7`, `A09`, `K35.8`) |
| **Lỗi Tiền kiểm** Nhóm 4 (Chi phí) | *"Tổng chi tiết các khoản chi phí không khớp với tổng tiền yêu cầu"* | Tổng các dòng trong `ChiPhiBoiThuong` lệch quá 1 đồng so với `SoTienYeuCau` của hồ sơ | Mở *Chỉnh sửa hồ sơ* và bấm **Lưu** để hệ thống tính đồng bộ lại tổng tiền từ bảng kê chi phí |
| **Lỗi Tiền kiểm** Nhóm 5 (Chứng từ) | *"Thiếu hóa đơn tài chính"* hoặc *"Thiếu chứng từ y tế hợp lệ"* | Chưa tải lên đủ bộ tối thiểu, hoặc chứng từ đã tải lên bị đánh dấu `REJECTED` (hoặc gán nhầm loại `OTHER`) | Tải lên đúng loại `FINANCIAL_INVOICE` và ít nhất 01 chứng từ y tế hợp lệ (`MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT`, `TEST_RESULT`), sau đó chạy tiền kiểm lại |
| **Lỗi tải chứng từ** Trùng SHA-256 | *"Tệp này đã được tải lên trước đó cho chính hồ sơ này"* | Tệp tải lên có nội dung giống hệt 100% với một chứng từ đã có trong cùng hồ sơ | Không cần tải trùng; kiểm tra lại danh sách chứng từ hiện có của hồ sơ |
| **Cảnh báo** Trùng SHA-256 khác hồ sơ | *"Cảnh báo: Tệp này có nội dung trùng khớp hoàn toàn với chứng từ thuộc hồ sơ CLM-..."* | Khách hàng nộp cùng 1 file hóa đơn/chứng từ cho 2 hồ sơ khác nhau | Đối chiếu với hồ sơ bị trùng để phát hiện nộp trùng hoặc gian lận. Nếu trùng không hợp lệ, bấm **Từ chối (`REJECTED`)** chứng từ này |
| **Lỗi Import** Định dạng / Dữ liệu dòng | *"Định dạng tệp không được hỗ trợ"* hoặc báo `lỗi X/Y dòng` | Tệp không phải `.xlsx`/`.csv`, vượt quá 10 MB, thiếu cột bắt buộc, mã DNBH không tồn tại hoặc ngày kết thúc < ngày bắt đầu | Tải lại **Tệp mẫu (Template)** từ Portal, kiểm tra các dòng được báo lỗi trong bảng kết quả Import và nạp lại riêng các dòng đã sửa |

---

## 4.2. Câu hỏi thường gặp (FAQ)

### 1. Vì sao sau khi tôi chỉnh sửa hồ sơ đang ở trạng thái *Đạt tiền kiểm*, nút *Gửi DNBH* lại bị khóa?
Đây là cơ chế kiểm soát chất lượng bắt buộc của hệ thống. Khi bạn sửa thông tin hồ sơ đang ở `PreValidationOk` (ví dụ đổi bảng kê chi phí, đổi ngày khám hoặc đổi hợp đồng), hồ sơ sẽ tự động quay về trạng thái **`Received`** (*Mới tiếp nhận*). Bạn chỉ cần nhấn **Tiền kiểm tra** lại một lần nữa để xác nhận dữ liệu mới vẫn hợp lệ, nút **Gửi DNBH** sẽ mở lại ngay.

### 2. Chứng từ đang ở trạng thái `PENDING` (chưa bấm *Xác thực*) có vượt qua Tiền kiểm không?
**Có.** Tiền kiểm chỉ loại trừ các chứng từ bị đánh dấu **`REJECTED`** (không hợp lệ). Tuy nhiên hệ thống sẽ hiện cảnh báo màu vàng (*"Còn N chứng từ đang ở trạng thái chờ nhân viên xác minh"*). Bạn vẫn nên rà soát và bấm **Xác thực** hoặc **Xác thực tất cả** trước khi gửi sang DNBH để giảm rủi ro bị DNBH trả về yêu cầu bổ sung.

### 3. Khi DNBH trả về `NEED_MORE_INFO`, tôi có thể bấm *Gửi lại DNBH* ngay được không?
**Không.** Khi DNBH yêu cầu bổ sung, hồ sơ chuyển sang `NeedMoreInfo`. Bạn cần thực hiện đúng trình tự: **(1)** Tải chứng từ bổ sung / chỉnh sửa thông tin → **(2)** Chạy lại **Tiền kiểm tra** để hồ sơ đạt `PreValidationOk` → **(3)** Bấm **Gửi lại DNBH**. Khi gửi lại thành công, hệ thống tự động tạo lượt gửi kế tiếp và đóng yêu cầu bổ sung cũ (`Open` → `Resolved`).

### 4. Tại sao hồ sơ mẫu ban đầu trong hệ thống vẫn xem trước được chứng từ dù chưa tải file mới?
Đối với dữ liệu khởi tạo mẫu (`seed_data_vi.sql`) không đính kèm tệp vật lý riêng trên ổ đĩa, máy chủ sẽ tự động trả về **tệp chứng từ mẫu thay thế** (gắn header `X-Document-Sample: true`) để phục vụ xem trước và kiểm thử giao diện. Các tệp do nhân viên tải lên thực tế được lưu tại thư mục `uploads/claims/YYYY/MM/<MaYCBT>/`.

### 5. Lỡ bấm *Gửi DNBH* hai lần liên tiếp có tạo ra 2 lượt gửi trùng không?
**Không.** Hệ thống tích hợp cơ chế chống gửi trùng (Idempotency). Nếu hồ sơ đã ở trạng thái `SubmittedToInsurer` với lượt gửi gần nhất đang chờ phản hồi (`Sent`/`Acknowledged`), yêu cầu gửi lại sẽ bị bỏ qua an toàn (`alreadySubmitted: true`) và không phát sinh lượt gửi hay log dư thừa.
