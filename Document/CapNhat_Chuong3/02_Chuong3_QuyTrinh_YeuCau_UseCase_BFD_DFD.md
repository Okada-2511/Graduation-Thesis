# CHƯƠNG 3: PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

*(Nội dung đã chuẩn hóa đồng bộ với hệ thống Web thực tế — bao gồm phần đã lập trình hoàn chỉnh và các chức năng mở rộng thuộc lộ trình phát triển)*

---

## 3.1. Quy trình bồi thường bảo hiểm trên hệ thống trung gian

Tùy loại hình bảo hiểm, điều khoản hợp đồng và quy trình của từng doanh nghiệp bảo hiểm (DNBH), các bước giải quyết bồi thường có thể có sự khác biệt nhất định. Với mô hình đơn vị trung gian kết nối giữa Khách hàng và các Doanh nghiệp bảo hiểm theo phương thức thanh toán hoàn trả (Reimbursement) tại Công ty TNHH Affina Việt Nam, quy trình nghiệp vụ tổng quát trên hệ thống gồm 5 bước khép kín sau:

```mermaid
flowchart LR
    B1["Bước 1: Tiếp nhận yêu cầu bồi thường (Received)"] --> B2["Bước 2: Xác thực chứng từ & Tiền kiểm tự động (PreValidationOk / NeedMoreInfo)"]
    B2 -->|Đạt tiền kiểm| B3["Bước 3: Chuyển hồ sơ sang DNBH qua API (SubmittedToInsurer)"]
    B2 -->|Thiếu/Lỗi chứng từ| B1
    B3 --> B4["Bước 4: Tiếp nhận kết quả thẩm định & Đối soát chi phí (Inbound)"]
    B4 -->|DNBH yêu cầu bổ sung InfoRequest| B2
    B4 -->|Approved / PartiallyApproved / Rejected| B5["Bước 5: Thông báo kết quả & Lưu trữ thống kê"]
```

### Bước 1: Tiếp nhận yêu cầu bồi thường
Khi xảy ra sự kiện bảo hiểm, khách hàng hoặc người được ủy quyền gửi thông báo và nộp hồ sơ yêu cầu giải quyết quyền lợi bảo hiểm cho đơn vị trung gian qua cổng trực tuyến hoặc quầy tiếp nhận. Thông tin ban đầu gồm thông tin định danh khách hàng, số hợp đồng bảo hiểm tham chiếu, doanh nghiệp bảo hiểm phát hành, cơ sở y tế khám chữa bệnh, thời điểm xảy ra sự kiện, chẩn đoán y khoa ban đầu (theo mã bệnh chuẩn ICD-10) và bảng kê chi tiết các khoản mục chi phí yêu cầu hoàn trả.

Ở giai đoạn này, nhân viên tiếp nhận kiểm tra sự tồn tại của hợp đồng, ghi nhận đầy đủ thông tin vào hệ thống (khởi tạo đồng bộ bản ghi hồ sơ `Claim`, bệnh án `MedicalRecord` và các khoản mục chi phí `ClaimExpense` trong cùng một giao dịch cơ sở dữ liệu). Hệ thống tự động cấp mã định danh hồ sơ nội bộ duy nhất (`ClaimNumber`, ví dụ: `CLM-20260315-0030`), đặt trạng thái ban đầu là **Mới tiếp nhận (`Received`)**, phân công chuyên viên thụ lý (`AssignedTo`), ghi nhận trạng thái khách hàng đồng thuận chia sẻ dữ liệu cá nhân và dữ liệu sức khỏe nhạy cảm theo Nghị định 13/2023/NĐ-CP (`ConsentAt`, `ConsentVersion`), đồng thời lưu dấu mốc khởi tạo đầu tiên vào lịch sử xử lý hồ sơ (`ClaimHistory`).

### Bước 2: Kiểm tra, xác thực chứng từ và tiền kiểm tự động (Pre-validation)
Sau khi tiếp nhận, các tài liệu đính kèm của hồ sơ (hóa đơn tài chính GTGT/hóa đơn điện tử, toa thuốc, giấy ra viện, kết quả xét nghiệm, chẩn đoán hình ảnh...) được tải lên hệ thống. Ngay khi tiếp nhận tệp tin, hệ thống tự động kiểm tra định dạng MIME, dung lượng cho phép (tối đa 25MB), tính toán **mã băm mật mã `SHA-256` (`FileHash`)** để xác thực tính toàn vẹn và đối chiếu phát hiện chứng từ nộp trùng lặp (chặn tải trùng trong cùng hồ sơ và cảnh báo gian lận nếu trùng khớp với chứng từ của hồ sơ khác). Chuyên viên thẩm định xem trước trực tiếp nội dung chứng từ và đánh dấu xác minh hợp lệ (`VERIFIED`) hoặc từ chối chứng từ mờ/sai quy cách (`REJECTED`).

Đơn vị trung gian không trực tiếp phán quyết quyền lợi hay chi trả thay doanh nghiệp bảo hiểm, mà thực hiện bước **Tiền kiểm tra sơ bộ tự động (`Pre-validation Engine`)** qua 5 nhóm quy tắc nghiệp vụ:
1. Khách hàng đã có số định danh cá nhân (CCCD/CMND) và đã xác nhận thỏa thuận đồng thuận chia sẻ dữ liệu cá nhân (`ConsentAt` và `ConsentVersion` hợp lệ).
2. Hợp đồng bảo hiểm đang ở trạng thái còn hiệu lực (`EFFECTIVE`) và ngày xảy ra sự kiện bảo hiểm (`IncidentDate`) nằm trong thời hạn hợp đồng (`StartDate` đến `EndDate`).
3. Hồ sơ y tế có đầy đủ ngày khám/nhập viện và mã chẩn đoán bệnh tuân thủ đúng chuẩn phân loại quốc tế ICD-10.
4. Tổng số tiền của tất cả các dòng chi phí chi tiết (`ClaimExpense.RequestedAmount`) khớp chính xác với tổng số tiền yêu cầu bồi thường của hồ sơ (`Claim.ClaimAmount`).
5. Danh mục chứng từ hợp lệ (không bị đánh dấu `REJECTED`) có tối thiểu 01 Hóa đơn tài chính (`FINANCIAL_INVOICE`) và 01 Chứng từ chuyên môn y tế (`MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT` hoặc `TEST_RESULT`).

Nếu phát hiện vi phạm, hệ thống liệt kê chi tiết từng lỗi thiếu sót và tự động chuyển hồ sơ sang trạng thái **Cần bổ sung (`NeedMoreInfo`)** để yêu cầu khách hàng hoàn thiện. Khi vượt qua toàn bộ quy tắc kiểm tra, hồ sơ chuyển sang trạng thái **Đạt tiền kiểm (`PreValidationOk`)**, sẵn sàng chuyển giao cho đối tác bảo hiểm.

### Bước 3: Chuyển hồ sơ cho doanh nghiệp bảo hiểm (Outbound Submission)
Hồ sơ hoàn chỉnh ở trạng thái đạt tiền kiểm được hệ thống đóng gói chuẩn hóa (bao gồm thông tin hồ sơ, hợp đồng, chẩn đoán ICD-10, ánh xạ mã cơ sở y tế `ProviderCodeMapping`, bảng kê chi phí và chứng từ đính kèm) để gửi sang cổng API của doanh nghiệp bảo hiểm đối tác. Mỗi lượt gửi được ghi nhận thành một phiên giao dịch độc lập trong bảng `ClaimSubmission`, đính kèm **khóa chống gửi lặp (`IdempotencyKey`)**, mã băm kiểm soát toàn vẹn gói tin (`RequestPayloadHash` SHA-256), số thứ tự lần thử gửi (`AttemptNo`) và dấu thời gian gửi (`SubmittedAt`).

Khi doanh nghiệp bảo hiểm tiếp nhận thành công, hệ thống lưu mã hồ sơ tham chiếu do đối tác cấp (`InsurerClaimRef`), cập nhật dấu thời gian gửi chứng từ (`SentToInsurerAt`) và chuyển trạng thái hồ sơ sang **Đã gửi DNBH (`SubmittedToInsurer`)**. Trường hợp gặp sự cố kết nối tạm thời (như lỗi mạng, HTTP 502/504 Gateway Timeout hoặc hệ thống đối tác bảo trì), hệ thống ghi nhận trạng thái gửi lỗi (`Failed` / `FailedSubmission`), lưu thông báo lỗi và hỗ trợ cơ chế thử gửi lại (`Retry`) mà không tạo hồ sơ trùng lặp bên phía đối tác. Toàn bộ gói tin yêu cầu và phản hồi kỹ thuật được lưu vết vào sổ nhật ký tích hợp (`IntegrationLog` chiều `Outbound`) kèm mã tương quan `CorrelationID` và độ trễ `LatencyMs`.

### Bước 4: Tiếp nhận kết quả thẩm định, đối soát chi phí và xử lý yêu cầu bổ sung (Inbound)
Doanh nghiệp bảo hiểm thực hiện thẩm định chuyên môn dựa trên hợp đồng, quy tắc bảo hiểm và bộ chứng từ, sau đó phản hồi kết quả về hệ thống (qua Webhook/Callback hoặc xác nhận đối soát Inbound). Quyết định thẩm định (`InsurerResponse`) thuộc một trong bốn trường hợp: **Chấp thuận toàn bộ (`Approved`)**, **Chấp thuận một phần (`Partially approved`)**, **Từ chối bồi thường (`Rejected`)** hoặc **Yêu cầu bổ sung thông tin (`Need more info`)**.

Hệ thống ghi nhận nguyên văn gói tin phản hồi (`RawPayload`), đồng thời thực hiện đối soát chi tiết tới từng khoản mục trong bảng `ClaimExpense` (cập nhật số tiền đủ điều kiện `EligibleAmount`, số tiền được duyệt `ApprovedAmount`, số tiền từ chối `RejectedAmount` và lý do cụ thể `Reason`). Nếu DNBH yêu cầu bổ sung chứng từ, hệ thống tự động khởi tạo phiếu yêu cầu bổ sung (`InfoRequest`) ở trạng thái mở (`Open`) kèm hạn chót nộp bổ sung (`DueDate`) và chuyển hồ sơ về trạng thái `NeedMoreInfo`; ngay khi nhân viên thu thập đủ tài liệu từ khách hàng và gửi lại sang DNBH, các phiếu `InfoRequest` liên quan được tự động đóng lại (`Resolved`). Mọi biến động trạng thái đều được ghi nhận minh bạch vào `ClaimHistory` (phân định rõ tác nhân `Employee`, `System` hoặc `Insurer`) và `IntegrationLog` chiều `Inbound`.

### Bước 5: Thông báo kết quả cho khách hàng và hoàn tất lưu trữ, thống kê
Sau khi có quyết định thẩm định cuối cùng từ doanh nghiệp bảo hiểm (`Approved`, `PartiallyApproved` hoặc `Rejected`), nhân viên phụ trách tra cứu bảng đối soát chi tiết các khoản mục được duyệt/từ chối cùng căn cứ điều khoản bảo hiểm để thông báo và giải thích rõ ràng cho khách hàng. Việc giải ngân chi trả tiền bồi thường do doanh nghiệp bảo hiểm trực tiếp thực hiện cho người thụ hưởng theo quy định hợp đồng; đơn vị trung gian không trực tiếp chi trả thay DNBH. Hồ sơ hoàn tất được lưu trữ toàn vẹn trên hệ thống để phục vụ tổng hợp chỉ số hiệu suất vận hành (Dashboard KPI), tra cứu lịch sử kiểm toán và kết xuất báo cáo định kỳ.

---

## 3.2. Phân tích yêu cầu hệ thống

### 3.2.1. Yêu cầu chức năng

Bảng 3.1 tổng hợp đầy đủ các nhóm yêu cầu chức năng của hệ thống, bao quát cả các phân hệ nghiệp vụ cốt lõi đã vận hành và các chức năng quản trị dữ liệu tổng thể:

**Bảng 3.1: Danh sách các yêu cầu chức năng của hệ thống**

| STT | Yêu cầu chức năng | Mức độ ưu tiên |
| :---: | :--- | :---: |
| 1 | **Quản lý tài khoản người dùng:** Cho phép tạo mới tài khoản nội bộ liên kết hồ sơ nhân sự, xem chi tiết, khóa/mở khóa/ngưng kích hoạt tài khoản và đổi hoặc đặt lại mật khẩu an toàn (băm SHA-256). | Cao |
| 2 | **Phân quyền người dùng linh hoạt:** Quản lý danh mục vai trò, cấu hình ma trận phân quyền truy cập theo 5 phân hệ nghiệp vụ cho từng vai trò (`JSONB`) và hỗ trợ gán quyền ghi đè ngoại lệ (`CustomPermissions`) cho từng tài khoản cụ thể, có cơ chế chống tự khóa quyền quản trị hệ thống. | Cao |
| 3 | **Quản lý thông tin khách hàng và đồng thuận dữ liệu:** Lưu trữ, thêm mới, chỉnh sửa, tìm kiếm thông tin khách hàng/người được bảo hiểm và quản lý lịch sử xác nhận đồng thuận chia sẻ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP (`ConsentAt`, `ConsentVersion`). | Cao |
| 4 | **Quản lý hợp đồng bảo hiểm tham chiếu:** Tạo mới, cập nhật, đồng bộ và tra cứu thông tin hợp đồng bảo hiểm, thời hạn hiệu lực, trạng thái hợp đồng, thông tin khách hàng sở hữu và danh sách các hồ sơ bồi thường phát sinh từ hợp đồng. | Cao |
| 5 | **Quản lý danh mục cơ sở y tế và doanh nghiệp bảo hiểm đối tác:** Thêm mới, cập nhật, tra cứu, lọc mạng lưới bệnh viện/phòng khám (có/không bảo lãnh viện phí) và quản lý cấu hình kết nối API, phương thức xác thực, bảng ánh xạ mã cơ sở y tế của từng DNBH đối tác mà không làm lộ khóa bí mật. | Cao |
| 6 | **Quản lý mã quyền lợi và bảng kê chi phí bồi thường:** Gắn mã nhóm quyền lợi tham chiếu (`BenefitCode`), lập bảng kê đa khoản mục chi phí yêu cầu bồi thường và đối soát chi tiết từng khoản mục (tiền yêu cầu, tiền hợp lệ, tiền duyệt, tiền từ chối, lý do) theo phán quyết của DNBH. | Cao |
| 7 | **Tiếp nhận và quản lý vòng đời hồ sơ bồi thường:** Khởi tạo hồ sơ bồi thường mới (thông tin chung, chẩn đoán y tế ICD-10, chi phí), chỉnh sửa/hủy khi chưa chuyển giao, tìm kiếm và lọc hồ sơ đa tiêu chí theo trạng thái, đối tác, khách hàng hoặc thời gian. | Cao |
| 8 | **Quản lý chứng từ đính kèm và chống trùng lặp hóa đơn:** Hỗ trợ tải lên chứng từ đa định dạng (PDF, JPG, PNG, DOC/DOCX), tự động băm `SHA-256` kiểm tra toàn vẹn và phát hiện trùng lặp chứng từ giữa các hồ sơ, xem trước trực tiếp (phóng to/thu nhỏ), tải xuống và xác thực chứng từ đơn lẻ hoặc đồng loạt. | Cao |
| 9 | **Tiền kiểm tra hồ sơ tự động (Pre-validation Engine):** Tự động kiểm tra đồng bộ hiệu lực hợp đồng, đồng thuận dữ liệu cá nhân, định dạng mã ICD-10, cân đối tổng tiền chi phí và danh mục chứng từ bắt buộc trước khi cho phép gửi sang DNBH. | Cao |
| 10 | **Liên thông API hai chiều với DNBH và quản lý yêu cầu bổ sung:** Đóng gói chuyển hồ sơ sang DNBH có khóa chống gửi trùng (`IdempotencyKey`), quản lý lượt gửi lại (`Retry`), tiếp nhận kết quả thẩm định (`InsurerResponse`) và theo dõi vòng đời phiếu yêu cầu bổ sung chứng từ (`InfoRequest`). | Cao |
| 11 | **Truy vết lịch sử xử lý và sổ nhật ký kỹ thuật API:** Ghi nhận và tra cứu dòng thời gian thay đổi trạng thái hồ sơ theo từng nhóm tác nhân (`Employee`, `System`, `Insurer`) cùng sổ nhật ký gói tin tích hợp hai chiều Outbound/Inbound (`IntegrationLog`). | Cao |
| 12 | **Thống kê KPI, cảnh báo nghiệp vụ và xuất/nhập dữ liệu:** Cung cấp bảng điều khiển Dashboard thống kê số lượng/giá trị bồi thường theo trạng thái và theo từng DNBH; hiển thị cảnh báo trực quan các hồ sơ cần bổ sung chứng từ hoặc sắp đến hạn `DueDate`; hỗ trợ xuất/nhập (Export/Import) danh sách dữ liệu và báo cáo ra định dạng Excel, CSV hoặc PDF. | Trung bình |
| 13 | **Sao lưu và phục hồi cơ sở dữ liệu:** Cho phép quản trị viên thực hiện sao lưu dữ liệu hệ thống định kỳ hoặc theo yêu cầu và phục hồi an toàn khi xảy ra sự cố, có xác thực bảo mật trước khi ghi đè. | Trung bình |

