/**
 * @file portalService.js
 * @description Dịch vụ nghiệp vụ mở rộng cho Affina Reimbursement Portal (PostgreSQL Only):
 *              - Thống kê Dashboard KPIs & theo Doanh nghiệp Bảo hiểm
 *              - Khởi tạo hồ sơ bồi thường mới (Claim + MedicalRecord + ClaimExpense + ClaimHistory)
 *              - Chuyển hồ sơ sang Doanh nghiệp bảo hiểm (ClaimSubmission + IntegrationLog)
 *              - Ghi nhận kết quả thẩm định từ DNBH (InsurerResponse + InfoRequest)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const crypto = require('crypto');
const db = require('../config/database');
const tabularFileService = require('./tabularFileService');

/**
 * Chuẩn hóa tên trạng thái về định dạng chuẩn của Portal
 * @param {string} rawStatus Trạng thái thô trong DB
 * @returns {string} Trạng thái chuẩn hóa
 */
function normalizeClaimStatus(rawStatus) {
    const s = String(rawStatus || '').trim();
    const map = {
        'Received': 'Received',
        'RECEIVED': 'Received',
        'PreValidationOk': 'PreValidationOk',
        'Ready to Submit': 'PreValidationOk',
        'READY TO SUBMIT': 'PreValidationOk',
        'NeedMoreInfo': 'NeedMoreInfo',
        'Need_More_Info': 'NeedMoreInfo',
        'NEED_MORE_INFO': 'NeedMoreInfo',
        'Pending Docs': 'NeedMoreInfo',
        'PENDING DOCS': 'NeedMoreInfo',
        'SubmittedToInsurer': 'SubmittedToInsurer',
        'Submitted': 'SubmittedToInsurer',
        'Approved': 'Approved',
        'APPROVED': 'Approved',
        'Partially Approved': 'PartiallyApproved',
        'Partially approved': 'PartiallyApproved',
        'Partially_Approved': 'PartiallyApproved',
        'PartiallyApproved': 'PartiallyApproved',
        'PARTIALLY_APPROVED': 'PartiallyApproved',
        'Rejected': 'Rejected',
        'REJECTED': 'Rejected',
        'Failed_Submission': 'FailedSubmission',
        'FailedSubmission': 'FailedSubmission'
    };
    return map[s] || s || 'Received';
}

/**
 * Đồng bộ bộ đếm Sequence cho 4 bảng tích hợp DNBH (IDENTITY) để tránh lỗi trùng khóa chính
 * khi cơ sở dữ liệu được nạp dữ liệu mẫu bằng OVERRIDING SYSTEM VALUE
 * @param {Object} client Kết nối PostgreSQL trong transaction hiện hành
 */
async function syncIntegrationSequences(client) {
    try {
        const targets = [
            { table: 'claimsubmission', col: 'submission_id' },
            { table: 'insurerresponse', col: 'response_id' },
            { table: 'inforequest', col: 'request_id' },
            { table: 'integrationlog', col: 'log_id' }
        ];
        for (const t of targets) {
            await client.query(
                `SELECT setval(
                    pg_get_serial_sequence('${t.table}', '${t.col}'),
                    COALESCE((SELECT MAX(${t.col}) FROM ${t.table}), 1),
                    (SELECT COUNT(*) > 0 FROM ${t.table})
                );`
            );
        }
    } catch (error) {
        console.warn('Cảnh báo khi đồng bộ Sequence các bảng tích hợp DNBH:', error.message);
    }
}

/**
 * Lấy số liệu thống kê tổng quan cho Portal Dashboard trực tiếp từ PostgreSQL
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

        // 2. Truy vấn tổng số tiền đã được DNBH phê duyệt
        const approvedSql = `
            SELECT 
                COALESCE(
                    (SELECT SUM(ApprovedAmount) FROM InsurerResponse WHERE UPPER(Decision) IN ('APPROVED', 'PARTIALLY APPROVED', 'PARTIALLY_APPROVED')),
                    (SELECT SUM(ApprovedAmount) FROM ClaimExpense),
                    0
                )::NUMERIC AS total_approved;
        `;
        const approvedRes = await db.query(approvedSql);

        // 3. Truy vấn danh sách 10 hồ sơ gần đây nhất
        const recentSql = `
            SELECT 
                c.claim_id, c.ClaimNumber, c.ClaimType, c.ClaimDate, c.IncidentDate,
                c.ClaimAmount, c.ClaimStatus, c.InsurerClaimRef, c.Description,
                p.policy_id, p.PolicyNumber,
                cust.FullName AS CustomerName,
                ins.insurer_id, ins.InsurerName, ins.InsurerCode,
                COALESCE(
                    (SELECT SUM(ce.ApprovedAmount) FROM ClaimExpense ce WHERE ce.claim_id = c.claim_id),
                    0
                ) AS ApprovedAmount
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id = p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id = ins.insurer_id
            ORDER BY c.ClaimDate DESC, c.claim_id DESC
            LIMIT 10;
        `;
        const recentRes = await db.query(recentSql);

        // 4. Truy vấn thống kê theo từng Doanh nghiệp bảo hiểm (Insurer)
        const insurerSql = `
            SELECT 
                ins.insurer_id,
                ins.InsurerCode,
                ins.InsurerName,
                COUNT(c.claim_id)::INT AS total_claims,
                COALESCE(SUM(c.ClaimAmount), 0)::NUMERIC AS total_requested_amount,
                COALESCE(SUM(
                    CASE WHEN c.ClaimStatus IN ('Approved', 'APPROVED') THEN c.ClaimAmount ELSE 0 END
                ), 0)::NUMERIC AS total_approved_amount,
                COUNT(CASE WHEN c.ClaimStatus IN ('Approved', 'APPROVED') THEN 1 END)::INT AS approved_count,
                COUNT(CASE WHEN c.ClaimStatus IN ('Rejected', 'REJECTED') THEN 1 END)::INT AS rejected_count,
                COUNT(CASE WHEN c.ClaimStatus NOT IN ('Approved', 'APPROVED', 'Rejected', 'REJECTED') AND c.claim_id IS NOT NULL THEN 1 END)::INT AS pending_count
            FROM Insurer ins
            LEFT JOIN Claim c ON ins.insurer_id = c.insurer_id
            GROUP BY ins.insurer_id, ins.InsurerCode, ins.InsurerName
            ORDER BY ins.InsurerName ASC;
        `;
        const insurerRes = await db.query(insurerSql);

        const statusCounts = {
            Received: 0,
            PreValidationOk: 0,
            NeedMoreInfo: 0,
            SubmittedToInsurer: 0,
            Approved: 0,
            PartiallyApproved: 0,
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
            ClaimID: (r.claim_id || r.claimid || r.ClaimID || '').trim(),
            ClaimNumber: r.claimnumber || r.ClaimNumber,
            ClaimType: r.claimtype || r.ClaimType,
            ClaimDate: r.claimdate || r.ClaimDate,
            IncidentDate: r.incidentdate || r.IncidentDate,
            ClaimAmount: Number(r.claimamount || r.ClaimAmount || 0),
            ApprovedAmount: Number(r.approvedamount || r.ApprovedAmount || 0),
            ClaimStatus: normalizeClaimStatus(r.claimstatus || r.ClaimStatus),
            InsurerClaimRef: r.insurerclaimref || r.InsurerClaimRef,
            Description: r.description || r.Description,
            PolicyID: (r.policy_id || r.policyid || r.PolicyID || '').trim(),
            PolicyNumber: r.policynumber || r.PolicyNumber,
            CustomerName: r.customername || r.CustomerName,
            InsurerID: (r.insurer_id || r.insurerid || r.InsurerID || '').trim(),
            InsurerName: r.insurername || r.InsurerName,
            InsurerCode: r.insurercode || r.InsurerCode
        }));

        const insurerStats = insurerRes.rows.map(r => ({
            InsurerID: (r.insurer_id || r.insurerid || r.InsurerID || '').trim(),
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
            totalClaims,
            statusCounts,
            receivedCount: statusCounts.Received,
            preValidationOkCount: statusCounts.PreValidationOk,
            needMoreInfoCount: statusCounts.NeedMoreInfo,
            submittedToInsurerCount: statusCounts.SubmittedToInsurer,
            approvedCount: statusCounts.Approved + statusCounts.PartiallyApproved,
            partiallyApprovedCount: statusCounts.PartiallyApproved,
            rejectedCount: statusCounts.Rejected,
            totalRequestedAmount,
            totalClaimAmount: totalRequestedAmount,
            totalApprovedAmount,
            recentClaims,
            insurerStats,
            byInsurer: insurerStats
        };
    } catch (error) {
        console.error('Lỗi khi truy vấn PostgreSQL cho Dashboard:', error.message);
        throw error;
    }
}

/**
 * Khởi tạo hồ sơ bồi thường mới trực tiếp trong PostgreSQL
 * (tạo đồng thời Claim, MedicalRecord, danh sách ClaimExpense và ghi ClaimHistory)
 * @param {Object} payload Dữ liệu đầu vào từ Portal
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
        expenses = []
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
                RequestedAmount: Number(payload.claimAmount || payload.ClaimAmount || 0)
            }
        ];

    const calculatedAmount = normalizedExpenses.reduce((sum, e) => sum + Number(e.RequestedAmount || 0), 0);
    const resolvedClaimAmount = Number(payload.claimAmount || payload.ClaimAmount || calculatedAmount || 0);

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // 1. Tìm thông tin hợp đồng để lấy InsurerID
        const polRes = await client.query(
            `SELECT p.policy_id, p.PolicyNumber, p.insurer_id, cust.FullName AS CustomerName, ins.InsurerName
             FROM InsurancePolicy p
             JOIN customer cust ON p.customer_id = cust.customer_id
             JOIN Insurer ins ON p.insurer_id = ins.insurer_id
             WHERE p.policy_id = $1 LIMIT 1;`,
            [resolvedPolicyId]
        );

        const policyRow = polRes.rows[0];
        if (!policyRow) {
            const notFoundErr = new Error(`Không tìm thấy hợp đồng bảo hiểm với mã ${resolvedPolicyId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }
        const resolvedInsurerId = String(insurerId || InsurerID || policyRow.insurer_id || policyRow.insurerid || '').trim();

        // 2. Sinh mã định danh CHAR(6) cho ClaimID
        const maxClaimRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(claim_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM Claim WHERE claim_id ~ '^CLM[0-9]+$';`
        );
        const nextClaimIdx = Number(maxClaimRes.rows[0]?.max_num || 0) + 1;
        const claimId = `CLM${String(nextClaimIdx).padStart(3, '0')}`;
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const claimNumber = `CLM-${dateStr}-${String(nextClaimIdx).padStart(4, '0')}`;

        // 3. Thêm bản ghi vào bảng Claim
        await client.query(
            `INSERT INTO Claim (
                claim_id, policy_id, insurer_id, ClaimNumber, InsurerClaimRef,
                ClaimType, ClaimDate, IncidentDate, ClaimAmount, ClaimStatus,
                Description, ReceivedChannel, created_by, AssignedTo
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
        const medMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(record_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM MedicalRecord WHERE record_id ~ '^MED[0-9]+$';`
        );
        const recordId = `MED${String(Number(medMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;

        await client.query(
            `INSERT INTO MedicalRecord (
                record_id, claim_id, provider_id, DiagnosisCode, DiagnosisDescription,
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
        const expMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(expense_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM ClaimExpense WHERE expense_id ~ '^EXP[0-9]+$';`
        );
        let expBase = Number(expMaxRes.rows[0]?.max_num || 0);
        const insertedExpenses = [];

        for (const item of normalizedExpenses) {
            expBase += 1;
            const expenseId = `EXP${String(expBase).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO ClaimExpense (
                    expense_id, claim_id, ExpenseType, BenefitCode, RequestedAmount,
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
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(history_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM ClaimHistory WHERE history_id ~ '^HIS[0-9]+$';`
        );
        const historyId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;

        await client.query(
            `INSERT INTO ClaimHistory (
                history_id, claim_id, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Employee', $3, NULL, 'Received', $4, CURRENT_TIMESTAMP);`,
            [
                historyId,
                claimId,
                resolvedCreatedBy,
                'Hồ sơ bồi thường mới được khởi tạo qua Portal'
            ]
        );

        await client.query('COMMIT');

        return {
            ClaimID: claimId,
            ClaimNumber: claimNumber,
            PolicyID: resolvedPolicyId,
            PolicyNumber: policyRow.policynumber,
            CustomerName: policyRow.customername,
            InsurerID: resolvedInsurerId,
            InsurerName: policyRow.insurername,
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
        console.error('Lỗi khi tạo hồ sơ bồi thường trong PostgreSQL:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Gửi hồ sơ đã qua tiền kiểm sang Doanh nghiệp bảo hiểm (ClaimSubmission) trong PostgreSQL
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {Object} [options={}] Tùy chọn người thực hiện và ghi chú
 * @returns {Promise<Object>} Kết quả chuyển hồ sơ
 */
