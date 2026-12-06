# Chương 2 – Hướng Dẫn Nghiệp Vụ Hồ Sơ Bồi Thường

Chương này hướng dẫn chi tiết toàn bộ quy trình tác nghiệp hằng ngày trên 4 tab nghiệp vụ: **Tổng quan**, **Nộp hồ sơ mới**, **Hồ sơ bồi thường** và **Lịch sử xử lý**.

---

## 2.1. Tab Tổng quan (Dashboard)

Ngay sau khi đăng nhập, hệ thống mở mặc định tab **Tổng quan** gồm:

1. **4 thẻ chỉ số KPI chính:**
   - **Tổng hồ sơ:** Tổng số hồ sơ trong hệ thống kèm tổng số tiền yêu cầu bồi thường.
   - **Đang xử lý:** Số lượng hồ sơ đang trong quy trình nội bộ và đang chờ phản hồi từ DNBH.
   - **Cần bổ sung:** Số lượng hồ sơ ở trạng thái `NeedMoreInfo` đang chờ khách hàng cập nhật chứng từ/thông tin.
   - **Đã duyệt chi trả:** Số lượng hồ sơ được duyệt (toàn bộ hoặc một phần) kèm tổng số tiền đã duyệt chi trả.
2. **Bảng Hồ sơ gần đây:** Hiển thị các hồ sơ nộp mới nhất kèm nút xem chi tiết nhanh. Nhấn **Xem tất cả** để chuyển sang tab *Hồ sơ bồi thường*, hoặc nhấn **+ Nộp hồ sơ** để tạo hồ sơ mới ngay.

---

## 2.2. Tab Nộp hồ sơ mới

> **Quyền yêu cầu:** `CLAIMS_INTAKE ≥ CREATE` (tất cả 5 vai trò mặc định đều thực hiện được).

### Các bước tạo hồ sơ mới

1. Chọn **Nộp hồ sơ mới** trên thanh Sidebar.
2. **Chọn Hợp đồng bảo hiểm:** Chọn hợp đồng của khách hàng từ danh sách (hệ thống tự động liên kết Doanh nghiệp Bảo hiểm tương ứng với hợp đồng).
3. **Nhập thông tin khám chữa bệnh:**
   - Chọn **Cơ sở y tế** khám/điều trị.
   - Chọn **Loại điều trị**: Ngoại trú (`OUTPATIENT`), Nội trú (`INPATIENT`), Nha khoa (`DENTAL`) hoặc Thai sản (`MATERNITY`).
   - Chọn **Ngày khám / ngày sự kiện** và **Ngày nhập viện / xuất viện** *(nếu điều trị nội trú)*.
   - Tìm và chọn **Mã chẩn đoán ICD-10** từ danh mục chuẩn, nhập **Mô tả chẩn đoán** và ghi chú tóm tắt.
4. **Kê khai Bảng kê chi phí:**
   - Nhập ít nhất **01 khoản mục chi phí** có tên khoản mục khác rỗng và số tiền `> 0`.
   - Có thể nhấn thêm dòng để kê khai nhiều khoản (tiền khám, tiền thuốc, tiền phòng, phẫu thuật...). **Tổng số tiền yêu cầu** được hệ thống tự động cộng dồn từ các dòng.
5. **Đính kèm chứng từ ban đầu (tùy chọn):** Chọn các tệp hóa đơn, toa thuốc, giấy ra viện (định dạng `JPG`, `PNG`, `WEBP`, `GIF`, `PDF`, `DOC`, `DOCX`; tối đa **25 MB/tệp**).
6. Nhấn nút **Nộp hồ sơ**. Hệ thống tự động sinh mã `CLMnnn`, số hồ sơ `CLM-YYYYMMDD-nnnn`, khởi tạo trạng thái **`Received`** (*Mới tiếp nhận*) và ghi nhận nhật ký đầu tiên vào lịch sử xử lý.

---

## 2.3. Tab Hồ sơ bồi thường: Tra cứu, Lọc & Xuất danh sách

