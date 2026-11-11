/**
 * @file errorHandler.js
 * @description Middleware bắt lỗi tập trung cho toàn bộ ứng dụng Express
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

/**
 * Middleware xử lý lỗi toàn cục
 * Đảm bảo mọi lỗi phát sinh đều được trả về dưới dạng JSON có cấu trúc rõ ràng
 */
function errorHandler(err, req, res, next) {
    try {
        console.error(`[LỖI HỆ THỐNG] ${req.method} ${req.originalUrl}:`, err);

        const statusCode = err.statusCode || 500;
        const message = err.message || 'Đã xảy ra lỗi nội bộ trên máy chủ.';

        res.status(statusCode).json({
            success: false,
            error: {
                message,
                statusCode,
                timestamp: new Date().toISOString(),
                path: req.originalUrl
            }
        });
    } catch (unexpectedError) {
        // Khối phòng vệ nếu xảy ra lỗi trong chính hàm xử lý lỗi
        console.error('Lỗi nghiêm trọng trong middleware bắt lỗi:', unexpectedError);
        res.status(500).json({
            success: false,
            error: {
                message: 'Lỗi không xác định trên máy chủ.',
                statusCode: 500
            }
        });
    }
}

/**
 * Middleware bắt lỗi 404 cho các Route không tồn tại
 */
function notFoundHandler(req, res, next) {
    res.status(404).json({
        success: false,
        error: {
            message: `Không tìm thấy tài nguyên yêu cầu tại đường dẫn: ${req.originalUrl}`,
            statusCode: 404
        }
    });
}

module.exports = {
    errorHandler,
    notFoundHandler
};

