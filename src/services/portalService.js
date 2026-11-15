/**
 * @file portalService.js
 * @description Dịch vụ xử lý nghiệp vụ mở rộng cho Affina Reimbursement Portal:
 *              - Thống kê Dashboard KPI tổng quan và theo Doanh nghiệp bảo hiểm (DNBH)
 *              - Tiếp nhận và khởi tạo hồ sơ bồi thường mới (Claim, MedicalRecord, ClaimExpense, ClaimHistory)
 *              - Đóng gói và chuyển hồ sơ sang DNBH (ClaimSubmission, IntegrationLog)
 *              - Ghi nhận kết quả thẩm định từ DNBH (InsurerResponse, InfoRequest)
 *              - Cung cấp kho dữ liệu mẫu (In-Memory Demo Store) khi PostgreSQL chưa kết nối
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const crypto = require('crypto');
const db = require('../config/database');
const { validateClaimBeforeDispatch } = require('../preValidationService');

// ============================================================================
// KHO DỮ LIỆU MẪU TRONG BỘ NHỚ TẠM (FALLBACK DEMO STORE KHI CHƯA BẬT POSTGRESQL)
// ============================================================================
const demoStore = {
    providers: [
        {
            ProviderID: 'HCP001',
            provider_id: 'HCP001',
            ProviderName: 'Bệnh viện Chợ Rẫy',
            ProviderType: 'Bệnh viện Đa khoa Tuyến 1',
            Address: '201B Nguyễn Chí Thanh, Q.5, TP.HCM',
            Phone: '02838554137',
            IsCashlessNetwork: true,
            ProviderStatus: 'ACTIVE'
        },
        {
            ProviderID: 'HCP002',
            provider_id: 'HCP002',
            ProviderName: 'Phòng khám Đa khoa Quốc tế Sài Gòn',
            ProviderType: 'Phòng khám Tư nhân',
            Address: '9 Trịnh Văn Cấn, Q.1, TP.HCM',
            Phone: '02838213456',
            IsCashlessNetwork: false,
            ProviderStatus: 'ACTIVE'
        },
        {
            ProviderID: 'HCP003',
            provider_id: 'HCP003',
            ProviderName: 'Bệnh viện Đại học Y Dược TP.HCM',
            ProviderType: 'Bệnh viện Đa khoa Trung ương',
            Address: '215 Hồng Bàng, P.11, Q.5, TP.HCM',
            Phone: '02838554269',
            IsCashlessNetwork: true,
            ProviderStatus: 'ACTIVE'
        }
    ],
    insurers: [
        {
            InsurerID: 'INS001',
            insurer_id: 'INS001',
            InsurerCode: 'BAOVIET',
            InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
            ApiBaseUrl: 'https://api-sandbox.baoviet.com.vn/claims/v1',
            ApiVersion: 'v1',
            AuthType: 'API_KEY',
            ContactEmail: 'claim-support@baoviet.com.vn',
            InsurerStatus: 'ACTIVE'
        },
        {
            InsurerID: 'INS002',
            insurer_id: 'INS002',
            InsurerCode: 'PVI',
            InsurerName: 'Tổng Công ty Bảo hiểm PVI',
            ApiBaseUrl: 'https://gateway-sandbox.pvi.com.vn/api/v2',
            ApiVersion: 'v2',
            AuthType: 'OAUTH2',
            ContactEmail: 'claims@pvi.com.vn',
            InsurerStatus: 'ACTIVE'
        }
    ],
    customers: [
        {
            customer_id: 'CUS001',
            FullName: 'Nguyễn Văn An',
            DateOfBirth: '1988-05-15',
            Phone: '0912345678',
            Email: 'an.nguyen@email.com',
            Address: '123 Lê Lợi, P. Bến Nghé, Quận 1, TP.HCM',
            IdentityNumber: '079088001234',
            ConsentAt: '2026-01-10T01:30:00.000Z',
            ConsentVersion: 'v1.0-2026'
        },
        {
            customer_id: 'CUS002',
            FullName: 'Phạm Thị Bích',
            DateOfBirth: '1995-11-20',
            Phone: '0987654321',
            Email: 'bich.pham@email.com',
            Address: '456 Hai Bà Trưng, P. Tân Định, Quận 1, TP.HCM',
            IdentityNumber: '079195005678',
            ConsentAt: '2026-02-01T02:15:00.000Z',
            ConsentVersion: 'v1.0-2026'
        }
    ],
    policies: [
        {
            PolicyID: 'POL001',
            policy_id: 'POL001',
            InsurerID: 'INS001',
            insurer_id: 'INS001',
            customer_id: 'CUS001',
            CustomerName: 'Nguyễn Văn An',
            IdentityNumber: '079088001234',
            InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
            InsurerCode: 'BAOVIET',
            PolicyNumber: 'AFF-BV-2026-001',
            InsurerPolicyNumber: 'BV-HEALTH-99881',
            StartDate: '2026-01-01',
            EndDate: '2026-12-31',
            PolicyStatus: 'EFFECTIVE',
            CreatedAt: '2026-01-01T00:00:00.000Z',
            LastSyncedAt: '2026-03-01T00:00:00.000Z'
        },
        {
            PolicyID: 'POL002',
            policy_id: 'POL002',
            InsurerID: 'INS002',
            insurer_id: 'INS002',
            customer_id: 'CUS002',
            CustomerName: 'Phạm Thị Bích',
            IdentityNumber: '079195005678',
            InsurerName: 'Tổng Công ty Bảo hiểm PVI',
            InsurerCode: 'PVI',
            PolicyNumber: 'AFF-PVI-2026-002',
            InsurerPolicyNumber: 'PVI-CARE-77665',
            StartDate: '2026-02-01',
            EndDate: '2027-01-31',
            PolicyStatus: 'EFFECTIVE',
            CreatedAt: '2026-02-01T00:00:00.000Z',
            LastSyncedAt: '2026-03-01T00:00:00.000Z'
        }
    ],
    claims: [
        {
            ClaimID: 'CLM001',
            PolicyID: 'POL001',
            InsurerID: 'INS001',
            ClaimNumber: 'CLM-20260310-0001',
            InsurerClaimRef: null,
            ClaimType: 'OUTPATIENT',
            ClaimDate: '2026-03-10',
            IncidentDate: '2026-03-08',
            ClaimAmount: 2500000,
            ApprovedAmount: 0,
            RejectedAmount: 0,
            ClaimStatus: 'Received',
            Description: 'Khám điều trị viêm dạ dày cấp tính',
            ReceivedChannel: 'WEB_PORTAL',
            CreatedBy: 'EMP003',
            AssignedTo: 'EMP003',
            PolicyNumber: 'AFF-BV-2026-001',
            CustomerName: 'Nguyễn Văn An',
            customer_id: 'CUS001',
            InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
            InsurerCode: 'BAOVIET',
            medicalRecord: {
                RecordID: 'MED001',
                ClaimID: 'CLM001',
                ProviderID: 'HCP001',
                ProviderName: 'Bệnh viện Chợ Rẫy',
                DiagnosisCode: 'K29.7',
                DiagnosisDescription: 'Viêm dạ dày, không xác định (K29.7 theo ICD-10)',
                AdmissionDate: '2026-03-08',
                DischargeDate: null,
                TreatmentType: 'OUTPATIENT'
            },
            expenses: [
                {
                    ExpenseID: 'EXP001',
                    ClaimID: 'CLM001',
                    ExpenseType: 'Tiền khám chuyên khoa tiêu hóa',
                    BenefitCode: 'OUT_EXAM',
                    RequestedAmount: 500000,
                    EligibleAmount: 500000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                },
                {
                    ExpenseID: 'EXP002',
                    ClaimID: 'CLM001',
                    ExpenseType: 'Thuốc kê đơn theo toa điều trị',
                    BenefitCode: 'OUT_DRUG',
                    RequestedAmount: 2000000,
                    EligibleAmount: 2000000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                }
            ],
            documents: [
                {
                    DocumentID: 'DOC001',
                    ClaimID: 'CLM001',
                    DocumentType: 'FINANCIAL_INVOICE',
                    FilePath: 'claims/2026/03/CLM001/invoice-e01.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 245820,
                    FileHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
                    Source: 'customer',
                    UploadedAt: '2026-03-10T03:15:00.000Z',
                    VerificationStatus: 'VERIFIED'
                },
                {
                    DocumentID: 'DOC002',
                    ClaimID: 'CLM001',
                    DocumentType: 'MEDICAL_PRESCRIPTION',
                    FilePath: 'claims/2026/03/CLM001/prescription-01.jpg',
                    MimeType: 'image/jpeg',
                    FileSize: 1048576,
                    FileHash: 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb',
                    Source: 'customer',
                    UploadedAt: '2026-03-10T03:16:30.000Z',
                    VerificationStatus: 'VERIFIED'
                }
            ],
            history: [
                {
                    HistoryID: 'HIS001',
                    ClaimID: 'CLM001',
                    ActorType: 'System',
                    ActorID: 'EMP003',
                    OldStatus: null,
                    NewStatus: 'Received',
                    Note: 'Hồ sơ được khách hàng nộp trực tuyến qua Web Portal',
                    ChangedAt: '2026-03-10T03:17:00.000Z'
                }
            ]
        },
        {
            ClaimID: 'CLM002',
            PolicyID: 'POL002',
            InsurerID: 'INS002',
            ClaimNumber: 'CLM-20260312-0002',
            InsurerClaimRef: null,
            ClaimType: 'OUTPATIENT',
            ClaimDate: '2026-03-12',
            IncidentDate: '2026-03-11',
            ClaimAmount: 1850000,
            ApprovedAmount: 0,
            RejectedAmount: 0,
            ClaimStatus: 'PreValidationOk',
            Description: 'Khám viêm đường hô hấp trên và xét nghiệm máu',
            ReceivedChannel: 'WEB_PORTAL',
            CreatedBy: 'EMP003',
            AssignedTo: 'EMP003',
            PolicyNumber: 'AFF-PVI-2026-002',
            CustomerName: 'Phạm Thị Bích',
            customer_id: 'CUS002',
            InsurerName: 'Tổng Công ty Bảo hiểm PVI',
            InsurerCode: 'PVI',
            medicalRecord: {
                RecordID: 'MED002',
                ClaimID: 'CLM002',
                ProviderID: 'HCP002',
                ProviderName: 'Phòng khám Đa khoa Quốc tế Sài Gòn',
                DiagnosisCode: 'J06.9',
                DiagnosisDescription: 'Nhiễm trùng đường hô hấp trên cấp tính (J06.9)',
                AdmissionDate: '2026-03-11',
                DischargeDate: null,
                TreatmentType: 'OUTPATIENT'
            },
            expenses: [
                {
                    ExpenseID: 'EXP003',
                    ClaimID: 'CLM002',
                    ExpenseType: 'Khám nội tổng quát & Xét nghiệm công thức máu',
                    BenefitCode: 'OUT_LAB',
                    RequestedAmount: 950000,
                    EligibleAmount: 950000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                },
                {
                    ExpenseID: 'EXP004',
                    ClaimID: 'CLM002',
                    ExpenseType: 'Thuốc kháng sinh và điều trị triệu chứng',
                    BenefitCode: 'OUT_DRUG',
                    RequestedAmount: 900000,
                    EligibleAmount: 900000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                }
            ],
            documents: [
                {
                    DocumentID: 'DOC003',
                    ClaimID: 'CLM002',
                    DocumentType: 'FINANCIAL_INVOICE',
                    FilePath: 'claims/2026/03/CLM002/invoice-pvi-02.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 312400,
                    FileHash: '3a7bd3e2360a3d29eea436fcfb7e44c735d117c42d1c1835420b6b9942dd4f1b',
                    Source: 'customer',
                    UploadedAt: '2026-03-12T02:10:00.000Z',
                    VerificationStatus: 'VERIFIED'
                },
                {
                    DocumentID: 'DOC004',
                    ClaimID: 'CLM002',
                    DocumentType: 'MEDICAL_PRESCRIPTION',
                    FilePath: 'claims/2026/03/CLM002/prescription-pvi-02.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 420150,
                    FileHash: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
                    Source: 'customer',
                    UploadedAt: '2026-03-12T02:12:00.000Z',
                    VerificationStatus: 'VERIFIED'
                }
            ],
            history: [
                {
                    HistoryID: 'HIS002',
                    ClaimID: 'CLM002',
                    ActorType: 'System',
                    ActorID: 'EMP003',
                    OldStatus: 'Received',
                    NewStatus: 'PreValidationOk',
                    Note: 'Hồ sơ đã vượt qua tiền kiểm tra sơ bộ, sẵn sàng đóng gói gửi DNBH.',
                    ChangedAt: '2026-03-12T02:30:00.000Z'
                }
            ]
        },
        {
            ClaimID: 'CLM003',
            PolicyID: 'POL001',
            InsurerID: 'INS001',
            ClaimNumber: 'CLM-20260314-0003',
            InsurerClaimRef: 'BAOVIET-REF-88219',
            ClaimType: 'INPATIENT',
            ClaimDate: '2026-03-14',
            IncidentDate: '2026-03-10',
            ClaimAmount: 14500000,
            ApprovedAmount: 0,
            RejectedAmount: 0,
            ClaimStatus: 'SubmittedToInsurer',
            Description: 'Điều trị nội trú phẫu thuật nội soi viêm ruột thừa cấp',
            ReceivedChannel: 'WEB_PORTAL',
            CreatedBy: 'EMP003',
            AssignedTo: 'EMP003',
            PolicyNumber: 'AFF-BV-2026-001',
            CustomerName: 'Nguyễn Văn An',
            customer_id: 'CUS001',
            InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
            InsurerCode: 'BAOVIET',
            medicalRecord: {
                RecordID: 'MED003',
                ClaimID: 'CLM003',
                ProviderID: 'HCP001',
                ProviderName: 'Bệnh viện Chợ Rẫy',
                DiagnosisCode: 'K35.8',
                DiagnosisDescription: 'Viêm ruột thừa cấp tính, đã phẫu thuật nội soi',
                AdmissionDate: '2026-03-10',
                DischargeDate: '2026-03-13',
                TreatmentType: 'INPATIENT'
            },
            expenses: [
                {
                    ExpenseID: 'EXP005',
                    ClaimID: 'CLM003',
                    ExpenseType: 'Chi phí phẫu thuật nội soi và vật tư y tế',
                    BenefitCode: 'IN_SURGERY',
                    RequestedAmount: 11000000,
                    EligibleAmount: 11000000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                },
                {
                    ExpenseID: 'EXP006',
                    ClaimID: 'CLM003',
                    ExpenseType: 'Tiền giường nội trú 3 ngày & thuốc điều trị',
                    BenefitCode: 'IN_ROOM',
                    RequestedAmount: 3500000,
                    EligibleAmount: 3500000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                }
            ],
            documents: [
                {
                    DocumentID: 'DOC005',
                    ClaimID: 'CLM003',
                    DocumentType: 'FINANCIAL_INVOICE',
                    FilePath: 'claims/2026/03/CLM003/invoice-bv-03.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 512000,
                    FileHash: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
                    Source: 'customer',
                    UploadedAt: '2026-03-14T01:00:00.000Z',
                    VerificationStatus: 'VERIFIED'
                },
                {
                    DocumentID: 'DOC006',
                    ClaimID: 'CLM003',
                    DocumentType: 'DISCHARGE_PAPER',
                    FilePath: 'claims/2026/03/CLM003/discharge-bv-03.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 618000,
                    FileHash: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
                    Source: 'customer',
                    UploadedAt: '2026-03-14T01:05:00.000Z',
                    VerificationStatus: 'VERIFIED'
                }
            ],
            history: [
                {
                    HistoryID: 'HIS003',
                    ClaimID: 'CLM003',
                    ActorType: 'Employee',
                    ActorID: 'EMP003',
                    OldStatus: 'PreValidationOk',
                    NewStatus: 'SubmittedToInsurer',
                    Note: 'Đã chuyển hồ sơ sang Tổng Công ty Bảo hiểm Bảo Việt (Mã tham chiếu: BAOVIET-REF-88219)',
                    ChangedAt: '2026-03-14T04:00:00.000Z'
                }
            ]
        },
        {
            ClaimID: 'CLM004',
            PolicyID: 'POL002',
            InsurerID: 'INS002',
            ClaimNumber: 'CLM-20260305-0004',
            InsurerClaimRef: 'PVI-CLM-55410',
            ClaimType: 'OUTPATIENT',
            ClaimDate: '2026-03-05',
            IncidentDate: '2026-03-04',
            ClaimAmount: 3200000,
            ApprovedAmount: 3000000,
            RejectedAmount: 200000,
            ClaimStatus: 'Approved',
            Description: 'Khám và điều trị sốt xuất huyết Dengue ngoại trú',
            ReceivedChannel: 'WEB_PORTAL',
            CreatedBy: 'EMP003',
            AssignedTo: 'EMP003',
            PolicyNumber: 'AFF-PVI-2026-002',
            CustomerName: 'Phạm Thị Bích',
            customer_id: 'CUS002',
            InsurerName: 'Tổng Công ty Bảo hiểm PVI',
            InsurerCode: 'PVI',
            medicalRecord: {
                RecordID: 'MED004',
                ClaimID: 'CLM004',
                ProviderID: 'HCP003',
                ProviderName: 'Bệnh viện Đại học Y Dược TP.HCM',
                DiagnosisCode: 'A97.0',
                DiagnosisDescription: 'Sốt xuất huyết Dengue không có dấu hiệu cảnh báo (A97.0)',
                AdmissionDate: '2026-03-04',
                DischargeDate: null,
                TreatmentType: 'OUTPATIENT'
            },
            expenses: [
                {
                    ExpenseID: 'EXP007',
                    ClaimID: 'CLM004',
                    ExpenseType: 'Xét nghiệm NS1Ag, tiểu cầu và khám chuyên khoa',
                    BenefitCode: 'OUT_EXAM',
                    RequestedAmount: 1800000,
                    EligibleAmount: 1800000,
                    ApprovedAmount: 1800000,
                    RejectedAmount: 0,
                    Reason: 'Chấp thuận toàn bộ chi phí xét nghiệm và khám'
                },
                {
                    ExpenseID: 'EXP008',
                    ClaimID: 'CLM004',
                    ExpenseType: 'Thuốc điều trị và vitamin bổ trợ',
                    BenefitCode: 'OUT_DRUG',
                    RequestedAmount: 1400000,
                    EligibleAmount: 1200000,
                    ApprovedAmount: 1200000,
                    RejectedAmount: 200000,
                    Reason: 'Từ chối 200.000đ thực phẩm chức năng ngoài danh mục'
                }
            ],
            documents: [
                {
                    DocumentID: 'DOC007',
                    ClaimID: 'CLM004',
                    DocumentType: 'FINANCIAL_INVOICE',
                    FilePath: 'claims/2026/03/CLM004/invoice-pvi-04.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 289000,
                    FileHash: '7902699be42c8a8e46fbbb4501726517e86b22c56a189f7625a6da49081b2451',
                    Source: 'customer',
                    UploadedAt: '2026-03-05T02:00:00.000Z',
                    VerificationStatus: 'VERIFIED'
                },
                {
                    DocumentID: 'DOC008',
                    ClaimID: 'CLM004',
                    DocumentType: 'MEDICAL_PRESCRIPTION',
                    FilePath: 'claims/2026/03/CLM004/prescription-pvi-04.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 310000,
                    FileHash: '2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3',
                    Source: 'customer',
                    UploadedAt: '2026-03-05T02:05:00.000Z',
                    VerificationStatus: 'VERIFIED'
                }
            ],
            history: [
                {
                    HistoryID: 'HIS004',
                    ClaimID: 'CLM004',
                    ActorType: 'Insurer',
                    ActorID: 'INS002',
                    OldStatus: 'SubmittedToInsurer',
                    NewStatus: 'Approved',
                    Note: 'PVI phản hồi: Chấp thuận bồi thường 3.000.000 VNĐ',
                    ChangedAt: '2026-03-07T09:00:00.000Z'
                }
            ]
        },
        {
            ClaimID: 'CLM005',
            PolicyID: 'POL001',
            InsurerID: 'INS001',
            ClaimNumber: 'CLM-20260309-0005',
            InsurerClaimRef: null,
            ClaimType: 'DENTAL',
            ClaimDate: '2026-03-09',
            IncidentDate: '2026-03-08',
            ClaimAmount: 1200000,
            ApprovedAmount: 0,
            RejectedAmount: 0,
            ClaimStatus: 'NeedMoreInfo',
            Description: 'Điều trị viêm tủy răng số 6 hàm dưới',
            ReceivedChannel: 'WEB_PORTAL',
            CreatedBy: 'EMP003',
            AssignedTo: 'EMP003',
            PolicyNumber: 'AFF-BV-2026-001',
            CustomerName: 'Nguyễn Văn An',
            customer_id: 'CUS001',
            InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
            InsurerCode: 'BAOVIET',
            medicalRecord: {
                RecordID: 'MED005',
                ClaimID: 'CLM005',
                ProviderID: 'HCP002',
                ProviderName: 'Phòng khám Đa khoa Quốc tế Sài Gòn',
                DiagnosisCode: 'K04.0',
                DiagnosisDescription: 'Viêm tủy răng cấp tính (K04.0)',
                AdmissionDate: '2026-03-08',
                DischargeDate: null,
                TreatmentType: 'DENTAL'
            },
            expenses: [
                {
                    ExpenseID: 'EXP009',
                    ClaimID: 'CLM005',
                    ExpenseType: 'Chụp X-quang răng và điều trị tủy',
                    BenefitCode: 'DENTAL_CARE',
                    RequestedAmount: 1200000,
                    EligibleAmount: 1200000,
                    ApprovedAmount: null,
                    RejectedAmount: null,
                    Reason: null
                }
            ],
            documents: [
                {
                    DocumentID: 'DOC009',
                    ClaimID: 'CLM005',
                    DocumentType: 'MEDICAL_PRESCRIPTION',
                    FilePath: 'claims/2026/03/CLM005/dental-record-05.pdf',
                    MimeType: 'application/pdf',
                    FileSize: 198000,
                    FileHash: '19581e27de7ced00ff1ce50b2047e7a567c76b1cbaebabe5ef03f7c3017bb5b7',
                    Source: 'customer',
                    UploadedAt: '2026-03-09T07:20:00.000Z',
                    VerificationStatus: 'VERIFIED'
                }
            ],
            history: [
                {
                    HistoryID: 'HIS005',
                    ClaimID: 'CLM005',
                    ActorType: 'System',
                    ActorID: 'EMP003',
                    OldStatus: 'Received',
                    NewStatus: 'NeedMoreInfo',
                    Note: 'Hồ sơ cần bổ sung: Thiếu hóa đơn tài chính / hóa đơn điện tử hợp lệ; Phim X-quang răng trước và sau điều trị',
                    ChangedAt: '2026-03-09T08:00:00.000Z'
                }
            ]
        }
    ],
    submissions: [
        {
            SubmissionID: 1,
            ClaimID: 'CLM003',
            InsurerID: 'INS001',
            InsurerClaimRef: 'BAOVIET-REF-88219',
            IdempotencyKey: 'IDEMP-CLM003-20260314',
            SubmissionStatus: 'Acknowledged',
            SubmittedAt: '2026-03-14T04:00:00.000Z'
        },
        {
            SubmissionID: 2,
            ClaimID: 'CLM004',
            InsurerID: 'INS002',
            InsurerClaimRef: 'PVI-CLM-55410',
            IdempotencyKey: 'IDEMP-CLM004-20260305',
            SubmissionStatus: 'Acknowledged',
            SubmittedAt: '2026-03-05T04:00:00.000Z'
        }
    ],
    insurerResponses: [
        {
            ResponseID: 1,
            SubmissionID: 2,
            ClaimID: 'CLM004',
            Decision: 'APPROVED',
            ApprovedAmount: 3000000,
            RejectedAmount: 200000,
            Reason: 'Chấp thuận bồi thường theo quyền lợi ngoại trú, trừ thực phẩm chức năng.',
            ReceivedAt: '2026-03-07T09:00:00.000Z'
        }
    ]
};

/**
 * Chuẩn hóa tên trạng thái hồ sơ về tập trạng thái chuẩn của Portal
 * @param {string} rawStatus Trạng thái gốc trong DB hoặc từ Engine
 * @returns {string} Trạng thái chuẩn: Received | PreValidationOk | NeedMoreInfo | SubmittedToInsurer | Approved | Rejected
 */