1. **Tìm kiếm nhanh:** Nhập từ khóa vào ô tìm kiếm để lọc theo **Số hồ sơ (`SoYCBT`)**, **Tên khách hàng** hoặc **Số hợp đồng**.
2. **Lọc theo trạng thái:** Chọn *Tất cả* hoặc 1 trong **9 trạng thái vòng đời chuẩn**:
   - `Mới tiếp nhận` (`Received`)
   - `Chờ kiểm tra` (`PendingVerification`)
   - `Đạt tiền kiểm` (`PreValidationOk`)
   - `Cần bổ sung` (`NeedMoreInfo`)
   - `Đã gửi DNBH` (`SubmittedToInsurer`)
   - `Lỗi gửi DNBH` (`FailedSubmission`)
   - `Đã duyệt` (`Approved`)
   - `Duyệt một phần` (`PartiallyApproved`)
   - `Từ chối` (`Rejected`)
3. **Xuất danh sách (Export):** Nhấn nút xuất **Excel (`.xlsx`)** hoặc **CSV (`.csv`)**. Tệp tải về (`danh-sach-ho-so-boi-thuong-YYYY-MM-DD.xlsx/csv`) giữ đúng bộ lọc hiện tại và bao gồm 16 cột thông tin chi tiết.

> [!NOTE]
> Tệp xuất danh sách có chứa cột **Số CCCD** của khách hàng. Nhân viên có trách nhiệm bảo mật tệp sau khi tải về theo quy định Nghị định 13/2023/NĐ-CP.

---

## 2.4. Màn hình Chi tiết hồ sơ & Quy trình xử lý 3 bước

Nhấn vào một dòng hồ sơ trong danh sách để mở màn hình **Chi tiết hồ sơ bồi thường**. Màn hình hiển thị đầy đủ 6 khối dữ liệu: *Thông tin hồ sơ*, *Hợp đồng & Khách hàng*, *Bệnh án & CSYT*, *Bảng kê chi phí*, *Chứng từ đính kèm* và *Thanh tiến trình 3 bước liên thông DNBH*.

```mermaid
flowchart LR
    S0["Hồ sơ Received<br/>(hoặc NeedMoreInfo)"] --> S1["Bước 1: Tiền kiểm tra<br/>(Pre-validation)"]
    S1 -- Đạt --> S2["PreValidationOk<br/>Bước 2: Gửi DNBH"]
    S1 -- Không đạt --> NMI["NeedMoreInfo<br/>Sửa / Bổ sung chứng từ"]
    NMI --> S1
    S2 --> S3["SubmittedToInsurer<br/>Bước 3: Xác nhận kết quả DNBH"]
    S3 --> END["Approved / PartiallyApproved /<br/>Rejected / NeedMoreInfo"]
```

### A. Chỉnh sửa thông tin hồ sơ

- **Khi nào được phép sửa:** Nút **Chỉnh sửa** chỉ hiển thị khi hồ sơ đang ở 1 trong 4 trạng thái: **`Received`**, **`PreValidationOk`**, **`NeedMoreInfo`** hoặc **`FailedSubmission`**. Hồ sơ đã gửi sang DNBH hoặc đã có quyết định cuối cùng sẽ bị khóa chỉnh sửa.
- **Thao tác:** Nhấn **Chỉnh sửa**, cập nhật thông tin hợp đồng, bệnh án/ICD-10 hoặc thêm/sửa/xóa dòng trong bảng kê chi phí (phải còn ít nhất 1 khoản mục hợp lệ), rồi nhấn **Lưu thay đổi**.
- **Lưu ý quan trọng:** Nếu bạn chỉnh sửa một hồ sơ đang ở trạng thái **`PreValidationOk`**, hệ thống sẽ tự động đưa hồ sơ quay về **`Received`** để bắt buộc chạy lại **Tiền kiểm tra** trước khi gửi DNBH.

### B. Quản lý & Xác thực chứng từ đính kèm

