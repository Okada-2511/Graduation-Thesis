/**
 * @file authService.js
 * @description Dịch vụ Xác thực người dùng và Quản lý Tài khoản (Auth & Account Service) kết nối trực tiếp PostgreSQL
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const crypto = require('crypto');
const db = require('../config/database');

// Khóa bí mật dùng để ký và xác thực Token phiên đăng nhập (HMAC-SHA256)
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || 'affina-reimbursement-portal-secret-key-2026';

/**
 * Tạo đối tượng lỗi có gắn mã HTTP statusCode
 * @param {string} message Thông báo lỗi
 * @param {number} [statusCode=400] Mã HTTP
 * @returns {Error}
 */
function createHttpError(message, statusCode = 400) {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
}

/**
 * Băm mật khẩu bằng thuật toán SHA-256 tích hợp sẵn của Node.js
 * @param {string} plainPassword Mật khẩu dạng văn bản thuần
 * @returns {string} Chuỗi mã băm SHA-256 (64 ký tự hex)
 */
function hashPassword(plainPassword) {
    try {
        return crypto
            .createHash('sha256')
            .update(String(plainPassword || ''))
            .digest('hex');
    } catch (error) {
        console.error('Lỗi khi băm mật khẩu SHA-256:', error.message);
        throw error;
    }
}

/**
 * Kiểm tra mật khẩu đầu vào so với mật khẩu lưu trong PostgreSQL
 * Hỗ trợ so khớp chuỗi SHA-256 hex và mật khẩu plain text (nếu có trong seed data)
 * @param {string} inputPassword Mật khẩu người dùng nhập
 * @param {string} storedPassword Mật khẩu lưu trong DB
 * @returns {boolean}
 */
function verifyPassword(inputPassword, storedPassword) {
    try {
        if (inputPassword === undefined || inputPassword === null || inputPassword === '') {
            return false;
        }
        const rawInput = String(inputPassword);
        const rawStored = String(storedPassword || '');
        if (!rawStored) return false;

        if (rawInput === rawStored) return true;
        return hashPassword(rawInput) === rawStored.toLowerCase();
    } catch (error) {
        console.error('Lỗi khi kiểm tra mật khẩu:', error.message);
        return false;
    }
}

/**
 * Chuẩn hóa bản ghi tài khoản từ PostgreSQL (lowercase keys) sang định dạng thống nhất
 * @param {Object} row Dòng dữ liệu từ PostgreSQL
 * @returns {Object|null}
 */
function normalizeAccountRecord(row) {
    if (!row) return null;

    const accountId = row.AccountID || row.accountid || row.account_id;
    const username = row.Username || row.username;
    const email = row.Email || row.email;
    const roleId = row.RoleID || row.roleid || row.role_id;
    const roleName = row.RoleName || row.rolename || null;
    const roleDescription = row.RoleDescription || row.roledescription || null;
    const employeeId = row.EmployeeID || row.employeeid || row.employee_id || null;
    const customerId = row.customer_id || row.CustomerID || row.customerid || null;
    const fullName =
        row.FullName ||
        row.fullname ||
        row.EmployeeName ||
        row.employeename ||
        row.CustomerName ||
        row.customername ||
        username;
    const phone = row.Phone || row.phone || null;
    const department = row.Department || row.department || null;
    const employeeFullName = row.employee_fullname || row.EmployeeFullName || fullName;
    const employeeEmail = row.employee_email || row.EmployeeEmail || email;
    const employeeStatus = row.employee_status || row.EmployeeStatus || row.employeestatus || null;
    const employeeRoleId = row.employee_role_id || row.EmployeeRoleID || roleId;
    const employeeRoleName = row.employee_rolename || row.EmployeeRoleName || roleName;
    const accountStatus = row.AccountStatus || row.accountstatus || 'ACTIVE';
    const createdAt = row.CreatedAt || row.createdat || null;
    const lastLogin = row.LastLogin || row.lastlogin || null;

    const roleObj = {
        RoleID: roleId,
        RoleName: roleName,
        RoleDescription: roleDescription
    };

    const employeeObj = employeeId
        ? {
            EmployeeID: employeeId,
            FullName: employeeFullName,
            Email: employeeEmail,
            Phone: phone,
            Department: department,
            EmployeeStatus: employeeStatus,
            RoleID: employeeRoleId,
            RoleName: employeeRoleName
        }
        : null;

    const customerObj = customerId
        ? {
            customer_id: customerId,
            FullName: fullName,
            Email: email,
            Phone: phone
        }
        : null;

    return {
        AccountID: accountId,
        Username: username,
        Email: email,
        RoleID: roleId,
        RoleName: roleName,
        RoleDescription: roleDescription,
        EmployeeID: employeeId,
        customer_id: customerId,
        FullName: fullName,
        Phone: phone,
        Department: department,
        AccountType: employeeId ? 'EMPLOYEE' : customerId ? 'CUSTOMER' : 'SYSTEM',
        AccountStatus: accountStatus,
        CreatedAt: createdAt,
        LastLogin: lastLogin,
        role: roleObj,
        employee: employeeObj,
        customer: customerObj
    };
}