---

### 3.2.2. Yêu cầu phi chức năng

**Bảng 3.2: Danh sách các yêu cầu phi chức năng của hệ thống**

| STT | Yêu cầu phi chức năng | Mức độ ưu tiên |
| :---: | :--- | :---: |
| 1 | **Hiệu năng phản hồi:** Các thao tác tra cứu danh mục, lọc danh sách hồ sơ bồi thường, xem chi tiết hồ sơ và tổng hợp Dashboard KPI cần phản hồi trong vòng dưới 3 giây ở điều kiện tải thông thường nhờ cơ chế Connection Pool (`pg.Pool`) và hệ thống chỉ mục B-Tree tối ưu trên PostgreSQL. | Cao |
| 2 | **Bảo mật và xác thực phiên:** Người dùng bắt buộc đăng nhập hợp lệ; mật khẩu lưu trữ dưới dạng băm `SHA-256`; phiên làm việc được ký xác thực bằng chữ ký số `HMAC-SHA256` (Bearer Token có thời hạn `exp`) và các khóa tích hợp DNBH chỉ lưu dưới dạng chuỗi tham chiếu (`CredentialRef`, `WebhookSecretRef`), tuyệt đối không phơi bày ra API. | Cao |
| 3 | **Kiểm soát truy cập theo vai trò và phân hệ (RBAC/ABAC):** Mọi API nghiệp vụ và phân hệ giao diện đều được kiểm soát bởi tầng Middleware phân quyền dựa trên quyền hiệu lực (`EffectivePermissions` hợp nhất từ vai trò và quyền riêng tài khoản); có chốt chặn không cho phép tự tước quyền của Quản trị viên hệ thống cuối cùng. | Cao |
| 4 | **Bảo vệ dữ liệu cá nhân và an toàn tệp tin:** Tuân thủ Nghị định 13/2023/NĐ-CP về kiểm soát đồng thuận chia sẻ dữ liệu cá nhân/y tế; giới hạn kích thước tệp tải lên (tối đa 25MB), kiểm soát danh sách trắng MIME Type, chuẩn hóa tên tệp chống tấn công leo thang thư mục (`Path Traversal`) và gắn header `X-Content-Type-Options: nosniff`. | Cao |
| 5 | **Toàn vẹn dữ liệu:** Hệ thống đảm bảo nghiêm ngặt các ràng buộc khóa chính, khóa ngoại (`ON DELETE NO ACTION`), ràng buộc duy nhất, mã băm `SHA-256` kiểm tra toàn vẹn tệp chứng từ (`FileHash`) và toàn vẹn gói tin tích hợp (`RequestPayloadHash`). | Cao |
| 6 | **Tính nhất quán giao dịch (ACID):** Các nghiệp vụ biến đổi đa bảng (tạo hồ sơ, xác thực chứng từ, tiền kiểm, gửi DNBH, ghi nhận phán quyết thẩm định) bắt buộc thực thi trong giao dịch `BEGIN ... COMMIT / ROLLBACK` kết hợp khóa bản ghi `SELECT ... FOR UPDATE` nhằm triệt tiêu xung đột dữ liệu đồng thời. | Cao |
| 7 | **Độ tin cậy và chống gửi lặp:** Toàn bộ hàm gọi I/O, mạng và cơ sở dữ liệu đều có khối bắt lỗi `try-catch` và Middleware xử lý lỗi tập trung; cơ chế `IdempotencyKey` đảm bảo không phát sinh hồ sơ trùng lặp khi thử gửi lại (`Retry`) sang hệ thống đối tác. | Cao |
| 8 | **Khả năng sao lưu và phục hồi:** Hỗ trợ quy trình sao lưu định kỳ và phục hồi dữ liệu PostgreSQL cùng kho chứng từ đính kèm, kiểm tra tính toàn vẹn trước khi khôi phục nhằm giảm thiểu rủi ro mất mát dữ liệu. | Cao |
| 9 | **Tính dễ sử dụng (Usability):** Giao diện Web Portal trực quan, bố cục không gian làm việc tinh gọn theo từng luồng nghiệp vụ, hỗ trợ chuyển đổi chế độ Sáng/Tối (Light/Dark Mode), hiển thị thông báo rõ ràng bằng tiếng Việt và giảm thiểu thao tác thừa cho chuyên viên. | Cao |
| 10 | **Tính dễ bảo trì (Maintainability):** Mã nguồn phân tách độc lập giữa Giao diện (`public/`), Định tuyến (`routes/`), Kiểm soát trung gian (`middlewares/`), Dịch vụ nghiệp vụ (`services/`) và Lưu trữ (`config/`, `storageService.js`), giữ đầy đủ chú thích tài liệu kỹ thuật phục vụ nâng cấp. | Cao |
| 11 | **Khả năng mở rộng (Scalability):** Kiến trúc lưu trữ tệp theo chuẩn khóa đối tượng (`claims/YYYY/MM/<ClaimID>/...`) sẵn sàng chuyển đổi sang AWS S3 / MinIO và cấu hình quyền dạng `JSONB` dễ dàng mở rộng thêm phân hệ, loại hình bảo hiểm mới mà không phá vỡ cấu trúc bảng cốt lõi. | Trung bình |
| 12 | **Khả năng tương thích đa nền tảng:** Hệ thống vận hành trên nền tảng máy chủ **Node.js, Express.js** kết hợp hệ quản trị CSDL **PostgreSQL (phiên bản 13–16+)**; phía người dùng tương thích mượt mà trên mọi trình duyệt Web chuẩn HTML5/ES6+ (Chrome, Edge, Firefox, Safari) trên Windows, macOS và Linux. | Cao |
| 13 | **Khả năng truy vết toàn trình (Auditability):** Mọi thay đổi trạng thái, xác minh chứng từ, điều chỉnh số tiền duyệt và cuộc gọi API sang DNBH đều được ghi nhận đầy đủ thời gian, chủ thể và dữ liệu gốc trong `ClaimHistory` và `IntegrationLog`. | Cao |
| 14 | **Khả năng xử lý và tổng hợp dữ liệu:** Đảm bảo truy vấn lọc, phân trang và thống kê lượng lớn hồ sơ, chứng từ, nhật ký tích hợp theo nhiều chiều nghiệp vụ mà không gây nghẽn cổ chai cơ sở dữ liệu. | Trung bình |
| 15 | **Khả năng tích hợp chuẩn mở:** Thiết kế cổng giao tiếp RESTful JSON, hỗ trợ cấu hình đa chuẩn xác thực đối tác (`API_KEY`, `OAUTH2`, `MTLS`), ánh xạ mã danh mục linh hoạt (`ProviderCodeMapping` JSONB) và tiếp nhận phản hồi bất đồng bộ qua Webhook. | Cao |

---

### 3.2.3. Use case và đặc tả Use case

#### A. Các tác nhân tương tác với hệ thống

Hệ thống phân định rõ 4 nhóm tác nhân chính tương tác trực tiếp (ánh xạ tương ứng với 5 vai trò nội bộ trong bảng `Role` và hệ thống đối tác bên ngoài):

**Bảng 3.3: Danh sách các tác nhân tương tác với hệ thống**

| STT | Tác nhân | Mã vai trò ánh xạ | Vai trò và phạm vi trách nhiệm trong hệ thống |
| :---: | :--- | :---: | :--- |
| 1 | **Quản trị viên (Administrator)** | `ROL001` | Quản trị toàn bộ cấu hình hệ thống, quản lý vòng đời tài khoản nội bộ, thiết lập ma trận phân quyền theo vai trò và quyền ghi đè riêng, giám sát nhật ký tích hợp kỹ thuật và thực hiện sao lưu – phục hồi dữ liệu. |
| 2 | **Nhân viên quản lý danh mục (Catalog & Partner Officer)** | `ROL002` | Quản lý, đồng bộ, tra cứu và xuất/nhập các danh mục nền tảng gồm: Cơ sở y tế (mạng lưới bảo lãnh viện phí), Doanh nghiệp bảo hiểm đối tác (cấu hình API, ánh xạ mã CSYT) và Hợp đồng bảo hiểm tham chiếu. |
| 3 | **Nhân viên xử lý bồi thường (Claims Assessor / CSKH)** | `ROL003`, `ROL004`, `ROL005` | Tiếp nhận yêu cầu bồi thường và quản lý thông tin khách hàng; tải lên, xem và xác thực chứng từ đính kèm; chạy động cơ tiền kiểm `Pre-validation`; chuyển hồ sơ sang DNBH; đối soát kết quả thẩm định, theo dõi yêu cầu bổ sung (`InfoRequest`), xem Dashboard KPI và tra cứu lịch sử xử lý. |
| 4 | **Đơn vị bảo hiểm (Insurer System)** | Đối tác ngoài (`Insurer`) | Hệ thống công nghệ thông tin của các doanh nghiệp bảo hiểm đối tác (Bảo Việt, PVI, PTI, BIC, Liberty, Chubb...): tiếp nhận gói tin hồ sơ bồi thường qua cổng API Outbound, cấp mã tham chiếu `InsurerClaimRef` và gửi phản hồi quyết định thẩm định hoặc yêu cầu bổ sung chứng từ về hệ thống qua Webhook/API Inbound. |

---

#### B. Bảng tổng hợp danh sách Use Case toàn hệ thống (Đồng bộ chuẩn 36 Use Case)

**Bảng 3.4: Bảng tổng hợp danh sách 36 Use Case của hệ thống**