> **Quyền yêu cầu:** `CLAIMS_ASSESSMENT ≥ EXECUTE` (`ROL001`, `ROL003`, `ROL004`) cho thao tác tải lên & xác thực. Mọi tài khoản đăng nhập đều có thể xem nội dung tệp.

1. **Tải chứng từ mới:** Tại khung *Chứng từ đính kèm*, chọn **Loại chứng từ** (`FINANCIAL_INVOICE`, `MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT`, `TEST_RESULT`, `OTHER`), chọn **Nguồn tải lên** (`customer` / `employee` / `insurer`), chọn tệp (≤ 25 MB) và nhấn **Tải lên**.
   - Hệ thống tự động tính mã băm **SHA-256** để chống trùng hóa đơn:
     - Nếu trùng tệp đã có trong **chính hồ sơ này** → Hệ thống từ chối lưu.
     - Nếu trùng tệp thuộc **một hồ sơ khác** → Hệ thống vẫn lưu nhưng hiển thị **Cảnh báo trùng lặp** để chuyên viên kiểm tra nguy cơ gian lận.
2. **Xem trước chứng từ:** Nhấn nút xem trên dòng chứng từ để mở hộp thoại xem ảnh/PDF trực tiếp hoặc tải về.
3. **Xác thực chứng từ:**
   - Nhấn **Xác thực** (`VERIFIED`) khi chứng từ rõ nét, đúng thông tin.
   - Nhấn **Từ chối** (`REJECTED`) và nhập lý do (ví dụ: *"Hóa đơn mờ, thiếu dấu mộc"*) khi chứng từ không đạt. *(Chứng từ `REJECTED` sẽ bị loại khỏi điều kiện tiền kiểm.)*
   - Nhấn **Đặt lại** để đưa chứng từ về trạng thái `PENDING`.
   - Nhấn **Xác thực tất cả** để chuyển đồng loạt mọi chứng từ `PENDING` của hồ sơ sang `VERIFIED`.

### C. Bước 1 – Chạy Tiền kiểm tra (Pre-validation)

1. Nhấn nút **Tiền kiểm tra** trên thanh công cụ (chỉ khả dụng khi hồ sơ chưa gửi DNBH và chưa chốt kết quả).
2. Hệ thống tự động rà soát **5 nhóm điều kiện chặn** (Đồng thuận & CCCD, Hiệu lực & thời hạn hợp đồng, Bệnh án & mã ICD-10, Đối soát tổng tiền dung sai ≤ 1 đ, Chứng từ tối thiểu gồm Hóa đơn + ≥ 1 chứng từ y tế) và **3 nhóm cảnh báo khuyến nghị** (chi tiết xem [BM03](../03-Bieu-mau-nghiep-vu/BM03-bang-kiem-tien-kiem-ho-so-boi-thuong.md)).
3. Đọc hộp kết quả Pre-validation:
   - **Nếu ĐẠT (0 lỗi):** Hồ sơ chuyển sang **`PreValidationOk`** (*Đạt tiền kiểm*), nút **Gửi DNBH** được mở khóa.
   - **Nếu KHÔNG ĐẠT (≥ 1 lỗi):** Hồ sơ chuyển sang **`NeedMoreInfo`** (*Cần bổ sung*). Danh sách lỗi chi tiết hiển thị ngay trên màn hình để nhân viên liên hệ khách hàng bổ sung (theo [BM04](../03-Bieu-mau-nghiep-vu/BM04-thong-bao-yeu-cau-bo-sung-chung-tu.md)), sau đó chạy lại **Tiền kiểm tra**.

### D. Bước 2 – Gửi hồ sơ sang DNBH (Outbound)