/**
 * Tạo chuỗi Token xác thực (Base64URL Payload + Chữ ký HMAC-SHA256)
 * @param {Object} account Thông tin tài khoản đã chuẩn hóa
 * @returns {string} Chuỗi token
 */
function generateToken(account) {
    try {
        const now = Math.floor(Date.now() / 1000);
        const payload = {
            sub: account.AccountID,
            username: account.Username,
            roleId: account.RoleID,
            roleName: account.RoleName,
            employeeId: account.EmployeeID || null,
            customerId: account.customer_id || null,
            iat: now,
            exp: now + 24 * 60 * 60
        };

        const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
        const signature = crypto
            .createHmac('sha256', TOKEN_SECRET)
            .update(encodedPayload)
            .digest('base64url');

        return `${encodedPayload}.${signature}`;
    } catch (error) {
        console.error('Lỗi khi tạo Token xác thực:', error.message);
        throw error;
    }
}

/**
 * Xác thực và giải mã chuỗi Token
 * @param {string} token Chuỗi Bearer Token
 * @returns {Object|null} Payload giải mã hoặc null nếu không hợp lệ
 */
function verifyToken(token) {
    try {
        if (!token || typeof token !== 'string') return null;

        const parts = token.trim().split('.');
        if (parts.length !== 2) return null;

        const [encodedPayload, signature] = parts;
        const expectedSig = crypto
            .createHmac('sha256', TOKEN_SECRET)
            .update(encodedPayload)
            .digest('base64url');

        if (signature !== expectedSig) return null;

        const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
        const now = Math.floor(Date.now() / 1000);
        if (payload.exp && payload.exp < now) return null;

        return payload;
    } catch (error) {
        console.error('Lỗi khi giải mã Token:', error.message);
        return null;
    }
}

/**
 * Đăng nhập hệ thống trực tiếp từ bảng Account trong PostgreSQL
 * @param {string} username Tên đăng nhập hoặc AccountID
 * @param {string} password Mật khẩu
 * @returns {Promise<Object>}
 */