function normalizeClaimStatus(rawStatus) {
    if (!rawStatus) return 'Received';
    const s = String(rawStatus).trim();
    const map = {
        'Received': 'Received',
        'RECEIVED': 'Received',
        'PreValidationOk': 'PreValidationOk',
        'PRE_VALIDATION_OK': 'PreValidationOk',
        'Ready to Submit': 'PreValidationOk',
        'NeedMoreInfo': 'NeedMoreInfo',
        'NEED_MORE_INFO': 'NeedMoreInfo',
        'Pending Docs': 'NeedMoreInfo',
        'SubmittedToInsurer': 'SubmittedToInsurer',
        'SUBMITTED_TO_INSURER': 'SubmittedToInsurer',
        'Submitted': 'SubmittedToInsurer',
        'Approved': 'Approved',
        'APPROVED': 'Approved',
        'Partially approved': 'Approved',
        'Rejected': 'Rejected',
        'REJECTED': 'Rejected'
    };
    return map[s] || s;
}

/**
 * Tính toán dữ liệu thống kê Dashboard từ danh sách hồ sơ trong bộ nhớ tạm (Fallback Demo)
 * @returns {Object} Dữ liệu tổng quan Dashboard KPI
 */
function buildDemoDashboardData() {
    const statusCounts = {
        Received: 0,
        PreValidationOk: 0,
        NeedMoreInfo: 0,
        SubmittedToInsurer: 0,
        Approved: 0,
        Rejected: 0
    };

    let totalRequestedAmount = 0;
    let totalApprovedAmount = 0;
    const insurerMap = {};

    for (const ins of demoStore.insurers) {
        insurerMap[ins.InsurerID] = {
            InsurerID: ins.InsurerID,
            InsurerCode: ins.InsurerCode,
            InsurerName: ins.InsurerName,
            totalClaims: 0,
            totalRequestedAmount: 0,
            totalApprovedAmount: 0,
            approvedCount: 0,
            rejectedCount: 0,
            pendingCount: 0
        };
    }

    for (const claim of demoStore.claims) {
        const normStatus = normalizeClaimStatus(claim.ClaimStatus);
        if (statusCounts[normStatus] !== undefined) {
            statusCounts[normStatus] += 1;
        } else {
            statusCounts.Received += 1;
        }

        const reqAmt = Number(claim.ClaimAmount || 0);
        const appAmt = Number(claim.ApprovedAmount || 0);
        totalRequestedAmount += reqAmt;
        totalApprovedAmount += appAmt;

        if (!insurerMap[claim.InsurerID]) {
            insurerMap[claim.InsurerID] = {
                InsurerID: claim.InsurerID,
                InsurerCode: claim.InsurerCode || claim.InsurerID,
                InsurerName: claim.InsurerName || 'DNBH Đối tác',
                totalClaims: 0,
                totalRequestedAmount: 0,
                totalApprovedAmount: 0,
                approvedCount: 0,
                rejectedCount: 0,
                pendingCount: 0
            };
        }

        const insStat = insurerMap[claim.InsurerID];
        insStat.totalClaims += 1;
        insStat.totalRequestedAmount += reqAmt;
        insStat.totalApprovedAmount += appAmt;
        if (normStatus === 'Approved') insStat.approvedCount += 1;
        else if (normStatus === 'Rejected') insStat.rejectedCount += 1;
        else insStat.pendingCount += 1;
    }

    const recentClaims = [...demoStore.claims]
        .sort((a, b) => new Date(b.ClaimDate) - new Date(a.ClaimDate))
        .slice(0, 10)
        .map(c => ({
            ClaimID: c.ClaimID,
            ClaimNumber: c.ClaimNumber,
            ClaimType: c.ClaimType,
            ClaimDate: c.ClaimDate,
            IncidentDate: c.IncidentDate,
            ClaimAmount: Number(c.ClaimAmount || 0),
            ApprovedAmount: Number(c.ApprovedAmount || 0),
            ClaimStatus: normalizeClaimStatus(c.ClaimStatus),
            InsurerClaimRef: c.InsurerClaimRef,
            PolicyID: c.PolicyID,
            PolicyNumber: c.PolicyNumber,
            CustomerName: c.CustomerName,
            InsurerID: c.InsurerID,
            InsurerName: c.InsurerName,
            Description: c.Description
        }));

    const insurerStats = Object.values(insurerMap);
    const totalClaims = demoStore.claims.length;

    return {
        isDemoMode: true,
        totalClaims,
        statusCounts,
        receivedCount: statusCounts.Received,
        preValidationOkCount: statusCounts.PreValidationOk,
        needMoreInfoCount: statusCounts.NeedMoreInfo,
        submittedToInsurerCount: statusCounts.SubmittedToInsurer,
        approvedCount: statusCounts.Approved,
        rejectedCount: statusCounts.Rejected,
        totalRequestedAmount,
        totalClaimAmount: totalRequestedAmount,
        totalApprovedAmount,
        recentClaims,
        insurerStats,
        byInsurer: insurerStats
    };
}

