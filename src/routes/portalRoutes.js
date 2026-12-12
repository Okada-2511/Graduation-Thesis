/**
 * @file portalRoutes.js
 * @description Định tuyến các API nghiệp vụ mở rộng cho Affina Reimbursement Portal (PostgreSQL Only):
 *              - GET  /api/portal/dashboard                : Thống kê tổng quan Dashboard KPI & DNBH
 *              - GET  /api/portal/claims                   : Danh sách hồ sơ bồi thường từ PostgreSQL
 *              - GET  /api/portal/claims/:id               : Chi tiết hồ sơ bồi thường
 *              - POST /api/portal/claims                   : Tạo mới hồ sơ bồi thường (Claim, MedicalRecord, ClaimExpense, ClaimHistory)
 *              - POST /api/portal/claims/:id/validate      : Chạy tiền kiểm Pre-validation
 *              - POST /api/portal/claims/:id/submit-insurer: Chuyển hồ sơ đã qua tiền kiểm sang DNBH (ClaimSubmission)
 *              - POST /api/portal/claims/:id/insurer-decision: Ghi nhận phản hồi thẩm định từ DNBH (InsurerResponse)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const portalService = require('../services/portalService');

// Danh sách định dạng MIME được phép tải lên cho chứng từ khi nộp hồ sơ mới
const ALLOWED_CLAIM_DOC_MIMES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);

const uploadInitialClaimDoc = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!file.mimetype || ALLOWED_CLAIM_DOC_MIMES.has(file.mimetype.toLowerCase())) {
            return cb(null, true);
        }
        const err = new Error('Định dạng tệp không được hỗ trợ. Vui lòng chọn ảnh (JPG, PNG, WEBP) hoặc tài liệu (PDF, DOC, DOCX).');
        err.statusCode = 400;
        return cb(err);
    }
});
const authService = require('../services/authService');
const db = require('../config/database');
const { optionalAuthenticate, authorizePermission } = require('../middlewares/authMiddleware');

/**
 * Middleware cho phép chỉnh sửa hồ sơ bồi thường đối với người có quyền Tạo hồ sơ (CLAIMS_INTAKE >= CREATE)
 * hoặc quyền Thẩm định hồ sơ (CLAIMS_ASSESSMENT >= EXECUTE)
 */
function authorizeEditClaim(req, res, next) {
    try {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: { message: 'Chưa xác thực người dùng. Vui lòng đăng nhập.', statusCode: 401 }
            });
        }
        const canIntakeCreate = authService.hasEffectivePermission(req.user, 'CLAIMS_INTAKE', 'CREATE');
        const canAssess = authService.hasEffectivePermission(req.user, 'CLAIMS_ASSESSMENT', 'EXECUTE');
        if (!canIntakeCreate && !canAssess) {
            return res.status(403).json({
                success: false,
                error: {
                    message: `Tài khoản "${req.user.Username}" không có quyền chỉnh sửa hồ sơ bồi thường.`,
                    statusCode: 403
                }
            });
        }
        next();
    } catch (error) {
        console.error('Lỗi trong middleware authorizeEditClaim:', error.message);
        next(error);
    }
}

/**
 * GET /api/portal/dashboard
 * Thống kê tổng quan cho Portal từ PostgreSQL
 */
