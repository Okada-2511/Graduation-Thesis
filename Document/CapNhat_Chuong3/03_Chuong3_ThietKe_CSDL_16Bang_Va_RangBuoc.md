# CHƯƠNG 3 (TIẾP THEO): THIẾT KẾ CƠ SỞ DỮ LIỆU VÀ CÁC RÀNG BUỘC TOÀN VẸN

*(Mục 3.5 hoàn chỉnh — Thiết kế Cơ sở dữ liệu PostgreSQL 16 bảng, Chỉ mục tối ưu hiệu năng và Hệ thống Ràng buộc toàn vẹn)*

---

## 3.5. Thiết kế cơ sở dữ liệu

Hệ thống cơ sở dữ liệu trung tâm của nền tảng trung gian quản lý bồi thường bảo hiểm được thiết kế trên hệ quản trị cơ sở dữ liệu quan hệ **PostgreSQL (hỗ trợ phiên bản 13–16+)**, tổ chức thành **16 bảng thực thể** chia theo 3 tầng dữ liệu rõ ràng:
- **Tầng 1 — Nhóm danh mục, người dùng và phân quyền (6 bảng):** `customer`, `Role`, `Employee`, `Account`, `HealthcareProvider`, `Insurer`, `InsurancePolicy` *(trong đó `InsurancePolicy` đóng vai trò cầu nối tham chiếu hợp đồng)*.
- **Tầng 2 — Nhóm nghiệp vụ lõi hồ sơ bồi thường (5 bảng):** `Claim`, `MedicalRecord`, `ClaimDocument`, `ClaimExpense`, `ClaimHistory`.
- **Tầng 3 — Nhóm liên thông tích hợp Doanh nghiệp bảo hiểm và nhật ký kỹ thuật (4 bảng):** `ClaimSubmission`, `InsurerResponse`, `InfoRequest`, `IntegrationLog`.

---

### 3.5.1. Các tập thực thể và thuộc tính

#### 1. Khách hàng (`customer`)
Lưu trữ thông tin định danh, liên hệ và trạng thái đồng thuận chia sẻ dữ liệu cá nhân của người yêu cầu bồi thường / người được bảo hiểm:
- `customer_id` *(Khóa chính)*: Chuỗi ký tự định danh khách hàng (`CHAR(6)`, ví dụ: `CUS001`).
- `FullName`: Họ và tên đầy đủ của khách hàng yêu cầu bồi thường.
- `DateOfBirth`: Ngày tháng năm sinh của khách hàng.
- `Phone`: Số điện thoại liên hệ của khách hàng (đủ độ dài lưu mã quốc gia `+84`).
- `Email`: Địa chỉ thư điện tử nhận thông báo tiến độ giải quyết hồ sơ.
- `Address`: Địa chỉ liên lạc / thường trú của khách hàng.
- `IdentityNumber`: Số định danh cá nhân (CCCD/CMND/Hộ chiếu), độ dài mở rộng để lưu trữ dạng mã hóa bảo mật theo Nghị định 13/2023/NĐ-CP.
- `ConsentAt`: Thời điểm khách hàng xác nhận đồng ý chia sẻ dữ liệu cá nhân và dữ liệu y tế với doanh nghiệp bảo hiểm.
- `ConsentVersion`: Phiên bản điều khoản bảo vệ và chia sẻ dữ liệu mà khách hàng đã đồng thuận (ví dụ: `v1.0-2026`).

#### 2. Vai trò (`Role`)
Lưu trữ danh mục vai trò chức danh và ma trận phân quyền mặc định trên toàn hệ thống:
- `role_id` *(Khóa chính)*: Mã định danh vai trò (`CHAR(6)`, ví dụ: `ROL001` – `ROL005`).
- `RoleName`: Tên vai trò người dùng trong hệ thống (Quản trị viên hệ thống, Quản lý danh mục & Đối tác, Chuyên viên thẩm định sơ bộ, Chuyên viên thẩm định cao cấp, Chuyên viên CSKH).
- `RoleDescription`: Mô tả phạm vi trách nhiệm và quyền hạn nghiệp vụ của vai trò.
- `RoleStatus`: Trạng thái hiệu lực của vai trò (`ACTIVE` hoặc `INACTIVE`).
- `Permissions`: Cấu trúc dữ liệu `JSONB` lưu ma trận mức quyền mặc định của vai trò trên 5 phân hệ chức năng (`DASHBOARD`, `CLAIMS_INTAKE`, `CLAIMS_ASSESSMENT`, `CATALOGS`, `SYSTEM_CONFIG`).

#### 3. Nhân viên (`Employee`)
Lưu trữ hồ sơ nhân sự nội bộ tham gia tiếp nhận, thẩm định hồ sơ và quản trị hệ thống:
- `employee_id` *(Khóa chính)*: Mã định danh nhân viên (`CHAR(6)`, ví dụ: `EMP001`).
- `role_id` *(Khóa ngoại → `Role`)*: Vai trò công việc hiện tại của nhân viên.
- `FullName`: Họ và tên nhân viên xử lý hồ sơ / quản trị.
- `Email`: Địa chỉ thư điện tử công vụ của nhân viên.
- `Phone`: Số điện thoại liên hệ nội bộ.
- `Department`: Phòng ban / bộ phận chuyên môn trực thuộc (`IT & Security`, `Partner Operations`, `Claims Assessment`...).
- `EmployeeStatus`: Trạng thái công tác của nhân viên (`ACTIVE`, `INACTIVE`).

#### 4. Tài khoản đăng nhập hệ thống (`Account`)
Lưu trữ thông tin xác thực đăng nhập, trạng thái khóa bảo mật và quyền hạn ghi đè riêng của từng tài khoản truy cập Portal:
- `account_id` *(Khóa chính)*: Mã định danh tài khoản (`CHAR(6)`, ví dụ: `ACC001`).
- `Username` *(Duy nhất)*: Tên đăng nhập hệ thống.
- `Password`: Chuỗi mật khẩu đã được băm một chiều bằng thuật toán `SHA-256`.
- `Email`: Địa chỉ thư điện tử gắn với tài khoản đăng nhập.
- `role_id` *(Khóa ngoại → `Role`)*: Vai trò phân quyền áp dụng cho tài khoản.
- `employee_id` *(Khóa ngoại → `Employee`)*: Liên kết tới hồ sơ nhân sự nội bộ sở hữu tài khoản (để trống nếu là tài khoản hệ thống đặc biệt).
- `customer_id` *(Khóa ngoại → `customer`)*: Trường mở rộng sẵn sàng cho việc cấp tài khoản cổng khách hàng tự phục vụ trong tương lai.
- `AccountStatus`: Trạng thái hoạt động của tài khoản (`ACTIVE`, `LOCKED`, `INACTIVE`).
- `custom_permissions`: Cấu trúc `JSONB` lưu các quyền ghi đè ngoại lệ riêng cho tài khoản (hợp nhất với `Role.Permissions` để tạo thành `EffectivePermissions`).
- `CreatedAt`: Thời điểm khởi tạo tài khoản.
- `LastLogin`: Thời điểm đăng nhập thành công gần nhất.

#### 5. Cơ sở y tế (`HealthcareProvider`)
Lưu trữ danh mục bệnh viện, phòng khám và cơ sở khám chữa bệnh:
- `provider_id` *(Khóa chính)*: Mã định danh cơ sở y tế (`CHAR(6)`, ví dụ: `HCP001`).
- `ProviderName`: Tên chính thức của bệnh viện, phòng khám hoặc cơ sở y tế.
- `ProviderType`: Phân loại tuyến / loại hình cơ sở y tế (Bệnh viện Đa khoa Tuyến Trung ương, Bệnh viện Quốc tế, Phòng khám Đa khoa Tư nhân, Nha khoa...).
- `Address`: Địa chỉ hoạt động của cơ sở khám chữa bệnh.
- `Phone`: Số điện thoại tổng đài / liên hệ của cơ sở y tế.
- `IsCashlessNetwork`: Cờ logic (`BOOLEAN`) cho biết cơ sở có thuộc mạng lưới bảo lãnh viện phí trực tiếp hay không.
- `ProviderStatus`: Trạng thái hợp tác hoạt động (`ACTIVE`, `SUSPENDED`).

#### 6. Nhà bảo hiểm đối tác (`Insurer`)
Lưu trữ thông tin pháp nhân và cấu hình kết nối kỹ thuật API của các doanh nghiệp bảo hiểm đối tác:
- `insurer_id` *(Khóa chính)*: Mã định danh nhà bảo hiểm (`CHAR(6)`, ví dụ: `INS001`).
- `InsurerCode` *(Duy nhất)*: Mã viết tắt định danh tích hợp của nhà bảo hiểm (`BAOVIET`, `PVI`, `PTI`, `BIC`, `LIBERTY`...).
- `InsurerName`: Tên đầy đủ của doanh nghiệp bảo hiểm đối tác.
- `ApiBaseUrl`: Địa chỉ URL gốc của cổng API đối tác tiếp nhận hồ sơ bồi thường.
- `ApiVersion`: Phiên bản giao thức API tích hợp (`v1`, `v2`...).
- `AuthType`: Cơ chế xác thực kỹ thuật khi gọi API (`API_KEY`, `OAUTH2`, `MTLS`).
- `CredentialRef`: Chuỗi URI tham chiếu tới nơi lưu trữ bí mật xác thực trong Secret Manager / Vault (tuyệt đối không lưu khóa bí mật thô trong CSDL).
- `WebhookSecretRef`: Chuỗi tham chiếu khóa bí mật dùng để kiểm tra chữ ký Webhook phản hồi từ đối tác.
- `ProviderCodeMapping`: Dữ liệu `JSONB` ánh xạ từ mã cơ sở y tế nội bộ (`HCPxxx`) sang mã cơ sở y tế tương ứng trên hệ thống của từng DNBH.
- `ContactEmail`: Địa chỉ email đầu mối hỗ trợ nghiệp vụ / kỹ thuật của DNBH.
- `InsurerStatus`: Trạng thái kết nối hợp tác (`ACTIVE`, `MAINTENANCE`, `INACTIVE`).

#### 7. Hợp đồng bảo hiểm tham chiếu (`InsurancePolicy`)
Lưu trữ thông tin hợp đồng bảo hiểm làm căn cứ pháp lý kiểm tra hiệu lực yêu cầu bồi thường:
- `policy_id` *(Khóa chính)*: Mã định danh hợp đồng nội bộ (`CHAR(6)`, ví dụ: `POL001`).
- `insurer_id` *(Khóa ngoại → `Insurer`)*: Doanh nghiệp bảo hiểm phát hành hợp đồng.
- `customer_id` *(Khóa ngoại → `customer`)*: Khách hàng đứng tên sở hữu / người được bảo hiểm.
- `PolicyNumber`: Mã hợp đồng quản lý trên hệ thống nội bộ Affina.
- `InsurerPolicyNumber`: Số hợp đồng gốc do doanh nghiệp bảo hiểm đối tác cấp.
- `StartDate`: Ngày hợp đồng bắt đầu có hiệu lực bảo hiểm.
- `EndDate`: Ngày hợp đồng chấm dứt hiệu lực bảo hiểm.
- `PolicyStatus`: Trạng thái hiệu lực của hợp đồng (`EFFECTIVE`, `EXPIRED`, `SUSPENDED`, `CANCELLED`).
- `CreatedAt`: Thời điểm tạo bản ghi hợp đồng trên hệ thống.
- `LastSyncedAt`: Thời điểm đồng bộ dữ liệu hợp đồng gần nhất từ phía DNBH.