/**
 * Lấy số liệu thống kê tổng quan cho Portal Dashboard
 * Có khối try-catch tự động chuyển sang dữ liệu mẫu nếu PostgreSQL chưa sẵn sàng
 * @returns {Promise<Object>} Dữ liệu thống kê Dashboard
 */
async function getDashboardStats() {
    try {
        // 1. Truy vấn số lượng và tổng tiền yêu cầu theo trạng thái
        const statusSql = `
            SELECT 
                ClaimStatus,
                COUNT(*)::INT AS count,
                COALESCE(SUM(ClaimAmount), 0)::NUMERIC AS total_amount
            FROM Claim
            GROUP BY ClaimStatus;
        `;
        const statusRes = await db.query(statusSql);

        // 2. Truy vấn tổng số tiền đã được DNBH phê duyệt (từ ClaimExpense hoặc InsurerResponse)
        const approvedSql = `
            SELECT 
                COALESCE(
                    (SELECT SUM(ApprovedAmount) FROM InsurerResponse WHERE UPPER(Decision) IN ('APPROVED', 'PARTIALLY APPROVED')),
                    (SELECT SUM(ApprovedAmount) FROM ClaimExpense),
                    0
                )::NUMERIC AS total_approved;
        `;
        const approvedRes = await db.query(approvedSql);

        // 3. Truy vấn danh sách 10 hồ sơ gần đây nhất
        const recentSql = `
            SELECT 
                c.ClaimID, c.ClaimNumber, c.ClaimType, c.ClaimDate, c.IncidentDate,
                c.ClaimAmount, c.ClaimStatus, c.InsurerClaimRef, c.Description,
                p.PolicyID, p.PolicyNumber,
                cust.FullName AS CustomerName,
                ins.InsurerID, ins.InsurerName, ins.InsurerCode,
                COALESCE(
                    (SELECT SUM(ce.ApprovedAmount) FROM ClaimExpense ce WHERE ce.ClaimID = c.ClaimID),
                    0
                ) AS ApprovedAmount
            FROM Claim c
            JOIN InsurancePolicy p ON c.PolicyID = p.PolicyID
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.InsurerID = ins.InsurerID
            ORDER BY c.ClaimDate DESC, c.ClaimID DESC
            LIMIT 10;
        `;
        const recentRes = await db.query(recentSql);

        // 4. Truy vấn thống kê theo từng Doanh nghiệp bảo hiểm (Insurer)
        const insurerSql = `
            SELECT 
                ins.InsurerID,
                ins.InsurerCode,
                ins.InsurerName,
                COUNT(c.ClaimID)::INT AS total_claims,
                COALESCE(SUM(c.ClaimAmount), 0)::NUMERIC AS total_requested_amount,
                COALESCE(SUM(
                    CASE WHEN c.ClaimStatus IN ('Approved', 'APPROVED') THEN c.ClaimAmount ELSE 0 END
                ), 0)::NUMERIC AS total_approved_amount,
                COUNT(CASE WHEN c.ClaimStatus IN ('Approved', 'APPROVED') THEN 1 END)::INT AS approved_count,
                COUNT(CASE WHEN c.ClaimStatus IN ('Rejected', 'REJECTED') THEN 1 END)::INT AS rejected_count,
                COUNT(CASE WHEN c.ClaimStatus NOT IN ('Approved', 'APPROVED', 'Rejected', 'REJECTED') AND c.ClaimID IS NOT NULL THEN 1 END)::INT AS pending_count
            FROM Insurer ins
            LEFT JOIN Claim c ON ins.InsurerID = c.InsurerID
            GROUP BY ins.InsurerID, ins.InsurerCode, ins.InsurerName
            ORDER BY ins.InsurerName ASC;
        `;
        const insurerRes = await db.query(insurerSql);

        const statusCounts = {
            Received: 0,
            PreValidationOk: 0,
            NeedMoreInfo: 0,
            SubmittedToInsurer: 0,
            Approved: 0,
            Rejected: 0
        };

        let totalClaims = 0;
        let totalRequestedAmount = 0;

        for (const row of statusRes.rows) {
            const rawStatus = row.claimstatus || row.ClaimStatus;
            const norm = normalizeClaimStatus(rawStatus);
            const cnt = Number(row.count || 0);
            const amt = Number(row.total_amount || 0);

            totalClaims += cnt;
            totalRequestedAmount += amt;

            if (statusCounts[norm] !== undefined) {
                statusCounts[norm] += cnt;
            } else {
                statusCounts.Received += cnt;
            }
        }

        const totalApprovedAmount = Number(approvedRes.rows[0]?.total_approved || 0);

        const recentClaims = recentRes.rows.map(r => ({
            ClaimID: (r.claimid || r.ClaimID || '').trim(),
            ClaimNumber: r.claimnumber || r.ClaimNumber,
            ClaimType: r.claimtype || r.ClaimType,
            ClaimDate: r.claimdate || r.ClaimDate,
            IncidentDate: r.incidentdate || r.IncidentDate,
            ClaimAmount: Number(r.claimamount || r.ClaimAmount || 0),
            ApprovedAmount: Number(r.approvedamount || r.ApprovedAmount || 0),
            ClaimStatus: normalizeClaimStatus(r.claimstatus || r.ClaimStatus),
            InsurerClaimRef: r.insurerclaimref || r.InsurerClaimRef,
            Description: r.description || r.Description,
            PolicyID: (r.policyid || r.PolicyID || '').trim(),
            PolicyNumber: r.policynumber || r.PolicyNumber,
            CustomerName: r.customername || r.CustomerName,
            InsurerID: (r.insurerid || r.InsurerID || '').trim(),
            InsurerName: r.insurername || r.InsurerName,
            InsurerCode: r.insurercode || r.InsurerCode
        }));

        const insurerStats = insurerRes.rows.map(r => ({
            InsurerID: (r.insurerid || r.InsurerID || '').trim(),
            InsurerCode: r.insurercode || r.InsurerCode,
            InsurerName: r.insurername || r.InsurerName,
            totalClaims: Number(r.total_claims || 0),
            totalRequestedAmount: Number(r.total_requested_amount || 0),
            totalApprovedAmount: Number(r.total_approved_amount || 0),
            approvedCount: Number(r.approved_count || 0),
            rejectedCount: Number(r.rejected_count || 0),
            pendingCount: Number(r.pending_count || 0)
        }));

        return {
            isDemoMode: false,
            totalClaims,
            statusCounts,
            receivedCount: statusCounts.Received,
            preValidationOkCount: statusCounts.PreValidationOk,
            needMoreInfoCount: statusCounts.NeedMoreInfo,
            submittedToInsurerCount: statusCounts.SubmittedToInsurer,
            approvedCount: statusCounts.Approved,
            rejectedCount: statusCounts.Rejected,
            totalRequestedAmount,
            totalClaimAmount: totalRequestedAmount,
            totalApprovedAmount,
            recentClaims,
            insurerStats,
            byInsurer: insurerStats
        };
    } catch (error) {
        console.warn('⚠️ Không thể truy vấn PostgreSQL cho Dashboard, sử dụng dữ liệu mẫu (Fallback Demo):', error.message);
        return buildDemoDashboardData();
    }
}

