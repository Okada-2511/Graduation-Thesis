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
const fs = require('fs');
const db = require('../config/database');
const tabularFileService = require('./tabularFileService');
const storageService = require('./storageService');
const { isValidICD10 } = require('../preValidationService');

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
        'Pending_Verification': 'PendingVerification',
        'PendingVerification': 'PendingVerification',
        'PENDING_VERIFICATION': 'PendingVerification',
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
 * Ánh xạ trạng thái hồ sơ sang nhãn tiếng Việt đồng bộ với giao diện Portal
 * @param {string} rawStatus Trạng thái thô hoặc đã chuẩn hóa
 * @returns {string} Nhãn trạng thái tiếng Việt
 */
function getClaimStatusLabelVi(rawStatus) {
    const norm = normalizeClaimStatus(rawStatus);
    const labelMap = {
        Received: 'Mới tiếp nhận',
        PendingVerification: 'Chờ kiểm tra',
        PreValidationOk: 'Đạt tiền kiểm',
        NeedMoreInfo: 'Cần bổ sung',
        SubmittedToInsurer: 'Đã gửi DNBH',
        FailedSubmission: 'Lỗi gửi DNBH',
        Approved: 'Đã duyệt',
        PartiallyApproved: 'Duyệt một phần',
        Rejected: 'Từ chối'
    };
    return labelMap[norm] || norm;
}

/**
 * Mở rộng một mã trạng thái bộ lọc thành danh sách biến thể lưu trong PostgreSQL
 * @param {string} status Giá trị trạng thái từ query param
 * @returns {Array<string>}
 */
function expandClaimStatusFilterGroup(status) {
    const clean = String(status || '').trim();
    const statusGroupMap = {
        Received: ['Received', 'RECEIVED'],
        PendingVerification: ['PendingVerification', 'Pending_Verification', 'PENDING_VERIFICATION'],
        Pending_Verification: ['PendingVerification', 'Pending_Verification', 'PENDING_VERIFICATION'],
        PreValidationOk: ['PreValidationOk', 'Ready to Submit', 'READY TO SUBMIT'],
        NeedMoreInfo: ['NeedMoreInfo', 'Need_More_Info', 'NEED_MORE_INFO', 'Pending Docs', 'PENDING DOCS'],
        SubmittedToInsurer: ['SubmittedToInsurer', 'Submitted', 'SUBMITTED'],
        FailedSubmission: ['FailedSubmission', 'Failed_Submission', 'FAILED_SUBMISSION'],
        Failed_Submission: ['FailedSubmission', 'Failed_Submission', 'FAILED_SUBMISSION'],
        Approved: ['Approved', 'APPROVED'],
        PartiallyApproved: ['PartiallyApproved', 'Partially_Approved', 'Partially Approved', 'Partially approved'],
        Rejected: ['Rejected', 'REJECTED']
    };
    return statusGroupMap[clean] || [clean];
}

/**
 * Tra cứu mã nhân viên hợp lệ từ bảng NhanVien trong PostgreSQL (không hardcode mã seed)
 * @param {Object} executor Client hoặc db pool có phương thức query()
 * @param {string|null} [preferredId=null] Mã nhân viên ưu tiên nếu có
 * @param {boolean} [required=true] Có bắt buộc phải tìm thấy trong bảng NhanVien hay không
 * @returns {Promise<string|null>} Mã nhân viên hợp lệ trong PostgreSQL
 */
async function resolveActiveEmployeeId(executor, preferredId = null, required = true) {
    try {
        const cleanPref = String(preferredId || '').trim();
        if (cleanPref) {
            const prefRes = await executor.query(
                `SELECT MaNV FROM NhanVien WHERE TRIM(MaNV) = TRIM($1) LIMIT 1;`,
                [cleanPref]
            );
            if (prefRes.rowCount > 0) {
                return String(prefRes.rows[0].manv || '').trim();
            }
        }

        const firstRes = await executor.query(
            `SELECT MaNV
             FROM NhanVien
             ORDER BY CASE WHEN UPPER(TrangThaiNV) = 'ACTIVE' THEN 0 ELSE 1 END ASC, MaNV ASC
             LIMIT 1;`
        );
        if (firstRes.rowCount > 0) {
            return String(firstRes.rows[0].manv || '').trim();
        }

        if (required) {
            const err = new Error('Chưa có nhân viên hợp lệ trong bảng NhanVien của PostgreSQL.');
            err.statusCode = 400;
            throw err;
        }
        return null;
    } catch (error) {
        console.error('Lỗi trong resolveActiveEmployeeId:', error.message);
        throw error;
    }
}

/**
 * Đồng bộ bộ đếm Sequence cho 4 bảng tích hợp DNBH (IDENTITY) để tránh lỗi trùng khóa chính
 * khi cơ sở dữ liệu được nạp dữ liệu mẫu bằng OVERRIDING SYSTEM VALUE
 * @param {Object} client Kết nối PostgreSQL trong transaction hiện hành
 */
