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
const db = require('../config/database');

// Cấu hình Multer lưu tệp tạm thời trong bộ nhớ để băm SHA-256
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 } // Giới hạn 25MB cho tệp chứng từ
});

/**
 * GET /api/claims
 * Tìm kiếm và liệt kê danh sách hồ sơ bồi thường (UC25)
 */
router.get('/', async (req, res, next) => {
    try {
        const { status, assignedTo, page = 1, limit = 20 } = req.query;
        const offset = (page - 1) * limit;

        let sql = `
            SELECT 
                c.claim_id, c.ClaimNumber, c.ClaimDate, c.IncidentDate, 
                c.ClaimAmount, c.ClaimStatus, c.InsurerClaimRef,
                p.PolicyNumber, cust.FullName AS CustomerName, ins.InsurerName
            FROM Claim c
            JOIN InsurancePolicy p ON c.policy_id = p.policy_id
            JOIN customer cust ON p.customer_id = cust.customer_id
            JOIN Insurer ins ON c.insurer_id = ins.insurer_id
            WHERE 1=1
        `;
        const params = [];

        if (status) {
            params.push(status);
            sql += ` AND c.ClaimStatus = $${params.length}`;
        }
        if (assignedTo) {
            params.push(assignedTo);
            sql += ` AND c.AssignedTo = $${params.length}`;
        }

        params.push(limit, offset);
        sql += ` ORDER BY c.ClaimDate DESC LIMIT $${params.length - 1} OFFSET $${params.length};`;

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
router.get('/:id', async (req, res, next) => {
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
 */
router.post('/:id/validate', async (req, res, next) => {
    try {
        const claimId = req.params.id;
        const actorId = req.body.employeeId || 'System';

        const updateResult = await claimService.validateAndUpdateClaimStatus(claimId, actorId);

        res.json({
            success: true,
            message: updateResult.validationResult.isValid
                ? 'Tiền kiểm tra hoàn tất: Hồ sơ hợp lệ và sẵn sàng gửi sang DNBH.'
                : 'Tiền kiểm tra hoàn tất: Hồ sơ cần bổ sung chứng từ/thông tin.',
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
router.post('/:id/documents', upload.single('file'), async (req, res, next) => {
    try {
        const claimId = req.params.id;

        if (!req.file) {
            return res.status(400).json({
                success: false,
                error: { message: 'Vui lòng chọn tệp tin cần tải lên.' }
            });
        }

        const docData = {
            claimId,
            documentType: req.body.documentType || 'OTHER',
            originalName: req.file.originalname,
            mimeType: req.file.mimetype,
            source: req.body.source || 'customer'
        };

        const result = await documentService.saveClaimDocument(docData, req.file.buffer);

        res.status(201).json({
            success: true,
            message: 'Tải lên và xác thực mã băm chứng từ thành công.',
            data: result.document,
            warning: result.warning
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;