/**
 * Tạo mới hồ sơ bồi thường (tạo Claim, MedicalRecord, danh sách ClaimExpense, và ghi ClaimHistory)
 * Nếu PostgreSQL chưa kết nối, tự động lưu vào bộ nhớ tạm demoStore để trải nghiệm liền mạch
 * @param {Object} payload Thông tin hồ sơ bồi thường mới
 * @returns {Promise<Object>} Hồ sơ bồi thường vừa được khởi tạo
 */
async function createClaim(payload = {}) {
    const {
        policyId,
        PolicyID,
        insurerId,
        InsurerID,
        providerId,
        ProviderID,
        claimType,
        ClaimType,
        incidentDate,
        IncidentDate,
        admissionDate,
        AdmissionDate,
        dischargeDate,
        DischargeDate,
        diagnosisCode,
        DiagnosisCode,
        diagnosisDescription,
        DiagnosisDescription,
        description,
        Description,
        receivedChannel,
        ReceivedChannel,
        createdBy,
        CreatedBy,
        assignedTo,
        AssignedTo,
        expenses = [],
        documents = []
    } = payload;

    const resolvedPolicyId = (policyId || PolicyID || 'POL001').trim();
    const resolvedProviderId = (providerId || ProviderID || 'HCP001').trim();
    const resolvedClaimType = claimType || ClaimType || payload.treatmentType || 'OUTPATIENT';
    const resolvedIncidentDate = incidentDate || IncidentDate || admissionDate || AdmissionDate || new Date().toISOString().slice(0, 10);
    const resolvedAdmissionDate = admissionDate || AdmissionDate || resolvedIncidentDate;
    const resolvedDischargeDate = dischargeDate || DischargeDate || null;
    const resolvedDiagnosisCode = (diagnosisCode || DiagnosisCode || 'K29.7').trim().toUpperCase();
    const resolvedDiagnosisDesc = diagnosisDescription || DiagnosisDescription || description || Description || 'Khám và điều trị theo chỉ định y khoa';
    const resolvedDescription = description || Description || resolvedDiagnosisDesc;
    const resolvedChannel = receivedChannel || ReceivedChannel || 'WEB_PORTAL';
    const resolvedCreatedBy = (createdBy || CreatedBy || 'EMP003').trim();
    const resolvedAssignedTo = (assignedTo || AssignedTo || resolvedCreatedBy).trim();

    // Chuẩn hóa danh sách khoản mục chi phí
    const normalizedExpenses = Array.isArray(expenses) && expenses.length > 0
        ? expenses.map((item, idx) => ({
            ExpenseType: item.expenseType || item.ExpenseType || `Khoản mục chi phí #${idx + 1}`,
            BenefitCode: item.benefitCode || item.BenefitCode || 'OUT_GEN',
            RequestedAmount: Number(item.requestedAmount ?? item.RequestedAmount ?? item.amount ?? 0)
        }))
        : [
            {
                ExpenseType: 'Chi phí khám và điều trị y tế',
                BenefitCode: 'OUT_EXAM',
                RequestedAmount: Number(payload.claimAmount || payload.ClaimAmount || 1000000)
            }
        ];

    const calculatedAmount = normalizedExpenses.reduce((sum, e) => sum + Number(e.RequestedAmount || 0), 0);
    const resolvedClaimAmount = Number(payload.claimAmount || payload.ClaimAmount || calculatedAmount || 0);

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // 1. Tìm thông tin hợp đồng để lấy InsurerID nếu chưa truyền
        const polRes = await client.query(
            `SELECT p.PolicyID, p.PolicyNumber, p.InsurerID, cust.FullName AS CustomerName, ins.InsurerName, ins.InsurerCode
             FROM InsurancePolicy p
             JOIN customer cust ON p.customer_id = cust.customer_id
             JOIN Insurer ins ON p.InsurerID = ins.InsurerID
             WHERE p.PolicyID = $1 LIMIT 1;`,
            [resolvedPolicyId]
        );

        const policyRow = polRes.rows[0];
        const resolvedInsurerId = (insurerId || InsurerID || policyRow?.insurerid || 'INS001').trim();

        // 2. Sinh mã định danh CHAR(6) cho ClaimID, RecordID, HistoryID
        const countRes = await client.query(`SELECT COUNT(*)::INT AS total FROM Claim;`);
        const nextClaimIdx = (countRes.rows[0]?.total || 0) + 1;
        const claimId = `CLM${String(nextClaimIdx).padStart(3, '0')}`;
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const claimNumber = `CLM-${dateStr}-${String(nextClaimIdx).padStart(4, '0')}`;

        // 3. Thêm bản ghi vào bảng Claim
        await client.query(
            `INSERT INTO Claim (
                ClaimID, PolicyID, InsurerID, ClaimNumber, InsurerClaimRef,
                ClaimType, ClaimDate, IncidentDate, ClaimAmount, ClaimStatus,
                Description, ReceivedChannel, CreatedBy, AssignedTo
            ) VALUES (
                $1, $2, $3, $4, NULL,
                $5, CURRENT_DATE, $6, $7, 'Received',
                $8, $9, $10, $11
            );`,
            [
                claimId,
                resolvedPolicyId,
                resolvedInsurerId,
                claimNumber,
                resolvedClaimType,
                resolvedIncidentDate,
                resolvedClaimAmount,
                resolvedDescription,
                resolvedChannel,
                resolvedCreatedBy,
                resolvedAssignedTo
            ]
        );

        // 4. Thêm bản ghi vào bảng MedicalRecord
        const medCountRes = await client.query(`SELECT COUNT(*)::INT AS total FROM MedicalRecord;`);
        const recordId = `MED${String((medCountRes.rows[0]?.total || 0) + 1).padStart(3, '0')}`;

        await client.query(
            `INSERT INTO MedicalRecord (
                RecordID, ClaimID, ProviderID, DiagnosisCode, DiagnosisDescription,
                AdmissionDate, DischargeDate, TreatmentType
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8);`,
            [
                recordId,
                claimId,
                resolvedProviderId,
                resolvedDiagnosisCode,
                resolvedDiagnosisDesc,
                resolvedAdmissionDate,
                resolvedDischargeDate,
                resolvedClaimType
            ]
        );

        // 5. Thêm danh sách chi phí vào bảng ClaimExpense
        const expCountRes = await client.query(`SELECT COUNT(*)::INT AS total FROM ClaimExpense;`);
        let expBase = expCountRes.rows[0]?.total || 0;
        const insertedExpenses = [];

        for (const item of normalizedExpenses) {
            expBase += 1;
            const expenseId = `EXP${String(expBase).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO ClaimExpense (
                    ExpenseID, ClaimID, ExpenseType, BenefitCode, RequestedAmount,
                    EligibleAmount, RejectedAmount, ApprovedAmount, Reason
                ) VALUES ($1, $2, $3, $4, $5, $5, NULL, NULL, NULL);`,
                [expenseId, claimId, item.ExpenseType, item.BenefitCode, item.RequestedAmount]
            );
            insertedExpenses.push({
                ExpenseID: expenseId,
                ClaimID: claimId,
                ExpenseType: item.ExpenseType,
                BenefitCode: item.BenefitCode,
                RequestedAmount: item.RequestedAmount,
                EligibleAmount: item.RequestedAmount,
                ApprovedAmount: null,
                RejectedAmount: null
            });
        }

        // 6. Ghi nhận lịch sử khởi tạo vào bảng ClaimHistory
        const hisCountRes = await client.query(`SELECT COUNT(*)::INT AS total FROM ClaimHistory;`);
        const historyId = `HIS${String((hisCountRes.rows[0]?.total || 0) + 1).padStart(3, '0')}`;

        await client.query(
            `INSERT INTO ClaimHistory (
                HistoryID, ClaimID, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Employee', $3, NULL, 'Received', $4, CURRENT_TIMESTAMP);`,
            [
                historyId,
                claimId,
                resolvedCreatedBy,
                'Hồ sơ bồi thường mới được khởi tạo qua Affina Portal'
            ]
        );

        await client.query('COMMIT');

        return {
            isDemoMode: false,
            ClaimID: claimId,
            ClaimNumber: claimNumber,
            PolicyID: resolvedPolicyId,
            PolicyNumber: policyRow?.policynumber || 'AFF-BV-2026-001',
            CustomerName: policyRow?.customername || 'Khách hàng Affina',
            InsurerID: resolvedInsurerId,
            InsurerName: policyRow?.insurername || 'Doanh nghiệp Bảo hiểm',
            ClaimType: resolvedClaimType,
            ClaimDate: new Date().toISOString().slice(0, 10),
            IncidentDate: resolvedIncidentDate,
            ClaimAmount: resolvedClaimAmount,
            ClaimStatus: 'Received',
            Description: resolvedDescription,
            medicalRecord: {
                RecordID: recordId,
                ProviderID: resolvedProviderId,
                DiagnosisCode: resolvedDiagnosisCode,
                DiagnosisDescription: resolvedDiagnosisDesc,
                AdmissionDate: resolvedAdmissionDate,
                DischargeDate: resolvedDischargeDate,
                TreatmentType: resolvedClaimType
            },
            expenses: insertedExpenses
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch tạo hồ sơ:', rbErr.message);
            }
        }
        console.warn('⚠️ Lưu hồ sơ vào bộ nhớ tạm (Fallback Demo) do PostgreSQL chưa kết nối:', error.message);

        // Fallback lưu vào demoStore trong bộ nhớ tạm
        const nextIdx = demoStore.claims.length + 1;
        const claimId = `CLM${String(nextIdx).padStart(3, '0')}`;
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const claimNumber = `CLM-${dateStr}-${String(nextIdx).padStart(4, '0')}`;

        const matchedPolicy = demoStore.policies.find(p => p.PolicyID === resolvedPolicyId) || demoStore.policies[0];
        const matchedProvider = demoStore.providers.find(pr => pr.ProviderID === resolvedProviderId) || demoStore.providers[0];
        const resolvedInsurerId = insurerId || InsurerID || matchedPolicy.InsurerID;
        const matchedInsurer = demoStore.insurers.find(i => i.InsurerID === resolvedInsurerId) || demoStore.insurers[0];

        const recordId = `MED${String(nextIdx).padStart(3, '0')}`;
        const demoExpenses = normalizedExpenses.map((item, idx) => ({
            ExpenseID: `EXP${String(nextIdx * 10 + idx + 1).padStart(3, '0')}`,
            ClaimID: claimId,
            ExpenseType: item.ExpenseType,
            BenefitCode: item.BenefitCode,
            RequestedAmount: item.RequestedAmount,
            EligibleAmount: item.RequestedAmount,
            ApprovedAmount: null,
            RejectedAmount: null,
            Reason: null
        }));

        const demoDocs = Array.isArray(documents) && documents.length > 0
            ? documents.map((doc, idx) => ({
                DocumentID: `DOC${String(nextIdx * 10 + idx + 1).padStart(3, '0')}`,
                ClaimID: claimId,
                DocumentType: doc.documentType || doc.DocumentType || 'FINANCIAL_INVOICE',
                FilePath: doc.filePath || doc.FilePath || `claims/2026/${claimId}/doc-${idx + 1}.pdf`,
                MimeType: doc.mimeType || 'application/pdf',
                FileSize: doc.fileSize || 256000,
                FileHash: crypto.createHash('sha256').update(`${claimId}-${idx}-${Date.now()}`).digest('hex'),
                Source: 'customer',
                UploadedAt: new Date().toISOString(),
                VerificationStatus: 'VERIFIED'
            }))
            : [
                {
                    DocumentID: `DOC${String(nextIdx * 10 + 1).padStart(3, '0')}`,
                    ClaimID: claimId,
                    DocumentType: 'FINANCIAL_INVOICE',
                    FilePath: `claims/2026/${claimId}/invoice.pdf`,
                    MimeType: 'application/pdf',
                    FileSize: 245000,
                    FileHash: crypto.createHash('sha256').update(`${claimId}-inv`).digest('hex'),
                    Source: 'customer',
                    UploadedAt: new Date().toISOString(),
                    VerificationStatus: 'VERIFIED'
                },
                {
                    DocumentID: `DOC${String(nextIdx * 10 + 2).padStart(3, '0')}`,
                    ClaimID: claimId,
                    DocumentType: 'MEDICAL_PRESCRIPTION',
                    FilePath: `claims/2026/${claimId}/medical.pdf`,
                    MimeType: 'application/pdf',
                    FileSize: 310000,
                    FileHash: crypto.createHash('sha256').update(`${claimId}-med`).digest('hex'),
                    Source: 'customer',
                    UploadedAt: new Date().toISOString(),
                    VerificationStatus: 'VERIFIED'
                }
            ];

        const newClaimObj = {
            ClaimID: claimId,
            PolicyID: matchedPolicy.PolicyID,
            InsurerID: matchedInsurer.InsurerID,
            ClaimNumber: claimNumber,
            InsurerClaimRef: null,
            ClaimType: resolvedClaimType,
            ClaimDate: new Date().toISOString().slice(0, 10),
            IncidentDate: resolvedIncidentDate,
            ClaimAmount: resolvedClaimAmount,
            ApprovedAmount: 0,
            RejectedAmount: 0,
            ClaimStatus: 'Received',
            Description: resolvedDescription,
            ReceivedChannel: resolvedChannel,
            CreatedBy: resolvedCreatedBy,
            AssignedTo: resolvedAssignedTo,
            PolicyNumber: matchedPolicy.PolicyNumber,
            CustomerName: matchedPolicy.CustomerName,
            customer_id: matchedPolicy.customer_id,
            InsurerName: matchedInsurer.InsurerName,
            InsurerCode: matchedInsurer.InsurerCode,
            medicalRecord: {
                RecordID: recordId,
                ClaimID: claimId,
                ProviderID: matchedProvider.ProviderID,
                ProviderName: matchedProvider.ProviderName,
                DiagnosisCode: resolvedDiagnosisCode,
                DiagnosisDescription: resolvedDiagnosisDesc,
                AdmissionDate: resolvedAdmissionDate,
                DischargeDate: resolvedDischargeDate,
                TreatmentType: resolvedClaimType
            },
            expenses: demoExpenses,
            documents: demoDocs,
            history: [
                {
                    HistoryID: `HIS${String(nextIdx * 10 + 1).padStart(3, '0')}`,
                    ClaimID: claimId,
                    ActorType: 'Employee',
                    ActorID: resolvedCreatedBy,
                    OldStatus: null,
                    NewStatus: 'Received',
                    Note: 'Hồ sơ bồi thường mới được khởi tạo qua Affina Portal (Demo Mode)',
                    ChangedAt: new Date().toISOString()
                }
            ]
        };

        demoStore.claims.unshift(newClaimObj);

        return {
            isDemoMode: true,
            ...newClaimObj
        };
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Chuyển hồ sơ bồi thường đã qua tiền kiểm sang Doanh nghiệp bảo hiểm (ClaimSubmission)
 * Cập nhật trạng thái hồ sơ sang SubmittedToInsurer và ghi nhận ClaimHistory
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {Object} options Thông tin người thực hiện và ghi chú
 * @returns {Promise<Object>} Kết quả chuyển giao hồ sơ sang DNBH
 */