| Mã UC | Tên Use Case | Tác nhân sử dụng | Mô tả tóm tắt chức năng |
| :---: | :--- | :--- | :--- |
| **UC01** | Đăng nhập | Tất cả người dùng nội bộ | Xác thực tên đăng nhập, mật khẩu (SHA-256), kiểm tra trạng thái tài khoản, cấp Bearer Token (`HMAC-SHA256`) và phân quyền giao diện theo vai trò. |
| **UC02** | Đăng xuất | Tất cả người dùng nội bộ | Kết thúc phiên làm việc hiện tại, xóa thông tin phiên đăng nhập và điều hướng về màn hình đăng nhập. |
| **UC03** | Thêm cơ sở y tế | Quản trị viên, Nhân viên quản lý danh mục | Thêm mới bệnh viện/phòng khám vào danh mục kèm thông tin phân loại và trạng thái thuộc mạng lưới bảo lãnh viện phí. |
| **UC04** | Xem chi tiết cơ sở y tế | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường | Xem thông tin chi tiết cơ sở y tế, tình trạng bảo lãnh viện phí và danh sách mã ánh xạ tương ứng tại các DNBH. |
| **UC05** | Chỉnh sửa / Cập nhật trạng thái cơ sở y tế | Quản trị viên, Nhân viên quản lý danh mục | Cập nhật thông tin liên hệ, mạng bảo lãnh hoặc chuyển trạng thái hoạt động/tạm ngưng hợp tác (xóa mềm) của cơ sở y tế. |
| **UC06** | Tìm kiếm và tra cứu cơ sở y tế | Tất cả người dùng nội bộ | Tìm kiếm, lọc danh sách cơ sở y tế theo từ khóa tên/địa chỉ, loại hình và trạng thái bảo lãnh viện phí có phân trang. |
| **UC07** | Thêm đơn vị bảo hiểm | Quản trị viên, Nhân viên quản lý danh mục | Thêm mới đối tác DNBH kèm cấu hình endpoint API, phương thức xác thực và chuỗi tham chiếu khóa bảo mật (`CredentialRef`). |
| **UC08** | Xem chi tiết đơn vị bảo hiểm | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường | Xem thông tin đối tác DNBH, cấu hình kỹ thuật API (ẩn giá trị khóa bí mật) và bảng ánh xạ mã cơ sở y tế (`ProviderCodeMapping`). |
| **UC09** | Chỉnh sửa / Cập nhật trạng thái đơn vị bảo hiểm | Quản trị viên, Nhân viên quản lý danh mục | Cập nhật thông tin liên hệ, cấu hình tích hợp hoặc chuyển trạng thái hoạt động/bảo trì của đơn vị bảo hiểm đối tác. |
| **UC10** | Tìm kiếm và tra cứu đơn vị bảo hiểm | Tất cả người dùng nội bộ | Tra cứu danh sách doanh nghiệp bảo hiểm đối tác theo tên, mã tích hợp hoặc trạng thái kết nối. |
| **UC11** | Quản lý tài khoản | Quản trị viên | Tạo tài khoản nội bộ gắn với hồ sơ nhân viên, xem chi tiết, khóa/mở khóa/ngưng kích hoạt và đổi/đặt lại mật khẩu (`SHA-256`). |
| **UC12** | Phân quyền người dùng | Quản trị viên | Cấu hình Ma trận phân quyền mặc định theo 5 phân hệ cho từng vai trò (`Role.Permissions`) và tùy chỉnh quyền ghi đè riêng (`CustomPermissions`) cho từng tài khoản. |
| **UC13** | Sao lưu dữ liệu | Quản trị viên | Khởi tạo bản sao lưu cơ sở dữ liệu theo yêu cầu hoặc cấu hình lịch sao lưu tự động, ghi nhận lịch sử và dung lượng bản sao lưu. |
| **UC14** | Phục hồi dữ liệu | Quản trị viên | Khôi phục dữ liệu hệ thống từ bản sao lưu hợp lệ sau khi xác thực lại mật khẩu quản trị và kiểm tra tính toàn vẹn. |
| **UC15** | Thêm khách hàng | Nhân viên xử lý bồi thường | Tiếp nhận thông tin khách hàng mới, kiểm tra trùng số định danh (CCCD) và ghi nhận đồng thuận chia sẻ dữ liệu cá nhân (`ConsentAt`, `ConsentVersion`). |
| **UC16** | Chỉnh sửa / Xóa thông tin khách hàng | Nhân viên xử lý bồi thường | Cập nhật thông tin liên hệ, cập nhật phiên bản điều khoản đồng thuận mới hoặc xóa bản ghi khách hàng chưa phát sinh hợp đồng/hồ sơ. |
| **UC17** | Tìm kiếm thông tin khách hàng | Nhân viên xử lý bồi thường | Tra cứu khách hàng theo họ tên, số điện thoại, số định danh cá nhân (CCCD) hoặc địa chỉ email. |
| **UC18** | Xuất / Nhập dữ liệu khách hàng | Quản trị viên, Nhân viên xử lý bồi thường | Kết xuất danh sách khách hàng ra tệp Excel/CSV (che dữ liệu nhạy cảm theo quyền) hoặc nhập lô dữ liệu khách hàng từ tệp chuẩn. |
| **UC19** | Tạo hợp đồng bảo hiểm | Nhân viên quản lý danh mục | Tạo mới hoặc đồng bộ hợp đồng bảo hiểm tham chiếu gắn kết giữa khách hàng và doanh nghiệp bảo hiểm đối tác. |
| **UC20** | Xem chi tiết hợp đồng bảo hiểm | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường | Xem chi tiết hợp đồng, thông tin khách hàng (kèm đồng thuận NĐ13), thông tin DNBH và danh sách các hồ sơ bồi thường phát sinh từ hợp đồng. |
| **UC21** | Chỉnh sửa / Cập nhật trạng thái hợp đồng | Nhân viên quản lý danh mục | Cập nhật thời hạn hiệu lực, trạng thái hợp đồng (`EFFECTIVE`, `EXPIRED`, `SUSPENDED`) và thời điểm đồng bộ gần nhất. |
| **UC22** | Tìm kiếm hợp đồng bảo hiểm | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường | Tìm kiếm hợp đồng theo số hợp đồng nội bộ, số hợp đồng DNBH, tên khách hàng, số CCCD hoặc trạng thái hiệu lực. |
| **UC23** | Xuất / Nhập dữ liệu hợp đồng | Nhân viên quản lý danh mục | Xuất danh sách hợp đồng ra Excel/CSV theo bộ lọc hoặc nhập danh sách hợp đồng đồng bộ từ tệp dữ liệu đối tác. |
| **UC24** | Tạo hồ sơ bồi thường | Nhân viên xử lý bồi thường | Tiếp nhận yêu cầu bồi thường mới gồm thông tin chung, chẩn đoán y tế ICD-10, bảng kê đa khoản mục chi phí và chứng từ đính kèm ban đầu. |
| **UC25** | Tìm kiếm và lọc hồ sơ bồi thường | Nhân viên xử lý bồi thường | Tìm kiếm và lọc danh sách hồ sơ theo mã hồ sơ, mã tham chiếu DNBH, tên khách hàng, số hợp đồng, trạng thái vòng đời hoặc người xử lý. |
| **UC26** | Xem chi tiết hồ sơ bồi thường | Nhân viên xử lý bồi thường | Xem toàn cảnh hồ sơ: bảng đối soát chi phí, thẻ hợp đồng – khách hàng – y tế, danh sách chứng từ SHA-256, tiến trình gửi nhận DNBH, phản hồi thẩm định, yêu cầu bổ sung và lịch sử. |
| **UC27** | Chỉnh sửa / Hủy hồ sơ bồi thường | Nhân viên xử lý bồi thường | Cập nhật thông tin chung, y tế, chi phí hoặc hủy hồ sơ khi chưa gửi sang DNBH; sau khi gửi chỉ cho phép bổ sung chứng từ và lưu vết lịch sử. |
| **UC28** | Xem và tải xuống chứng từ đính kèm | Nhân viên xử lý bồi thường | Xem danh sách chứng từ, mở hộp thoại xem trước trực tiếp PDF/Ảnh (hỗ trợ phóng to/thu nhỏ) hoặc tải tệp gốc về máy. |
| **UC29** | Tải lên chứng từ đính kèm | Nhân viên xử lý bồi thường | Tải tệp chứng từ lên hồ sơ, kiểm tra định dạng/dung lượng (≤ 25MB), tính mã băm `SHA-256` chống trùng lặp hóa đơn và lưu theo chuẩn Object Key. |
| **UC30** | Xem lịch sử xử lý hồ sơ | Nhân viên xử lý bồi thường, Quản trị viên | Theo dõi dòng thời gian toàn bộ các lần chuyển đổi trạng thái và tác vụ trên hồ sơ, lọc nhanh theo nhóm tác nhân (`Employee`, `System`, `Insurer`). |
| **UC31** | Xác thực chứng từ đính kèm | Nhân viên xử lý bồi thường, Quản trị viên | Đánh giá và xác nhận tính hợp lệ của từng chứng từ (`VERIFIED` / `REJECTED` / `PENDING`) hoặc xác thực đồng loạt toàn bộ chứng từ chờ duyệt của hồ sơ. |
| **UC32** | Tiền kiểm tra hồ sơ tự động (Pre-validation) | Nhân viên xử lý bồi thường, Quản trị viên | Kích hoạt động cơ kiểm tra tự động 5 nhóm quy tắc nghiệp vụ và tự động chuyển trạng thái hồ sơ sang `PreValidationOk` hoặc `NeedMoreInfo`. |
| **UC33** | Chuyển hồ sơ sang DNBH qua API (Outbound) | Nhân viên xử lý bồi thường, Đơn vị bảo hiểm | Đóng gói gửi hồ sơ đạt tiền kiểm sang API của DNBH kèm `IdempotencyKey` chống gửi lặp, ghi nhận `InsurerClaimRef`, quản lý lượt gửi lại (`AttemptNo`) và ghi log Outbound. |
| **UC34** | Ghi nhận và đối soát kết quả thẩm định từ DNBH (Inbound) | Nhân viên xử lý bồi thường, Đơn vị bảo hiểm | Tiếp nhận và xác nhận quyết định thẩm định từ DNBH, đối soát chi tiết từng khoản mục chi phí (`ClaimExpense`), tự động sinh hoặc đóng phiếu `InfoRequest` và ghi log Inbound. |
| **UC35** | Xem bảng điều khiển thống kê KPI (Dashboard) | Tất cả người dùng nội bộ | Xem thống kê tổng quan thời gian thực về số lượng hồ sơ, tổng tiền yêu cầu, tỷ lệ duyệt/cần bổ sung/từ chối và thống kê hiệu suất theo từng DNBH. |
| **UC36** | Tra cứu nhật ký tích hợp API & Xuất báo cáo hồ sơ | Quản trị viên, Nhân viên xử lý bồi thường | Tra cứu chi tiết sổ nhật ký gói tin kỹ thuật `IntegrationLog` (chiều gọi, HTTP status, độ trễ, JSON payload) phục vụ đối soát lỗi tích hợp và kết xuất báo cáo hồ sơ ra Excel/PDF. |

---

#### C. Sơ đồ phân nhóm Use Case

```mermaid
flowchart LR
    Admin["Quản trị viên (ROL001)"]
    CatalogStaff["NV Quản lý danh mục (ROL002)"]
    ClaimStaff["NV Xử lý bồi thường (ROL003-005)"]
    InsurerSys["Hệ thống DNBH (Insurer)"]

    subgraph G1["Nhóm Xác thực & Quản trị Hệ thống"]
        UC01["UC01: Đăng nhập"]
        UC02["UC02: Đăng xuất"]
        UC11["UC11: Quản lý tài khoản"]
        UC12["UC12: Phân quyền Ma trận & Tài khoản"]
        UC13["UC13: Sao lưu dữ liệu"]
        UC14["UC14: Phục hồi dữ liệu"]
    end

    subgraph G2["Nhóm Danh mục Y tế, Đối tác & Hợp đồng"]
        UC_HCP["UC03-UC06: Quản lý & Tra cứu CSYT"]
        UC_INS["UC07-UC10: Quản lý & Tra cứu DNBH"]
        UC_POL["UC19-UC23: Quản lý, Tra cứu & Export/Import Hợp đồng"]
    end

    subgraph G3["Nhóm Quản lý Khách hàng"]
        UC_CUS["UC15-UC18: Thêm, Sửa/Xóa, Tìm & Export/Import Khách hàng"]
    end

    subgraph G4["Nhóm Nghiệp vụ Hồ sơ Bồi thường & Liên thông DNBH"]
        UC_CLM["UC24-UC27: Tạo, Tìm, Xem & Sửa/Hủy Hồ sơ"]
        UC_DOC["UC28-UC29, UC31: Tải lên SHA-256, Xem & Xác thực Chứng từ"]
        UC32["UC32: Tiền kiểm tự động (Pre-validation)"]
        UC33["UC33: Chuyển hồ sơ sang DNBH (Outbound)"]
        UC34["UC34: Ghi nhận & Đối soát kết quả DNBH (Inbound)"]
        UC_HIS["UC30, UC35, UC36: Dashboard KPI, Lịch sử & Log API / Xuất báo cáo"]
    end

    Admin --> G1
    Admin --> UC_HIS
    CatalogStaff --> G2
    ClaimStaff --> G3
    ClaimStaff --> G4
    ClaimStaff --> UC_POL
    InsurerSys --> UC33
    InsurerSys --> UC34
```

---

#### D. Đặc tả kịch bản chi tiết các Use Case (UC01 – UC36)

##### Bảng 3.5: Đặc tả Use Case UC01 – Đăng nhập
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC01 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Đăng nhập |
| **Tác nhân** | Quản trị viên, Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép người dùng nội bộ truy cập vào hệ thống Portal bằng tên đăng nhập và mật khẩu; hệ thống xác thực mật khẩu băm `SHA-256`, cấp chuỗi Bearer Token ký `HMAC-SHA256` và tải cấu hình quyền hiệu lực (`EffectivePermissions`) tương ứng. |
| **Điều kiện tiên quyết** | Người dùng đã được cấp tài khoản trong bảng `Account`; máy chủ API và cơ sở dữ liệu PostgreSQL đang hoạt động. |
| **Trigger (Kích hoạt)** | Người dùng truy cập địa chỉ Web Portal khi chưa có phiên hợp lệ hoặc mở màn hình đăng nhập. |
| **Kịch bản chính** | 1. Người dùng mở hệ thống; hệ thống hiển thị giao diện đăng nhập hai cột (hỗ trợ chế độ Sáng/Tối).<br>2. Người dùng nhập `Username`, `Password` và nhấn nút **“Đăng nhập”**.<br>3. Hệ thống gửi yêu cầu `POST /api/auth/login` và tra cứu tài khoản trong bảng `Account` kết nối `Role` và `Employee`.<br>4. Hệ thống kiểm tra trạng thái tài khoản (`AccountStatus = 'ACTIVE'`) và đối chiếu mật khẩu băm `SHA-256`.<br>5. Hệ thống cập nhật thời điểm `LastLogin`, tổng hợp quyền hiệu lực từ `Role.Permissions` và `Account.CustomPermissions`, sinh chuỗi Token `HMAC-SHA256` (hiệu lực 24 giờ).<br>6. Trình duyệt lưu phiên vào `LocalStorage`, ẩn các phân hệ không có quyền truy cập và chuyển người dùng vào màn hình trang chủ Portal. |
| **Kịch bản phụ** | 2a. Bỏ trống tên đăng nhập hoặc mật khẩu: giao diện đánh dấu trường lỗi trực tiếp và yêu cầu nhập đầy đủ.<br>3a. Tài khoản không tồn tại hoặc sai mật khẩu: trả mã lỗi HTTP 401 kèm thông báo *“Tên đăng nhập hoặc mật khẩu không chính xác”*.<br>4a. Tài khoản có trạng thái `LOCKED` hoặc `INACTIVE`: trả mã lỗi HTTP 403 kèm thông báo *“Tài khoản đang ở trạng thái LOCKED/INACTIVE, không thể đăng nhập”*. |

##### Bảng 3.6: Đặc tả Use Case UC02 – Đăng xuất
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC02 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Đăng xuất |
| **Tác nhân** | Quản trị viên, Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép người dùng kết thúc phiên làm việc hiện tại một cách an toàn và quay trở lại màn hình đăng nhập. |
| **Điều kiện tiên quyết** | Người dùng đang có phiên đăng nhập hoạt động trên Portal. |
| **Trigger (Kích hoạt)** | Người dùng nhấn nút biểu tượng **“Đăng xuất”** tại thanh chân trang của menu điều hướng bên trái (Sidebar). |
| **Kịch bản chính** | 1. Người dùng nhấn nút **“Đăng xuất”**.<br>2. Hệ thống xóa chuỗi Bearer Token và dữ liệu phiên người dùng lưu trong `LocalStorage` của trình duyệt.<br>3. Hệ thống đặt lại trạng thái bộ nhớ phiên trên giao diện và chuyển người dùng về màn hình đăng nhập (`#auth-screen`), đồng thời hiển thị thông báo đã đăng xuất. |
| **Kịch bản phụ** | Phiên Token hết hạn (`exp` quá 24 giờ) hoặc tài khoản bị Quản trị viên chuyển sang `LOCKED` trong lúc đang thao tác: ở lần gọi API kế tiếp, Middleware trả về lỗi 401/403, hệ thống tự động hủy phiên và đưa người dùng về màn hình đăng nhập. |

##### Bảng 3.7: Đặc tả Use Case UC03 – Thêm cơ sở y tế
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC03 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Thêm cơ sở y tế |
| **Tác nhân** | Quản trị viên, Nhân viên quản lý danh mục |
| **Mô tả chức năng** | Cho phép thêm mới một cơ sở khám chữa bệnh (bệnh viện, phòng khám, trung tâm chẩn đoán...) vào danh mục `HealthcareProvider`, bao gồm thuộc tính mạng lưới bảo lãnh viện phí (`IsCashlessNetwork`). |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập với quyền `CATALOGS = FULL`. |
| **Trigger (Kích hoạt)** | Người dùng nhấn nút **“Thêm mới”** (hoặc **“Nhập từ tệp”**) tại phân hệ Danh mục Cơ sở y tế. |
| **Kịch bản chính** | 1. Người dùng mở phân hệ Danh mục → tab **“Cơ sở y tế”** và nhấn **“Thêm mới”**.<br>2. Hệ thống hiển thị biểu mẫu nhập: Tên cơ sở (`ProviderName`), Loại hình (`ProviderType`), Địa chỉ (`Address`), Số điện thoại (`Phone`) và tùy chọn thuộc mạng bảo lãnh viện phí (`IsCashlessNetwork`).<br>3. Người dùng nhập thông tin và nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra các trường bắt buộc, định dạng số điện thoại và kiểm tra trùng lặp (cùng tên và địa chỉ).<br>5. Hệ thống tự động sinh mã `provider_id` (dạng `HCPxxx`), lưu bản ghi với `ProviderStatus = 'ACTIVE'` và làm mới danh sách cơ sở y tế. |
| **Kịch bản phụ** | 3a. Người dùng nhấn **“Hủy”**: đóng biểu mẫu, không lưu dữ liệu.<br>4a. Thiếu thông tin bắt buộc hoặc sai định dạng số điện thoại: hiển thị cảnh báo tại trường lỗi.<br>4b. Cơ sở y tế đã tồn tại: thông báo *“Cơ sở y tế đã tồn tại trong hệ thống”* và từ chối tạo trùng. |

