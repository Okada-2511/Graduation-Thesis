-- ============================================================================
-- DỰ ÁN: HỆ THỐNG TRUNG GIAN QUẢN LÝ BỒI THƯỜNG BẢO HIỂM
-- RDBMS: PostgreSQL (Hỗ trợ phiên bản 13, 14, 15, 16+)
-- MÔ TẢ: Khởi tạo toàn bộ 15 bảng theo chuẩn quy trình bồi thường hoàn trả
-- GHI CHÚ: Tất cả Foreign Key đặt ON DELETE NO ACTION, ON UPDATE NO ACTION
-- ============================================================================

BEGIN;

-- ============================================================================
-- PHẦN 1: XÓA CÁC BẢNG NẾU ĐÃ TỒN TẠI (Đảm bảo chạy lại script không bị lỗi)
-- ============================================================================
DROP TABLE IF EXISTS IntegrationLog CASCADE;
DROP TABLE IF EXISTS user_session CASCADE;
DROP TABLE IF EXISTS InfoRequest CASCADE;
DROP TABLE IF EXISTS InsurerResponse CASCADE;
DROP TABLE IF EXISTS ClaimSubmission CASCADE;
DROP TABLE IF EXISTS ClaimHistory CASCADE;
DROP TABLE IF EXISTS ClaimExpense CASCADE;
DROP TABLE IF EXISTS ClaimDocument CASCADE;
DROP TABLE IF EXISTS MedicalRecord CASCADE;
DROP TABLE IF EXISTS Claim CASCADE;
DROP TABLE IF EXISTS InsurancePolicy CASCADE;
DROP TABLE IF EXISTS Insurer CASCADE;
DROP TABLE IF EXISTS HealthcareProvider CASCADE;
DROP TABLE IF EXISTS Account CASCADE;
DROP TABLE IF EXISTS Employee CASCADE;
DROP TABLE IF EXISTS Role CASCADE;
DROP TABLE IF EXISTS customer CASCADE;
drop table if exists account casade;


-- ============================================================================
-- PHẦN 2: TẠO CÁC BẢNG DANH MỤC & THAM CHIẾU (BẬC 1)
-- ============================================================================


-- 1. Bảng Khách hàng
CREATE TABLE customer (
    customer_id CHAR(6) NOT NULL,
    FullName VARCHAR(255) NOT NULL,
    DateOfBirth DATE NOT NULL,
    Phone VARCHAR(20) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    Address VARCHAR(255) NOT NULL,
    IdentityNumber VARCHAR(255) NOT NULL, -- Số CCCD/CMND (Nên mã hóa AES-256 theo NĐ 13/2023)
    ConsentAt TIMESTAMPTZ,                -- Thời điểm khách hàng chấp thuận chia sẻ dữ liệu
    ConsentVersion VARCHAR(20),            -- Phiên bản điều khoản đồng thuận
    CONSTRAINT pk_customer PRIMARY KEY (customer_id)
);

COMMENT ON TABLE customer IS 'Danh mục thông tin khách hàng yêu cầu bồi thường';
COMMENT ON COLUMN customer.IdentityNumber IS 'Số định danh cá nhân (CCCD/CMND) - Bắt buộc mã hóa bảo mật';

-- 2. Bảng Vai trò nhân viên
CREATE TABLE Role (
    RoleID CHAR(6) NOT NULL,
    RoleName VARCHAR(255) NOT NULL,
    RoleDescription VARCHAR(255) NOT NULL,
    RoleStatus VARCHAR(50) NOT NULL,
    Permissions JSONB,                        -- Ma trận quyền hạn mặc định theo 5 phân hệ (JSONB)
    CONSTRAINT pk_role PRIMARY KEY (RoleID)
);

COMMENT ON TABLE Role IS 'Danh mục vai trò và phân quyền nhân viên';