async function submitClaimToInsurer(claimId, options = {}) {
    const actorId = (options.actorId || options.employeeId || 'EMP003').trim();
    const noteInput = options.note || '';

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        const claimRes = await client.query(
            `SELECT c.*, ins.InsurerCode, ins.InsurerName, ins.ApiBaseUrl
             FROM Claim c
             JOIN Insurer ins ON c.InsurerID = ins.InsurerID
             WHERE c.ClaimID = $1 FOR UPDATE;`,
            [claimId]
        );

        if (claimRes.rows.length === 0) {
            throw new Error(`NOT_FOUND:Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
        }

        const claimRow = claimRes.rows[0];
        const oldStatus = claimRow.claimstatus || claimRow.ClaimStatus;
        const insurerId = (claimRow.insurerid || claimRow.InsurerID).trim();
        const insurerCode = claimRow.insurercode || 'INS';
        const insurerName = claimRow.insurername || 'Doanh nghiệp bảo hiểm';

        // Sinh mã tham chiếu từ DNBH và khóa chống trùng lặp IdempotencyKey
        const insurerClaimRef = `${insurerCode}-REF-${Date.now().toString().slice(-5)}`;
        const idempotencyKey = `IDEMP-${claimId}-${Date.now()}`;
        const payloadString = JSON.stringify({
            claimId,
            claimNumber: claimRow.claimnumber,
            claimAmount: claimRow.claimamount,
            timestamp: new Date().toISOString()
        });
        const payloadHash = crypto.createHash('sha256').update(payloadString).digest('hex');

        // 1. Tạo bản ghi trong ClaimSubmission
        const subRes = await client.query(
            `INSERT INTO ClaimSubmission (
                ClaimID, InsurerID, InsurerClaimRef, IdempotencyKey,
                RequestPayloadHash, AttemptNo, SubmissionStatus, SubmittedAt
            ) VALUES ($1, $2, $3, $4, $5, 1, 'Acknowledged', CURRENT_TIMESTAMP)
            RETURNING SubmissionID, SubmittedAt;`,
            [claimId, insurerId, insurerClaimRef, idempotencyKey, payloadHash]
        );
        const submissionId = subRes.rows[0]?.submissionid;

        // 2. Cập nhật trạng thái hồ sơ sang SubmittedToInsurer và lưu InsurerClaimRef
        const newStatus = 'SubmittedToInsurer';
        await client.query(
            `UPDATE Claim SET ClaimStatus = $1, InsurerClaimRef = $2 WHERE ClaimID = $3;`,
            [newStatus, insurerClaimRef, claimId]
        );

        // 3. Ghi lịch sử thay đổi trạng thái vào ClaimHistory
        const hisId = `HIS${Date.now().toString().slice(-3)}`;
        const historyNote = noteInput || `Đã đóng gói và chuyển hồ sơ sang ${insurerName} (Mã tham chiếu: ${insurerClaimRef})`;
        await client.query(
            `INSERT INTO ClaimHistory (
                HistoryID, ClaimID, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Employee', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, claimId, actorId, oldStatus, newStatus, historyNote]
        );

        // 4. Ghi nhật ký kỹ thuật vào IntegrationLog
        const correlationId = `CORR-${claimId}-${Date.now()}`;
        await client.query(
            `INSERT INTO IntegrationLog (
                CorrelationID, InsurerID, SubmissionID, Direction, Endpoint,
                HttpMethod, HttpStatus, RequestPayload, ResponsePayload, LatencyMs
            ) VALUES ($1, $2, $3, 'Outbound', $4, 'POST', 200, $5::jsonb, $6::jsonb, 145);`,
            [
                correlationId,
                insurerId,
                submissionId,
                claimRow.apibaseurl || 'https://gateway.insurer.vn/claims',
                payloadString,
                JSON.stringify({ status: 'ACKNOWLEDGED', insurerClaimRef })
            ]
        );

        await client.query('COMMIT');

        return {
            isDemoMode: false,
            claimId,
            oldStatus,
            newStatus,
            insurerClaimRef,
            submissionId,
            insurerName,
            submittedAt: subRes.rows[0]?.submittedat || new Date().toISOString(),
            message: `Hồ sơ ${claimId} đã được chuyển thành công sang ${insurerName} với mã tham chiếu ${insurerClaimRef}.`
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch gửi hồ sơ sang DNBH:', rbErr.message);
            }
        }

        if (error.message && error.message.startsWith('NOT_FOUND:')) {
            const notFoundErr = new Error(error.message.replace('NOT_FOUND:', ''));
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        console.warn('⚠️ Chuyển hồ sơ sang DNBH trên bộ nhớ tạm (Fallback Demo):', error.message);

        // Fallback cập nhật trên demoStore
        const claim = demoStore.claims.find(c => c.ClaimID === claimId);
        if (!claim) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const oldStatus = claim.ClaimStatus;
        const newStatus = 'SubmittedToInsurer';
        const insurerCode = claim.InsurerCode || 'INS';
        const insurerClaimRef = `${insurerCode}-REF-${Date.now().toString().slice(-5)}`;
        const submittedAt = new Date().toISOString();

        claim.ClaimStatus = newStatus;
        claim.InsurerClaimRef = insurerClaimRef;

        const submissionRecord = {
            SubmissionID: demoStore.submissions.length + 1,
            ClaimID: claimId,
            InsurerID: claim.InsurerID,
            InsurerClaimRef: insurerClaimRef,
            IdempotencyKey: `IDEMP-${claimId}-${Date.now()}`,
            SubmissionStatus: 'Acknowledged',
            SubmittedAt: submittedAt
        };
        demoStore.submissions.push(submissionRecord);

        claim.history.unshift({
            HistoryID: `HIS${Date.now().toString().slice(-3)}`,
            ClaimID: claimId,
            ActorType: 'Employee',
            ActorID: actorId,
            OldStatus: oldStatus,
            NewStatus: newStatus,
            Note: noteInput || `Đã đóng gói và chuyển hồ sơ sang ${claim.InsurerName} (Mã tham chiếu: ${insurerClaimRef})`,
            ChangedAt: submittedAt
        });

        return {
            isDemoMode: true,
            claimId,
            oldStatus,
            newStatus,
            insurerClaimRef,
            submissionId: submissionRecord.SubmissionID,
            insurerName: claim.InsurerName,
            submittedAt,
            claim,
            message: `Hồ sơ ${claim.ClaimNumber} đã được gửi sang ${claim.InsurerName} (Mã tham chiếu: ${insurerClaimRef}).`
        };
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Ghi nhận kết quả thẩm định / phản hồi từ Doanh nghiệp bảo hiểm (InsurerResponse)
 * Hỗ trợ các quyết định: APPROVED (Duyệt), REJECTED (Từ chối), NEED_MORE_INFO (Yêu cầu bổ sung)
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {Object} decisionData Thông tin phán quyết từ DNBH
 * @returns {Promise<Object>} Kết quả cập nhật phán quyết và trạng thái hồ sơ
 */
async function recordInsurerDecision(claimId, decisionData = {}) {
    const rawDecision = String(decisionData.decision || decisionData.Decision || 'APPROVED').trim().toUpperCase();
    const reason = decisionData.reason || decisionData.Reason || decisionData.note || '';
    const actorId = (decisionData.actorId || decisionData.employeeId || 'INSURER').trim();

    // Ánh xạ Decision sang trạng thái chuẩn của Claim
    let newStatus = 'Approved';
    let normalizedDecision = 'APPROVED';
    if (rawDecision === 'REJECTED' || rawDecision === 'REJECT') {
        newStatus = 'Rejected';
        normalizedDecision = 'REJECTED';
    } else if (rawDecision === 'NEED_MORE_INFO' || rawDecision === 'NEEDMOREINFO' || rawDecision === 'PENDING_DOCS') {
        newStatus = 'NeedMoreInfo';
        normalizedDecision = 'NEED_MORE_INFO';
    } else {
        newStatus = 'Approved';
        normalizedDecision = 'APPROVED';
    }

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // 1. Kiểm tra thông tin hồ sơ
        const claimRes = await client.query(
            `SELECT * FROM Claim WHERE ClaimID = $1 FOR UPDATE;`,
            [claimId]
        );
        if (claimRes.rows.length === 0) {
            throw new Error(`NOT_FOUND:Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
        }

        const claimRow = claimRes.rows[0];
        const oldStatus = claimRow.claimstatus || claimRow.ClaimStatus;
        const claimAmount = Number(claimRow.claimamount || claimRow.ClaimAmount || 0);
        const insurerId = (claimRow.insurerid || claimRow.InsurerID || 'INS001').trim();

        const approvedAmount = normalizedDecision === 'APPROVED'
            ? Number(decisionData.approvedAmount ?? decisionData.ApprovedAmount ?? claimAmount)
            : 0;
        const rejectedAmount = normalizedDecision === 'APPROVED'
            ? Math.max(0, claimAmount - approvedAmount)
            : (normalizedDecision === 'REJECTED' ? claimAmount : 0);

        // 2. Tìm SubmissionID gần nhất của hồ sơ, nếu chưa có thì khởi tạo tự động
        let subRes = await client.query(
            `SELECT SubmissionID FROM ClaimSubmission WHERE ClaimID = $1 ORDER BY SubmissionID DESC LIMIT 1;`,
            [claimId]
        );
        let submissionId = subRes.rows[0]?.submissionid;

        if (!submissionId) {
            const autoSub = await client.query(
                `INSERT INTO ClaimSubmission (
                    ClaimID, InsurerID, InsurerClaimRef, IdempotencyKey, SubmissionStatus, SubmittedAt, CallbackReceivedAt
                ) VALUES ($1, $2, $3, $4, 'Acknowledged', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING SubmissionID;`,
                [
                    claimId,
                    insurerId,
                    claimRow.insurerclaimref || `REF-${claimId}`,
                    `AUTO-IDEMP-${claimId}-${Date.now()}`
                ]
            );
            submissionId = autoSub.rows[0].submissionid;
        } else {
            await client.query(
                `UPDATE ClaimSubmission SET CallbackReceivedAt = CURRENT_TIMESTAMP, SubmissionStatus = 'Acknowledged' WHERE SubmissionID = $1;`,
                [submissionId]
            );
        }

        // 3. Ghi bản ghi vào bảng InsurerResponse
        const rawPayload = JSON.stringify({
            claimId,
            decision: normalizedDecision,
            approvedAmount,
            rejectedAmount,
            reason: reason || `Phản hồi thẩm định từ DNBH: ${normalizedDecision}`,
            receivedAt: new Date().toISOString()
        });

        const respRes = await client.query(
            `INSERT INTO InsurerResponse (
                SubmissionID, Decision, ApprovedAmount, RejectedAmount, Reason, ReceivedAt, RawPayload
            ) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, $6::jsonb)
            RETURNING ResponseID, ReceivedAt;`,
            [
                submissionId,
                normalizedDecision,
                approvedAmount,
                rejectedAmount,
                reason || `Quyết định bồi thường: ${normalizedDecision}`,
                rawPayload
            ]
        );

        // 4. Nếu DNBH yêu cầu bổ sung thông tin (NEED_MORE_INFO), tạo bản ghi InfoRequest
        if (normalizedDecision === 'NEED_MORE_INFO') {
            await client.query(
                `INSERT INTO InfoRequest (
                    ClaimID, SubmissionID, RequestContent, RequestedAt, DueDate, InfoRequestStatus
                ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP, CURRENT_DATE + INTERVAL '14 days', 'OPEN');`,
                [claimId, submissionId, reason || 'Doanh nghiệp bảo hiểm yêu cầu bổ sung chứng từ y tế / hóa đơn.']
            );
        }

        // 5. Cập nhật số tiền được duyệt trên bảng ClaimExpense
        if (normalizedDecision === 'APPROVED') {
            await client.query(
                `UPDATE ClaimExpense
                 SET EligibleAmount = RequestedAmount,
                     ApprovedAmount = RequestedAmount,
                     RejectedAmount = 0,
                     Reason = $1
                 WHERE ClaimID = $2;`,
                [reason || 'Được DNBH phê duyệt chi trả', claimId]
            );
        } else if (normalizedDecision === 'REJECTED') {
            await client.query(
                `UPDATE ClaimExpense
                 SET EligibleAmount = 0,
                     ApprovedAmount = 0,
                     RejectedAmount = RequestedAmount,
                     Reason = $1
                 WHERE ClaimID = $2;`,
                [reason || 'Bị DNBH từ chối bồi thường', claimId]
            );
        }

        // 6. Cập nhật trạng thái bảng Claim
        await client.query(
            `UPDATE Claim SET ClaimStatus = $1 WHERE ClaimID = $2;`,
            [newStatus, claimId]
        );

        // 7. Ghi lịch sử vào bảng ClaimHistory
        const hisId = `HIS${Date.now().toString().slice(-3)}`;
        const historyNote = reason
            ? `Phản hồi từ DNBH (${normalizedDecision}): ${reason}`
            : `Ghi nhận kết quả thẩm định từ DNBH: ${newStatus} (Số tiền duyệt: ${approvedAmount.toLocaleString('vi-VN')} đ)`;

        await client.query(
            `INSERT INTO ClaimHistory (
                HistoryID, ClaimID, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Insurer', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, claimId, insurerId, oldStatus, newStatus, historyNote]
        );

        await client.query('COMMIT');

        return {
            isDemoMode: false,
            claimId,
            decision: normalizedDecision,
            oldStatus,
            newStatus,
            approvedAmount,
            rejectedAmount,
            reason: reason || historyNote,
            responseId: respRes.rows[0]?.responseid,
            receivedAt: respRes.rows[0]?.receivedat || new Date().toISOString(),
            message: `Đã cập nhật phán quyết từ DNBH (${newStatus}) cho hồ sơ ${claimId}.`
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch ghi nhận phán quyết DNBH:', rbErr.message);
            }
        }

        if (error.message && error.message.startsWith('NOT_FOUND:')) {
            const notFoundErr = new Error(error.message.replace('NOT_FOUND:', ''));
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        console.warn('⚠️ Ghi nhận phản hồi DNBH trên bộ nhớ tạm (Fallback Demo):', error.message);

        // Fallback cập nhật trên demoStore
        const claim = demoStore.claims.find(c => c.ClaimID === claimId);
        if (!claim) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const oldStatus = claim.ClaimStatus;
        const claimAmount = Number(claim.ClaimAmount || 0);
        const approvedAmount = normalizedDecision === 'APPROVED'
            ? Number(decisionData.approvedAmount ?? decisionData.ApprovedAmount ?? claimAmount)
            : 0;
        const rejectedAmount = normalizedDecision === 'APPROVED'
            ? Math.max(0, claimAmount - approvedAmount)
            : (normalizedDecision === 'REJECTED' ? claimAmount : 0);

        claim.ClaimStatus = newStatus;
        claim.ApprovedAmount = approvedAmount;
        claim.RejectedAmount = rejectedAmount;

        if (Array.isArray(claim.expenses)) {
            const ratio = claimAmount > 0 ? approvedAmount / claimAmount : 1;
            for (const exp of claim.expenses) {
                const reqAmt = Number(exp.RequestedAmount || 0);
                if (normalizedDecision === 'APPROVED') {
                    exp.EligibleAmount = reqAmt;
                    exp.ApprovedAmount = Math.round(reqAmt * ratio);
                    exp.RejectedAmount = Math.max(0, reqAmt - exp.ApprovedAmount);
                    exp.Reason = reason || 'Được DNBH phê duyệt bồi thường';
                } else if (normalizedDecision === 'REJECTED') {
                    exp.EligibleAmount = 0;
                    exp.ApprovedAmount = 0;
                    exp.RejectedAmount = reqAmt;
                    exp.Reason = reason || 'Từ chối theo điều khoản hợp đồng';
                }
            }
        }

        const receivedAt = new Date().toISOString();
        const respRecord = {
            ResponseID: demoStore.insurerResponses.length + 1,
            SubmissionID: demoStore.submissions.length,
            ClaimID: claimId,
            Decision: normalizedDecision,
            ApprovedAmount: approvedAmount,
            RejectedAmount: rejectedAmount,
            Reason: reason || `Phán quyết từ DNBH: ${normalizedDecision}`,
            ReceivedAt: receivedAt
        };
        demoStore.insurerResponses.push(respRecord);

        const historyNote = reason
            ? `Phản hồi từ DNBH (${normalizedDecision}): ${reason}`
            : `Ghi nhận kết quả thẩm định từ DNBH: ${newStatus} (Số tiền duyệt: ${approvedAmount.toLocaleString('vi-VN')} đ)`;

        claim.history.unshift({
            HistoryID: `HIS${Date.now().toString().slice(-3)}`,
            ClaimID: claimId,
            ActorType: 'Insurer',
            ActorID: claim.InsurerID || actorId,
            OldStatus: oldStatus,
            NewStatus: newStatus,
            Note: historyNote,
            ChangedAt: receivedAt
        });

        return {
            isDemoMode: true,
            claimId,
            decision: normalizedDecision,
            oldStatus,
            newStatus,
            approvedAmount,
            rejectedAmount,
            reason: reason || historyNote,
            responseId: respRecord.ResponseID,
            receivedAt,
            claim,
            message: `Đã ghi nhận phán quyết (${newStatus}) từ ${claim.InsurerName} cho hồ sơ ${claim.ClaimNumber}.`
        };
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Lấy chi tiết một hồ sơ bồi thường hoặc chạy tiền kiểm trên dữ liệu Demo khi không có PostgreSQL
 * @param {string} claimId Mã hồ sơ bồi thường
 * @returns {Promise<Object|null>} Thông tin chi tiết đầy đủ của hồ sơ
 */
async function getPortalClaimById(claimId) {
    try {
        const claimService = require('./claimService');
        const dbDetails = await claimService.getClaimDetails(claimId);
        if (dbDetails) {
            dbDetails.claim.ClaimStatus = normalizeClaimStatus(dbDetails.claim.ClaimStatus);
            return dbDetails;
        }
    } catch (error) {
        console.warn(`⚠️ Không thể lấy chi tiết hồ sơ ${claimId} từ PostgreSQL, tìm trong Demo Store:`, error.message);
    }

    const demoClaim = demoStore.claims.find(c => c.ClaimID === claimId || c.ClaimNumber === claimId);
    if (!demoClaim) return null;

    const policy = demoStore.policies.find(p => p.PolicyID === demoClaim.PolicyID) || demoStore.policies[0];
    const customer = demoStore.customers.find(cu => cu.customer_id === demoClaim.customer_id) || demoStore.customers[0];
    const insurer = demoStore.insurers.find(ins => ins.InsurerID === demoClaim.InsurerID) || demoStore.insurers[0];

    const compositeData = {
        claim: {
            ClaimID: demoClaim.ClaimID,
            ClaimNumber: demoClaim.ClaimNumber,
            ClaimType: demoClaim.ClaimType,
            ClaimDate: demoClaim.ClaimDate,
            IncidentDate: demoClaim.IncidentDate,
            ClaimAmount: demoClaim.ClaimAmount,
            ApprovedAmount: demoClaim.ApprovedAmount || 0,
            RejectedAmount: demoClaim.RejectedAmount || 0,
            ClaimStatus: normalizeClaimStatus(demoClaim.ClaimStatus),
            Description: demoClaim.Description,
            ReceivedChannel: demoClaim.ReceivedChannel,
            CreatedBy: demoClaim.CreatedBy,
            AssignedTo: demoClaim.AssignedTo,
            InsurerClaimRef: demoClaim.InsurerClaimRef
        },
        policy,
        customer,
        insurer,
        medicalRecord: demoClaim.medicalRecord,
        expenses: demoClaim.expenses || [],
        documents: demoClaim.documents || [],
        history: demoClaim.history || []
    };

    compositeData.validationResult = validateClaimBeforeDispatch(compositeData);
    return compositeData;
}

/**
 * Thực hiện tiền kiểm (Pre-validation) cho hồ sơ và cập nhật trạng thái sang PreValidationOk hoặc NeedMoreInfo
 * Hỗ trợ cả PostgreSQL lẫn chế độ Demo
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {string} actorId Mã nhân viên thực hiện
 * @returns {Promise<Object>} Kết quả tiền kiểm và trạng thái mới
 */
async function validatePortalClaim(claimId, actorId = 'EMP003') {
    try {
        const claimService = require('./claimService');
        const res = await claimService.validateAndUpdateClaimStatus(claimId, actorId);
        const mappedStatus = res.validationResult.isValid ? 'PreValidationOk' : 'NeedMoreInfo';
        try {
            await db.query(`UPDATE Claim SET ClaimStatus = $1 WHERE ClaimID = $2;`, [mappedStatus, claimId]);
        } catch (updateErr) {
            console.warn('Cập nhật tên trạng thái chuẩn sau tiền kiểm:', updateErr.message);
        }
        return {
            ...res,
            newStatus: mappedStatus
        };
    } catch (error) {
        console.warn(`⚠️ Chạy Pre-validation trên bộ nhớ tạm (Fallback Demo) cho hồ sơ ${claimId}:`, error.message);
        const demoClaim = demoStore.claims.find(c => c.ClaimID === claimId || c.ClaimNumber === claimId);
        if (!demoClaim) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const fullData = await getPortalClaimById(demoClaim.ClaimID);
        const validationResult = validateClaimBeforeDispatch(fullData);
        const oldStatus = demoClaim.ClaimStatus;
        const newStatus = validationResult.isValid ? 'PreValidationOk' : 'NeedMoreInfo';

        demoClaim.ClaimStatus = newStatus;
        demoClaim.history.unshift({
            HistoryID: `HIS${Date.now().toString().slice(-3)}`,
            ClaimID: demoClaim.ClaimID,
            ActorType: 'System',
            ActorID: actorId,
            OldStatus: oldStatus,
            NewStatus: newStatus,
            Note: validationResult.isValid
                ? 'Hồ sơ đã vượt qua tiền kiểm tra sơ bộ (PreValidationOk), sẵn sàng đóng gói gửi DNBH.'
                : `Hồ sơ cần bổ sung chứng từ (NeedMoreInfo): ${validationResult.errors.join('; ')}`,
            ChangedAt: new Date().toISOString()
        });

        return {
            isDemoMode: true,
            claimId: demoClaim.ClaimID,
            oldStatus,
            newStatus,
            validationResult
        };
    }
}

/**
 * Lấy toàn bộ dữ liệu mẫu tổng hợp (claims, providers, insurers, policies, customers, dashboard)
 * Dùng khi chạy chế độ Demo không có PostgreSQL
 * @returns {Promise<Object>} Dữ liệu tổng hợp cho Portal
 */
async function getDemoData() {
    try {
        const dashboard = buildDemoDashboardData();
        return {
            isDemoMode: true,
            dashboard,
            claims: demoStore.claims.map(c => ({
                ...c,
                ClaimStatus: normalizeClaimStatus(c.ClaimStatus)
            })),
            providers: demoStore.providers,
            insurers: demoStore.insurers,
            policies: demoStore.policies,
            customers: demoStore.customers,
            submissions: demoStore.submissions,
            insurerResponses: demoStore.insurerResponses
        };
    } catch (error) {
        console.error('Lỗi khi tổng hợp dữ liệu mẫu Demo:', error.message);
        throw error;
    }
}

module.exports = {
    demoStore,
    normalizeClaimStatus,
    getDashboardStats,
    createClaim,
    submitClaimToInsurer,
    recordInsurerDecision,
    getPortalClaimById,
    validatePortalClaim,
    getDemoData
};
