/**
 * @file portalRoutes.js
 * @description Định tuyến các API nghiệp vụ mở rộng cho Affina Reimbursement Portal:
 *              - GET  /api/portal/dashboard                : Thống kê tổng quan Dashboard KPI & DNBH
 *              - GET  /api/portal/demo-data                : Lấy dữ liệu tổng hợp mẫu khi chạy chế độ Demo
 *              - GET  /api/portal/claims                   : Danh sách hồ sơ bồi thường (hỗ trợ fallback Demo)
 *              - GET  /api/portal/claims/:id               : Chi tiết hồ sơ bồi thường (hỗ trợ fallback Demo)
 *              - POST /api/portal/claims                   : Tạo mới hồ sơ bồi thường (Claim, MedicalRecord, ClaimExpense, ClaimHistory)
 *              - POST /api/portal/claims/:id/validate      : Chạy tiền kiểm Pre-validation (hỗ trợ fallback Demo)
 *              - POST /api/portal/claims/:id/submit-insurer: Chuyển hồ sơ đã qua tiền kiểm sang DNBH (ClaimSubmission)
 *              - POST /api/portal/claims/:id/insurer-decision: Ghi nhận phản hồi thẩm định từ DNBH (InsurerResponse)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const express = require('express');
const router = express.Router();
const portalService = require('../services/portalService');
const db = require('../config/database');

/**
 * GET /api/portal/dashboard
 * Thống kê tổng quan cho Portal (tổng số hồ sơ, số lượng theo từng trạng thái,
 * tổng số tiền yêu cầu bồi thường, tổng số tiền được duyệt, danh sách hồ sơ gần đây, thống kê theo DNBH).
 */