1. Khi hồ sơ ở trạng thái **`PreValidationOk`**, nhấn nút **Gửi DNBH** (hoặc **Gửi lại DNBH** nếu hồ sơ từng bị DNBH yêu cầu bổ sung trước đó).
2. Hệ thống tự động tạo lượt gửi mới trong `LuotGuiBoiThuong`, sinh mã tham chiếu DNBH (`<KyHieuNBH>-REF-...`), khóa chống gửi trùng (`IDEMP-...`), đóng các yêu cầu bổ sung đang mở (`Open` → `Resolved`), ghi Log API Outbound và chuyển trạng thái hồ sơ sang **`SubmittedToInsurer`** (*Đã gửi DNBH*).
3. Nút **Gửi DNBH** sẽ chuyển sang trạng thái khóa *"Đã gửi DNBH (Chờ phản hồi)"* để tránh bấm gửi trùng.

### E. Bước 3 – Xác nhận / Cập nhật kết quả DNBH (Inbound)

1. Khi hồ sơ đã được gửi thành công sang DNBH, nhấn nút **Xác nhận kết quả DNBH** (hoặc **Cập nhật kết quả DNBH** nếu đã từng ghi nhận trước đó).
2. Trong hộp thoại kết quả DNBH:
   - Chọn **Quyết định thẩm định**:
     - `APPROVED` (*Đã duyệt*): Hệ thống tự động điền mức duyệt **100%** cho toàn bộ khoản mục.
     - `PARTIALLY_APPROVED` (*Duyệt một phần*): Nhập **Tiền hợp lệ** và **Tiền được duyệt** cho từng khoản mục (hoặc dùng nút điền nhanh **80%**, tự làm tròn đến nghìn đồng), kèm lý do cho các khoản bị giảm trừ. Tiền từ chối tự động tính bằng `Tiền yêu cầu − Tiền được duyệt`.
     - `REJECTED` (*Từ chối*): Hệ thống tự điền mức duyệt **0 đ**. **Bắt buộc** nhập lý do từ chối.
     - `NEED_MORE_INFO` (*Yêu cầu bổ sung*): Bảng đối soát chi phí được ẩn đi; **bắt buộc** nhập nội dung yêu cầu bổ sung và chọn **Hạn bổ sung** (mặc định là ngày hiện tại + 14 ngày).
   - Nhập/kiểm tra **Mã tham chiếu DNBH** và **Lý do / Ghi chú chung**.
3. Nhấn **Lưu kết quả**. Hệ thống cập nhật trạng thái hồ sơ, lưu phản hồi DNBH, ghi Log API Inbound và cập nhật dòng thời gian xử lý.

---

## 2.5. Tab Lịch sử xử lý (Audit Log & Liên thông DNBH)

Tab **Lịch sử xử lý** giúp truy vết toàn diện vòng đời của từng hồ sơ theo thời gian thực:

1. **Danh sách hồ sơ bên trái:** Hỗ trợ lọc theo trạng thái và tìm kiếm theo Số hồ sơ, Tên khách hàng, Số hợp đồng, Mã tham chiếu DNBH hoặc Mã hệ thống `MaYCBT`. Hồ sơ vừa có thao tác gần nhất tự động nổi lên đầu danh sách. Nhấn **Xem lịch sử** trên dòng cần tra cứu.
2. **Khung chi tiết bên phải gồm 3 sub-tab:**
   - **Lịch sử xử lý:** Hiển thị dòng thời gian hợp nhất theo thứ tự mới nhất ở trên cùng (gộp nhật ký trạng thái/chứng từ, lượt gửi DNBH, phản hồi DNBH, yêu cầu bổ sung và các log lỗi HTTP ≥ 400). Sử dụng 4 nút lọc nhanh theo tác nhân: **Tất cả**, **Nhân viên**, **Hệ thống**, **DNBH**.
   - **Liên thông DNBH:** Hiển thị các bảng chi tiết *Lượt gửi DNBH*, *Phản hồi thẩm định* (kèm nút xem JSON gốc) và *Yêu cầu bổ sung thông tin*.
   - **Log API:** Hiển thị toàn bộ nhật ký kỹ thuật Outbound/Inbound (phương thức HTTP, Endpoint, mã trạng thái HTTP, độ trễ `ms`, Mã tương quan `MaTuongQuan` và nội dung payload phục vụ đối soát kỹ thuật).
