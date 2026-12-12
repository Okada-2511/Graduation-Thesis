/**
 * @file claimRoutes.js
 * @description Định tuyến API xử lý nghiệp vụ hồ sơ bồi thường (Module Claim Management)
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const claimService = require('../services/claimService');
const documentService = require('../services/documentService');
const storageService = require('../services/storageService');
const { optionalAuthenticate, authorizePermission } = require('../middlewares/authMiddleware');
const db = require('../config/database');

// Danh sách định dạng MIME được phép tải lên cho chứng từ bồi thường
const ALLOWED_DOCUMENT_MIMES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);

// Cấu hình Multer lưu tệp tạm thời trong bộ nhớ để băm SHA-256
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 }, // Giới hạn 25MB cho tệp chứng từ
    fileFilter: (req, file, cb) => {
        if (!file.mimetype || ALLOWED_DOCUMENT_MIMES.has(file.mimetype.toLowerCase())) {
            return cb(null, true);
        }
        const err = new Error('Định dạng tệp không được hỗ trợ. Vui lòng chọn ảnh (JPG, PNG, WEBP) hoặc tài liệu (PDF, DOC, DOCX).');
        err.statusCode = 400;
        return cb(err);
    }
});

/**
 * GET /api/claims
 * Tìm kiếm và liệt kê danh sách hồ sơ bồi thường (UC25)
 */