router.get('/dashboard', async (req, res, next) => {
    try {
        const stats = await portalService.getDashboardStats();
        return res.json({
            success: true,
            isDemoMode: stats.isDemoMode,
            data: stats
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/dashboard:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/demo-data
 * Trả về dữ liệu tổng hợp mẫu (claims, providers, insurers, policies, customers, dashboard)
 * phục vụ chế độ Demo không cần PostgreSQL.
 */
router.get('/demo-data', async (req, res, next) => {
    try {
        const demoData = await portalService.getDemoData();
        return res.json({
            success: true,
            isDemoMode: true,
            data: demoData
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/demo-data:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/claims
 * Lấy danh sách hồ sơ bồi thường có lọc theo trạng thái và từ khóa, tự động fallback sang Demo Store
 */
router.get('/claims', async (req, res, next) => {
    try {
        const { status, keyword } = req.query;
        try {
            let sql = `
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
                WHERE 1=1
            `;
            const params = [];

            if (status && status !== 'ALL') {
                params.push(status);
                sql += ` AND c.ClaimStatus = $${params.length}`;
            }
            if (keyword) {
                params.push(`%${keyword}%`);
                sql += ` AND (c.ClaimNumber ILIKE $${params.length} OR cust.FullName ILIKE $${params.length} OR p.PolicyNumber ILIKE $${params.length})`;
            }

            sql += ` ORDER BY c.ClaimDate DESC, c.ClaimID DESC;`;
            const result = await db.query(sql, params);

            const rows = result.rows.map(r => ({
                ClaimID: (r.claimid || r.ClaimID || '').trim(),
                ClaimNumber: r.claimnumber || r.ClaimNumber,
                ClaimType: r.claimtype || r.ClaimType,
                ClaimDate: r.claimdate || r.ClaimDate,
                IncidentDate: r.incidentdate || r.IncidentDate,
                ClaimAmount: Number(r.claimamount || r.ClaimAmount || 0),
                ApprovedAmount: Number(r.approvedamount || r.ApprovedAmount || 0),
                ClaimStatus: portalService.normalizeClaimStatus(r.claimstatus || r.ClaimStatus),
                InsurerClaimRef: r.insurerclaimref || r.InsurerClaimRef,
                Description: r.description || r.Description,
                PolicyID: (r.policyid || r.PolicyID || '').trim(),
                PolicyNumber: r.policynumber || r.PolicyNumber,
                CustomerName: r.customername || r.CustomerName,
                InsurerID: (r.insurerid || r.InsurerID || '').trim(),
                InsurerName: r.insurername || r.InsurerName,
                InsurerCode: r.insurercode || r.InsurerCode
            }));

            return res.json({
                success: true,
                isDemoMode: false,
                total: rows.length,
                data: rows
            });
        } catch (dbErr) {
            const demoData = await portalService.getDemoData();
            let filtered = demoData.claims;

            if (status && status !== 'ALL') {
                const normFilter = portalService.normalizeClaimStatus(status);
                filtered = filtered.filter(c => portalService.normalizeClaimStatus(c.ClaimStatus) === normFilter);
            }
            if (keyword) {
                const kw = String(keyword).toLowerCase();
                filtered = filtered.filter(c =>
                    (c.ClaimNumber && c.ClaimNumber.toLowerCase().includes(kw)) ||
                    (c.CustomerName && c.CustomerName.toLowerCase().includes(kw)) ||
                    (c.PolicyNumber && c.PolicyNumber.toLowerCase().includes(kw)) ||
                    (c.Description && c.Description.toLowerCase().includes(kw))
                );
            }

            return res.json({
                success: true,
                isDemoMode: true,
                total: filtered.length,
                data: filtered
            });
        }
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/claims:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/claims/:id
 * Lấy chi tiết đầy đủ của một hồ sơ bồi thường (hỗ trợ cả PostgreSQL lẫn chế độ Demo)
 */
router.get('/claims/:id', async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const details = await portalService.getPortalClaimById(claimId);
        if (!details) {
            return res.status(404).json({
                success: false,
                error: { message: `Không tìm thấy hồ sơ bồi thường với mã: ${claimId}` }
            });
        }
        return res.json({
            success: true,
            data: details
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/claims/:id:', error.message);
        next(error);
    }
});

/**
 * POST /api/portal/claims
 * Tạo mới hồ sơ bồi thường (tạo Claim, MedicalRecord, danh sách ClaimExpense và ghi ClaimHistory)
 */
router.post('/claims', async (req, res, next) => {
    try {
        const payload = req.body || {};
        const createdClaim = await portalService.createClaim(payload);

        return res.status(201).json({
            success: true,
            isDemoMode: createdClaim.isDemoMode,
            message: `Khởi tạo hồ sơ bồi thường ${createdClaim.ClaimNumber} thành công.`,
            data: createdClaim
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/portal/claims:', error.message);
        next(error);
    }
});

/**
 * POST /api/portal/claims/:id/validate
 * Kích hoạt Pre-validation Engine và cập nhật trạng thái sang PreValidationOk hoặc NeedMoreInfo
 */
router.post('/claims/:id/validate', async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const actorId = (req.body && (req.body.actorId || req.body.employeeId)) || 'EMP003';
        const result = await portalService.validatePortalClaim(claimId, actorId);

        return res.json({
            success: true,
            message: result.validationResult.isValid
                ? 'Tiền kiểm tra hoàn tất: Hồ sơ hợp lệ (PreValidationOk) và sẵn sàng gửi sang DNBH.'
                : 'Tiền kiểm tra hoàn tất: Hồ sơ cần bổ sung chứng từ/thông tin (NeedMoreInfo).',
            data: result
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/portal/claims/:id/validate:', error.message);
        if (error.statusCode === 404) {
            return res.status(404).json({
                success: false,
                error: { message: error.message }
            });
        }
        next(error);
    }
});

/**
 * POST /api/portal/claims/:id/submit-insurer
 * Gửi hồ sơ đã qua tiền kiểm sang Doanh nghiệp bảo hiểm (ClaimSubmission),
 * cập nhật trạng thái SubmittedToInsurer và ghi ClaimHistory
 */
router.post('/claims/:id/submit-insurer', async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const options = req.body || {};
        const submissionResult = await portalService.submitClaimToInsurer(claimId, options);

        return res.json({
            success: true,
            isDemoMode: submissionResult.isDemoMode,
            message: submissionResult.message,
            data: submissionResult
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/portal/claims/:id/submit-insurer:', error.message);
        if (error.statusCode === 404) {
            return res.status(404).json({
                success: false,
                error: { message: error.message }
            });
        }
        next(error);
    }
});

/**
 * POST /api/portal/claims/:id/insurer-decision
 * Ghi nhận kết quả phản hồi thẩm định từ DNBH (InsurerResponse: APPROVED, REJECTED, NEED_MORE_INFO),
 * cập nhật số tiền duyệt và trạng thái hồ sơ
 */
router.post('/claims/:id/insurer-decision', async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const decisionPayload = req.body || {};
        const decisionResult = await portalService.recordInsurerDecision(claimId, decisionPayload);

        return res.json({
            success: true,
            isDemoMode: decisionResult.isDemoMode,
            message: decisionResult.message,
            data: decisionResult
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/portal/claims/:id/insurer-decision:', error.message);
        if (error.statusCode === 404) {
            return res.status(404).json({
                success: false,
                error: { message: error.message }
            });
        }
        next(error);
    }
});

module.exports = router;
