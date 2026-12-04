/**
 * @file database.js
 * @description Quản lý kết nối PostgreSQL bằng Connection Pool (pg.Pool)
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const { Pool } = require('pg');
require('dotenv').config();

// Khởi tạo Connection Pool kết nối PostgreSQL
const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'Insurance_VI',
    max: 20, // Số lượng kết nối tối đa trong pool
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
});

// Lắng nghe sự kiện lỗi phát sinh từ kết nối nhàn rỗi trong pool
pool.on('error', (err) => {
    console.error('Lỗi bất ngờ phát sinh trên client PostgreSQL không hoạt động:', err);
});

/**
 * Thực thi câu lệnh truy vấn SQL đơn lẻ với khối try-catch an toàn
 * @param {string} text Câu lệnh SQL
 * @param {Array} params Tham số truyền vào câu lệnh SQL
 * @returns {Promise<Object>} Kết quả truy vấn từ PostgreSQL
 */
async function query(text, params) {
    const start = Date.now();
    try {
        const res = await pool.query(text, params);
        const duration = Date.now() - start;
        if (process.env.NODE_ENV === 'development') {
            console.log(`[SQL Query] (${duration}ms):`, { text, rows: res.rowCount });
        }
        return res;
    } catch (error) {
        console.error('Lỗi khi thực thi câu truy vấn SQL:', { text, error: error.message });
        throw error;
    }
}

/**
 * Lấy một client từ pool để thực thi giao dịch (Transaction: BEGIN, COMMIT, ROLLBACK)
 * @returns {Promise<Object>} Client kết nối độc lập từ Pool
 */
async function getClient() {
    try {
        const client = await pool.connect();
        return client;
    } catch (error) {
        console.error('Không thể lấy kết nối client từ PostgreSQL Pool:', error.message);
        throw error;
    }
}

/**
 * Kiểm tra trạng thái hoạt động (Healthcheck) của cơ sở dữ liệu PostgreSQL
 * @returns {Promise<boolean>}
 */
async function checkHealth() {
    try {
        const res = await query('SELECT 1 AS status;');
        return res.rows[0].status === 1;
    } catch (error) {
        console.error('Kiểm tra sức khỏe kết nối PostgreSQL thất bại:', error.message);
        return false;
    }
}

module.exports = {
    pool,
    query,
    getClient,
    checkHealth
};