##### Bảng 3.8: Đặc tả Use Case UC04 – Xem chi tiết cơ sở y tế
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC04 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Xem chi tiết cơ sở y tế |
| **Tác nhân** | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép xem đầy đủ thông tin của một cơ sở y tế, tình trạng hợp tác bảo lãnh viện phí và bảng mã ánh xạ của cơ sở đó tại từng doanh nghiệp bảo hiểm đối tác. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CATALOGS >= VIEW`; bản ghi cơ sở y tế tồn tại trong CSDL. |
| **Trigger (Kích hoạt)** | Người dùng chọn một cơ sở y tế trong bảng danh sách để xem chi tiết. |
| **Kịch bản chính** | 1. Từ danh sách cơ sở y tế, người dùng chọn dòng cơ sở cần tra cứu.<br>2. Hệ thống truy xuất thông tin từ bảng `HealthcareProvider` và đối chiếu trường `ProviderCodeMapping` (`JSONB`) từ các đối tác `Insurer`.<br>3. Hệ thống hiển thị mã `provider_id`, tên, loại hình, địa chỉ, điện thoại, trạng thái hoạt động, nhãn bảo lãnh viện phí và danh sách mã bệnh viện tương ứng tại từng DNBH. |
| **Kịch bản phụ** | 2a. Không tìm thấy bản ghi: hiển thị thông báo lỗi 404 *“Không tìm thấy thông tin cơ sở y tế”*.<br>3a. Chưa có đối tác nào cấu hình mã ánh xạ cho cơ sở này: hiển thị ghi chú *“Chưa có mã ánh xạ đối tác”*. |

##### Bảng 3.9: Đặc tả Use Case UC05 – Chỉnh sửa và cập nhật trạng thái cơ sở y tế
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC05 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Chỉnh sửa / Cập nhật trạng thái cơ sở y tế |
| **Tác nhân** | Quản trị viên, Nhân viên quản lý danh mục |
| **Mô tả chức năng** | Cho phép cập nhật thông tin cơ sở y tế hoặc chuyển đổi trạng thái hợp tác (`ACTIVE` / `SUSPENDED` — xóa mềm để bảo toàn khóa ngoại lịch sử bệnh án). |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CATALOGS = FULL`; cơ sở y tế đã tồn tại. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Chỉnh sửa”** hoặc **“Ngưng hợp tác / Kích hoạt”** trên dòng cơ sở y tế. |
| **Kịch bản chính** | 1. Người dùng chọn cơ sở y tế cần cập nhật và nhấn **“Chỉnh sửa”**.<br>2. Hệ thống điền sẵn dữ liệu hiện tại lên biểu mẫu.<br>3. Người dùng điều chỉnh tên, loại hình, địa chỉ, điện thoại, trạng thái bảo lãnh hoặc trạng thái hoạt động (`ProviderStatus`) rồi nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra hợp lệ, kiểm tra không trùng lặp với cơ sở khác và cập nhật vào bảng `HealthcareProvider`.<br>5. Hệ thống thông báo *“Cập nhật cơ sở y tế thành công”* và làm mới danh sách. |
| **Kịch bản phụ** | 3a. Người dùng yêu cầu xóa vật lý cơ sở y tế đã phát sinh bệnh án trong bảng `MedicalRecord`: hệ thống từ chối xóa vật lý theo ràng buộc toàn vẹn tham chiếu và hướng dẫn chuyển `ProviderStatus` sang `SUSPENDED`. |

##### Bảng 3.10: Đặc tả Use Case UC06 – Tìm kiếm và tra cứu cơ sở y tế
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC06 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Tìm kiếm và tra cứu cơ sở y tế |
| **Tác nhân** | Tất cả người dùng nội bộ có quyền `CATALOGS >= VIEW` |
| **Mô tả chức năng** | Cho phép tìm kiếm nhanh và lọc danh sách cơ sở y tế theo từ khóa tên/địa chỉ và tiêu chí thuộc mạng lưới bảo lãnh viện phí (`IsCashlessNetwork`). |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập vào hệ thống Portal. |
| **Trigger (Kích hoạt)** | Người dùng mở tab **“Danh mục → Cơ sở y tế”** hoặc nhập điều kiện lọc và nhấn **“Tìm”**. |
| **Kịch bản chính** | 1. Người dùng truy cập phân hệ Danh mục, chọn sub-tab **“Cơ sở y tế”**.<br>2. Hệ thống hiển thị bộ lọc mạng lưới bảo lãnh (*Tất cả / Có bảo lãnh viện phí / Không bảo lãnh*) và ô nhập từ khóa.<br>3. Người dùng chọn điều kiện, nhập từ khóa và nhấn **“Tìm”**.<br>4. Hệ thống gọi API `GET /api/catalogs/providers?isCashless=...&keyword=...`, truy vấn `ILIKE` không phân biệt hoa thường trên `HealthcareProvider`.<br>5. Hệ thống hiển thị bảng kết quả có phân trang gồm: Tên cơ sở y tế, Loại hình, Điện thoại, Nhãn bảo lãnh và Trạng thái. |
| **Kịch bản phụ** | 3a. Không nhập điều kiện lọc: hệ thống hiển thị toàn bộ danh sách cơ sở y tế sắp xếp theo tên tăng dần.<br>4a. Không có bản ghi khớp: hiển thị dòng thông báo *“Không tìm thấy cơ sở y tế phù hợp”*. |

##### Bảng 3.11: Đặc tả Use Case UC07 – Thêm đơn vị bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC07 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Thêm đơn vị bảo hiểm |
| **Tác nhân** | Quản trị viên, Nhân viên quản lý danh mục |
| **Mô tả chức năng** | Cho phép khai báo mới một doanh nghiệp bảo hiểm đối tác vào bảng `Insurer` kèm cấu hình tích hợp API và tham chiếu khóa bảo mật trong Secret Manager/Vault. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CATALOGS = FULL`. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Thêm mới”** tại màn hình Danh mục Đơn vị bảo hiểm. |
| **Kịch bản chính** | 1. Người dùng mở tab **“Đơn vị bảo hiểm”** và nhấn **“Thêm mới”**.<br>2. Hệ thống hiển thị biểu mẫu: Mã tích hợp (`InsurerCode`), Tên công ty (`InsurerName`), Email liên hệ (`ContactEmail`), URL gốc API (`ApiBaseUrl`), Phiên bản (`ApiVersion`), Chuẩn xác thực (`API_KEY` / `OAUTH2` / `MTLS`), Đường dẫn tham chiếu khóa (`CredentialRef`, `WebhookSecretRef`).<br>3. Người dùng nhập dữ liệu và nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra định dạng URL, email và tính duy nhất của `InsurerCode`.<br>5. Hệ thống sinh mã `insurer_id` (`INSxxx`), lưu cấu hình với `InsurerStatus = 'ACTIVE'` (chỉ lưu đường dẫn tham chiếu `vault://...`, không lưu khóa bí mật thô) và thông báo thành công. |
| **Kịch bản phụ** | 4a. `InsurerCode` đã tồn tại trong CSDL: hệ thống chặn lưu và thông báo *“Mã đơn vị bảo hiểm đã tồn tại”*.<br>4b. Sai định dạng URL endpoint hoặc email: đánh dấu trường lỗi và yêu cầu chỉnh sửa. |

