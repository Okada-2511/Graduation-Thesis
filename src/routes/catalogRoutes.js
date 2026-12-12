/**
 * @file catalogRoutes.js
 * @description Định tuyến API quản lý các danh mục cơ sở y tế, đơn vị bảo hiểm, khách hàng và hợp đồng
 *              (bao gồm CRUD, Import Excel/CSV, tải Tệp mẫu Template và Export danh sách)
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const express = require('express');
const router = express.Router();
const multer = require('multer');
const catalogService = require('../services/catalogService');
const icd10Catalog = require('../data/icd10Catalog');
const { optionalAuthenticate, authorizePermission } = require('../middlewares/authMiddleware');

// Cấu hình Multer nhận tệp Import Excel (.xlsx) hoặc CSV (.csv) trong bộ nhớ (tối đa 10MB)
const uploadSpreadsheet = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const lowerName = String(file.originalname || '').toLowerCase();
        const isAllowedExt = lowerName.endsWith('.xlsx') || lowerName.endsWith('.csv');
        if (isAllowedExt) {
            return cb(null, true);
        }
        const err = new Error('Định dạng tệp không được hỗ trợ. Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv).');
        err.statusCode = 400;
        return cb(err);
    }
});

/**
 * Helper gửi Buffer tệp tải xuống (Excel/CSV) với header chuẩn UTF-8
 */
function sendDownloadBuffer(res, fileObj, baseFilename) {
    const filename = `${baseFilename}.${fileObj.extension}`;
    const encoded = encodeURIComponent(filename);
    res.setHeader('Content-Type', fileObj.contentType);
    res.setHeader('X-Export-Filename', encoded);
    res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"; filename*=UTF-8''${encoded}`
    );
    return res.send(fileObj.buffer);
}

// ============================================================================
// 1. KHÁCH HÀNG (CUSTOMERS)
// ============================================================================

/**
 * GET /api/catalogs/customers
 * Tra cứu danh sách khách hàng để chọn khi tạo/chỉnh sửa hợp đồng
 */
router.get('/customers', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const customers = await catalogService.listCustomers(req.query?.keyword || '');
        res.json({
            success: true,
            total: customers.length,
            data: customers
        });
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// 2. CƠ SỞ Y TẾ / BỆNH VIỆN BẢO LÃNH (HEALTHCARE PROVIDERS)
// ============================================================================

/**
 * GET /api/catalogs/providers/export
 * Xuất danh sách cơ sở y tế theo bộ lọc hiện tại ra Excel (.xlsx) hoặc CSV (.csv)
 */
router.get('/providers/export', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { isCashless, status, keyword, format = 'xlsx' } = req.query || {};
        const fileObj = await catalogService.exportProviders({ isCashless, status, keyword }, format);
        const stamp = new Date().toISOString().slice(0, 10);
        return sendDownloadBuffer(res, fileObj, `danh-sach-co-so-y-te-${stamp}`);
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/providers/import-template
 * Tải tệp mẫu (Template) để Import danh sách cơ sở y tế / bệnh viện bảo lãnh
 */
router.get('/providers/import-template', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const format = req.query?.format || 'xlsx';
        const fileObj = await catalogService.generateProviderTemplate(format);
        return sendDownloadBuffer(res, fileObj, 'mau-import-co-so-y-te');
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/catalogs/providers/import
 * Import hàng loạt cơ sở y tế / bệnh viện bảo lãnh từ tệp Excel (.xlsx) hoặc CSV (.csv)
 */
router.post(
    '/providers/import',
    optionalAuthenticate,
    authorizePermission('CATALOGS', 'FULL'),
    uploadSpreadsheet.single('file'),
    async (req, res, next) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: { message: 'chọn tệp Excel (.xlsx) hoặc CSV (.csv).' }
                });
            }
            const report = await catalogService.importProvidersFromBuffer(
                req.file.buffer,
                req.file.originalname,
                req.file.mimetype
            );
            res.json({
                success: true,
                message: `Import hoàn tất: Thêm mới ${report.insertedCount}, cập nhật ${report.updatedCount}, lỗi ${report.errorCount}/${report.totalRows} dòng.`,
                data: report
            });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * GET /api/catalogs/providers
 * Tra cứu danh sách cơ sở y tế (UC06)
 */
router.get('/providers', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { isCashless, status, keyword } = req.query || {};
        const providers = await catalogService.listProviders({ isCashless, status, keyword });

        res.json({
            success: true,
            total: providers.length,
            data: providers
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/catalogs/providers
 * Thêm mới một cơ sở y tế / bệnh viện bảo lãnh (Yêu cầu CATALOGS = FULL)
 */
router.post('/providers', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const created = await catalogService.createProvider(req.body || {});
        res.status(201).json({
            success: true,
            message: `Đã thêm cơ sở y tế "${created.ProviderName}" thành công.`,
            data: created
        });
    } catch (error) {
        next(error);
    }
});

/**
 * PUT /api/catalogs/providers/:id
 * Chỉnh sửa thông tin cơ sở y tế / bệnh viện bảo lãnh (Yêu cầu CATALOGS = FULL)
 */
router.put('/providers/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const updated = await catalogService.updateProvider(req.params.id, req.body || {});
        res.json({
            success: true,
            message: `Đã cập nhật cơ sở y tế "${updated.ProviderName}" thành công.`,
            data: updated
        });
    } catch (error) {
        next(error);
    }
});