#### 8. Hồ sơ bồi thường (`Claim`)
Thực thể trung tâm quản lý toàn bộ thông tin chung và trạng thái vòng đời của một yêu cầu bồi thường:
- `claim_id` *(Khóa chính)*: Mã định danh hồ sơ bồi thường (`CHAR(6)`, ví dụ: `CLM001`).
- `policy_id` *(Khóa ngoại → `InsurancePolicy`)*: Hợp đồng bảo hiểm mà hồ sơ yêu cầu giải quyết quyền lợi.
- `insurer_id` *(Khóa ngoại → `Insurer`)*: Doanh nghiệp bảo hiểm chịu trách nhiệm thẩm định và chi trả.
- `ClaimNumber` *(Duy nhất)*: Mã số hồ sơ giao dịch nội bộ hiển thị trên Portal (ví dụ: `CLM-20260204-0001`).
- `InsurerClaimRef`: Mã tham chiếu hồ sơ do hệ thống DNBH cấp và phản hồi sau khi tiếp nhận thành công.
- `ClaimType`: Phân loại hình thức yêu cầu bồi thường (`OUTPATIENT`, `INPATIENT`, `DENTAL`, `MATERNITY`, `ACCIDENT`).
- `ClaimDate`: Ngày hệ thống tiếp nhận hồ sơ bồi thường.
- `IncidentDate`: Ngày xảy ra sự kiện bảo hiểm / ngày khám bệnh thực tế.
- `ClaimAmount`: Tổng số tiền khách hàng yêu cầu bồi thường (VNĐ).
- `ClaimStatus`: Trạng thái vòng đời hiện tại của hồ sơ (`Received`, `PreValidationOk`, `NeedMoreInfo`, `SubmittedToInsurer`, `FailedSubmission`, `Approved`, `PartiallyApproved`, `Rejected`).
- `Description`: Nội dung tóm tắt sự kiện bảo hiểm và yêu cầu bồi thường.
- `ReceivedChannel`: Kênh tiếp nhận hồ sơ (`WEB_PORTAL`, `MOBILE_APP`, `ZALO_MINI_APP`, `STAFF_ENTRY`).
- `created_by` *(Khóa ngoại → `Employee`)*: Nhân viên khởi tạo / tiếp nhận hồ sơ.
- `AssignedTo` *(Khóa ngoại → `Employee`)*: Chuyên viên thẩm định đang được phân công thụ lý hồ sơ.

#### 9. Thông tin y tế của hồ sơ (`MedicalRecord`)
Lưu trữ thông tin bệnh án, đợt khám điều trị và chẩn đoán y khoa gắn với hồ sơ bồi thường:
- `record_id` *(Khóa chính)*: Mã định danh bản ghi y tế (`CHAR(6)`, ví dụ: `MED001`).
- `claim_id` *(Khóa ngoại → `Claim`)*: Hồ sơ bồi thường sở hữu thông tin y tế này.
- `provider_id` *(Khóa ngoại → `HealthcareProvider`)*: Cơ sở y tế nơi khách hàng thực hiện khám / điều trị.
- `DiagnosisCode`: Mã bệnh lý chẩn đoán theo bảng phân loại quốc tế ICD-10 (ví dụ: `K29.7`, `J18.9`).
- `DiagnosisDescription`: Diễn giải chi tiết chẩn đoán lâm sàng của bác sĩ điều trị.
- `AdmissionDate`: Ngày khám hoặc ngày bắt đầu nhập viện điều trị.
- `DischargeDate`: Ngày kết thúc đợt điều trị / xuất viện (`NULL` nếu khám ngoại trú trong ngày).
- `TreatmentType`: Hình thức điều trị y tế (`OUTPATIENT`, `INPATIENT`, `DENTAL`...).

#### 10. Chứng từ đính kèm (`ClaimDocument`)
Lưu trữ siêu dữ liệu tệp chứng từ, mã băm toàn vẹn chống trùng lặp và trạng thái xác minh:
- `document_id` *(Khóa chính)*: Mã định danh chứng từ (`CHAR(6)`, ví dụ: `DOC001`).
- `claim_id` *(Khóa ngoại → `Claim`)*: Hồ sơ bồi thường mà chứng từ thuộc về.
- `DocumentType`: Phân loại chứng từ (`FINANCIAL_INVOICE`, `MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT`, `TEST_RESULT`, `OTHER`).
- `FilePath`: Khóa đường dẫn lưu trữ chuẩn Object Key trên kho lưu trữ (`claims/YYYY/MM/<ClaimID>/<timestamp>_<filename>`).
- `MimeType`: Định dạng nội dung tệp (`application/pdf`, `image/jpeg`, `image/png`...).
- `FileSize`: Dung lượng tệp tính bằng đơn vị byte (`BIGINT`).
- `FileHash`: Chuỗi mã băm `SHA-256` cố định 64 ký tự thập lục phân dùng để kiểm tra toàn vẹn tệp và phát hiện hóa đơn trùng lặp.
- `Source`: Nguồn cung cấp tài liệu (`customer`, `provider`, `employee`, `insurer`).
- `UploadedAt`: Thời điểm tệp chứng từ được tải lên hệ thống.
- `VerificationStatus`: Trạng thái kiểm tra xác thực chứng từ (`PENDING`, `VERIFIED`, `REJECTED`).
- `VerifiedBy` *(Khóa ngoại → `Employee`)*: Chuyên viên thực hiện xác minh tính hợp lệ của chứng từ.
- `VerifiedAt`: Thời điểm hoàn tất xác minh chứng từ.
- `SentToInsurerAt`: Thời điểm chứng từ được đóng gói chuyển sang hệ thống DNBH.

#### 11. Chi phí chi tiết hồ sơ (`ClaimExpense`)
Lưu trữ bảng kê từng khoản mục chi phí yêu cầu bồi thường và kết quả đối soát chi trả:
- `expense_id` *(Khóa chính)*: Mã định danh khoản mục chi phí (`CHAR(6)`, ví dụ: `EXP001`).
- `claim_id` *(Khóa ngoại → `Claim`)*: Hồ sơ bồi thường chứa khoản chi phí.
- `ExpenseType`: Tên/loại khoản mục chi phí (Tiền khám chuyên khoa, Thuốc điều trị theo toa, Xét nghiệm máu, Tiền giường nội trú...).
- `BenefitCode`: Mã nhóm quyền lợi bảo hiểm tham chiếu (`OUT_EXAM`, `OUT_DRUG`, `OUT_TEST`, `IN_HOSP`...).
- `RequestedAmount`: Số tiền khách hàng yêu cầu hoàn trả cho khoản mục này.
- `EligibleAmount`: Số tiền thuộc phạm vi hợp lệ đủ điều kiện xét duyệt.
- `RejectedAmount`: Số tiền bị DNBH từ chối chi trả tại khoản mục này.
- `ApprovedAmount`: Số tiền thực tế được DNBH phê duyệt chi trả cuối cùng.
- `Reason`: Ghi chú diễn giải lý do phê duyệt, áp dụng đồng chi trả hoặc từ chối khoản mục.

#### 12. Lịch sử xử lý hồ sơ (`ClaimHistory`)
Nhật ký kiểm toán (Audit Trail) ghi vết toàn bộ diễn biến thay đổi trạng thái và tác vụ trên hồ sơ:
- `history_id` *(Khóa chính)*: Mã bản ghi lịch sử (`CHAR(6)`, ví dụ: `HIS001`).
- `claim_id` *(Khóa ngoại → `Claim`)*: Hồ sơ bồi thường phát sinh sự kiện lịch sử.
- `ActorType`: Phân loại chủ thể thực hiện hành động (`Employee`, `System`, `Insurer`).
- `ActorID`: Mã định danh của chủ thể thực hiện (`employee_id` hoặc `insurer_id`, để `NULL` nếu do tiến trình tự động `System`).
- `OldStatus`: Trạng thái của hồ sơ trước khi thay đổi (`NULL` ở lần khởi tạo đầu tiên).
- `NewStatus`: Trạng thái của hồ sơ sau khi thực hiện thao tác.
- `Note`: Ghi chú chi tiết nội dung thao tác hoặc nguyên nhân chuyển trạng thái.
- `ChangedAt`: Dấu thời gian chính xác xảy ra sự kiện.

#### 13. Lượt gửi hồ sơ sang DNBH (`ClaimSubmission`)
Quản lý từng phiên giao dịch truyền dữ liệu hồ sơ qua API sang doanh nghiệp bảo hiểm:
- `submission_id` *(Khóa chính, tự tăng `IDENTITY`)*: Mã số định danh lượt gửi (`BIGINT`).
- `claim_id` *(Khóa ngoại → `Claim`)*: Hồ sơ bồi thường được đóng gói gửi đi.
- `insurer_id` *(Khóa ngoại → `Insurer`)*: Doanh nghiệp bảo hiểm nhận gói tin.
- `InsurerClaimRef`: Mã tham chiếu hồ sơ do DNBH cấp phản hồi về.
- `IdempotencyKey` *(Duy nhất)*: Khóa định danh giao dịch chống tạo trùng hồ sơ khi thực hiện gửi lại (`Retry`).
- `RequestPayloadHash`: Mã băm `SHA-256` (64 ký tự) của nội dung gói tin gửi đi để đối chiếu tính toàn vẹn.
- `AttemptNo`: Số thứ tự lần thử gửi của hồ sơ (`1, 2, ...`).
- `SubmissionStatus`: Trạng thái kỹ thuật của lượt gửi (`Pending`, `Sent`, `Acknowledged`, `Failed`).
- `SubmittedAt`: Thời điểm gửi gói tin đi.
- `NextRetryAt`: Thời điểm dự kiến thử gửi lại tiếp theo nếu gặp lỗi mạng tạm thời.
- `CallbackReceivedAt`: Thời điểm hệ thống nhận được phản hồi bất đồng bộ (Webhook/Callback) từ DNBH.
- `ErrorMessage`: Thông điệp lỗi kỹ thuật trong trường hợp lượt gửi thất bại.

#### 14. Kết quả phản hồi thẩm định từ DNBH (`InsurerResponse`)
Lưu trữ quyết định thẩm định chính thức do doanh nghiệp bảo hiểm trả về:
- `response_id` *(Khóa chính, tự tăng `IDENTITY`)*: Mã định danh bản ghi phản hồi (`BIGINT`).
- `submission_id` *(Khóa ngoại → `ClaimSubmission`)*: Lượt gửi hồ sơ tương ứng nhận được phản hồi này.
- `Decision`: Quyết định bồi thường của DNBH (`Approved`, `Partially approved`, `Rejected`, `Need more info`).
- `ApprovedAmount`: Tổng số tiền được DNBH chấp thuận bồi thường.
- `RejectedAmount`: Tổng số tiền bị DNBH từ chối bồi thường.
- `Reason`: Lý do thẩm định và căn cứ điều khoản hợp đồng do DNBH cung cấp.
- `ReceivedAt`: Thời điểm hệ thống tiếp nhận kết quả phản hồi.
- `RawPayload`: Nguyên văn gói tin `JSONB` phản hồi từ phía đối tác để phục vụ tra soát pháp lý.

#### 15. Yêu cầu bổ sung hồ sơ từ DNBH (`InfoRequest`)
Theo dõi chi tiết các phiếu yêu cầu bổ sung chứng từ / giải trình y tế phát sinh trong quá trình thẩm định:
- `request_id` *(Khóa chính, tự tăng `IDENTITY`)*: Mã định danh yêu cầu bổ sung (`BIGINT`).
- `claim_id` *(Khóa ngoại → `Claim`)*: Hồ sơ bồi thường cần bổ sung thông tin.
- `submission_id` *(Khóa ngoại → `ClaimSubmission`)*: Lượt gửi phát sinh yêu cầu bổ sung này.
- `RequestContent`: Nội dung chi tiết các tài liệu hoặc thông tin mà DNBH yêu cầu khách hàng cung cấp thêm.
- `RequestedAt`: Thời điểm phát sinh yêu cầu bổ sung.
- `DueDate`: Ngày hạn chót phải hoàn thành nộp bổ sung chứng từ.
- `InfoRequestStatus`: Trạng thái xử lý của yêu cầu bổ sung (`Open`, `Resolved`, `Expired`).
- `ResolvedAt`: Thời điểm chuyên viên hoàn tất thu thập chứng từ và gửi bổ sung lại cho DNBH.

