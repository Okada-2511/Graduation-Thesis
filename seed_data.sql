
-- 1. Nạp Vai trò nhân viên (Role)
INSERT INTO Role (RoleID, RoleName, RoleDescription, RoleStatus) VALUES
('ROL001', 'Quản trị viên', 'Quản trị hệ thống, tài khoản, phân quyền và backup', 'ACTIVE'),
('ROL002', 'Nhân viên', 'Quản lý cơ sở y tế, đơn vị bảo hiểm và hợp đồng', 'ACTIVE'),
('ROL003', 'Nhân viên thẩm định sơ bộ', 'Tiếp nhận, thẩm tra sơ bộ và xử lý hồ sơ bồi thường', 'ACTIVE'),
('ROL004', 'Khách hàng', 'Khách hàng tra cứu hợp đồng và nộp hồ sơ bồi thường trực tuyến', 'ACTIVE');

-- 2. Nạp Danh sách nhân viên (Employee)
INSERT INTO Employee (EmployeeID, RoleID, FullName, Email, Phone, Department, EmployeeStatus) VALUES
('EMP001', 'ROL001', 'Phan Hồng Phúc', 'admin@affina.com.vn', '0901000001', 'IT & Security', 'ACTIVE'),
('EMP002', 'ROL002', 'Phan Thị Minh', 'catalog@affina.com.vn', '0901000002', 'Operations', 'ACTIVE'),
('EMP003', 'ROL003', 'Okada', 'claims@affina.com.vn', '0901000003', 'Claims Assessment', 'ACTIVE');


-- 3. Nạp Cơ sở y tế (HealthcareProvider)
INSERT INTO HealthcareProvider (ProviderID, ProviderName, ProviderType, Address, Phone, IsCashlessNetwork, ProviderStatus) VALUES
('HCP001', 'Bệnh viện Chợ Rẫy', 'Bệnh viện Đa khoa Tuyến 1', '201B Nguyễn Chí Thanh, Q.5, TP.HCM', '02838554137', TRUE, 'ACTIVE'),
('HCP002', 'Phòng khám Đa khoa Quốc tế Sài Gòn', 'Phòng khám Tư nhân', '9 Trịnh Văn Cấn, Q.1, TP.HCM', '02838213456', FALSE, 'ACTIVE');

-- 4. Nạp Doanh nghiệp bảo hiểm đối tác (Insurer)
INSERT INTO Insurer (InsurerID, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion, AuthType, CredentialRef, WebhookSecretRef, ProviderCodeMapping, ContactEmail, InsurerStatus) VALUES
('INS001', 'BAOVIET', 'Tổng Công ty Bảo hiểm Bảo Việt', 'https://api-sandbox.baoviet.com.vn/claims/v1', 'v1', 'API_KEY', 'vault://affina/insurers/baoviet/api-key', 'vault://affina/insurers/baoviet/webhook-secret', 
'{"HCP001": "BV_CHORAY_01", "HCP002": "PK_SAIGON_02"}'::jsonb, 
'claim-support@baoviet.com.vn', 'ACTIVE'),

('INS002', 'PVI', 'Tổng Công ty Bảo hiểm PVI', 'https://gateway-sandbox.pvi.com.vn/api/v2', 'v2', 'OAUTH2', 'vault://affina/insurers/pvi/oauth2', 'vault://affina/insurers/pvi/webhook-secret', 
'{"HCP001": "PVI_CR_79", "HCP002": "PVI_SG_01"}'::jsonb, 
'claims@pvi.com.vn', 'ACTIVE');


-- 5. Nạp Khách hàng (customer)
INSERT INTO customer (customer_id, FullName, DateOfBirth, Phone, Email, Address, IdentityNumber, ConsentAt, ConsentVersion) VALUES
('CUS001', 'Nguyễn Văn An', '1988-05-15', '0912345678', 'an.nguyen@email.com', '123 Lê Lợi, P. Bến Nghé, Quận 1, TP.HCM', '079088001234', '2026-01-10 08:30:00+07', 'v1.0-2026'),
('CUS002', 'Phạm Thị Bích', '1995-11-20', '0987654321', 'bich.pham@email.com', '456 Hai Bà Trưng, P. Tân Định, Quận 1, TP.HCM', '079195005678', '2026-02-01 09:15:00+07', 'v1.0-2026');

-- 6. Nạp Hợp đồng bảo hiểm tham chiếu (InsurancePolicy)