async function syncIntegrationSequences(client) {
    try {
        const targets = [
            { table: 'luotguiboithuong', col: 'maluotgui' },
            { table: 'phanhoinhabaohiem', col: 'maphanhoi' },
            { table: 'yeucaubosungthongtin', col: 'maycbs' },
            { table: 'nhatkytichhop', col: 'manhatky' }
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
 * Hỗ trợ lọc theo khoảng thời gian (range: 'all' | '6m' | '12m') hoặc năm cụ thể (year)
 * @param {Object} [filters={}] Bộ lọc thời gian tùy chọn ({ range, year })
 * @returns {Promise<Object>} Dữ liệu thống kê Dashboard
 */
async function getDashboardStats(filters = {}) {
    try {
        const rawRange = String(filters?.range || 'all').trim().toLowerCase();
        const rawYear = filters?.year ? Number.parseInt(String(filters.year).trim(), 10) : null;
        const validYear = Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100 ? rawYear : null;

        // Xây dựng mệnh đề lọc thời gian chung cho các truy vấn theo NgayYeuCau
        const dateConditions = [];
        const dateParams = [];
        if (validYear) {
            dateParams.push(validYear);
            dateConditions.push(`EXTRACT(YEAR FROM c.NgayYeuCau) = $${dateParams.length}`);
        } else if (rawRange === '6m') {
            dateConditions.push(`c.NgayYeuCau >= (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months')`);
        } else if (rawRange === '12m') {
            dateConditions.push(`c.NgayYeuCau >= (DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months')`);
        }
        const whereClause = dateConditions.length > 0 ? `WHERE ${dateConditions.join(' AND ')}` : '';
        const joinDateFilter = dateConditions.length > 0 ? `AND ${dateConditions.join(' AND ')}` : '';

        // 0. Lấy danh sách các năm có phát sinh hồ sơ bồi thường để đổ bộ lọc năm trên Dashboard
        const yearsSql = `
            SELECT DISTINCT EXTRACT(YEAR FROM NgayYeuCau)::INT AS yr
            FROM YeuCauBoiThuong
            WHERE NgayYeuCau IS NOT NULL
            ORDER BY yr DESC;
        `;
        const yearsRes = await db.query(yearsSql);
        const availableYears = yearsRes.rows
            .map((r) => Number(r.yr))
            .filter((y) => Number.isInteger(y));

        // 1. Truy vấn số lượng và tổng tiền yêu cầu theo trạng thái
        const statusSql = `
            SELECT 
                c.TrangThaiYCBT AS ClaimStatus,
                COUNT(*)::INT AS count,
                COALESCE(SUM(c.SoTienYeuCau), 0)::NUMERIC AS total_amount
            FROM YeuCauBoiThuong c
            ${whereClause}
            GROUP BY c.TrangThaiYCBT;
        `;
        const statusRes = await db.query(statusSql, dateParams);

        // 2. Truy vấn tổng số tiền đã được DNBH phê duyệt (theo phạm vi lọc thời gian)
        const approvedSql = `
            SELECT
                COALESCE(
                    NULLIF(
                        (
                            SELECT SUM(pr.SoTienDuyet)
                            FROM PhanHoiNhaBaoHiem pr
                            JOIN LuotGuiBoiThuong lg ON pr.MaLuotGui = lg.MaLuotGui
                            JOIN YeuCauBoiThuong c ON lg.MaYCBT = c.MaYCBT
                            WHERE UPPER(pr.QuyetDinh) IN ('APPROVED', 'PARTIALLY APPROVED', 'PARTIALLY_APPROVED')
                            ${joinDateFilter}
                        ),
                        0
                    ),
                    (
                        SELECT SUM(ce.SoTienDuyet)
                        FROM ChiPhiBoiThuong ce
                        JOIN YeuCauBoiThuong c ON ce.MaYCBT = c.MaYCBT
                        ${whereClause}
                    ),
                    0
                )::NUMERIC AS total_approved;
        `;
        const approvedRes = await db.query(approvedSql, dateParams);

        // 3. Truy vấn danh sách 10 hồ sơ gần đây nhất
        const recentSql = `
            SELECT 
                c.MaYCBT AS claim_id, c.SoYCBT AS ClaimNumber, c.LoaiYCBT AS ClaimType,
                c.NgayYeuCau AS ClaimDate, c.NgaySuCo AS IncidentDate,
                c.SoTienYeuCau AS ClaimAmount, c.TrangThaiYCBT AS ClaimStatus,
                c.MaThamChieuNBH AS InsurerClaimRef, c.MoTa AS Description,
                p.MaHDBH AS policy_id, p.SoHopDong AS PolicyNumber,
                cust.TenKH AS CustomerName,
                ins.MaNBH AS insurer_id, ins.TenNBH AS InsurerName, ins.KyHieuNBH AS InsurerCode,
                COALESCE(
                    (SELECT SUM(ce.SoTienDuyet) FROM ChiPhiBoiThuong ce WHERE ce.MaYCBT = c.MaYCBT),
                    0
                ) AS ApprovedAmount
            FROM YeuCauBoiThuong c
            JOIN HopDongBaoHiem p ON c.MaHDBH = p.MaHDBH
            JOIN KhachHang cust ON p.MaKH = cust.MaKH
            JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
            ORDER BY c.NgayYeuCau DESC, c.MaYCBT DESC
            LIMIT 10;
        `;
        const recentRes = await db.query(recentSql);

        // 4. Truy vấn thống kê theo từng Doanh nghiệp bảo hiểm (NhaBaoHiem) - tính đúng cả duyệt 1 phần
        const insurerSql = `
            WITH claim_approved AS (
                SELECT
                    c.MaYCBT,
                    COALESCE(
                        NULLIF(SUM(ce.SoTienDuyet), 0),
                        CASE
                            WHEN c.TrangThaiYCBT IN ('Approved', 'APPROVED') THEN c.SoTienYeuCau
                            ELSE 0
                        END,
                        0
                    )::NUMERIC AS approved_amount
                FROM YeuCauBoiThuong c
                LEFT JOIN ChiPhiBoiThuong ce ON ce.MaYCBT = c.MaYCBT
                GROUP BY c.MaYCBT, c.TrangThaiYCBT, c.SoTienYeuCau
            )
            SELECT 
                ins.MaNBH AS insurer_id,
                ins.KyHieuNBH AS InsurerCode,
                ins.TenNBH AS InsurerName,
                COUNT(c.MaYCBT)::INT AS total_claims,
                COALESCE(SUM(c.SoTienYeuCau), 0)::NUMERIC AS total_requested_amount,
                COALESCE(SUM(ca.approved_amount), 0)::NUMERIC AS total_approved_amount,
                COUNT(CASE WHEN c.TrangThaiYCBT IN ('Approved', 'APPROVED', 'Partially_Approved', 'PartiallyApproved', 'Partially Approved') THEN 1 END)::INT AS approved_count,
                COUNT(CASE WHEN c.TrangThaiYCBT IN ('Rejected', 'REJECTED') THEN 1 END)::INT AS rejected_count,
                COUNT(CASE WHEN c.TrangThaiYCBT NOT IN ('Approved', 'APPROVED', 'Partially_Approved', 'PartiallyApproved', 'Partially Approved', 'Rejected', 'REJECTED') AND c.MaYCBT IS NOT NULL THEN 1 END)::INT AS pending_count
            FROM NhaBaoHiem ins
            LEFT JOIN YeuCauBoiThuong c ON ins.MaNBH = c.MaNBH ${joinDateFilter}
            LEFT JOIN claim_approved ca ON ca.MaYCBT = c.MaYCBT
            GROUP BY ins.MaNBH, ins.KyHieuNBH, ins.TenNBH
            ORDER BY total_requested_amount DESC, total_claims DESC, ins.TenNBH ASC;
        `;
        const insurerRes = await db.query(insurerSql, dateParams);

        // 5. Truy vấn thống kê xu hướng hồ sơ và chi phí bồi thường theo tháng (YYYY-MM)
        const monthlySql = `
            WITH claim_approved AS (
                SELECT
                    c.MaYCBT,
                    COALESCE(
                        NULLIF(SUM(ce.SoTienDuyet), 0),
                        CASE
                            WHEN c.TrangThaiYCBT IN ('Approved', 'APPROVED') THEN c.SoTienYeuCau
                            ELSE 0
                        END,
                        0
                    )::NUMERIC AS approved_amount
                FROM YeuCauBoiThuong c
                LEFT JOIN ChiPhiBoiThuong ce ON ce.MaYCBT = c.MaYCBT
                GROUP BY c.MaYCBT, c.TrangThaiYCBT, c.SoTienYeuCau
            )
            SELECT
                TO_CHAR(DATE_TRUNC('month', c.NgayYeuCau), 'YYYY-MM') AS month_key,
                COUNT(c.MaYCBT)::INT AS total_claims,
                COUNT(CASE WHEN c.TrangThaiYCBT IN ('Approved', 'APPROVED', 'Partially_Approved', 'PartiallyApproved', 'Partially Approved') THEN 1 END)::INT AS approved_claims,
                COUNT(CASE WHEN c.TrangThaiYCBT IN ('Rejected', 'REJECTED') THEN 1 END)::INT AS rejected_claims,
                COALESCE(SUM(c.SoTienYeuCau), 0)::NUMERIC AS total_requested_amount,
                COALESCE(SUM(ca.approved_amount), 0)::NUMERIC AS total_approved_amount
            FROM YeuCauBoiThuong c
            LEFT JOIN claim_approved ca ON ca.MaYCBT = c.MaYCBT
            ${whereClause}
            GROUP BY DATE_TRUNC('month', c.NgayYeuCau)
            ORDER BY month_key ASC;
        `;
        const monthlyRes = await db.query(monthlySql, dateParams);

        // 6. Truy vấn cơ cấu hồ sơ theo loại quyền lợi bồi thường (LoaiYCBT)
        const claimTypeSql = `
            WITH claim_approved AS (
                SELECT
                    c.MaYCBT,
                    COALESCE(
                        NULLIF(SUM(ce.SoTienDuyet), 0),
                        CASE
                            WHEN c.TrangThaiYCBT IN ('Approved', 'APPROVED') THEN c.SoTienYeuCau
                            ELSE 0
                        END,
                        0
                    )::NUMERIC AS approved_amount
                FROM YeuCauBoiThuong c
                LEFT JOIN ChiPhiBoiThuong ce ON ce.MaYCBT = c.MaYCBT
                GROUP BY c.MaYCBT, c.TrangThaiYCBT, c.SoTienYeuCau
            )
            SELECT
                COALESCE(NULLIF(UPPER(TRIM(c.LoaiYCBT)), ''), 'OTHER') AS claim_type,
                COUNT(c.MaYCBT)::INT AS total_claims,
                COALESCE(SUM(c.SoTienYeuCau), 0)::NUMERIC AS total_requested_amount,
                COALESCE(SUM(ca.approved_amount), 0)::NUMERIC AS total_approved_amount
            FROM YeuCauBoiThuong c
            LEFT JOIN claim_approved ca ON ca.MaYCBT = c.MaYCBT
            ${whereClause}
            GROUP BY COALESCE(NULLIF(UPPER(TRIM(c.LoaiYCBT)), ''), 'OTHER')
            ORDER BY total_claims DESC, total_requested_amount DESC;
        `;
        const claimTypeRes = await db.query(claimTypeSql, dateParams);

        const statusCounts = {
            Received: 0,
            PendingVerification: 0,
            PreValidationOk: 0,
            NeedMoreInfo: 0,
            SubmittedToInsurer: 0,
            FailedSubmission: 0,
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
        const internalProcessingCount =
            statusCounts.Received + statusCounts.PendingVerification + statusCounts.PreValidationOk;
        const inProgressCount =
            internalProcessingCount + statusCounts.SubmittedToInsurer + statusCounts.FailedSubmission;
        const approvedTotalCount = statusCounts.Approved + statusCounts.PartiallyApproved;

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

        const monthlyStats = monthlyRes.rows.map(r => ({
            month: r.month_key,
            totalClaims: Number(r.total_claims || 0),
            approvedClaims: Number(r.approved_claims || 0),
            rejectedClaims: Number(r.rejected_claims || 0),
            totalRequestedAmount: Number(r.total_requested_amount || 0),
            totalApprovedAmount: Number(r.total_approved_amount || 0)
        }));

        const byClaimType = claimTypeRes.rows.map(r => ({
            claimType: r.claim_type,
            totalClaims: Number(r.total_claims || 0),
            totalRequestedAmount: Number(r.total_requested_amount || 0),
            totalApprovedAmount: Number(r.total_approved_amount || 0)
        }));

        return {
            totalClaims,
            statusCounts,
            receivedCount: statusCounts.Received,
            pendingVerificationCount: statusCounts.PendingVerification,
            preValidationOkCount: statusCounts.PreValidationOk,
            needMoreInfoCount: statusCounts.NeedMoreInfo,
            submittedToInsurerCount: statusCounts.SubmittedToInsurer,
            failedSubmissionCount: statusCounts.FailedSubmission,
            internalProcessingCount,
            inProgressCount,
            approvedCount: approvedTotalCount,
            fullApprovedCount: statusCounts.Approved,
            partiallyApprovedCount: statusCounts.PartiallyApproved,
            rejectedCount: statusCounts.Rejected,
            totalRequestedAmount,
            totalClaimAmount: totalRequestedAmount,
            totalApprovedAmount,
            recentClaims,
            insurerStats,
            byInsurer: insurerStats,
            monthlyStats,
            byClaimType,
            availableYears,
            appliedFilter: {
                range: validYear ? 'year' : rawRange,
                year: validYear
            }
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
async function createClaim(payload = {}, uploadedFilesInput = null) {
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

    const createBadRequest = (message) => {
        const err = new Error(message);
        err.statusCode = 400;
        return err;
    };

    // 1. Kiểm tra bắt buộc tối thiểu 1 tệp chứng từ đính kèm hợp lệ (hỗ trợ cả 1 tệp lẫn nhiều tệp)
    const normalizedUploadedFiles = (Array.isArray(uploadedFilesInput) ? uploadedFilesInput : [uploadedFilesInput])
        .filter((f) => f && Buffer.isBuffer(f.buffer) && f.buffer.length > 0);
    if (normalizedUploadedFiles.length === 0) {
        throw createBadRequest('Vui lòng đính kèm tối thiểu 1 tệp chứng từ khi nộp hồ sơ mới.');
    }

    const resolvedPolicyId = String(policyId || PolicyID || '').trim();
    const resolvedProviderId = String(providerId || ProviderID || '').trim();
    if (!resolvedPolicyId) {
        throw createBadRequest('Vui lòng chọn Hợp đồng bảo hiểm hợp lệ để tạo hồ sơ.');
    }
    if (!resolvedProviderId) {
        throw createBadRequest('Vui lòng chọn Cơ sở y tế khám/điều trị hợp lệ.');
    }

    const resolvedDiagnosisCode = String(diagnosisCode || DiagnosisCode || '').trim().toUpperCase();
    if (!resolvedDiagnosisCode || !isValidICD10(resolvedDiagnosisCode)) {
        throw createBadRequest(`Mã chẩn đoán bệnh (${resolvedDiagnosisCode || 'Trống'}) không đúng định dạng ICD-10.`);
    }

    const resolvedDiagnosisDesc = String(diagnosisDescription || DiagnosisDescription || '').trim();
    if (!resolvedDiagnosisDesc) {
        throw createBadRequest('Vui lòng nhập nội dung Chẩn đoán y khoa.');
    }

    const resolvedDescription = String(description || Description || '').trim();
    if (!resolvedDescription) {
        throw createBadRequest('Vui lòng nhập Ghi chú / mô tả yêu cầu bồi thường.');
    }

    const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const todayIso = new Date().toISOString().slice(0, 10);
    const resolvedIncidentDate = String(incidentDate || IncidentDate || '').trim();
    if (!resolvedIncidentDate || !isoDateRegex.test(resolvedIncidentDate)) {
        throw createBadRequest('Vui lòng chọn Ngày khám / xảy ra sự kiện bảo hiểm hợp lệ.');
    }
    if (resolvedIncidentDate > todayIso) {
        throw createBadRequest('Ngày khám / xảy ra sự kiện bảo hiểm không được lớn hơn ngày hiện tại.');
    }

    const resolvedAdmissionDate = String(admissionDate || AdmissionDate || resolvedIncidentDate).trim();
    if (!isoDateRegex.test(resolvedAdmissionDate)) {
        throw createBadRequest('Ngày nhập viện không đúng định dạng hợp lệ.');
    }
    if (resolvedAdmissionDate > todayIso) {
        throw createBadRequest('Ngày nhập viện không được lớn hơn ngày hiện tại.');
    }

    const resolvedDischargeDate = String(dischargeDate || DischargeDate || '').trim() || null;
    if (resolvedDischargeDate) {
        if (!isoDateRegex.test(resolvedDischargeDate)) {
            throw createBadRequest('Ngày xuất viện không đúng định dạng hợp lệ.');
        }
        if (resolvedDischargeDate < resolvedAdmissionDate) {
            throw createBadRequest('Ngày xuất viện không được nhỏ hơn ngày nhập viện.');
        }
    }

    const resolvedClaimType = claimType || ClaimType || payload.treatmentType || 'OUTPATIENT';
    const resolvedChannel = receivedChannel || ReceivedChannel || 'WEB_PORTAL';
    const requestedCreatedBy = String(createdBy || CreatedBy || '').trim() || null;
    const requestedAssignedTo = String(assignedTo || AssignedTo || '').trim() || null;

    const normalizedExpenses = Array.isArray(expenses)
        ? expenses
            .map((item, idx) => ({
                ExpenseType: String(item.expenseType || item.ExpenseType || '').trim() || `Khoản mục chi phí #${idx + 1}`,
                BenefitCode: item.benefitCode || item.BenefitCode || 'OUT_GEN',
                RequestedAmount: Number(item.requestedAmount ?? item.RequestedAmount ?? item.amount ?? 0)
            }))
            .filter((item) => Number.isFinite(item.RequestedAmount) && item.RequestedAmount > 0)
        : [];

    if (normalizedExpenses.length === 0) {
        throw createBadRequest('Vui lòng thêm ít nhất một khoản mục chi phí hợp lệ lớn hơn 0 đ.');
    }

    const calculatedAmount = normalizedExpenses.reduce((sum, e) => sum + Number(e.RequestedAmount || 0), 0);
    const resolvedClaimAmount = calculatedAmount;
    if (!Number.isFinite(resolvedClaimAmount) || resolvedClaimAmount <= 0) {
        throw createBadRequest('Tổng số tiền yêu cầu bồi thường phải lớn hơn 0 đ.');
    }

    let client = null;
    const savedAbsoluteFilePaths = [];
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        const resolvedCreatedBy = await resolveActiveEmployeeId(client, requestedCreatedBy, true);
        const resolvedAssignedTo = requestedAssignedTo
            ? await resolveActiveEmployeeId(client, requestedAssignedTo, false) || resolvedCreatedBy
            : resolvedCreatedBy;

        // 1. Tìm thông tin hợp đồng để lấy InsurerID
        const polRes = await client.query(
            `SELECT p.MaHDBH AS policy_id, p.SoHopDong AS PolicyNumber, p.MaNBH AS insurer_id,
                    cust.TenKH AS CustomerName, ins.TenNBH AS InsurerName
             FROM HopDongBaoHiem p
             JOIN KhachHang cust ON p.MaKH = cust.MaKH
             JOIN NhaBaoHiem ins ON p.MaNBH = ins.MaNBH
             WHERE p.MaHDBH = $1 LIMIT 1;`,
            [resolvedPolicyId]
        );

        const policyRow = polRes.rows[0];
        if (!policyRow) {
            const notFoundErr = new Error(`Không tìm thấy hợp đồng bảo hiểm với mã ${resolvedPolicyId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }
        const resolvedInsurerId = String(insurerId || InsurerID || policyRow.insurer_id || policyRow.insurerid || '').trim();

        // 1b. Kiểm tra tồn tại Cơ sở y tế trước khi chèn
        const provRes = await client.query(
            `SELECT MaCSYT FROM CoSoYTe WHERE MaCSYT = $1 LIMIT 1;`,
            [resolvedProviderId]
        );
        if (provRes.rows.length === 0) {
            const provErr = new Error(`Không tìm thấy cơ sở y tế với mã ${resolvedProviderId}`);
            provErr.statusCode = 404;
            throw provErr;
        }

        // 2. Sinh mã định danh CHAR(6) cho ClaimID
        const maxClaimRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaYCBT FROM 4) AS INTEGER)), 0) AS max_num
             FROM YeuCauBoiThuong WHERE MaYCBT ~ '^CLM[0-9]+$';`
        );
        const nextClaimIdx = Number(maxClaimRes.rows[0]?.max_num || 0) + 1;
        const claimId = `CLM${String(nextClaimIdx).padStart(3, '0')}`;
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const claimNumber = `CLM-${dateStr}-${String(nextClaimIdx).padStart(4, '0')}`;

        // 3. Thêm bản ghi vào bảng YeuCauBoiThuong
        await client.query(
            `INSERT INTO YeuCauBoiThuong (
                MaYCBT, MaHDBH, MaNBH, SoYCBT, MaThamChieuNBH,
                LoaiYCBT, NgayYeuCau, NgaySuCo, SoTienYeuCau, TrangThaiYCBT,
                MoTa, KenhTiepNhan, NguoiTao, NguoiXuLy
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

        // 4. Thêm bản ghi vào bảng HoSoYTe
        const medMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaHSYT FROM 4) AS INTEGER)), 0) AS max_num
             FROM HoSoYTe WHERE MaHSYT ~ '^MED[0-9]+$';`
        );
        const recordId = `MED${String(Number(medMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;

        await client.query(
            `INSERT INTO HoSoYTe (
                MaHSYT, MaYCBT, MaCSYT, MaChanDoan, MoTaChanDoan,
                NgayNhapVien, NgayXuatVien, LoaiDieuTri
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

        // 5. Thêm danh sách chi phí vào bảng ChiPhiBoiThuong
        const expMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaChiPhi FROM 4) AS INTEGER)), 0) AS max_num
             FROM ChiPhiBoiThuong WHERE MaChiPhi ~ '^EXP[0-9]+$';`
        );
        let expBase = Number(expMaxRes.rows[0]?.max_num || 0);
        const insertedExpenses = [];

        for (const item of normalizedExpenses) {
            expBase += 1;
            const expenseId = `EXP${String(expBase).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO ChiPhiBoiThuong (
                    MaChiPhi, MaYCBT, LoaiChiPhi, MaQuyenLoi, SoTienYeuCau,
                    SoTienHopLe, SoTienTuChoi, SoTienDuyet, LyDo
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

        // 6. Lưu toàn bộ danh sách tệp chứng từ ban đầu vào kho lưu trữ và bảng ChungTuBoiThuong trong cùng Transaction
        const docMaxRes = await client.query(`
            SELECT COALESCE(
                MAX(
                    CASE
                        WHEN TRIM(MaChungTu) ~ '^DOC[0-9]+$'
                        THEN CAST(SUBSTRING(TRIM(MaChungTu) FROM 4) AS INTEGER)
                        ELSE 0
                    END
                ),
                0
            ) AS max_num
            FROM ChungTuBoiThuong;
        `);
        let docBase = Number(docMaxRes.rows[0]?.max_num || 0);
        const insertedDocuments = [];

        for (const fileItem of normalizedUploadedFiles) {
            docBase += 1;
            const documentId = `DOC${String(docBase).padStart(3, '0')}`;
            const fileHash = crypto.createHash('sha256').update(fileItem.buffer).digest('hex');
            const relativeKey = storageService.buildRelativeKey(claimId, fileItem.originalname || 'document.bin');
            const savedFile = await storageService.saveFile(relativeKey, fileItem.buffer);
            savedAbsoluteFilePaths.push(savedFile.absolutePath);

            const rawDocType = String(fileItem.documentType || 'FINANCIAL_INVOICE').trim();
            const isStandardCode = /^[A-Z0-9_]+$/i.test(rawDocType);
            const docType = (isStandardCode ? rawDocType.toUpperCase() : rawDocType).slice(0, 50) || 'FINANCIAL_INVOICE';
            const docSource = String(fileItem.source || 'customer').trim();

            await client.query(
                `INSERT INTO ChungTuBoiThuong (
                    MaChungTu, MaYCBT, LoaiChungTu, DuongDanTep, DinhDangTep,
                    KichThuocTep, MaBamTep, NguonTaiLen, ThoiGianTaiLen, TrangThaiXacMinh
                ) VALUES (
                    $1, $2, $3, $4, $5,
                    $6, $7, $8, CURRENT_TIMESTAMP, 'PENDING'
                );`,
                [
                    documentId,
                    claimId,
                    docType,
                    relativeKey,
                    fileItem.mimetype || 'application/octet-stream',
                    fileItem.size || fileItem.buffer.length,
                    fileHash,
                    docSource
                ]
            );

            insertedDocuments.push({
                DocumentID: documentId,
                ClaimID: claimId,
                DocumentType: docType,
                FilePath: relativeKey,
                MimeType: fileItem.mimetype || 'application/octet-stream',
                FileSize: fileItem.size || fileItem.buffer.length,
                FileHash: fileHash,
                Source: docSource,
                VerificationStatus: 'PENDING'
            });
        }

        // 7. Ghi nhận lịch sử khởi tạo vào bảng LichSuBoiThuong
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
             FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
        );
        const historyId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;

        await client.query(
            `INSERT INTO LichSuBoiThuong (
                MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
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
            expenses: insertedExpenses,
            documents: insertedDocuments
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch tạo hồ sơ:', rbErr.message);
            }
        }
        for (const filePathToClean of savedAbsoluteFilePaths) {
            try {
                await fs.promises.unlink(filePathToClean);
            } catch (unlinkErr) {
                if (unlinkErr.code !== 'ENOENT') {
                    console.error('Không thể dọn tệp chứng từ sau khi ROLLBACK:', unlinkErr.message);
                }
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
    const requestedActorId = String(options.actorId || options.employeeId || '').trim() || null;
    const noteInput = options.note || '';
    const forceResubmit = Boolean(options.forceResubmit);

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        const actorId = (await resolveActiveEmployeeId(client, requestedActorId, false)) || 'System';

        // Đảm bảo bộ đếm Sequence các bảng tích hợp luôn đồng bộ với MAX(id)
        await syncIntegrationSequences(client);

        const claimRes = await client.query(
            `SELECT
                c.MaYCBT AS claim_id, c.MaHDBH AS policy_id, c.MaNBH AS insurer_id,
                c.SoYCBT AS claimnumber, c.MaThamChieuNBH AS insurerclaimref,
                c.SoTienYeuCau AS claimamount, c.TrangThaiYCBT AS claimstatus,
                ins.KyHieuNBH AS InsurerCode, ins.TenNBH AS InsurerName, ins.DuongDanAPI AS ApiBaseUrl
             FROM YeuCauBoiThuong c
             JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
             WHERE c.MaYCBT = $1 FOR UPDATE;`,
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
            `SELECT
                MaLuotGui AS submission_id, MaYCBT AS claim_id, MaNBH AS insurer_id,
                MaThamChieuNBH AS insurerclaimref, LanThu AS attemptno,
                TrangThaiGui AS submissionstatus, ThoiGianGui AS submittedat
             FROM LuotGuiBoiThuong
             WHERE MaYCBT = $1
             ORDER BY LanThu DESC, MaLuotGui DESC;`,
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

        // Chỉ hồ sơ đã đạt tiền kiểm (PreValidationOk) mới được gửi / gửi lại sang DNBH
        if (normOldStatus !== 'PreValidationOk') {
            const notReadyErr = new Error(
                `Hồ sơ ${claimId} chưa đạt tiền kiểm (trạng thái hiện tại: "${getClaimStatusLabelVi(normOldStatus)}"). ` +
                'Vui lòng chạy Tiền kiểm tra và chỉ gửi DNBH khi hồ sơ ở trạng thái "Đạt tiền kiểm".'
            );
            notReadyErr.statusCode = 400;
            throw notReadyErr;
        }

        // Nếu lượt gửi mới nhất vẫn đang chờ DNBH phản hồi (Sent) nhưng trạng thái hồ sơ bị kẹt ở Mức 1 -> đồng bộ sang Mức 2.
        // Lượt gửi đã Acknowledged nghĩa là DNBH đã phản hồi (vd yêu cầu bổ sung) -> phải tạo lượt gửi lại mới.
        if (latestSubStatus === 'SENT' && !forceResubmit) {
            const syncedRef = claimRow.insurerclaimref || latestSub.insurerclaimref || `${insurerCode}-REF-${Date.now().toString().slice(-5)}`;
            await client.query(
                `UPDATE YeuCauBoiThuong SET TrangThaiYCBT = 'SubmittedToInsurer', MaThamChieuNBH = $1 WHERE MaYCBT = $2;`,
                [syncedRef, claimId]
            );
            const hisMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
                 FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
            );
            const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO LichSuBoiThuong (
                    MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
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

        // 1. Tạo bản ghi trong LuotGuiBoiThuong (Lượt gửi Outbound)
        const subRes = await client.query(
            `INSERT INTO LuotGuiBoiThuong (
                MaYCBT, MaNBH, MaThamChieuNBH, KhoaChongTrungLap,
                MaBamDuLieuGui, LanThu, TrangThaiGui, ThoiGianGui
            ) VALUES ($1, $2, $3, $4, $5, $6, 'Sent', CURRENT_TIMESTAMP)
            RETURNING MaLuotGui AS submission_id, ThoiGianGui AS SubmittedAt, LanThu AS AttemptNo;`,
            [claimId, insurerId, insurerClaimRef, idempotencyKey, payloadHash, nextAttemptNo]
        );
        const submissionId = subRes.rows[0]?.submission_id ?? subRes.rows[0]?.submissionid;

        // 1b. Đánh dấu thời điểm gửi chứng từ sang DNBH & đóng các yêu cầu bổ sung (YeuCauBoSungThongTin) nếu là lượt gửi lại
        await client.query(
            `UPDATE ChungTuBoiThuong
             SET ThoiGianGuiNBH = COALESCE(ThoiGianGuiNBH, CURRENT_TIMESTAMP)
             WHERE MaYCBT = $1;`,
            [claimId]
        );
        // Hồ sơ phải tiền kiểm đạt (PreValidationOk) trước khi gửi lại, nên đóng mọi yêu cầu bổ sung còn mở tại lượt gửi này
        await client.query(
            `UPDATE YeuCauBoSungThongTin
             SET TrangThaiYCBS = 'Resolved', ThoiGianHoanThanh = CURRENT_TIMESTAMP
             WHERE MaYCBT = $1 AND UPPER(TrangThaiYCBS) = 'OPEN';`,
            [claimId]
        );

        // 2. Cập nhật trạng thái hồ sơ sang SubmittedToInsurer và lưu MaThamChieuNBH
        const newStatus = 'SubmittedToInsurer';
        await client.query(
            `UPDATE YeuCauBoiThuong SET TrangThaiYCBT = $1, MaThamChieuNBH = $2 WHERE MaYCBT = $3;`,
            [newStatus, insurerClaimRef, claimId]
        );

        // 3. Ghi lịch sử thay đổi trạng thái vào LichSuBoiThuong
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
             FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
        );
        const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
        const historyNote = noteInput || (
            nextAttemptNo > 1
                ? `Gửi lại hồ sơ lần ${nextAttemptNo} sang ${insurerName} (Mã tham chiếu: ${insurerClaimRef})`
                : `Đã chuyển hồ sơ sang ${insurerName} (Mã tham chiếu: ${insurerClaimRef})`
        );

        await client.query(
            `INSERT INTO LichSuBoiThuong (
               MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
            ) VALUES ($1, $2, 'Employee', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, claimId, actorId, oldStatus, newStatus, historyNote]
        );

        // 4. Ghi nhật ký kỹ thuật vào NhatKyTichHop
        const correlationId = `CORR-${claimId}-ATT${nextAttemptNo}-${Date.now()}`;
        await client.query(
            `INSERT INTO NhatKyTichHop (
                MaTuongQuan, MaNBH, MaLuotGui, HuongGiaoDich, DiemCuoiAPI,
                PhuongThucHTTP, MaTrangThaiHTTP, DuLieuGui, DuLieuNhan, DoTreMs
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
            `SELECT
                MaYCBT AS claim_id, MaNBH AS insurer_id, SoTienYeuCau AS claimamount,
                TrangThaiYCBT AS claimstatus, MaThamChieuNBH AS insurerclaimref
             FROM YeuCauBoiThuong WHERE MaYCBT = $1 FOR UPDATE;`,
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

        // Chỉ ghi nhận kết quả DNBH khi hồ sơ đã thực sự được gửi sang DNBH (có lượt gửi Sent/Acknowledged)
        const latestSubRes = await client.query(
            `SELECT MaLuotGui AS submission_id, TrangThaiGui AS submissionstatus
             FROM LuotGuiBoiThuong WHERE MaYCBT = $1 ORDER BY LanThu DESC, MaLuotGui DESC LIMIT 1;`,
            [claimId]
        );
        const latestSubRow = latestSubRes.rows[0] || null;
        const latestSubState = String(latestSubRow?.submissionstatus || '').toUpperCase();
        const normOldStatus = normalizeClaimStatus(oldStatus);
        const DECISION_ALLOWED_STATUSES = new Set(['SubmittedToInsurer', 'NeedMoreInfo', 'Approved', 'PartiallyApproved', 'Rejected']);
        if (
            !latestSubRow ||
            (latestSubState !== 'SENT' && latestSubState !== 'ACKNOWLEDGED') ||
            !DECISION_ALLOWED_STATUSES.has(normOldStatus)
        ) {
            const notSentErr = new Error(
                `Hồ sơ ${claimId} chưa được gửi sang DNBH hoặc đang chờ gửi lại (trạng thái hiện tại: "${getClaimStatusLabelVi(normOldStatus)}"). ` +
                'Chỉ ghi nhận kết quả DNBH sau khi hồ sơ đã được gửi thành công.'
            );
            notSentErr.statusCode = 400;
            throw notSentErr;
        }

        // Truy vấn danh sách khoản mục chi phí hiện tại của hồ sơ để đối soát
        const expRes = await client.query(
            `SELECT MaChiPhi AS expense_id, SoTienYeuCau AS requestedamount
             FROM ChiPhiBoiThuong WHERE MaYCBT = $1 ORDER BY MaChiPhi ASC;`,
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
                    `UPDATE ChiPhiBoiThuong
                     SET SoTienHopLe = $1,
                         SoTienDuyet = $2,
                         SoTienTuChoi = $3,
                         LyDo = $4
                     WHERE MaChiPhi = $5 AND MaYCBT = $6;`,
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
                    `UPDATE ChiPhiBoiThuong
                     SET SoTienHopLe = SoTienYeuCau,
                         SoTienDuyet = SoTienYeuCau,
                         SoTienTuChoi = 0,
                         LyDo = $1
                     WHERE MaYCBT = $2;`,
                    [reason || 'Được DNBH phê duyệt chi trả', claimId]
                );
            } else if (normalizedDecision === 'REJECTED') {
                await client.query(
                    `UPDATE ChiPhiBoiThuong
                     SET SoTienHopLe = 0,
                         SoTienDuyet = 0,
                         SoTienTuChoi = SoTienYeuCau,
                         LyDo = $1
                     WHERE MaYCBT = $2;`,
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
                        `UPDATE ChiPhiBoiThuong
                         SET SoTienHopLe = $1,
                             SoTienDuyet = $1,
                             SoTienTuChoi = $2,
                             LyDo = $3
                         WHERE MaChiPhi = $4 AND MaYCBT = $5;`,
                        [allocApp, allocRej, reason || 'Được DNBH duyệt chi trả một phần', expId, claimId]
                    );
                }
            }
        }

        // Cập nhật lượt gửi mới nhất (đã kiểm tra tồn tại ở trên) sang Acknowledged và ghi thời điểm nhận callback
        const submissionId = latestSubRow.submission_id ?? latestSubRow.submissionid;
        await client.query(
            `UPDATE LuotGuiBoiThuong
             SET ThoiGianNhanCallback = CURRENT_TIMESTAMP,
                 TrangThaiGui = 'Acknowledged',
                 MaThamChieuNBH = COALESCE(NULLIF($2, ''), MaThamChieuNBH)
             WHERE MaLuotGui = $1;`,
            [submissionId, inputInsurerRef]
        );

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
            `INSERT INTO PhanHoiNhaBaoHiem (
                MaLuotGui, QuyetDinh, SoTienDuyet, SoTienTuChoi, LyDo, ThoiGianNhan, DuLieuGoc
            ) VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, $6::jsonb)
            RETURNING MaPhanHoi AS response_id, ThoiGianNhan AS ReceivedAt;`,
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
                    `INSERT INTO YeuCauBoSungThongTin (
                        MaYCBT, MaLuotGui, NoiDungYeuCau, ThoiGianYeuCau, HanHoanThanh, TrangThaiYCBS
                    ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP, $4::date, 'Open');`,
                    [claimId, submissionId, reason || 'Doanh nghiệp bảo hiểm yêu cầu bổ sung chứng từ y tế / hóa đơn.', validDueDate]
                );
            } else {
                await client.query(
                    `INSERT INTO YeuCauBoSungThongTin (
                        MaYCBT, MaLuotGui, NoiDungYeuCau, ThoiGianYeuCau, HanHoanThanh, TrangThaiYCBS
                    ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP, CURRENT_DATE + INTERVAL '14 days', 'Open');`,
                    [claimId, submissionId, reason || 'Doanh nghiệp bảo hiểm yêu cầu bổ sung chứng từ y tế / hóa đơn.']
                );
            }
        } else {
            // Đóng các yêu cầu bổ sung cũ nếu DNBH đã ra quyết định thẩm định cuối cùng
            await client.query(
                `UPDATE YeuCauBoSungThongTin
                 SET TrangThaiYCBS = 'Resolved', ThoiGianHoanThanh = COALESCE(ThoiGianHoanThanh, CURRENT_TIMESTAMP)
                 WHERE MaYCBT = $1 AND UPPER(TrangThaiYCBS) = 'OPEN';`,
                [claimId]
            );
        }

        // Cập nhật trạng thái và mã tham chiếu DNBH trên bảng YeuCauBoiThuong
        await client.query(
            `UPDATE YeuCauBoiThuong
             SET TrangThaiYCBT = $1,
                 MaThamChieuNBH = COALESCE(NULLIF($2, ''), MaThamChieuNBH)
             WHERE MaYCBT = $3;`,
            [newStatus, resolvedInsurerRef, claimId]
        );

        // Ghi nhật ký kỹ thuật chiều Inbound vào NhatKyTichHop
        const correlationId = `CORR-INB-${claimId}-${Date.now()}`;
        await client.query(
            `INSERT INTO NhatKyTichHop (
                MaTuongQuan, MaNBH, MaLuotGui, HuongGiaoDich, DiemCuoiAPI,
                PhuongThucHTTP, MaTrangThaiHTTP, DuLieuGui, DuLieuNhan, DoTreMs
            ) VALUES ($1, $2, $3, 'Inbound', '/webhooks/v1/insurer/claim-decision', 'POST', 200, $4::jsonb, $5::jsonb, 110);`,
            [
                correlationId,
                insurerId,
                submissionId,
                rawPayload,
                JSON.stringify({ ack: true, processedAt: new Date().toISOString() })
            ]
        );

        // Ghi nhận lịch sử thay đổi trạng thái hồ sơ vào LichSuBoiThuong
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
             FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
        );
        const hisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
        const historyNote = reason
            ? `Xác nhận phản hồi từ DNBH (${dbDecisionLabel}): ${reason}`
            : `Xác nhận kết quả thẩm định từ DNBH: ${dbDecisionLabel} (Số tiền duyệt: ${approvedAmount.toLocaleString('vi-VN')} đ)`;

        await client.query(
            `INSERT INTO LichSuBoiThuong (
                MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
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
async function validatePortalClaim(claimId, actorId = null) {
    try {
        const claimService = require('./claimService');
        const resolvedActorId =
            (await resolveActiveEmployeeId(db, actorId, false)) || 'System';
        const res = await claimService.validateAndUpdateClaimStatus(claimId, resolvedActorId);

        // Kiểm tra thêm hạn bổ sung & chứng từ mới đối với các yêu cầu bổ sung (YeuCauBoSungThongTin) đang OPEN
        try {
            const openReqRes = await db.query(
                `SELECT MaYCBS AS request_id, NoiDungYeuCau AS requestcontent,
                        ThoiGianYeuCau AS requestedat, HanHoanThanh AS duedate
                 FROM YeuCauBoSungThongTin
                 WHERE MaYCBT = $1 AND UPPER(TrangThaiYCBS) = 'OPEN'
                 ORDER BY HanHoanThanh ASC NULLS LAST, MaYCBS ASC;`,
                [claimId]
            );
            const openReqs = openReqRes.rows || [];
            if (openReqs.length > 0) {
                const todayIso = new Date().toISOString().slice(0, 10);
                const overdueList = openReqs.filter((r) => {
                    if (!r.duedate) return false;
                    const dueIso = r.duedate instanceof Date
                        ? r.duedate.toISOString().slice(0, 10)
                        : String(r.duedate).slice(0, 10);
                    return dueIso < todayIso;
                });

                if (overdueList.length > 0) {
                    const fmtDate = (raw) => {
                        const iso = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw).slice(0, 10);
                        const [y, m, d] = iso.split('-');
                        return `${d}/${m}/${y}`;
                    };
                    const earliestDue = fmtDate(overdueList[0].duedate);
                    res.validationResult.warnings = Array.isArray(res.validationResult.warnings)
                        ? res.validationResult.warnings
                        : [];
                    res.validationResult.warnings.push(
                        `Hồ sơ có ${overdueList.length} yêu cầu bổ sung đã quá hạn nộp (hạn sớm nhất: ${earliestDue}). Vẫn cho phép gửi lại DNBH để xem xét.`
                    );
                }

                // Kiểm tra đã có chứng từ mới tải lên sau thời điểm yêu cầu bổ sung chưa
                const latestReqTime = openReqs.reduce((maxT, r) => {
                    const t = r.requestedat ? new Date(r.requestedat).getTime() : 0;
                    return Math.max(maxT, t);
                }, 0);
                if (latestReqTime > 0) {
                    const newDocsRes = await db.query(
                        `SELECT COUNT(*)::int AS cnt
                         FROM ChungTuBoiThuong
                         WHERE MaYCBT = $1 AND ThoiGianTaiLen > to_timestamp($2 / 1000.0);`,
                        [claimId, latestReqTime]
                    );
                    const newDocsCount = Number(newDocsRes.rows[0]?.cnt || 0);
                    if (newDocsCount === 0) {
                        res.validationResult.warnings = Array.isArray(res.validationResult.warnings)
                            ? res.validationResult.warnings
                            : [];
                        res.validationResult.warnings.push(
                            'Chưa phát hiện tệp chứng từ mới nào được tải lên kể từ lúc DNBH yêu cầu bổ sung. Khuyến nghị tải thêm chứng từ bổ sung trước khi gửi lại DNBH.'
                        );
                    }
                }
            }
        } catch (infoErr) {
            console.warn(`Cảnh báo khi kiểm tra hạn bổ sung cho hồ sơ ${claimId}:`, infoErr.message);
        }

        const mappedStatus = res.validationResult.isValid ? 'PreValidationOk' : 'NeedMoreInfo';
        await db.query(`UPDATE YeuCauBoiThuong SET TrangThaiYCBT = $1 WHERE MaYCBT = $2;`, [mappedStatus, claimId]);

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
                c.MaYCBT AS claim_id,
                c.SoYCBT AS ClaimNumber,
                c.LoaiYCBT AS ClaimType,
                c.NgayYeuCau AS ClaimDate,
                c.NgaySuCo AS IncidentDate,
                c.SoTienYeuCau AS ClaimAmount,
                c.TrangThaiYCBT AS ClaimStatus,
                c.MaThamChieuNBH AS InsurerClaimRef,
                c.MoTa AS Description,
                p.MaHDBH AS policy_id,
                p.SoHopDong AS PolicyNumber,
                cust.TenKH AS CustomerName,
                ins.MaNBH AS insurer_id,
                ins.TenNBH AS InsurerName,
                ins.KyHieuNBH AS InsurerCode,
                COALESCE(his_agg.history_count, 0)::INT AS history_count,
                his_agg.last_changed_at,
                his_agg.last_note,
                COALESCE(sub_agg.submission_count, 0)::INT AS submission_count,
                COALESCE(log_agg.integration_log_count, 0)::INT AS integration_log_count
            FROM YeuCauBoiThuong c
            JOIN HopDongBaoHiem p ON c.MaHDBH = p.MaHDBH
            JOIN KhachHang cust ON p.MaKH = cust.MaKH
            JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
            LEFT JOIN LATERAL (
                SELECT
                    COUNT(*)::INT AS history_count,
                    MAX(h.ThoiGianThayDoi) AS last_changed_at,
                    (
                        SELECT h2.GhiChu
                        FROM LichSuBoiThuong h2
                        WHERE h2.MaYCBT = c.MaYCBT
                        ORDER BY h2.ThoiGianThayDoi DESC, h2.MaLichSu DESC
                        LIMIT 1
                    ) AS last_note
                FROM LichSuBoiThuong h
                WHERE h.MaYCBT = c.MaYCBT
            ) his_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT COUNT(*)::INT AS submission_count
                FROM LuotGuiBoiThuong cs
                WHERE cs.MaYCBT = c.MaYCBT
            ) sub_agg ON TRUE
            LEFT JOIN LATERAL (
                SELECT COUNT(il.MaNhatKy)::INT AS integration_log_count
                FROM NhatKyTichHop il
                JOIN LuotGuiBoiThuong cs2 ON il.MaLuotGui = cs2.MaLuotGui
                WHERE cs2.MaYCBT = c.MaYCBT
            ) log_agg ON TRUE
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'ALL') {
            const mappedGroup = expandClaimStatusFilterGroup(status);
            if (mappedGroup.length > 1) {
                params.push(mappedGroup);
                sql += ` AND c.TrangThaiYCBT = ANY($${params.length}::text[])`;
            } else {
                params.push(mappedGroup[0]);
                sql += ` AND c.TrangThaiYCBT = $${params.length}`;
            }
        }

        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                c.SoYCBT ILIKE $${params.length}
                OR cust.TenKH ILIKE $${params.length}
                OR p.SoHopDong ILIKE $${params.length}
                OR COALESCE(c.MaThamChieuNBH, '') ILIKE $${params.length}
                OR c.MaYCBT ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY COALESCE(his_agg.last_changed_at, c.NgayYeuCau::timestamptz) DESC, c.MaYCBT DESC;`;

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
                c.MaYCBT AS claim_id, c.SoYCBT AS ClaimNumber, c.LoaiYCBT AS ClaimType,
                c.NgayYeuCau AS ClaimDate, c.NgaySuCo AS IncidentDate,
                c.SoTienYeuCau AS ClaimAmount, c.TrangThaiYCBT AS ClaimStatus,
                c.MaThamChieuNBH AS InsurerClaimRef, c.MoTa AS Description,
                c.KenhTiepNhan AS ReceivedChannel, c.NguoiTao AS created_by, c.NguoiXuLy AS AssignedTo,
                p.MaHDBH AS policy_id, p.SoHopDong AS PolicyNumber, p.SoHopDongNBH AS InsurerPolicyNumber,
                cust.MaKH AS customer_id, cust.TenKH AS CustomerName, cust.SoDienThoai AS CustomerPhone,
                ins.MaNBH AS insurer_id, ins.KyHieuNBH AS InsurerCode, ins.TenNBH AS InsurerName,
                emp_create.TenNV AS CreatedByName,
                emp_assign.TenNV AS AssignedToName
            FROM YeuCauBoiThuong c
            JOIN HopDongBaoHiem p ON c.MaHDBH = p.MaHDBH
            JOIN KhachHang cust ON p.MaKH = cust.MaKH
            JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
            LEFT JOIN NhanVien emp_create ON c.NguoiTao = emp_create.MaNV
            LEFT JOIN NhanVien emp_assign ON c.NguoiXuLy = emp_assign.MaNV
            WHERE c.MaYCBT = $1
            LIMIT 1;
        `;
        const claimRes = await db.query(claimSql, [claimId]);
        if (claimRes.rows.length === 0) {
            return null;
        }
        const raw = claimRes.rows[0];

        // 2. Nhật ký thay đổi trạng thái (LichSuBoiThuong) kèm tên nhân viên / DNBH thực hiện
        const hisSql = `
            SELECT
                h.MaLichSu AS history_id, h.MaYCBT AS claim_id, h.LoaiTacNhan AS actortype,
                h.MaTacNhan AS actorid, h.TrangThaiCu AS oldstatus, h.TrangThaiMoi AS newstatus,
                h.GhiChu AS note, h.ThoiGianThayDoi AS changedat,
                COALESCE(emp.TenNV, ins_act.TenNBH) AS ActorName
            FROM LichSuBoiThuong h
            LEFT JOIN NhanVien emp ON TRIM(h.MaTacNhan) = TRIM(emp.MaNV)
            LEFT JOIN NhaBaoHiem ins_act ON TRIM(h.MaTacNhan) = TRIM(ins_act.MaNBH)
            WHERE h.MaYCBT = $1
            ORDER BY h.ThoiGianThayDoi DESC, h.MaLichSu DESC;
        `;
        const hisRes = await db.query(hisSql, [claimId]);

        // 3. Lịch sử các lượt gửi hồ sơ sang DNBH (LuotGuiBoiThuong)
        let claimSubmissions = [];
        try {
            const subSql = `
                SELECT
                    cs.MaLuotGui AS submission_id, cs.MaYCBT AS claim_id, cs.MaNBH AS insurer_id,
                    cs.MaThamChieuNBH AS insurerclaimref, cs.KhoaChongTrungLap AS idempotencykey,
                    cs.MaBamDuLieuGui AS requestpayloadhash, cs.LanThu AS attemptno,
                    cs.TrangThaiGui AS submissionstatus, cs.ThoiGianGui AS submittedat,
                    cs.ThoiGianThuLaiTiepTheo AS nextretryat, cs.ThoiGianNhanCallback AS callbackreceivedat,
                    cs.ThongBaoLoi AS errormessage,
                    ins.TenNBH AS InsurerName,
                    ins.KyHieuNBH AS InsurerCode
                FROM LuotGuiBoiThuong cs
                LEFT JOIN NhaBaoHiem ins ON cs.MaNBH = ins.MaNBH
                WHERE cs.MaYCBT = $1
                ORDER BY cs.LanThu DESC, cs.MaLuotGui DESC;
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
            console.warn('Cảnh báo khi truy vấn LuotGuiBoiThuong cho lịch sử:', subErr.message);
        }

        // 4. Lịch sử phản hồi thẩm định từ DNBH (PhanHoiNhaBaoHiem)
        let insurerResponses = [];
        try {
            const respSql = `
                SELECT
                    ir.MaPhanHoi AS response_id, ir.MaLuotGui AS submission_id,
                    ir.QuyetDinh AS decision, ir.SoTienDuyet AS approvedamount,
                    ir.SoTienTuChoi AS rejectedamount, ir.LyDo AS reason,
                    ir.ThoiGianNhan AS receivedat, ir.DuLieuGoc AS rawpayload,
                    cs.MaThamChieuNBH AS InsurerClaimRef,
                    cs.LanThu AS AttemptNo,
                    cs.TrangThaiGui AS SubmissionStatus
                FROM PhanHoiNhaBaoHiem ir
                JOIN LuotGuiBoiThuong cs ON ir.MaLuotGui = cs.MaLuotGui
                WHERE cs.MaYCBT = $1
                ORDER BY ir.ThoiGianNhan DESC, ir.MaPhanHoi DESC;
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
            console.warn('Cảnh báo khi truy vấn PhanHoiNhaBaoHiem cho lịch sử:', respErr.message);
        }

        // 5. Yêu cầu bổ sung chứng từ từ DNBH (YeuCauBoSungThongTin)
        let infoRequests = [];
        try {
            const infoSql = `
                SELECT
                    MaYCBS AS request_id, MaYCBT AS claim_id, MaLuotGui AS submission_id,
                    NoiDungYeuCau AS requestcontent, ThoiGianYeuCau AS requestedat,
                    HanHoanThanh AS duedate, TrangThaiYCBS AS inforequeststatus,
                    ThoiGianHoanThanh AS resolvedat
                FROM YeuCauBoSungThongTin
                WHERE MaYCBT = $1
                ORDER BY ThoiGianYeuCau DESC, MaYCBS DESC;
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
            console.warn('Cảnh báo khi truy vấn YeuCauBoSungThongTin cho lịch sử:', infoErr.message);
        }

        // 6. Sổ nhật ký kỹ thuật gọi API (NhatKyTichHop)
        let integrationLogs = [];
        try {
            const logSql = `
                SELECT
                    il.MaNhatKy AS log_id, il.MaTuongQuan AS correlation_id, il.MaNBH AS insurer_id,
                    il.MaLuotGui AS submission_id, il.HuongGiaoDich AS direction, il.DiemCuoiAPI AS endpoint,
                    il.PhuongThucHTTP AS httpmethod, il.MaTrangThaiHTTP AS httpstatus,
                    il.DuLieuGui AS requestpayload, il.DuLieuNhan AS responsepayload,
                    il.DoTreMs AS latencyms, il.ThoiGianTao AS createdat,
                    cs.LanThu AS AttemptNo,
                    cs.MaThamChieuNBH AS InsurerClaimRef,
                    ins.TenNBH AS InsurerName,
                    ins.KyHieuNBH AS InsurerCode
                FROM NhatKyTichHop il
                JOIN LuotGuiBoiThuong cs ON il.MaLuotGui = cs.MaLuotGui
                LEFT JOIN NhaBaoHiem ins ON il.MaNBH = ins.MaNBH
                WHERE cs.MaYCBT = $1
                ORDER BY il.ThoiGianTao DESC, il.MaNhatKy DESC;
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
            console.warn('Cảnh báo khi truy vấn NhatKyTichHop cho lịch sử:', logErr.message);
        }

        // 7. Các mốc sự kiện chứng từ (ChungTuBoiThuong)
        let documentEvents = [];
        try {
            const docSql = `
                SELECT
                    d.MaChungTu AS document_id, d.LoaiChungTu AS DocumentType, d.DuongDanTep AS FilePath,
                    d.NguonTaiLen AS Source, d.ThoiGianTaiLen AS UploadedAt,
                    d.TrangThaiXacMinh AS VerificationStatus, d.NguoiXacMinh AS VerifiedBy,
                    d.ThoiGianXacMinh AS VerifiedAt, d.ThoiGianGuiNBH AS SentToInsurerAt,
                    emp.TenNV AS VerifiedByName
                FROM ChungTuBoiThuong d
                LEFT JOIN NhanVien emp ON d.NguoiXacMinh = emp.MaNV
                WHERE d.MaYCBT = $1
                ORDER BY d.ThoiGianTaiLen DESC, d.MaChungTu DESC;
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
            console.warn('Cảnh báo khi truy vấn ChungTuBoiThuong cho lịch sử:', docErr.message);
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
 * @param {string|null} [actorId=null] Mã nhân viên thực hiện
 * @returns {Promise<Object>} Chi tiết hồ sơ sau khi cập nhật
 */
async function updateClaim(claimId, payload = {}, actorId = null) {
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

        // 1. Khóa bản ghi YeuCauBoiThuong hiện hành để kiểm tra trạng thái
        const curRes = await client.query(
            `SELECT
                MaYCBT AS claim_id, MaHDBH AS policy_id, MaNBH AS insurer_id,
                LoaiYCBT AS claimtype, NgaySuCo AS incidentdate, SoTienYeuCau AS claimamount,
                TrangThaiYCBT AS claimstatus, MoTa AS description, NguoiXuLy AS assignedto
             FROM YeuCauBoiThuong WHERE MaYCBT = $1 FOR UPDATE;`,
            [cleanClaimId]
        );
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
            `SELECT MaHDBH AS policy_id, MaNBH AS insurer_id, SoHopDong AS PolicyNumber FROM HopDongBaoHiem WHERE MaHDBH = $1 LIMIT 1;`,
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

        // 3. Đồng bộ bảng kê chi phí ChiPhiBoiThuong & tính tổng số tiền yêu cầu mới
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
                `SELECT MaChiPhi AS expense_id FROM ChiPhiBoiThuong WHERE MaYCBT = $1;`,
                [cleanClaimId]
            );
            const existingExpIds = new Set(existingExpRes.rows.map((r) => String(r.expense_id || '').trim()));
            const keepIds = new Set();

            const expMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(MaChiPhi FROM 4) AS INTEGER)), 0) AS max_num
                 FROM ChiPhiBoiThuong WHERE MaChiPhi ~ '^EXP[0-9]+$';`
            );
            let expSeq = Number(expMaxRes.rows[0]?.max_num || 0);

            nextClaimAmount = 0;
            for (const item of cleanedExpenses) {
                nextClaimAmount += item.requestedAmount;
                if (item.expenseId && existingExpIds.has(item.expenseId)) {
                    keepIds.add(item.expenseId);
                    await client.query(
                        `UPDATE ChiPhiBoiThuong
                         SET LoaiChiPhi = $1,
                             MaQuyenLoi = $2,
                             SoTienYeuCau = $3,
                             SoTienHopLe = $3
                         WHERE MaChiPhi = $4 AND MaYCBT = $5;`,
                        [item.expenseType, item.benefitCode, item.requestedAmount, item.expenseId, cleanClaimId]
                    );
                } else {
                    expSeq += 1;
                    const newExpId = `EXP${String(expSeq).padStart(3, '0')}`;
                    keepIds.add(newExpId);
                    await client.query(
                        `INSERT INTO ChiPhiBoiThuong (
                            MaChiPhi, MaYCBT, LoaiChiPhi, MaQuyenLoi, SoTienYeuCau,
                            SoTienHopLe, SoTienTuChoi, SoTienDuyet, LyDo
                        ) VALUES ($1, $2, $3, $4, $5, $5, NULL, NULL, NULL);`,
                        [newExpId, cleanClaimId, item.expenseType, item.benefitCode, item.requestedAmount]
                    );
                }
            }

            // Xóa các khoản mục chi phí đã bị người dùng gỡ bỏ khỏi bảng kê
            for (const oldId of existingExpIds) {
                if (!keepIds.has(oldId)) {
                    await client.query(`DELETE FROM ChiPhiBoiThuong WHERE MaChiPhi = $1 AND MaYCBT = $2;`, [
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
            `UPDATE YeuCauBoiThuong
             SET MaHDBH = $1,
                 MaNBH = $2,
                 LoaiYCBT = $3,
                 NgaySuCo = $4::date,
                 SoTienYeuCau = $5,
                 TrangThaiYCBT = $6,
                 MoTa = $7,
                 NguoiXuLy = $8
             WHERE MaYCBT = $9;`,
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

        // 4. Cập nhật (hoặc tạo mới nếu chưa có) bản ghi HoSoYTe
        const medRes = await client.query(
            `SELECT
                MaHSYT AS record_id, MaCSYT AS provider_id, MaChanDoan AS diagnosiscode,
                MoTaChanDoan AS diagnosisdescription, NgayNhapVien AS admissiondate,
                NgayXuatVien AS dischargedate
             FROM HoSoYTe WHERE MaYCBT = $1 ORDER BY MaHSYT ASC LIMIT 1;`,
            [cleanClaimId]
        );
        const curMed = medRes.rows[0] || null;
        const nextProviderId = String(
            payload.providerId || payload.ProviderID || curMed?.provider_id || ''
        ).trim();
        if (!nextProviderId) {
            const err = new Error('Vui lòng chọn Cơ sở y tế khám/điều trị hợp lệ.');
            err.statusCode = 400;
            throw err;
        }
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
                `UPDATE HoSoYTe
                 SET MaCSYT = $1,
                     MaChanDoan = $2,
                     MoTaChanDoan = $3,
                     NgayNhapVien = $4::date,
                     NgayXuatVien = $5::date,
                     LoaiDieuTri = $6
                 WHERE MaHSYT = $7;`,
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
                `SELECT COALESCE(MAX(CAST(SUBSTRING(MaHSYT FROM 4) AS INTEGER)), 0) AS max_num
                 FROM HoSoYTe WHERE MaHSYT ~ '^MED[0-9]+$';`
            );
            const newRecordId = `MED${String(Number(medMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
            await client.query(
                `INSERT INTO HoSoYTe (
                    MaHSYT, MaYCBT, MaCSYT, MaChanDoan, MoTaChanDoan,
                    NgayNhapVien, NgayXuatVien, LoaiDieuTri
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

        // 5. Ghi nhận nhật ký chỉnh sửa vào LichSuBoiThuong
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
             FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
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

        const resolvedHistoryActor = (await resolveActiveEmployeeId(client, actorId, false)) || 'System';
        await client.query(
            `INSERT INTO LichSuBoiThuong (
                MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
            ) VALUES ($1, $2, 'Employee', $3, $4, $5, $6, CURRENT_TIMESTAMP);`,
            [hisId, cleanClaimId, resolvedHistoryActor, oldStatus, nextStatus, historyNote]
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
                c.MaYCBT AS claim_id, c.SoYCBT AS ClaimNumber, c.LoaiYCBT AS ClaimType,
                c.NgayYeuCau AS ClaimDate, c.NgaySuCo AS IncidentDate,
                c.SoTienYeuCau AS ClaimAmount, c.TrangThaiYCBT AS ClaimStatus,
                c.MaThamChieuNBH AS InsurerClaimRef, c.MoTa AS Description,
                p.SoHopDong AS PolicyNumber,
                cust.TenKH AS CustomerName,
                cust.SoCCCD AS IdentityNumber,
                ins.KyHieuNBH AS InsurerCode,
                ins.TenNBH AS InsurerName,
                m.MaChanDoan AS DiagnosisCode,
                m.MoTaChanDoan AS DiagnosisDescription,
                hp.TenCSYT AS ProviderName,
                COALESCE(
                    (SELECT SUM(ce.SoTienDuyet) FROM ChiPhiBoiThuong ce WHERE ce.MaYCBT = c.MaYCBT),
                    0
                ) AS ApprovedAmount
            FROM YeuCauBoiThuong c
            JOIN HopDongBaoHiem p ON c.MaHDBH = p.MaHDBH
            JOIN KhachHang cust ON p.MaKH = cust.MaKH
            JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
            LEFT JOIN LATERAL (
                SELECT MaCSYT, MaChanDoan, MoTaChanDoan
                FROM HoSoYTe
                WHERE MaYCBT = c.MaYCBT
                ORDER BY MaHSYT ASC
                LIMIT 1
            ) m ON TRUE
            LEFT JOIN CoSoYTe hp ON m.MaCSYT = hp.MaCSYT
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'ALL') {
            const mappedGroup = expandClaimStatusFilterGroup(status);
            if (mappedGroup.length > 1) {
                params.push(mappedGroup);
                sql += ` AND c.TrangThaiYCBT = ANY($${params.length}::text[])`;
            } else {
                params.push(mappedGroup[0]);
                sql += ` AND c.TrangThaiYCBT = $${params.length}`;
            }
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                c.SoYCBT ILIKE $${params.length}
                OR cust.TenKH ILIKE $${params.length}
                OR p.SoHopDong ILIKE $${params.length}
                OR COALESCE(c.MaThamChieuNBH, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY c.NgayYeuCau DESC, c.MaYCBT DESC;`;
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
            ClaimStatus: getClaimStatusLabelVi(r.claimstatus),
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

/**
 * Tính mã băm số nguyên ổn định (deterministic) từ chuỗi hạt giống để mô phỏng phản hồi DNBH nhất quán
 * @param {string} seedStr Chuỗi hạt giống (VD: ClaimID + AttemptNo)
 * @returns {number}
 */
function deterministicSeedNumber(seedStr) {
    const digest = crypto.createHash('sha256').update(String(seedStr || '')).digest();
    return digest.readUInt32BE(0);
}

/**
 * Lấy hoặc mô phỏng dữ liệu phản hồi thẩm định cố định từ DNBH trả về (Inbound Read-only)
 * @param {string} claimId Mã hồ sơ bồi thường
 * @returns {Promise<Object>} Dữ liệu phản hồi DNBH để chuyên viên kiểm tra và xác nhận
 */
async function getInsurerInboundFeedback(claimId) {
    try {
        const claimRes = await db.query(
            `SELECT
                c.MaYCBT AS claim_id, c.SoYCBT AS claimnumber, c.LoaiYCBT AS claimtype,
                c.SoTienYeuCau AS claimamount, c.TrangThaiYCBT AS claimstatus,
                c.MaThamChieuNBH AS insurerclaimref,
                ins.MaNBH AS insurer_id, ins.TenNBH AS insurername
             FROM YeuCauBoiThuong c
             JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
             WHERE c.MaYCBT = $1
             LIMIT 1;`,
            [claimId]
        );

        if (claimRes.rows.length === 0) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const claimRow = claimRes.rows[0];
        const normStatus = normalizeClaimStatus(claimRow.claimstatus || claimRow.ClaimStatus);
        const insurerName = claimRow.insurername || 'Doanh nghiệp bảo hiểm';

        const subRes = await db.query(
            `SELECT MaLuotGui AS submission_id, MaThamChieuNBH AS insurerclaimref,
                    LanThu AS attemptno, TrangThaiGui AS submissionstatus, ThoiGianGui AS submittedat
             FROM LuotGuiBoiThuong
             WHERE MaYCBT = $1
             ORDER BY LanThu DESC, MaLuotGui DESC
             LIMIT 1;`,
            [claimId]
        );
        const latestSub = subRes.rows[0] || null;
        const latestSubState = String(latestSub?.submissionstatus || '').toUpperCase();
        const attemptNo = Number(latestSub?.attemptno || 1);
        const activeRef = claimRow.insurerclaimref || latestSub?.insurerclaimref || `REF-${claimId}`;

        const ALLOWED_STATUSES = new Set(['SubmittedToInsurer', 'NeedMoreInfo', 'Approved', 'PartiallyApproved', 'Rejected']);
        if (!latestSub || (latestSubState !== 'SENT' && latestSubState !== 'ACKNOWLEDGED') || !ALLOWED_STATUSES.has(normStatus)) {
            const notSentErr = new Error(
                `Hồ sơ ${claimId} chưa được gửi sang DNBH hoặc đang chờ gửi lại (trạng thái: "${getClaimStatusLabelVi(normStatus)}").`
            );
            notSentErr.statusCode = 400;
            throw notSentErr;
        }

        const expRes = await db.query(
            `SELECT MaChiPhi AS expense_id, LoaiChiPhi AS expensetype, MaQuyenLoi AS benefitcode,
                    SoTienYeuCau AS requestedamount, SoTienHopLe AS eligibleamount,
                    SoTienTuChoi AS rejectedamount, SoTienDuyet AS approvedamount, LyDo AS reason
             FROM ChiPhiBoiThuong
             WHERE MaYCBT = $1
             ORDER BY MaChiPhi ASC;`,
            [claimId]
        );
        const expenseRows = expRes.rows;

        const DECISION_LABELS = {
            APPROVED: 'Chấp thuận toàn bộ (Approved)',
            PARTIALLY_APPROVED: 'Chấp thuận một phần (Partially Approved)',
            REJECTED: 'Từ chối bồi thường (Rejected)',
            NEED_MORE_INFO: 'Yêu cầu bổ sung chứng từ (Need More Info)'
        };

        const normalizeDecisionKey = (raw) => {
            const u = String(raw || '').trim().toUpperCase();
            if (u.includes('PARTIAL')) return 'PARTIALLY_APPROVED';
            if (u.includes('APPROV')) return 'APPROVED';
            if (u.includes('REJECT')) return 'REJECTED';
            if (u.includes('NEED') || u.includes('INFO')) return 'NEED_MORE_INFO';
            return 'APPROVED';
        };

        // Truy vấn toàn bộ lịch sử phản hồi của DNBH (mới nhất trước) & danh sách yêu cầu bổ sung của hồ sơ
        const [allRespRes, allInfoReqRes] = await Promise.all([
            db.query(
                `SELECT ir.MaPhanHoi AS response_id, ir.MaLuotGui AS submission_id,
                        ir.QuyetDinh AS decision, ir.SoTienDuyet AS approvedamount,
                        ir.SoTienTuChoi AS rejectedamount, ir.LyDo AS reason,
                        ir.ThoiGianNhan AS receivedat, ir.DuLieuGoc AS rawpayload,
                        cs.LanThu AS attemptno
                 FROM PhanHoiNhaBaoHiem ir
                 JOIN LuotGuiBoiThuong cs ON ir.MaLuotGui = cs.MaLuotGui
                 WHERE cs.MaYCBT = $1
                 ORDER BY cs.LanThu DESC, ir.ThoiGianNhan DESC, ir.MaPhanHoi DESC;`,
                [claimId]
            ),
            db.query(
                `SELECT MaYCBS AS request_id, MaLuotGui AS submission_id,
                        NoiDungYeuCau AS requestcontent, ThoiGianYeuCau AS requestedat,
                        HanHoanThanh AS duedate, TrangThaiYCBS AS inforequeststatus,
                        ThoiGianHoanThanh AS resolvedat
                 FROM YeuCauBoSungThongTin
                 WHERE MaYCBT = $1
                 ORDER BY ThoiGianYeuCau DESC, MaYCBS DESC;`,
                [claimId]
            )
        ]);

        const todayIso = new Date().toISOString().slice(0, 10);
        const allInfoRequests = (allInfoReqRes.rows || []).map((r) => {
            const dueIso = r.duedate
                ? (r.duedate instanceof Date ? r.duedate.toISOString().slice(0, 10) : String(r.duedate).slice(0, 10))
                : null;
            const statusUpper = String(r.inforequeststatus || 'OPEN').toUpperCase();
            const isOverdue = Boolean(dueIso && statusUpper === 'OPEN' && dueIso < todayIso);
            return {
                requestId: r.request_id,
                submissionId: r.submission_id,
                requestContent: r.requestcontent || '',
                requestedAt: r.requestedat,
                dueDate: dueIso,
                status: statusUpper,
                resolvedAt: r.resolvedat,
                isOverdue
            };
        });
        const openInfoRequests = allInfoRequests.filter((r) => r.status === 'OPEN');

        const expenseMetaById = new Map(
            expenseRows.map((row) => [
                String(row.expense_id || '').trim(),
                {
                    expenseType: row.expensetype,
                    benefitCode: row.benefitcode,
                    requestedAmount: Number(row.requestedamount || 0)
                }
            ])
        );

        const responseHistory = (allRespRes.rows || []).map((r) => {
            const decKey = normalizeDecisionKey(r.decision);
            const raw = r.rawpayload && typeof r.rawpayload === 'object' ? r.rawpayload : {};
            const rawExpenses = Array.isArray(raw.expenses) ? raw.expenses : [];
            const mappedExpenses = rawExpenses.map((ex) => {
                const expId = String(ex.expenseId || ex.ExpenseID || '').trim();
                const meta = expenseMetaById.get(expId) || {};
                const reqAmt = Number(ex.requestedAmount ?? meta.requestedAmount ?? 0);
                const eligAmt = Number(ex.eligibleAmount ?? reqAmt);
                const appAmt = Number(ex.approvedAmount ?? 0);
                const rejAmt = Number(ex.rejectedAmount ?? Math.max(0, reqAmt - appAmt));
                const covPct = eligAmt > 0 ? Math.round((appAmt / eligAmt) * 100) : 0;
                return {
                    expenseId: expId,
                    expenseType: ex.expenseType || meta.expenseType || '-',
                    benefitCode: ex.benefitCode || meta.benefitCode || 'OUT_GEN',
                    requestedAmount: reqAmt,
                    eligibleAmount: eligAmt,
                    coveragePercent: covPct,
                    copayPercent: Math.max(0, 100 - covPct),
                    approvedAmount: appAmt,
                    rejectedAmount: rejAmt,
                    reason: ex.reason || '-'
                };
            });

            const linkedReqs = allInfoRequests.filter(
                (req) => req.submissionId && Number(req.submissionId) === Number(r.submission_id)
            );

            return {
                responseId: r.response_id,
                submissionId: r.submission_id,
                attemptNo: Number(r.attemptno || 1),
                decision: decKey,
                decisionLabel: DECISION_LABELS[decKey],
                approvedAmount: r.approvedamount !== null && r.approvedamount !== undefined ? Number(r.approvedamount) : 0,
                rejectedAmount: r.rejectedamount !== null && r.rejectedamount !== undefined ? Number(r.rejectedamount) : 0,
                reason: r.reason || '',
                receivedAt: r.receivedat,
                expenses: mappedExpenses,
                infoRequests: linkedReqs
            };
        });

        // 1. Nếu hồ sơ đang ở trạng thái Cần bổ sung (NeedMoreInfo) và có yêu cầu bổ sung đang mở từ DNBH
        //    -> PHẢI trả về đúng quyết định Yêu cầu bổ sung chứng từ (chỉ xem), không sinh duyệt 1 phần mâu thuẫn
        const latestSavedResp = responseHistory[0] || null;
        if (
            normStatus === 'NeedMoreInfo' &&
            (openInfoRequests.length > 0 || (latestSubState === 'ACKNOWLEDGED' && latestSavedResp?.decision === 'NEED_MORE_INFO'))
        ) {
            const earliestDue = openInfoRequests
                .map((r) => r.dueDate)
                .filter(Boolean)
                .sort()[0] || null;
            const combinedReason =
                openInfoRequests.length > 0
                    ? openInfoRequests.map((r) => r.requestContent).filter(Boolean).join('; ')
                    : (latestSavedResp?.reason || 'DNBH yêu cầu bổ sung chứng từ / thông tin trước khi tiếp tục thẩm định.');

            return {
                claimId,
                claimNumber: claimRow.claimnumber,
                insurerName,
                insurerClaimRef: activeRef,
                attemptNo,
                decision: 'NEED_MORE_INFO',
                decisionLabel: DECISION_LABELS.NEED_MORE_INFO,
                receivedAt: latestSavedResp?.receivedAt || openInfoRequests[0]?.requestedAt || new Date().toISOString(),
                dueDate: earliestDue,
                openInfoRequests,
                reason: combinedReason,
                expenses: [],
                totals: { requested: 0, eligible: 0, approved: 0, rejected: 0 },
                responseHistory,
                alreadyConfirmed: true
            };
        }

        // 2. Nếu hồ sơ đã có quyết định cuối cùng trong CSDL -> trả về nguyên trạng lần mới nhất (chế độ chỉ xem)
        const isFinalDecision = ['Approved', 'PartiallyApproved', 'Rejected'].includes(normStatus);
        if (isFinalDecision) {
            const decision =
                normStatus === 'Approved'
                    ? 'APPROVED'
                    : normStatus === 'PartiallyApproved'
                        ? 'PARTIALLY_APPROVED'
                        : 'REJECTED';

            const expenses = expenseRows.map((row) => {
                const reqAmt = Number(row.requestedamount || 0);
                const eligAmt = row.eligibleamount !== null && row.eligibleamount !== undefined ? Number(row.eligibleamount) : reqAmt;
                const appAmt = row.approvedamount !== null && row.approvedamount !== undefined ? Number(row.approvedamount) : 0;
                const rejAmt = row.rejectedamount !== null && row.rejectedamount !== undefined ? Number(row.rejectedamount) : Math.max(0, reqAmt - appAmt);
                const coveragePercent = eligAmt > 0 ? Math.round((appAmt / eligAmt) * 100) : 0;

                return {
                    expenseId: row.expense_id,
                    expenseType: row.expensetype,
                    benefitCode: row.benefitcode,
                    requestedAmount: reqAmt,
                    eligibleAmount: eligAmt,
                    coveragePercent,
                    copayPercent: Math.max(0, 100 - coveragePercent),
                    approvedAmount: appAmt,
                    rejectedAmount: rejAmt,
                    reason: row.reason || 'Đã được DNBH thẩm định'
                };
            });

            const totals = expenses.reduce(
                (acc, item) => ({
                    requested: acc.requested + item.requestedAmount,
                    eligible: acc.eligible + item.eligibleAmount,
                    approved: acc.approved + item.approvedAmount,
                    rejected: acc.rejected + item.rejectedAmount
                }),
                { requested: 0, eligible: 0, approved: 0, rejected: 0 }
            );

            return {
                claimId,
                claimNumber: claimRow.claimnumber,
                insurerName,
                insurerClaimRef: activeRef,
                attemptNo: latestSavedResp?.attemptNo || attemptNo,
                decision,
                decisionLabel: DECISION_LABELS[decision],
                receivedAt: latestSavedResp?.receivedAt || new Date().toISOString(),
                dueDate: null,
                openInfoRequests: [],
                reason: latestSavedResp?.reason || 'Quyết định thẩm định chính thức từ Doanh nghiệp bảo hiểm.',
                expenses,
                totals,
                responseHistory,
                alreadyConfirmed: true
            };
        }

        // 3. Mô phỏng payload Inbound cố định (deterministic) từ DNBH cho lượt gửi mới đang chờ xác nhận (SubmittedToInsurer)
        const docRes = await db.query(
            `SELECT TrangThaiXacMinh AS verificationstatus FROM ChungTuBoiThuong WHERE MaYCBT = $1;`,
            [claimId]
        );
        const docs = docRes.rows;
        const hasRejectedOrNoDoc =
            docs.length === 0 || docs.some((d) => String(d.verificationstatus || '').toUpperCase() === 'REJECTED');

        const seed = deterministicSeedNumber(`${claimId}-${attemptNo}`);
        const bucket = seed % 10; // 0..9

        let decision = 'PARTIALLY_APPROVED';
        let dueDate = null;
        let generalReason = '';

        if (hasRejectedOrNoDoc) {
            decision = 'NEED_MORE_INFO';
            const due = new Date();
            due.setDate(due.getDate() + 14);
            dueDate = due.toISOString().slice(0, 10);
            generalReason = 'DNBH yêu cầu bổ sung hóa đơn tài chính / bảng kê chi tiết hợp lệ để hoàn tất thẩm định.';
        } else if (attemptNo >= 2) {
            // Sau khi đã bổ sung chứng từ và gửi lại lượt 2+, DNBH hoàn tất thẩm định chi trả (100% hoặc đồng chi trả)
            if (bucket <= 4) {
                decision = 'APPROVED';
                generalReason = `Sau khi tiếp nhận chứng từ bổ sung (Lần #${attemptNo}), DNBH xác nhận đầy đủ và chấp thuận chi trả 100%.`;
            } else {
                decision = 'PARTIALLY_APPROVED';
                generalReason = `Sau khi tiếp nhận chứng từ bổ sung (Lần #${attemptNo}), DNBH chấp thuận chi trả theo tỷ lệ đồng chi trả quy định trong hợp đồng.`;
            }
        } else if (bucket <= 3) {
            decision = 'APPROVED';
            generalReason = 'Hồ sơ đầy đủ chứng từ hợp lệ và thuộc phạm vi bảo hiểm. DNBH chấp thuận chi trả 100%.';
        } else if (bucket <= 8) {
            decision = 'PARTIALLY_APPROVED';
            generalReason = 'DNBH chấp thuận chi trả theo tỷ lệ đồng chi trả / hạn mức quyền lợi quy định trong hợp đồng.';
        } else {
            decision = 'REJECTED';
            generalReason = 'Chi phí điều trị không thuộc phạm vi quyền lợi bảo hiểm hoặc nằm ngoài thời hạn hiệu lực hợp đồng.';
        }

        const expenses = expenseRows.map((row, idx) => {
            const reqAmt = Number(row.requestedamount || 0);
            const benefit = String(row.benefitcode || 'OUT_GEN').toUpperCase();
            const itemSeed = deterministicSeedNumber(`${claimId}-${attemptNo}-${row.expense_id}-${idx}`);

            if (decision === 'NEED_MORE_INFO') {
                return {
                    expenseId: row.expense_id,
                    expenseType: row.expensetype,
                    benefitCode: row.benefitcode,
                    requestedAmount: reqAmt,
                    eligibleAmount: reqAmt,
                    coveragePercent: 0,
                    copayPercent: 100,
                    approvedAmount: 0,
                    rejectedAmount: 0,
                    reason: 'Đang chờ bổ sung chứng từ theo yêu cầu DNBH'
                };
            }

            if (decision === 'REJECTED') {
                return {
                    expenseId: row.expense_id,
                    expenseType: row.expensetype,
                    benefitCode: row.benefitcode,
                    requestedAmount: reqAmt,
                    eligibleAmount: 0,
                    coveragePercent: 0,
                    copayPercent: 100,
                    approvedAmount: 0,
                    rejectedAmount: reqAmt,
                    reason: 'Không thuộc phạm vi chi trả theo điều khoản hợp đồng'
                };
            }

            if (decision === 'APPROVED') {
                return {
                    expenseId: row.expense_id,
                    expenseType: row.expensetype,
                    benefitCode: row.benefitcode,
                    requestedAmount: reqAmt,
                    eligibleAmount: reqAmt,
                    coveragePercent: 100,
                    copayPercent: 0,
                    approvedAmount: reqAmt,
                    rejectedAmount: 0,
                    reason: 'Được DNBH phê duyệt chi trả 100%'
                };
            }

            // PARTIALLY_APPROVED: áp dụng tỷ lệ DNBH chi trả linh hoạt trên Tiền hợp lệ (70%, 80%, 90% hoặc 100%)
            const eligAmt = reqAmt;
            let coverageOptions = [70, 80, 90];
            if (benefit.startsWith('IN') || benefit === 'SURGERY') {
                coverageOptions = [80, 90, 100];
            } else if (benefit === 'OUT_EXAM' || benefit === 'OUT_TEST') {
                coverageOptions = [80, 90];
            }
            const coveragePercent = coverageOptions[itemSeed % coverageOptions.length];
            const copayPercent = 100 - coveragePercent;
            const appAmt = coveragePercent === 100
                ? eligAmt
                : Math.min(eligAmt, Math.round((eligAmt * coveragePercent) / 100 / 1000) * 1000);
            const rejAmt = Math.max(0, reqAmt - appAmt);

            return {
                expenseId: row.expense_id,
                expenseType: row.expensetype,
                benefitCode: row.benefitcode,
                requestedAmount: reqAmt,
                eligibleAmount: eligAmt,
                coveragePercent,
                copayPercent,
                approvedAmount: appAmt,
                rejectedAmount: rejAmt,
                reason:
                    coveragePercent === 100
                        ? 'Được DNBH phê duyệt chi trả 100%'
                        : `DNBH chi trả ${coveragePercent}% (đồng chi trả ${copayPercent}%) theo quy tắc quyền lợi`
            };
        });

        const totals = expenses.reduce(
            (acc, item) => ({
                requested: acc.requested + item.requestedAmount,
                eligible: acc.eligible + item.eligibleAmount,
                approved: acc.approved + item.approvedAmount,
                rejected: acc.rejected + item.rejectedAmount
            }),
            { requested: 0, eligible: 0, approved: 0, rejected: 0 }
        );

        return {
            claimId,
            claimNumber: claimRow.claimnumber,
            insurerName,
            insurerClaimRef: activeRef,
            attemptNo,
            decision,
            decisionLabel: DECISION_LABELS[decision],
            receivedAt: new Date().toISOString(),
            dueDate,
            openInfoRequests: [],
            reason: generalReason,
            expenses,
            totals,
            responseHistory,
            alreadyConfirmed: false
        };
    } catch (error) {
        console.error('Lỗi trong getInsurerInboundFeedback:', error.message);
        throw error;
    }
}

module.exports = {
    normalizeClaimStatus,
    getClaimStatusLabelVi,
    expandClaimStatusFilterGroup,
    getDashboardStats,
    createClaim,
    updateClaim,
    exportClaims,
    submitClaimToInsurer,
    getInsurerInboundFeedback,
    recordInsurerDecision,
    getPortalClaimById,
    validatePortalClaim,
    getClaimHistorySummaryList,
    getClaimHistoryDetail
};
