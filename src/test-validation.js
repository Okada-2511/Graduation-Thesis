/**
 * @file test-validation.js
 * @description Kịch bản chạy thử nghiệm kiểm tra tính hợp lệ của hồ sơ bồi thường mẫu
 */

const { validateClaimBeforeDispatch } = require('./preValidationService');

// Dữ liệu mô phỏng khớp với bản ghi mẫu trong seed_data.sql
const sampleClaimData = {
    claim: {
        ClaimID: 'CLM001',
        ClaimNumber: 'CLM-20260310-0001',
        IncidentDate: '2026-03-08',
        ClaimAmount: 2500000,
        ClaimStatus: 'Received'
    },
    policy: {
        PolicyID: 'POL001',
        PolicyNumber: 'AFF-BV-2026-001',
        StartDate: '2026-01-01',
        EndDate: '2026-12-31',
        PolicyStatus: 'EFFECTIVE'
    },
    customer: {
        customer_id: 'CUS001',
        FullName: 'Nguyễn Văn An',
        IdentityNumber: '079088001234',
        ConsentAt: '2026-01-10T08:30:00+07:00',
        ConsentVersion: 'v1.0-2026'
    },
    medicalRecord: {
        RecordID: 'MED001',
        DiagnosisCode: 'K29.7',
        AdmissionDate: '2026-03-08',
        TreatmentType: 'OUTPATIENT'
    },
    expenses: [
        { ExpenseID: 'EXP001', ExpenseType: 'Khám chuyên khoa', RequestedAmount: 500000 },
        { ExpenseID: 'EXP002', ExpenseType: 'Thuốc kê đơn', RequestedAmount: 2000000 }
    ],
    documents: [
        {
            DocumentID: 'DOC001',
            DocumentType: 'FINANCIAL_INVOICE',
            FileHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
        },
        {
            DocumentID: 'DOC002',
            DocumentType: 'MEDICAL_PRESCRIPTION',
            FileHash: 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb'
        }
    ]
};

console.log('=== CHẠY KIỂM THỬ TIỀN KIỂM TRA HỒ SƠ HỢP LỆ ===');
try {
    const result = validateClaimBeforeDispatch(sampleClaimData);
    console.log('Kết quả kiểm tra:', result);
} catch (err) {
    console.error('Lỗi khi chạy kịch bản kiểm thử:', err);
}

console.log('\n=== CHẠY KIỂM THỬ KHI HỒ SƠ THIẾU HÓA ĐƠN VÀ LỆCH TIỀN ===');
try {
    const invalidClaimData = {
        ...sampleClaimData,
        claim: { ...sampleClaimData.claim, ClaimAmount: 3000000 }, // Khai 3 triệu nhưng chi phí chỉ có 2.5 triệu
        documents: [sampleClaimData.documents[1]] // Chỉ có toa thuốc, thiếu hóa đơn
    };
    const invalidResult = validateClaimBeforeDispatch(invalidClaimData);
    console.log('Kết quả kiểm tra:', invalidResult);
} catch (err) {
    console.error('Lỗi khi chạy kịch bản kiểm thử không hợp lệ:', err);
}

console.log('\n=== CHẠY KIỂM THỬ KHI TẤT CẢ CHỨNG TỪ ĐÃ TẢI LÊN BỊ REJECTED ===');
try {
    const allRejectedData = {
        ...sampleClaimData,
        documents: [
            { ...sampleClaimData.documents[0], VerificationStatus: 'REJECTED' }
        ]
    };
    const rejectedResult = validateClaimBeforeDispatch(allRejectedData);
    console.log('Kết quả kiểm tra:', rejectedResult);
    if (rejectedResult.isValid || !rejectedResult.errors.some((e) => e.includes('REJECTED'))) {
        throw new Error('Phải báo lỗi rõ ràng khi tất cả chứng từ bị REJECTED.');
    }
} catch (err) {
    console.error('Lỗi khi chạy kịch bản kiểm thử REJECTED:', err);
    process.exit(1);
}