##### Bảng 3.12: Đặc tả Use Case UC08 – Xem chi tiết đơn vị bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC08 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Xem chi tiết đơn vị bảo hiểm |
| **Tác nhân** | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Xem thông tin pháp nhân, đầu mối liên hệ, cấu hình kết nối kỹ thuật API và bảng ánh xạ mã cơ sở y tế của đối tác bảo hiểm. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CATALOGS >= VIEW`; bản ghi DNBH tồn tại. |
| **Trigger (Kích hoạt)** | Người dùng chọn một doanh nghiệp bảo hiểm trong danh sách. |
| **Kịch bản chính** | 1. Người dùng chọn một dòng đối tác tại danh sách Đơn vị bảo hiểm.<br>2. Hệ thống truy xuất thông tin đối tác (ẩn các trường nhạy cảm `CredentialRef` và `WebhookSecretRef` đối với tài khoản thường).<br>3. Hệ thống hiển thị mã `InsurerCode`, tên DNBH, email hỗ trợ, `ApiBaseUrl`, `ApiVersion`, `AuthType`, trạng thái kết nối và bảng ánh xạ `ProviderCodeMapping`. |
| **Kịch bản phụ** | 2a. Không tìm thấy mã DNBH yêu cầu: hiển thị thông báo *“Không tìm thấy thông tin đơn vị bảo hiểm”*. |

##### Bảng 3.13: Đặc tả Use Case UC09 – Chỉnh sửa và cập nhật trạng thái đơn vị bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC09 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Chỉnh sửa / Cập nhật trạng thái đơn vị bảo hiểm |
| **Tác nhân** | Quản trị viên, Nhân viên quản lý danh mục |
| **Mô tả chức năng** | Cập nhật thông tin liên hệ, địa chỉ API, bảng ánh xạ cơ sở y tế hoặc chuyển trạng thái đối tác sang bảo trì (`MAINTENANCE`) / ngưng kết nối (`INACTIVE`). |
| **Điều kiện tiên quyết** | Người dùng có quyền `CATALOGS = FULL`; DNBH đã tồn tại trong hệ thống. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Chỉnh sửa”** tại dòng thông tin đơn vị bảo hiểm. |
| **Kịch bản chính** | 1. Người dùng chọn DNBH cần sửa và mở biểu mẫu cập nhật.<br>2. Hệ thống khóa trường `InsurerCode` nếu đối tác đã phát sinh hợp đồng hoặc hồ sơ bồi thường liên kết.<br>3. Người dùng cập nhật các trường cấu hình và nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra hợp lệ dữ liệu, lưu thay đổi vào bảng `Insurer` và thông báo cập nhật thành công. |
| **Kịch bản phụ** | 3a. Chuyển DNBH sang trạng thái `MAINTENANCE` khi đang có hồ sơ chờ gửi: hệ thống hiển thị cảnh báo để chuyên viên chủ động lưu ý khi thực hiện gửi API. |

##### Bảng 3.14: Đặc tả Use Case UC10 – Tìm kiếm và tra cứu đơn vị bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC10 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Tìm kiếm và tra cứu đơn vị bảo hiểm |
| **Tác nhân** | Tất cả người dùng nội bộ có quyền `CATALOGS >= VIEW` |
| **Mô tả chức năng** | Liệt kê và tìm kiếm danh sách các doanh nghiệp bảo hiểm đối tác đang kết nối trên hệ thống. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập vào Portal. |
| **Trigger (Kích hoạt)** | Người dùng chuyển sang sub-tab **“Danh mục → Đơn vị bảo hiểm”**. |
| **Kịch bản chính** | 1. Người dùng chọn sub-tab **“Đơn vị bảo hiểm”**.<br>2. Hệ thống gọi API `GET /api/catalogs/insurers` (chỉ trích xuất các cột an toàn: `insurer_id`, `InsurerCode`, `InsurerName`, `ApiBaseUrl`, `ApiVersion`, `AuthType`, `ContactEmail`, `InsurerStatus`).<br>3. Giao diện hiển thị bảng danh mục đối tác có phân trang, hỗ trợ lọc nhanh theo mã, tên hoặc trạng thái hoạt động. |
| **Kịch bản phụ** | 2a. Không có bản ghi phù hợp với điều kiện lọc: hiển thị *“Không tìm thấy đơn vị bảo hiểm phù hợp”*. |

##### Bảng 3.15: Đặc tả Use Case UC11 – Quản lý tài khoản
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC11 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Quản lý tài khoản |
| **Tác nhân** | Quản trị viên (`ROL001`) |
| **Mô tả chức năng** | Cho phép Quản trị viên xem danh sách, lọc tài khoản, tạo tài khoản nội bộ mới liên kết nhân viên (`Employee`), xem hồ sơ nhân sự gắn kèm, khóa/mở khóa/ngưng kích hoạt tài khoản và đổi/đặt lại mật khẩu (`SHA-256`). |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `SYSTEM_CONFIG = FULL`. |
| **Trigger (Kích hoạt)** | Quản trị viên mở phân hệ **“Cấu hình → Tài khoản”**. |
| **Kịch bản chính** | 1. Quản trị viên mở tab **“Cấu hình”**; hệ thống gọi `GET /api/auth/accounts` hiển thị danh sách tài khoản kèm bộ lọc theo Vai trò, Trạng thái (`ACTIVE`/`LOCKED`/`INACTIVE`) và ô tìm kiếm.<br>2. Quản trị viên nhấn **“+ Tạo tài khoản”**; hệ thống tải danh sách nhân sự nội bộ (`GET /api/auth/employees`) để chọn liên kết.<br>3. Quản trị viên nhập `Username`, `Password` khởi tạo (≥ 6 ký tự), `Email`, chọn Vai trò, Trạng thái và Nhân viên liên kết rồi nhấn **“Lưu tài khoản”**.<br>4. Hệ thống gọi `POST /api/auth/accounts`, kiểm tra trùng `Username` (không phân biệt hoa thường), sinh mã `ACCxxx`, băm mật khẩu bằng `SHA-256`, lưu vào bảng `Account` và đồng bộ `role_id` sang bảng `Employee`.<br>5. Hệ thống thông báo tạo tài khoản thành công và cập nhật bảng danh sách. |
| **Kịch bản phụ** | 2a. **Xem chi tiết & Đổi mật khẩu:** Chọn một tài khoản (`GET /api/auth/accounts/:id`) để xem thông tin truy cập cùng hồ sơ bảng `Employee`, nhập mật khẩu mới và gọi `PATCH /api/auth/accounts/:id/password` để cập nhật mã băm `SHA-256` mới.<br>2b. **Khóa / Mở khóa tài khoản:** Nhấn nút Khóa/Mở khóa (`PATCH /api/auth/accounts/:id/status`) để chuyển đổi trạng thái `ACTIVE` ↔ `LOCKED`; tài khoản bị khóa sẽ lập tức bị chặn bởi Middleware ở mọi yêu cầu tiếp theo.<br>4a. Trùng `Username`: trả lỗi HTTP 409 *“Tên đăng nhập đã tồn tại”*. |

##### Bảng 3.16: Đặc tả Use Case UC12 – Phân quyền người dùng
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC12 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Phân quyền người dùng (Ma trận vai trò & Quyền ghi đè tài khoản) |
| **Tác nhân** | Quản trị viên (`ROL001`) |
| **Mô tả chức năng** | Quản lý Ma trận phân quyền mặc định của 5 vai trò trên 5 phân hệ nghiệp vụ (`DASHBOARD`, `CLAIMS_INTAKE`, `CLAIMS_ASSESSMENT`, `CATALOGS`, `SYSTEM_CONFIG`) và cho phép gán vai trò hoặc cấu hình quyền ghi đè ngoại lệ (`CustomPermissions`) cho từng tài khoản. |
| **Điều kiện tiên quyết** | Quản trị viên đã đăng nhập với quyền `SYSTEM_CONFIG = FULL`. |
| **Trigger (Kích hoạt)** | Quản trị viên chọn sub-tab **“Cấu hình → Phân quyền”** hoặc mở mục phân quyền trong **“Chi tiết tài khoản”**. |
| **Kịch bản chính** | 1. Quản trị viên mở sub-tab **“Phân quyền”**; hệ thống gọi `GET /api/auth/permissions/matrix` hiển thị bảng ma trận 5 phân hệ × 5 vai trò với các mức quyền (`NONE`, `VIEW`, `CREATE`, `EXECUTE`, `FULL`).<br>2. Quản trị viên điều chỉnh mức quyền cho các vai trò và nhấn **“Lưu ma trận phân quyền”** (`PUT /api/auth/permissions/matrix`).<br>3. Hệ thống thực thi Transaction cập nhật cột `Permissions` (`JSONB`) trong bảng `Role` (luôn bảo toàn quyền `FULL` cho `ROL001`).<br>4. Để phân quyền cá nhân hóa, Quản trị viên mở chi tiết một tài khoản, đổi vai trò (tùy chọn đồng bộ sang bảng `Employee`) hoặc đặt mức quyền ghi đè riêng từng phân hệ và nhấn **“Lưu phân quyền”** (`PATCH /api/auth/accounts/:id/permissions`).<br>5. Hệ thống lưu `CustomPermissions` (`JSONB`), tính toán lại `EffectivePermissions` và áp dụng ngay lập tức. |
| **Kịch bản phụ** | 4a. **Chốt chặn chống tự khóa quyền quản trị:** Nếu Quản trị viên thao tác tự hạ quyền `SYSTEM_CONFIG` của chính tài khoản đang đăng nhập, hoặc hạ quyền của tài khoản Admin `ACTIVE` cuối cùng trong hệ thống, hệ thống từ chối (HTTP 400) và hiển thị cảnh báo *“Hệ thống phải duy trì ít nhất một tài khoản đang hoạt động có toàn quyền Cấu hình hệ thống”*.<br>2a. Nhấn **“Khôi phục mặc định”**: đặt lại ma trận về cấu hình chuẩn ban đầu. |

##### Bảng 3.17: Đặc tả Use Case UC13 – Sao lưu dữ liệu
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC13 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Sao lưu dữ liệu |
| **Tác nhân** | Quản trị viên (`ROL001`) |
| **Mô tả chức năng** | Cho phép tạo bản sao lưu cơ sở dữ liệu PostgreSQL và danh mục tệp đính kèm theo yêu cầu tức thời hoặc theo lịch định kỳ, ghi nhận thời điểm, dung lượng và trạng thái bản sao lưu. |
| **Điều kiện tiên quyết** | Quản trị viên đã đăng nhập (`SYSTEM_CONFIG = FULL`); không có tiến trình sao lưu/phục hồi khác đang thực thi. |
| **Trigger (Kích hoạt)** | Quản trị viên nhấn **“Sao lưu ngay”** hoặc bộ lập lịch hệ thống kích hoạt theo khung giờ cấu hình. |
| **Kịch bản chính** | 1. Quản trị viên mở chức năng **“Sao lưu hệ thống”**, xem danh sách các bản sao lưu trước đó.<br>2. Quản trị viên nhấn **“Sao lưu ngay”** và xác nhận thao tác.<br>3. Hệ thống kết xuất bản sao lưu nhất quán của 16 bảng PostgreSQL (cùng mã kiểm tra toàn vẹn `SHA-256` của tệp backup).<br>4. Hệ thống lưu tệp vào thư mục lưu trữ an toàn, ghi nhận thời điểm, dung lượng, kết quả thành công và cập nhật danh sách lịch sử sao lưu. |
| **Kịch bản phụ** | 1a. Cấu hình lịch tự động: Quản trị viên thiết lập tần suất (hàng ngày/hàng tuần) và giờ chạy.<br>3a. Không đủ dung lượng đĩa hoặc lỗi kết nối CSDL: hệ thống ghi nhận trạng thái *“Thất bại”* kèm nguyên nhân chi tiết và cảnh báo cho Quản trị viên. |

##### Bảng 3.18: Đặc tả Use Case UC14 – Phục hồi dữ liệu
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC14 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Phục hồi dữ liệu |
| **Tác nhân** | Quản trị viên (`ROL001`) |
| **Mô tả chức năng** | Khôi phục cơ sở dữ liệu hệ thống từ một bản sao lưu đã chọn, có bước xác nhận mật khẩu Quản trị viên và kiểm tra toàn vẹn tệp trước khi ghi đè. |
| **Điều kiện tiên quyết** | Quản trị viên đã đăng nhập; tồn tại ít nhất một bản sao lưu hợp lệ. |
| **Trigger (Kích hoạt)** | Quản trị viên chọn một bản sao lưu và nhấn **“Phục hồi”**. |
| **Kịch bản chính** | 1. Quản trị viên mở danh sách các bản sao lưu thành công (hiển thị thời điểm, dung lượng, mã băm kiểm tra).<br>2. Quản trị viên chọn bản sao lưu cần khôi phục và nhấn **“Phục hồi”**.<br>3. Hệ thống hiển thị cảnh báo dữ liệu hiện hành sẽ bị thay thế và yêu cầu nhập lại mật khẩu Quản trị viên để xác thực.<br>4. Hệ thống kiểm tra mã băm toàn vẹn của tệp sao lưu, tạm khóa tiếp nhận giao dịch mới và thực thi khôi phục dữ liệu cùng đồng bộ bộ đếm `Sequence` các bảng.<br>5. Hệ thống ghi nhật ký phục hồi, thông báo *“Phục hồi thành công”* và yêu cầu đăng nhập lại. |
| **Kịch bản phụ** | 3a. Nhập sai mật khẩu xác nhận hoặc nhấn **“Hủy”**: hủy thao tác, dữ liệu hiện tại được giữ nguyên.<br>4a. Tệp sao lưu bị hỏng hoặc lệch mã băm: dừng ngay thao tác trước khi ghi đè; nếu gặp lỗi giữa chừng thì hoàn tác (`Rollback`) về trạng thái an toàn trước đó. |

##### Bảng 3.19: Đặc tả Use Case UC15 – Thêm khách hàng
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC15 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Thêm khách hàng |
| **Tác nhân** | Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép nhập hồ sơ khách hàng mới vào bảng `customer`, kiểm tra trùng số định danh cá nhân (CCCD/CMND) và ghi nhận thông tin đồng thuận chia sẻ dữ liệu cá nhân với DNBH theo Nghị định 13/2023/NĐ-CP. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập với quyền `CLAIMS_INTAKE >= CREATE`. |
| **Trigger (Kích hoạt)** | Nhân viên chọn chức năng **“Thêm khách hàng”**. |
| **Kịch bản chính** | 1. Nhân viên mở biểu mẫu thêm mới khách hàng.<br>2. Nhân viên nhập: Họ tên (`FullName`), Ngày sinh (`DateOfBirth`), Điện thoại (`Phone`), Email, Địa chỉ (`Address`), Số CCCD (`IdentityNumber`) và tích xác nhận khách hàng đồng ý điều khoản chia sẻ dữ liệu phiên bản hiện hành (`ConsentVersion`).<br>3. Nhân viên nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra các trường bắt buộc, định dạng ngày sinh/điện thoại/email và kiểm tra trùng `IdentityNumber`.<br>5. Hệ thống sinh mã `customer_id` (`CUSxxx`), lưu bản ghi kèm dấu thời gian `ConsentAt` và thông báo thêm khách hàng thành công. |
| **Kịch bản phụ** | 2a. Khách hàng chưa ký đồng thuận chia sẻ dữ liệu (`ConsentAt = NULL`): hệ thống vẫn cho phép lưu thông tin hành chính nhưng hiển thị cảnh báo *“Hồ sơ bồi thường của khách hàng này sẽ bị chặn ở bước Tiền kiểm cho đến khi bổ sung đồng thuận dữ liệu”*.<br>4a. Trùng số CCCD: cảnh báo *“Số định danh đã tồn tại”* và điều hướng tới hồ sơ khách hàng hiện có. |

##### Bảng 3.20: Đặc tả Use Case UC16 – Chỉnh sửa và xóa thông tin khách hàng
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC16 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Chỉnh sửa / Xóa thông tin khách hàng |
| **Tác nhân** | Nhân viên xử lý bồi thường, Quản trị viên |
| **Mô tả chức năng** | Cho phép cập nhật thông tin liên hệ, cập nhật xác nhận đồng thuận dữ liệu phiên bản mới của khách hàng hoặc xóa khách hàng nhập nhầm chưa phát sinh hợp đồng. |
| **Điều kiện tiên quyết** | Người dùng có quyền cập nhật; bản ghi khách hàng tồn tại trong bảng `customer`. |
| **Trigger (Kích hoạt)** | Nhân viên nhấn **“Chỉnh sửa”** hoặc **“Xóa”** tại hồ sơ khách hàng. |
| **Kịch bản chính** | 1. Nhân viên mở thông tin khách hàng và chọn **“Chỉnh sửa”**.<br>2. Hệ thống hiển thị biểu mẫu điền sẵn thông tin hiện tại.<br>3. Nhân viên sửa thông tin liên lạc hoặc đánh dấu xác nhận đồng thuận phiên bản điều khoản mới (`ConsentVersion`), nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra hợp lệ, kiểm tra không trùng CCCD với khách hàng khác, cập nhật dữ liệu và thông báo thành công. |
| **Kịch bản phụ** | 1a. **Xóa khách hàng:** Nếu khách hàng chưa gắn với bất kỳ `InsurancePolicy` hay `Account` nào, hệ thống xác nhận và cho phép xóa; nếu đã có hợp đồng bảo hiểm liên kết, hệ thống chặn xóa theo ràng buộc khóa ngoại để bảo vệ dữ liệu lịch sử. |

##### Bảng 3.21: Đặc tả Use Case UC17 – Tìm kiếm thông tin khách hàng
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC17 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Tìm kiếm thông tin khách hàng |
| **Tác nhân** | Nhân viên xử lý bồi thường, Nhân viên quản lý danh mục |
| **Mô tả chức năng** | Cho phép tra cứu thông tin khách hàng theo họ tên, số CCCD/CMND, số điện thoại hoặc email và xem trạng thái đồng thuận dữ liệu cá nhân. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập vào hệ thống. |
| **Trigger (Kích hoạt)** | Người dùng nhập từ khóa tìm kiếm khách hàng tại màn hình tra cứu. |
| **Kịch bản chính** | 1. Người dùng nhập từ khóa (họ tên, số CCCD, điện thoại hoặc email) và nhấn **“Tìm kiếm”**.<br>2. Hệ thống thực thi truy vấn không phân biệt hoa thường trên bảng `customer` và liên kết các hợp đồng sở hữu.<br>3. Hệ thống trả về danh sách khách hàng có phân trang gồm: mã `customer_id`, họ tên, ngày sinh, điện thoại, email, số CCCD và trạng thái đồng thuận Nghị định 13. |
| **Kịch bản phụ** | 2a. Không tìm thấy bản ghi khớp: hệ thống hiển thị thông báo *“Không tìm thấy khách hàng phù hợp”*. |

##### Bảng 3.22: Đặc tả Use Case UC18 – Xuất và nhập dữ liệu khách hàng (Export / Import)
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC18 — **Mức độ ưu tiên:** Thấp |
| **Tên Use Case** | Xuất / Nhập dữ liệu khách hàng |
| **Tác nhân** | Quản trị viên, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép xuất danh sách khách hàng theo bộ lọc ra tệp Excel/CSV (có che một phần số CCCD theo phân quyền) hoặc nhập danh sách khách hàng hàng loạt từ tệp biểu mẫu chuẩn. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập và được cấp quyền thao tác dữ liệu khách hàng. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Xuất dữ liệu”** hoặc **“Nhập từ tệp”**. |
| **Kịch bản chính** | 1. **Luồng Xuất (Export):** Người dùng chọn điều kiện lọc và định dạng tệp (`.xlsx` hoặc `.csv`), nhấn **“Xuất”**; hệ thống truy vấn dữ liệu, áp dụng quy tắc che thông tin định danh nhạy cảm nếu không phải Quản trị viên, sinh tệp tải xuống và ghi nhật ký.<br>2. **Luồng Nhập (Import):** Người dùng tải lên tệp Excel/CSV theo mẫu chuẩn; hệ thống kiểm tra cấu trúc cột, định dạng từng dòng và trùng lặp `IdentityNumber`, hiển thị kết quả kiểm tra trước khi lưu hàng loạt vào bảng `customer` trong một Transaction. |
| **Kịch bản phụ** | 1a. Không có bản ghi nào thỏa điều kiện lọc: thông báo *“Không có dữ liệu để xuất”*.<br>2a. Tệp nhập có dòng sai định dạng hoặc trùng CCCD: hệ thống báo cáo danh sách dòng lỗi cụ thể để nhân viên hiệu chỉnh trước khi xác nhận nhập. |

##### Bảng 3.23: Đặc tả Use Case UC19 – Tạo hợp đồng bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC19 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Tạo hợp đồng bảo hiểm |
| **Tác nhân** | Nhân viên quản lý danh mục (`ROL002`), Quản trị viên |
| **Mô tả chức năng** | Cho phép tạo mới hoặc đồng bộ bản ghi hợp đồng bảo hiểm tham chiếu trong bảng `InsurancePolicy`, gắn kết khách hàng sở hữu và doanh nghiệp bảo hiểm phát hành. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CATALOGS = FULL`; khách hàng (`customer`) và đơn vị bảo hiểm (`Insurer`) đã tồn tại. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Tạo hợp đồng”** tại phân hệ Danh mục Hợp đồng. |
| **Kịch bản chính** | 1. Người dùng mở tab **“Danh mục → Hợp đồng”** và nhấn **“Tạo hợp đồng”**.<br>2. Người dùng tìm chọn Khách hàng và chọn Đơn vị bảo hiểm đối tác đang hoạt động.<br>3. Người dùng nhập Số hợp đồng nội bộ (`PolicyNumber`), Số hợp đồng gốc của DNBH (`InsurerPolicyNumber`), Ngày hiệu lực (`StartDate`), Ngày hết hạn (`EndDate`) và Trạng thái (`EFFECTIVE`).<br>4. Hệ thống kiểm tra ràng buộc `EndDate > StartDate` và kiểm tra không trùng số hợp đồng.<br>5. Hệ thống sinh mã `policy_id` (`POLxxx`), lưu hợp đồng kèm `CreatedAt` và hiển thị chi tiết hợp đồng vừa tạo. |
| **Kịch bản phụ** | 4a. Ngày hết hạn nhỏ hơn hoặc bằng ngày bắt đầu hiệu lực: hiển thị thông báo *“Ngày hết hạn phải sau ngày bắt đầu hiệu lực”*.<br>4b. Số hợp đồng đã tồn tại: thông báo *“Số hợp đồng đã tồn tại trong hệ thống”* và không lưu trùng. |

##### Bảng 3.24: Đặc tả Use Case UC20 – Xem chi tiết hợp đồng bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC20 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Xem chi tiết hợp đồng bảo hiểm |
| **Tác nhân** | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép xem toàn bộ thông tin hợp đồng, thông tin khách hàng chủ hợp đồng (kèm trạng thái đồng thuận Nghị định 13), thông tin DNBH đối tác và danh sách các hồ sơ bồi thường đã phát sinh trên hợp đồng đó. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CATALOGS >= VIEW`; hợp đồng cần xem đã tồn tại. |
| **Trigger (Kích hoạt)** | Người dùng nhấn chọn một dòng hợp đồng tại bảng danh sách Hợp đồng bảo hiểm. |
| **Kịch bản chính** | 1. Tại sub-tab **“Hợp đồng”**, người dùng chọn một hợp đồng bất kỳ.<br>2. Hệ thống gọi API `GET /api/catalogs/policies/:id`, truy vấn kết hợp `InsurancePolicy`, `customer`, `Insurer` (ẩn các cột secret) và danh sách `Claim` thuộc `policy_id`.<br>3. Giao diện mở không gian `#policy-detail-view` hiển thị 3 thẻ thông tin trực quan: *(1) Thông tin Hợp đồng*, *(2) Thông tin Khách hàng & Đồng thuận NĐ13*, *(3) Đơn vị Bảo hiểm*.<br>4. Bên dưới hiển thị bảng **“Hồ sơ bồi thường liên quan”** gồm mã hồ sơ, loại hình, ngày nộp, số tiền yêu cầu, trạng thái và nút mở trực tiếp sang màn hình chi tiết hồ sơ (UC26). |
| **Kịch bản phụ** | 2a. Không tìm thấy mã hợp đồng: trả về lỗi 404 *“Không tìm thấy hợp đồng bảo hiểm”*.<br>4a. Hợp đồng chưa phát sinh yêu cầu bồi thường nào: hiển thị dòng *“Hợp đồng này chưa có hồ sơ bồi thường nào”*. |

