/**
 * @file server.js
 * @description Điểm khởi chạy máy chủ Backend API (Express Server)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const db = require('./config/database');
const authRoutes = require('./routes/authRoutes');
const portalRoutes = require('./routes/portalRoutes');
const claimRoutes = require('./routes/claimRoutes');
const catalogRoutes = require('./routes/catalogRoutes');
const backupRoutes = require('./routes/backupRoutes');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================================
// 1. CẤU HÌNH CÁC MIDDLEWARE CƠ BẢN
// ============================================================================
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Phục vụ thư mục tĩnh chứa giao diện Portal (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, '../public')));

// ============================================================================
// 2. HEALTHCHECK VÀ THÔNG TIN MÁY CHỦ
// ============================================================================
app.get('/health', async (req, res) => {
    try {
        const isDbHealthy = await db.checkHealth();
        res.json({
            status: isDbHealthy ? 'HEALTHY' : 'DEGRADED',
            service: 'Insurance Claims Mediation API',
            version: '1.0.0',
            timestamp: new Date().toISOString(),
            database: {
                type: 'PostgreSQL',
                connected: isDbHealthy
            }
        });
    } catch (error) {
        res.status(503).json({
            status: 'DOWN',
            error: error.message
        });
    }
});

// ============================================================================
// 3. ĐĂNG KÝ CÁC ROUTE NGHIỆP VỤ
// ============================================================================
app.use('/api/auth', authRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/claims', claimRoutes);
app.use('/api/catalogs', catalogRoutes);
app.use('/api/backups', backupRoutes);

// Đảm bảo route gốc '/' trả về giao diện chính của Portal
app.get('/', (req, res, next) => {
    try {
        res.sendFile(path.join(__dirname, '../public/index.html'), (err) => {
            if (err) {
                next(err);
            }
        });
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// 4. BẮT LỖI TẬP TRUNG
// ============================================================================
app.use(notFoundHandler);
app.use(errorHandler);

// ============================================================================
// 5. KHỞI CHẠY LẮNG NGHE YÊU CẦU
// ============================================================================
if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, async () => {
        console.log(`================================================================`);
        console.log(`Hệ thống Trung gian Bồi thường Bảo hiểm (Keigo Portal)`);
        console.log(`Máy chủ đang lắng nghe tại: http://localhost:${PORT}`);
        console.log(`Kiểm tra trạng thái máy chủ: http://localhost:${PORT}/health`);
        console.log(`================================================================`);

        try {
            const dbOk = await db.checkHealth();
            if (dbOk) {
                console.log(`✅ Kết nối cơ sở dữ liệu PostgreSQL thành công.`);
            } else {
                console.warn(`⚠️ Chưa thể kết nối PostgreSQL. Hãy đảm bảo DB đang chạy và cấu hình .env chính xác.`);
            }
        } catch (dbErr) {
            console.warn(`⚠️ Không thể kết nối cơ sở dữ liệu khi khởi động:`, dbErr.message);
        }
    });
}

module.exports = app;