async function login(username, password) {
    try {
        const cleanUsername = String(username || '').trim();
        if (!cleanUsername) {
            throw createHttpError('Vui lòng nhập tên đăng nhập.', 400);
        }

        const sql = `
            SELECT
                a.account_id, a.username, a.password, a.email, a.role_id,
                a.employee_id, a.accountstatus, a.createdat, a.lastlogin,
                r.rolename, r.roledescription,
                COALESCE(e.fullname,a.username) AS fullname,
                e.phone AS phone,
                e.department
            FROM account a
            LEFT JOIN role r ON a.role_id = r.role_id
            LEFT JOIN employee e ON a.employee_id = e.employee_id
            WHERE LOWER(a.username) = LOWER($1) OR LOWER(a.account_id) = LOWER($1)
            LIMIT 1;
        `;

        const result = await db.query(sql, [cleanUsername]);
        if (result.rowCount === 0) {
            throw createHttpError('Tài khoản không tồn tại trong hệ thống.', 401);
        }

        const rawAccount = result.rows[0];
        const status = String(rawAccount.AccountStatus || rawAccount.accountstatus || 'ACTIVE').toUpperCase();
        if (status === 'LOCKED' || status === 'INACTIVE') {
            throw createHttpError(`Tài khoản đang ở trạng thái ${status}, không thể đăng nhập.`, 403);
        }

        const storedPassword = rawAccount.Password || rawAccount.password || '';
        if (!verifyPassword(password, storedPassword)) {
            throw createHttpError('Tên đăng nhập hoặc mật khẩu không chính xác.', 401);
        }

        const accId = rawAccount.account_id || rawAccount.AccountID || rawAccount.accountid;
        await db.query('UPDATE account SET lastlogin = CURRENT_TIMESTAMP WHERE account_id = $1;', [accId]);
        rawAccount.LastLogin = new Date().toISOString();

        const normalized = normalizeAccountRecord(rawAccount);
        const token = generateToken(normalized);

        return {
            token,
            user: normalized,
            account: normalized,
            role: normalized.role,
            employee: normalized.employee,
            customer: normalized.customer
        };
    } catch (error) {
        console.error('Lỗi đăng nhập trong authService:', error.message);
        throw error;
    }
}

/**
 * Lấy thông tin chi tiết một tài khoản theo AccountID hoặc Username từ PostgreSQL
 * @param {string} accountId Mã tài khoản hoặc Username
 * @returns {Promise<Object|null>}
 */
async function getAccountById(accountId) {
    try {
        const cleanId = String(accountId || '').trim();
        if (!cleanId) return null;

        const sql = `
            SELECT
                a.account_id, a.username, a.email, a.role_id,
                a.employee_id, a.accountstatus, a.createdat, a.lastlogin,
                r.rolename, r.roledescription,
                COALESCE(e.fullname, a.username) AS fullname,
                e.fullname AS employee_fullname,
                e.email AS employee_email,
                e.phone AS phone,
                e.department,
                e.employeestatus AS employee_status,
                e.role_id AS employee_role_id,
                er.rolename AS employee_rolename
            FROM account a
            LEFT JOIN role r ON a.role_id = r.role_id
            LEFT JOIN employee e ON a.employee_id = e.employee_id
            LEFT JOIN role er ON e.role_id = er.role_id
            WHERE a.account_id = $1 OR LOWER(a.username) = LOWER($1)
            LIMIT 1;
        `;

        const result = await db.query(sql, [cleanId]);
        if (result.rowCount === 0) return null;
        return normalizeAccountRecord(result.rows[0]);
    } catch (error) {
        console.error('Lỗi trong getAccountById:', error.message);
        throw error;
    }
}

/**
 * Lấy danh sách tài khoản từ PostgreSQL (hỗ trợ lọc theo status, roleId, keyword)
 * @param {Object} [filters={}] Bộ lọc
 * @returns {Promise<Array<Object>>}
 */