##### Bảng 3.25: Đặc tả Use Case UC21 – Chỉnh sửa và cập nhật trạng thái hợp đồng bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC21 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Chỉnh sửa / Cập nhật trạng thái hợp đồng bảo hiểm |
| **Tác nhân** | Nhân viên quản lý danh mục (`ROL002`), Quản trị viên |
| **Mô tả chức năng** | Cho phép cập nhật thời hạn hiệu lực, trạng thái hợp đồng (`EFFECTIVE`, `EXPIRED`, `SUSPENDED`) và dấu thời gian đồng bộ `LastSyncedAt`. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CATALOGS = FULL`; hợp đồng tồn tại trong CSDL. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Chỉnh sửa”** tại màn hình chi tiết hợp đồng. |
| **Kịch bản chính** | 1. Người dùng mở chi tiết hợp đồng và chọn **“Chỉnh sửa”**.<br>2. Hệ thống khóa trường Khách hàng và Đơn vị bảo hiểm nếu hợp đồng đã phát sinh hồ sơ bồi thường.<br>3. Người dùng cập nhật `StartDate`, `EndDate` hoặc `PolicyStatus` và nhấn **“Lưu”**.<br>4. Hệ thống kiểm tra `EndDate > StartDate`, cập nhật bản ghi kèm `LastSyncedAt = CURRENT_TIMESTAMP` và thông báo thành công. |
| **Kịch bản phụ** | 3a. Chuyển hợp đồng sang trạng thái hết hạn/tạm ngưng khi đang có hồ sơ ở trạng thái chờ xử lý: hệ thống hiển thị hộp thoại cảnh báo số lượng hồ sơ bị ảnh hưởng và yêu cầu xác nhận trước khi lưu. |

##### Bảng 3.26: Đặc tả Use Case UC22 – Tìm kiếm hợp đồng bảo hiểm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC22 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Tìm kiếm hợp đồng bảo hiểm |
| **Tác nhân** | Nhân viên quản lý danh mục, Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép tra cứu nhanh danh mục hợp đồng bảo hiểm theo số hợp đồng nội bộ, số hợp đồng DNBH, họ tên khách hàng hoặc số CCCD. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập với quyền `CATALOGS >= VIEW`. |
| **Trigger (Kích hoạt)** | Người dùng nhập từ khóa tại sub-tab **“Danh mục → Hợp đồng”** và nhấn **“Tìm”**. |
| **Kịch bản chính** | 1. Người dùng mở sub-tab **“Hợp đồng”**, nhập từ khóa vào ô tìm kiếm và nhấn **“Tìm”**.<br>2. Hệ thống gọi API `GET /api/catalogs/policies?keyword=...`, truy vấn kết hợp `InsurancePolicy`, `customer` và `Insurer`.<br>3. Hệ thống hiển thị danh sách kết quả có phân trang gồm: Số hợp đồng, Khách hàng, Đơn vị bảo hiểm, Thời hạn hiệu lực và Trạng thái. |
| **Kịch bản phụ** | 1a. Để trống từ khóa: hiển thị toàn bộ danh sách hợp đồng sắp xếp theo thời gian tạo mới nhất.<br>2a. Không có kết quả khớp: hiển thị *“Không tìm thấy hợp đồng phù hợp”*. |

##### Bảng 3.27: Đặc tả Use Case UC23 – Xuất và nhập dữ liệu hợp đồng (Export / Import)
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC23 — **Mức độ ưu tiên:** Thấp |
| **Tên Use Case** | Xuất / Nhập dữ liệu hợp đồng |
| **Tác nhân** | Nhân viên quản lý danh mục (`ROL002`), Quản trị viên |
| **Mô tả chức năng** | Cho phép xuất danh sách hợp đồng ra tệp Excel/CSV theo điều kiện lọc hoặc nhập đồng bộ danh sách hợp đồng hàng loạt từ tệp dữ liệu đối tác bảo hiểm. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CATALOGS = FULL`. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Xuất dữ liệu”** hoặc **“Nhập hợp đồng”** tại màn hình Danh mục Hợp đồng. |
| **Kịch bản chính** | 1. **Xuất dữ liệu:** Người dùng chọn điều kiện lọc (đối tác DNBH, trạng thái hiệu lực) và định dạng tệp Excel/CSV; hệ thống trích xuất dữ liệu và tạo tệp tải về.<br>2. **Nhập dữ liệu:** Người dùng tải lên tệp danh sách hợp đồng đối tác; hệ thống đối chiếu tồn tại `customer_id`, `insurer_id`, kiểm tra `EndDate > StartDate`, cập nhật `LastSyncedAt` cho hợp đồng đã có hoặc chèn hợp đồng mới trong một Transaction. |
| **Kịch bản phụ** | 1a. Không có bản ghi thỏa điều kiện: hiển thị *“Không có dữ liệu hợp đồng để xuất”*.<br>2a. Dòng dữ liệu thiếu mã khách hàng hoặc sai định dạng ngày: hệ thống trả về bảng kê các dòng lỗi để nhân viên kiểm tra lại. |

##### Bảng 3.28: Đặc tả Use Case UC24 – Tạo hồ sơ bồi thường
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC24 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Tạo hồ sơ bồi thường |
| **Tác nhân** | Nhân viên xử lý bồi thường (`ROL003`, `ROL004`, `ROL005`), Quản trị viên |
| **Mô tả chức năng** | Tiếp nhận và khởi tạo mới một hồ sơ bồi thường hoàn chỉnh gồm thông tin chung (`Claim`), bệnh án y tế (`MedicalRecord`), danh sách đa khoản mục chi phí (`ClaimExpense`), bản ghi lịch sử đầu tiên (`ClaimHistory`) và chứng từ đính kèm tùy chọn. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CLAIMS_INTAKE >= CREATE`; hợp đồng bảo hiểm và cơ sở y tế đã có trong danh mục. |
| **Trigger (Kích hoạt)** | Người dùng mở phân hệ **“Nộp hồ sơ mới”** (`#tab-new-claim`) hoặc nhấn nút **“+ Tạo hồ sơ”**. |
| **Kịch bản chính** | 1. Người dùng mở tab **“Nộp hồ sơ mới”**; hệ thống tự động nạp danh sách Hợp đồng và Cơ sở y tế vào ô chọn.<br>2. Người dùng chọn Hợp đồng bảo hiểm, Cơ sở y tế và Loại điều trị (`OUTPATIENT`, `INPATIENT`, `DENTAL`, `MATERNITY`).<br>3. Người dùng nhập Thông tin y tế: Mã bệnh ICD-10 (`DiagnosisCode`), Chẩn đoán (`DiagnosisDescription`), Ngày khám (`IncidentDate`), Ngày nhập/xuất viện và Ghi chú.<br>4. Tại mục **“Bảng kê chi phí”**, người dùng thêm từng dòng khoản mục (`ExpenseType`, nhóm quyền lợi `BenefitCode`, số tiền `RequestedAmount`); giao diện tự động cộng tổng tiền yêu cầu theo thời gian thực.<br>5. Người dùng tùy chọn chọn tệp chứng từ đính kèm ban đầu và nhấn **“Nộp hồ sơ”**.<br>6. Hệ thống gọi `POST /api/portal/claims`, mở Transaction PostgreSQL: tra cứu `insurer_id` từ hợp đồng, sinh mã `CLMxxx` và `ClaimNumber` (`CLM-YYYYMMDD-xxxx`), chèn đồng bộ vào `Claim` (trạng thái `'Received'`), `MedicalRecord`, từng dòng `ClaimExpense` và ghi `ClaimHistory`, sau đó `COMMIT`.<br>7. Nếu có chọn tệp đính kèm, hệ thống tiếp tục gọi `POST /api/claims/:id/documents` để băm `SHA-256` và lưu chứng từ, rồi điều hướng sang màn hình Chi tiết hồ sơ vừa tạo. |
| **Kịch bản phụ** | 3a. Thiếu trường bắt buộc hoặc tổng số tiền bằng 0: giao diện cảnh báo và yêu cầu nhập bổ sung.<br>6a. Mã hợp đồng không tồn tại hoặc lỗi CSDL: hệ thống thực hiện `ROLLBACK` toàn bộ giao dịch để không sinh dữ liệu rác và thông báo lỗi chi tiết. |

##### Bảng 3.29: Đặc tả Use Case UC25 – Tìm kiếm và lọc hồ sơ bồi thường
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC25 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Tìm kiếm và lọc hồ sơ bồi thường |
| **Tác nhân** | Nhân viên xử lý bồi thường, Quản trị viên |
| **Mô tả chức năng** | Cho phép tìm kiếm và lọc danh sách hồ sơ bồi thường theo nhóm trạng thái vòng đời, người phụ trách hoặc từ khóa (mã hồ sơ, tên khách hàng, số hợp đồng). |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CLAIMS_INTAKE >= VIEW`. |
| **Trigger (Kích hoạt)** | Người dùng mở phân hệ **“Hồ sơ bồi thường”** (`#tab-claims`) hoặc chọn bộ lọc và nhấn **“Tìm”**. |
| **Kịch bản chính** | 1. Người dùng mở tab **“Hồ sơ bồi thường”**.<br>2. Người dùng chọn trạng thái cần lọc (*Tất cả / Mới tiếp nhận / Đạt tiền kiểm / Cần bổ sung / Đã gửi DNBH / Đã duyệt / Duyệt một phần / Từ chối*) và nhập từ khóa.<br>3. Hệ thống gọi `GET /api/portal/claims?status=...&keyword=...`, ánh xạ nhóm trạng thái chuẩn hóa và truy vấn kết hợp `Claim`, `InsurancePolicy`, `customer`, `Insurer` cùng tổng tiền đã duyệt.<br>4. Hệ thống hiển thị danh sách kết quả có phân trang kèm nhãn màu trạng thái trực quan. |
| **Kịch bản phụ** | 2a. Nhấn nút **“Đặt lại”**: xóa toàn bộ điều kiện lọc và tải lại danh sách mặc định mới nhất.<br>3a. Không có hồ sơ thỏa điều kiện: hiển thị thông báo *“Không tìm thấy hồ sơ bồi thường phù hợp”*. |

##### Bảng 3.30: Đặc tả Use Case UC26 – Xem chi tiết hồ sơ bồi thường
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC26 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Xem chi tiết hồ sơ bồi thường |
| **Tác nhân** | Nhân viên xử lý bồi thường, Quản trị viên |
| **Mô tả chức năng** | Hiển thị toàn diện 360 độ thông tin của một hồ sơ bồi thường trên một không gian làm việc thống nhất: chi phí đối soát, hợp đồng, khách hàng, bệnh án, chứng từ `SHA-256`, tiến trình liên thông DNBH, yêu cầu bổ sung và lịch sử kiểm toán. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CLAIMS_INTAKE >= VIEW`; hồ sơ cần xem đã tồn tại. |
| **Trigger (Kích hoạt)** | Người dùng nhấn vào một dòng hồ sơ từ Dashboard, Danh sách hồ sơ hoặc Chi tiết hợp đồng. |
| **Kịch bản chính** | 1. Người dùng chọn một hồ sơ bồi thường.<br>2. Hệ thống gọi `GET /api/portal/claims/:id`, hợp nhất dữ liệu từ `Claim`, `InsurancePolicy`, `customer`, `Insurer`, `Employee`, `MedicalRecord`, `HealthcareProvider`, `ClaimExpense`, `ClaimDocument`, `ClaimHistory`, `ClaimSubmission`, `InsurerResponse` và `InfoRequest`.<br>3. Giao diện hiển thị thanh điều hướng nghiệp vụ trên cùng (hiển thị các nút thao tác theo đúng quyền `CLAIMS_ASSESSMENT`).<br>4. Hiển thị Bảng kê các khoản mục chi phí (4 cột tổng tiền: Yêu cầu, Hợp lệ, Từ chối, Được duyệt), 3 thẻ thông tin nền tảng (*Hợp đồng*, *Khách hàng*, *Hồ sơ y tế*), bảng *Chứng từ & mã băm SHA-256*, thanh tiến trình 3 bước *Liên thông DNBH* và cột *Lịch sử xử lý hồ sơ*. |
| **Kịch bản phụ** | 2a. Mã hồ sơ không tồn tại: trả về lỗi 404 *“Không tìm thấy hồ sơ bồi thường”*.<br>4a. Hồ sơ đang có phiếu `InfoRequest` ở trạng thái `Open`: hệ thống làm nổi bật Banner cảnh báo màu vàng ở đầu trang kèm nội dung yêu cầu bổ sung và hạn chót `DueDate`. |

##### Bảng 3.31: Đặc tả Use Case UC27 – Chỉnh sửa và hủy hồ sơ bồi thường
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC27 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Chỉnh sửa / Hủy hồ sơ bồi thường |
| **Tác nhân** | Nhân viên xử lý bồi thường, Quản trị viên |
| **Mô tả chức năng** | Cho phép chỉnh sửa thông tin chung, thông tin y tế, bảng kê chi phí hoặc hủy yêu cầu bồi thường khi hồ sơ chưa chuyển sang DNBH; khóa sửa thông tin gốc sau khi đã gửi DNBH để bảo toàn tính toàn vẹn đối soát. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền cập nhật hồ sơ; hồ sơ đã tồn tại. |
| **Trigger (Kích hoạt)** | Người dùng nhấn **“Chỉnh sửa”** hoặc **“Hủy hồ sơ”** tại màn hình Chi tiết hồ sơ. |
| **Kịch bản chính** | 1. Người dùng mở chi tiết hồ sơ và chọn **“Chỉnh sửa”**.<br>2. Hệ thống kiểm tra trạng thái hồ sơ đang ở giai đoạn nội bộ (`Received`, `NeedMoreInfo` hoặc `PreValidationOk` chưa gửi).<br>3. Hệ thống hiển thị biểu mẫu với dữ liệu hiện hành; người dùng điều chỉnh chẩn đoán, ngày khám hoặc các dòng chi phí và nhấn **“Lưu”**.<br>4. Hệ thống tính toán lại `ClaimAmount`, kiểm tra tính hợp lệ, cập nhật dữ liệu trong Transaction và ghi nhận sự kiện cập nhật vào `ClaimHistory`. |
| **Kịch bản phụ** | 2a. Hồ sơ đã gửi sang DNBH (`SubmittedToInsurer`) và đang có yêu cầu bổ sung `InfoRequest` mở: hệ thống khóa sửa bảng kê gốc, chỉ cho phép tải lên bổ sung chứng từ mới (chuyển sang UC29).<br>2b. Hồ sơ đã có phán quyết cuối cùng (`Approved`, `PartiallyApproved`, `Rejected`): hệ thống chặn chỉnh sửa và thông báo *“Hồ sơ đã hoàn tất thẩm định, không thể chỉnh sửa”*. |

##### Bảng 3.32: Đặc tả Use Case UC28 – Xem và tải xuống chứng từ đính kèm
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC28 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Xem và tải xuống chứng từ đính kèm |
| **Tác nhân** | Nhân viên xử lý bồi thường, Quản trị viên |
| **Mô tả chức năng** | Cho phép xem danh sách chứng từ kèm mã băm `SHA-256`, mở hộp thoại xem trước trực tiếp tài liệu PDF/Hình ảnh (hỗ trợ phóng to/thu nhỏ) hoặc tải xuống tệp gốc an toàn. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập và có quyền xem hồ sơ bồi thường. |
| **Trigger (Kích hoạt)** | Người dùng nhấn nút **“Xem”** hoặc **“Tải”** tại dòng chứng từ trong màn hình Chi tiết hồ sơ. |
| **Kịch bản chính** | 1. Tại bảng **“Chứng từ & Tài liệu đính kèm”**, người dùng nhấn **“Xem”** trên một chứng từ.<br>2. Hệ thống gọi API `GET /api/claims/:id/documents/:documentId/content`, định vị tệp an toàn qua `storageService` (chống Path Traversal) và truyền luồng dữ liệu nhị phân (`Stream`) kèm header `Content-Type` chuẩn.<br>3. Giao diện mở hộp thoại `<dialog id="document-preview-dialog">` hiển thị trực tiếp tệp PDF hoặc ảnh, kèm bộ công cụ thu phóng (`50%` – `300%`, `1:1`), nút mở tab mới và nút **“Tải xuống”** (`?download=1`). |
| **Kịch bản phụ** | 2a. Bản ghi thuộc bộ dữ liệu kiểm thử mẫu (`seed_data`) chưa có tệp vật lý tải lên: `storageService` tự động khởi tạo và trả về tệp PDF/SVG minh họa kèm nhãn *“Bản xem trước mẫu”* để không gây lỗi đứt luồng giao diện.<br>2b. Không tìm thấy mã chứng từ thuộc hồ sơ: trả lỗi 404. |

##### Bảng 3.33: Đặc tả Use Case UC29 – Tải lên chứng từ đính kèm (Băm SHA-256 chống trùng)
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC29 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Tải lên chứng từ đính kèm |
| **Tác nhân** | Nhân viên xử lý bồi thường (`ROL003`, `ROL004`), Quản trị viên |
| **Mô tả chức năng** | Tải tệp chứng từ mới lên hồ sơ bồi thường, kiểm soát định dạng/dung lượng, tính mã băm `SHA-256` để chống nộp trùng hóa đơn và lưu trữ theo cấu trúc khóa đối tượng phân cấp. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CLAIMS_ASSESSMENT >= EXECUTE`. |
| **Trigger (Kích hoạt)** | Người dùng chọn tệp tại khu vực **“Bổ sung chứng từ mới cho hồ sơ”** và nhấn **“+ Tải lên”**. |
| **Kịch bản chính** | 1. Tại màn hình Chi tiết hồ sơ, người dùng chọn Loại chứng từ (`FINANCIAL_INVOICE`, `MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT`, `TEST_RESULT`, `OTHER`), Nguồn cung cấp và chọn tệp từ máy tính.<br>2. Người dùng nhấn **“+ Tải lên”**; hệ thống gửi `FormData` tới `POST /api/claims/:id/documents`.<br>3. Middleware `Multer` kiểm tra định dạng nằm trong danh sách cho phép (PDF, JPG, PNG, WEBP, GIF, DOC, DOCX) và kích thước ≤ 25MB.<br>4. Dịch vụ `documentService` tính toán chuỗi băm `SHA-256` (64 ký tự hex) trên bộ nhớ đệm của tệp và truy vấn đối chiếu cột `FileHash` trong bảng `ClaimDocument`.<br>5. Hệ thống làm sạch tên tệp, lưu vật lý theo khóa `claims/YYYY/MM/<ClaimID>/<timestamp>_<safeName>`, sinh mã `DOCxxx` và chèn bản ghi vào `ClaimDocument` với trạng thái `VerificationStatus = 'PENDING'`.<br>6. Hệ thống trả về thông báo thành công và làm mới bảng chứng từ. |
| **Kịch bản phụ** | 3a. Sai định dạng MIME hoặc tệp vượt quá 25MB: trả lỗi HTTP 400 thông báo định dạng/dung lượng không hợp lệ.<br>4a. **Trùng mã băm `SHA-256` ngay trong cùng hồ sơ:** hệ thống chặn lưu và báo lỗi *“Tệp này đã được tải lên trước đó cho chính hồ sơ này”*.<br>4b. **Trùng mã băm `SHA-256` với chứng từ của một hồ sơ khác:** hệ thống vẫn ghi nhận nhưng đính kèm cảnh báo nổi bật *“Cảnh báo: Tệp này có nội dung trùng khớp hoàn toàn với chứng từ thuộc hồ sơ CLM-...!”* để chuyên viên kiểm tra dấu hiệu trục lợi bảo hiểm. |