-- 3. Bảng Nhân viên xử lý
CREATE TABLE Employee (
    EmployeeID CHAR(6) NOT NULL,
    RoleID CHAR(6) NOT NULL,
    FullName VARCHAR(255) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    Phone VARCHAR(20) NOT NULL,
    Department VARCHAR(50) NOT NULL,
    EmployeeStatus VARCHAR(50) NOT NULL,
    address varchar(255) not null,
    CONSTRAINT pk_employee PRIMARY KEY (EmployeeID),
    CONSTRAINT fk_employee_role FOREIGN KEY (RoleID) 
        REFERENCES Role(RoleID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE Employee IS 'Danh mục nhân viên xử lý hồ sơ và quản trị';

-- 3b. Bảng Tài khoản đăng nhập hệ thống (Account)
CREATE TABLE Account (
    AccountID CHAR(6) NOT NULL,
    Username VARCHAR(50) NOT NULL,
    Password VARCHAR(255) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    RoleID CHAR(6) NOT NULL,
    EmployeeID CHAR(6),
    customer_id CHAR(6),
    AccountStatus VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    CustomPermissions JSONB NOT NULL DEFAULT '{}'::jsonb, -- Quyền ghi đè ngoại lệ riêng của tài khoản
    CreatedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    LastLogin TIMESTAMPTZ,
    CONSTRAINT pk_account PRIMARY KEY (AccountID),
    CONSTRAINT uq_account_username UNIQUE (Username),
    CONSTRAINT fk_account_role FOREIGN KEY (RoleID) 
        REFERENCES Role(RoleID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_account_employee FOREIGN KEY (EmployeeID) 
        REFERENCES Employee(EmployeeID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_account_customer FOREIGN KEY (customer_id) 
        REFERENCES customer(customer_id) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE Account IS 'Danh mục tài khoản đăng nhập hệ thống dành cho nhân viên và khách hàng';

-- 3c. Bảng Giám sát thiết bị & Phiên đăng nhập (user_session)
CREATE TABLE user_session (
    session_id VARCHAR(36) NOT NULL,
    account_id CHAR(6) NOT NULL,
    device_name VARCHAR(120) NOT NULL,
    os_name VARCHAR(60),
    browser_name VARCHAR(60),
    device_type VARCHAR(30) NOT NULL DEFAULT 'DESKTOP',
    user_agent VARCHAR(500),
    ip_address VARCHAR(64),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    security_flag VARCHAR(50),
    security_note VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by CHAR(6),
    revoke_reason VARCHAR(255),
    CONSTRAINT pk_user_session PRIMARY KEY (session_id),
    CONSTRAINT fk_user_session_account FOREIGN KEY (account_id)
        REFERENCES Account(AccountID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE user_session IS 'Theo dõi thiết bị, phiên đăng nhập và trạng thái thu hồi phiên theo thời gian thực';

-- 4. Bảng Cơ sở y tế
CREATE TABLE HealthcareProvider (
    ProviderID CHAR(6) NOT NULL,
    ProviderName VARCHAR(255) NOT NULL,
    ProviderType VARCHAR(255) NOT NULL,
    Address VARCHAR(255) NOT NULL,
    Phone VARCHAR(20) NOT NULL,
    IsCashlessNetwork BOOLEAN NOT NULL, -- Có thuộc mạng bảo lãnh viện phí trực tiếp không
    ProviderStatus VARCHAR(50) NOT NULL,
    CONSTRAINT pk_healthcare_provider PRIMARY KEY (ProviderID)
);

COMMENT ON TABLE HealthcareProvider IS 'Danh mục bệnh viện, phòng khám tiếp nhận khám chữa bệnh';

-- 5. Bảng Nhà bảo hiểm đối tác
CREATE TABLE Insurer (
    InsurerID CHAR(6) NOT NULL,
    InsurerCode VARCHAR(30) NOT NULL,
    InsurerName VARCHAR(255) NOT NULL,
    ApiBaseUrl VARCHAR(255) NOT NULL,
    ApiVersion VARCHAR(20),
    AuthType VARCHAR(30) NOT NULL,          -- API key, OAuth2, mTLS
    CredentialRef VARCHAR(100),             -- Khóa định danh lưu trữ secret (Secret Manager), không lưu secret trực tiếp
    WebhookSecretRef VARCHAR(100),          -- Khóa bí mật đối soát webhook
    ProviderCodeMapping JSONB,              -- Ánh xạ mã cơ sở y tế nội bộ -> mã của DNBH
    ContactEmail VARCHAR(100),
    InsurerStatus VARCHAR(50) NOT NULL,
    CONSTRAINT pk_insurer PRIMARY KEY (InsurerID),
    CONSTRAINT uq_insurer_code UNIQUE (InsurerCode)
);

COMMENT ON TABLE Insurer IS 'Thông tin doanh nghiệp bảo hiểm đối tác và cấu hình tích hợp API';
-- 6. Bảng Hợp đồng bảo hiểm tham chiếu
CREATE TABLE InsurancePolicy (
    PolicyID CHAR(6) NOT NULL,
    InsurerID CHAR(6) NOT NULL,
    customer_id CHAR(6) NOT NULL,
    PolicyNumber VARCHAR(50) NOT NULL,        -- Mã hợp đồng nội bộ
    InsurerPolicyNumber VARCHAR(50) NOT NULL, -- Số hợp đồng do DNBH cấp
    StartDate DATE NOT NULL,
    EndDate DATE NOT NULL,
    PolicyStatus VARCHAR(50) NOT NULL,
    CreatedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    LastSyncedAt TIMESTAMPTZ,                 -- Lần đồng bộ thông tin cuối từ DNBH
    CONSTRAINT pk_insurance_policy PRIMARY KEY (PolicyID),
    CONSTRAINT fk_policy_insurer FOREIGN KEY (InsurerID) 
        REFERENCES Insurer(InsurerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_policy_customer FOREIGN KEY (customer_id) 
        REFERENCES customer(customer_id) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE InsurancePolicy IS 'Thông tin hợp đồng bảo hiểm làm căn cứ bồi thường';

-- ============================================================================
-- PHẦN 3: TẠO CÁC BẢNG NGHIỆP VỤ BỒI THƯỜNG (BẬC 2)
-- ============================================================================

-- 7. Bảng Hồ sơ bồi thường (Claim)
CREATE TABLE Claim (
    ClaimID CHAR(6) NOT NULL,
    PolicyID CHAR(6) NOT NULL,
    InsurerID CHAR(6) NOT NULL,
    ClaimNumber VARCHAR(50) NOT NULL,        -- Mã định danh hồ sơ nội bộ duy nhất
    InsurerClaimRef VARCHAR(50),             -- Mã hồ sơ do DNBH phản hồi khi tiếp nhận thành công
    ClaimType VARCHAR(50) NOT NULL,
    ClaimDate DATE NOT NULL DEFAULT CURRENT_DATE,
    IncidentDate DATE NOT NULL,
    ClaimAmount NUMERIC(18, 2) NOT NULL,     -- Tổng số tiền yêu cầu bồi thường
    ClaimStatus VARCHAR(50) NOT NULL,        -- Trạng thái vòng đời hồ sơ
    Description VARCHAR(255) NOT NULL,
    ReceivedChannel VARCHAR(30) NOT NULL,    -- Web, App, Nhân viên nhập...
    CreatedBy CHAR(6) NOT NULL,
    AssignedTo CHAR(6),                      -- Chuyên viên đang thụ lý hồ sơ
    CONSTRAINT pk_claim PRIMARY KEY (ClaimID),
    CONSTRAINT uq_claim_number UNIQUE (ClaimNumber),
    CONSTRAINT fk_claim_policy FOREIGN KEY (PolicyID) 
        REFERENCES InsurancePolicy(PolicyID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_claim_insurer FOREIGN KEY (InsurerID) 
        REFERENCES Insurer(InsurerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_claim_created_by FOREIGN KEY (CreatedBy) 
        REFERENCES Employee(EmployeeID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_claim_assigned_to FOREIGN KEY (AssignedTo) 
        REFERENCES Employee(EmployeeID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE Claim IS 'Bảng hồ sơ bồi thường trung tâm của toàn hệ thống';

-- 8. Bảng Thông tin y tế của hồ sơ
CREATE TABLE MedicalRecord (
    RecordID CHAR(6) NOT NULL,
    ClaimID CHAR(6) NOT NULL,
    ProviderID CHAR(6) NOT NULL,
    DiagnosisCode VARCHAR(20) NOT NULL,        -- Mã chẩn đoán bệnh theo ICD-10
    DiagnosisDescription VARCHAR(500) NOT NULL,-- Mô tả chi tiết chẩn đoán y khoa (cần bảo mật)
    AdmissionDate DATE NOT NULL,               -- Ngày nhập viện
    DischargeDate DATE,                        -- Ngày xuất viện (NULL nếu điều trị ngoại trú)
    TreatmentType VARCHAR(50) NOT NULL,        -- Nội trú, ngoại trú, nha khoa...
    CONSTRAINT pk_medical_record PRIMARY KEY (RecordID),
    CONSTRAINT fk_medical_claim FOREIGN KEY (ClaimID) 
        REFERENCES Claim(ClaimID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_medical_provider FOREIGN KEY (ProviderID) 
        REFERENCES HealthcareProvider(ProviderID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE MedicalRecord IS 'Thông tin bệnh án và chẩn đoán điều trị y tế';

-- 9. Bảng Chứng từ đính kèm
CREATE TABLE ClaimDocument (
    DocumentID CHAR(6) NOT NULL,
    ClaimID CHAR(6) NOT NULL,
    DocumentType VARCHAR(50) NOT NULL,         -- Hóa đơn, toa thuốc, bảng kê, giấy ra viện...
    FilePath VARCHAR(500) NOT NULL,            -- Đường dẫn khóa đối tượng trên Object Storage (S3/MinIO)
    MimeType VARCHAR(100) NOT NULL,
    FileSize BIGINT NOT NULL,                  -- Dung lượng tệp tính bằng byte
    FileHash CHAR(64) NOT NULL,                -- Mã băm SHA-256 xác thực tính toàn vẹn và chống trùng
    Source VARCHAR(30) NOT NULL,               -- customer / employee / insurer
    UploadedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    VerificationStatus VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    VerifiedBy CHAR(6),                        -- Nhân viên xác minh tính hợp lệ
    VerifiedAt TIMESTAMPTZ,
    SentToInsurerAt TIMESTAMPTZ,
    CONSTRAINT pk_claim_document PRIMARY KEY (DocumentID),
    CONSTRAINT fk_document_claim FOREIGN KEY (ClaimID) 
        REFERENCES Claim(ClaimID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_document_verified_by FOREIGN KEY (VerifiedBy) 
        REFERENCES Employee(EmployeeID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE ClaimDocument IS 'Tài liệu, hóa đơn tài chính và bệnh án đính kèm hồ sơ';

-- 10. Bảng Chi phí chi tiết theo từng khoản
CREATE TABLE ClaimExpense (
    ExpenseID CHAR(6) NOT NULL,
    ClaimID CHAR(6) NOT NULL,
    ExpenseType VARCHAR(255) NOT NULL,        -- Tiền phòng, tiền thuốc, xét nghiệm, phẫu thuật...
    BenefitCode VARCHAR(50),                  -- Mã quyền lợi khớp với hệ thống của DNBH
    RequestedAmount NUMERIC(18, 2) NOT NULL,  -- Số tiền khách hàng yêu cầu
    EligibleAmount NUMERIC(18, 2),            -- Số tiền hợp lệ theo quy định
    RejectedAmount NUMERIC(18, 2),            -- Số tiền bị từ chối
    ApprovedAmount NUMERIC(18, 2),            -- Số tiền được DNBH duyệt chi trả cuối cùng
    Reason VARCHAR(255),                      -- Lý do duyệt hoặc từ chối bồi thường
    CONSTRAINT pk_claim_expense PRIMARY KEY (ExpenseID),
    CONSTRAINT fk_expense_claim FOREIGN KEY (ClaimID) 
        REFERENCES Claim(ClaimID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE ClaimExpense IS 'Bảng kê chi tiết các khoản chi phí bồi thường và kết quả duyệt';

-- 11. Bảng Lịch sử thay đổi trạng thái hồ sơ (Audit Log)
CREATE TABLE ClaimHistory (
    HistoryID CHAR(6) NOT NULL,
    ClaimID CHAR(6) NOT NULL,
    ActorType VARCHAR(20) NOT NULL,           -- Employee / System / Insurer
    ActorID VARCHAR(20),                      -- EmployeeID hoặc hệ thống thực hiện
    OldStatus VARCHAR(50),                    -- Trạng thái trước khi đổi (NULL khi tạo mới)
    NewStatus VARCHAR(50) NOT NULL,           -- Trạng thái mới được chuyển sang
    Note VARCHAR(255),
    ChangedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_claim_history PRIMARY KEY (HistoryID),
    CONSTRAINT fk_history_claim FOREIGN KEY (ClaimID) 
        REFERENCES Claim(ClaimID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE ClaimHistory IS 'Nhật ký truy vết toàn bộ vòng đời và lịch sử thay đổi trạng thái hồ sơ';

-- ============================================================================
-- PHẦN 4: TẠO CÁC BẢNG TÍCH HỢP DOANH NGHIỆP BẢO HIỂM (BẬC 3)
-- ============================================================================

-- 12. Bảng Lịch sử gửi hồ sơ sang DNBH
CREATE TABLE ClaimSubmission (
    SubmissionID BIGINT GENERATED ALWAYS AS IDENTITY,
    ClaimID CHAR(6) NOT NULL,
    InsurerID CHAR(6) NOT NULL,
    InsurerClaimRef VARCHAR(50),              -- Mã tham chiếu hồ sơ do DNBH trả về
    IdempotencyKey VARCHAR(64) NOT NULL,      -- Khóa chống gửi trùng lặp giao dịch
    RequestPayloadHash CHAR(64),              -- Hash kiểm tra tính toàn vẹn payload gửi đi
    AttemptNo INT NOT NULL DEFAULT 1,         -- Số lần thử gửi API
    SubmissionStatus VARCHAR(30) NOT NULL,    -- Pending / Sent / Acknowledged / Failed
    SubmittedAt TIMESTAMPTZ,
    NextRetryAt TIMESTAMPTZ,                  -- Thời điểm retry tiếp theo nếu gặp lỗi mạng
    CallbackReceivedAt TIMESTAMPTZ,           -- Thời điểm DNBH gọi Webhook phản hồi
    ErrorMessage VARCHAR(500),
    CONSTRAINT pk_claim_submission PRIMARY KEY (SubmissionID),
    CONSTRAINT uq_submission_idempotency UNIQUE (IdempotencyKey),
    CONSTRAINT fk_submission_claim FOREIGN KEY (ClaimID) 
        REFERENCES Claim(ClaimID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_submission_insurer FOREIGN KEY (InsurerID) 
        REFERENCES Insurer(InsurerID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE ClaimSubmission IS 'Quản lý các lượt chuyển giao hồ sơ qua API sang DNBH';

-- 13. Bảng Kết quả thẩm định từ DNBH
CREATE TABLE InsurerResponse (
    ResponseID BIGINT GENERATED ALWAYS AS IDENTITY,
    SubmissionID BIGINT NOT NULL,
    Decision VARCHAR(30) NOT NULL,            -- Approved / Rejected / Partially approved / Need more info
    ApprovedAmount NUMERIC(18, 2),
    RejectedAmount NUMERIC(18, 2),
    Reason VARCHAR(500),                      -- Lý do thẩm định từ DNBH
    ReceivedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    RawPayload JSONB NOT NULL,                -- Nguyên văn dữ liệu JSON phản hồi phục vụ đối soát
    CONSTRAINT pk_insurer_response PRIMARY KEY (ResponseID),
    CONSTRAINT fk_response_submission FOREIGN KEY (SubmissionID) 
        REFERENCES ClaimSubmission(SubmissionID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE InsurerResponse IS 'Kết quả thẩm định và quyết định bồi thường từ DNBH';

-- 14. Bảng Yêu cầu bổ sung hồ sơ từ DNBH
CREATE TABLE InfoRequest (
    InfoRequestID BIGINT GENERATED ALWAYS AS IDENTITY,
    ClaimID CHAR(6) NOT NULL,
    SubmissionID BIGINT,
    RequestContent VARCHAR(1000) NOT NULL,    -- Nội dung chứng từ/thông tin DNBH yêu cầu bổ sung
    RequestedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    DueDate DATE,                             -- Hạn chót bổ sung chứng từ
    InfoRequestStatus VARCHAR(30) NOT NULL DEFAULT 'OPEN', -- Open / Resolved / Expired
    ResolvedAt TIMESTAMPTZ,
    CONSTRAINT pk_info_request PRIMARY KEY (InfoRequestID),
    CONSTRAINT fk_inforequest_claim FOREIGN KEY (ClaimID) 
        REFERENCES Claim(ClaimID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_inforequest_submission FOREIGN KEY (SubmissionID) 
        REFERENCES ClaimSubmission(SubmissionID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE InfoRequest IS 'Theo dõi các yêu cầu bổ sung chứng từ từ phía DNBH';

-- 15. Bảng Sổ nhật ký tích hợp (Integration Logs)
CREATE TABLE IntegrationLog (
    LogID BIGINT GENERATED ALWAYS AS IDENTITY,
    CorrelationID VARCHAR(64) NOT NULL,       -- Mã liên kết toàn trình giữa request và response
    InsurerID CHAR(6) NOT NULL,
    SubmissionID BIGINT,
    Direction VARCHAR(10) NOT NULL,           -- Outbound (gửi đi) / Inbound (nhận về)
    Endpoint VARCHAR(255) NOT NULL,
    HttpMethod VARCHAR(10),                   -- POST, GET, PUT...
    HttpStatus INT,                           -- 200, 400, 500...
    RequestPayload JSONB,                     -- Payload gửi đi (che dữ liệu nhạy cảm)
    ResponsePayload JSONB,                    -- Payload nhận về (che dữ liệu nhạy cảm)
    LatencyMs INT,                            -- Thời gian phản hồi tính bằng mili-giây
    CreatedAt TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_integration_log PRIMARY KEY (LogID),
    CONSTRAINT fk_log_insurer FOREIGN KEY (InsurerID) 
        REFERENCES Insurer(InsurerID) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_log_submission FOREIGN KEY (SubmissionID) 
        REFERENCES ClaimSubmission(SubmissionID) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE IntegrationLog IS 'Sổ nhật ký ghi vết toàn bộ tương tác kỹ thuật với API nhà bảo hiểm';

-- ============================================================================
-- PHẦN 5: CÁC CHỈ MỤC TỐI ƯU HIỆU NĂNG TRUY VẤN (INDEXES)
-- ============================================================================

-- Chỉ mục lọc danh sách hồ sơ theo trạng thái và nhân viên xử lý (Dashboard chuyên viên)
CREATE INDEX idx_claim_status_assigned ON Claim(ClaimStatus, AssignedTo);

-- Chỉ mục tra cứu nhanh theo mã tham chiếu của nhà bảo hiểm
CREATE INDEX idx_claim_insurer_ref ON Claim(InsurerClaimRef);

-- Chỉ mục tìm kiếm hợp đồng theo mã nội bộ và mã DNBH
CREATE INDEX idx_policy_numbers ON InsurancePolicy(PolicyNumber, InsurerPolicyNumber);

-- Chỉ mục kiểm tra phát hiện trùng lặp chứng từ theo mã băm SHA-256
CREATE INDEX idx_document_file_hash ON ClaimDocument(FileHash);

-- Chỉ mục tìm kiếm chứng từ theo từng hồ sơ bồi thường
CREATE INDEX idx_document_claim_id ON ClaimDocument(ClaimID);

-- Chỉ mục phục vụ tiến trình Worker quét các lượt gửi cần thử lại (Retry Job)
CREATE INDEX idx_submission_retry ON ClaimSubmission(SubmissionStatus, NextRetryAt) 
    WHERE SubmissionStatus IN ('Pending', 'Failed');

-- Chỉ mục đối soát nhật ký API theo mã tương quan CorrelationID
CREATE INDEX idx_integration_correlation ON IntegrationLog(CorrelationID);

-- Chỉ mục phân tích thời gian gọi API
CREATE INDEX idx_integration_created_at ON IntegrationLog(CreatedAt);

-- Chỉ mục tối ưu truy vấn giám sát thiết bị & phiên đăng nhập
CREATE INDEX idx_user_session_account_status ON user_session(account_id, status);
CREATE INDEX idx_user_session_status_activity ON user_session(status, last_activity_at DESC);
CREATE INDEX idx_user_session_created_at ON user_session(created_at DESC);

COMMIT;

