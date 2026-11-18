/**
 * @file claimService.js
 * @description Quản lý nghiệp vụ hồ sơ bồi thường, liên kết Pre-validation và State Machine
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const db = require('../config/database');
const { validateClaimBeforeDispatch } = require('../preValidationService');

/**
 * Lấy toàn bộ thông tin chi tiết của một hồ sơ bồi thường (UC26)
 * @param {string} claimId Mã định danh hồ sơ
 * @returns {Promise<Object>} Dữ liệu hợp nhất của hồ sơ
 */
async function getClaimDetails(claimId) {
    try {
        // 1. Lấy thông tin Claim, Hợp đồng và Khách hàng
        const claimSql = `  
            SELECT 
                c.*,
                p.PolicyNumber, p.InsurerPolicyNumber, p.StartDate AS PolicyStartDate, 
                p.EndDate AS PolicyEndDate, p.PolicyStatus,
                cust.customer_id, cust.FullName AS CustomerName, cust.Phone AS CustomerPhone, 
                cust.IdentityNumber, cust.ConsentAt, cust.ConsentVersion,
                ins.InsurerCode, ins.InsurerName
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id= p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id= ins.insurer_id
            WHERE c.claim_id = $1;
        `;
        const claimResult = await db.query(claimSql, [claimId]);

        if (claimResult.rows.length === 0) {
            return null;
        }

        const raw = claimResult.rows[0];

        // 2. Lấy thông tin y tế (MedicalRecord)
        const medSql = `SELECT * FROM MedicalRecord WHERE claim_id = $1 LIMIT 1;`;
        const medResult = await db.query(medSql, [claimId]);

        // 3. Lấy danh sách chi phí (ClaimExpense)
        const expSql = `SELECT * FROM ClaimExpense WHERE claim_id = $1 ORDER BY  expense_id ASC;`;
        const expResult = await db.query(expSql, [claimId]);

        // 4. Lấy danh sách chứng từ (ClaimDocument)
        const docSql = `SELECT * FROM ClaimDocument WHERE claim_id = $1 ORDER BY UploadedAt ASC;`;
        const docResult = await db.query(docSql, [claimId]);

        // 5. Lấy lịch sử xử lý (ClaimHistory)
        const hisSql = `SELECT * FROM ClaimHistory WHERE claim_id = $1 ORDER BY ChangedAt DESC;`;
        const hisResult = await db.query(hisSql, [claimId]);

        return {
            claim: {
                ClaimID: raw.claimid,
                ClaimNumber: raw.claimnumber,
                ClaimType: raw.claimtype,
                ClaimDate: raw.claimdate,
                IncidentDate: raw.incidentdate,
                ClaimAmount: raw.claimamount,
                ClaimStatus: raw.claimstatus,
                Description: raw.description,
                ReceivedChannel: raw.receivedchannel,
                CreatedBy: raw.createdby,
                AssignedTo: raw.assignedto,
                InsurerClaimRef: raw.insurerclaimref
            },
            policy: {
                PolicyID: raw.policyid,
                PolicyNumber: raw.policynumber,
                InsurerPolicyNumber: raw.insurerpolicynumber,
                StartDate: raw.policystartdate,
                EndDate: raw.policyenddate,
                PolicyStatus: raw.policystatus
            },
            customer: {
                customer_id: raw.customer_id,
                FullName: raw.customername,
                Phone: raw.customerphone,
                IdentityNumber: raw.identitynumber,
                ConsentAt: raw.consentat,
                ConsentVersion: raw.consentversion
            },
            insurer: {
                InsurerID: raw.insurerid,
                InsurerCode: raw.insurercode,
                InsurerName: raw.insurername
            },
            medicalRecord: medResult.rows[0] ? {
                RecordID: medResult.rows[0].recordid,
                ProviderID: medResult.rows[0].providerid,
                DiagnosisCode: medResult.rows[0].diagnosiscode,
                DiagnosisDescription: medResult.rows[0].diagnosisdescription,
                AdmissionDate: medResult.rows[0].admissiondate,
                DischargeDate: medResult.rows[0].dischargedate,
                TreatmentType: medResult.rows[0].treatmenttype
            } : null,
            expenses: expResult.rows.map(r => ({
                ExpenseID: r.expenseid,
                ExpenseType: r.expensetype,
                RequestedAmount: r.requestedamount,
                EligibleAmount: r.eligibleamount,
                ApprovedAmount: r.approvedamount,
                RejectedAmount: r.rejectedamount
            })),
            documents: docResult.rows.map(r => ({
                DocumentID: r.documentid,
                DocumentType: r.documenttype,
                FilePath: r.filepath,
                FileSize: r.filesize,
                FileHash: r.filehash,
                VerificationStatus: r.verificationstatus
            })),
            history: hisResult.rows
        };

    } catch (error) {
        console.error('Lỗi khi truy xuất chi tiết hồ sơ bồi thường:', error.message);
        throw error;
    }
}

/**
 * Thực hiện tiền kiểm tra và tự động cập nhật trạng thái hồ sơ bồi thường
 * @param {string} claimId Mã định danh hồ sơ
 * @param {string} actorId Mã nhân viên hoặc 'System'
 * @returns {Promise<Object>} Kết quả kiểm tra và trạng thái mới
 */
async function validateAndUpdateClaimStatus(claimId, actorId = 'System') {
    const client = await db.getClient();
    try {
        const claimData = await getClaimDetails(claimId);
        if (!claimData) {
            throw new Error(`Không tìm thấy hồ sơ bồi thường với ID: ${claimId}`);
        }

        // Chạy engine tiền kiểm tra sơ bộ
        const validationResult = validateClaimBeforeDispatch(claimData);
        const newStatus = validationResult.suggestedNextStatus;
        const oldStatus = claimData.claim.ClaimStatus;

        // Chỉ cập nhật DB nếu trạng thái có sự thay đổi
        if (oldStatus !== newStatus) {
            await client.query('BEGIN');

            // 1. Cập nhật trạng thái hồ sơ trong bảng Claim
            await client.query(
                `UPDATE Claim SET ClaimStatus = $1 WHERE claim_id = $2;`,
                [newStatus, claimId]
            );

            // 2. Ghi nhật ký vào ClaimHistory
            const nextHisId = `HIS${Date.now().toString().slice(-3)}`;
            const note = validationResult.isValid
                ? 'Hồ sơ đã vượt qua tiền kiểm tra sơ bộ, đạt điều kiện gửi nhà bảo hiểm'
                : `Hồ sơ cần bổ sung: ${validationResult.errors.join('; ')}`;

            await client.query(
                `INSERT INTO ClaimHistory (
                    history_id, claim_id, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP);`,
                [nextHisId, claimId, 'System', actorId, oldStatus, newStatus, note]
            );

            await client.query('COMMIT');
        }

        return {
            claimId,
            oldStatus,
            newStatus,
            validationResult
        };

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Lỗi khi thực hiện tiền kiểm tra và cập nhật trạng thái hồ sơ:', error.message);
        throw error;
    } finally {
        client.release();
    }
}

module.exports = {
    getClaimDetails,
    validateAndUpdateClaimStatus
};