#### 16. Sổ nhật ký tích hợp kỹ thuật API (`IntegrationLog`)
Ghi vết toàn bộ thông điệp HTTP/JSON trao đổi hai chiều giữa nền tảng trung gian và hệ thống các nhà bảo hiểm:
- `log_id` *(Khóa chính, tự tăng `IDENTITY`)*: Mã định danh dòng nhật ký kỹ thuật (`BIGINT`).
- `correlation_id`: Mã liên kết tương quan xuyên suốt giữa gói tin yêu cầu và gói tin phản hồi.
- `insurer_id` *(Khóa ngoại → `Insurer`)*: Nhà bảo hiểm đối tác trong phiên giao tiếp API.
- `submission_id` *(Khóa ngoại → `ClaimSubmission`)*: Lượt gửi hồ sơ liên quan (`NULL` nếu là tác vụ đồng bộ danh mục định kỳ).
- `Direction`: Chiều luồng dữ liệu tích hợp (`Outbound` — hệ thống gọi sang DNBH; `Inbound` — DNBH gọi Webhook về hệ thống).
- `Endpoint`: Đường dẫn URL endpoint thực tế được gọi.
- `HttpMethod`: Phương thức HTTP sử dụng (`POST`, `GET`, `PUT`...).
- `HttpStatus`: Mã trạng thái phản hồi HTTP (`200`, `400`, `502`, `504`...).
- `RequestPayload`: Nội dung gói tin `JSONB` gửi đi (đã che các trường nhạy cảm).
- `ResponsePayload`: Nội dung gói tin `JSONB` nhận về.
- `LatencyMs`: Thời gian xử lý / độ trễ phản hồi mạng tính bằng mili-giây (`INT`).
- `CreatedAt`: Thời điểm ghi nhận bản ghi nhật ký kỹ thuật.

---

### 3.5.2. Các mối kết hợp giữa các thực thể

Toàn bộ 16 thực thể liên kết chặt chẽ thông qua **16 mối kết hợp quan hệ** sau:

1. **Vai trò (`Role`) – Nhân viên (`Employee`) [Bản số `1 : n`]:** Một nhân viên thuộc về đúng 1 vai trò chức danh; một vai trò có thể được gán cho 0, 1 hoặc nhiều nhân viên.
2. **Vai trò (`Role`) – Tài khoản (`Account`) [Bản số `1 : n`]:** Một tài khoản đăng nhập gắn với đúng 1 vai trò phân quyền gốc; một vai trò có thể cấp cho nhiều tài khoản.
3. **Nhân viên (`Employee`) – Tài khoản (`Account`) [Bản số `1 : 0..1` (hoặc `1 : n`)]:** Một hồ sơ nhân viên nội bộ được liên kết với tài khoản đăng nhập Portal để thực hiện nghiệp vụ; tài khoản hệ thống đặc biệt có thể không gắn nhân sự cụ thể (`employee_id` cho phép `NULL`).
4. **Khách hàng (`customer`) – Hợp đồng bảo hiểm (`InsurancePolicy`) [Bản số `1 : n`]:** Một khách hàng có thể đứng tên sở hữu 1 hoặc nhiều hợp đồng bảo hiểm khác nhau; mỗi hợp đồng thuộc về đúng 1 khách hàng xác định.
5. **Nhà bảo hiểm (`Insurer`) – Hợp đồng bảo hiểm (`InsurancePolicy`) [Bản số `1 : n`]:** Một doanh nghiệp bảo hiểm phát hành nhiều hợp đồng bảo hiểm; mỗi hợp đồng do đúng 1 nhà bảo hiểm phát hành.
6. **Hợp đồng bảo hiểm (`InsurancePolicy`) – Hồ sơ bồi thường (`Claim`) [Bản số `1 : n`]:** Một hợp đồng bảo hiểm có thể phát sinh 0, 1 hoặc nhiều hồ sơ yêu cầu bồi thường trong thời hạn hiệu lực; mỗi hồ sơ bồi thường chỉ yêu cầu giải quyết quyền lợi trên đúng 1 hợp đồng duy nhất.
7. **Nhà bảo hiểm (`Insurer`) – Hồ sơ bồi thường (`Claim`) [Bản số `1 : n`]:** Một nhà bảo hiểm tiếp nhận thẩm định nhiều hồ sơ bồi thường; mỗi hồ sơ bồi thường chỉ gửi tới đúng 1 nhà bảo hiểm chịu trách nhiệm bảo hiểm.
8. **Nhân viên (`Employee`) – Hồ sơ bồi thường (`Claim`) [Bản số `1 : n` (2 vai trò: Người tạo & Người thụ lý)]:** Một nhân viên có thể khởi tạo (`created_by`) nhiều hồ sơ và được phân công thụ lý (`AssignedTo`) nhiều hồ sơ; mỗi hồ sơ được tạo bởi đúng 1 nhân viên và tại một thời điểm do tối đa 1 chuyên viên phụ trách chính.
9. **Cơ sở y tế (`HealthcareProvider`) – Thông tin y tế (`MedicalRecord`) [Bản số `1 : n`]:** Một cơ sở y tế xuất hiện trong nhiều bệnh án điều trị của nhiều hồ sơ khác nhau; mỗi bản ghi bệnh án gắn với việc khám chữa bệnh tại đúng 1 cơ sở y tế.
10. **Hồ sơ bồi thường (`Claim`) – Thông tin y tế (`MedicalRecord`) [Bản số `1 : n`]:** Một hồ sơ bồi thường có từ 1 đến nhiều đợt khám/theo dõi y tế (ví dụ đợt mổ nội trú và đợt tái khám xuất viện); mỗi bản ghi `MedicalRecord` thuộc về đúng 1 hồ sơ bồi thường.
11. **Hồ sơ bồi thường (`Claim`) – Chi phí hồ sơ (`ClaimExpense`) [Bản số `1 : n`]:** Một hồ sơ bồi thường bao gồm 1 hoặc nhiều khoản mục chi phí chi tiết; mỗi khoản mục chi phí thuộc về đúng 1 hồ sơ bồi thường.
12. **Hồ sơ bồi thường (`Claim`) – Chứng từ đính kèm (`ClaimDocument`) [Bản số `1 : n`]:** Một hồ sơ bồi thường đính kèm 0, 1 hoặc nhiều tệp chứng từ; mỗi bản ghi chứng từ thuộc về duy nhất 1 hồ sơ bồi thường.
13. **Nhân viên (`Employee`) – Chứng từ đính kèm (`ClaimDocument`) [Bản số `1 : n`]:** Một chuyên viên thẩm định có thể kiểm tra xác thực cho nhiều chứng từ; mỗi chứng từ được xác minh bởi tối đa 1 nhân viên (`VerifiedBy` là `NULL` khi đang chờ xác minh).
14. **Hồ sơ bồi thường (`Claim`) – Lịch sử hồ sơ (`ClaimHistory`) [Bản số `1 : n`]:** Một hồ sơ bồi thường lưu giữ nhiều bản ghi lịch sử chuyển đổi trạng thái suốt vòng đời; mỗi dòng lịch sử thuộc về đúng 1 hồ sơ.
15. **Hồ sơ bồi thường (`Claim`) – Lượt gửi hồ sơ (`ClaimSubmission`) [Bản số `1 : n`]:** Một hồ sơ có thể phát sinh 1 hoặc nhiều lượt gửi API sang DNBH (gửi lần đầu, thử lại khi lỗi mạng, gửi lại sau khi bổ sung chứng từ); mỗi lượt gửi thuộc về đúng 1 hồ sơ và hướng tới đúng 1 `Insurer`.
16. **Lượt gửi hồ sơ (`ClaimSubmission`) – Phản hồi (`InsurerResponse`), Yêu cầu bổ sung (`InfoRequest`) & Nhật ký tích hợp (`IntegrationLog`):**
    - Mỗi lượt gửi `ClaimSubmission` nhận về `0..n` bản ghi quyết định/thông báo trong `InsurerResponse`.
    - Mỗi lượt gửi có thể phát sinh `0..n` phiếu yêu cầu bổ sung chứng từ trong `InfoRequest` (đồng thời tham chiếu trực tiếp về `Claim`).
    - Mỗi lượt gửi ghi lại `1..n` bản ghi gói tin kỹ thuật Outbound/Inbound trong `IntegrationLog` (cùng liên kết tới `Insurer`).

---

### 3.5.3. Mô hình thực thể kết hợp (ERD)

Sơ đồ thực thể kết hợp tổng thể của toàn bộ 16 bảng trong cơ sở dữ liệu PostgreSQL được biểu diễn như sau *(khi vẽ lại trên PowerDesigner / Enterprise Architect, cần bổ sung thêm 2 thực thể `Account` nối vào `Role`, `Employee`, `customer` và `IntegrationLog` nối vào `Insurer`, `ClaimSubmission` so với bản nháp 14 bảng cũ)*:

```mermaid
erDiagram
    Role ||--o{ Employee : "phan_cong_vai_tro"
    Role ||--o{ Account : "cap_quyen_goc"
    Employee ||--o| Account : "so_huu_tai_khoan"
    customer ||--o{ Account : "lien_ket_khach_hang"
    customer ||--o{ InsurancePolicy : "so_huu_hop_dong"
    Insurer ||--o{ InsurancePolicy : "phat_hanh"
    Insurer ||--o{ Claim : "tiep_nhan_boi_thuong"
    InsurancePolicy ||--o{ Claim : "phat_sinh_yeu_cau"
    Employee ||--o{ Claim : "tao_va_thu_ly"
    HealthcareProvider ||--o{ MedicalRecord : "kham_dieu_tri"
    Claim ||--|{ MedicalRecord : "chua_benh_an"
    Claim ||--|{ ClaimExpense : "ke_khai_chi_phi"
    Claim ||--o{ ClaimDocument : "dinh_kem_chung_tu"
    Employee ||--o{ ClaimDocument : "xac_minh_chung_tu"
    Claim ||--|{ ClaimHistory : "ghi_vet_trang_thai"
    Claim ||--o{ ClaimSubmission : "chuyen_giao_api"
    Insurer ||--o{ ClaimSubmission : "nhan_goi_tin"
    ClaimSubmission ||--o{ InsurerResponse : "phan_hoi_tham_dinh"
    Claim ||--o{ InfoRequest : "can_bo_sung"
    ClaimSubmission ||--o{ InfoRequest : "phat_sinh_tu_lan_gui"
    Insurer ||--o{ IntegrationLog : "ghi_log_doi_tac"
    ClaimSubmission ||--o{ IntegrationLog : "ghi_log_ky_thuat"
```

---

### 3.5.4. Lược đồ cơ sở dữ liệu quan hệ

Ký hiệu quy ước: Thuộc tính **in đậm gạch chân** là Khóa chính (`PK`), thuộc tính *in nghiêng* kèm dấu `#` là Khóa ngoại (`FK`):

