/**
 * @file backupRoutes.js
 * @description Định tuyến API Sao lưu & Khôi phục dữ liệu (/api/backups) - Chỉ dành cho Quản trị viên (SYSTEM_CONFIG: FULL)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Keigo Portal)
 */

const express = require('express');
const fs = require('fs');
const multer = require('multer');

const router = express.Router();
const backupService = require('../services/backupService');
const { authenticate, authorizePermission } = require('../middlewares/authMiddleware');

// Cấu hình multer nhận tệp sao lưu .json.gz tải lên bộ nhớ (tối đa 100MB)
const uploadBackup = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }
});

// Áp dụng xác thực và phân quyền quản trị cho toàn bộ route sao lưu
router.use(authenticate, authorizePermission('SYSTEM_CONFIG', 'FULL'));

/**
 * GET /api/backups
 * Lấy danh sách các bản sao lưu hiện có
 */
router.get('/', async (req, res, next) => {
    try {
        const backups = await backupService.listBackups();
        return res.json({
            success: true,
            total: backups.length,
            data: backups
        });
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/backups:', error.message);
        next(error);
    }
});

/**
 * POST /api/backups
 * Tạo mới một bản sao lưu đầy đủ (PostgreSQL + uploads/)
 */
router.post('/', async (req, res, next) => {
    try {
        const note = req.body && req.body.note ? String(req.body.note) : '';
        const actorName = (req.user && (req.user.FullName || req.user.Username)) || 'Quản trị viên';
        const created = await backupService.createBackup({
            note,
            source: 'MANUAL',
            actorName
        });

        return res.status(201).json({
            success: true,
            message: `Đã tạo bản sao lưu ${created.filename} thành công.`,
            data: created
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/backups:', error.message);
        next(error);
    }
});

/**
 * GET /api/backups/:id/download
 * Tải xuống tệp gói sao lưu (.json.gz) dạng stream
 */
router.get('/:id/download', async (req, res, next) => {
    try {
        const { entry, filePath } = await backupService.getBackupFileInfo(req.params.id);
        res.setHeader('Content-Type', 'application/gzip');
        res.setHeader('Content-Disposition', `attachment; filename="${entry.filename}"`);
        res.setHeader('X-Export-Filename', encodeURIComponent(entry.filename));

        const stream = fs.createReadStream(filePath);
        stream.on('error', (err) => {
            console.error('Lỗi luồng đọc tệp sao lưu khi tải xuống:', err.message);
            if (!res.headersSent) next(err);
        });
        stream.pipe(res);
    } catch (error) {
        console.error('Lỗi tại endpoint GET /api/backups/:id/download:', error.message);
        next(error);
    }
});

/**
 * POST /api/backups/:id/restore
 * Khôi phục dữ liệu từ một bản sao lưu đã lưu trên máy chủ
 */
router.post('/:id/restore', async (req, res, next) => {
    try {
        const actorName = (req.user && (req.user.FullName || req.user.Username)) || 'Quản trị viên';
        const result = await backupService.restoreById(req.params.id, { actorName });

        return res.json({
            success: true,
            message: `Đã khôi phục ${result.restoredRows} bản ghi và ${result.restoredFiles} tệp chứng từ (đã tạo bản dự phòng ${result.safetySnapshotId}).`,
            data: result
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/backups/:id/restore:', error.message);
        next(error);
    }
});

/**
 * POST /api/backups/restore-upload
 * Tải lên tệp sao lưu .json.gz từ máy tính quản trị viên để khôi phục
 */
router.post('/restore-upload', uploadBackup.single('file'), async (req, res, next) => {
    try {
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({
                success: false,
                error: { message: 'Vui lòng chọn tệp sao lưu (.json.gz) để khôi phục.' }
            });
        }

        const actorName = (req.user && (req.user.FullName || req.user.Username)) || 'Quản trị viên';
        const result = await backupService.restoreFromBuffer(req.file.buffer, { actorName });

        return res.json({
            success: true,
            message: `Đã khôi phục từ tệp tải lên (${result.restoredRows} bản ghi, ${result.restoredFiles} tệp chứng từ).`,
            data: result
        });
    } catch (error) {
        console.error('Lỗi tại endpoint POST /api/backups/restore-upload:', error.message);
        next(error);
    }
});

/**
 * DELETE /api/backups/:id
 * Xóa một bản sao lưu khỏi máy chủ
 */
router.delete('/:id', async (req, res, next) => {
    try {
        const result = await backupService.deleteBackup(req.params.id);
        return res.json({
            success: true,
            message: 'Đã xóa bản sao lưu thành công.',
            data: result
        });
    } catch (error) {
        console.error('Lỗi tại endpoint DELETE /api/backups/:id:', error.message);
        next(error);
    }
});

module.exports = router;