router.get('/dashboard', optionalAuthenticate, authorizePermission('DASHBOARD', 'VIEW'), async (req, res, next) => {
    try {
        const { range, year } = req.query || {};
        const stats = await portalService.getDashboardStats({ range, year });
        return res.json({
            success: true,
            data: stats
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/dashboard:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/claims
 * Lấy danh sách hồ sơ bồi thường từ PostgreSQL có lọc theo trạng thái và từ khóa
 */
router.get('/claims', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const { status, keyword } = req.query;
        let sql = `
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
            WHERE 1=1
        `;
        const params = [];

        if (status && status !== 'ALL') {
            const mappedGroup = portalService.expandClaimStatusFilterGroup(status);
            if (mappedGroup.length > 1) {
                params.push(mappedGroup);
                sql += ` AND c.TrangThaiYCBT = ANY($${params.length}::text[])`;
            } else {
                params.push(mappedGroup[0]);
                sql += ` AND c.TrangThaiYCBT = $${params.length}`;
            }
        }
        if (keyword) {
            params.push(`%${keyword}%`);
            sql += ` AND (c.SoYCBT ILIKE $${params.length} OR cust.TenKH ILIKE $${params.length} OR p.SoHopDong ILIKE $${params.length})`;
        }

        sql += ` ORDER BY c.NgayYeuCau DESC, c.MaYCBT DESC;`;
        const result = await db.query(sql, params);

        const rows = result.rows.map(r => ({
            ClaimID: (r.claim_id || r.claimid || r.ClaimID || '').trim(),
            ClaimNumber: r.claimnumber || r.ClaimNumber,
            ClaimType: r.claimtype || r.ClaimType,
            ClaimDate: r.claimdate || r.ClaimDate,
            IncidentDate: r.incidentdate || r.IncidentDate,
            ClaimAmount: Number(r.claimamount || r.ClaimAmount || 0),
            ApprovedAmount: Number(r.approvedamount || r.ApprovedAmount || 0),
            ClaimStatus: portalService.normalizeClaimStatus(r.claimstatus || r.ClaimStatus),
            InsurerClaimRef: r.insurerclaimref || r.InsurerClaimRef,
            Description: r.description || r.Description,
            PolicyID: (r.policy_id || r.policyid || r.PolicyID || '').trim(),
            PolicyNumber: r.policynumber || r.PolicyNumber,
            CustomerName: r.customername || r.CustomerName,
            InsurerID: (r.insurer_id || r.insurerid || r.InsurerID || '').trim(),
            InsurerName: r.insurername || r.InsurerName,
            InsurerCode: r.insurercode || r.InsurerCode
        }));

        return res.json({
            success: true,
            total: rows.length,
            data: rows
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/claims:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/claims/export
 * Xuất danh sách hồ sơ bồi thường theo bộ lọc hiện hành ra tệp Excel (.xlsx) hoặc CSV (.csv)
 */
router.get('/claims/export', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const { status, keyword, format = 'xlsx' } = req.query || {};
        const fileObj = await portalService.exportClaims({ status, keyword }, format);
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = `danh-sach-ho-so-boi-thuong-${stamp}.${fileObj.extension}`;
        const encoded = encodeURIComponent(filename);
        res.setHeader('Content-Type', fileObj.contentType);
        res.setHeader('X-Export-Filename', encoded);
        res.setHeader(
            'Content-Disposition',
            `attachment; filename="${filename}"; filename*=UTF-8''${encoded}`
        );
        return res.send(fileObj.buffer);
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/claims/export:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/claims/:id
 * Lấy chi tiết đầy đủ của một hồ sơ bồi thường từ PostgreSQL
 */
router.get('/claims/:id', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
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
 * Tạo mới hồ sơ bồi thường trong PostgreSQL (bắt buộc kèm tối thiểu 1 tệp chứng từ, hỗ trợ tối đa 10 tệp trong cùng giao dịch)
 */
router.post(
    '/claims',
    optionalAuthenticate,
    authorizePermission('CLAIMS_INTAKE', 'CREATE'),
    uploadInitialClaimDoc.fields([
        { name: 'files', maxCount: 10 },
        { name: 'file', maxCount: 1 }
    ]),
    async (req, res, next) => {
        try {
            const multiFiles = Array.isArray(req.files?.files) ? req.files.files : [];
            const singleFiles = Array.isArray(req.files?.file) ? req.files.file : [];
            const rawFiles = [...multiFiles, ...singleFiles].filter((f) => f && f.buffer && f.buffer.length > 0);

            if (rawFiles.length === 0) {
                return res.status(400).json({
                    success: false,
                    error: {
                        message: 'Vui lòng đính kèm tối thiểu 1 tệp chứng từ khi nộp hồ sơ mới.',
                        statusCode: 400
                    }
                });
            }

            let payload = { ...(req.body || {}) };
            if (typeof payload.payload === 'string') {
                try {
                    const parsed = JSON.parse(payload.payload);
                    payload = { ...payload, ...parsed };
                } catch {
                    return res.status(400).json({
                        success: false,
                        error: { message: 'Dữ liệu hồ sơ (payload JSON) không hợp lệ.', statusCode: 400 }
                    });
                }
            }
            if (!payload.createdBy && !payload.CreatedBy && req.user?.EmployeeID) {
                payload.createdBy = req.user.EmployeeID;
            }

            // Phân giải danh sách loại chứng từ tương ứng từng tệp (ưu tiên mảng JSON documentTypes)
            let parsedDocTypes = [];
            if (req.body && req.body.documentTypes !== undefined) {
                if (Array.isArray(req.body.documentTypes)) {
                    parsedDocTypes = req.body.documentTypes;
                } else if (typeof req.body.documentTypes === 'string') {
                    try {
                        const arr = JSON.parse(req.body.documentTypes);
                        parsedDocTypes = Array.isArray(arr) ? arr : [req.body.documentTypes];
                    } catch {
                        parsedDocTypes = [req.body.documentTypes];
                    }
                }
            }

            const fallbackDocType = (req.body && req.body.documentType) || payload.documentType || 'FINANCIAL_INVOICE';
            const docSource = (req.body && req.body.source) || 'customer';

            const uploadedFiles = rawFiles.map((fileItem, index) => ({
                buffer: fileItem.buffer,
                originalname: fileItem.originalname,
                mimetype: fileItem.mimetype,
                size: fileItem.size,
                documentType: parsedDocTypes[index] || fallbackDocType,
                source: docSource
            }));

            const createdClaim = await portalService.createClaim(payload, uploadedFiles);

            return res.status(201).json({
                success: true,
                message: `Khởi tạo hồ sơ bồi thường ${createdClaim.ClaimNumber} thành công (${uploadedFiles.length} chứng từ).`,
                data: createdClaim
            });
        } catch (error) {
            console.error('Lỗi tại endpoint POST /api/portal/claims:', error.message);
            next(error);
        }
    }
);

/**
 * Hàm xử lý chỉnh sửa hồ sơ bồi thường (PUT / PATCH)
 */
async function handleUpdateClaim(req, res, next) {
    try {
        const claimId = req.params.id;
        const actorId =
            (req.body && (req.body.actorId || req.body.employeeId)) ||
            (req.user && (req.user.EmployeeID || req.user.AccountID)) ||
            null;
        const updatedClaim = await portalService.updateClaim(claimId, req.body || {}, actorId);

        return res.json({
            success: true,
            message: `Đã cập nhật hồ sơ bồi thường ${updatedClaim?.claim?.ClaimNumber || claimId} thành công.`,
            data: updatedClaim
        });
    } catch (error) {
        console.error('Lỗi tại endpoint PUT/PATCH /api/portal/claims/:id:', error.message);
        next(error);
    }
}

/**
 * PUT /api/portal/claims/:id
 * Chỉnh sửa thông tin hồ sơ bồi thường, thông tin y tế và bảng kê chi phí
 */
router.put('/claims/:id', optionalAuthenticate, authorizeEditClaim, handleUpdateClaim);

/**
 * PATCH /api/portal/claims/:id
 * Hỗ trợ phương thức PATCH tương đương PUT
 */
router.patch('/claims/:id', optionalAuthenticate, authorizeEditClaim, handleUpdateClaim);

/**
 * POST /api/portal/claims/:id/validate
 * Kích hoạt Pre-validation Engine trên PostgreSQL
 * Phân quyền: Chỉ Quản trị viên (ROL001) và Chuyên viên thẩm định (ROL003, ROL004)
 */
router.post('/claims/:id/validate', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const actorId = (req.body && (req.body.actorId || req.body.employeeId)) || (req.user && (req.user.EmployeeID || req.user.AccountID)) || null;
        const result = await portalService.validatePortalClaim(claimId, actorId);

        return res.json({
            success: true,
            message: result.validationResult.isValid
                ? 'Hồ sơ hợp lệ và sẵn sàng gửi sang DNBH.'
                : 'Hồ sơ cần bổ sung chứng từ/thông tin.',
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
 * Gửi hồ sơ đã qua tiền kiểm sang Doanh nghiệp bảo hiểm (ClaimSubmission)
 * Phân quyền: Chỉ Quản trị viên (ROL001) và Chuyên viên thẩm định (ROL003, ROL004)
 */
router.post('/claims/:id/submit-insurer', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const options = req.body || {};
        const submissionResult = await portalService.submitClaimToInsurer(claimId, options);

        return res.json({
            success: true,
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
 * GET /api/portal/claims/:id/insurer-inbound
 * Lấy dữ liệu kết quả thẩm định từ DNBH trả về (Inbound Read-only) để chuyên viên đối chiếu và xác nhận
 */
router.get('/claims/:id/insurer-inbound', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const inboundData = await portalService.getInsurerInboundFeedback(claimId);

        return res.json({
            success: true,
            data: inboundData
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/claims/:id/insurer-inbound:', error.message);
        if (error.statusCode === 400 || error.statusCode === 404) {
            return res.status(error.statusCode).json({
                success: false,
                error: { message: error.message }
            });
        }
        next(error);
    }
});

/**
 * POST /api/portal/claims/:id/insurer-decision
 * Ghi nhận kết quả phản hồi thẩm định từ DNBH (InsurerResponse)
 * Phân quyền: Chỉ Quản trị viên (ROL001) và Chuyên viên thẩm định (ROL003, ROL004)
 */
router.post('/claims/:id/insurer-decision', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const decisionPayload = req.body || {};
        const decisionResult = await portalService.recordInsurerDecision(claimId, decisionPayload);

        return res.json({
            success: true,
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

/**
 * GET /api/portal/claim-history
 * Lấy danh sách hồ sơ bồi thường kèm thông tin tổng hợp lịch sử xử lý và số lượng log kỹ thuật
 */
router.get('/claim-history', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const { status, keyword } = req.query;
        const rows = await portalService.getClaimHistorySummaryList({ status, keyword });
        return res.json({
            success: true,
            total: rows.length,
            data: rows
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/portal/claim-history:', error.message);
        next(error);
    }
});

/**
 * GET /api/portal/claim-history/:id
 * Lấy chi tiết lịch sử xử lý, lượt gửi DNBH, phản hồi thẩm định và nhật ký kỹ thuật API của một hồ sơ
 */
router.get('/claim-history/:id', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const details = await portalService.getClaimHistoryDetail(claimId);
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
        console.error('Lỗi tại endpoint GET /api/portal/claim-history/:id:', error.message);
        next(error);
    }
});

module.exports = router;
