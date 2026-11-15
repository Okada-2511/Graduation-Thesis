/**
 * @file api.js
 * @description Lớp giao tiếp API phía Client (PortalAPI) cho Hệ thống Trung gian Bồi thường Bảo hiểm (Affina Reimbursement Portal).
 *              Bao bọc toàn bộ các lời gọi HTTP (fetch) và LocalStorage trong khối try-catch an toàn,
 *              đồng thời tích hợp kho dữ liệu Demo dự phòng (Client-side Fallback) khi máy chủ hoặc PostgreSQL chưa sẵn sàng.
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

(function (window) {
    'use strict';

    // Khóa lưu trữ phiên đăng nhập trong LocalStorage
    const STORAGE_KEYS = {
        TOKEN: 'affina_portal_token',
        USER: 'affina_portal_user',
        DEMO_MODE: 'affina_portal_demo_mode'
    };

    // ============================================================================
    // 1. KHO DỮ LIỆU DEMO DỰ PHÒNG PHÍA CLIENT (CLIENT-SIDE FALLBACK STORE)
    // ============================================================================
    const DEMO_STORE = {
        roles: [
            {
                RoleID: 'ROL001',
                role_id: 'ROL001',
                RoleName: 'Quản trị viên',
                RoleDescription: 'Quản trị hệ thống, tài khoản, phân quyền và backup',
                RoleStatus: 'ACTIVE'
            },
            {
                RoleID: 'ROL002',
                role_id: 'ROL002',
                RoleName: 'Nhân viên',
                RoleDescription: 'Quản lý cơ sở y tế, đơn vị bảo hiểm và hợp đồng',
                RoleStatus: 'ACTIVE'
            },
            {
                RoleID: 'ROL003',
                role_id: 'ROL003',
                RoleName: 'Nhân viên thẩm định sơ bộ',
                RoleDescription: 'Tiếp nhận, thẩm tra sơ bộ và xử lý hồ sơ bồi thường',
                RoleStatus: 'ACTIVE'
            }
        ],

        accounts: [
            {
                AccountID: 'ACC001',
                account_id: 'ACC001',
                Username: 'admin',
                Email: 'admin@affina.com.vn',
                RoleID: 'ROL001',
                RoleName: 'Quản trị viên',
                EmployeeID: 'EMP001',
                customer_id: null,
                FullName: 'Phan Hồng Phúc',
                Department: 'IT & Security',
                AccountType: 'EMPLOYEE',
                AccountStatus: 'ACTIVE',
                CreatedAt: '2026-01-01T08:00:00+07:00',
                LastLogin: '2026-03-15T08:30:00+07:00'
            },
            {
                AccountID: 'ACC002',
                account_id: 'ACC002',
                Username: 'catalog',
                Email: 'catalog@affina.com.vn',
                RoleID: 'ROL002',
                RoleName: 'Nhân viên',
                EmployeeID: 'EMP002',
                customer_id: null,
                FullName: 'Phan Thị Minh',
                Department: 'Operations',
                AccountType: 'EMPLOYEE',
                AccountStatus: 'ACTIVE',
                CreatedAt: '2026-01-02T08:00:00+07:00',
                LastLogin: '2026-03-14T16:20:00+07:00'
            },
            {
                AccountID: 'ACC003',
                account_id: 'ACC003',
                Username: 'claims',
                Email: 'claims@affina.com.vn',
                RoleID: 'ROL003',
                RoleName: 'Nhân viên thẩm định sơ bộ',
                EmployeeID: 'EMP003',
                customer_id: null,
                FullName: 'Okada',
                Department: 'Claims Assessment',
                AccountType: 'EMPLOYEE',
                AccountStatus: 'ACTIVE',
                CreatedAt: '2026-01-03T08:00:00+07:00',
                LastLogin: '2026-03-15T09:10:00+07:00'
            },
            {
                AccountID: 'ACC004',
                account_id: 'ACC004',
                Username: 'an.nguyen',
                Email: 'an.nguyen@email.com',
                RoleID: 'ROL003',
                RoleName: 'Khách hàng (Người được bảo hiểm)',
                EmployeeID: null,
                customer_id: 'CUS001',
                FullName: 'Nguyễn Văn An',
                Department: 'Khách hàng cá nhân',
                AccountType: 'CUSTOMER',
                AccountStatus: 'ACTIVE',
                CreatedAt: '2026-01-10T08:30:00+07:00',
                LastLogin: '2026-03-12T14:00:00+07:00'
            },
            {
                AccountID: 'ACC005',
                account_id: 'ACC005',
                Username: 'bich.pham',
                Email: 'bich.pham@email.com',
                RoleID: 'ROL003',
                RoleName: 'Khách hàng (Người được bảo hiểm)',
                EmployeeID: null,
                customer_id: 'CUS002',
                FullName: 'Phạm Thị Bích',
                Department: 'Khách hàng cá nhân',
                AccountType: 'CUSTOMER',
                AccountStatus: 'ACTIVE',
                CreatedAt: '2026-02-01T09:15:00+07:00',
                LastLogin: '2026-03-11T10:45:00+07:00'
            }
        ],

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
                ProviderType: 'Bệnh viện Đa khoa Tuyến 1',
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
                ConsentAt: '2026-01-10T08:30:00+07:00',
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
                ConsentAt: '2026-02-01T09:15:00+07:00',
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
                PolicyNumber: 'AFF-BV-2026-001',
                InsurerPolicyNumber: 'BV-HEALTH-99881',
                CustomerName: 'Nguyễn Văn An',
                IdentityNumber: '079088001234',
                InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
                StartDate: '2026-01-01',
                EndDate: '2026-12-31',
                PolicyStatus: 'EFFECTIVE',
                CreatedAt: '2026-01-01T00:00:00+07:00',
                LastSyncedAt: '2026-03-01T00:00:00+07:00'
            },
            {
                PolicyID: 'POL002',
                policy_id: 'POL002',
                InsurerID: 'INS002',
                insurer_id: 'INS002',
                customer_id: 'CUS002',
                PolicyNumber: 'AFF-PVI-2026-002',
                InsurerPolicyNumber: 'PVI-CARE-77665',
                CustomerName: 'Phạm Thị Bích',
                IdentityNumber: '079195005678',
                InsurerName: 'Tổng Công ty Bảo hiểm PVI',
                StartDate: '2026-02-01',
                EndDate: '2027-01-31',
                PolicyStatus: 'EFFECTIVE',
                CreatedAt: '2026-02-01T00:00:00+07:00',
                LastSyncedAt: '2026-03-01T00:00:00+07:00'
            }
        ],

        claims: [
            {
                ClaimID: 'CLM001',
                ClaimNumber: 'CLM-20260310-0001',
                PolicyID: 'POL001',
                PolicyNumber: 'AFF-BV-2026-001',
                InsurerID: 'INS001',
                InsurerCode: 'BAOVIET',
                InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
                customer_id: 'CUS001',
                CustomerName: 'Nguyễn Văn An',
                ClaimType: 'OUTPATIENT',
                ClaimDate: '2026-03-10',
                IncidentDate: '2026-03-08',
                ClaimAmount: 2500000,
                ApprovedAmount: null,
                ClaimStatus: 'Received',
                InsurerClaimRef: null,
                Description: 'Khám điều trị viêm dạ dày cấp tính',
                ReceivedChannel: 'WEB_PORTAL',
                CreatedBy: 'EMP003',
                AssignedTo: 'EMP003',
                medicalRecord: {
                    RecordID: 'MED001',
                    ProviderID: 'HCP001',
                    ProviderName: 'Bệnh viện Chợ Rẫy',
                    DiagnosisCode: 'K29.7',
                    DiagnosisDescription: 'Viêm dạ dày, không xác định (K29.7 theo ICD-10)',
                    AdmissionDate: '2026-03-08',
                    DischargeDate: '2026-03-08',
                    TreatmentType: 'OUTPATIENT'
                },
                expenses: [
                    {
                        ExpenseID: 'EXP001',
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
                        DocumentType: 'FINANCIAL_INVOICE',
                        FilePath: 'claims/2026/03/CLM001/invoice-e01.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 245820,
                        FileHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-10T10:15:00+07:00'
                    },
                    {
                        DocumentID: 'DOC002',
                        DocumentType: 'MEDICAL_PRESCRIPTION',
                        FilePath: 'claims/2026/03/CLM001/prescription-01.jpg',
                        MimeType: 'image/jpeg',
                        FileSize: 1048576,
                        FileHash: 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-10T10:16:30+07:00'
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
                        ChangedAt: '2026-03-10T10:17:00+07:00'
                    }
                ]
            },
            {
                ClaimID: 'CLM002',
                ClaimNumber: 'CLM-20260312-0002',
                PolicyID: 'POL002',
                PolicyNumber: 'AFF-PVI-2026-002',
                InsurerID: 'INS002',
                InsurerCode: 'PVI',
                InsurerName: 'Tổng Công ty Bảo hiểm PVI',
                customer_id: 'CUS002',
                CustomerName: 'Phạm Thị Bích',
                ClaimType: 'OUTPATIENT',
                ClaimDate: '2026-03-12',
                IncidentDate: '2026-03-11',
                ClaimAmount: 1850000,
                ApprovedAmount: null,
                ClaimStatus: 'PreValidationOk',
                InsurerClaimRef: null,
                Description: 'Khám viêm đường hô hấp trên và xét nghiệm máu',
                ReceivedChannel: 'WEB_PORTAL',
                CreatedBy: 'EMP003',
                AssignedTo: 'EMP003',
                medicalRecord: {
                    RecordID: 'MED002',
                    ProviderID: 'HCP002',
                    ProviderName: 'Phòng khám Đa khoa Quốc tế Sài Gòn',
                    DiagnosisCode: 'J06.9',
                    DiagnosisDescription: 'Nhiễm trùng đường hô hấp trên cấp tính (J06.9)',
                    AdmissionDate: '2026-03-11',
                    DischargeDate: '2026-03-11',
                    TreatmentType: 'OUTPATIENT'
                },
                expenses: [
                    {
                        ExpenseID: 'EXP003',
                        ExpenseType: 'Khám nội tổng quát & Xét nghiệm công thức máu',
                        BenefitCode: 'OUT_EXAM',
                        RequestedAmount: 950000,
                        EligibleAmount: 950000,
                        ApprovedAmount: null,
                        RejectedAmount: null,
                        Reason: null
                    },
                    {
                        ExpenseID: 'EXP004',
                        ExpenseType: 'Thuốc điều trị kháng viêm theo đơn',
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
                        DocumentType: 'FINANCIAL_INVOICE',
                        FilePath: 'claims/2026/03/CLM002/vat-invoice.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 312400,
                        FileHash: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-12T09:20:00+07:00'
                    },
                    {
                        DocumentID: 'DOC004',
                        DocumentType: 'MEDICAL_PRESCRIPTION',
                        FilePath: 'claims/2026/03/CLM002/medical-report.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 518200,
                        FileHash: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-12T09:22:00+07:00'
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
                        ChangedAt: '2026-03-12T09:30:00+07:00'
                    }
                ]
            },
            {
                ClaimID: 'CLM003',
                ClaimNumber: 'CLM-20260305-0003',
                PolicyID: 'POL001',
                PolicyNumber: 'AFF-BV-2026-001',
                InsurerID: 'INS001',
                InsurerCode: 'BAOVIET',
                InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
                customer_id: 'CUS001',
                CustomerName: 'Nguyễn Văn An',
                ClaimType: 'INPATIENT',
                ClaimDate: '2026-03-05',
                IncidentDate: '2026-03-01',
                ClaimAmount: 14500000,
                ApprovedAmount: 13800000,
                ClaimStatus: 'Approved',
                InsurerClaimRef: 'BV-CLM-2026-8821',
                Description: 'Điều trị nội trú sốt xuất huyết Dengue',
                ReceivedChannel: 'WEB_PORTAL',
                CreatedBy: 'EMP003',
                AssignedTo: 'EMP003',
                medicalRecord: {
                    RecordID: 'MED003',
                    ProviderID: 'HCP001',
                    ProviderName: 'Bệnh viện Chợ Rẫy',
                    DiagnosisCode: 'A97.0',
                    DiagnosisDescription: 'Sốt xuất huyết Dengue không có dấu hiệu cảnh báo (A97.0)',
                    AdmissionDate: '2026-03-01',
                    DischargeDate: '2026-03-04',
                    TreatmentType: 'INPATIENT'
                },
                expenses: [
                    {
                        ExpenseID: 'EXP005',
                        ExpenseType: 'Tiền giường nội trú & Chăm sóc điều dưỡng (3 ngày)',
                        BenefitCode: 'IN_BED',
                        RequestedAmount: 6000000,
                        EligibleAmount: 6000000,
                        ApprovedAmount: 6000000,
                        RejectedAmount: 0,
                        Reason: null
                    },
                    {
                        ExpenseID: 'EXP006',
                        ExpenseType: 'Xét nghiệm huyết học, dịch truyền & thuốc điều trị',
                        BenefitCode: 'IN_MED',
                        RequestedAmount: 8500000,
                        EligibleAmount: 7800000,
                        ApprovedAmount: 7800000,
                        RejectedAmount: 700000,
                        Reason: 'Khấu trừ vật tư tiêu hao ngoài danh mục bảo hiểm'
                    }
                ],
                documents: [
                    {
                        DocumentID: 'DOC005',
                        DocumentType: 'FINANCIAL_INVOICE',
                        FilePath: 'claims/2026/03/CLM003/invoice-inpatient.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 642000,
                        FileHash: '7902699be42c8a8e46fbbb4501726517e86b22c56a189f7625a6da49081b2451',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-05T11:00:00+07:00'
                    },
                    {
                        DocumentID: 'DOC006',
                        DocumentType: 'DISCHARGE_PAPER',
                        FilePath: 'claims/2026/03/CLM003/discharge-summary.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 489000,
                        FileHash: '2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-05T11:02:00+07:00'
                    }
                ],
                history: [
                    {
                        HistoryID: 'HIS003',
                        ClaimID: 'CLM003',
                        ActorType: 'Insurer',
                        ActorID: 'BAOVIET',
                        OldStatus: 'SubmittedToInsurer',
                        NewStatus: 'Approved',
                        Note: 'Bảo Việt phê duyệt bồi thường 13.800.000 VNĐ (Mã tham chiếu: BV-CLM-2026-8821).',
                        ChangedAt: '2026-03-07T15:30:00+07:00'
                    }
                ]
            },
            {
                ClaimID: 'CLM004',
                ClaimNumber: 'CLM-20260313-0004',
                PolicyID: 'POL002',
                PolicyNumber: 'AFF-PVI-2026-002',
                InsurerID: 'INS002',
                InsurerCode: 'PVI',
                InsurerName: 'Tổng Công ty Bảo hiểm PVI',
                customer_id: 'CUS002',
                CustomerName: 'Phạm Thị Bích',
                ClaimType: 'OUTPATIENT',
                ClaimDate: '2026-03-13',
                IncidentDate: '2026-03-12',
                ClaimAmount: 1200000,
                ApprovedAmount: null,
                ClaimStatus: 'NeedMoreInfo',
                InsurerClaimRef: null,
                Description: 'Khám chuyên khoa mắt và đo khúc xạ',
                ReceivedChannel: 'WEB_PORTAL',
                CreatedBy: 'EMP003',
                AssignedTo: 'EMP003',
                medicalRecord: {
                    RecordID: 'MED004',
                    ProviderID: 'HCP002',
                    ProviderName: 'Phòng khám Đa khoa Quốc tế Sài Gòn',
                    DiagnosisCode: 'H10.9',
                    DiagnosisDescription: 'Viêm kết mạc cấp tính không xác định (H10.9)',
                    AdmissionDate: '2026-03-12',
                    DischargeDate: '2026-03-12',
                    TreatmentType: 'OUTPATIENT'
                },
                expenses: [
                    {
                        ExpenseID: 'EXP007',
                        ExpenseType: 'Phí khám chuyên khoa mắt & thuốc nhỏ mắt',
                        BenefitCode: 'OUT_EXAM',
                        RequestedAmount: 1200000,
                        EligibleAmount: 1200000,
                        ApprovedAmount: null,
                        RejectedAmount: null,
                        Reason: null
                    }
                ],
                documents: [
                    {
                        DocumentID: 'DOC007',
                        DocumentType: 'MEDICAL_PRESCRIPTION',
                        FilePath: 'claims/2026/03/CLM004/prescription-eye.jpg',
                        MimeType: 'image/jpeg',
                        FileSize: 410000,
                        FileHash: '19581e27de7ced00ff1ce50b2047e7a567c76b1cbaebabe5ef03f7c3017bb5b7',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-13T14:10:00+07:00'
                    }
                ],
                history: [
                    {
                        HistoryID: 'HIS004',
                        ClaimID: 'CLM004',
                        ActorType: 'System',
                        ActorID: 'EMP003',
                        OldStatus: 'Received',
                        NewStatus: 'NeedMoreInfo',
                        Note: 'Hồ sơ cần bổ sung: Thiếu hóa đơn tài chính / hóa đơn điện tử hợp lệ.',
                        ChangedAt: '2026-03-13T14:20:00+07:00'
                    }
                ]
            },
            {
                ClaimID: 'CLM005',
                ClaimNumber: 'CLM-20260314-0005',
                PolicyID: 'POL001',
                PolicyNumber: 'AFF-BV-2026-001',
                InsurerID: 'INS001',
                InsurerCode: 'BAOVIET',
                InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
                customer_id: 'CUS001',
                CustomerName: 'Nguyễn Văn An',
                ClaimType: 'OUTPATIENT',
                ClaimDate: '2026-03-14',
                IncidentDate: '2026-03-13',
                ClaimAmount: 3200000,
                ApprovedAmount: null,
                ClaimStatus: 'SubmittedToInsurer',
                InsurerClaimRef: 'BV-SUB-2026-9910',
                Description: 'Khám nội soi tai mũi họng và điều trị viêm xoang cấp',
                ReceivedChannel: 'WEB_PORTAL',
                CreatedBy: 'EMP003',
                AssignedTo: 'EMP003',
                medicalRecord: {
                    RecordID: 'MED005',
                    ProviderID: 'HCP001',
                    ProviderName: 'Bệnh viện Chợ Rẫy',
                    DiagnosisCode: 'J01.9',
                    DiagnosisDescription: 'Viêm xoang cấp tính, không đặc hiệu (J01.9)',
                    AdmissionDate: '2026-03-13',
                    DischargeDate: '2026-03-13',
                    TreatmentType: 'OUTPATIENT'
                },
                expenses: [
                    {
                        ExpenseID: 'EXP008',
                        ExpenseType: 'Nội soi Tai Mũi Họng & Khám chuyên khoa',
                        BenefitCode: 'OUT_EXAM',
                        RequestedAmount: 1400000,
                        EligibleAmount: 1400000,
                        ApprovedAmount: null,
                        RejectedAmount: null,
                        Reason: null
                    },
                    {
                        ExpenseID: 'EXP009',
                        ExpenseType: 'Thuốc kháng sinh & dung dịch xịt xoang theo toa',
                        BenefitCode: 'OUT_DRUG',
                        RequestedAmount: 1800000,
                        EligibleAmount: 1800000,
                        ApprovedAmount: null,
                        RejectedAmount: null,
                        Reason: null
                    }
                ],
                documents: [
                    {
                        DocumentID: 'DOC008',
                        DocumentType: 'FINANCIAL_INVOICE',
                        FilePath: 'claims/2026/03/CLM005/invoice-ent.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 298000,
                        FileHash: '4a44dc15364204a80fe80e9039455cc1608281820fe2b24f1e5233ade6af1dd5',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-14T08:40:00+07:00'
                    },
                    {
                        DocumentID: 'DOC009',
                        DocumentType: 'MEDICAL_PRESCRIPTION',
                        FilePath: 'claims/2026/03/CLM005/prescription-ent.pdf',
                        MimeType: 'application/pdf',
                        FileSize: 356000,
                        FileHash: '6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b',
                        VerificationStatus: 'VERIFIED',
                        UploadedAt: '2026-03-14T08:42:00+07:00'
                    }
                ],
                history: [
                    {
                        HistoryID: 'HIS005',
                        ClaimID: 'CLM005',
                        ActorType: 'Employee',
                        ActorID: 'EMP003',
                        OldStatus: 'PreValidationOk',
                        NewStatus: 'SubmittedToInsurer',
                        Note: 'Đã đóng gói hồ sơ và chuyển sang cổng API Bảo Việt (Mã: BV-SUB-2026-9910).',
                        ChangedAt: '2026-03-14T10:00:00+07:00'
                    }
                ]
            }
        ]
    };

    // ============================================================================
    // 2. CÁC HÀM TIỆN ÍCH CHUẨN HÓA DỮ LIỆU & LOCAL STORAGE AN TOÀN
    // ============================================================================

    /**
     * Đọc dữ liệu từ LocalStorage có bọc try-catch an toàn
     * @param {string} key Khóa cần đọc
     * @param {*} defaultValue Giá trị mặc định nếu không tìm thấy hoặc lỗi
     * @returns {*}
     */
    function safeGetStorage(key, defaultValue = null) {
        try {
            const raw = window.localStorage.getItem(key);
            if (!raw) return defaultValue;
            return JSON.parse(raw);
        } catch (error) {
            console.warn(`[PortalAPI] Không thể đọc LocalStorage (${key}):`, error.message);
            return defaultValue;
        }
    }

    /**
     * Ghi dữ liệu vào LocalStorage có bọc try-catch an toàn
     * @param {string} key Khóa cần lưu
     * @param {*} value Giá trị cần lưu
     */
    function safeSetStorage(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            console.warn(`[PortalAPI] Không thể ghi LocalStorage (${key}):`, error.message);
        }
    }

    /**
     * Xóa khóa khỏi LocalStorage có bọc try-catch an toàn
     * @param {string} key Khóa cần xóa
     */
    function safeRemoveStorage(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (error) {
            console.warn(`[PortalAPI] Không thể xóa LocalStorage (${key}):`, error.message);
        }
    }

    /**
     * Chuẩn hóa trạng thái hồ sơ giữa các tên gọi tương đương trong hệ thống
     * (PreValidationOk <-> Ready to Submit, NeedMoreInfo <-> Pending Docs)
     * @param {string} status Trạng thái gốc
     * @returns {string}
     */
    function normalizeClaimStatus(status) {
        if (!status) return 'Received';
        const map = {
            'Ready to Submit': 'PreValidationOk',
            'Pending Docs': 'NeedMoreInfo',
            'APPROVED': 'Approved',
            'REJECTED': 'Rejected',
            'NEED_MORE_INFO': 'NeedMoreInfo',
            'SUBMITTED_TO_INSURER': 'SubmittedToInsurer'
        };
        return map[status] || status;
    }

    /**
     * Đồng bộ hóa các thuộc tính của một đối tượng (hỗ trợ cả lowercase từ PostgreSQL và PascalCase/camelCase)
     * @param {Object} item Đối tượng dữ liệu thô
     * @returns {Object} Đối tượng đã được bổ sung đầy đủ bí danh trường
     */
    function normalizeRecord(item) {
        if (!item || typeof item !== 'object') return item;
        const copy = { ...item };

        // Ánh xạ các trường phổ biến giữa PostgreSQL lowercase, snake_case, camelCase và PascalCase
        const fieldPairs = [
            ['ClaimID', 'claimid', 'claim_id', 'claimId'],
            ['ClaimNumber', 'claimnumber', 'claim_number', 'claimNumber'],
            ['ClaimType', 'claimtype', 'claim_type', 'claimType'],
            ['ClaimDate', 'claimdate', 'claim_date', 'claimDate'],
            ['IncidentDate', 'incidentdate', 'incident_date', 'incidentDate'],
            ['ClaimAmount', 'claimamount', 'claim_amount', 'claimAmount'],
            ['ApprovedAmount', 'approvedamount', 'approved_amount', 'approvedAmount'],
            ['ClaimStatus', 'claimstatus', 'claim_status', 'claimStatus'],
            ['InsurerClaimRef', 'insurerclaimref', 'insurer_claim_ref', 'insurerClaimRef'],
            ['Description', 'description'],
            ['ReceivedChannel', 'receivedchannel', 'received_channel', 'receivedChannel'],
            ['PolicyID', 'policyid', 'policy_id', 'policyId'],
            ['PolicyNumber', 'policynumber', 'policy_number', 'policyNumber'],
            ['InsurerPolicyNumber', 'insurerpolicynumber', 'insurer_policy_number', 'insurerPolicyNumber'],
            ['PolicyStatus', 'policystatus', 'policy_status', 'policyStatus'],
            ['StartDate', 'startdate', 'start_date', 'startDate'],
            ['EndDate', 'enddate', 'end_date', 'endDate'],
            ['CustomerName', 'customername', 'customer_name', 'customerName'],
            ['FullName', 'fullname', 'full_name', 'fullName'],
            ['IdentityNumber', 'identitynumber', 'identity_number', 'identityNumber'],
            ['InsurerID', 'insurerid', 'insurer_id', 'insurerId'],
            ['InsurerCode', 'insurercode', 'insurer_code', 'insurerCode'],
            ['InsurerName', 'insurername', 'insurer_name', 'insurerName'],
            ['ApiBaseUrl', 'apibaseurl', 'api_base_url', 'apiBaseUrl'],
            ['ApiVersion', 'apiversion', 'api_version', 'apiVersion'],
            ['AuthType', 'authtype', 'auth_type', 'authType'],
            ['ContactEmail', 'contactemail', 'contact_email', 'contactEmail'],
            ['InsurerStatus', 'insurerstatus', 'insurer_status', 'insurerStatus'],
            ['ProviderID', 'providerid', 'provider_id', 'providerId'],
            ['ProviderName', 'providername', 'provider_name', 'providerName'],
            ['ProviderType', 'providertype', 'provider_type', 'providerType'],
            ['Address', 'address'],
            ['Phone', 'phone'],
            ['IsCashlessNetwork', 'iscashlessnetwork', 'is_cashless_network', 'isCashlessNetwork'],
            ['ProviderStatus', 'providerstatus', 'provider_status', 'providerStatus'],
            ['AccountID', 'accountid', 'account_id', 'accountId'],
            ['Username', 'username'],
            ['Email', 'email'],
            ['RoleID', 'roleid', 'role_id', 'roleId'],
            ['RoleName', 'rolename', 'role_name', 'roleName'],
            ['RoleDescription', 'roledescription', 'role_description', 'roleDescription'],
            ['EmployeeID', 'employeeid', 'employee_id', 'employeeId'],
            ['customer_id', 'customerid', 'CustomerID', 'customerId'],
            ['AccountStatus', 'accountstatus', 'account_status', 'accountStatus'],
            ['CreatedAt', 'createdat', 'created_at', 'createdAt'],
            ['LastLogin', 'lastlogin', 'last_login', 'lastLogin'],
            ['DocumentID', 'documentid', 'document_id', 'documentId'],
            ['DocumentType', 'documenttype', 'document_type', 'documentType'],
            ['FilePath', 'filepath', 'file_path', 'filePath'],
            ['FileSize', 'filesize', 'file_size', 'fileSize'],
            ['FileHash', 'filehash', 'file_hash', 'fileHash'],
            ['VerificationStatus', 'verificationstatus', 'verification_status', 'verificationStatus'],
            ['UploadedAt', 'uploadedat', 'uploaded_at', 'uploadedAt'],
            ['ExpenseID', 'expenseid', 'expense_id', 'expenseId'],
            ['ExpenseType', 'expensetype', 'expense_type', 'expenseType'],
            ['BenefitCode', 'benefitcode', 'benefit_code', 'benefitCode'],
            ['RequestedAmount', 'requestedamount', 'requested_amount', 'requestedAmount'],
            ['EligibleAmount', 'eligibleamount', 'eligible_amount', 'eligibleAmount'],
            ['RejectedAmount', 'rejectedamount', 'rejected_amount', 'rejectedAmount'],
            ['HistoryID', 'historyid', 'history_id', 'historyId'],
            ['ActorType', 'actortype', 'actor_type', 'actorType'],
            ['ActorID', 'actorid', 'actor_id', 'actorId'],
            ['OldStatus', 'oldstatus', 'old_status', 'oldStatus'],
            ['NewStatus', 'newstatus', 'new_status', 'newStatus'],
            ['Note', 'note'],
            ['ChangedAt', 'changedat', 'changed_at', 'changedAt']
        ];

        for (const group of fieldPairs) {
            let foundVal = undefined;
            for (const key of group) {
                if (copy[key] !== undefined && copy[key] !== null) {
                    foundVal = copy[key];
                    break;
                }
            }
            if (foundVal !== undefined) {
                for (const key of group) {
                    if (copy[key] === undefined) {
                        copy[key] = foundVal;
                    }
                }
            }
        }

        return copy;
    }

    /**
     * Tính toán dữ liệu thống kê Dashboard từ danh sách hồ sơ trong DEMO_STORE
     * @returns {Object} Dữ liệu tổng quan cho Dashboard
     */
    function buildDemoDashboardData() {
        const claims = DEMO_STORE.claims.map(normalizeRecord);
        const byStatus = {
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

        for (const c of claims) {
            const st = normalizeClaimStatus(c.ClaimStatus);
            byStatus[st] = (byStatus[st] || 0) + 1;

            const reqAmt = Number(c.ClaimAmount || 0);
            const appAmt = Number(c.ApprovedAmount || (st === 'Approved' ? reqAmt : 0));
            totalRequestedAmount += reqAmt;
            if (st === 'Approved') {
                totalApprovedAmount += appAmt;
            }

            const insName = c.InsurerName || 'Bảo hiểm đối tác';
            if (!insurerMap[insName]) {
                insurerMap[insName] = {
                    InsurerID: c.InsurerID || 'INS001',
                    InsurerCode: c.InsurerCode || 'INS',
                    InsurerName: insName,
                    claimCount: 0,
                    totalClaims: 0,
                    totalAmount: 0,
                    approvedAmount: 0
                };
            }
            insurerMap[insName].claimCount += 1;
            insurerMap[insName].totalClaims += 1;
            insurerMap[insName].totalAmount += reqAmt;
            if (st === 'Approved') {
                insurerMap[insName].approvedAmount += appAmt;
            }
        }

        const totalClaims = claims.length;
        return {
            summary: {
                totalClaims,
                receivedCount: byStatus.Received,
                preValidationOkCount: byStatus.PreValidationOk,
                needMoreInfoCount: byStatus.NeedMoreInfo,
                submittedCount: byStatus.SubmittedToInsurer,
                approvedCount: byStatus.Approved,
                rejectedCount: byStatus.Rejected,
                totalRequestedAmount,
                totalApprovedAmount
            },
            totalClaims,
            statusCounts: byStatus,
            byStatus,
            totalRequestedAmount,
            totalApprovedAmount,
            recentClaims: claims.slice(0, 6),
            byInsurer: Object.values(insurerMap),
            insurerStats: Object.values(insurerMap),
            isDemoFallback: true
        };
    }

    /**
     * Xây dựng chi tiết hồ sơ bồi thường từ kho dữ liệu Demo
     * @param {string} claimId Mã hồ sơ
     * @returns {Object|null}
     */
    function buildDemoClaimDetail(claimId) {
        const found = DEMO_STORE.claims.find(
            (c) => c.ClaimID === claimId || c.ClaimNumber === claimId
        );
        if (!found) return null;

        const policy = DEMO_STORE.policies.find((p) => p.PolicyID === found.PolicyID) || DEMO_STORE.policies[0];
        const customer = DEMO_STORE.customers.find((cu) => cu.customer_id === (found.customer_id || policy.customer_id)) || DEMO_STORE.customers[0];
        const insurer = DEMO_STORE.insurers.find((i) => i.InsurerID === found.InsurerID) || DEMO_STORE.insurers[0];

        return {
            claim: normalizeRecord({
                ClaimID: found.ClaimID,
                ClaimNumber: found.ClaimNumber,
                ClaimType: found.ClaimType,
                ClaimDate: found.ClaimDate,
                IncidentDate: found.IncidentDate,
                ClaimAmount: found.ClaimAmount,
                ApprovedAmount: found.ApprovedAmount,
                ClaimStatus: found.ClaimStatus,
                Description: found.Description,
                ReceivedChannel: found.ReceivedChannel || 'WEB_PORTAL',
                CreatedBy: found.CreatedBy || 'EMP003',
                AssignedTo: found.AssignedTo || 'EMP003',
                InsurerClaimRef: found.InsurerClaimRef
            }),
            policy: normalizeRecord(policy),
            customer: normalizeRecord(customer),
            insurer: normalizeRecord(insurer),
            medicalRecord: found.medicalRecord ? normalizeRecord(found.medicalRecord) : null,
            expenses: (found.expenses || []).map(normalizeRecord),
            documents: (found.documents || []).map(normalizeRecord),
            history: (found.history || []).map(normalizeRecord)
        };
    }

    // ============================================================================
    // 3. ĐỐI TƯỢNG PORTAL API CHÍNH
    // ============================================================================
    const PortalAPI = {
        isDemoMode: false,

        /**
         * Lấy thông tin người dùng đang đăng nhập từ LocalStorage
         * @returns {Object|null}
         */
        getCurrentUser() {
            try {
                const stored = safeGetStorage(STORAGE_KEYS.USER, null);
                if (stored) return normalizeRecord(stored);
                // Mặc định trả về tài khoản Quản trị viên mẫu nếu chưa đăng nhập để người dùng trải nghiệm ngay
                const defaultAdmin = normalizeRecord(DEMO_STORE.accounts[0]);
                safeSetStorage(STORAGE_KEYS.USER, defaultAdmin);
                return defaultAdmin;
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi lấy thông tin người dùng hiện tại:', error.message);
                return normalizeRecord(DEMO_STORE.accounts[0]);
            }
        },

        /**
         * Lưu thông tin người dùng và token vào LocalStorage
         * @param {Object} user Thông tin tài khoản
         * @param {string} [token] Chuỗi token xác thực
         */
        setSession(user, token) {
            try {
                if (user) {
                    safeSetStorage(STORAGE_KEYS.USER, normalizeRecord(user));
                }
                if (token) {
                    safeSetStorage(STORAGE_KEYS.TOKEN, token);
                }
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi lưu phiên đăng nhập:', error.message);
            }
        },

        /**
         * Kiểm tra xem người dùng đã đăng nhập có phiên hợp lệ trong LocalStorage hay chưa
         * @returns {boolean}
         */
        hasSession() {
            try {
                const token = safeGetStorage(STORAGE_KEYS.TOKEN, '');
                const user = safeGetStorage(STORAGE_KEYS.USER, null);
                return Boolean(token && user);
            } catch (error) {
                console.error('[PortalAPI] Lỗi kiểm tra phiên đăng nhập:', error.message);
                return false;
            }
        },

        /**
         * Đăng xuất khỏi hệ thống và xóa phiên lưu trữ
         */
        logout() {
            try {
                this.clearSession();
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi đăng xuất:', error.message);
            }
        },

        /**
         * Xóa phiên đăng nhập hiện tại khỏi LocalStorage
         */
        clearSession() {
            try {
                safeRemoveStorage(STORAGE_KEYS.TOKEN);
                safeRemoveStorage(STORAGE_KEYS.USER);
            } catch (error) {
                console.error('[PortalAPI] Lỗi khi xóa phiên đăng nhập:', error.message);
            }
        },

        /**
         * Hàm lõi thực hiện HTTP Request bằng fetch có bọc try-catch và gắn Header xác thực
         * @param {string} url Đường dẫn API
         * @param {Object} [options] Cấu hình fetch
         * @returns {Promise<Object>} Phản hồi JSON từ máy chủ
         */
        async request(url, options = {}) {
            try {
                const token = safeGetStorage(STORAGE_KEYS.TOKEN, '');
                const currentUser = this.getCurrentUser();
                const headers = { ...(options.headers || {}) };

                // Không đặt Content-Type: application/json nếu gửi FormData (upload file)
                if (!(options.body instanceof FormData) && !headers['Content-Type']) {
                    headers['Content-Type'] = 'application/json';
                }

                if (token) {
                    headers['Authorization'] = `Bearer ${token}`;
                }
                if (currentUser && (currentUser.AccountID || currentUser.account_id)) {
                    headers['x-account-id'] = currentUser.AccountID || currentUser.account_id;
                }

                const response = await window.fetch(url, {
                    ...options,
                    headers
                });

                let payload = null;
                const contentType = response.headers.get('content-type') || '';
                if (contentType.includes('application/json')) {
                    payload = await response.json();
                } else {
                    const text = await response.text();
                    payload = { success: response.ok, message: text };
                }

                if (!response.ok) {
                    const errMsg =
                        (payload && payload.error && payload.error.message) ||
                        (payload && payload.message) ||
                        `Lỗi HTTP ${response.status}`;
                    const err = new Error(errMsg);
                    err.status = response.status;
                    err.payload = payload;
                    throw err;
                }

                return payload;
            } catch (error) {
                console.warn(`[PortalAPI] Lỗi gọi API (${url}):`, error.message);
                throw error;
            }
        },

        // ------------------------------------------------------------------------
        // A. HEALTHCHECK & DEMO DATA
        // ------------------------------------------------------------------------

        /**
         * Kiểm tra trạng thái hoạt động của Server và PostgreSQL (/health)
         * @returns {Promise<Object>}
         */
        async checkHealth() {
            try {
                const res = await this.request('/health', { method: 'GET' });
                const dbConnected = Boolean(res && res.database && res.database.connected);
                this.isDemoMode = !dbConnected;
                return {
                    status: res.status || (dbConnected ? 'HEALTHY' : 'DEGRADED'),
                    database: res.database || { type: 'PostgreSQL', connected: dbConnected },
                    isDemoMode: this.isDemoMode
                };
            } catch (error) {
                this.isDemoMode = true;
                return {
                    status: 'DEMO_MODE',
                    database: { type: 'PostgreSQL (Demo Fallback)', connected: false },
                    isDemoMode: true,
                    error: error.message
                };
            }
        },

        /**
         * Lấy bộ dữ liệu tổng hợp mẫu (/api/portal/demo-data)
         * @returns {Promise<Object>}
         */
        async getDemoData() {
            try {
                const res = await this.request('/api/portal/demo-data', { method: 'GET' });
                return res.data || res;
            } catch (error) {
                return {
                    accounts: DEMO_STORE.accounts.map(normalizeRecord),
                    providers: DEMO_STORE.providers.map(normalizeRecord),
                    insurers: DEMO_STORE.insurers.map(normalizeRecord),
                    policies: DEMO_STORE.policies.map(normalizeRecord),
                    claims: DEMO_STORE.claims.map(normalizeRecord)
                };
            }
        },

        // ------------------------------------------------------------------------
        // B. XÁC THỰC & QUẢN LÝ TÀI KHOẢN (/api/auth/*)
        // ------------------------------------------------------------------------

        /**
         * Đăng nhập hệ thống (/api/auth/login)
         * @param {string} username Tên đăng nhập
         * @param {string} password Mật khẩu
         * @returns {Promise<Object>}
         */
        async login(username, password) {
            try {
                const res = await this.request('/api/auth/login', {
                    method: 'POST',
                    body: JSON.stringify({ username, password })
                });
                const data = res.data || res;
                const account = normalizeRecord(data.account || data.user || data);
                const token = data.token || `demo-token-${account.AccountID || Date.now()}`;
                this.setSession(account, token);
                return {
                    success: true,
                    account,
                    token,
                    message: res.message || 'Đăng nhập thành công.'
                };
            } catch (error) {
                // Nếu lỗi 401/403 do sai mật khẩu hoặc tài khoản bị khóa thì kiểm tra trong DEMO_STORE
                const cleanUser = String(username || '').trim().toLowerCase();
                const demoAcc = DEMO_STORE.accounts.find(
                    (a) => a.Username.toLowerCase() === cleanUser || a.Email.toLowerCase() === cleanUser
                );

                if (!demoAcc) {
                    throw new Error(error.message || 'Tên đăng nhập hoặc mật khẩu không chính xác.');
                }
                if (demoAcc.AccountStatus === 'LOCKED' || demoAcc.AccountStatus === 'INACTIVE') {
                    throw new Error('Tài khoản này hiện đang bị khóa hoặc ngưng hoạt động.');
                }

                const normalized = normalizeRecord({
                    ...demoAcc,
                    LastLogin: new Date().toISOString()
                });
                const token = `demo-token-${normalized.AccountID}-${Date.now()}`;
                this.setSession(normalized, token);
                return {
                    success: true,
                    account: normalized,
                    token,
                    isFallback: true,
                    message: 'Đăng nhập thành công (Chế độ Demo).'
                };
            }
        },

        /**
         * Lấy thông tin phiên đăng nhập hiện tại (/api/auth/me)
         * @returns {Promise<Object>}
         */
        async getMe() {
            try {
                const res = await this.request('/api/auth/me', { method: 'GET' });
                const user = normalizeRecord(res.data || res.account || res.user || res);
                if (user && (user.AccountID || user.Username)) {
                    this.setSession(user);
                    return { success: true, data: user };
                }
                return { success: true, data: this.getCurrentUser() };
            } catch (error) {
                const fallbackUser = this.getCurrentUser();
                return {
                    success: true,
                    data: fallbackUser,
                    isFallback: true
                };
            }
        },

        /**
         * Lấy danh sách tài khoản hệ thống (/api/auth/accounts)
         * @param {Object} [filters] Bộ lọc tìm kiếm (status, roleId, keyword)
         * @returns {Promise<Object>}
         */
        async getAccounts(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.status) params.set('status', filters.status);
                if (filters.roleId) params.set('roleId', filters.roleId);
                if (filters.keyword) params.set('keyword', filters.keyword);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/auth/accounts${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data : (Array.isArray(res.accounts) ? res.accounts : []);
                return {
                    success: true,
                    data: list.map(normalizeRecord),
                    isFallback: Boolean(res.isFallback || res.fallback)
                };
            } catch (error) {
                let list = DEMO_STORE.accounts.map(normalizeRecord);
                if (filters.status) {
                    list = list.filter((a) => a.AccountStatus === filters.status);
                }
                if (filters.roleId) {
                    list = list.filter((a) => a.RoleID === filters.roleId);
                }
                if (filters.keyword) {
                    const kw = filters.keyword.toLowerCase();
                    list = list.filter(
                        (a) =>
                            (a.Username && a.Username.toLowerCase().includes(kw)) ||
                            (a.Email && a.Email.toLowerCase().includes(kw)) ||
                            (a.FullName && a.FullName.toLowerCase().includes(kw))
                    );
                }
                return {
                    success: true,
                    data: list,
                    isFallback: true
                };
            }
        },

        /**
         * Tạo tài khoản mới (/api/auth/accounts)
         * @param {Object} payload Thông tin tài khoản mới
         * @returns {Promise<Object>}
         */
        async createAccount(payload) {
            try {
                const res = await this.request('/api/auth/accounts', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });
                const created = normalizeRecord(res.data || res.account || res);
                // Đồng bộ vào DEMO_STORE phía Client
                if (created && created.Username) {
                    const exists = DEMO_STORE.accounts.some((a) => a.Username === created.Username);
                    if (!exists) {
                        DEMO_STORE.accounts.push(created);
                    }
                }
                return {
                    success: true,
                    data: created,
                    message: res.message || 'Tạo tài khoản mới thành công.'
                };
            } catch (error) {
                // Nếu lỗi do trùng username (400/409) thì ném lỗi cho người dùng biết
                if (error.status === 400 || error.status === 409) {
                    throw error;
                }
                // Fallback tạo trong DEMO_STORE khi DB chưa kết nối
                const username = String(payload.username || payload.Username || '').trim();
                if (!username) {
                    throw new Error('Vui lòng nhập tên đăng nhập (Username).');
                }
                if (DEMO_STORE.accounts.some((a) => a.Username.toLowerCase() === username.toLowerCase())) {
                    throw new Error(`Tên đăng nhập "${username}" đã tồn tại trong hệ thống.`);
                }

                const roleId = payload.roleId || payload.RoleID || 'ROL003';
                const roleObj = DEMO_STORE.roles.find((r) => r.RoleID === roleId) || DEMO_STORE.roles[2];
                const newId = `ACC${String(DEMO_STORE.accounts.length + 1).padStart(3, '0')}`;

                const newAcc = normalizeRecord({
                    AccountID: newId,
                    account_id: newId,
                    Username: username,
                    Email: payload.email || payload.Email || `${username}@affina.com.vn`,
                    RoleID: roleId,
                    RoleName: roleObj.RoleName,
                    EmployeeID: payload.employeeId || payload.EmployeeID || null,
                    customer_id: payload.customerId || payload.customer_id || null,
                    FullName: payload.fullName || payload.FullName || username,
                    AccountStatus: payload.status || payload.AccountStatus || 'ACTIVE',
                    CreatedAt: new Date().toISOString(),
                    LastLogin: null
                });

                DEMO_STORE.accounts.unshift(newAcc);
                return {
                    success: true,
                    data: newAcc,
                    isFallback: true,
                    message: 'Đã tạo tài khoản mới thành công (Chế độ Demo).'
                };
            }
        },

        /**
         * Cập nhật trạng thái tài khoản (/api/auth/accounts/:id/status)
         * @param {string} accountId Mã tài khoản
         * @param {string} status Trạng thái mới (ACTIVE | LOCKED | INACTIVE)
         * @returns {Promise<Object>}
         */
        async updateAccountStatus(accountId, status) {
            try {
                const res = await this.request(`/api/auth/accounts/${encodeURIComponent(accountId)}/status`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status, AccountStatus: status })
                });
                const target = DEMO_STORE.accounts.find(
                    (a) => a.AccountID === accountId || a.account_id === accountId
                );
                if (target) {
                    target.AccountStatus = status;
                }
                return {
                    success: true,
                    data: normalizeRecord(res.data || target || { AccountID: accountId, AccountStatus: status }),
                    message: res.message || `Đã cập nhật trạng thái tài khoản thành ${status}.`
                };
            } catch (error) {
                const target = DEMO_STORE.accounts.find(
                    (a) => a.AccountID === accountId || a.account_id === accountId
                );
                if (!target) {
                    throw new Error(`Không tìm thấy tài khoản có mã ${accountId}.`);
                }
                target.AccountStatus = status;
                return {
                    success: true,
                    data: normalizeRecord(target),
                    isFallback: true,
                    message: `Đã cập nhật trạng thái tài khoản ${target.Username} sang ${status} (Chế độ Demo).`
                };
            }
        },

        /**
         * Lấy danh sách vai trò (/api/auth/roles)
         * @returns {Promise<Object>}
         */
        async getRoles() {
            try {
                const res = await this.request('/api/auth/roles', { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data : DEMO_STORE.roles;
                return {
                    success: true,
                    data: list.map(normalizeRecord)
                };
            } catch (error) {
                return {
                    success: true,
                    data: DEMO_STORE.roles.map(normalizeRecord),
                    isFallback: true
                };
            }
        },

        // ------------------------------------------------------------------------
        // C. NGHIỆP VỤ PORTAL & DASHBOARD (/api/portal/*)
        // ------------------------------------------------------------------------

        /**
         * Lấy dữ liệu thống kê tổng quan cho Dashboard (/api/portal/dashboard)
         * @returns {Promise<Object>}
         */
        async getDashboard() {
            try {
                const res = await this.request('/api/portal/dashboard', { method: 'GET' });
                const raw = res.data || res;

                // Chuẩn hóa dữ liệu Dashboard để giao diện dễ dàng đọc từ mọi cấu trúc trả về
                const byStatus = raw.byStatus || raw.statusCounts || {};
                const summary = raw.summary || {};

                const totalClaims = Number(
                    summary.totalClaims ?? raw.totalClaims ?? DEMO_STORE.claims.length
                );
                const receivedCount = Number(
                    summary.receivedCount ?? byStatus.Received ?? byStatus.received ?? 0
                );
                const preValidationOkCount = Number(
                    summary.preValidationOkCount ??
                        byStatus.PreValidationOk ??
                        byStatus['Ready to Submit'] ??
                        0
                );
                const needMoreInfoCount = Number(
                    summary.needMoreInfoCount ??
                        byStatus.NeedMoreInfo ??
                        byStatus['Pending Docs'] ??
                        0
                );
                const submittedCount = Number(
                    summary.submittedCount ?? byStatus.SubmittedToInsurer ?? 0
                );
                const approvedCount = Number(
                    summary.approvedCount ?? byStatus.Approved ?? 0
                );
                const rejectedCount = Number(
                    summary.rejectedCount ?? byStatus.Rejected ?? 0
                );
                const totalRequestedAmount = Number(
                    summary.totalRequestedAmount ?? raw.totalRequestedAmount ?? 0
                );
                const totalApprovedAmount = Number(
                    summary.totalApprovedAmount ?? raw.totalApprovedAmount ?? 0
                );

                const recentClaims = Array.isArray(raw.recentClaims)
                    ? raw.recentClaims.map(normalizeRecord)
                    : DEMO_STORE.claims.slice(0, 5).map(normalizeRecord);

                const byInsurer = Array.isArray(raw.byInsurer || raw.insurerStats)
                    ? (raw.byInsurer || raw.insurerStats).map(normalizeRecord)
                    : buildDemoDashboardData().byInsurer;

                return {
                    success: true,
                    data: {
                        summary: {
                            totalClaims,
                            receivedCount,
                            preValidationOkCount,
                            needMoreInfoCount,
                            submittedCount,
                            approvedCount,
                            rejectedCount,
                            totalRequestedAmount,
                            totalApprovedAmount
                        },
                        totalClaims,
                        byStatus: {
                            Received: receivedCount,
                            PreValidationOk: preValidationOkCount,
                            NeedMoreInfo: needMoreInfoCount,
                            SubmittedToInsurer: submittedCount,
                            Approved: approvedCount,
                            Rejected: rejectedCount
                        },
                        totalRequestedAmount,
                        totalApprovedAmount,
                        recentClaims,
                        byInsurer,
                        isDemoFallback: Boolean(raw.isFallback || raw.fallback || res.isFallback)
                    }
                };
            } catch (error) {
                return {
                    success: true,
                    data: buildDemoDashboardData(),
                    isFallback: true
                };
            }
        },

        /**
         * Nộp hồ sơ bồi thường mới (/api/portal/claims)
         * @param {Object} payload Dữ liệu hồ sơ mới (hợp đồng, y tế, danh sách chi phí)
         * @returns {Promise<Object>}
         */
        async createClaim(payload) {
            try {
                const res = await this.request('/api/portal/claims', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });
                const created = normalizeRecord(res.data || res.claim || res);
                return {
                    success: true,
                    data: created,
                    message: res.message || 'Nộp hồ sơ bồi thường mới thành công.'
                };
            } catch (error) {
                if (error.status === 400 || error.status === 422) {
                    throw error;
                }
                // Fallback lưu hồ sơ mới vào DEMO_STORE
                const policyId = payload.policyId || payload.PolicyID || 'POL001';
                const policy =
                    DEMO_STORE.policies.find((p) => p.PolicyID === policyId) || DEMO_STORE.policies[0];
                const providerId = payload.providerId || payload.ProviderID || 'HCP001';
                const provider =
                    DEMO_STORE.providers.find((pr) => pr.ProviderID === providerId) ||
                    DEMO_STORE.providers[0];

                const expensesInput = Array.isArray(payload.expenses) ? payload.expenses : [];
                const totalAmount =
                    expensesInput.reduce((s, item) => s + Number(item.requestedAmount || item.RequestedAmount || item.amount || 0), 0) ||
                    Number(payload.claimAmount || payload.ClaimAmount || 0);

                const nextNum = DEMO_STORE.claims.length + 1;
                const claimId = `CLM${String(nextNum).padStart(3, '0')}`;
                const todayStr = new Date().toISOString().slice(0, 10);
                const claimNumber = `CLM-${todayStr.replace(/-/g, '')}-${String(nextNum).padStart(4, '0')}`;

                const newClaim = normalizeRecord({
                    ClaimID: claimId,
                    ClaimNumber: claimNumber,
                    PolicyID: policy.PolicyID,
                    PolicyNumber: policy.PolicyNumber,
                    InsurerID: policy.InsurerID,
                    InsurerName: policy.InsurerName,
                    customer_id: policy.customer_id,
                    CustomerName: policy.CustomerName,
                    ClaimType: payload.claimType || payload.treatmentType || 'OUTPATIENT',
                    ClaimDate: todayStr,
                    IncidentDate: payload.incidentDate || payload.admissionDate || todayStr,
                    ClaimAmount: totalAmount,
                    ApprovedAmount: null,
                    ClaimStatus: 'Received',
                    InsurerClaimRef: null,
                    Description: payload.description || payload.diagnosisDescription || 'Hồ sơ yêu cầu bồi thường trực tuyến',
                    ReceivedChannel: 'WEB_PORTAL',
                    CreatedBy: payload.createdBy || 'EMP003',
                    AssignedTo: 'EMP003',
                    medicalRecord: {
                        RecordID: `MED${String(nextNum).padStart(3, '0')}`,
                        ProviderID: provider.ProviderID,
                        ProviderName: provider.ProviderName,
                        DiagnosisCode: (payload.diagnosisCode || 'K29.7').toUpperCase(),
                        DiagnosisDescription: payload.diagnosisDescription || payload.description || 'Khám và điều trị theo chỉ định bác sĩ',
                        AdmissionDate: payload.admissionDate || payload.incidentDate || todayStr,
                        DischargeDate: payload.dischargeDate || payload.admissionDate || todayStr,
                        TreatmentType: payload.treatmentType || payload.claimType || 'OUTPATIENT'
                    },
                    expenses: expensesInput.map((e, idx) => ({
                        ExpenseID: `EXP${Date.now().toString().slice(-3)}${idx}`,
                        ExpenseType: e.expenseType || e.ExpenseType || e.description || `Khoản mục chi phí #${idx + 1}`,
                        BenefitCode: e.benefitCode || e.BenefitCode || 'OUT_EXAM',
                        RequestedAmount: Number(e.requestedAmount || e.RequestedAmount || e.amount || 0),
                        EligibleAmount: Number(e.requestedAmount || e.RequestedAmount || e.amount || 0),
                        ApprovedAmount: null,
                        RejectedAmount: null
                    })),
                    documents: [
                        {
                            DocumentID: `DOC${Date.now().toString().slice(-4)}`,
                            DocumentType: 'FINANCIAL_INVOICE',
                            FilePath: `claims/2026/${claimId}/invoice-portal.pdf`,
                            MimeType: 'application/pdf',
                            FileSize: 215040,
                            FileHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
                            VerificationStatus: 'VERIFIED',
                            UploadedAt: new Date().toISOString()
                        },
                        {
                            DocumentID: `DOC${(Date.now() + 1).toString().slice(-4)}`,
                            DocumentType: 'MEDICAL_PRESCRIPTION',
                            FilePath: `claims/2026/${claimId}/medical-record.pdf`,
                            MimeType: 'application/pdf',
                            FileSize: 318400,
                            FileHash: 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb',
                            VerificationStatus: 'VERIFIED',
                            UploadedAt: new Date().toISOString()
                        }
                    ],
                    history: [
                        {
                            HistoryID: `HIS${Date.now().toString().slice(-4)}`,
                            ClaimID: claimId,
                            ActorType: 'Customer',
                            ActorID: policy.customer_id,
                            OldStatus: null,
                            NewStatus: 'Received',
                            Note: 'Hồ sơ được tạo mới trực tuyến qua Affina Reimbursement Portal.',
                            ChangedAt: new Date().toISOString()
                        }
                    ]
                });

                DEMO_STORE.claims.unshift(newClaim);
                return {
                    success: true,
                    data: newClaim,
                    isFallback: true,
                    message: `Đã tiếp nhận hồ sơ bồi thường ${claimNumber} (Chế độ Demo).`
                };
            }
        },

        /**
         * Chuyển hồ sơ đã đạt tiền kiểm sang Doanh nghiệp bảo hiểm (/api/portal/claims/:id/submit-insurer)
         * @param {string} claimId Mã hồ sơ
         * @param {Object} [payload] Thông tin người thực hiện và ghi chú
         * @returns {Promise<Object>}
         */
        async submitToInsurer(claimId, payload = {}) {
            try {
                const res = await this.request(
                    `/api/portal/claims/${encodeURIComponent(claimId)}/submit-insurer`,
                    {
                        method: 'POST',
                        body: JSON.stringify(payload)
                    }
                );
                // Đồng bộ DEMO_STORE nếu có
                const found = DEMO_STORE.claims.find((c) => c.ClaimID === claimId);
                if (found) {
                    found.ClaimStatus = 'SubmittedToInsurer';
                    found.InsurerClaimRef =
                        (res.data && (res.data.InsurerClaimRef || res.data.insurerClaimRef)) ||
                        `INS-REF-${Date.now().toString().slice(-5)}`;
                }
                return {
                    success: true,
                    data: res.data || res,
                    message: res.message || 'Đã đóng gói và gửi hồ sơ sang Doanh nghiệp bảo hiểm thành công.'
                };
            } catch (error) {
                const found = DEMO_STORE.claims.find((c) => c.ClaimID === claimId);
                if (!found) {
                    throw new Error(`Không tìm thấy hồ sơ bồi thường ${claimId}.`);
                }
                const oldStatus = found.ClaimStatus;
                const refCode = `${found.InsurerCode || 'INS'}-SUB-${Date.now().toString().slice(-5)}`;
                found.ClaimStatus = 'SubmittedToInsurer';
                found.InsurerClaimRef = refCode;
                found.history = found.history || [];
                found.history.unshift({
                    HistoryID: `HIS${Date.now().toString().slice(-4)}`,
                    ClaimID: claimId,
                    ActorType: 'Employee',
                    ActorID: payload.employeeId || 'EMP003',
                    OldStatus: oldStatus,
                    NewStatus: 'SubmittedToInsurer',
                    Note: payload.note || `Đã chuyển hồ sơ sang DNBH qua API Gateway (Mã tham chiếu: ${refCode}).`,
                    ChangedAt: new Date().toISOString()
                });

                return {
                    success: true,
                    data: {
                        claimId,
                        oldStatus,
                        newStatus: 'SubmittedToInsurer',
                        InsurerClaimRef: refCode
                    },
                    isFallback: true,
                    message: `Đã gửi hồ sơ sang DNBH thành công. Mã tham chiếu: ${refCode} (Chế độ Demo).`
                };
            }
        },

        /**
         * Ghi nhận phán quyết bồi thường từ Doanh nghiệp bảo hiểm (/api/portal/claims/:id/insurer-decision)
         * @param {string} claimId Mã hồ sơ
         * @param {Object} payload Quyết định từ DNBH ({ decision, approvedAmount, reason, note })
         * @returns {Promise<Object>}
         */
        async recordInsurerDecision(claimId, payload = {}) {
            try {
                const res = await this.request(
                    `/api/portal/claims/${encodeURIComponent(claimId)}/insurer-decision`,
                    {
                        method: 'POST',
                        body: JSON.stringify(payload)
                    }
                );
                const found = DEMO_STORE.claims.find((c) => c.ClaimID === claimId);
                if (found) {
                    const dec = String(payload.decision || payload.Decision || 'APPROVED').toUpperCase();
                    found.ClaimStatus =
                        dec === 'APPROVED'
                            ? 'Approved'
                            : dec === 'REJECTED'
                            ? 'Rejected'
                            : 'NeedMoreInfo';
                    if (payload.approvedAmount !== undefined) {
                        found.ApprovedAmount = Number(payload.approvedAmount);
                    }
                }
                return {
                    success: true,
                    data: res.data || res,
                    message: res.message || 'Đã ghi nhận kết quả thẩm định từ Doanh nghiệp bảo hiểm.'
                };
            } catch (error) {
                const found = DEMO_STORE.claims.find((c) => c.ClaimID === claimId);
                if (!found) {
                    throw new Error(`Không tìm thấy hồ sơ bồi thường ${claimId}.`);
                }
                const dec = String(payload.decision || payload.Decision || 'APPROVED').toUpperCase();
                const oldStatus = found.ClaimStatus;
                let newStatus = 'Approved';
                if (dec === 'REJECTED' || dec === 'REJECT') newStatus = 'Rejected';
                else if (dec === 'NEED_MORE_INFO' || dec === 'NEEDMOREINFO') newStatus = 'NeedMoreInfo';

                found.ClaimStatus = newStatus;
                if (newStatus === 'Approved') {
                    found.ApprovedAmount = Number(payload.approvedAmount ?? found.ClaimAmount);
                } else if (newStatus === 'Rejected') {
                    found.ApprovedAmount = 0;
                }

                found.history = found.history || [];
                found.history.unshift({
                    HistoryID: `HIS${Date.now().toString().slice(-4)}`,
                    ClaimID: claimId,
                    ActorType: 'Insurer',
                    ActorID: found.InsurerCode || 'INSURER',
                    OldStatus: oldStatus,
                    NewStatus: newStatus,
                    Note:
                        payload.reason ||
                        payload.note ||
                        (newStatus === 'Approved'
                            ? `DNBH chấp thuận bồi thường số tiền ${Number(found.ApprovedAmount).toLocaleString('vi-VN')} VNĐ.`
                            : `DNBH cập nhật phán quyết: ${newStatus}.`),
                    ChangedAt: new Date().toISOString()
                });

                return {
                    success: true,
                    data: {
                        claimId,
                        oldStatus,
                        newStatus,
                        approvedAmount: found.ApprovedAmount
                    },
                    isFallback: true,
                    message: `Đã ghi nhận phán quyết (${newStatus}) từ DNBH (Chế độ Demo).`
                };
            }
        },

        // ------------------------------------------------------------------------
        // D. QUẢN LÝ & THẨM ĐỊNH HỒ SƠ (/api/claims/*)
        // ------------------------------------------------------------------------

        /**
         * Lấy danh sách hồ sơ bồi thường (/api/claims)
         * @param {Object} [filters] Bộ lọc ({ status, keyword, assignedTo, page, limit })
         * @returns {Promise<Object>}
         */
        async getClaims(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.status) params.set('status', filters.status);
                if (filters.assignedTo) params.set('assignedTo', filters.assignedTo);
                if (filters.page) params.set('page', filters.page);
                if (filters.limit) params.set('limit', filters.limit);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/claims${qs}`, { method: 'GET' });
                let rows = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];

                if (filters.keyword) {
                    const kw = filters.keyword.toLowerCase();
                    rows = rows.filter(
                        (c) =>
                            (c.ClaimNumber && c.ClaimNumber.toLowerCase().includes(kw)) ||
                            (c.ClaimID && c.ClaimID.toLowerCase().includes(kw)) ||
                            (c.CustomerName && c.CustomerName.toLowerCase().includes(kw)) ||
                            (c.PolicyNumber && c.PolicyNumber.toLowerCase().includes(kw))
                    );
                }

                return {
                    success: true,
                    data: rows
                };
            } catch (error) {
                try {
                    const params = new URLSearchParams();
                    if (filters.status) params.set('status', filters.status);
                    if (filters.keyword) params.set('keyword', filters.keyword);
                    const qs = params.toString() ? `?${params.toString()}` : '';
                    const portalRes = await this.request(`/api/portal/claims${qs}`, { method: 'GET' });
                    const portalRows = Array.isArray(portalRes.data) ? portalRes.data.map(normalizeRecord) : [];
                    return {
                        success: true,
                        data: portalRows,
                        isFallback: Boolean(portalRes.isDemoMode)
                    };
                } catch (innerErr) {
                    // Chuyển sang kho dữ liệu Demo phía Client nếu cả 2 endpoint đều lỗi
                }
                let rows = DEMO_STORE.claims.map(normalizeRecord);
                if (filters.status) {
                    const targetSt = normalizeClaimStatus(filters.status);
                    rows = rows.filter(
                        (c) =>
                            c.ClaimStatus === filters.status ||
                            normalizeClaimStatus(c.ClaimStatus) === targetSt
                    );
                }
                if (filters.keyword) {
                    const kw = filters.keyword.toLowerCase();
                    rows = rows.filter(
                        (c) =>
                            (c.ClaimNumber && c.ClaimNumber.toLowerCase().includes(kw)) ||
                            (c.ClaimID && c.ClaimID.toLowerCase().includes(kw)) ||
                            (c.CustomerName && c.CustomerName.toLowerCase().includes(kw)) ||
                            (c.PolicyNumber && c.PolicyNumber.toLowerCase().includes(kw)) ||
                            (c.InsurerName && c.InsurerName.toLowerCase().includes(kw))
                    );
                }
                return {
                    success: true,
                    data: rows,
                    isFallback: true
                };
            }
        },

        /**
         * Lấy chi tiết đầy đủ của một hồ sơ bồi thường (/api/claims/:id)
         * @param {string} claimId Mã định danh hồ sơ
         * @returns {Promise<Object>}
         */
        async getClaimById(claimId) {
            try {
                const res = await this.request(`/api/claims/${encodeURIComponent(claimId)}`, {
                    method: 'GET'
                });
                const raw = res.data || res;
                return {
                    success: true,
                    data: {
                        claim: normalizeRecord(raw.claim || raw),
                        policy: normalizeRecord(raw.policy || {}),
                        customer: normalizeRecord(raw.customer || {}),
                        insurer: normalizeRecord(raw.insurer || {}),
                        medicalRecord: raw.medicalRecord ? normalizeRecord(raw.medicalRecord) : null,
                        expenses: Array.isArray(raw.expenses) ? raw.expenses.map(normalizeRecord) : [],
                        documents: Array.isArray(raw.documents) ? raw.documents.map(normalizeRecord) : [],
                        history: Array.isArray(raw.history) ? raw.history.map(normalizeRecord) : []
                    }
                };
            } catch (error) {
                try {
                    const portalRes = await this.request(`/api/portal/claims/${encodeURIComponent(claimId)}`, {
                        method: 'GET'
                    });
                    const raw = portalRes.data || portalRes;
                    return {
                        success: true,
                        data: {
                            claim: normalizeRecord(raw.claim || raw),
                            policy: normalizeRecord(raw.policy || {}),
                            customer: normalizeRecord(raw.customer || {}),
                            insurer: normalizeRecord(raw.insurer || {}),
                            medicalRecord: raw.medicalRecord ? normalizeRecord(raw.medicalRecord) : null,
                            expenses: Array.isArray(raw.expenses) ? raw.expenses.map(normalizeRecord) : [],
                            documents: Array.isArray(raw.documents) ? raw.documents.map(normalizeRecord) : [],
                            history: Array.isArray(raw.history) ? raw.history.map(normalizeRecord) : []
                        },
                        isFallback: true
                    };
                } catch (innerErr) {
                    // Chuyển sang dữ liệu Demo phía Client
                }
                const detail = buildDemoClaimDetail(claimId);
                if (!detail) {
                    throw new Error(`Không tìm thấy hồ sơ bồi thường với mã: ${claimId}`);
                }
                return {
                    success: true,
                    data: detail,
                    isFallback: true
                };
            }
        },

        /**
         * Bí danh cho getClaimById để tương thích đa chiều
         * @param {string} claimId Mã định danh hồ sơ
         * @returns {Promise<Object>}
         */
        async getClaimDetails(claimId) {
            try {
                return await this.getClaimById(claimId);
            } catch (error) {
                throw error;
            }
        },

        /**
         * Kích hoạt Pre-validation Engine cho hồ sơ (/api/claims/:id/validate)
         * @param {string} claimId Mã hồ sơ
         * @param {string} [employeeId] Mã nhân viên thực hiện
         * @returns {Promise<Object>}
         */
        async validateClaim(claimId, employeeId = 'EMP003') {
            try {
                const res = await this.request(
                    `/api/claims/${encodeURIComponent(claimId)}/validate`,
                    {
                        method: 'POST',
                        body: JSON.stringify({ employeeId })
                    }
                );
                return {
                    success: true,
                    message: res.message || 'Đã hoàn tất chạy Pre-validation Engine.',
                    data: res.data || res
                };
            } catch (error) {
                try {
                    const portalRes = await this.request(
                        `/api/portal/claims/${encodeURIComponent(claimId)}/validate`,
                        {
                            method: 'POST',
                            body: JSON.stringify({ employeeId, actorId: employeeId })
                        }
                    );
                    return {
                        success: true,
                        message: portalRes.message || 'Đã hoàn tất chạy Pre-validation Engine.',
                        data: portalRes.data || portalRes,
                        isFallback: true
                    };
                } catch (innerErr) {
                    // Chuyển sang chạy Pre-validation trực tiếp tại Client
                }
                // Chạy Pre-validation Engine trực tiếp trên dữ liệu Demo phía Client
                const detail = buildDemoClaimDetail(claimId);
                if (!detail) {
                    throw new Error(`Không tìm thấy hồ sơ ${claimId} để tiền kiểm tra.`);
                }

                const errors = [];
                const warnings = [];
                const { claim, policy, customer, medicalRecord, expenses, documents } = detail;

                if (!customer || !customer.ConsentAt) {
                    errors.push('Khách hàng chưa hoàn tất ký thỏa thuận đồng thuận chia sẻ dữ liệu cá nhân (Consent).');
                }
                if (!policy || policy.PolicyStatus !== 'EFFECTIVE') {
                    errors.push('Hợp đồng bảo hiểm không ở trạng thái hiệu lực (EFFECTIVE).');
                }
                const icdRegex = /^[A-Z][0-9]{2}(\.[0-9]{1,2})?$/;
                if (!medicalRecord || !icdRegex.test(String(medicalRecord.DiagnosisCode || '').trim().toUpperCase())) {
                    errors.push(`Mã chẩn đoán bệnh (${(medicalRecord && medicalRecord.DiagnosisCode) || 'Trống'}) không đúng định dạng ICD-10.`);
                }
                const totalExp = (expenses || []).reduce((s, e) => s + Number(e.RequestedAmount || 0), 0);
                if (Math.abs(totalExp - Number(claim.ClaimAmount || 0)) > 1) {
                    errors.push(`Tổng chi tiết các khoản chi phí (${totalExp.toLocaleString('vi-VN')} đ) không khớp với tổng tiền yêu cầu (${Number(claim.ClaimAmount || 0).toLocaleString('vi-VN')} đ).`);
                }
                const hasInvoice = (documents || []).some((d) => d.DocumentType === 'FINANCIAL_INVOICE');
                if (!hasInvoice) {
                    errors.push('Thiếu hóa đơn tài chính / hóa đơn điện tử hợp lệ (Bắt buộc đối với thanh toán hoàn trả).');
                }
                const hasMedDoc = (documents || []).some((d) =>
                    ['MEDICAL_PRESCRIPTION', 'DISCHARGE_PAPER', 'MEDICAL_REPORT'].includes(d.DocumentType)
                );
                if (!hasMedDoc) {
                    errors.push('Thiếu chứng từ y tế hợp lệ (Toa thuốc, Giấy ra viện hoặc Bệnh án).');
                }

                const isValid = errors.length === 0;
                const newStatus = isValid ? 'PreValidationOk' : 'NeedMoreInfo';
                const target = DEMO_STORE.claims.find((c) => c.ClaimID === claimId);
                const oldStatus = target ? target.ClaimStatus : claim.ClaimStatus;

                if (target) {
                    target.ClaimStatus = newStatus;
                    target.history = target.history || [];
                    target.history.unshift({
                        HistoryID: `HIS${Date.now().toString().slice(-4)}`,
                        ClaimID: claimId,
                        ActorType: 'System',
                        ActorID: employeeId,
                        OldStatus: oldStatus,
                        NewStatus: newStatus,
                        Note: isValid
                            ? 'Hồ sơ đã vượt qua tiền kiểm tra sơ bộ (Pre-validation OK), sẵn sàng gửi sang DNBH.'
                            : `Hồ sơ cần bổ sung: ${errors.join('; ')}`,
                        ChangedAt: new Date().toISOString()
                    });
                }

                const validationResult = {
                    isValid,
                    errors,
                    warnings,
                    suggestedNextStatus: newStatus
                };

                return {
                    success: true,
                    isFallback: true,
                    message: isValid
                        ? 'Tiền kiểm tra hoàn tất: Hồ sơ hợp lệ và sẵn sàng gửi sang DNBH.'
                        : 'Tiền kiểm tra hoàn tất: Hồ sơ cần bổ sung chứng từ/thông tin.',
                    data: {
                        claimId,
                        oldStatus,
                        newStatus,
                        validationResult
                    }
                };
            }
        },

        /**
         * Tải lên tệp chứng từ đính kèm cho hồ sơ (/api/claims/:id/documents)
         * @param {string} claimId Mã hồ sơ
         * @param {FormData|Object} formDataOrPayload Đối tượng FormData chứa file hoặc thông tin tệp
         * @returns {Promise<Object>}
         */
        async uploadClaimDocument(claimId, formDataOrPayload) {
            try {
                let body = formDataOrPayload;
                if (!(formDataOrPayload instanceof FormData)) {
                    const fd = new FormData();
                    if (formDataOrPayload.file) {
                        fd.append('file', formDataOrPayload.file);
                    }
                    fd.append('documentType', formDataOrPayload.documentType || 'FINANCIAL_INVOICE');
                    fd.append('source', formDataOrPayload.source || 'customer');
                    body = fd;
                }

                const res = await this.request(
                    `/api/claims/${encodeURIComponent(claimId)}/documents`,
                    {
                        method: 'POST',
                        body
                    }
                );

                return {
                    success: true,
                    message: res.message || 'Tải lên và băm SHA-256 chứng từ thành công.',
                    data: normalizeRecord(res.data || res.document || res),
                    warning: res.warning || null
                };
            } catch (error) {
                // Fallback mô phỏng lưu chứng từ và băm SHA-256 trong DEMO_STORE
                const target = DEMO_STORE.claims.find((c) => c.ClaimID === claimId);
                let docType = 'FINANCIAL_INVOICE';
                let fileName = 'chung-tu-bo-sung.pdf';
                let fileSize = 256000;

                if (formDataOrPayload instanceof FormData) {
                    docType = formDataOrPayload.get('documentType') || 'FINANCIAL_INVOICE';
                    const fileObj = formDataOrPayload.get('file');
                    if (fileObj && fileObj.name) {
                        fileName = fileObj.name;
                        fileSize = fileObj.size || 256000;
                    }
                } else if (formDataOrPayload && typeof formDataOrPayload === 'object') {
                    docType = formDataOrPayload.documentType || 'FINANCIAL_INVOICE';
                    if (formDataOrPayload.file && formDataOrPayload.file.name) {
                        fileName = formDataOrPayload.file.name;
                        fileSize = formDataOrPayload.file.size || 256000;
                    } else if (formDataOrPayload.fileName) {
                        fileName = formDataOrPayload.fileName;
                    }
                }

                // Sinh chuỗi SHA-256 hex 64 ký tự mô phỏng
                const pseudoHash = Array.from({ length: 64 }, (_, i) =>
                    ((fileName.charCodeAt(i % fileName.length) + i * 17 + Date.now()) % 16).toString(16)
                ).join('');

                const newDoc = normalizeRecord({
                    DocumentID: `DOC${Date.now().toString().slice(-4)}`,
                    ClaimID: claimId,
                    DocumentType: docType,
                    FilePath: `claims/2026/03/${claimId}/${fileName}`,
                    FileSize: fileSize,
                    FileHash: pseudoHash,
                    VerificationStatus: 'VERIFIED',
                    UploadedAt: new Date().toISOString()
                });

                if (target) {
                    target.documents = target.documents || [];
                    target.documents.push(newDoc);
                }

                return {
                    success: true,
                    isFallback: true,
                    message: 'Tải lên và xác thực mã băm SHA-256 chứng từ thành công (Chế độ Demo).',
                    data: newDoc
                };
            }
        },

        /**
         * Bí danh cho uploadClaimDocument
         */
        async uploadDocument(claimId, formDataOrPayload) {
            try {
                return await this.uploadClaimDocument(claimId, formDataOrPayload);
            } catch (error) {
                throw error;
            }
        },

        // ------------------------------------------------------------------------
        // E. DANH MỤC HỆ THỐNG (/api/catalogs/*)
        // ------------------------------------------------------------------------

        /**
         * Tra cứu danh sách cơ sở y tế (/api/catalogs/providers)
         * @param {Object} [filters] Bộ lọc ({ isCashless, keyword })
         * @returns {Promise<Object>}
         */
        async getProviders(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.isCashless !== undefined && filters.isCashless !== '') {
                    params.set('isCashless', String(filters.isCashless));
                }
                if (filters.keyword) {
                    params.set('keyword', filters.keyword);
                }
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/catalogs/providers${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                let list = DEMO_STORE.providers.map(normalizeRecord);
                if (filters.isCashless !== undefined && filters.isCashless !== '') {
                    const wantCashless = String(filters.isCashless) === 'true';
                    list = list.filter((p) => Boolean(p.IsCashlessNetwork) === wantCashless);
                }
                if (filters.keyword) {
                    const kw = filters.keyword.toLowerCase();
                    list = list.filter(
                        (p) =>
                            (p.ProviderName && p.ProviderName.toLowerCase().includes(kw)) ||
                            (p.Address && p.Address.toLowerCase().includes(kw))
                    );
                }
                return {
                    success: true,
                    total: list.length,
                    data: list,
                    isFallback: true
                };
            }
        },

        /**
         * Tra cứu danh sách doanh nghiệp bảo hiểm đối tác (/api/catalogs/insurers)
         * @returns {Promise<Object>}
         */
        async getInsurers() {
            try {
                const res = await this.request('/api/catalogs/insurers', { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                const list = DEMO_STORE.insurers.map(normalizeRecord);
                return {
                    success: true,
                    total: list.length,
                    data: list,
                    isFallback: true
                };
            }
        },

        /**
         * Tra cứu danh mục hợp đồng bảo hiểm tham chiếu (/api/catalogs/policies)
         * @param {Object} [filters] Bộ lọc ({ customerId, keyword })
         * @returns {Promise<Object>}
         */
        async getPolicies(filters = {}) {
            try {
                const params = new URLSearchParams();
                if (filters.customerId) params.set('customerId', filters.customerId);
                if (filters.keyword) params.set('keyword', filters.keyword);
                const qs = params.toString() ? `?${params.toString()}` : '';

                const res = await this.request(`/api/catalogs/policies${qs}`, { method: 'GET' });
                const list = Array.isArray(res.data) ? res.data.map(normalizeRecord) : [];
                return {
                    success: true,
                    total: list.length,
                    data: list
                };
            } catch (error) {
                let list = DEMO_STORE.policies.map(normalizeRecord);
                if (filters.customerId) {
                    list = list.filter((p) => p.customer_id === filters.customerId);
                }
                if (filters.keyword) {
                    const kw = filters.keyword.toLowerCase();
                    list = list.filter(
                        (p) =>
                            (p.PolicyNumber && p.PolicyNumber.toLowerCase().includes(kw)) ||
                            (p.InsurerPolicyNumber && p.InsurerPolicyNumber.toLowerCase().includes(kw)) ||
                            (p.CustomerName && p.CustomerName.toLowerCase().includes(kw))
                    );
                }
                return {
                    success: true,
                    total: list.length,
                    data: list,
                    isFallback: true
                };
            }
        }
    };

    // Xuất đối tượng PortalAPI ra phạm vi toàn cục (window)
    window.PortalAPI = PortalAPI;
})(window);