1. **customer**(**customer_id**, FullName, DateOfBirth, Phone, Email, Address, IdentityNumber, ConsentAt, ConsentVersion)
2. **Role**(**role_id**, RoleName, RoleDescription, RoleStatus, Permissions)
3. **Employee**(**employee_id**, *#role_id*, FullName, Email, Phone, Department, EmployeeStatus)
4. **Account**(**account_id**, Username, Password, Email, *#role_id*, *#employee_id*, *#customer_id*, AccountStatus, custom_permissions, CreatedAt, LastLogin)
5. **HealthcareProvider**(**provider_id**, ProviderName, ProviderType, Address, Phone, IsCashlessNetwork, ProviderStatus)
6. **Insurer**(**insurer_id**, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion, AuthType, CredentialRef, WebhookSecretRef, ProviderCodeMapping, ContactEmail, InsurerStatus)
7. **InsurancePolicy**(**policy_id**, *#insurer_id*, *#customer_id*, PolicyNumber, InsurerPolicyNumber, StartDate, EndDate, PolicyStatus, CreatedAt, LastSyncedAt)
8. **Claim**(**claim_id**, *#policy_id*, *#insurer_id*, ClaimNumber, InsurerClaimRef, ClaimType, ClaimDate, IncidentDate, ClaimAmount, ClaimStatus, Description, ReceivedChannel, *#created_by*, *#AssignedTo*)
9. **MedicalRecord**(**record_id**, *#claim_id*, *#provider_id*, DiagnosisCode, DiagnosisDescription, AdmissionDate, DischargeDate, TreatmentType)
10. **ClaimDocument**(**document_id**, *#claim_id*, DocumentType, FilePath, MimeType, FileSize, FileHash, Source, UploadedAt, VerificationStatus, *#VerifiedBy*, VerifiedAt, SentToInsurerAt)
11. **ClaimExpense**(**expense_id**, *#claim_id*, ExpenseType, BenefitCode, RequestedAmount, EligibleAmount, RejectedAmount, ApprovedAmount, Reason)
12. **ClaimHistory**(**history_id**, *#claim_id*, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt)
13. **ClaimSubmission**(**submission_id**, *#claim_id*, *#insurer_id*, InsurerClaimRef, IdempotencyKey, RequestPayloadHash, AttemptNo, SubmissionStatus, SubmittedAt, NextRetryAt, CallbackReceivedAt, ErrorMessage)
14. **InsurerResponse**(**response_id**, *#submission_id*, Decision, ApprovedAmount, RejectedAmount, Reason, ReceivedAt, RawPayload)
15. **InfoRequest**(**request_id**, *#claim_id*, *#submission_id*, RequestContent, RequestedAt, DueDate, InfoRequestStatus, ResolvedAt)
16. **IntegrationLog**(**log_id**, correlation_id, *#insurer_id*, *#submission_id*, Direction, Endpoint, HttpMethod, HttpStatus, RequestPayload, ResponsePayload, LatencyMs, CreatedAt)

---

### 3.5.5. Cấu trúc chi tiết các bảng dữ liệu vật lý (PostgreSQL)

#### Bảng 1: `customer` (Danh mục Khách hàng)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `customer_id` | `CHAR` | 6 | Mã khách hàng (`CUSxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `FullName` | `VARCHAR` | 255 | Họ và tên khách hàng / người được bảo hiểm, bắt buộc (`NOT NULL`) |
| 3 | `DateOfBirth` | `DATE` | - | Ngày tháng năm sinh của khách hàng, bắt buộc (`NOT NULL`) |
| 4 | `Phone` | `VARCHAR` | 20 | Số điện thoại liên hệ (hỗ trợ mã quốc gia), bắt buộc (`NOT NULL`) |
| 5 | `Email` | `VARCHAR` | 100 | Địa chỉ thư điện tử nhận thông báo, bắt buộc (`NOT NULL`) |
| 6 | `Address` | `VARCHAR` | 255 | Địa chỉ liên lạc / thường trú của khách hàng, bắt buộc (`NOT NULL`) |
| 7 | `IdentityNumber` | `VARCHAR` | 255 | Số CCCD/CMND (hỗ trợ lưu chuỗi mã hóa AES-256 theo NĐ 13/2023), bắt buộc (`NOT NULL`) |
| 8 | `ConsentAt` | `TIMESTAMPTZ` | - | Thời điểm khách hàng đồng thuận chia sẻ dữ liệu cá nhân với DNBH |
| 9 | `ConsentVersion` | `VARCHAR` | 20 | Phiên bản điều khoản bảo vệ dữ liệu đã đồng thuận (ví dụ: `v1.0-2026`) |

#### Bảng 2: `Role` (Danh mục Vai trò & Ma trận quyền mặc định)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `role_id` | `CHAR` | 6 | Mã vai trò (`ROLxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `RoleName` | `VARCHAR` | 255 | Tên vai trò người dùng hệ thống, bắt buộc (`NOT NULL`) |
| 3 | `RoleDescription` | `VARCHAR` | 255 | Mô tả trách nhiệm và phạm vi quyền hạn của vai trò, bắt buộc (`NOT NULL`) |
| 4 | `RoleStatus` | `VARCHAR` | 50 | Trạng thái hiệu lực vai trò (`ACTIVE`, `INACTIVE`), bắt buộc (`NOT NULL`) |
| 5 | `Permissions` | `JSONB` | - | Ma trận quyền hạn mặc định của vai trò trên 5 phân hệ chức năng |

#### Bảng 3: `Employee` (Danh mục Nhân viên nội bộ)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `employee_id` | `CHAR` | 6 | Mã nhân viên (`EMPxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `role_id` | `CHAR` | 6 | Mã vai trò, Khóa ngoại (`FK`) trỏ tới `Role(role_id)`, bắt buộc (`NOT NULL`) |
| 3 | `FullName` | `VARCHAR` | 255 | Họ và tên nhân viên xử lý / quản trị, bắt buộc (`NOT NULL`) |
| 4 | `Email` | `VARCHAR` | 100 | Địa chỉ email công vụ tại Affina, bắt buộc (`NOT NULL`) |
| 5 | `Phone` | `VARCHAR` | 20 | Số điện thoại liên hệ của nhân viên, bắt buộc (`NOT NULL`) |
| 6 | `Department` | `VARCHAR` | 50 | Phòng ban chuyên môn trực thuộc, bắt buộc (`NOT NULL`) |
| 7 | `EmployeeStatus` | `VARCHAR` | 50 | Trạng thái làm việc (`ACTIVE`, `INACTIVE`), bắt buộc (`NOT NULL`) |

#### Bảng 4: `Account` (Tài khoản đăng nhập hệ thống)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `account_id` | `CHAR` | 6 | Mã tài khoản (`ACCxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `Username` | `VARCHAR` | 50 | Tên đăng nhập hệ thống, Duy nhất (`UNIQUE`), bắt buộc (`NOT NULL`) |
| 3 | `Password` | `VARCHAR` | 255 | Chuỗi mật khẩu đã băm `SHA-256`, bắt buộc (`NOT NULL`) |
| 4 | `Email` | `VARCHAR` | 100 | Email gắn với tài khoản đăng nhập, bắt buộc (`NOT NULL`) |
| 5 | `role_id` | `CHAR` | 6 | Mã vai trò gốc, Khóa ngoại (`FK`) trỏ tới `Role(role_id)`, bắt buộc (`NOT NULL`) |
| 6 | `employee_id` | `CHAR` | 6 | Mã nhân viên nội bộ liên kết, Khóa ngoại (`FK`) trỏ tới `Employee(employee_id)` |
| 7 | `customer_id` | `CHAR` | 6 | Mã khách hàng liên kết (dự phòng mở rộng), Khóa ngoại (`FK`) trỏ tới `customer(customer_id)` |
| 8 | `AccountStatus` | `VARCHAR` | 50 | Trạng thái tài khoản (`ACTIVE`, `LOCKED`, `INACTIVE`), mặc định `'ACTIVE'`, bắt buộc (`NOT NULL`) |
| 9 | `custom_permissions` | `JSONB` | - | Quyền ghi đè ngoại lệ riêng của tài khoản, mặc định `'{}'::jsonb`, bắt buộc (`NOT NULL`) |
| 10 | `CreatedAt` | `TIMESTAMPTZ` | - | Thời điểm khởi tạo tài khoản, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |
| 11 | `LastLogin` | `TIMESTAMPTZ` | - | Thời điểm đăng nhập thành công gần nhất |

#### Bảng 5: `HealthcareProvider` (Danh mục Cơ sở y tế)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `provider_id` | `CHAR` | 6 | Mã cơ sở y tế (`HCPxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `ProviderName` | `VARCHAR` | 255 | Tên bệnh viện / phòng khám, bắt buộc (`NOT NULL`) |
| 3 | `ProviderType` | `VARCHAR` | 255 | Phân loại tuyến / loại hình cơ sở y tế, bắt buộc (`NOT NULL`) |
| 4 | `Address` | `VARCHAR` | 255 | Địa chỉ cơ sở khám chữa bệnh, bắt buộc (`NOT NULL`) |
| 5 | `Phone` | `VARCHAR` | 20 | Số điện thoại liên hệ cơ sở y tế, bắt buộc (`NOT NULL`) |
| 6 | `IsCashlessNetwork` | `BOOLEAN` | - | Cờ thuộc mạng lưới bảo lãnh viện phí (`TRUE`/`FALSE`), bắt buộc (`NOT NULL`) |
| 7 | `ProviderStatus` | `VARCHAR` | 50 | Trạng thái hợp tác (`ACTIVE`, `SUSPENDED`), bắt buộc (`NOT NULL`) |

#### Bảng 6: `Insurer` (Danh mục Nhà bảo hiểm đối tác & Cấu hình API)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `insurer_id` | `CHAR` | 6 | Mã nhà bảo hiểm (`INSxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `InsurerCode` | `VARCHAR` | 30 | Mã tích hợp đối tác, Duy nhất (`UNIQUE`), bắt buộc (`NOT NULL`) |
| 3 | `InsurerName` | `VARCHAR` | 255 | Tên công ty bảo hiểm đối tác, bắt buộc (`NOT NULL`) |
| 4 | `ApiBaseUrl` | `VARCHAR` | 255 | Địa chỉ URL gốc cổng API của đối tác, bắt buộc (`NOT NULL`) |
| 5 | `ApiVersion` | `VARCHAR` | 20 | Phiên bản giao thức API tích hợp (`v1`, `v2`...) |
| 6 | `AuthType` | `VARCHAR` | 30 | Phương thức xác thực (`API_KEY`, `OAUTH2`, `MTLS`), bắt buộc (`NOT NULL`) |
| 7 | `CredentialRef` | `VARCHAR` | 100 | Đường dẫn tham chiếu khóa xác thực trong Vault (không lưu secret thô) |
| 8 | `WebhookSecretRef` | `VARCHAR` | 100 | Đường dẫn tham chiếu secret đối soát chữ ký Webhook từ đối tác |
| 9 | `ProviderCodeMapping` | `JSONB` | - | Bảng ánh xạ mã cơ sở y tế nội bộ sang mã của nhà bảo hiểm |
| 10 | `ContactEmail` | `VARCHAR` | 100 | Email đầu mối hỗ trợ kỹ thuật / nghiệp vụ của đối tác |
| 11 | `InsurerStatus` | `VARCHAR` | 50 | Trạng thái kết nối (`ACTIVE`, `MAINTENANCE`, `INACTIVE`), bắt buộc (`NOT NULL`) |

#### Bảng 7: `InsurancePolicy` (Hợp đồng bảo hiểm tham chiếu)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `policy_id` | `CHAR` | 6 | Mã hợp đồng nội bộ (`POLxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `insurer_id` | `CHAR` | 6 | Mã nhà bảo hiểm, Khóa ngoại (`FK`) trỏ tới `Insurer(insurer_id)`, bắt buộc (`NOT NULL`) |
| 3 | `customer_id` | `CHAR` | 6 | Mã khách hàng chủ hợp đồng, Khóa ngoại (`FK`) trỏ tới `customer(customer_id)`, bắt buộc (`NOT NULL`) |
| 4 | `PolicyNumber` | `VARCHAR` | 50 | Số hợp đồng quản lý nội bộ, bắt buộc (`NOT NULL`) |
| 5 | `InsurerPolicyNumber` | `VARCHAR` | 50 | Số hợp đồng gốc do DNBH cấp, bắt buộc (`NOT NULL`) |
| 6 | `StartDate` | `DATE` | - | Ngày hợp đồng bắt đầu có hiệu lực, bắt buộc (`NOT NULL`) |
| 7 | `EndDate` | `DATE` | - | Ngày hợp đồng hết hạn hiệu lực, bắt buộc (`NOT NULL`) |
| 8 | `PolicyStatus` | `VARCHAR` | 50 | Trạng thái hiệu lực (`EFFECTIVE`, `EXPIRED`, `SUSPENDED`...), bắt buộc (`NOT NULL`) |
| 9 | `CreatedAt` | `TIMESTAMPTZ` | - | Thời điểm khởi tạo bản ghi hợp đồng, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |
| 10 | `LastSyncedAt` | `TIMESTAMPTZ` | - | Thời điểm đồng bộ thông tin lần cuối từ hệ thống DNBH |

#### Bảng 8: `Claim` (Hồ sơ yêu cầu bồi thường)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `claim_id` | `CHAR` | 6 | Mã hồ sơ bồi thường (`CLMxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `policy_id` | `CHAR` | 6 | Mã hợp đồng liên kết, Khóa ngoại (`FK`) trỏ tới `InsurancePolicy(policy_id)`, bắt buộc (`NOT NULL`) |
| 3 | `insurer_id` | `CHAR` | 6 | Mã nhà bảo hiểm thẩm định, Khóa ngoại (`FK`) trỏ tới `Insurer(insurer_id)`, bắt buộc (`NOT NULL`) |
| 4 | `ClaimNumber` | `VARCHAR` | 50 | Mã số hồ sơ giao dịch nội bộ, Duy nhất (`UNIQUE`), bắt buộc (`NOT NULL`) |
| 5 | `InsurerClaimRef` | `VARCHAR` | 50 | Mã hồ sơ tham chiếu do DNBH cấp sau khi tiếp nhận |
| 6 | `ClaimType` | `VARCHAR` | 50 | Loại hình bồi thường (`OUTPATIENT`, `INPATIENT`, `DENTAL`, `MATERNITY`, `ACCIDENT`), bắt buộc (`NOT NULL`) |
| 7 | `ClaimDate` | `DATE` | - | Ngày tiếp nhận yêu cầu bồi thường, mặc định `CURRENT_DATE`, bắt buộc (`NOT NULL`) |
| 8 | `IncidentDate` | `DATE` | - | Ngày xảy ra sự kiện bảo hiểm / khám bệnh, bắt buộc (`NOT NULL`) |
| 9 | `ClaimAmount` | `NUMERIC` | 18, 2 | Tổng số tiền khách hàng yêu cầu bồi thường (VNĐ), bắt buộc (`NOT NULL`) |
| 10 | `ClaimStatus` | `VARCHAR` | 50 | Trạng thái vòng đời hồ sơ (`Received`, `PreValidationOk`, `NeedMoreInfo`, `SubmittedToInsurer`, `Approved`, `PartiallyApproved`, `Rejected`...), bắt buộc (`NOT NULL`) |
| 11 | `Description` | `VARCHAR` | 255 | Mô tả tóm tắt sự kiện bảo hiểm và yêu cầu, bắt buộc (`NOT NULL`) |
| 12 | `ReceivedChannel` | `VARCHAR` | 30 | Kênh tiếp nhận (`WEB_PORTAL`, `MOBILE_APP`, `ZALO_MINI_APP`, `STAFF_ENTRY`), bắt buộc (`NOT NULL`) |
| 13 | `created_by` | `CHAR` | 6 | Nhân viên tạo hồ sơ, Khóa ngoại (`FK`) trỏ tới `Employee(employee_id)`, bắt buộc (`NOT NULL`) |
| 14 | `AssignedTo` | `CHAR` | 6 | Chuyên viên đang thụ lý hồ sơ, Khóa ngoại (`FK`) trỏ tới `Employee(employee_id)` |

#### Bảng 9: `MedicalRecord` (Thông tin bệnh án và chẩn đoán y tế)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `record_id` | `CHAR` | 6 | Mã thông tin y tế (`MEDxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `claim_id` | `CHAR` | 6 | Mã hồ sơ bồi thường, Khóa ngoại (`FK`) trỏ tới `Claim(claim_id)`, bắt buộc (`NOT NULL`) |
| 3 | `provider_id` | `CHAR` | 6 | Mã cơ sở y tế điều trị, Khóa ngoại (`FK`) trỏ tới `HealthcareProvider(provider_id)`, bắt buộc (`NOT NULL`) |
| 4 | `DiagnosisCode` | `VARCHAR` | 20 | Mã chẩn đoán bệnh lý theo chuẩn quốc tế ICD-10, bắt buộc (`NOT NULL`) |
| 5 | `DiagnosisDescription` | `VARCHAR` | 500 | Mô tả chi tiết chẩn đoán lâm sàng của bác sĩ, bắt buộc (`NOT NULL`) |
| 6 | `AdmissionDate` | `DATE` | - | Ngày khám hoặc ngày nhập viện bắt đầu đợt điều trị, bắt buộc (`NOT NULL`) |
| 7 | `DischargeDate` | `DATE` | - | Ngày kết thúc điều trị / xuất viện (`NULL` nếu điều trị ngoại trú) |
| 8 | `TreatmentType` | `VARCHAR` | 50 | Hình thức điều trị (`OUTPATIENT`, `INPATIENT`, `DENTAL`...), bắt buộc (`NOT NULL`) |

#### Bảng 10: `ClaimDocument` (Chứng từ và tài liệu đính kèm)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `document_id` | `CHAR` | 6 | Mã chứng từ đính kèm (`DOCxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `claim_id` | `CHAR` | 6 | Mã hồ sơ bồi thường, Khóa ngoại (`FK`) trỏ tới `Claim(claim_id)`, bắt buộc (`NOT NULL`) |
| 3 | `DocumentType` | `VARCHAR` | 50 | Loại chứng từ (`FINANCIAL_INVOICE`, `MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT`, `TEST_RESULT`, `OTHER`), bắt buộc (`NOT NULL`) |
| 4 | `FilePath` | `VARCHAR` | 500 | Đường dẫn lưu trữ chuẩn Object Key trên kho tệp, bắt buộc (`NOT NULL`) |
| 5 | `MimeType` | `VARCHAR` | 100 | Định dạng MIME của tệp (`application/pdf`, `image/jpeg`...), bắt buộc (`NOT NULL`) |
| 6 | `FileSize` | `BIGINT` | 8 byte | Dung lượng tệp tin tính bằng byte, bắt buộc (`NOT NULL`) |
| 7 | `FileHash` | `CHAR` | 64 | Mã băm `SHA-256` (64 ký tự hex) xác thực toàn vẹn và chống trùng lặp hóa đơn, bắt buộc (`NOT NULL`) |
| 8 | `Source` | `VARCHAR` | 30 | Nguồn tải lên (`customer`, `provider`, `employee`, `insurer`), bắt buộc (`NOT NULL`) |
| 9 | `UploadedAt` | `TIMESTAMPTZ` | - | Thời điểm tải tài liệu lên hệ thống, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |
| 10 | `VerificationStatus` | `VARCHAR` | 30 | Trạng thái xác minh chứng từ (`PENDING`, `VERIFIED`, `REJECTED`), mặc định `'PENDING'`, bắt buộc (`NOT NULL`) |
| 11 | `VerifiedBy` | `CHAR` | 6 | Mã nhân viên xác minh chứng từ, Khóa ngoại (`FK`) trỏ tới `Employee(employee_id)` |
| 12 | `VerifiedAt` | `TIMESTAMPTZ` | - | Thời điểm hoàn tất xác minh chứng từ |
| 13 | `SentToInsurerAt` | `TIMESTAMPTZ` | - | Thời điểm chứng từ được chuyển giao sang DNBH |

#### Bảng 11: `ClaimExpense` (Chi phí bồi thường theo từng khoản mục)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `expense_id` | `CHAR` | 6 | Mã khoản mục chi phí (`EXPxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `claim_id` | `CHAR` | 6 | Mã hồ sơ bồi thường, Khóa ngoại (`FK`) trỏ tới `Claim(claim_id)`, bắt buộc (`NOT NULL`) |
| 3 | `ExpenseType` | `VARCHAR` | 255 | Tên khoản mục chi phí (Tiền khám, Thuốc men, Phẫu thuật, Xét nghiệm...), bắt buộc (`NOT NULL`) |
| 4 | `BenefitCode` | `VARCHAR` | 50 | Mã nhóm quyền lợi khớp danh mục tích hợp của DNBH |
| 5 | `RequestedAmount` | `NUMERIC` | 18, 2 | Số tiền khách hàng yêu cầu bồi thường cho khoản mục, bắt buộc (`NOT NULL`) |
| 6 | `EligibleAmount` | `NUMERIC` | 18, 2 | Số tiền hợp lệ đủ điều kiện xét bồi thường |
| 7 | `RejectedAmount` | `NUMERIC` | 18, 2 | Số tiền bị DNBH từ chối chi trả |
| 8 | `ApprovedAmount` | `NUMERIC` | 18, 2 | Số tiền thực tế được DNBH phê duyệt chi trả cuối cùng |
| 9 | `Reason` | `VARCHAR` | 255 | Diễn giải lý do chấp thuận, đồng chi trả hoặc từ chối khoản mục |

#### Bảng 12: `ClaimHistory` (Lịch sử thay đổi trạng thái hồ sơ – Audit Log)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `history_id` | `CHAR` | 6 | Mã bản ghi lịch sử (`HISxxx`), Khóa chính (`PK`), bắt buộc (`NOT NULL`) |
| 2 | `claim_id` | `CHAR` | 6 | Mã hồ sơ bồi thường, Khóa ngoại (`FK`) trỏ tới `Claim(claim_id)`, bắt buộc (`NOT NULL`) |
| 3 | `ActorType` | `VARCHAR` | 20 | Chủ thể thực hiện thay đổi (`Employee`, `System`, `Insurer`), bắt buộc (`NOT NULL`) |
| 4 | `ActorID` | `VARCHAR` | 20 | Mã định danh chủ thể thực hiện (`employee_id` hoặc `insurer_id`, `NULL` nếu `System`) |
| 5 | `OldStatus` | `VARCHAR` | 50 | Trạng thái trước khi đổi (`NULL` ở lần khởi tạo đầu tiên) |
| 6 | `NewStatus` | `VARCHAR` | 50 | Trạng thái mới sau khi chuyển đổi, bắt buộc (`NOT NULL`) |
| 7 | `Note` | `VARCHAR` | 255 | Ghi chú chi tiết lý do hoặc nội dung tác vụ |
| 8 | `ChangedAt` | `TIMESTAMPTZ` | - | Thời điểm ghi nhận thay đổi, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |

#### Bảng 13: `ClaimSubmission` (Các lượt gửi hồ sơ qua API sang DNBH)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `submission_id` | `BIGINT` | 8 byte | Mã định danh lượt gửi (`GENERATED ALWAYS AS IDENTITY`), Khóa chính (`PK`) |
| 2 | `claim_id` | `CHAR` | 6 | Mã hồ sơ bồi thường, Khóa ngoại (`FK`) trỏ tới `Claim(claim_id)`, bắt buộc (`NOT NULL`) |
| 3 | `insurer_id` | `CHAR` | 6 | Mã nhà bảo hiểm nhận hồ sơ, Khóa ngoại (`FK`) trỏ tới `Insurer(insurer_id)`, bắt buộc (`NOT NULL`) |
| 4 | `InsurerClaimRef` | `VARCHAR` | 50 | Mã tham chiếu hồ sơ do DNBH trả về khi tiếp nhận |
| 5 | `IdempotencyKey` | `VARCHAR` | 64 | Khóa chống gửi trùng lặp giao dịch khi retry, Duy nhất (`UNIQUE`), bắt buộc (`NOT NULL`) |
| 6 | `RequestPayloadHash` | `CHAR` | 64 | Mã băm `SHA-256` kiểm tra tính toàn vẹn của gói tin gửi đi |
| 7 | `AttemptNo` | `INT` | 4 byte | Số thứ tự lần thử gửi API, mặc định `1`, bắt buộc (`NOT NULL`) |
| 8 | `SubmissionStatus` | `VARCHAR` | 30 | Trạng thái lượt gửi (`Pending`, `Sent`, `Acknowledged`, `Failed`), bắt buộc (`NOT NULL`) |
| 9 | `SubmittedAt` | `TIMESTAMPTZ` | - | Thời điểm gửi gói tin sang cổng API nhà bảo hiểm |
| 10 | `NextRetryAt` | `TIMESTAMPTZ` | - | Thời điểm dự kiến thử gửi lại tiếp theo nếu gặp lỗi mạng tạm thời |
| 11 | `CallbackReceivedAt` | `TIMESTAMPTZ` | - | Thời điểm nhận phản hồi Callback / Webhook từ DNBH |
| 12 | `ErrorMessage` | `VARCHAR` | 500 | Thông báo lỗi chi tiết nếu phiên gửi thất bại |

#### Bảng 14: `InsurerResponse` (Kết quả thẩm định từ DNBH)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `response_id` | `BIGINT` | 8 byte | Mã kết quả phản hồi (`GENERATED ALWAYS AS IDENTITY`), Khóa chính (`PK`) |
| 2 | `submission_id` | `BIGINT` | 8 byte | Mã lượt gửi tương ứng, Khóa ngoại (`FK`) trỏ tới `ClaimSubmission(submission_id)`, bắt buộc (`NOT NULL`) |
| 3 | `Decision` | `VARCHAR` | 30 | Quyết định bồi thường (`Approved`, `Partially approved`, `Rejected`, `Need more info`), bắt buộc (`NOT NULL`) |
| 4 | `ApprovedAmount` | `NUMERIC` | 18, 2 | Tổng số tiền được nhà bảo hiểm chấp thuận chi trả |
| 5 | `RejectedAmount` | `NUMERIC` | 18, 2 | Tổng số tiền bị nhà bảo hiểm từ chối bồi thường |
| 6 | `Reason` | `VARCHAR` | 500 | Diễn giải lý do và căn cứ điều khoản bảo hiểm cho quyết định |
| 7 | `ReceivedAt` | `TIMESTAMPTZ` | - | Thời điểm nhận kết quả từ DNBH, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |
| 8 | `RawPayload` | `JSONB` | - | Nguyên văn gói tin JSON phản hồi phục vụ đối soát, bắt buộc (`NOT NULL`) |

#### Bảng 15: `InfoRequest` (Phiếu yêu cầu bổ sung chứng từ từ DNBH)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `request_id` | `BIGINT` | 8 byte | Mã yêu cầu bổ sung (`GENERATED ALWAYS AS IDENTITY`), Khóa chính (`PK`) |
| 2 | `claim_id` | `CHAR` | 6 | Mã hồ sơ cần bổ sung, Khóa ngoại (`FK`) trỏ tới `Claim(claim_id)`, bắt buộc (`NOT NULL`) |
| 3 | `submission_id` | `BIGINT` | 8 byte | Mã lượt gửi phát sinh yêu cầu, Khóa ngoại (`FK`) trỏ tới `ClaimSubmission(submission_id)` |
| 4 | `RequestContent` | `VARCHAR` | 1000 | Nội dung chứng từ / thông tin DNBH yêu cầu bổ sung, bắt buộc (`NOT NULL`) |
| 5 | `RequestedAt` | `TIMESTAMPTZ` | - | Thời điểm phát sinh yêu cầu bổ sung, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |
| 6 | `DueDate` | `DATE` | - | Hạn chót hoàn thành nộp bổ sung hồ sơ |
| 7 | `InfoRequestStatus` | `VARCHAR` | 30 | Trạng thái yêu cầu (`Open`, `Resolved`, `Expired`), mặc định `'Open'`, bắt buộc (`NOT NULL`) |
| 8 | `ResolvedAt` | `TIMESTAMPTZ` | - | Thời điểm hoàn tất bổ sung và gửi lại chứng từ |

#### Bảng 16: `IntegrationLog` (Sổ nhật ký kỹ thuật tích hợp API)
| STT | Tên thuộc tính | Kiểu dữ liệu | Kích thước | Ràng buộc & Ý nghĩa |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `log_id` | `BIGINT` | 8 byte | Mã bản ghi nhật ký (`GENERATED ALWAYS AS IDENTITY`), Khóa chính (`PK`) |
| 2 | `correlation_id` | `VARCHAR` | 64 | Mã liên kết tương quan toàn trình giữa Request và Response, bắt buộc (`NOT NULL`) |
| 3 | `insurer_id` | `CHAR` | 6 | Mã nhà bảo hiểm giao tiếp, Khóa ngoại (`FK`) trỏ tới `Insurer(insurer_id)`, bắt buộc (`NOT NULL`) |
| 4 | `submission_id` | `BIGINT` | 8 byte | Mã lượt gửi hồ sơ liên quan, Khóa ngoại (`FK`) trỏ tới `ClaimSubmission(submission_id)` |
| 5 | `Direction` | `VARCHAR` | 10 | Chiều giao tiếp (`Outbound` gửi đi / `Inbound` nhận về), bắt buộc (`NOT NULL`) |
| 6 | `Endpoint` | `VARCHAR` | 255 | Địa chỉ đường dẫn API được gọi, bắt buộc (`NOT NULL`) |
| 7 | `HttpMethod` | `VARCHAR` | 10 | Phương thức HTTP (`POST`, `GET`, `PUT`...) |
| 8 | `HttpStatus` | `INT` | 4 byte | Mã phản hồi HTTP (`200`, `400`, `502`, `504`...) |
| 9 | `RequestPayload` | `JSONB` | - | Dữ liệu gói tin gửi đi (đã ẩn trường bảo mật nhạy cảm) |
| 10 | `ResponsePayload` | `JSONB` | - | Dữ liệu gói tin phản hồi nhận về |
| 11 | `LatencyMs` | `INT` | 4 byte | Thời gian xử lý / độ trễ phản hồi tính bằng mili-giây |
| 12 | `CreatedAt` | `TIMESTAMPTZ` | - | Thời điểm tạo dòng nhật ký, mặc định `CURRENT_TIMESTAMP`, bắt buộc (`NOT NULL`) |

---

### 3.5.6. Thiết kế các chỉ mục tối ưu hiệu năng truy vấn (Indexes)

Để đảm bảo thời gian phản hồi dưới 3 giây khi dữ liệu hồ sơ, chứng từ và nhật ký API tăng trưởng lớn, hệ thống triển khai **8 chỉ mục chuyên biệt** trên PostgreSQL:

**Bảng 3.42: Danh mục các chỉ mục (Indexes) tối ưu hiệu năng trên cơ sở dữ liệu**

| STT | Tên chỉ mục | Bảng áp dụng | Cột đánh chỉ mục & Điều kiện lọc | Mục đích tối ưu nghiệp vụ |
| :---: | :--- | :--- | :--- | :--- |
| 1 | `idx_claim_status_assigned` | `Claim` | `(ClaimStatus, AssignedTo)` | Tăng tốc lọc danh sách hồ sơ theo trạng thái và chuyên viên thụ lý trên bảng điều khiển. |
| 2 | `idx_claim_insurer_ref` | `Claim` | `(InsurerClaimRef)` | Tra cứu tức thời hồ sơ nội bộ từ mã tham chiếu đối tác khi nhận Webhook Inbound. |
| 3 | `idx_policy_numbers` | `InsurancePolicy` | `(PolicyNumber, InsurerPolicyNumber)` | Tối ưu tìm kiếm hợp đồng bảo hiểm theo cả số hợp đồng nội bộ và số hợp đồng của DNBH. |
| 4 | `idx_document_file_hash` | `ClaimDocument` | `(FileHash)` | Đối chiếu tức thời mã băm `SHA-256` để phát hiện hóa đơn/chứng từ bị nộp trùng lặp trên toàn hệ thống. |
| 5 | `idx_document_claim_id` | `ClaimDocument` | `(claim_id)` | Tăng tốc tải danh sách chứng từ đính kèm khi mở màn hình Chi tiết hồ sơ. |
| 6 | `idx_submission_retry` | `ClaimSubmission` | `(SubmissionStatus, NextRetryAt) WHERE SubmissionStatus IN ('Pending', 'Failed')` | Chỉ mục từng phần (*Partial Index*) giúp tiến trình quét các lượt gửi lỗi cần thử lại (`Retry`) cực nhanh mà không quét các bản ghi đã thành công. |
| 7 | `idx_integration_correlation` | `IntegrationLog` | `(correlation_id)` | Truy vết cặp gói tin Request – Response theo mã tương quan xuyên suốt. |
| 8 | `idx_integration_created_at` | `IntegrationLog` | `(CreatedAt)` | Tối ưu phân trang và lọc sổ nhật ký kỹ thuật API theo thứ tự thời gian mới nhất. |

---

### 3.5.7. Các ràng buộc toàn vẹn trên cơ sở dữ liệu (Integrity Constraints)

Để bảo đảm tính chính xác, nhất quán và chống sai lệch nghiệp vụ bồi thường bảo hiểm ở cả tầng Hệ quản trị CSDL PostgreSQL lẫn tầng Dịch vụ nghiệp vụ (`Service Layer`), hệ thống thiết lập đầy đủ **5 nhóm ràng buộc toàn vẹn (RBTV)** phân loại theo bối cảnh tác động trên một quan hệ và trên nhiều quan hệ.

*Quy ước ký hiệu trong Bảng tầm ảnh hưởng:*
- Dấu **`+`** (Thêm – `INSERT`): Thao tác thêm bộ mới có khả năng vi phạm ràng buộc, bắt buộc phải kiểm tra.
- Dấu **`-`** (Xóa – `DELETE`): Thao tác xóa bộ có khả năng vi phạm ràng buộc, bắt buộc phải kiểm tra.
- Dấu **`*`** (Sửa – `UPDATE`): Thao tác cập nhật giá trị thuộc tính nằm trong tập thuộc tính nhạy cảm có khả năng vi phạm ràng buộc, bắt buộc phải kiểm tra *(ghi kèm tên các thuộc tính cần kiểm tra trong ngoặc)*.
- Ô **`Không`** (`-` trống): Thao tác không làm vi phạm ràng buộc toàn vẹn đó.

---

#### 3.5.7.1. Ràng buộc miền giá trị (Domain Constraints)

Ràng buộc miền giá trị quy định tập giá trị hợp lệ của từng thuộc tính đơn lẻ trên một quan hệ:

- **RB_MG01 (Miền giá trị số tiền tài chính):**
  - *Bối cảnh:* `Claim`, `ClaimExpense`, `InsurerResponse`.
  - *Nội dung:* Tổng số tiền yêu cầu bồi thường của hồ sơ phải lớn hơn 0; các khoản mục tiền chi tiết và tiền duyệt/từ chối phải là số không âm.
  - *Biểu diễn hình thức:*
    - `∀ c ∈ Claim: c.ClaimAmount > 0`
    - `∀ e ∈ ClaimExpense: e.RequestedAmount > 0 ∧ (e.EligibleAmount IS NULL ∨ e.EligibleAmount >= 0) ∧ (e.ApprovedAmount IS NULL ∨ e.ApprovedAmount >= 0) ∧ (e.RejectedAmount IS NULL ∨ e.RejectedAmount >= 0)`

- **RB_MG02 (Miền giá trị trạng thái chuẩn hóa):**
  - *Bối cảnh:* `Account`, `InsurancePolicy`, `Claim`, `ClaimDocument`, `ClaimSubmission`, `InsurerResponse`, `InfoRequest`, `IntegrationLog`.
  - *Nội dung:* Các thuộc tính trạng thái và phân loại luồng chỉ được nhận giá trị thuộc tập danh mục cho phép của hệ thống.
  - *Biểu diễn hình thức:*
    - `∀ a ∈ Account: a.AccountStatus ∈ {'ACTIVE', 'LOCKED', 'INACTIVE'}`
    - `∀ p ∈ InsurancePolicy: p.PolicyStatus ∈ {'EFFECTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED'}`
    - `∀ d ∈ ClaimDocument: d.VerificationStatus ∈ {'PENDING', 'VERIFIED', 'REJECTED'}`
    - `∀ s ∈ ClaimSubmission: s.SubmissionStatus ∈ {'Pending', 'Sent', 'Acknowledged', 'Failed'} ∧ s.AttemptNo >= 1`
    - `∀ r ∈ InsurerResponse: r.Decision ∈ {'Approved', 'Partially approved', 'Rejected', 'Need more info'}`
    - `∀ i ∈ InfoRequest: i.InfoRequestStatus ∈ {'Open', 'Resolved', 'Expired'}`
    - `∀ l ∈ IntegrationLog: l.Direction ∈ {'Outbound', 'Inbound'}`

- **RB_MG03 (Miền định dạng mã bệnh ICD-10 và thông số tệp chứng từ):**
  - *Bối cảnh:* `MedicalRecord`, `ClaimDocument`.
  - *Nội dung:* Mã chẩn đoán bệnh `DiagnosisCode` phải tuân thủ định dạng phân loại bệnh tật quốc tế ICD-10; dung lượng tệp chứng từ phải lớn hơn 0 và không vượt quá 25MB (`26.214.400` byte); mã băm `FileHash` phải đúng độ dài 64 ký tự hexa của thuật toán `SHA-256`.
  - *Biểu diễn hình thức:*
    - `∀ m ∈ MedicalRecord: m.DiagnosisCode ~ '^[A-Z][0-9]{2}(\.[0-9]{1,2})?$'`
    - `∀ d ∈ ClaimDocument: 0 < d.FileSize <= 26214400 ∧ LENGTH(d.FileHash) = 64`

**Bảng 3.43: Bảng tầm ảnh hưởng của nhóm Ràng buộc miền giá trị**

| Mã RBTV | Quan hệ bối cảnh | Thêm (`+`) | Xóa (`-`) | Sửa (`*`) |
| :---: | :--- | :---: | :---: | :---: |
| **RB_MG01** | `Claim`, `ClaimExpense` | `+` | Không | `* (ClaimAmount, RequestedAmount, EligibleAmount, ApprovedAmount, RejectedAmount)` |
| **RB_MG02** | `Account`, `InsurancePolicy`, `ClaimDocument`, `ClaimSubmission`, `InsurerResponse`, `InfoRequest`, `IntegrationLog` | `+` | Không | `* (Các thuộc tính Status, Decision, Direction, AttemptNo)` |
| **RB_MG03** | `MedicalRecord`, `ClaimDocument` | `+` | Không | `* (DiagnosisCode, FileSize, FileHash)` |

---

#### 3.5.7.2. Ràng buộc liên thuộc tính (Inter-attribute / Tuple Constraints)

Ràng buộc liên thuộc tính kiểm soát mối tương quan logic giữa hai hay nhiều thuộc tính trên **cùng một bộ (dòng)** của **một quan hệ**:

- **RB_LTT01 (Thứ tự thời hạn hiệu lực hợp đồng bảo hiểm):**
  - *Bối cảnh:* `InsurancePolicy`.
  - *Nội dung:* Ngày kết thúc hiệu lực hợp đồng bảo hiểm phải luôn sau ngày bắt đầu hiệu lực.
  - *Biểu diễn hình thức:* `∀ p ∈ InsurancePolicy: p.EndDate > p.StartDate`

- **RB_LTT02 (Thứ tự thời gian sự kiện bảo hiểm và ngày tiếp nhận hồ sơ):**
  - *Bối cảnh:* `Claim`.
  - *Nội dung:* Ngày hệ thống tiếp nhận yêu cầu bồi thường (`ClaimDate`) phải lớn hơn hoặc bằng ngày xảy ra sự kiện khám chữa bệnh/tai nạn (`IncidentDate`).
  - *Biểu diễn hình thức:* `∀ c ∈ Claim: c.ClaimDate >= c.IncidentDate`

- **RB_LTT03 (Tính hợp lý giữa ngày nhập viện và ngày xuất viện):**
  - *Bối cảnh:* `MedicalRecord`.
  - *Nội dung:* Nếu đợt điều trị có ghi nhận ngày xuất viện (`DischargeDate ≠ NULL`) thì ngày xuất viện phải lớn hơn hoặc bằng ngày nhập viện (`AdmissionDate`).
  - *Biểu diễn hình thức:* `∀ m ∈ MedicalRecord: m.DischargeDate IS NULL ∨ m.DischargeDate >= m.AdmissionDate`

- **RB_LTT04 (Cân đối toán học trên từng khoản mục chi phí bồi thường):**
  - *Bối cảnh:* `ClaimExpense`.
  - *Nội dung:* Khi khoản mục chi phí đã được đối soát kết quả thẩm định (`ApprovedAmount ≠ NULL`), số tiền được duyệt không được vượt quá số tiền hợp lệ và số tiền yêu cầu; đồng thời tổng số tiền được duyệt và số tiền bị từ chối của khoản mục phải bằng đúng số tiền khách hàng yêu cầu.
  - *Biểu diễn hình thức:* `∀ e ∈ ClaimExpense: e.ApprovedAmount IS NULL ∨ (0 <= e.ApprovedAmount <= e.EligibleAmount <= e.RequestedAmount ∧ e.ApprovedAmount + e.RejectedAmount = e.RequestedAmount)`

- **RB_LTT05 (Tính nhất quán thông tin xác minh chứng từ):**
  - *Bối cảnh:* `ClaimDocument`.
  - *Nội dung:* Nếu chứng từ đang ở trạng thái chờ xác minh (`PENDING`) thì chưa có người xác minh và thời điểm xác minh; ngược lại nếu đã xác thực (`VERIFIED`) hoặc bị từ chối (`REJECTED`) thì bắt buộc phải có dấu thời gian xác minh (`VerifiedAt`).
  - *Biểu diễn hình thức:* `∀ d ∈ ClaimDocument: (d.VerificationStatus = 'PENDING' ⇒ d.VerifiedBy IS NULL ∧ d.VerifiedAt IS NULL) ∧ (d.VerificationStatus ∈ {'VERIFIED', 'REJECTED'} ⇒ d.VerifiedAt IS NOT NULL)`

- **RB_LTT06 (Tính nhất quán thời hạn và kết quả đóng phiếu yêu cầu bổ sung):**
  - *Bối cảnh:* `InfoRequest`.
  - *Nội dung:* Hạn chót nộp bổ sung (`DueDate`) không được nhỏ hơn ngày phát sinh yêu cầu (`RequestedAt`); nếu phiếu yêu cầu đã hoàn tất (`InfoRequestStatus = 'Resolved'`) thì bắt buộc có thời điểm hoàn tất `ResolvedAt >= RequestedAt`.
  - *Biểu diễn hình thức:* `∀ i ∈ InfoRequest: (i.DueDate IS NULL ∨ i.DueDate >= DATE(i.RequestedAt)) ∧ (i.InfoRequestStatus = 'Resolved' ⇔ (i.ResolvedAt IS NOT NULL ∧ i.ResolvedAt >= i.RequestedAt))`

**Bảng 3.44: Bảng tầm ảnh hưởng của nhóm Ràng buộc liên thuộc tính**

| Mã RBTV | Quan hệ bối cảnh | Thêm (`+`) | Xóa (`-`) | Sửa (`*`) |
| :---: | :--- | :---: | :---: | :---: |
| **RB_LTT01** | `InsurancePolicy` | `+` | Không | `* (StartDate, EndDate)` |
| **RB_LTT02** | `Claim` | `+` | Không | `* (IncidentDate, ClaimDate)` |
| **RB_LTT03** | `MedicalRecord` | `+` | Không | `* (AdmissionDate, DischargeDate)` |
| **RB_LTT04** | `ClaimExpense` | `+` | Không | `* (RequestedAmount, EligibleAmount, ApprovedAmount, RejectedAmount)` |
| **RB_LTT05** | `ClaimDocument` | `+` | Không | `* (VerificationStatus, VerifiedBy, VerifiedAt)` |
| **RB_LTT06** | `InfoRequest` | `+` | Không | `* (RequestedAt, DueDate, InfoRequestStatus, ResolvedAt)` |

---

#### 3.5.7.3. Ràng buộc liên bộ (Inter-tuple Constraints)

Ràng buộc liên bộ quy định mối quan hệ giữa **các bộ (dòng) khác nhau** trên **cùng một quan hệ** (bao gồm ràng buộc khóa chính, khóa ứng viên duy nhất và quy tắc chống trùng lặp nghiệp vụ):

- **RB_LB01 (Tính duy nhất của Khóa chính và các mã định danh nghiệp vụ):**
  - *Bối cảnh:* Tất cả 16 quan hệ (đặc biệt trên `Account`, `customer`, `Insurer`, `InsurancePolicy`, `Claim`, `ClaimSubmission`).
  - *Nội dung:* Ngoài việc khóa chính (`PK`) không được trùng lặp trên mọi bảng, hai tài khoản khác nhau không được trùng `Username` (không phân biệt hoa thường); hai khách hàng khác nhau không được trùng số định danh `IdentityNumber`; hai nhà bảo hiểm không trùng `InsurerCode`; hai hồ sơ bồi thường không trùng `ClaimNumber`; hai lượt gửi API không trùng `IdempotencyKey`.
  - *Biểu diễn hình thức:*
    - `∀ a1, a2 ∈ Account: a1.account_id ≠ a2.account_id ⇒ LOWER(a1.Username) ≠ LOWER(a2.Username)`
    - `∀ c1, c2 ∈ Claim: c1.claim_id ≠ c2.claim_id ⇒ c1.ClaimNumber ≠ c2.ClaimNumber`
    - `∀ s1, s2 ∈ ClaimSubmission: s1.submission_id ≠ s2.submission_id ⇒ s1.IdempotencyKey ≠ s2.IdempotencyKey`

- **RB_LB02 (Chống tải trùng tệp chứng từ theo mã băm SHA-256 trong cùng một hồ sơ):**
  - *Bối cảnh:* `ClaimDocument` *(hiện thực trong `documentService.saveClaimDocument`)*.
  - *Nội dung:* Trong phạm vi cùng một hồ sơ bồi thường (`claim_id`), không được phép tồn tại hai bản ghi chứng từ khác nhau có cùng chuỗi mã băm nội dung `FileHash` (`SHA-256`). *(Nếu trùng `FileHash` với chứng từ thuộc `claim_id` khác, hệ thống phát cảnh báo nghi vấn nộp trùng hóa đơn giữa nhiều hồ sơ)*.
  - *Biểu diễn hình thức:* `∀ d1, d2 ∈ ClaimDocument: (d1.document_id ≠ d2.document_id ∧ d1.claim_id = d2.claim_id) ⇒ d1.FileHash ≠ d2.FileHash`

- **RB_LB03 (Phân biệt số thứ tự lần thử gửi API trong cùng một hồ sơ):**
  - *Bối cảnh:* `ClaimSubmission`.
  - *Nội dung:* Đối với cùng một hồ sơ bồi thường (`claim_id`), mỗi lượt gửi lại (`Retry` / `Resubmit`) phải mang số thứ tự lần gửi `AttemptNo` tăng dần và đôi một khác nhau.
  - *Biểu diễn hình thức:* `∀ s1, s2 ∈ ClaimSubmission: (s1.submission_id ≠ s2.submission_id ∧ s1.claim_id = s2.claim_id) ⇒ s1.AttemptNo ≠ s2.AttemptNo`

- **RB_LB04 (Bảo toàn tối thiểu một tài khoản Quản trị viên đang hoạt động):**
  - *Bối cảnh:* `Account` *(hiện thực trong `authService.updateAccountRoleAndPermissions`)*.
  - *Nội dung:* Tại mọi thời điểm, trong quan hệ `Account` phải luôn tồn tại ít nhất một bộ có trạng thái `AccountStatus = 'ACTIVE'` nắm giữ quyền quản trị cấu hình hệ thống (`role_id = 'ROL001'` hoặc quyền hiệu lực `SYSTEM_CONFIG = 'FULL'`). Không cho phép khóa hoặc hạ quyền của Quản trị viên đang hoạt động cuối cùng.
  - *Biểu diễn hình thức:* `COUNT({ a ∈ Account | a.AccountStatus = 'ACTIVE' ∧ EffectivePerm(a, 'SYSTEM_CONFIG') = 'FULL' }) >= 1`

**Bảng 3.45: Bảng tầm ảnh hưởng của nhóm Ràng buộc liên bộ**

| Mã RBTV | Quan hệ bối cảnh | Thêm (`+`) | Xóa (`-`) | Sửa (`*`) |
| :---: | :--- | :---: | :---: | :---: |
| **RB_LB01** | `Account`, `customer`, `Insurer`, `Claim`, `ClaimSubmission` | `+` | Không | `* (Username, IdentityNumber, InsurerCode, ClaimNumber, IdempotencyKey)` |
| **RB_LB02** | `ClaimDocument` | `+` | Không | `* (claim_id, FileHash)` |
| **RB_LB03** | `ClaimSubmission` | `+` | Không | `* (claim_id, AttemptNo)` |
| **RB_LB04** | `Account` | Không | `-` | `* (AccountStatus, role_id, custom_permissions)` |

---

#### 3.5.7.4. Ràng buộc liên quan hệ — Phụ thuộc tồn tại / Toàn vẹn tham chiếu (Referential Integrity)

Ràng buộc phụ thuộc tồn tại đảm bảo mọi giá trị khóa ngoại (`FK`) khác `NULL` ở quan hệ con (quan hệ tham chiếu $R_{\text{con}}$) bắt buộc phải tồn tại trong tập giá trị khóa chính (`PK`) của quan hệ cha (quan hệ được tham chiếu $R_{\text{cha}}$). Toàn bộ **21 khóa ngoại** trên 16 bảng đều được thiết lập quy tắc `ON DELETE NO ACTION` và `ON UPDATE NO ACTION` để ngăn chặn việc xóa nhầm danh mục làm mất dấu vết lịch sử tài chính – y tế:

- *Biểu diễn hình thức tổng quát:* `Π_{FK}(σ_{FK IS NOT NULL}(R_con)) ⊆ Π_{PK}(R_cha)`
- *Danh sách các phụ thuộc tồn tại cốt lõi:*
  1. `Employee[role_id] ⊆ Role[role_id]` ; `Account[role_id] ⊆ Role[role_id]`
  2. `Account[employee_id] ⊆ Employee[employee_id]` ; `Account[customer_id] ⊆ customer[customer_id]`
  3. `InsurancePolicy[customer_id] ⊆ customer[customer_id]` ; `InsurancePolicy[insurer_id] ⊆ Insurer[insurer_id]`
  4. `Claim[policy_id] ⊆ InsurancePolicy[policy_id]` ; `Claim[insurer_id] ⊆ Insurer[insurer_id]`
  5. `Claim[created_by] ⊆ Employee[employee_id]` ; `Claim[AssignedTo] ⊆ Employee[employee_id]`
  6. `MedicalRecord[claim_id] ⊆ Claim[claim_id]` ; `MedicalRecord[provider_id] ⊆ HealthcareProvider[provider_id]`
  7. `ClaimDocument[claim_id] ⊆ Claim[claim_id]` ; `ClaimDocument[VerifiedBy] ⊆ Employee[employee_id]`
  8. `ClaimExpense[claim_id] ⊆ Claim[claim_id]` ; `ClaimHistory[claim_id] ⊆ Claim[claim_id]`
  9. `ClaimSubmission[claim_id] ⊆ Claim[claim_id]` ; `ClaimSubmission[insurer_id] ⊆ Insurer[insurer_id]`
  10. `InsurerResponse[submission_id] ⊆ ClaimSubmission[submission_id]`
  11. `InfoRequest[claim_id] ⊆ Claim[claim_id]` ; `InfoRequest[submission_id] ⊆ ClaimSubmission[submission_id]`
  12. `IntegrationLog[insurer_id] ⊆ Insurer[insurer_id]` ; `IntegrationLog[submission_id] ⊆ ClaimSubmission[submission_id]`

**Bảng 3.46: Bảng tầm ảnh hưởng tổng quát của Ràng buộc tham chiếu (Liên quan hệ)**

| Vai trò quan hệ | Thêm (`+`) | Xóa (`-`) | Sửa (`*`) |
| :--- | :---: | :---: | :---: |
| **Quan hệ cha ($R_{\text{cha}}$)** *(VD: `Role`, `Employee`, `customer`, `Insurer`, `InsurancePolicy`, `Claim`, `ClaimSubmission`)* | Không | `-` *(Chặn xóa nếu đang có bộ con tham chiếu)* | `* (PK)` *(Chặn đổi mã khóa chính đang được tham chiếu)* |
| **Quan hệ con ($R_{\text{con}}$)** *(VD: `Account`, `InsurancePolicy`, `Claim`, `MedicalRecord`, `ClaimExpense`, `ClaimDocument`, `InsurerResponse`, `InfoRequest`, `IntegrationLog`)* | `+` *(Kiểm tra FK tồn tại ở bảng cha)* | Không | `* (FK)` *(Kiểm tra giá trị FK mới tồn tại ở bảng cha)* |

---

#### 3.5.7.5. Ràng buộc liên bộ – liên quan hệ (Inter-tuple, Inter-relational Constraints)

Đây là nhóm ràng buộc nghiệp vụ bậc cao tác động đồng thời lên nhiều bộ thuộc hai hay nhiều quan hệ khác nhau (bao gồm **ràng buộc miền giá trị liên quan hệ**, **ràng buộc tổng hợp – Aggregate** và **ràng buộc chu trình khép kín**):

##### 1. RB_LBLQH01 — Ràng buộc hiệu lực hợp đồng tại thời điểm xảy ra sự kiện bảo hiểm
- **Bối cảnh:** `Claim`, `InsurancePolicy`.
- **Nội dung:** Một hồ sơ bồi thường chỉ đủ điều kiện vượt qua bước tiền kiểm (`PreValidationOk`) hoặc chuyển sang DNBH (`SubmittedToInsurer`) khi hợp đồng bảo hiểm tham chiếu của nó đang ở trạng thái có hiệu lực (`PolicyStatus = 'EFFECTIVE'`) và ngày xảy ra sự kiện bảo hiểm (`Claim.IncidentDate`) nằm trọn trong khoảng `[StartDate, EndDate]` của hợp đồng đó.
- **Biểu diễn hình thức:**
  `∀ c ∈ Claim, ∀ p ∈ InsurancePolicy: (c.policy_id = p.policy_id ∧ c.ClaimStatus ∈ {'PreValidationOk', 'SubmittedToInsurer'}) ⇒ (p.PolicyStatus = 'EFFECTIVE' ∧ p.StartDate <= c.IncidentDate <= p.EndDate)`
- **Cơ chế thực thi:** Kiểm tra tự động tại `preValidationService.validateClaimBeforeDispatch`.

##### 2. RB_LBLQH02 — Ràng buộc đồng thuận chia sẻ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP
- **Bối cảnh:** `Claim`, `InsurancePolicy`, `customer`.
- **Nội dung:** Hồ sơ bồi thường không được phép đánh dấu đạt tiền kiểm (`PreValidationOk`) hoặc gửi dữ liệu sang đối tác bảo hiểm bên ngoài nếu khách hàng sở hữu hợp đồng chưa xác nhận đồng thuận chia sẻ dữ liệu cá nhân (`ConsentAt` và `ConsentVersion` phải khác `NULL`).
- **Biểu diễn hình thức:**
  `∀ c ∈ Claim, ∀ p ∈ InsurancePolicy, ∀ kh ∈ customer: (c.policy_id = p.policy_id ∧ p.customer_id = kh.customer_id ∧ c.ClaimStatus ∈ {'PreValidationOk', 'SubmittedToInsurer'}) ⇒ (kh.ConsentAt IS NOT NULL ∧ kh.ConsentVersion IS NOT NULL)`

##### 3. RB_LBLQH03 — Ràng buộc tổng hợp đối soát tổng tiền yêu cầu bồi thường (Aggregate Constraint)
- **Bối cảnh:** `Claim`, `ClaimExpense`.
- **Nội dung:** Tổng số tiền yêu cầu bồi thường ghi trên hồ sơ gốc (`Claim.ClaimAmount`) phải bằng tổng số tiền yêu cầu (`RequestedAmount`) của tất cả các bộ chi phí chi tiết thuộc về hồ sơ đó (cho phép sai số làm tròn ≤ 1 VNĐ).
- **Biểu diễn hình thức:**
  `∀ c ∈ Claim (đạt PreValidationOk): | c.ClaimAmount - SUM({ e.RequestedAmount | e ∈ ClaimExpense ∧ e.claim_id = c.claim_id }) | <= 1`

##### 4. RB_LBLQH04 — Ràng buộc tổng hợp đối soát tổng số tiền phê duyệt chi trả từ DNBH
- **Bối cảnh:** `ClaimSubmission`, `InsurerResponse`, `ClaimExpense`.
- **Nội dung:** Khi doanh nghiệp bảo hiểm phản hồi quyết định chấp thuận toàn bộ hoặc chấp thuận một phần (`Decision ∈ {'Approved', 'Partially approved'}`) trên lượt gửi mới nhất của hồ sơ, tổng số tiền được duyệt (`ApprovedAmount`) trên `InsurerResponse` phải bằng tổng `SUM(ClaimExpense.ApprovedAmount)` của các khoản mục chi phí thuộc hồ sơ đó.
- **Biểu diễn hình thức:**
  `∀ r ∈ InsurerResponse, ∀ s ∈ ClaimSubmission: (r.submission_id = s.submission_id ∧ r.Decision ∈ {'Approved', 'Partially approved'}) ⇒ r.ApprovedAmount = SUM({ e.ApprovedAmount | e ∈ ClaimExpense ∧ e.claim_id = s.claim_id })`
- **Cơ chế thực thi:** Thực thi đồng bộ trong một Transaction tại `portalService.recordInsurerDecision`.

##### 5. RB_LBLQH05 — Ràng buộc bộ chứng từ tối thiểu bắt buộc trước khi chuyển giao DNBH
- **Bối cảnh:** `Claim`, `ClaimDocument`.
- **Nội dung:** Mọi hồ sơ bồi thường ở trạng thái `PreValidationOk` hoặc được tạo lượt gửi `ClaimSubmission` bắt buộc phải tồn tại trong `ClaimDocument` ít nhất 01 bộ chứng từ hợp lệ (`VerificationStatus ≠ 'REJECTED'`) thuộc loại Hóa đơn tài chính (`FINANCIAL_INVOICE`) và ít nhất 01 bộ chứng từ hợp lệ thuộc nhóm Chứng từ y tế (`MEDICAL_PRESCRIPTION`, `DISCHARGE_SUMMARY`, `DIAGNOSIS_REPORT`, `TEST_RESULT`...).
- **Biểu diễn hình thức:**
  `∀ c ∈ Claim (c.ClaimStatus = 'PreValidationOk'): (∃ d1 ∈ ClaimDocument: d1.claim_id = c.claim_id ∧ d1.VerificationStatus ≠ 'REJECTED' ∧ d1.DocumentType = 'FINANCIAL_INVOICE') ∧ (∃ d2 ∈ ClaimDocument: d2.claim_id = c.claim_id ∧ d2.VerificationStatus ≠ 'REJECTED' ∧ d2.DocumentType ∈ {'MEDICAL_PRESCRIPTION', 'DISCHARGE_SUMMARY', 'DIAGNOSIS_REPORT', 'TEST_RESULT', 'MEDICAL_REPORT', 'DISCHARGE_PAPER'})`

##### 6. RB_LBLQH06 — Ràng buộc chu trình khép kín (Cyclic Constraint) về Đơn vị bảo hiểm và Hồ sơ
- **Bối cảnh:** `InsurancePolicy`, `Claim`, `ClaimSubmission`, `InfoRequest`.
- **Nội dung:**
  - *(Chu trình 1)* Mã nhà bảo hiểm nhận thẩm định trên hồ sơ (`Claim.insurer_id`) bắt buộc phải trùng với mã nhà bảo hiểm đã phát hành hợp đồng bảo hiểm của hồ sơ đó (`InsurancePolicy.insurer_id`), và mã nhà bảo hiểm trên từng lượt gửi (`ClaimSubmission.insurer_id`) cũng phải trùng với `Claim.insurer_id`.
  - *(Chu trình 2)* Với mọi phiếu yêu cầu bổ sung (`InfoRequest`) có tham chiếu tới một lượt gửi cụ thể (`submission_id ≠ NULL`), mã hồ sơ `InfoRequest.claim_id` phải trùng khớp với mã hồ sơ `ClaimSubmission.claim_id` của chính lượt gửi đó.
- **Biểu diễn hình thức:**
  - `∀ c ∈ Claim, ∀ p ∈ InsurancePolicy: c.policy_id = p.policy_id ⇒ c.insurer_id = p.insurer_id`
  - `∀ s ∈ ClaimSubmission, ∀ c ∈ Claim: s.claim_id = c.claim_id ⇒ s.insurer_id = c.insurer_id`
  - `∀ i ∈ InfoRequest, ∀ s ∈ ClaimSubmission: (i.submission_id IS NOT NULL ∧ i.submission_id = s.submission_id) ⇒ i.claim_id = s.claim_id`

**Bảng 3.47: Bảng tầm ảnh hưởng tổng hợp của nhóm Ràng buộc liên bộ – liên quan hệ**

| Mã RBTV | Quan hệ tham gia | Thêm (`+`) | Xóa (`-`) | Sửa (`*`) |
| :---: | :--- | :---: | :---: | :---: |
| **RB_LBLQH01** | `Claim` | `+` | Không | `* (policy_id, IncidentDate, ClaimStatus)` |
| | `InsurancePolicy` | Không | `-` | `* (PolicyStatus, StartDate, EndDate)` |
| **RB_LBLQH02** | `Claim` | `+` | Không | `* (policy_id, ClaimStatus)` |
| | `InsurancePolicy` | Không | `-` | `* (customer_id)` |
| | `customer` | Không | `-` | `* (ConsentAt, ConsentVersion)` |
| **RB_LBLQH03** | `Claim` | `+` | Không | `* (ClaimAmount, ClaimStatus)` |
| | `ClaimExpense` | `+` | `-` | `* (claim_id, RequestedAmount)` |
| **RB_LBLQH04** | `InsurerResponse` | `+` | Không | `* (submission_id, Decision, ApprovedAmount)` |
| | `ClaimSubmission` | Không | `-` | `* (claim_id)` |
| | `ClaimExpense` | `+` | `-` | `* (claim_id, ApprovedAmount)` |
| **RB_LBLQH05** | `Claim` | Không | Không | `* (ClaimStatus)` |
| | `ClaimDocument` | Không | `-` | `* (claim_id, DocumentType, VerificationStatus)` |
| **RB_LBLQH06** | `InsurancePolicy` | Không | Không | `* (insurer_id)` |
| | `Claim` | `+` | Không | `* (policy_id, insurer_id)` |
| | `ClaimSubmission` | `+` | Không | `* (claim_id, insurer_id)` |
| | `InfoRequest` | `+` | Không | `* (claim_id, submission_id)` |