async function listAccounts(filters = {}) {
    try {
        const { status, roleId, keyword } = filters || {};

        let sql = `
            SELECT
                a.account_id, a.username, a.email, a.role_id,
                a.employee_id, a.accountstatus, a.createdat, a.lastlogin,
                r.rolename, r.roledescription,
                COALESCE(e.fullname, a.username) AS fullname,
                e.phone AS phone,
                e.department
            FROM account a
            LEFT JOIN role r ON a.role_id = r.role_id
            LEFT JOIN employee e ON a.employee_id = e.employee_id
            WHERE 1=1
        `;
        const params = [];

        if (status) {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(a.accountstatus) = $${params.length}`;
        }
        if (roleId) {
            params.push(String(roleId).trim());
            sql += ` AND a.role_id = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                a.username ILIKE $${params.length}
                OR a.email ILIKE $${params.length}
                OR a.account_id ILIKE $${params.length}
                OR COALESCE(e.fullname, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY a.account_id ASC;`;

        const result = await db.query(sql, params);
        return result.rows.map(normalizeAccountRecord);
    } catch (error) {
        console.error('Lỗi trong listAccounts:', error.message);
        throw error;
    }
}

/**
 * Tạo mới tài khoản người dùng trong bảng Account của PostgreSQL
 * @param {Object} payload Dữ liệu tài khoản mới
 * @returns {Promise<Object>}
 */
async function createAccount(payload = {}) {
    try {
        const username = String(payload.username || payload.Username || '').trim();
        const password = String(payload.password || payload.Password || '123456');
        const email = String(payload.email || payload.Email || '').trim();
        const roleId = String(payload.roleId || payload.RoleID || 'ROL003').trim().toUpperCase();
        const employeeId = payload.employeeId || payload.EmployeeID || null;
        const accountStatus = String(payload.accountStatus || payload.AccountStatus || 'ACTIVE')
            .trim()
            .toUpperCase();

        if (!username || !email) {
            throw createHttpError('Tên đăng nhập và Email là bắt buộc.', 400);
        }

        if (roleId === 'ROL004') {
            throw createHttpError('Portal nội bộ không hỗ trợ tạo tài khoản khách hàng.', 400);
        }

        const allowedStatuses = new Set(['ACTIVE', 'LOCKED', 'INACTIVE']);
        if (!allowedStatuses.has(accountStatus)) {
            throw createHttpError('Trạng thái tài khoản không hợp lệ', 400);
        }

        // Kiểm tra trùng tên đăng nhập trong PostgreSQL
        const existCheck = await db.query(
            'SELECT account_id FROM account WHERE LOWER(username) = LOWER($1) LIMIT 1;',
            [username]
        );
        if (existCheck.rowCount > 0) {
            throw createHttpError(`Tên đăng nhập "${username}" đã tồn tại.`, 409);
        }

        // Sinh AccountID mới dạng ACCxxx (CHAR(6))
        let newAccountId = String(payload.accountId || payload.AccountID || '').trim();
        if (!newAccountId) {
            const maxRes = await db.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(account_id FROM 4) AS INTEGER)), 0) AS max_num
                 FROM account WHERE account_id ~ '^ACC[0-9]+$';`
            );
            const nextNum = Number(maxRes.rows[0]?.max_num || 0) + 1;
            newAccountId = `ACC${String(nextNum).padStart(3, '0')}`;
        }

        const hashedPassword = hashPassword(password);
        const insertSql = `
            INSERT INTO account (
                account_id, username, password, email, role_id,
                employee_id, accountstatus, createdat
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
            RETURNING account_id;
        `;

        await db.query(insertSql, [
            newAccountId,
            username,
            hashedPassword,
            email,
            roleId,
            employeeId || null,
            accountStatus
        ]);

        return await getAccountById(newAccountId);
    } catch (error) {
        console.error('Lỗi trong createAccount:', error.message);
        throw error;
    }
}

/**
 * Cập nhật trạng thái tài khoản (ACTIVE, LOCKED, INACTIVE) trong PostgreSQL
 * @param {string} accountId Mã tài khoản hoặc Username
 * @param {string} status Trạng thái mới
 * @returns {Promise<Object>}
 */
async function updateAccountStatus(accountId, status) {
    try {
        const cleanId = String(accountId || '').trim();
        const nextStatus = String(status || '').trim().toUpperCase();

        if (!cleanId) {
            throw createHttpError('Thiếu mã tài khoản cần cập nhật.', 400);
        }

        const allowedStatuses = new Set(['ACTIVE', 'LOCKED', 'INACTIVE']);
        if (!allowedStatuses.has(nextStatus)) {
            throw createHttpError('Trạng thái mới phải là ACTIVE, LOCKED hoặc INACTIVE.', 400);
        }

        const updateSql = `
            UPDATE account
            SET accountstatus = $1
            WHERE account_id = $2 OR LOWER(username) = LOWER($2)
            RETURNING account_id;
        `;
        const result = await db.query(updateSql, [nextStatus, cleanId]);

        if (result.rowCount === 0) {
            throw createHttpError(`Không tìm thấy tài khoản với mã: ${cleanId}`, 404);
        }

        return await getAccountById(result.rows[0].account_id || result.rows[0].AccountID || cleanId);
    } catch (error) {
        console.error('Lỗi trong updateAccountStatus:', error.message);
        throw error;
    }
}

