/**
 * @file preValidationService.js
 * @description Module tự động hóa tiền kiểm tra (Pre-validation Engine) hồ sơ bồi thường
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

/**
 * Các loại chứng từ tối thiểu bắt buộc
 */
const REQUIRED_DOC_TYPES = {
    FINANCIAL_INVOICE: 'FINANCIAL_INVOICE',       // Hóa đơn tài chính/Hóa đơn điện tử
    MEDICAL_RECORD: ['MEDICAL_PRESCRIPTION', 'DISCHARGE_PAPER', 'DISCHARGE_SUMMARY', 'MEDICAL_REPORT', 'DIAGNOSIS_REPORT', 'TEST_RESULT'] // Chứng từ y tế
};

/**
 * Định dạng ngày về DD/MM/YYYY theo ngày lịch địa phương (giá trị DATE từ PostgreSQL hoặc chuỗi YYYY-MM-DD)
 * @param {Date|string} rawDate Giá trị ngày
 * @returns {string}
 */
function formatDateVi(rawDate) {
    try {
        if (!rawDate) return 'Trống';
        if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
            const [y, m, d] = rawDate.slice(0, 10).split('-');
            return `${d}/${m}/${y}`;
        }
        const dt = rawDate instanceof Date ? rawDate : new Date(rawDate);
        if (Number.isNaN(dt.getTime())) return String(rawDate);
        const d = String(dt.getDate()).padStart(2, '0');
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        return `${d}/${m}/${dt.getFullYear()}`;
    } catch {
        return String(rawDate || '');
    }
}

/**
 * Kiểm tra tính hợp lệ của mã ICD-10 cơ bản (ví dụ: A00, K29.7, J00)
 * @param {string} code 
 * @returns {boolean}
 */
function isValidICD10(code) {
    if (!code || typeof code !== 'string') return false;
    const icdRegex = /^[A-Z][0-9]{2}(\.[0-9]{1,2})?$/;
    return icdRegex.test(code.trim().toUpperCase());
}

/**
 * Động cơ tiền kiểm tra hồ sơ (Pre-validation Engine)
 * Thực thi các kiểm tra sơ bộ trước khi đóng gói dữ liệu gửi sang Doanh nghiệp bảo hiểm
 * 
 * @param {Object} claimData Dữ liệu tổng hợp của hồ sơ bồi thường
 * @returns {Object} Kết quả tiền kiểm tra { isValid: boolean, errors: string[], warnings: string[] }
 */
