const { query, pool } = require('./src/config/database');
//truy vấn hồ sơ bồi thường
async function main() {
    try {
        const result = await query('SELECT * FROM YeuCauBoiThuong');
        console.log(result.rows);
    } catch (error) {
        console.error('Lỗi:', error.message);
    } finally {
        await pool.end(); // đóng kết nối để chương trình tự thoát
    }
}

async function customer_query() {
    try {
        const result = await query('SELECT * FROM KhachHang');
        console.log(result.rows);
    }
    catch (error) {
        console.error('Lỗi:', error.message);
    }
    finally {
        await pool.end();
    }
}


async function login() {
    try {
        const result = await query(`
                SELECT 
                    a.MaTaiKhoan, a.TenDangNhap, a.MatKhau, a.Email, a.MaVaiTro,
                    a.MaNV, a.TrangThaiTaiKhoan, a.ThoiGianTao, a.DangNhapCuoi, 
                    r.TenVaiTro, r.MoTaVaiTro,
                    COALESCE(e.TenNV, a.TenDangNhap) AS FullName,
                    e.SoDienThoai
                FROM TaiKhoan a 
                LEFT JOIN VaiTro r ON a.MaVaiTro = r.MaVaiTro
                LEFT JOIN NhanVien e ON a.MaNV = e.MaNV
                `);
        console.log(result.rows);
    }
    catch (error) {
        console.log('Lỗi:', error.message);
    }
    finally {
        await pool.end();
    }

}

login()






