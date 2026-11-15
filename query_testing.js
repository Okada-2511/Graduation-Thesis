const { query, pool } = require('./src/config/database');
//truy vấn hồ sơ bồi thường
async function main() {
    try {
        const result = await query('SELECT * FROM Claim');
        console.log(result.rows);
    } catch (error) {
        console.error('Lỗi:', error.message);
    } finally {
        await pool.end(); // đóng kết nối để chương trình tự thoát
    }
}

async function customer_query() {
    try {
        const result = await query('select * from customer')
        console.log(result.rows)
    }
    catch (error) {
        console.error('Lỗi:', error.message);
    }
    finally {
        await pool.end();
    }
}

customer_query();