router.get('/', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const { status, assignedTo, page = 1, limit = 20 } = req.query;
        const offset = (page - 1) * limit;

        let sql = `
            SELECT 
                c.MaYCBT AS claim_id, c.SoYCBT AS ClaimNumber, c.NgayYeuCau AS ClaimDate,
                c.NgaySuCo AS IncidentDate, c.SoTienYeuCau AS ClaimAmount,
                c.TrangThaiYCBT AS ClaimStatus, c.MaThamChieuNBH AS InsurerClaimRef,
                p.SoHopDong AS PolicyNumber, cust.TenKH AS CustomerName, ins.TenNBH AS InsurerName
            FROM YeuCauBoiThuong c
            JOIN HopDongBaoHiem p ON c.MaHDBH = p.MaHDBH
            JOIN KhachHang cust ON p.MaKH = cust.MaKH
            JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
            WHERE 1=1
        `;
        const params = [];

        if (status) {
            params.push(status);
            sql += ` AND c.TrangThaiYCBT = $${params.length}`;
        }
        if (assignedTo) {
            params.push(assignedTo);
            sql += ` AND c.NguoiXuLy = $${params.length}`;
        }

        params.push(limit, offset);
        sql += ` ORDER BY c.NgayYeuCau DESC LIMIT $${params.length - 1} OFFSET $${params.length};`;

        const result = await db.query(sql, params);

        res.json({
            success: true,
            data: result.rows,
            pagination: { page: parseInt(page, 10), limit: parseInt(limit, 10) }
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/claims/:id
 * Lấy toàn bộ thông tin chi tiết một hồ sơ bồi thường (UC26)
 */
router.get('/:id', optionalAuthenticate, authorizePermission('CLAIMS_INTAKE', 'VIEW'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const claimDetails = await claimService.getClaimDetails(claimId);

        if (!claimDetails) {
            return res.status(404).json({
                success: false,
                error: { message: `Không tìm thấy hồ sơ bồi thường với ID: ${claimId}` }
            });
        }

        res.json({
            success: true,
            data: claimDetails
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/claims/:id/validate
 * Kích hoạt Pre-validation Engine và tự động chuyển đổi trạng thái (UC27)
 * Phân quyền: Quản trị viên (ROL001) và Chuyên viên thẩm định (ROL003, ROL004)
 */
router.post('/:id/validate', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const actorId = req.body.employeeId || 'System';

        const updateResult = await claimService.validateAndUpdateClaimStatus(claimId, actorId);

        res.json({
            success: true,
            message: updateResult.validationResult.isValid
                ? 'Hồ sơ hợp lệ và sẵn sàng gửi sang DNBH.'
                : 'Hồ sơ cần bổ sung chứng từ/thông tin.',
            data: updateResult
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/claims/:id/documents
 * Tải lên tệp chứng từ đính kèm (hóa đơn, toa thuốc, bệnh án) và băm SHA-256 (UC29)
 */
router.post('/:id/documents', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), upload.single('file'), async (req, res, next) => {
    try {
        const claimId = req.params.id;

        if (!req.file) {
            return res.status(400).json({
                success: false,
                error: { message: 'Vui lòng chọn tệp tin cần tải lên.' }
            });
        }

        const rawDocType = String(req.body.documentType || 'OTHER').trim();
        const customDocName = String(req.body.customDocumentName || '').trim();
        const resolvedDocType =
            rawDocType.toUpperCase() === 'OTHER' && customDocName
                ? customDocName.slice(0, 50)
                : rawDocType.slice(0, 50);

        const docData = {
            claimId,
            documentType: resolvedDocType || 'OTHER',
            originalName: req.file.originalname,
            mimeType: req.file.mimetype,
            source: req.body.source || 'customer'
        };

        const result = await documentService.saveClaimDocument(docData, req.file.buffer);

        res.status(201).json({
            success: true,
            message: 'Tải lên thành công.',
            data: result.document,
            warning: result.warning
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/claims/:id/documents/:documentId/content
 * Xem trực tiếp (inline) hoặc tải xuống (?download=1) nội dung hình ảnh / tài liệu chứng từ
 */
router.get('/:id/documents/:documentId/content', optionalAuthenticate, async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const documentId = req.params.documentId;
        const isDownload = String(req.query.download || '').toLowerCase() === '1' ||
            String(req.query.download || '').toLowerCase() === 'true';

        const fileInfo = await documentService.getClaimDocumentContent(claimId, documentId);

        if (!fileInfo) {
            return res.status(404).json({
                success: false,
                error: { message: `Không tìm thấy chứng từ ${documentId} thuộc hồ sơ ${claimId}.` }
            });
        }

        const dispositionType = isDownload ? 'attachment' : 'inline';
        const encodedFileName = encodeURIComponent(fileInfo.fileName);

        res.setHeader('Content-Type', fileInfo.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Document-Sample', fileInfo.isSample ? 'true' : 'false');
        res.setHeader('X-Document-Filename', encodedFileName);
        res.setHeader(
            'Content-Disposition',
            `${dispositionType}; filename="${fileInfo.fileName.replace(/"/g, '')}"; filename*=UTF-8''${encodedFileName}`
        );

        const stream = storageService.createReadStream(fileInfo.absolutePath);
        stream.on('error', (streamErr) => {
            console.error('Lỗi khi truyền luồng tệp chứng từ:', streamErr.message);
            if (!res.headersSent) {
                next(streamErr);
            } else {
                res.end();
            }
        });
        stream.pipe(res);
    } catch (error) {
        next(error);
    }
});

/**
 * PATCH /api/claims/:id/documents/:documentId/verify
 * Nhân viên thẩm định xác thực (VERIFIED), từ chối (REJECTED) hoặc đặt lại (PENDING) chứng từ đính kèm
 * Phân quyền: Quản trị viên (ROL001) và Chuyên viên thẩm định (ROL003, ROL004)
 */
router.patch('/:id/documents/:documentId/verify', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const documentId = req.params.documentId;
        const body = req.body || {};
        const employeeId =
            body.employeeId ||
            body.actorId ||
            (req.user && (req.user.EmployeeID || req.user.employee_id)) ||
            null;

        const result = await documentService.verifyClaimDocument(claimId, documentId, {
            status: body.status || body.verificationStatus || 'VERIFIED',
            employeeId,
            note: body.note || body.reason || ''
        });

        return res.json({
            success: true,
            message: result.message,
            data: result
        });
    } catch (error) {
        console.error('Lỗi tại endpoint PATCH /api/claims/:id/documents/:documentId/verify:', error.message);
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
 * POST /api/claims/:id/documents/verify-all
 * Nhân viên thẩm định xác thực đồng loạt toàn bộ chứng từ đang chờ xác minh (PENDING) của hồ sơ
 * Phân quyền: Quản trị viên (ROL001) và Chuyên viên thẩm định (ROL003, ROL004)
 */
router.post('/:id/documents/verify-all', optionalAuthenticate, authorizePermission('CLAIMS_ASSESSMENT', 'EXECUTE'), async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const body = req.body || {};
        const employeeId =
            body.employeeId ||
            body.actorId ||
            (req.user && (req.user.EmployeeID || req.user.employee_id)) ||
            null;

        const result = await documentService.verifyAllPendingDocuments(claimId, employeeId);

        return res.json({
            success: true,
            message: result.message,
            data: result
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/claims/:id/documents/verify-all:', error.message);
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