/**
 * DELETE /api/catalogs/providers/:id
 * Xóa một cơ sở y tế / bệnh viện bảo lãnh (Yêu cầu CATALOGS = FULL)
 */
router.delete('/providers/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const deleted = await catalogService.deleteProvider(req.params.id);
        res.json({
            success: true,
            message: `Đã xóa cơ sở y tế "${deleted.ProviderName}" thành công.`,
            data: deleted
        });
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// 3. ĐƠN VỊ BẢO HIỂM ĐỐI TÁC (INSURERS)
// ============================================================================

/**
 * GET /api/catalogs/insurers/export
 * Xuất danh sách đơn vị bảo hiểm theo bộ lọc hiện tại ra Excel (.xlsx) hoặc CSV (.csv)
 */
router.get('/insurers/export', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { keyword, status, format = 'xlsx' } = req.query || {};
        const fileObj = await catalogService.exportInsurers({ keyword, status }, format);
        const stamp = new Date().toISOString().slice(0, 10);
        return sendDownloadBuffer(res, fileObj, `danh-sach-don-vi-bao-hiem-${stamp}`);
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/insurers/import-template
 * Tải tệp mẫu (Template) để Import danh sách đơn vị bảo hiểm đối tác
 */
router.get('/insurers/import-template', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const format = req.query?.format || 'xlsx';
        const fileObj = await catalogService.generateInsurerTemplate(format);
        return sendDownloadBuffer(res, fileObj, 'mau-import-don-vi-bao-hiem');
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/catalogs/insurers/import
 * Import hàng loạt đơn vị bảo hiểm đối tác từ tệp Excel (.xlsx) hoặc CSV (.csv)
 */
router.post(
    '/insurers/import',
    optionalAuthenticate,
    authorizePermission('CATALOGS', 'FULL'),
    uploadSpreadsheet.single('file'),
    async (req, res, next) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: { message: 'Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv) để Import.' }
                });
            }
            const report = await catalogService.importInsurersFromBuffer(
                req.file.buffer,
                req.file.originalname,
                req.file.mimetype
            );
            res.json({
                success: true,
                message: `Import hoàn tất: Thêm mới ${report.insertedCount}, cập nhật ${report.updatedCount}, lỗi ${report.errorCount}/${report.totalRows} dòng.`,
                data: report
            });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * GET /api/catalogs/insurers
 * Tra cứu danh mục doanh nghiệp bảo hiểm đối tác (UC10)
 */
router.get('/insurers', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { keyword, status } = req.query || {};
        const insurers = await catalogService.listInsurers({ keyword, status });

        res.json({
            success: true,
            total: insurers.length,
            data: insurers
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/catalogs/insurers
 * Thêm mới doanh nghiệp bảo hiểm đối tác (Yêu cầu CATALOGS = FULL)
 */
router.post('/insurers', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const created = await catalogService.createInsurer(req.body || {});
        res.status(201).json({
            success: true,
            message: `Đã thêm đơn vị bảo hiểm "${created.InsurerName}" thành công.`,
            data: created
        });
    } catch (error) {
        next(error);
    }
});

/**
 * PUT /api/catalogs/insurers/:id
 * Chỉnh sửa doanh nghiệp bảo hiểm đối tác (Yêu cầu CATALOGS = FULL)
 */
router.put('/insurers/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const updated = await catalogService.updateInsurer(req.params.id, req.body || {});
        res.json({
            success: true,
            message: `Đã cập nhật đơn vị bảo hiểm "${updated.InsurerName}" thành công.`,
            data: updated
        });
    } catch (error) {
        next(error);
    }
});

/**
 * DELETE /api/catalogs/insurers/:id
 * Xóa một doanh nghiệp bảo hiểm đối tác (Yêu cầu CATALOGS = FULL)
 */