##### Bảng 3.34: Đặc tả Use Case UC30 – Xem lịch sử xử lý hồ sơ
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC30 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Xem lịch sử xử lý hồ sơ |
| **Tác nhân** | Nhân viên xử lý bồi thường, Quản trị viên |
| **Mô tả chức năng** | Theo dõi toàn bộ dòng thời gian biến đổi trạng thái, sự kiện xác minh chứng từ và tương tác thẩm định của hồ sơ, hỗ trợ lọc nhanh theo nhóm tác nhân thực hiện. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CLAIMS_INTAKE >= VIEW`; hồ sơ tồn tại trong CSDL. |
| **Trigger (Kích hoạt)** | Người dùng xem cột Lịch sử trong Chi tiết hồ sơ hoặc mở phân hệ **“Lịch sử xử lý”** (`#tab-claim-history`). |
| **Kịch bản chính** | 1. Người dùng mở phân hệ **“Lịch sử xử lý”**; hệ thống gọi `GET /api/portal/claim-history` hiển thị danh sách hồ sơ kèm tổng số bước lịch sử, số lượt gửi DNBH và thời điểm cập nhật gần nhất.<br>2. Người dùng nhấn chọn một hồ sơ; hệ thống gọi `GET /api/portal/claim-history/:id`.<br>3. Tại sub-tab **“Diễn biến xử lý”**, hệ thống hiển thị dòng thời gian theo thứ tự mới nhất gồm: thời điểm `ChangedAt`, trạng thái cũ → trạng thái mới, tên chủ thể thực hiện và ghi chú.<br>4. Người dùng có thể nhấn các nút lọc nhanh theo tác nhân: *Tất cả*, *Nhân viên (`Employee`)*, *Hệ thống (`System`)* hoặc *DNBH (`Insurer`)*. |
| **Kịch bản phụ** | 1a. Người dùng nhập từ khóa tìm kiếm hồ sơ ngay trên màn hình Lịch sử để lọc nhanh hồ sơ cần kiểm toán. |

##### Bảng 3.35: Đặc tả Use Case UC31 – Xác thực chứng từ đính kèm *(Bổ sung từ hệ thống Web)*
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC31 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Xác thực chứng từ đính kèm (Đơn lẻ & Đồng loạt) |
| **Tác nhân** | Nhân viên xử lý bồi thường (`ROL003`, `ROL004`), Quản trị viên (`ROL001`) |
| **Mô tả chức năng** | Cho phép chuyên viên thẩm định kiểm tra nội dung chứng từ và đánh dấu xác thực hợp lệ (`VERIFIED`), từ chối chứng từ không đạt yêu cầu (`REJECTED`), đặt lại chờ duyệt (`PENDING`) hoặc xác thực đồng loạt tất cả chứng từ đang chờ của hồ sơ, kèm ghi vết kiểm toán. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CLAIMS_ASSESSMENT >= EXECUTE`; hồ sơ đã có chứng từ đính kèm. |
| **Trigger (Kích hoạt)** | Người dùng nhấn nút **“✓ Xác thực”** / **“✕ Từ chối”** (trên bảng chứng từ hoặc trong hộp thoại xem trước) hoặc nhấn nút **“✓ Xác thực tất cả”**. |
| **Kịch bản chính** | 1. Chuyên viên mở xem trước chứng từ (UC28) để kiểm tra con dấu, chữ ký, mã số thuế và tính rõ nét.<br>2. Chuyên viên nhấn **“✓ Xác thực”** (gọi `PATCH /api/claims/:id/documents/:documentId/verify` với `status = 'VERIFIED'`).<br>3. Hệ thống mở Transaction, khóa dòng bản ghi `FOR UPDATE`, kiểm tra sự tồn tại của `employee_id`, cập nhật `VerificationStatus = 'VERIFIED'`, `VerifiedBy` và `VerifiedAt = CURRENT_TIMESTAMP`.<br>4. Hệ thống tự động chèn bản ghi truy vết vào `ClaimHistory` (ví dụ: *“Xác thực hợp lệ chứng từ DOC001 (FINANCIAL_INVOICE)”*) rồi `COMMIT`.<br>5. Giao diện cập nhật ngay huy hiệu trạng thái chứng từ thành *Đã xác thực*. |
| **Kịch bản phụ** | 2a. **Từ chối chứng từ lỗi/mờ:** Chuyên viên nhấn **“✕ Từ chối”** (`status = 'REJECTED'`); chứng từ bị đánh dấu `REJECTED` sẽ bị động cơ Tiền kiểm loại trừ khỏi danh sách chứng từ hợp lệ.<br>2b. **Xác thực đồng loạt:** Nhấn **“✓ Xác thực tất cả”** (`POST /api/claims/:id/documents/verify-all`); hệ thống cập nhật toàn bộ chứng từ đang `PENDING` của hồ sơ sang `VERIFIED` trong một giao dịch duy nhất. |

##### Bảng 3.36: Đặc tả Use Case UC32 – Tiền kiểm tra hồ sơ tự động *(Bổ sung từ hệ thống Web)*
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC32 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Tiền kiểm tra hồ sơ tự động (Pre-validation Engine) |
| **Tác nhân** | Nhân viên xử lý bồi thường (`ROL003`, `ROL004`), Quản trị viên (`ROL001`) |
| **Mô tả chức năng** | Thực thi động cơ kiểm tra sơ bộ tự động 5 nhóm quy tắc nghiệp vụ trên hồ sơ bồi thường và tự động chuyển đổi trạng thái hồ sơ sang `PreValidationOk` (nếu hợp lệ) hoặc `NeedMoreInfo` (nếu thiếu/sai lệch). |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CLAIMS_ASSESSMENT >= EXECUTE`; hồ sơ tồn tại trong CSDL. |
| **Trigger (Kích hoạt)** | Chuyên viên nhấn nút **“Tiền kiểm tra”** trên thanh tác vụ của màn hình Chi tiết hồ sơ. |
| **Kịch bản chính** | 1. Chuyên viên nhấn nút **“Tiền kiểm tra”**; hệ thống gọi `POST /api/portal/claims/:id/validate`.<br>2. Hệ thống nạp toàn bộ dữ liệu hồ sơ và chạy `validateClaimBeforeDispatch` kiểm tra tuần tự:<br>   - *(Quy tắc 1)* Khách hàng có `IdentityNumber` và đã có đủ `ConsentAt`, `ConsentVersion`.<br>   - *(Quy tắc 2)* Hợp đồng có `PolicyStatus = 'EFFECTIVE'` và `IncidentDate` nằm trong `[StartDate, EndDate]`.<br>   - *(Quy tắc 3)* Bệnh án có `AdmissionDate` và `DiagnosisCode` khớp biểu thức chính quy chuẩn ICD-10 (`^[A-Z][0-9]{2}(\.[0-9]{1,2})?$`).<br>   - *(Quy tắc 4)* Tổng `SUM(ClaimExpense.RequestedAmount)` khớp với `Claim.ClaimAmount` (sai số ≤ 1 đồng).<br>   - *(Quy tắc 5)* Trong các chứng từ không bị `REJECTED`, có ít nhất 01 `FINANCIAL_INVOICE` và 01 chứng từ y tế bắt buộc.<br>3. Khi không có lỗi (`errors.length === 0`), hệ thống mở Transaction cập nhật `Claim.ClaimStatus = 'PreValidationOk'` và ghi `ClaimHistory` với tác nhân `System`.<br>4. Giao diện hiển thị hộp thông báo xanh **“Đạt tiền kiểm”** (kèm các cảnh báo khuyến nghị `warnings` nếu còn chứng từ `PENDING`) và kích hoạt sẵn sàng nút **“Gửi DNBH”**. |
| **Kịch bản phụ** | 3a. **Vi phạm một hoặc nhiều quy tắc:** Hệ thống tự động cập nhật `Claim.ClaimStatus = 'NeedMoreInfo'`, ghi danh sách lỗi cụ thể vào `ClaimHistory` và hiển thị hộp cảnh báo liệt kê từng lỗi thiếu sót trên giao diện để chuyên viên yêu cầu khách hàng bổ sung. |

##### Bảng 3.37: Đặc tả Use Case UC33 – Chuyển hồ sơ sang Doanh nghiệp bảo hiểm qua API *(Bổ sung từ hệ thống Web)*
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC33 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Chuyển hồ sơ sang Doanh nghiệp bảo hiểm qua API (Outbound Submission) |
| **Tác nhân** | Nhân viên xử lý bồi thường (`ROL003`, `ROL004`), Quản trị viên (`ROL001`), Đơn vị bảo hiểm (`Insurer`) |
| **Mô tả chức năng** | Đóng gói hồ sơ đã đạt tiền kiểm (hoặc đã bổ sung đủ chứng từ) gửi sang cổng API của DNBH đối tác, sinh khóa chống gửi trùng `IdempotencyKey`, lưu mã tham chiếu `InsurerClaimRef`, tự động đóng yêu cầu bổ sung cũ và ghi nhật ký tích hợp chiều `Outbound`. |
| **Điều kiện tiên quyết** | Người dùng đăng nhập có quyền `CLAIMS_ASSESSMENT >= EXECUTE`; hồ sơ sẵn sàng chuyển giao. |
| **Trigger (Kích hoạt)** | Chuyên viên nhấn nút **“Gửi DNBH”** tại màn hình Chi tiết hồ sơ. |
| **Kịch bản chính** | 1. Chuyên viên nhấn **“Gửi DNBH”**; hệ thống gọi `POST /api/portal/claims/:id/submit-insurer`.<br>2. Hệ thống mở Transaction, khóa bản ghi `Claim` (`FOR UPDATE`), kiểm tra lịch sử `ClaimSubmission` để chống gửi trùng và xác định số lần gửi tiếp theo `AttemptNo = maxAttemptNo + 1`.<br>3. Hệ thống sinh khóa `IdempotencyKey` duy nhất, đóng gói dữ liệu JSON và tính mã băm toàn vẹn `RequestPayloadHash` (`SHA-256`).<br>4. Hệ thống gửi gói tin tới endpoint của DNBH, tạo bản ghi `ClaimSubmission` (`SubmissionStatus = 'Sent'`), cập nhật `ClaimDocument.SentToInsurerAt`, lưu `InsurerClaimRef` và đổi `Claim.ClaimStatus` sang `'SubmittedToInsurer'`.<br>5. Nếu hồ sơ đang gửi lại từ trạng thái `'NeedMoreInfo'`, hệ thống tự động cập nhật các phiếu `InfoRequest` đang `Open` sang `'Resolved'` kèm `ResolvedAt`.<br>6. Hệ thống ghi bản ghi `ClaimHistory` và ghi `IntegrationLog` chiều `'Outbound'` (kèm `CorrelationID`, `HttpStatus`, `LatencyMs`), sau đó `COMMIT` và cập nhật thanh tiến trình Gửi–Nhận trên giao diện. |
| **Kịch bản phụ** | 2a. **Chống gửi trùng lặp:** Nếu hồ sơ đã ở trạng thái `SubmittedToInsurer` và đã có lượt gửi `Sent`/`Acknowledged` đang chờ phản hồi (không bật cờ gửi lại cưỡng bức), hệ thống trả về thông tin lượt gửi hiện có mà không tạo giao dịch trùng.<br>4a. **Lỗi mạng hoặc lỗi cổng đối tác (HTTP 502/504):** Hệ thống ghi nhận `SubmissionStatus = 'Failed'`, `ErrorMessage`, thời điểm `NextRetryAt` và ghi log lỗi vào `IntegrationLog` để thử gửi lại an toàn. |

