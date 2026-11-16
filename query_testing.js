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


async function login() {
    try {
        const result = await query(`
                select 
                    a.account_id,a.Username, a.Password, a.Email, a.role_id,
                    a.employee_id,a.AccountStatus, a.CreatedAt, a.LastLogin, 
                    r.RoleName, r.RoleDescription,
                    coalesce(e.FullName,a.UserName) as FullName,
                    e.Phone
                from
                account a 
                    left join role r on a.role_id = r.role_id
                left join employee e on a.employee_id = e.employee_id
                `)
        console.log(result.rows)
    }
    catch (error) {
        console.log('Lỗi:', error.message);
    }
    finally {
        await pool.end();
    }

}

login()