router.delete('/insurers/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const deleted = await catalogService.deleteInsurer(req.params.id);
        res.json({
            success: true,
            message: `Đã xóa đơn vị bảo hiểm "${deleted.InsurerName}" thành công.`,
            data: deleted
        });
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// 4. HỢP ĐỒNG BẢO HIỂM THAM CHIẾU (INSURANCE POLICIES)
// ============================================================================

/**
 * GET /api/catalogs/policies/export
 * Xuất danh sách hợp đồng bảo hiểm theo bộ lọc hiện tại ra Excel (.xlsx) hoặc CSV (.csv)
 */
router.get('/policies/export', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { customerId, status, keyword, format = 'xlsx' } = req.query || {};
        const fileObj = await catalogService.exportPolicies({ customerId, status, keyword }, format);
        const stamp = new Date().toISOString().slice(0, 10);
        return sendDownloadBuffer(res, fileObj, `danh-sach-hop-dong-${stamp}`);
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/policies/import-template
 * Tải tệp mẫu (Template) để Import danh sách hợp đồng bảo hiểm
 */
router.get('/policies/import-template', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const format = req.query?.format || 'xlsx';
        const fileObj = await catalogService.generatePolicyTemplate(format);
        return sendDownloadBuffer(res, fileObj, 'mau-import-hop-dong');
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/catalogs/policies/import
 * Import hàng loạt hợp đồng bảo hiểm từ tệp Excel (.xlsx) hoặc CSV (.csv)
 */
router.post(
    '/policies/import',
    optionalAuthenticate,
    authorizePermission('CATALOGS', 'FULL'),
    uploadSpreadsheet.single('file'),
    async (req, res, next) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: { message: 'Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv) để Import.' }
                });
            }
            const report = await catalogService.importPoliciesFromBuffer(
                req.file.buffer,
                req.file.originalname,
                req.file.mimetype
            );
            res.json({
                success: true,
                message: `Import hoàn tất: Thêm mới ${report.insertedCount}, cập nhật ${report.updatedCount}, lỗi ${report.errorCount}/${report.totalRows} dòng.`,
                data: report
            });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * GET /api/catalogs/policies
 * Tra cứu danh mục hợp đồng bảo hiểm tham chiếu (UC22)
 */
router.get('/policies', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { customerId, status, keyword } = req.query || {};
        const policies = await catalogService.listPolicies({ customerId, status, keyword });

        res.json({
            success: true,
            total: policies.length,
            data: policies
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/catalogs/policies
 * Tạo mới hợp đồng bảo hiểm (và tự động tạo/cập nhật khách hàng liên kết)
 */
router.post('/policies', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const created = await catalogService.createPolicy(req.body || {});
        res.status(201).json({
            success: true,
            message: `Đã tạo hợp đồng "${created.policy.PolicyNumber}" thành công.`,
            data: created
        });
    } catch (error) {
        next(error);
    }
});

/**
 * PUT /api/catalogs/policies/:id
 * Chỉnh sửa hợp đồng bảo hiểm và thông tin khách hàng liên kết
 */
router.put('/policies/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const updated = await catalogService.updatePolicy(req.params.id, req.body || {});
        res.json({
            success: true,
            message: `Đã cập nhật hợp đồng "${updated.policy.PolicyNumber}" thành công.`,
            data: updated
        });
    } catch (error) {
        next(error);
    }
});

/**
 * DELETE /api/catalogs/policies/:id
 * Xóa một hợp đồng bảo hiểm nếu chưa có hồ sơ bồi thường liên kết (Yêu cầu CATALOGS = FULL)
 */
router.delete('/policies/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'FULL'), async (req, res, next) => {
    try {
        const deleted = await catalogService.deletePolicy(req.params.id);
        res.json({
            success: true,
            message: `Đã xóa hợp đồng "${deleted.PolicyNumber}" thành công.`,
            data: deleted
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/policies/:id
 * Tra cứu chi tiết một hợp đồng bảo hiểm kèm thông tin khách hàng, DNBH và danh sách hồ sơ bồi thường liên quan
 */
router.get('/policies/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const policyId = String(req.params.id || '').trim();
        if (!policyId) {
            return res.status(400).json({
                success: false,
                message: 'Thiếu mã hợp đồng bảo hiểm cần tra cứu.'
            });
        }

        const detail = await catalogService.getPolicyById(policyId);
        if (!detail) {
            return res.status(404).json({
                success: false,
                message: `Không tìm thấy hợp đồng bảo hiểm với mã ${policyId}.`
            });
        }

        res.json({
            success: true,
            data: detail
        });
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// 5. DANH MỤC MÃ BỆNH CHUẨN ICD-10 (WHO / BỘ Y TẾ)
// ============================================================================

/**
 * GET /api/catalogs/icd10/suggest
 * Tự động gợi ý mã bệnh ICD-10 phù hợp nhất từ nội dung chẩn đoán tự do
 */
router.get('/icd10/suggest', optionalAuthenticate, async (req, res, next) => {
    try {
        const diagnosis = req.query?.diagnosis || req.query?.keyword || '';
        const limit = req.query?.limit || 5;
        const items = icd10Catalog.suggestIcd10FromDiagnosis(diagnosis, limit);

        res.json({
            success: true,
            total: items.length,
            data: items
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/icd10
 * Tra cứu danh mục mã bệnh ICD-10 quy định sẵn theo mã hoặc tên bệnh tiếng Việt
 */
router.get('/icd10', optionalAuthenticate, async (req, res, next) => {
    try {
        const keyword = req.query?.keyword || '';
        const limit = req.query?.limit || 25;
        const items = icd10Catalog.searchIcd10(keyword, limit);

        res.json({
            success: true,
            total: items.length,
            data: items
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