function validateClaimBeforeDispatch(claimData) {
    const errors = [];
    const warnings = [];

    try {
        if (!claimData) {
            throw new Error('Dữ liệu hồ sơ bồi thường không được để trống.');
        }

        const { claim, policy, customer, medicalRecord, expenses, documents } = claimData;

        // -------------------------------------------------------------
        // 1. Kiểm tra tính hợp lệ của khách hàng & Đồng thuận dữ liệu (Nghị định 13)
        // -------------------------------------------------------------
        if (!customer) {
            errors.push('Không tìm thấy thông tin khách hàng đứng tên yêu cầu bồi thường.');
        } else {
            if (!customer.ConsentAt || !customer.ConsentVersion) {
                errors.push('Khách hàng chưa hoàn tất ký thỏa thuận đồng thuận chia sẻ dữ liệu cá nhân (Consent).');
            }
            if (!customer.IdentityNumber) {
                errors.push('Thiếu số định danh cá nhân (CCCD/CMND) của người được bảo hiểm.');
            }
        }

        // -------------------------------------------------------------
        // 2. Kiểm tra hiệu lực hợp đồng bảo hiểm
        // -------------------------------------------------------------
        if (!policy) {
            errors.push('Hồ sơ không gắn liền với hợp đồng bảo hiểm hợp lệ.');
        } else {
            if (policy.PolicyStatus !== 'EFFECTIVE') {
                errors.push(`Hợp đồng bảo hiểm không ở trạng thái hiệu lực (Hiện tại: ${policy.PolicyStatus}).`);
            }

            const incidentDate = new Date(claim.IncidentDate);
            const startDate = new Date(policy.StartDate);
            const endDate = new Date(policy.EndDate);

            if (incidentDate < startDate || incidentDate > endDate) {
                errors.push(`Ngày xảy ra sự kiện bảo hiểm (${formatDateVi(claim.IncidentDate)}) nằm ngoài thời hạn hợp đồng (${formatDateVi(policy.StartDate)} đến ${formatDateVi(policy.EndDate)}).`);
            }
        }

        // -------------------------------------------------------------
        // 3. Kiểm tra chẩn đoán y tế
        // -------------------------------------------------------------
        if (!medicalRecord) {
            errors.push('Thiếu thông tin bệnh án và chẩn đoán điều trị y tế.');
        } else {
            if (!medicalRecord.DiagnosisCode || !isValidICD10(medicalRecord.DiagnosisCode)) {
                errors.push(`Mã chẩn đoán bệnh (${medicalRecord.DiagnosisCode || 'Trống'}) không đúng định dạng ICD-10.`);
            }
            if (!medicalRecord.AdmissionDate) {
                errors.push('Thiếu ngày tiếp nhận khám/nhập viện.');
            }
        }

        // -------------------------------------------------------------
        // 4. Kiểm tra đối soát chi phí (ClaimExpense vs ClaimAmount)
        // -------------------------------------------------------------
        if (!expenses || expenses.length === 0) {
            errors.push('Hồ sơ chưa có bất kỳ khoản mục chi phí yêu cầu bồi thường nào.');
        } else {
            const totalExpense = expenses.reduce((sum, item) => sum + Number(item.RequestedAmount || 0), 0);
            const claimAmount = Number(claim.ClaimAmount || 0);

            // Cho phép sai số lệch 1 đồng do làm tròn
            if (Math.abs(totalExpense - claimAmount) > 1) {
                errors.push(`Tổng chi tiết các khoản chi phí (${totalExpense.toLocaleString('vi-VN')} đ) không khớp với tổng tiền yêu cầu (${claimAmount.toLocaleString('vi-VN')} đ).`);
            }
        }

        // -------------------------------------------------------------
        // 5. Kiểm tra danh mục chứng từ tối thiểu (ClaimDocument)
        // -------------------------------------------------------------
        if (!documents || documents.length === 0) {
            errors.push('Hồ sơ chưa được tải lên bất kỳ tài liệu hay chứng từ nào.');
        } else {
            // Loại trừ các chứng từ đã bị nhân viên đánh dấu REJECTED (Không hợp lệ)
            const validDocs = documents.filter(
                doc => String(doc.VerificationStatus || 'PENDING').toUpperCase() !== 'REJECTED'
            );

            if (validDocs.length === 0) {
                errors.push('Tất cả chứng từ đã tải lên đều bị đánh dấu không hợp lệ (REJECTED), vui lòng bổ sung chứng từ mới.');
            } else {
                const hasInvoice = validDocs.some(doc => doc.DocumentType === REQUIRED_DOC_TYPES.FINANCIAL_INVOICE);
                if (!hasInvoice) {
                    errors.push('Thiếu hóa đơn tài chính / hóa đơn điện tử hợp lệ (Bắt buộc đối với thanh toán hoàn trả).');
                }

                const hasMedicalDoc = validDocs.some(doc => REQUIRED_DOC_TYPES.MEDICAL_RECORD.includes(doc.DocumentType));
                if (!hasMedicalDoc) {
                    errors.push('Thiếu chứng từ y tế hợp lệ (Toa thuốc, Giấy ra viện hoặc Bệnh án).');
                }
            }

            const rejectedDocs = documents.filter(
                doc => String(doc.VerificationStatus || '').toUpperCase() === 'REJECTED'
            );
            if (rejectedDocs.length > 0) {
                warnings.push(`Có ${rejectedDocs.length} chứng từ bị đánh dấu không hợp lệ, vui lòng kiểm tra hoặc yêu cầu bổ sung bản thay thế.`);
            }

            const pendingDocs = documents.filter(
                doc => String(doc.VerificationStatus || 'PENDING').toUpperCase() === 'PENDING'
            );
            if (pendingDocs.length > 0) {
                warnings.push(`Còn ${pendingDocs.length} chứng từ đang ở trạng thái chờ nhân viên xác minh. Khuyến nghị xác thực trước khi gửi sang DNBH.`);
            }

            // Cảnh báo nếu có chứng từ chưa được xác minh mã băm toàn vẹn
            const hasUnverifiedDocs = validDocs.some(doc => !doc.FileHash || doc.FileHash.length !== 64);
            if (hasUnverifiedDocs) {
                warnings.push('Một số tệp đính kèm chưa hoàn tất tính toán mã băm SHA-256 bảo đảm tính toàn vẹn.');
            }
        }

        return {
            isValid: errors.length === 0,
            errors,
            warnings,
            suggestedNextStatus: errors.length === 0 ? 'Ready to Submit' : 'Pending Docs'
        };

    } catch (error) {
        // Xử lý lỗi ngoại lệ an toàn, ghi log và trả về trạng thái không hợp lệ
        console.error('Lỗi ngoại lệ trong quá trình tiền kiểm tra hồ sơ bồi thường:', error);
        return {
            isValid: false,
            errors: [`Lỗi hệ thống khi kiểm tra: ${error.message}`],
            warnings: [],
            suggestedNextStatus: 'Pending Docs'
        };
    }
}

module.exports = {
    validateClaimBeforeDispatch,
    isValidICD10,
    REQUIRED_DOC_TYPES
};