INSERT INTO InsurancePolicy (PolicyID, InsurerID, customer_id, PolicyNumber, InsurerPolicyNumber, StartDate, EndDate, PolicyStatus, CreatedAt, LastSyncedAt) VALUES
('POL001', 'INS001', 'CUS001', 'AFF-BV-2026-001', 'BV-HEALTH-99881', '2026-01-01', '2026-12-31', 'EFFECTIVE', '2026-01-01 00:00:00+07', '2026-03-01 00:00:00+07'),
('POL002', 'INS002', 'CUS002', 'AFF-PVI-2026-002', 'PVI-CARE-77665', '2026-02-01', '2027-01-31', 'EFFECTIVE', '2026-02-01 00:00:00+07', '2026-03-01 00:00:00+07');

-- 7. Nạp Hồ sơ bồi thường mẫu (Claim)
INSERT INTO Claim (ClaimID, PolicyID, InsurerID, ClaimNumber, InsurerClaimRef, ClaimType, ClaimDate, IncidentDate, ClaimAmount, ClaimStatus, Description, ReceivedChannel, CreatedBy, AssignedTo) VALUES
('CLM001', 'POL001', 'INS001', 'CLM-20260310-0001', NULL, 'OUTPATIENT', '2026-03-10', '2026-03-08', 2500000.00, 'Received', 'Khám điều trị viêm dạ dày cấp tính', 'WEB_PORTAL', 'EMP003', 'EMP003');

-- 8. Nạp Thông tin y tế (MedicalRecord)
INSERT INTO MedicalRecord (RecordID, ClaimID, ProviderID, DiagnosisCode, DiagnosisDescription, AdmissionDate, DischargeDate, TreatmentType) VALUES
('MED001', 'CLM001', 'HCP001', 'K29.7', 'Viêm dạ dày, không xác định (K29.7 theo ICD-10)', '2026-03-08', NULL, 'OUTPATIENT');

-- 9. Nạp Bảng kê chi phí (ClaimExpense)
INSERT INTO ClaimExpense (ExpenseID, ClaimID, ExpenseType, BenefitCode, RequestedAmount, EligibleAmount, RejectedAmount, ApprovedAmount, Reason) VALUES
('EXP001', 'CLM001', 'Tiền khám chuyên khoa tiêu hóa', 'OUT_EXAM', 500000.00, NULL, NULL, NULL, NULL),
('EXP002', 'CLM001', 'Thuốc kê đơn theo toa điều trị', 'OUT_DRUG', 2000000.00, NULL, NULL, NULL, NULL);

-- 10. Nạp Chứng từ đính kèm (ClaimDocument)

INSERT INTO ClaimDocument (DocumentID, ClaimID, DocumentType, FilePath, MimeType, FileSize, FileHash, Source, UploadedAt, VerificationStatus, VerifiedBy, VerifiedAt, SentToInsurerAt) VALUES
('DOC001', 'CLM001', 'FINANCIAL_INVOICE', 'claims/2026/03/CLM001/invoice-e01.pdf', 'application/pdf', 245820, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'customer', '2026-03-10 10:15:00+07', 'PENDING', NULL, NULL, NULL),
('DOC002', 'CLM001', 'MEDICAL_PRESCRIPTION', 'claims/2026/03/CLM001/prescription-01.jpg', 'image/jpeg', 1048576, 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb', 'customer', '2026-03-10 10:16:30+07', 'PENDING', NULL, NULL, NULL);

-- 11. Ghi nhận lịch sử khởi tạo (ClaimHistory)
INSERT INTO ClaimHistory (HistoryID, ClaimID, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt) VALUES
('HIS001', 'CLM001', 'System', NULL, NULL, 'Received', 'Hồ sơ được khách hàng nộp trực tuyến qua Web Portal', '2026-03-10 10:17:00+07');

-- 12. Nạp Tài khoản đăng nhập hệ thống (Account)
INSERT INTO Account (AccountID, Username, Password, Email, RoleID, EmployeeID, customer_id, AccountStatus, CreatedAt, LastLogin) VALUES
('ACC001', 'admin', 'admin123', 'admin@affina.com.vn', 'ROL001', 'EMP001', NULL, 'ACTIVE', '2026-01-01 08:00:00+07', '2026-03-10 08:30:00+07'),
('ACC002', 'catalog', 'catalog123', 'catalog@affina.com.vn', 'ROL002', 'EMP002', NULL, 'ACTIVE', '2026-01-01 08:00:00+07', '2026-03-10 09:00:00+07'),
('ACC003', 'claims', 'claims123', 'claims@affina.com.vn', 'ROL003', 'EMP003', NULL, 'ACTIVE', '2026-01-01 08:00:00+07', '2026-03-10 10:00:00+07'),
('ACC004', 'an.nguyen', '123456', 'an.nguyen@email.com', 'ROL004', NULL, 'CUS001', 'ACTIVE', '2026-01-10 08:35:00+07', '2026-03-10 10:15:00+07'),
('ACC005', 'bich.pham', '123456', 'bich.pham@email.com', 'ROL004', NULL, 'CUS002', 'ACTIVE', '2026-02-01 09:20:00+07', NULL);