/**
 * Lấy danh sách vai trò (Role) nội bộ từ PostgreSQL
 * @returns {Promise<Array<Object>>}
 */
async function listRoles() {
    try {
        const result = await db.query(
            "SELECT role_id, rolename, roledescription, rolestatus FROM role WHERE role_id <> 'ROL004' ORDER BY role_id ASC;"
        );
        return result.rows.map((r) => ({
            RoleID: r.role_id || r.RoleID || r.roleid,
            RoleName: r.RoleName || r.rolename,
            RoleDescription: r.RoleDescription || r.roledescription,
            RoleStatus: r.RoleStatus || r.rolestatus
        }));
    } catch (error) {
        console.error('Lỗi trong listRoles:', error.message);
        throw error;
    }
}

/**
 * Lấy danh sách nhân viên nội bộ từ PostgreSQL để liên kết tài khoản
 * @returns {Promise<Array<Object>>}
 */
async function listInternalEmployees() {
    try {
        const sql = `
            SELECT
                e.employee_id,
                e.role_id,
                e.fullname,
                e.email,
                e.phone,
                e.department,
                e.employeestatus
            FROM employee e
            ORDER BY e.fullname ASC, e.employee_id ASC;
        `;
        const result = await db.query(sql);
        return result.rows.map((e) => ({
            EmployeeID: e.employee_id || e.EmployeeID || e.employeeid,
            RoleID: e.role_id || e.RoleID || e.roleid || null,
            FullName: e.fullname || e.FullName || '',
            Email: e.email || e.Email || '',
            Phone: e.phone || e.Phone || '',
            Department: e.department || e.Department || '',
            EmployeeStatus: e.employeestatus || e.EmployeeStatus || 'ACTIVE'
        }));
    } catch (error) {
        console.error('Lỗi trong listInternalEmployees:', error.message);
        throw error;
    }
}

/**
 * Cập nhật mật khẩu cho tài khoản trong bảng Account của PostgreSQL
 * @param {string} accountId Mã tài khoản hoặc Username
 * @param {string} newPassword Mật khẩu mới (tối thiểu 6 ký tự)
 * @returns {Promise<Object>}
 */
async function changeAccountPassword(accountId, newPassword) {
    try {
        const cleanId = String(accountId || '').trim();
        const rawPassword = String(newPassword || '');

        if (!cleanId) {
            throw createHttpError('Thiếu mã tài khoản cần đổi mật khẩu.', 400);
        }

        if (rawPassword.length < 6) {
            throw createHttpError('Mật khẩu mới phải có ít nhất 6 ký tự.', 400);
        }

        const hashedPassword = hashPassword(rawPassword);
        const updateSql = `
            UPDATE account
            SET password = $1
            WHERE account_id = $2 OR LOWER(username) = LOWER($2)
            RETURNING account_id, username;
        `;

        const result = await db.query(updateSql, [hashedPassword, cleanId]);
        if (result.rowCount === 0) {
            throw createHttpError(`Không tìm thấy tài khoản với mã: ${cleanId}`, 404);
        }

        return {
            AccountID: result.rows[0].account_id,
            Username: result.rows[0].username
        };
    } catch (error) {
        console.error('Lỗi trong changeAccountPassword:', error.message);
        throw error;
    }
}

module.exports = {
    hashPassword,
    verifyPassword,
    generateToken,
    verifyToken,
    login,
    getAccountById,
    listAccounts,
    createAccount,
    updateAccountStatus,
    changeAccountPassword,
    listRoles,
    listInternalEmployees
};