async function submitClaimToInsurer(claimId, options = {}) {
    const actorId = String(options.actorId || options.employeeId || 'EMP003').trim();
    const noteInput = options.note || '';
    const forceResubmit = Boolean(options.forceResubmit);

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // Đảm bảo bộ đếm Sequence các bảng tích hợp luôn đồng bộ với MAX(id)
        await syncIntegrationSequences(client);

        const claimRes = await client.query(
            `SELECT c.*, ins.InsurerCode, ins.InsurerName, ins.ApiBaseUrl
             FROM Claim c
             JOIN Insurer ins ON c.insurer_id = ins.insurer_id
             WHERE c.claim_id = $1 FOR UPDATE;`,
            [claimId]
        );

        if (claimRes.rows.length === 0) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const claimRow = claimRes.rows[0];
        const oldStatus = claimRow.claimstatus || claimRow.ClaimStatus;
        const normOldStatus = normalizeClaimStatus(oldStatus);
        const insurerId = String(claimRow.insurer_id || claimRow.insurerid || claimRow.InsurerID || '').trim();
        const insurerCode = claimRow.insurercode || 'INS';
        const insurerName = claimRow.insurername || 'Doanh nghiệp bảo hiểm';

        // Kiểm tra các lượt gửi hiện có của hồ sơ để chống gửi trùng hoặc đồng bộ trạng thái Mức 2
        const existingSubRes = await client.query(
            `SELECT *
             FROM ClaimSubmission
             WHERE claim_id = $1
             ORDER BY AttemptNo DESC, submission_id DESC;`,
            [claimId]
        );
        const latestSub = existingSubRes.rows[0] || null;
        const maxAttemptNo = existingSubRes.rows.reduce(
            (max, row) => Math.max(max, Number(row.attemptno || 0)),
            0
        );
        const latestSubStatus = String(latestSub?.submissionstatus || '').toUpperCase();
        const hasActiveSubmission = Boolean(
            latestSub && (latestSubStatus === 'SENT' || latestSubStatus === 'ACKNOWLEDGED')
        );

        // Nếu hồ sơ đã gửi sang DNBH và đang chờ kết quả phản hồi -> trả về trạng thái hiện có (chống gửi trùng)
        if (normOldStatus === 'SubmittedToInsurer' && hasActiveSubmission && !forceResubmit) {
            await client.query('COMMIT');
            return {
                claimId,
                oldStatus,
                newStatus: 'SubmittedToInsurer',
                insurerClaimRef: claimRow.insurerclaimref || latestSub.insurerclaimref,
                submissionId: latestSub.submission_id ?? latestSub.submissionid,
                attemptNo: Number(latestSub.attemptno || 1),
                insurerName,
                submittedAt: latestSub.submittedat,
                alreadySubmitted: true,
                message: `Hồ sơ ${claimId} đã được gửi sang ${insurerName} (Mã tham chiếu: ${claimRow.insurerclaimref || latestSub.insurerclaimref}) và đang chờ kết quả thẩm định.`
            };
        }

        // Nếu DB đã có lượt gửi thành công nhưng trạng thái Claim vẫn kẹt ở Mức 1 -> đồng bộ ngay sang Mức 2
        if (
            hasActiveSubmission &&
            (normOldStatus === 'Received' || normOldStatus === 'PreValidationOk') &&
            !forceResubmit
        ) {
            const syncedRef = claimRow.insurerclaimref || latestSub.insurerclaimref || `${insurerCode}-REF-${Date.now().toString().slice(-5)}`;
            await client.query(
                `UPDATE Claim SET ClaimStatus = 'SubmittedToInsurer', InsurerClaimRef = $1 WHERE claim_id = $2;`,
                [syncedRef, claimId]
            );
            const hisMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(history_id FROM 4) AS INTEGER)), 0) AS max_num
                 FROM ClaimHistory WHERE history_id ~ '^HIS[0-9]+$';`
            );
            const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO ClaimHistory (
                    history_id, claim_id, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
                ) VALUES ($1, $2, 'Employee', $3, $4, 'SubmittedToInsurer', $5, CURRENT_TIMESTAMP);`,
                [hisId, claimId, actorId, oldStatus, `Đồng bộ trạng thái đã gửi sang ${insurerName} từ lượt gửi #${latestSub.attemptno || 1} (Mã: ${syncedRef})`]
            );
            await client.query('COMMIT');
            return {
                claimId,
                oldStatus,
                newStatus: 'SubmittedToInsurer',
                insurerClaimRef: syncedRef,
                submissionId: latestSub.submission_id ?? latestSub.submissionid,
                attemptNo: Number(latestSub.attemptno || 1),
                insurerName,
                submittedAt: latestSub.submittedat,
                syncedFromExisting: true,
                message: `Đã đồng bộ trạng thái hồ sơ ${claimId} sang Mức 2 (Đã gửi ${insurerName}, mã tham chiếu: ${syncedRef}).`
            };
        }

        const nextAttemptNo = maxAttemptNo + 1;
        const insurerClaimRef = claimRow.insurerclaimref || `${insurerCode}-REF-${Date.now().toString().slice(-5)}`;
        const idempotencyKey = `IDEMP-${claimId}-ATT${nextAttemptNo}-${Date.now()}`;
        const payloadString = JSON.stringify({
            claimId,
            claimNumber: claimRow.claimnumber,
            claimAmount: claimRow.claimamount,
            attemptNo: nextAttemptNo,
            timestamp: new Date().toISOString()
        });
        const payloadHash = crypto.createHash('sha256').update(payloadString).digest('hex');

        // 1. Tạo bản ghi trong ClaimSubmission (Lượt gửi Outbound)
        const subRes = await client.query(
            `INSERT INTO ClaimSubmission (
                claim_id, insurer_id, InsurerClaimRef, IdempotencyKey,
                RequestPayloadHash, AttemptNo, SubmissionStatus, SubmittedAt
            ) VALUES ($1, $2, $3, $4, $5, $6, 'Sent', CURRENT_TIMESTAMP)
            RETURNING submission_id, SubmittedAt, AttemptNo;`,
            [claimId, insurerId, insurerClaimRef, idempotencyKey, payloadHash, nextAttemptNo]
        );
        const submissionId = subRes.rows[0]?.submission_id ?? subRes.rows[0]?.submissionid;

        // 1b. Đánh dấu thời điểm gửi chứng từ sang DNBH & đóng các yêu cầu bổ sung (InfoRequest) nếu là lượt gửi lại
        await client.query(
            `UPDATE ClaimDocument
             SET SentToInsurerAt = COALESCE(SentToInsurerAt, CURRENT_TIMESTAMP)
             WHERE claim_id = $1;`,
            [claimId]
        );
        if (normOldStatus === 'NeedMoreInfo') {
            await client.query(
                `UPDATE InfoRequest
                 SET InfoRequestStatus = 'Resolved', ResolvedAt = CURRENT_TIMESTAMP
                 WHERE claim_id = $1 AND UPPER(InfoRequestStatus) = 'OPEN';`,
                [claimId]
            );
        }

        // 2. Cập nhật trạng thái hồ sơ sang SubmittedToInsurer và lưu InsurerClaimRef
        const newStatus = 'SubmittedToInsurer';
        await client.query(
            `UPDATE Claim SET ClaimStatus = $1, InsurerClaimRef = $2 WHERE claim_id = $3;`,
            [newStatus, insurerClaimRef, claimId]
        );

        // 3. Ghi lịch sử thay đổi trạng thái vào ClaimHistory
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(history_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM ClaimHistory WHERE history_id ~ '^HIS[0-9]+$';`
        );
        const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
        const historyNote = noteInput || (
            nextAttemptNo > 1
                ? `Gửi lại hồ sơ lần ${nextAttemptNo} sang ${insurerName} (Mã tham chiếu: ${insurerClaimRef})`
                : `Đã chuyển hồ sơ sang ${insurerName} (Mã tham chiếu: ${insurerClaimRef})`
        );

        await client.query(
            `INSERT INTO ClaimHistory (
               history_id, claim_id, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Employee', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, claimId, actorId, oldStatus, newStatus, historyNote]
        );

        // 4. Ghi nhật ký kỹ thuật vào IntegrationLog
        const correlationId = `CORR-${claimId}-ATT${nextAttemptNo}-${Date.now()}`;
        await client.query(
            `INSERT INTO IntegrationLog (
                correlation_id, insurer_id, submission_id, Direction, Endpoint,
                HttpMethod, HttpStatus, RequestPayload, ResponsePayload, LatencyMs
            ) VALUES ($1, $2, $3, 'Outbound', $4, 'POST', 200, $5::jsonb, $6::jsonb, 145);`,
            [
                correlationId,
                insurerId,
                submissionId,
                claimRow.apibaseurl || 'https://gateway.insurer.vn/claims',
                payloadString,
                JSON.stringify({ status: 'ACCEPTED', insurerClaimRef, attemptNo: nextAttemptNo })
            ]
        );

        await client.query('COMMIT');

        return {
            claimId,
            oldStatus,
            newStatus,
            insurerClaimRef,
            submissionId,
            attemptNo: nextAttemptNo,
            insurerName,
            submittedAt: subRes.rows[0]?.submittedat || new Date().toISOString(),
            message: `Hồ sơ ${claimId} đã được chuyển thành công sang ${insurerName} (Lần ${nextAttemptNo}, mã tham chiếu: ${insurerClaimRef}).`
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch gửi hồ sơ sang DNBH:', rbErr.message);
            }
        }
        console.error('Lỗi khi gửi hồ sơ sang DNBH:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Ghi nhận kết quả phản hồi thẩm định từ DNBH (InsurerResponse) trực tiếp vào PostgreSQL
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {Object} decisionData Thông tin phán quyết từ DNBH
 * @returns {Promise<Object>} Kết quả cập nhật phán quyết và trạng thái hồ sơ
 */
async function recordInsurerDecision(claimId, decisionData = {}) {
    const rawDecision = String(decisionData.decision || decisionData.Decision || 'APPROVED').trim().toUpperCase();
    const reason = String(decisionData.reason || decisionData.Reason || decisionData.note || '').trim();
    const inputInsurerRef = String(decisionData.insurerClaimRef || decisionData.InsurerClaimRef || '').trim();
    const inputDueDate = String(decisionData.dueDate || decisionData.DueDate || '').trim();
    const expenseItems = Array.isArray(decisionData.expenses) ? decisionData.expenses : [];

    let newStatus = 'Approved';
    let normalizedDecision = 'APPROVED';
    let dbDecisionLabel = 'Approved';

    if (rawDecision === 'PARTIALLY_APPROVED' || rawDecision === 'PARTIALLY APPROVED' || rawDecision === 'PARTIAL') {
        newStatus = 'PartiallyApproved';
        normalizedDecision = 'PARTIALLY_APPROVED';
        dbDecisionLabel = 'Partially approved';
    } else if (rawDecision === 'REJECTED' || rawDecision === 'REJECT') {
        newStatus = 'Rejected';
        normalizedDecision = 'REJECTED';
        dbDecisionLabel = 'Rejected';
    } else if (rawDecision === 'NEED_MORE_INFO' || rawDecision === 'NEEDMOREINFO' || rawDecision === 'PENDING_DOCS' || rawDecision === 'NEED MORE INFO') {
        newStatus = 'NeedMoreInfo';
        normalizedDecision = 'NEED_MORE_INFO';
        dbDecisionLabel = 'Need more info';
    }

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // Đảm bảo bộ đếm Sequence các bảng tích hợp luôn đồng bộ với MAX(id)
        await syncIntegrationSequences(client);

        const claimRes = await client.query(
            `SELECT * FROM Claim WHERE claim_id = $1 FOR UPDATE;`,
            [claimId]
        );
        if (claimRes.rows.length === 0) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const claimRow = claimRes.rows[0];
        const oldStatus = claimRow.claimstatus || claimRow.ClaimStatus;
        const claimAmount = Number(claimRow.claimamount || claimRow.ClaimAmount || 0);
        const insurerId = String(claimRow.insurer_id || claimRow.insurerid || claimRow.InsurerID || '').trim();
        const resolvedInsurerRef = inputInsurerRef || claimRow.insurerclaimref || `REF-${claimId}`;

        // Truy vấn danh sách khoản mục chi phí hiện tại của hồ sơ để đối soát
        const expRes = await client.query(
            `SELECT * FROM ClaimExpense WHERE claim_id = $1 ORDER BY expense_id ASC;`,
            [claimId]
        );
        const existingExpenses = expRes.rows;

        let approvedAmount = 0;
        let rejectedAmount = 0;
        const updatedExpensesSummary = [];

        if (normalizedDecision === 'NEED_MORE_INFO') {
            approvedAmount = 0;
            rejectedAmount = 0;
        } else if (expenseItems.length > 0 && existingExpenses.length > 0) {
            // Đối soát và cập nhật chi tiết từng khoản mục chi phí theo kết quả DNBH trả về
            const inputMap = new Map();
            for (const item of expenseItems) {
                const expId = String(item.expenseId || item.ExpenseID || '').trim();
                if (expId) inputMap.set(expId, item);
            }

            for (const row of existingExpenses) {
                const expId = String(row.expense_id || row.expenseid || '').trim();
                const reqAmt = Number(row.requestedamount || 0);
                const item = inputMap.get(expId);

                let itemApproved = reqAmt;
                let itemEligible = reqAmt;
                let itemReason = reason || 'Được DNBH phê duyệt chi trả';

                if (item) {
                    const rawApp = Number(item.approvedAmount ?? item.ApprovedAmount ?? 0);
                    itemApproved = Math.min(reqAmt, Math.max(0, Number.isNaN(rawApp) ? 0 : rawApp));
                    const rawElig = item.eligibleAmount !== undefined && item.eligibleAmount !== null && item.eligibleAmount !== ''
                        ? Number(item.eligibleAmount)
                        : itemApproved;
                    itemEligible = Math.min(reqAmt, Math.max(0, Number.isNaN(rawElig) ? itemApproved : rawElig));
                    itemReason = String(item.reason || item.Reason || '').trim() || (
                        itemApproved === 0
                            ? (reason || 'Bị DNBH từ chối chi trả khoản mục này')
                            : itemApproved < reqAmt
                                ? (reason || 'Được DNBH duyệt chi trả một phần')
                                : (reason || 'Được DNBH phê duyệt chi trả')
                    );
                } else if (normalizedDecision === 'REJECTED') {
                    itemApproved = 0;
                    itemEligible = 0;
                    itemReason = reason || 'Bị DNBH từ chối bồi thường';
                }

                const itemRejected = Math.max(0, reqAmt - itemApproved);

                await client.query(
                    `UPDATE ClaimExpense
                     SET EligibleAmount = $1,
                         ApprovedAmount = $2,
                         RejectedAmount = $3,
                         Reason = $4
                     WHERE expense_id = $5 AND claim_id = $6;`,
                    [itemEligible, itemApproved, itemRejected, itemReason, expId, claimId]
                );

                approvedAmount += itemApproved;
                rejectedAmount += itemRejected;
                updatedExpensesSummary.push({
                    expenseId: expId,
                    requestedAmount: reqAmt,
                    eligibleAmount: itemEligible,
                    approvedAmount: itemApproved,
                    rejectedAmount: itemRejected,
                    reason: itemReason
                });
            }
        } else {
            // Chế độ tổng quát nếu không truyền chi tiết từng khoản mục
            approvedAmount = (normalizedDecision === 'APPROVED' || normalizedDecision === 'PARTIALLY_APPROVED')
                ? Math.min(claimAmount, Math.max(0, Number(decisionData.approvedAmount ?? decisionData.ApprovedAmount ?? claimAmount)))
                : 0;
            rejectedAmount = normalizedDecision === 'REJECTED'
                ? claimAmount
                : Math.max(0, claimAmount - approvedAmount);

            if (normalizedDecision === 'APPROVED') {
                await client.query(
                    `UPDATE ClaimExpense
                     SET EligibleAmount = RequestedAmount,
                         ApprovedAmount = RequestedAmount,
                         RejectedAmount = 0,
                         Reason = $1
                     WHERE claim_id = $2;`,
                    [reason || 'Được DNBH phê duyệt chi trả', claimId]
                );
            } else if (normalizedDecision === 'REJECTED') {
                await client.query(
                    `UPDATE ClaimExpense
                     SET EligibleAmount = 0,
                         ApprovedAmount = 0,
                         RejectedAmount = RequestedAmount,
                         Reason = $1
                     WHERE claim_id = $2;`,
                    [reason || 'Bị DNBH từ chối bồi thường', claimId]
                );
            } else if (normalizedDecision === 'PARTIALLY_APPROVED' && existingExpenses.length > 0) {
                let remaining = approvedAmount;
                for (let idx = 0; idx < existingExpenses.length; idx += 1) {
                    const row = existingExpenses[idx];
                    const expId = String(row.expense_id || row.expenseid || '').trim();
                    const reqAmt = Number(row.requestedamount || 0);
                    const allocApp = idx === existingExpenses.length - 1
                        ? Math.min(reqAmt, Math.max(0, remaining))
                        : Math.min(reqAmt, Math.max(0, remaining));
                    remaining = Math.max(0, remaining - allocApp);
                    const allocRej = Math.max(0, reqAmt - allocApp);
                    await client.query(
                        `UPDATE ClaimExpense
                         SET EligibleAmount = $1,
                             ApprovedAmount = $1,
                             RejectedAmount = $2,
                             Reason = $3
                         WHERE expense_id = $4 AND claim_id = $5;`,
                        [allocApp, allocRej, reason || 'Được DNBH duyệt chi trả một phần', expId, claimId]
                    );
                }
            }
        }

        // Tìm hoặc khởi tạo bản ghi ClaimSubmission liên kết
        let subRes = await client.query(
            `SELECT submission_id FROM ClaimSubmission WHERE claim_id = $1 ORDER BY AttemptNo DESC, submission_id DESC LIMIT 1;`,
            [claimId]
        );
        let submissionId = subRes.rows[0]?.submission_id ?? subRes.rows[0]?.submissionid;

        if (!submissionId) {
            const autoSub = await client.query(
                `INSERT INTO ClaimSubmission (
                    claim_id, insurer_id, InsurerClaimRef, IdempotencyKey, AttemptNo, SubmissionStatus, SubmittedAt, CallbackReceivedAt
                ) VALUES ($1, $2, $3, $4, 1, 'Acknowledged', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING submission_id;`,
                [
                    claimId,
                    insurerId,
                    resolvedInsurerRef,
                    `AUTO-IDEMP-${claimId}-${Date.now()}`
                ]
            );
            submissionId = autoSub.rows[0]?.submission_id ?? autoSub.rows[0]?.submissionid;
        } else {
            await client.query(
                `UPDATE ClaimSubmission
                 SET CallbackReceivedAt = CURRENT_TIMESTAMP,
                     SubmissionStatus = 'Acknowledged',
                     InsurerClaimRef = COALESCE(NULLIF($2, ''), InsurerClaimRef)
                 WHERE submission_id = $1;`,
                [submissionId, inputInsurerRef]
            );
        }

        const rawPayloadObj = {
            claimId,
            insurerClaimRef: resolvedInsurerRef,
            decision: dbDecisionLabel,
            approvedAmount,
            rejectedAmount,
            reason: reason || `Phản hồi thẩm định từ DNBH: ${dbDecisionLabel}`,
            expenses: updatedExpensesSummary,
            receivedAt: new Date().toISOString()
        };
        const rawPayload = JSON.stringify(rawPayloadObj);

        const respRes = await client.query(
            `INSERT INTO InsurerResponse (
                submission_id, Decision, ApprovedAmount, RejectedAmount, Reason, ReceivedAt, RawPayload
            ) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, $6::jsonb)
            RETURNING response_id, ReceivedAt;`,
            [
                submissionId,
                dbDecisionLabel,
                normalizedDecision === 'NEED_MORE_INFO' ? null : approvedAmount,
                normalizedDecision === 'NEED_MORE_INFO' ? null : rejectedAmount,
                reason || `Quyết định bồi thường: ${dbDecisionLabel}`,
                rawPayload
            ]
        );

        if (normalizedDecision === 'NEED_MORE_INFO') {
            const validDueDate = /^\d{4}-\d{2}-\d{2}$/.test(inputDueDate) ? inputDueDate : null;
            if (validDueDate) {
                await client.query(
                    `INSERT INTO InfoRequest (
                        claim_id, submission_id, RequestContent, RequestedAt, DueDate, InfoRequestStatus
                    ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP, $4::date, 'Open');`,
                    [claimId, submissionId, reason || 'Doanh nghiệp bảo hiểm yêu cầu bổ sung chứng từ y tế / hóa đơn.', validDueDate]
                );
            } else {
                await client.query(
                    `INSERT INTO InfoRequest (
                        claim_id, submission_id, RequestContent, RequestedAt, DueDate, InfoRequestStatus
                    ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP, CURRENT_DATE + INTERVAL '14 days', 'Open');`,
                    [claimId, submissionId, reason || 'Doanh nghiệp bảo hiểm yêu cầu bổ sung chứng từ y tế / hóa đơn.']
                );
            }
        } else {
            // Đóng các yêu cầu bổ sung cũ nếu DNBH đã ra quyết định thẩm định cuối cùng
            await client.query(
                `UPDATE InfoRequest
                 SET InfoRequestStatus = 'Resolved', ResolvedAt = COALESCE(ResolvedAt, CURRENT_TIMESTAMP)
                 WHERE claim_id = $1 AND UPPER(InfoRequestStatus) = 'OPEN';`,
                [claimId]
            );
        }

        // Cập nhật trạng thái và mã tham chiếu DNBH trên bảng Claim
        await client.query(
            `UPDATE Claim
             SET ClaimStatus = $1,
                 InsurerClaimRef = COALESCE(NULLIF($2, ''), InsurerClaimRef)
             WHERE claim_id = $3;`,
            [newStatus, resolvedInsurerRef, claimId]
        );

        // Ghi nhật ký kỹ thuật chiều Inbound vào IntegrationLog
        const correlationId = `CORR-INB-${claimId}-${Date.now()}`;
        await client.query(
            `INSERT INTO IntegrationLog (
                correlation_id, insurer_id, submission_id, Direction, Endpoint,
                HttpMethod, HttpStatus, RequestPayload, ResponsePayload, LatencyMs
            ) VALUES ($1, $2, $3, 'Inbound', '/webhooks/v1/insurer/claim-decision', 'POST', 200, $4::jsonb, $5::jsonb, 110);`,
            [
                correlationId,
                insurerId,
                submissionId,
                rawPayload,
                JSON.stringify({ ack: true, processedAt: new Date().toISOString() })
            ]
        );

        // Ghi nhận lịch sử thay đổi trạng thái hồ sơ vào ClaimHistory
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(history_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM ClaimHistory WHERE history_id ~ '^HIS[0-9]+$';`
        );
        const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
        const historyNote = reason
            ? `Xác nhận phản hồi từ DNBH (${dbDecisionLabel}): ${reason}`
            : `Xác nhận kết quả thẩm định từ DNBH: ${dbDecisionLabel} (Số tiền duyệt: ${approvedAmount.toLocaleString('vi-VN')} đ)`;

        await client.query(
            `INSERT INTO ClaimHistory (
                history_id, claim_id, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Insurer', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, claimId, insurerId, oldStatus, newStatus, historyNote]
        );

        await client.query('COMMIT');

        return {
            claimId,
            decision: normalizedDecision,
            decisionLabel: dbDecisionLabel,
            insurerClaimRef: resolvedInsurerRef,
            oldStatus,
            newStatus,
            approvedAmount,
            rejectedAmount,
            reason: reason || historyNote,
            responseId: respRes.rows[0]?.response_id ?? respRes.rows[0]?.responseid,
            receivedAt: respRes.rows[0]?.receivedat || new Date().toISOString(),
            message: `Đã xác nhận kết quả phản hồi từ DNBH (${dbDecisionLabel}) cho hồ sơ ${claimId}.`
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch ghi nhận phán quyết DNBH:', rbErr.message);
            }
        }
        console.error('Lỗi khi ghi nhận phản hồi DNBH:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Lấy chi tiết một hồ sơ bồi thường từ PostgreSQL
 * @param {string} claimId Mã hồ sơ bồi thường
 * @returns {Promise<Object|null>} Thông tin chi tiết đầy đủ của hồ sơ
 */
async function getPortalClaimById(claimId) {
    try {
        const claimService = require('./claimService');
        const dbDetails = await claimService.getClaimDetails(claimId);
        if (!dbDetails) return null;

        dbDetails.claim.ClaimStatus = normalizeClaimStatus(dbDetails.claim.ClaimStatus);
        return dbDetails;
    } catch (error) {
        console.error(`Lỗi khi lấy chi tiết hồ sơ ${claimId} từ PostgreSQL:`, error.message);
        throw error;
    }
}

/**
 * Thực hiện tiền kiểm (Pre-validation) cho hồ sơ trực tiếp trên PostgreSQL
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {string} actorId Mã nhân viên thực hiện
 * @returns {Promise<Object>} Kết quả tiền kiểm và trạng thái mới
 */
async function validatePortalClaim(claimId, actorId = 'EMP003') {
    try {
        const claimService = require('./claimService');
        const res = await claimService.validateAndUpdateClaimStatus(claimId, actorId);
        const mappedStatus = res.validationResult.isValid ? 'PreValidationOk' : 'NeedMoreInfo';
        await db.query(`UPDATE Claim SET ClaimStatus = $1 WHERE claim_id = $2;`, [mappedStatus, claimId]);

        return {
            ...res,
            newStatus: mappedStatus
        };
    } catch (error) {
        console.error(`Lỗi khi chạy Pre-validation cho hồ sơ ${claimId}:`, error.message);
        throw error;
    }
}

/**
 * Lấy danh sách hồ sơ bồi thường kèm thông tin tổng hợp lịch sử xử lý và số lượng log kỹ thuật
 * @param {Object} [filters={}] Bộ lọc ({ status, keyword })
 * @returns {Promise<Array<Object>>} Danh sách hồ sơ kèm số lượng log & thời điểm xử lý gần nhất
 */
async function getClaimHistorySummaryList(filters = {}) {
    try {
        const { status, keyword } = filters || {};
        let sql = `
            SELECT
                c.claim_id,
                c.ClaimNumber,
                c.ClaimType,
                c.ClaimDate,
                c.IncidentDate,
                c.ClaimAmount,
                c.ClaimStatus,
                c.InsurerClaimRef,
                c.Description,
                p.policy_id,
                p.PolicyNumber,
                cust.FullName AS CustomerName,
                ins.insurer_id,
                ins.InsurerName,
                ins.InsurerCode,
                COALESCE(his_agg.history_count, 0)::INT AS history_count,
                his_agg.last_changed_at,
                his_agg.last_note,
                COALESCE(sub_agg.submission_count, 0)::INT AS submission_count,
                COALESCE(log_agg.integration_log_count, 0)::INT AS integration_log_count
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id = p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id = ins.insurer_id
            LEFT JOIN LATERAL (
                SELECT
                    COUNT(*)::INT AS history_count,
                    MAX(h.ChangedAt) AS last_changed_at,
                    (
                        SELECT h2.Note
                        FROM ClaimHistory h2
                        WHERE h2.claim_id = c.claim_id
                        ORDER BY h2.ChangedAt DESC, h2.history_id DESC
                        LIMIT 1
                    ) AS last_note
                FROM ClaimHistory h
                WHERE h.claim_id = c.claim_id
            ) his_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT COUNT(*)::INT AS submission_count
                FROM ClaimSubmission cs
                WHERE cs.claim_id = c.claim_id
            ) sub_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT COUNT(il.log_id)::INT AS integration_log_count
                FROM IntegrationLog il
                JOIN ClaimSubmission cs2 ON il.submission_id = cs2.submission_id
                WHERE cs2.claim_id = c.claim_id
            ) log_agg ON TRUE
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'ALL') {
            const statusGroupMap = {
                PreValidationOk: ['PreValidationOk', 'Ready to Submit', 'READY TO SUBMIT'],
                NeedMoreInfo: ['NeedMoreInfo', 'Need_More_Info', 'Pending Docs', 'PENDING DOCS'],
                SubmittedToInsurer: ['SubmittedToInsurer', 'Submitted'],
                Approved: ['Approved', 'APPROVED'],
                PartiallyApproved: ['PartiallyApproved', 'Partially_Approved', 'Partially Approved', 'Partially approved'],
                Rejected: ['Rejected', 'REJECTED'],
                FailedSubmission: ['FailedSubmission', 'Failed_Submission']
            };
            const mappedGroup = statusGroupMap[status];
            if (mappedGroup) {
                params.push(mappedGroup);
                sql += ` AND c.ClaimStatus = ANY($${params.length}::text[])`;
            } else {
                params.push(status);
                sql += ` AND c.ClaimStatus = $${params.length}`;
            }
        }

        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                c.ClaimNumber ILIKE $${params.length}
                OR cust.FullName ILIKE $${params.length}
                OR p.PolicyNumber ILIKE $${params.length}
                OR COALESCE(c.InsurerClaimRef, '') ILIKE $${params.length}
                OR c.claim_id ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY COALESCE(his_agg.last_changed_at, c.ClaimDate::timestamptz) DESC, c.claim_id DESC;`;

        const result = await db.query(sql, params);
        return result.rows.map((r) => ({
            ClaimID: (r.claim_id || r.claimid || '').trim(),
            ClaimNumber: r.claimnumber || r.ClaimNumber,
            ClaimType: r.claimtype || r.ClaimType,
            ClaimDate: r.claimdate || r.ClaimDate,
            IncidentDate: r.incidentdate || r.IncidentDate,
            ClaimAmount: Number(r.claimamount || r.ClaimAmount || 0),
            ClaimStatus: normalizeClaimStatus(r.claimstatus || r.ClaimStatus),
            InsurerClaimRef: r.insurerclaimref || r.InsurerClaimRef || null,
            Description: r.description || r.Description || '',
            PolicyID: (r.policy_id || r.policyid || '').trim(),
            PolicyNumber: r.policynumber || r.PolicyNumber,
            CustomerName: r.customername || r.CustomerName,
            InsurerID: (r.insurer_id || r.insurerid || '').trim(),
            InsurerName: r.insurername || r.InsurerName,
            InsurerCode: r.insurercode || r.InsurerCode,
            HistoryCount: Number(r.history_count || 0),
            SubmissionCount: Number(r.submission_count || 0),
            IntegrationLogCount: Number(r.integration_log_count || 0),
            LastChangedAt: r.last_changed_at || null,
            LastNote: r.last_note || ''
        }));
    } catch (error) {
        console.error('Lỗi khi truy vấn danh sách lịch sử xử lý hồ sơ:', error.message);
        throw error;
    }
}

/**
 * Lấy toàn bộ lịch sử xử lý, lượt gửi DNBH, phản hồi thẩm định, yêu cầu bổ sung,
 * sự kiện chứng từ và sổ nhật ký kỹ thuật API (IntegrationLog) của một hồ sơ bồi thường
 * @param {string} claimId Mã hồ sơ bồi thường
 * @returns {Promise<Object|null>} Dữ liệu chi tiết lịch sử & logs của hồ sơ
 */
async function getClaimHistoryDetail(claimId) {
    try {
        // 1. Thông tin tổng quan hồ sơ bồi thường
        const claimSql = `
            SELECT
                c.claim_id, c.ClaimNumber, c.ClaimType, c.ClaimDate, c.IncidentDate,
                c.ClaimAmount, c.ClaimStatus, c.InsurerClaimRef, c.Description,
                c.ReceivedChannel, c.created_by, c.AssignedTo,
                p.policy_id, p.PolicyNumber, p.InsurerPolicyNumber,
                cust.customer_id, cust.FullName AS CustomerName, cust.Phone AS CustomerPhone,
                ins.insurer_id, ins.InsurerCode, ins.InsurerName,
                emp_create.FullName AS CreatedByName,
                emp_assign.FullName AS AssignedToName
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id = p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id = ins.insurer_id
            LEFT JOIN Employee emp_create ON c.created_by = emp_create.employee_id
            LEFT JOIN Employee emp_assign ON c.AssignedTo = emp_assign.employee_id
            WHERE c.claim_id = $1
            LIMIT 1;
        `;
        const claimRes = await db.query(claimSql, [claimId]);
        if (claimRes.rows.length === 0) {
            return null;
        }
        const raw = claimRes.rows[0];

        // 2. Nhật ký thay đổi trạng thái (ClaimHistory) kèm tên nhân viên / DNBH thực hiện
        const hisSql = `
            SELECT
                h.*,
                COALESCE(emp.FullName, ins_act.InsurerName) AS ActorName
            FROM ClaimHistory h
            LEFT JOIN Employee emp ON TRIM(h.ActorID) = TRIM(emp.employee_id)
            LEFT JOIN Insurer ins_act ON TRIM(h.ActorID) = TRIM(ins_act.insurer_id)
            WHERE h.claim_id = $1
            ORDER BY h.ChangedAt DESC, h.history_id DESC;
        `;
        const hisRes = await db.query(hisSql, [claimId]);

        // 3. Lịch sử các lượt gửi hồ sơ sang DNBH (ClaimSubmission)
        let claimSubmissions = [];
        try {
            const subSql = `
                SELECT
                    cs.*,
                    ins.InsurerName,
                    ins.InsurerCode
                FROM ClaimSubmission cs
                LEFT JOIN Insurer ins ON cs.insurer_id = ins.insurer_id
                WHERE cs.claim_id = $1
                ORDER BY cs.AttemptNo DESC, cs.submission_id DESC;
            `;
            const subRes = await db.query(subSql, [claimId]);
            claimSubmissions = subRes.rows.map((r) => ({
                SubmissionID: r.submission_id || r.submissionid,
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                InsurerID: (r.insurer_id || r.insurerid || '').trim(),
                InsurerName: r.insurername || null,
                InsurerCode: r.insurercode || null,
                InsurerClaimRef: r.insurerclaimref || null,
                IdempotencyKey: r.idempotencykey || null,
                RequestPayloadHash: r.requestpayloadhash || null,
                AttemptNo: Number(r.attemptno || 1),
                SubmissionStatus: r.submissionstatus,
                SubmittedAt: r.submittedat,
                NextRetryAt: r.nextretryat,
                CallbackReceivedAt: r.callbackreceivedat,
                ErrorMessage: r.errormessage || null
            }));
        } catch (subErr) {
            console.warn('Cảnh báo khi truy vấn ClaimSubmission cho lịch sử:', subErr.message);
        }

        // 4. Lịch sử phản hồi thẩm định từ DNBH (InsurerResponse)
        let insurerResponses = [];
        try {
            const respSql = `
                SELECT
                    ir.*,
                    cs.InsurerClaimRef,
                    cs.AttemptNo,
                    cs.SubmissionStatus
                FROM InsurerResponse ir
                JOIN ClaimSubmission cs ON ir.submission_id = cs.submission_id
                WHERE cs.claim_id = $1
                ORDER BY ir.ReceivedAt DESC, ir.response_id DESC;
            `;
            const respRes = await db.query(respSql, [claimId]);
            insurerResponses = respRes.rows.map((r) => ({
                ResponseID: r.response_id || r.responseid,
                SubmissionID: r.submission_id || r.submissionid,
                InsurerClaimRef: r.insurerclaimref || null,
                AttemptNo: Number(r.attemptno || 1),
                SubmissionStatus: r.submissionstatus || null,
                Decision: r.decision,
                ApprovedAmount: r.approvedamount !== null && r.approvedamount !== undefined ? Number(r.approvedamount) : null,
                RejectedAmount: r.rejectedamount !== null && r.rejectedamount !== undefined ? Number(r.rejectedamount) : null,
                Reason: r.reason || '',
                ReceivedAt: r.receivedat,
                RawPayload: r.rawpayload || null
            }));
        } catch (respErr) {
            console.warn('Cảnh báo khi truy vấn InsurerResponse cho lịch sử:', respErr.message);
        }

        // 5. Yêu cầu bổ sung chứng từ từ DNBH (InfoRequest)
        let infoRequests = [];
        try {
            const infoSql = `
                SELECT *
                FROM InfoRequest
                WHERE claim_id = $1
                ORDER BY RequestedAt DESC, request_id DESC;
            `;
            const infoRes = await db.query(infoSql, [claimId]);
            infoRequests = infoRes.rows.map((r) => ({
                InfoRequestID: r.request_id || r.inforequestid,
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                SubmissionID: r.submission_id || r.submissionid || null,
                RequestContent: r.requestcontent,
                RequestedAt: r.requestedat,
                DueDate: r.duedate,
                InfoRequestStatus: r.inforequeststatus,
                ResolvedAt: r.resolvedat
            }));
        } catch (infoErr) {
            console.warn('Cảnh báo khi truy vấn InfoRequest cho lịch sử:', infoErr.message);
        }

        // 6. Sổ nhật ký kỹ thuật gọi API (IntegrationLog)
        let integrationLogs = [];
        try {
            const logSql = `
                SELECT
                    il.*,
                    cs.AttemptNo,
                    cs.InsurerClaimRef,
                    ins.InsurerName,
                    ins.InsurerCode
                FROM IntegrationLog il
                JOIN ClaimSubmission cs ON il.submission_id = cs.submission_id
                LEFT JOIN Insurer ins ON il.insurer_id = ins.insurer_id
                WHERE cs.claim_id = $1
                ORDER BY il.CreatedAt DESC, il.log_id DESC;
            `;
            const logRes = await db.query(logSql, [claimId]);
            integrationLogs = logRes.rows.map((r) => ({
                LogID: r.log_id || r.logid,
                CorrelationID: r.correlation_id || r.correlationid,
                InsurerID: (r.insurer_id || r.insurerid || '').trim(),
                InsurerName: r.insurername || null,
                InsurerCode: r.insurercode || null,
                SubmissionID: r.submission_id || r.submissionid,
                AttemptNo: Number(r.attemptno || 1),
                InsurerClaimRef: r.insurerclaimref || null,
                Direction: r.direction,
                Endpoint: r.endpoint,
                HttpMethod: r.httpmethod || 'POST',
                HttpStatus: r.httpstatus !== null && r.httpstatus !== undefined ? Number(r.httpstatus) : null,
                RequestPayload: r.requestpayload || null,
                ResponsePayload: r.responsepayload || null,
                LatencyMs: r.latencyms !== null && r.latencyms !== undefined ? Number(r.latencyms) : null,
                CreatedAt: r.createdat
            }));
        } catch (logErr) {
            console.warn('Cảnh báo khi truy vấn IntegrationLog cho lịch sử:', logErr.message);
        }

        // 7. Các mốc sự kiện chứng từ (ClaimDocument)
        let documentEvents = [];
        try {
            const docSql = `
                SELECT
                    d.document_id, d.DocumentType, d.FilePath, d.Source,
                    d.UploadedAt, d.VerificationStatus, d.VerifiedBy, d.VerifiedAt, d.SentToInsurerAt,
                    emp.FullName AS VerifiedByName
                FROM ClaimDocument d
                LEFT JOIN Employee emp ON d.VerifiedBy = emp.employee_id
                WHERE d.claim_id = $1
                ORDER BY d.UploadedAt DESC, d.document_id DESC;
            `;
            const docRes = await db.query(docSql, [claimId]);
            documentEvents = docRes.rows.map((r) => ({
                DocumentID: (r.document_id || r.documentid || '').trim(),
                DocumentType: r.documenttype,
                FilePath: r.filepath,
                Source: r.source,
                UploadedAt: r.uploadedat,
                VerificationStatus: r.verificationstatus,
                VerifiedBy: r.verifiedby ? r.verifiedby.trim() : null,
                VerifiedByName: r.verifiedbyname || null,
                VerifiedAt: r.verifiedat,
                SentToInsurerAt: r.senttoinsurerat
            }));
        } catch (docErr) {
            console.warn('Cảnh báo khi truy vấn ClaimDocument cho lịch sử:', docErr.message);
        }

        const history = hisRes.rows.map((r) => ({
            HistoryID: (r.history_id || r.historyid || '').trim(),
            ClaimID: (r.claim_id || r.claimid || '').trim(),
            ActorType: r.actortype || 'System',
            ActorID: r.actorid ? r.actorid.trim() : null,
            ActorName: r.actorname || null,
            OldStatus: r.oldstatus || null,
            NewStatus: r.newstatus,
            Note: r.note || '',
            ChangedAt: r.changedat
        }));

        return {
            claim: {
                ClaimID: (raw.claim_id || raw.claimid || '').trim(),
                ClaimNumber: raw.claimnumber,
                ClaimType: raw.claimtype,
                ClaimDate: raw.claimdate,
                IncidentDate: raw.incidentdate,
                ClaimAmount: Number(raw.claimamount || 0),
                ClaimStatus: normalizeClaimStatus(raw.claimstatus),
                InsurerClaimRef: raw.insurerclaimref || null,
                Description: raw.description || '',
                ReceivedChannel: raw.receivedchannel || null,
                CreatedBy: (raw.created_by || '').trim(),
                CreatedByName: raw.createdbyname || null,
                AssignedTo: raw.assignedto ? raw.assignedto.trim() : null,
                AssignedToName: raw.assignedtoname || null,
                PolicyID: (raw.policy_id || '').trim(),
                PolicyNumber: raw.policynumber,
                InsurerPolicyNumber: raw.insurerpolicynumber,
                CustomerID: (raw.customer_id || '').trim(),
                CustomerName: raw.customername,
                CustomerPhone: raw.customerphone || null,
                InsurerID: (raw.insurer_id || '').trim(),
                InsurerCode: raw.insurercode,
                InsurerName: raw.insurername
            },
            summary: {
                historyCount: history.length,
                submissionCount: claimSubmissions.length,
                responseCount: insurerResponses.length,
                infoRequestCount: infoRequests.length,
                integrationLogCount: integrationLogs.length,
                documentCount: documentEvents.length
            },
            history,
            claimSubmissions,
            insurerResponses,
            infoRequests,
            integrationLogs,
            documentEvents
        };
    } catch (error) {
        console.error(`Lỗi khi truy xuất lịch sử xử lý hồ sơ ${claimId}:`, error.message);
        throw error;
    }
}

/**
 * Chỉnh sửa thông tin hồ sơ bồi thường, thông tin điều trị y tế và bảng kê chi phí (PostgreSQL Transaction)
 * Chỉ cho phép chỉnh sửa khi hồ sơ chưa gửi DNBH chờ duyệt hoặc chưa có phán quyết cuối cùng.
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {Object} payload Dữ liệu cập nhật (policyId, providerId, claimType, incidentDate, admissionDate, dischargeDate, diagnosisCode, diagnosisDescription, description, assignedTo, expenses)
 * @param {string} [actorId='EMP003'] Mã nhân viên thực hiện
 * @returns {Promise<Object>} Chi tiết hồ sơ sau khi cập nhật
 */
async function updateClaim(claimId, payload = {}, actorId = 'EMP003') {
    const cleanClaimId = String(claimId || '').trim();
    if (!cleanClaimId) {
        const err = new Error('Thiếu mã hồ sơ bồi thường cần chỉnh sửa.');
        err.statusCode = 400;
        throw err;
    }

    const EDITABLE_STATUSES = new Set(['Received', 'PreValidationOk', 'NeedMoreInfo', 'FailedSubmission']);
    let client = null;

    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // 1. Khóa bản ghi Claim hiện hành để kiểm tra trạng thái
        const curRes = await client.query(`SELECT * FROM Claim WHERE claim_id = $1 FOR UPDATE;`, [cleanClaimId]);
        if (curRes.rowCount === 0) {
            const err = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${cleanClaimId}.`);
            err.statusCode = 404;
            throw err;
        }

        const curClaim = curRes.rows[0];
        const oldStatus = curClaim.claimstatus || curClaim.ClaimStatus;
        const normOldStatus = normalizeClaimStatus(oldStatus);

        if (!EDITABLE_STATUSES.has(normOldStatus)) {
            const err = new Error(
                `Hồ sơ ${cleanClaimId} đang ở trạng thái "${normOldStatus}" (đã gửi DNBH hoặc đã chốt kết quả thẩm định) nên không thể chỉnh sửa.`
            );
            err.statusCode = 400;
            throw err;
        }

        // 2. Xác định hợp đồng & đồng bộ DNBH tương ứng
        const nextPolicyId = String(payload.policyId || payload.PolicyID || curClaim.policy_id || '').trim();
        const polRes = await client.query(
            `SELECT policy_id, insurer_id, PolicyNumber FROM InsurancePolicy WHERE policy_id = $1 LIMIT 1;`,
            [nextPolicyId]
        );
        if (polRes.rowCount === 0) {
            const err = new Error(`Không tìm thấy hợp đồng bảo hiểm với mã ${nextPolicyId}.`);
            err.statusCode = 404;
            throw err;
        }
        const nextInsurerId = String(polRes.rows[0].insurer_id || curClaim.insurer_id || '').trim();

        const nextClaimType = String(payload.claimType || payload.ClaimType || curClaim.claimtype || 'OUTPATIENT').trim();
        const nextIncidentDate =
            tabularFileService.parseDateInput(payload.incidentDate || payload.IncidentDate) ||
            (curClaim.incidentdate instanceof Date
                ? curClaim.incidentdate.toISOString().slice(0, 10)
                : String(curClaim.incidentdate || '').slice(0, 10));
        const nextDescription = String(payload.description ?? payload.Description ?? curClaim.description ?? '').trim();
        const nextAssignedTo =
            payload.assignedTo !== undefined || payload.AssignedTo !== undefined
                ? String(payload.assignedTo ?? payload.AssignedTo ?? '').trim() || null
                : curClaim.assignedto
                  ? String(curClaim.assignedto).trim()
                  : null;

        // 3. Đồng bộ bảng kê chi phí ClaimExpense & tính tổng số tiền yêu cầu mới
        let nextClaimAmount = Number(curClaim.claimamount || 0);
        let expenseCountSummary = null;

        if (Array.isArray(payload.expenses)) {
            const cleanedExpenses = payload.expenses
                .map((item, idx) => ({
                    expenseId: String(item.expenseId || item.ExpenseID || '').trim() || null,
                    expenseType: String(item.expenseType || item.ExpenseType || '').trim() || `Khoản mục chi phí #${idx + 1}`,
                    benefitCode: String(item.benefitCode || item.BenefitCode || 'OUT_GEN').trim(),
                    requestedAmount: Math.max(0, Number(item.requestedAmount ?? item.RequestedAmount ?? item.amount ?? 0) || 0)
                }))
                .filter((item) => item.expenseType);

            if (cleanedExpenses.length === 0) {
                const err = new Error('Bảng kê chi phí phải có ít nhất 1 khoản mục hợp lệ.');
                err.statusCode = 400;
                throw err;
            }

            const existingExpRes = await client.query(
                `SELECT expense_id FROM ClaimExpense WHERE claim_id = $1;`,
                [cleanClaimId]
            );
            const existingExpIds = new Set(existingExpRes.rows.map((r) => String(r.expense_id || '').trim()));
            const keepIds = new Set();

            const expMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(expense_id FROM 4) AS INTEGER)), 0) AS max_num
                 FROM ClaimExpense WHERE expense_id ~ '^EXP[0-9]+$';`
            );
            let expSeq = Number(expMaxRes.rows[0]?.max_num || 0);

            nextClaimAmount = 0;
            for (const item of cleanedExpenses) {
                nextClaimAmount += item.requestedAmount;
                if (item.expenseId && existingExpIds.has(item.expenseId)) {
                    keepIds.add(item.expenseId);
                    await client.query(
                        `UPDATE ClaimExpense
                         SET ExpenseType = $1,
                             BenefitCode = $2,
                             RequestedAmount = $3,
                             EligibleAmount = $3
                         WHERE expense_id = $4 AND claim_id = $5;`,
                        [item.expenseType, item.benefitCode, item.requestedAmount, item.expenseId, cleanClaimId]
                    );
                } else {
                    expSeq += 1;
                    const newExpId = `EXP${String(expSeq).padStart(3, '0')}`;
                    keepIds.add(newExpId);
                    await client.query(
                        `INSERT INTO ClaimExpense (
                            expense_id, claim_id, ExpenseType, BenefitCode, RequestedAmount,
                            EligibleAmount, RejectedAmount, ApprovedAmount, Reason
                        ) VALUES ($1, $2, $3, $4, $5, $5, NULL, NULL, NULL);`,
                        [newExpId, cleanClaimId, item.expenseType, item.benefitCode, item.requestedAmount]
                    );
                }
            }

            // Xóa các khoản mục chi phí đã bị người dùng gỡ bỏ khỏi bảng kê
            for (const oldId of existingExpIds) {
                if (!keepIds.has(oldId)) {
                    await client.query(`DELETE FROM ClaimExpense WHERE expense_id = $1 AND claim_id = $2;`, [
                        oldId,
                        cleanClaimId
                    ]);
                }
            }
            expenseCountSummary = cleanedExpenses.length;
        }

        // Nếu hồ sơ đang ở PreValidationOk thì chuyển về Received để yêu cầu chạy lại Tiền kiểm sau khi sửa
        const nextStatus = normOldStatus === 'PreValidationOk' ? 'Received' : normOldStatus;

        await client.query(
            `UPDATE Claim
             SET policy_id = $1,
                 insurer_id = $2,
                 ClaimType = $3,
                 IncidentDate = $4::date,
                 ClaimAmount = $5,
                 ClaimStatus = $6,
                 Description = $7,
                 AssignedTo = $8
             WHERE claim_id = $9;`,
            [
                nextPolicyId,
                nextInsurerId,
                nextClaimType,
                nextIncidentDate,
                nextClaimAmount,
                nextStatus,
                nextDescription || curClaim.description || 'Cập nhật hồ sơ bồi thường',
                nextAssignedTo,
                cleanClaimId
            ]
        );

        // 4. Cập nhật (hoặc tạo mới nếu chưa có) bản ghi MedicalRecord
        const medRes = await client.query(
            `SELECT * FROM MedicalRecord WHERE claim_id = $1 ORDER BY record_id ASC LIMIT 1;`,
            [cleanClaimId]
        );
        const curMed = medRes.rows[0] || null;
        const nextProviderId = String(
            payload.providerId || payload.ProviderID || curMed?.provider_id || 'HCP001'
        ).trim();
        const nextDiagnosisCode = String(
            payload.diagnosisCode || payload.DiagnosisCode || curMed?.diagnosiscode || 'K29.7'
        )
            .trim()
            .toUpperCase();
        const nextDiagnosisDesc = String(
            payload.diagnosisDescription ?? payload.DiagnosisDescription ?? curMed?.diagnosisdescription ?? nextDescription
        ).trim();
        const nextAdmissionDate =
            tabularFileService.parseDateInput(payload.admissionDate || payload.AdmissionDate) ||
            (curMed?.admissiondate instanceof Date
                ? curMed.admissiondate.toISOString().slice(0, 10)
                : String(curMed?.admissiondate || nextIncidentDate).slice(0, 10));
        const rawDischarge = payload.dischargeDate !== undefined ? payload.dischargeDate : payload.DischargeDate;
        const nextDischargeDate =
            rawDischarge === '' || rawDischarge === null
                ? null
                : tabularFileService.parseDateInput(rawDischarge) ||
                  (curMed?.dischargedate instanceof Date
                      ? curMed.dischargedate.toISOString().slice(0, 10)
                      : curMed?.dischargedate
                        ? String(curMed.dischargedate).slice(0, 10)
                        : null);

        if (curMed) {
            await client.query(
                `UPDATE MedicalRecord
                 SET provider_id = $1,
                     DiagnosisCode = $2,
                     DiagnosisDescription = $3,
                     AdmissionDate = $4::date,
                     DischargeDate = $5::date,
                     TreatmentType = $6
                 WHERE record_id = $7;`,
                [
                    nextProviderId,
                    nextDiagnosisCode,
                    nextDiagnosisDesc || 'Khám và điều trị theo chỉ định y khoa',
                    nextAdmissionDate,
                    nextDischargeDate,
                    nextClaimType,
                    curMed.record_id
                ]
            );
        } else {
            const medMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(record_id FROM 4) AS INTEGER)), 0) AS max_num
                 FROM MedicalRecord WHERE record_id ~ '^MED[0-9]+$';`
            );
            const newRecordId = `MED${String(Number(medMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO MedicalRecord (
                    record_id, claim_id, provider_id, DiagnosisCode, DiagnosisDescription,
                    AdmissionDate, DischargeDate, TreatmentType
                ) VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8);`,
                [
                    newRecordId,
                    cleanClaimId,
                    nextProviderId,
                    nextDiagnosisCode,
                    nextDiagnosisDesc || 'Khám và điều trị theo chỉ định y khoa',
                    nextAdmissionDate,
                    nextDischargeDate,
                    nextClaimType
                ]
            );
        }

        // 5. Ghi nhận nhật ký chỉnh sửa vào ClaimHistory
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(history_id FROM 4) AS INTEGER)), 0) AS max_num
             FROM ClaimHistory WHERE history_id ~ '^HIS[0-9]+$';`
        );
        const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
        const oldAmount = Number(curClaim.claimamount || 0);
        const parts = ['Cập nhật thông tin hồ sơ bồi thường'];
        if (oldAmount !== nextClaimAmount) {
            parts.push(
                `tổng tiền ${oldAmount.toLocaleString('vi-VN')} đ → ${nextClaimAmount.toLocaleString('vi-VN')} đ`
            );
        }
        if (expenseCountSummary !== null) {
            parts.push(`${expenseCountSummary} khoản mục chi phí`);
        }
        if (normOldStatus === 'PreValidationOk' && nextStatus === 'Received') {
            parts.push('chuyển về Mới tiếp nhận để tiền kiểm lại');
        }
        const historyNote = parts.join('; ').slice(0, 255);

        await client.query(
            `INSERT INTO ClaimHistory (
                history_id, claim_id, ActorType, ActorID, OldStatus, NewStatus, Note, ChangedAt
            ) VALUES ($1, $2, 'Employee', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, cleanClaimId, String(actorId || 'EMP003').trim(), oldStatus, nextStatus, historyNote]
        );

        await client.query('COMMIT');
        return await getPortalClaimById(cleanClaimId);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK updateClaim:', rbErr.message);
            }
        }
        console.error(`Lỗi khi chỉnh sửa hồ sơ ${cleanClaimId}:`, error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Xuất danh sách hồ sơ bồi thường theo bộ lọc hiện hành ra tệp Excel (.xlsx) hoặc CSV (.csv)
 * @param {Object} [filters={}] ({ status, keyword })
 * @param {string} [format='xlsx'] Định dạng xuất
 */
async function exportClaims(filters = {}, format = 'xlsx') {
    try {
        const { status, keyword } = filters || {};
        let sql = `
            SELECT
                c.claim_id, c.ClaimNumber, c.ClaimType, c.ClaimDate, c.IncidentDate,
                c.ClaimAmount, c.ClaimStatus, c.InsurerClaimRef, c.Description,
                p.PolicyNumber,
                cust.FullName AS CustomerName,
                cust.IdentityNumber,
                ins.InsurerCode,
                ins.InsurerName,
                m.DiagnosisCode,
                m.DiagnosisDescription,
                hp.ProviderName,
                COALESCE(
                    (SELECT SUM(ce.ApprovedAmount) FROM ClaimExpense ce WHERE ce.claim_id = c.claim_id),
                    0
                ) AS ApprovedAmount
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id = p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id = ins.insurer_id
            LEFT JOIN LATERAL (
                SELECT provider_id, DiagnosisCode, DiagnosisDescription
                FROM MedicalRecord
                WHERE claim_id = c.claim_id
                ORDER BY record_id ASC
                LIMIT 1
            ) m ON TRUE
            LEFT JOIN HealthcareProvider hp ON m.provider_id = hp.provider_id
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'ALL') {
            const statusGroupMap = {
                PreValidationOk: ['PreValidationOk', 'Ready to Submit', 'READY TO SUBMIT'],
                NeedMoreInfo: ['NeedMoreInfo', 'Need_More_Info', 'Pending Docs', 'PENDING DOCS'],
                SubmittedToInsurer: ['SubmittedToInsurer', 'Submitted'],
                Approved: ['Approved', 'APPROVED'],
                PartiallyApproved: ['PartiallyApproved', 'Partially_Approved', 'Partially Approved', 'Partially approved'],
                Rejected: ['Rejected', 'REJECTED']
            };
            const mappedGroup = statusGroupMap[status];
            if (mappedGroup) {
                params.push(mappedGroup);
                sql += ` AND c.ClaimStatus = ANY($${params.length}::text[])`;
            } else {
                params.push(status);
                sql += ` AND c.ClaimStatus = $${params.length}`;
            }
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                c.ClaimNumber ILIKE $${params.length}
                OR cust.FullName ILIKE $${params.length}
                OR p.PolicyNumber ILIKE $${params.length}
                OR COALESCE(c.InsurerClaimRef, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY c.ClaimDate DESC, c.claim_id DESC;`;
        const result = await db.query(sql, params);

        const formatDateStr = (d) => {
            if (!d) return '';
            const dt = d instanceof Date ? d : new Date(d);
            if (Number.isNaN(dt.getTime())) return String(d);
            return dt.toISOString().slice(0, 10);
        };

        const columns = [
            { header: 'Mã hệ thống', key: 'ClaimID', width: 12 },
            { header: 'Số hồ sơ', key: 'ClaimNumber', width: 22 },
            { header: 'Số hợp đồng', key: 'PolicyNumber', width: 20 },
            { header: 'Khách hàng', key: 'CustomerName', width: 24 },
            { header: 'Số CCCD', key: 'IdentityNumber', width: 16 },
            { header: 'Đơn vị bảo hiểm', key: 'InsurerName', width: 28 },
            { header: 'Cơ sở y tế', key: 'ProviderName', width: 30 },
            { header: 'Loại điều trị', key: 'ClaimType', width: 14 },
            { header: 'Mã bệnh ICD-10', key: 'DiagnosisCode', width: 14 },
            { header: 'Chẩn đoán', key: 'DiagnosisDescription', width: 30 },
            { header: 'Ngày khám', key: 'IncidentDate', width: 14 },
            { header: 'Ngày nộp', key: 'ClaimDate', width: 14 },
            { header: 'Số tiền yêu cầu (VNĐ)', key: 'ClaimAmount', width: 20, numFmt: '#,##0' },
            { header: 'Số tiền được duyệt (VNĐ)', key: 'ApprovedAmount', width: 22, numFmt: '#,##0' },
            { header: 'Trạng thái', key: 'ClaimStatus', width: 18 },
            { header: 'Mã tham chiếu DNBH', key: 'InsurerClaimRef', width: 22 }
        ];

        const rows = result.rows.map((r) => ({
            ClaimID: String(r.claim_id || '').trim(),
            ClaimNumber: r.claimnumber || '',
            PolicyNumber: r.policynumber || '',
            CustomerName: r.customername || '',
            IdentityNumber: r.identitynumber || '',
            InsurerName: r.insurername || '',
            ProviderName: r.providername || '',
            ClaimType: r.claimtype || '',
            DiagnosisCode: r.diagnosiscode || '',
            DiagnosisDescription: r.diagnosisdescription || '',
            IncidentDate: formatDateStr(r.incidentdate),
            ClaimDate: formatDateStr(r.claimdate),
            ClaimAmount: Number(r.claimamount || 0),
            ApprovedAmount: Number(r.approvedamount || 0),
            ClaimStatus: normalizeClaimStatus(r.claimstatus),
            InsurerClaimRef: r.insurerclaimref || ''
        }));

        return await tabularFileService.buildTabularBuffer({
            sheetName: 'HoSoBoiThuong',
            columns,
            rows,
            format
        });
    } catch (error) {
        console.error('Lỗi trong exportClaims:', error.message);
        throw error;
    }
}

module.exports = {
    normalizeClaimStatus,
    getDashboardStats,
    createClaim,
    updateClaim,
    exportClaims,
    submitClaimToInsurer,
    recordInsurerDecision,
    getPortalClaimById,
    validatePortalClaim,
    getClaimHistorySummaryList,
    getClaimHistoryDetail
};