##### Bảng 3.38: Đặc tả Use Case UC34 – Ghi nhận và đối soát kết quả thẩm định từ DNBH *(Bổ sung từ hệ thống Web)*
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC34 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Ghi nhận và đối soát kết quả thẩm định từ DNBH (Inbound Decision & InfoRequest) |
| **Tác nhân** | Nhân viên xử lý bồi thường (`ROL003`, `ROL004`), Quản trị viên (`ROL001`), Đơn vị bảo hiểm (`Insurer`) |
| **Mô tả chức năng** | Tiếp nhận và xác nhận quyết định thẩm định từ DNBH (`Approved`, `Partially approved`, `Rejected`, `Need more info`), đối soát số tiền hợp lệ/duyệt/từ chối tới từng dòng `ClaimExpense`, tự động khởi tạo hoặc đóng phiếu `InfoRequest` và lưu vết `InsurerResponse`, `IntegrationLog` chiều `Inbound`. |
| **Điều kiện tiên quyết** | Người dùng có quyền `CLAIMS_ASSESSMENT >= EXECUTE` (hoặc Webhook hợp lệ từ DNBH); hồ sơ đã tồn tại. |
| **Trigger (Kích hoạt)** | DNBH trả kết quả thẩm định và chuyên viên mở hộp thoại **“Xác nhận kết quả DNBH”** nhấn lưu xác nhận. |
| **Kịch bản chính** | 1. Chuyên viên nhấn nút **“Xác nhận kết quả DNBH”**; hệ thống mở hộp thoại đối soát `<dialog id="insurer-decision-dialog">`.<br>2. Chuyên viên chọn Quyết định thẩm định (`APPROVED`, `PARTIALLY_APPROVED`, `REJECTED`, `NEED_MORE_INFO`), kiểm tra mã `InsurerClaimRef` và nhập lý do thẩm định.<br>3. Tại bảng đối soát chi phí (hỗ trợ nút điền nhanh *Duyệt 100%*, *Đồng chi trả 80%*, *Từ chối 100%*), chuyên viên nhập/đối chiếu `EligibleAmount`, `ApprovedAmount` và lý do riêng cho từng khoản mục; giao diện tự động tính `RejectedAmount = RequestedAmount - ApprovedAmount`.<br>4. Nhấn xác nhận; hệ thống gọi `POST /api/portal/claims/:id/insurer-decision`, thực thi Transaction:<br>   - Cập nhật từng dòng `ClaimExpense` và cập nhật `ClaimSubmission` (`SubmissionStatus = 'Acknowledged'`, `CallbackReceivedAt`).<br>   - Lưu quyết định và `RawPayload` (`JSONB`) vào bảng `InsurerResponse`.<br>   - Đóng các phiếu `InfoRequest` cũ (nếu là phán quyết cuối), cập nhật `Claim.ClaimStatus` tương ứng, ghi `IntegrationLog` chiều `'Inbound'` và ghi `ClaimHistory` với `ActorType = 'Insurer'`.<br>5. Hệ thống `COMMIT` và làm mới toàn bộ số liệu đối soát trên Chi tiết hồ sơ và Dashboard KPI. |
| **Kịch bản phụ** | 2a. **Trường hợp DNBH yêu cầu bổ sung chứng từ (`NEED_MORE_INFO`):** Giao diện hiển thị ô chọn hạn chót bổ sung (`DueDate`, mặc định +14 ngày nếu để trống); hệ thống tự động tạo bản ghi mới trong bảng `InfoRequest` với `InfoRequestStatus = 'Open'` và chuyển `Claim.ClaimStatus` về `'NeedMoreInfo'`. |

##### Bảng 3.39: Đặc tả Use Case UC35 – Xem bảng điều khiển thống kê KPI *(Bổ sung từ hệ thống Web)*
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC35 — **Mức độ ưu tiên:** Cao |
| **Tên Use Case** | Xem bảng điều khiển thống kê KPI (Dashboard) |
| **Tác nhân** | Tất cả người dùng nội bộ có quyền `DASHBOARD >= VIEW` |
| **Mô tả chức năng** | Tổng hợp và hiển thị trực quan theo thời gian thực các chỉ số vận hành bồi thường trên toàn hệ thống: tổng số hồ sơ, tổng giá trị yêu cầu, phân bổ theo trạng thái, tổng số tiền được DNBH phê duyệt, thống kê theo từng DNBH đối tác và danh sách hồ sơ mới nhất. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập và có quyền truy cập phân hệ `DASHBOARD`. |
| **Trigger (Kích hoạt)** | Người dùng đăng nhập vào trang chủ hoặc chọn menu **“Tổng quan”** (`#tab-dashboard`). |
| **Kịch bản chính** | 1. Người dùng mở phân hệ **“Tổng quan”**.<br>2. Hệ thống gọi API `GET /api/portal/dashboard`, thực thi các truy vấn tổng hợp `COUNT`, `SUM` trên `Claim`, `InsurerResponse`, `ClaimExpense` và `Insurer`.<br>3. Giao diện hiển thị 4 thẻ chỉ số KPI trọng tâm (*Tổng hồ sơ & Tổng tiền yêu cầu*, *Đạt tiền kiểm*, *Cần bổ sung*, *Đã duyệt & Tổng tiền đã duyệt*), biểu đồ/thống kê theo từng DNBH và bảng các hồ sơ bồi thường gần đây nhất kèm nút thao tác nhanh. |
| **Kịch bản phụ** | 2a. Cơ sở dữ liệu chưa có hồ sơ nào: hiển thị giá trị `0` an toàn trên các thẻ KPI và gợi ý nhấn **“+ Nộp hồ sơ”**. |

##### Bảng 3.40: Đặc tả Use Case UC36 – Tra cứu nhật ký tích hợp API và xuất báo cáo hồ sơ *(Bổ sung từ hệ thống Web & Mở rộng)*
| Thuộc tính | Nội dung đặc tả |
| :--- | :--- |
| **Mã Use Case** | UC36 — **Mức độ ưu tiên:** Trung bình |
| **Tên Use Case** | Tra cứu nhật ký tích hợp API & Xuất báo cáo hồ sơ |
| **Tác nhân** | Quản trị viên (`ROL001`), Nhân viên xử lý bồi thường |
| **Mô tả chức năng** | Cho phép tra cứu chi tiết sổ nhật ký gói tin kỹ thuật `IntegrationLog` (chiều Outbound/Inbound, Endpoint, mã HTTP, độ trễ `LatencyMs`, JSON Payload) của từng hồ sơ để đối soát kỹ thuật với DNBH, đồng thời hỗ trợ kết xuất danh sách hồ sơ/kết quả thẩm định ra tệp báo cáo Excel hoặc PDF. |
| **Điều kiện tiên quyết** | Người dùng đã đăng nhập với quyền phù hợp. |
| **Trigger (Kích hoạt)** | Người dùng mở sub-tab **“Lịch sử xử lý → Log API”** hoặc chọn chức năng **“Xuất báo cáo”**. |
| **Kịch bản chính** | 1. Tại màn hình Chi tiết lịch sử của một hồ sơ (`#claim-history-detail-view`), người dùng chuyển sang sub-tab **“Log API”**.<br>2. Hệ thống hiển thị bảng nhật ký từ `IntegrationLog` sắp xếp mới nhất gồm: Thời gian gọi, Chiều (`Outbound`/`Inbound`), Đường dẫn Endpoint, Mã trạng thái HTTP (`200`, `502`, `504`...), Độ trễ (`ms`) và nút xem chi tiết cấu trúc `RequestPayload` / `ResponsePayload` định dạng JSON.<br>3. Khi cần báo cáo định kỳ, người dùng chọn điều kiện lọc hồ sơ (khoảng thời gian, trạng thái, đối tác DNBH) và xuất tệp tổng hợp Excel/PDF phục vụ lưu trữ đối soát. |
| **Kịch bản phụ** | 2a. Hồ sơ mới tiếp nhận chưa từng gọi API sang DNBH: hiển thị thông báo *“Chưa có nhật ký kỹ thuật API cho hồ sơ này”*. |

---

## 3.3. Sơ đồ phân rã chức năng BFD (Business Function Diagram)

Hệ thống Trung gian Quản lý Bồi thường Bảo hiểm được phân rã thành **5 nhóm chức năng nghiệp vụ cấp 1** đồng bộ trực tiếp với cấu trúc phân hệ của ứng dụng Web và ma trận phân quyền:

```mermaid
flowchart TD
    ROOT["HỆ THỐNG TRUNG GIAN QUẢN LÝ BỒI THƯỜNG BẢO HIỂM"]

    ROOT --> F1["1. Quản trị Hệ thống & Phân quyền"]
    ROOT --> F2["2. Quản lý Danh mục & Đối tác"]
    ROOT --> F3["3. Quản lý Khách hàng & Hợp đồng"]
    ROOT --> F4["4. Tiếp nhận, Tiền kiểm & Xử lý Hồ sơ"]
    ROOT --> F5["5. Liên thông DNBH, Thống kê & Truy vết"]

    F1 --> F1_1["1.1. Đăng nhập / Đăng xuất (HMAC Token)"]
    F1 --> F1_2["1.2. Quản lý tài khoản nội bộ & Mật khẩu"]
    F1 --> F1_3["1.3. Phân quyền Ma trận vai trò & Ghi đè tài khoản"]
    F1 --> F1_4["1.4. Sao lưu & Phục hồi dữ liệu"]

    F2 --> F2_1["2.1. Quản lý & Tra cứu Cơ sở y tế (Bảo lãnh viện phí)"]
    F2 --> F2_2["2.2. Quản lý & Tra cứu Đơn vị bảo hiểm đối tác"]
    F2 --> F2_3["2.3. Cấu hình API & Ánh xạ mã cơ sở y tế"]

    F3 --> F3_1["3.1. Quản lý Khách hàng & Đồng thuận NĐ 13/2023"]
    F3 --> F3_2["3.2. Quản lý & Tra cứu Hợp đồng bảo hiểm tham chiếu"]
    F3 --> F3_3["3.3. Xuất / Nhập (Export/Import) Khách hàng & Hợp đồng"]

    F4 --> F4_1["4.1. Tiếp nhận & Khởi tạo hồ sơ bồi thường mới"]
    F4 --> F4_2["4.2. Tìm kiếm, lọc, xem chi tiết & cập nhật hồ sơ"]
    F4 --> F4_3["4.3. Tải lên (SHA-256 chống trùng), xem & xác thực chứng từ"]
    F4 --> F4_4["4.4. Tiền kiểm tra hồ sơ tự động (Pre-validation Engine)"]

    F5 --> F5_1["5.1. Đóng gói & Gửi hồ sơ sang DNBH (Outbound API)"]
    F5 --> F5_2["5.2. Ghi nhận phán quyết, đối soát chi phí & InfoRequest (Inbound)"]
    F5 --> F5_3["5.3. Lịch sử vòng đời hồ sơ & Sổ nhật ký tích hợp API"]
    F5 --> F5_4["5.4. Bảng điều khiển Dashboard KPI & Xuất báo cáo"]
```

---

## 3.4. Sơ đồ dòng dữ liệu DFD (Data Flow Diagram)

### 3.4.1. Sơ đồ DFD mức 0 (Mức ngữ cảnh – Context Diagram)

Ở mức ngữ cảnh, toàn bộ phần mềm được biểu diễn như một tiến trình trung tâm duy nhất (**0. Hệ thống Trung gian Quản lý Bồi thường Bảo hiểm**) trao đổi các dòng thông tin với 4 tác nhân bên ngoài:

```mermaid
flowchart LR
    A1["Quản trị viên"]
    A2["Nhân viên quản lý danh mục"]
    A3["Nhân viên xử lý bồi thường"]
    A4["Hệ thống Đơn vị bảo hiểm (DNBH)"]

    P0(("0. HỆ THỐNG TRUNG GIAN QUẢN LÝ BỒI THƯỜNG BẢO HIỂM"))

    A1 -- "Thông tin tài khoản, cấu hình Ma trận quyền, lệnh Sao lưu/Phục hồi" --> P0
    P0 -- "Danh sách tài khoản, trạng thái phân quyền, kết quả Sao lưu & Log API" --> A1

    A2 -- "Thông tin CSYT, cấu hình DNBH, dữ liệu Hợp đồng (Tạo/Sửa/Import)" --> P0
    P0 -- "Danh mục CSYT, DNBH, chi tiết Hợp đồng & tệp Export" --> A2

    A3 -- "Thông tin Khách hàng, Hồ sơ mới, Chứng từ đính kèm, lệnh Xác thực/Tiền kiểm/Gửi DNBH" --> P0
    P0 -- "Kết quả Tiền kiểm, chi tiết đối soát Hồ sơ, cảnh báo InfoRequest, Dashboard KPI & Lịch sử" --> A3

    P0 -- "Gói tin Hồ sơ bồi thường, Chứng từ & IdempotencyKey (API Outbound)" --> A4
    A4 -- "Mã tham chiếu InsurerClaimRef, Quyết định thẩm định & Yêu cầu bổ sung (Inbound)" --> P0
```

---

### 3.4.2. Sơ đồ DFD mức 1 (Mức đỉnh – Top-Level DFD)

Phân rã tiến trình trung tâm thành **5 tiến trình xử lý chính (`P1.0` – `P5.0`)** tương tác với **6 kho dữ liệu logic (`D1` – `D6`)** ánh xạ trực tiếp tới 16 bảng trong PostgreSQL:

```mermaid
flowchart TB
    Admin["Quản trị viên"]
    CatStaff["NV Quản lý danh mục"]
    ClaimStaff["NV Xử lý bồi thường"]
    Insurer["Đơn vị bảo hiểm (DNBH)"]

    P1(["1.0 Xác thực, Quản lý Tài khoản & Phân quyền"])
    P2(["2.0 Quản lý Danh mục, Khách hàng & Hợp đồng"])
    P3(["3.0 Tiếp nhận Hồ sơ, Chứng từ & Tiền kiểm tự động"])
    P4(["4.0 Liên thông API DNBH & Đối soát Thẩm định"])
    P5(["5.0 Tổng hợp Thống kê KPI, Truy vết Lịch sử & Xuất báo cáo"])

    D1[("D1: Tài khoản, Vai trò & Nhân sự (Account, Role, Employee)")]
    D2[("D2: Danh mục CSYT & Đối tác DNBH (HealthcareProvider, Insurer)")]
    D3[("D3: Khách hàng & Hợp đồng (customer, InsurancePolicy)")]
    D4[("D4: Hồ sơ, Y tế, Chi phí & Chứng từ (Claim, MedicalRecord, ClaimExpense, ClaimDocument)")]
    D5[("D5: Giao dịch Liên thông DNBH (ClaimSubmission, InsurerResponse, InfoRequest)")]
    D6[("D6: Lịch sử & Nhật ký tích hợp (ClaimHistory, IntegrationLog)")]

    Admin <--> P1
    P1 <--> D1

    CatStaff <--> P2
    ClaimStaff <--> P2
    P2 <--> D2
    P2 <--> D3

    ClaimStaff <--> P3
    D2 --> P3
    D3 --> P3
    P3 <--> D4
    P3 --> D6

    ClaimStaff <--> P4
    P4 <--> Insurer
    D2 --> P4
    P4 <--> D4
    P4 <--> D5
    P4 --> D6

    Admin <--> P5
    ClaimStaff <--> P5
    D3 --> P5
    D4 --> P5
    D5 --> P5
    D6 --> P5
```

**Bảng 3.41: Giải thích ánh xạ các kho dữ liệu trong DFD mức 1 sang các bảng PostgreSQL**

| Mã kho dữ liệu | Tên kho dữ liệu trên DFD | Các bảng vật lý tương ứng trong PostgreSQL |
| :---: | :--- | :--- |
| **D1** | Hồ sơ Tài khoản, Vai trò & Nhân sự | `Account`, `Role`, `Employee` |
| **D2** | Danh mục Cơ sở y tế & Đối tác DNBH | `HealthcareProvider`, `Insurer` |
| **D3** | Hồ sơ Khách hàng & Hợp đồng bảo hiểm | `customer`, `InsurancePolicy` |
| **D4** | Hồ sơ bồi thường, Bệnh án, Chi phí & Chứng từ | `Claim`, `MedicalRecord`, `ClaimExpense`, `ClaimDocument` (+ kho tệp `uploads/`) |
| **D5** | Dữ liệu Liên thông, Phản hồi & Yêu cầu bổ sung | `ClaimSubmission`, `InsurerResponse`, `InfoRequest` |
| **D6** | Nhật ký Lịch sử xử lý & Nhật ký kỹ thuật API | `ClaimHistory`, `IntegrationLog` |
