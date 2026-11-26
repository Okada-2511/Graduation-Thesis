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
        // 1. Lấy thông tin Claim, Hợp đồng, Khách hàng, Đơn vị bảo hiểm và Nhân viên xử lý
        const claimSql = `  
            SELECT 
                c.*,
                p.policy_id AS policy_ref_id, p.PolicyNumber, p.InsurerPolicyNumber,
                p.StartDate AS PolicyStartDate, p.EndDate AS PolicyEndDate,
                p.PolicyStatus, p.CreatedAt AS PolicyCreatedAt, p.LastSyncedAt AS PolicyLastSyncedAt,
                cust.customer_id, cust.FullName AS CustomerName, cust.DateOfBirth AS CustomerDOB,
                cust.Phone AS CustomerPhone, cust.Email AS CustomerEmail, cust.Address AS CustomerAddress,
                cust.IdentityNumber, cust.ConsentAt, cust.ConsentVersion,
                ins.insurer_id AS insurer_ref_id, ins.InsurerCode, ins.InsurerName,
                ins.ContactEmail AS InsurerEmail, ins.InsurerStatus,
                emp_create.FullName AS CreatedByName,
                emp_assign.FullName AS AssignedToName,
                emp_assign.Department AS AssignedToDepartment
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id = p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id = ins.insurer_id
            LEFT JOIN Employee emp_create ON c.created_by = emp_create.employee_id
            LEFT JOIN Employee emp_assign ON c.AssignedTo = emp_assign.employee_id
            WHERE c.claim_id = $1;
        `;
        const claimResult = await db.query(claimSql, [claimId]);

        if (claimResult.rows.length === 0) {
            return null;
        }

        const raw = claimResult.rows[0];

        // 2. Lấy thông tin y tế (MedicalRecord) kèm thông tin Cơ sở y tế (HealthcareProvider)
        const medSql = `
            SELECT 
                m.*,
                hp.ProviderName, hp.ProviderType, hp.Address AS ProviderAddress,
                hp.Phone AS ProviderPhone, hp.IsCashlessNetwork, hp.ProviderStatus
            FROM MedicalRecord m
            LEFT JOIN HealthcareProvider hp ON m.provider_id = hp.provider_id
            WHERE m.claim_id = $1
            ORDER BY m.record_id ASC;
        `;
        const medResult = await db.query(medSql, [claimId]);

        // 3. Lấy danh sách chi phí (ClaimExpense)
        const expSql = `SELECT * FROM ClaimExpense WHERE claim_id = $1 ORDER BY expense_id ASC;`;
        const expResult = await db.query(expSql, [claimId]);

        // 4. Lấy danh sách chứng từ (ClaimDocument) kèm tên người xác minh
        const docSql = `
            SELECT 
                d.*,
                emp_ver.FullName AS VerifiedByName
            FROM ClaimDocument d
            LEFT JOIN Employee emp_ver ON d.VerifiedBy = emp_ver.employee_id
            WHERE d.claim_id = $1
            ORDER BY d.UploadedAt ASC, d.document_id ASC;
        `;
        const docResult = await db.query(docSql, [claimId]);

        // 5. Lấy lịch sử xử lý (ClaimHistory)
        const hisSql = `SELECT * FROM ClaimHistory WHERE claim_id = $1 ORDER BY ChangedAt DESC, history_id DESC;`;
        const hisResult = await db.query(hisSql, [claimId]);

        // 6. Lấy danh sách yêu cầu bổ sung chứng từ từ DNBH (InfoRequest)
        let infoRequests = [];
        try {
            const infoReqSql = `
                SELECT *
                FROM InfoRequest
                WHERE claim_id = $1
                ORDER BY RequestedAt DESC;
            `;
            const infoReqRes = await db.query(infoReqSql, [claimId]);
            infoRequests = infoReqRes.rows.map(r => ({
                InfoRequestID: r.request_id || r.inforequestid,
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                SubmissionID: r.submission_id || r.submissionid,
                RequestContent: r.requestcontent,
                RequestedAt: r.requestedat,
                DueDate: r.duedate,
                InfoRequestStatus: r.inforequeststatus,
                ResolvedAt: r.resolvedat
            }));
        } catch (infoErr) {
            console.warn('Cảnh báo khi truy vấn InfoRequest:', infoErr.message);
        }

        // 7. Lấy danh sách kết quả phản hồi thẩm định từ DNBH (InsurerResponse + ClaimSubmission)
        let insurerResponses = [];
        try {
            const respSql = `
                SELECT 
                    ir.*,
                    cs.InsurerClaimRef,
                    cs.SubmissionStatus,
                    cs.SubmittedAt,
                    cs.AttemptNo
                FROM InsurerResponse ir
                JOIN ClaimSubmission cs ON ir.submission_id = cs.submission_id
                WHERE cs.claim_id = $1
                ORDER BY ir.ReceivedAt DESC, ir.response_id DESC;
            `;
            const respRes = await db.query(respSql, [claimId]);
            insurerResponses = respRes.rows.map(r => ({
                ResponseID: r.response_id || r.responseid,
                SubmissionID: r.submission_id || r.submissionid,
                InsurerClaimRef: r.insurerclaimref,
                SubmissionStatus: r.submissionstatus,
                SubmittedAt: r.submittedat,
                AttemptNo: r.attemptno,
                Decision: r.decision,
                ApprovedAmount: r.approvedamount,
                RejectedAmount: r.rejectedamount,
                Reason: r.reason,
                ReceivedAt: r.receivedat
            }));
        } catch (respErr) {
            console.warn('Cảnh báo khi truy vấn InsurerResponse:', respErr.message);
        }

        // 8. Lấy danh sách lịch sử các lượt gửi hồ sơ sang DNBH (ClaimSubmission - Outbound)
        let claimSubmissions = [];
        try {
            const subSql = `
                SELECT *
                FROM ClaimSubmission
                WHERE claim_id = $1
                ORDER BY AttemptNo DESC, submission_id DESC;
            `;
            const subRes = await db.query(subSql, [claimId]);
            claimSubmissions = subRes.rows.map(r => ({
                SubmissionID: r.submission_id || r.submissionid,
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                InsurerID: (r.insurer_id || r.insurerid || '').trim(),
                InsurerClaimRef: r.insurerclaimref,
                IdempotencyKey: r.idempotencykey,
                AttemptNo: Number(r.attemptno || 1),
                SubmissionStatus: r.submissionstatus,
                SubmittedAt: r.submittedat,
                NextRetryAt: r.nextretryat,
                CallbackReceivedAt: r.callbackreceivedat,
                ErrorMessage: r.errormessage
            }));
        } catch (subErr) {
            console.warn('Cảnh báo khi truy vấn ClaimSubmission:', subErr.message);
        }

        const primaryMed = medResult.rows[0] || null;

        return {
            claim: {
                ClaimID: (raw.claim_id || raw.claimid || '').trim(),
                ClaimNumber: raw.claimnumber,
                ClaimType: raw.claimtype,
                ClaimDate: raw.claimdate,
                IncidentDate: raw.incidentdate,
                ClaimAmount: raw.claimamount,
                ClaimStatus: raw.claimstatus,
                Description: raw.description,
                ReceivedChannel: raw.receivedchannel,
                CreatedBy: (raw.created_by || raw.createdby || '').trim(),
                CreatedByName: raw.createdbyname || null,
                AssignedTo: raw.assignedto ? raw.assignedto.trim() : null,
                AssignedToName: raw.assignedtoname || null,
                AssignedToDepartment: raw.assignedtodepartment || null,
                InsurerClaimRef: raw.insurerclaimref
            },
            policy: {
                PolicyID: (raw.policy_id || raw.policy_ref_id || raw.policyid || '').trim(),
                PolicyNumber: raw.policynumber,
                InsurerPolicyNumber: raw.insurerpolicynumber,
                StartDate: raw.policystartdate,
                EndDate: raw.policyenddate,
                PolicyStatus: raw.policystatus,
                CreatedAt: raw.policycreatedat,
                LastSyncedAt: raw.policylastsyncedat
            },
            customer: {
                customer_id: (raw.customer_id || '').trim(),
                FullName: raw.customername,
                DateOfBirth: raw.customerdob,
                Phone: raw.customerphone,
                Email: raw.customeremail,
                Address: raw.customeraddress,
                IdentityNumber: raw.identitynumber,
                ConsentAt: raw.consentat,
                ConsentVersion: raw.consentversion
            },
            insurer: {
                InsurerID: (raw.insurer_id || raw.insurer_ref_id || raw.insurerid || '').trim(),
                InsurerCode: raw.insurercode,
                InsurerName: raw.insurername,
                ContactEmail: raw.insureremail,
                InsurerStatus: raw.insurerstatus
            },
            medicalRecord: primaryMed ? {
                RecordID: (primaryMed.record_id || primaryMed.recordid || '').trim(),
                ProviderID: (primaryMed.provider_id || primaryMed.providerid || '').trim(),
                ProviderName: primaryMed.providername,
                ProviderType: primaryMed.providertype,
                ProviderAddress: primaryMed.provideraddress,
                ProviderPhone: primaryMed.providerphone,
                IsCashlessNetwork: primaryMed.iscashlessnetwork,
                ProviderStatus: primaryMed.providerstatus,
                DiagnosisCode: primaryMed.diagnosiscode,
                DiagnosisDescription: primaryMed.diagnosisdescription,
                AdmissionDate: primaryMed.admissiondate,
                DischargeDate: primaryMed.dischargedate,
                TreatmentType: primaryMed.treatmenttype
            } : null,
            expenses: expResult.rows.map(r => ({
                ExpenseID: (r.expense_id || r.expenseid || '').trim(),
                ExpenseType: r.expensetype,
                BenefitCode: r.benefitcode,
                RequestedAmount: r.requestedamount,
                EligibleAmount: r.eligibleamount,
                ApprovedAmount: r.approvedamount,
                RejectedAmount: r.rejectedamount,
                Reason: r.reason
            })),
            documents: docResult.rows.map(r => ({
                DocumentID: (r.document_id || r.documentid || '').trim(),
                DocumentType: r.documenttype,
                FilePath: r.filepath,
                MimeType: r.mimetype,
                FileSize: r.filesize,
                FileHash: r.filehash,
                Source: r.source,
                UploadedAt: r.uploadedat,
                VerificationStatus: r.verificationstatus,
                VerifiedBy: r.verifiedby ? r.verifiedby.trim() : null,
                VerifiedByName: r.verifiedbyname || null,
                VerifiedAt: r.verifiedat,
                SentToInsurerAt: r.senttoinsurerat
            })),
            history: hisResult.rows.map(r => ({
                HistoryID: (r.history_id || r.historyid || '').trim(),
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                ActorType: r.actortype,
                ActorID: r.actorid ? r.actorid.trim() : null,
                OldStatus: r.oldstatus,
                NewStatus: r.newstatus,
                Note: r.note,
                ChangedAt: r.changedat
            })),
            infoRequests,
            insurerResponses,
            claimSubmissions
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
        const newStatus = validationResult.isValid ? 'PreValidationOk' : 'NeedMoreInfo';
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
            const hisMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(history_id FROM 4) AS INTEGER)), 0) AS max_num
                 FROM ClaimHistory WHERE history_id ~ '^HIS[0-9]+$';`
            );
            const nextHisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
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

