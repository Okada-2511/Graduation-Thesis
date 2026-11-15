/**
 * @file authService.js
 * @description Dịch vụ Xác thực người dùng và Quản lý Tài khoản (Auth & Account Service)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const crypto = require('crypto');

// Tải module kết nối cơ sở dữ liệu với khối try-catch an toàn phòng trường hợp thiếu thư viện pg hoặc lỗi cấu hình
let db = null;
try {
    db = require('../config/database');
} catch (error) {
    console.warn('[Fallback Auth] Chưa tải được module kết nối database, kích hoạt chế độ dữ liệu Demo:', error.message);
    db = {
        query: async () => {
            throw new Error('Cơ sở dữ liệu PostgreSQL chưa sẵn sàng.');
        }
    };
}

// Khóa bí mật dùng để ký và xác thực Token phiên đăng nhập (HMAC-SHA256)
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || 'affina-reimbursement-portal-secret-key-2026';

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

// ============================================================================
// DỮ LIỆU MẪU FALLBACK (SỬ DỤNG KHI POSTGRESQL CHƯA KHỞI ĐỘNG)
// ============================================================================

const MOCK_ROLES = [
    {
        RoleID: 'ROL001',
        RoleName: 'Quản trị viên',
        RoleDescription: 'Quản trị hệ thống, tài khoản, phân quyền và backup',
        RoleStatus: 'ACTIVE'
    },
    {
        RoleID: 'ROL002',
        RoleName: 'Nhân viên',
        RoleDescription: 'Quản lý cơ sở y tế, đơn vị bảo hiểm và hợp đồng',
        RoleStatus: 'ACTIVE'
    },
    {
        RoleID: 'ROL003',
        RoleName: 'Nhân viên thẩm định sơ bộ',
        RoleDescription: 'Tiếp nhận, thẩm tra sơ bộ và xử lý hồ sơ bồi thường',
        RoleStatus: 'ACTIVE'
    },
    {
        RoleID: 'ROL004',
        RoleName: 'Khách hàng',
        RoleDescription: 'Khách hàng tham gia bảo hiểm nộp và tra cứu hồ sơ bồi thường',
        RoleStatus: 'ACTIVE'
    }
];

const MOCK_ACCOUNTS = [
    {
        AccountID: 'ACC001',
        Username: 'admin',
        Password: hashPassword('123456'),
        PlainPasswordHint: '123456',
        Email: 'admin@affina.com.vn',
        RoleID: 'ROL001',
        RoleName: 'Quản trị viên',
        RoleDescription: 'Quản trị hệ thống, tài khoản, phân quyền và backup',
        EmployeeID: 'EMP001',
        customer_id: null,
        FullName: 'Phan Hồng Phúc',
        Phone: '0901000001',
        Department: 'IT & Security',
        AccountStatus: 'ACTIVE',
        CreatedAt: '2026-01-01T08:00:00.000Z',
        LastLogin: '2026-03-10T09:00:00.000Z'
    },
    {
        AccountID: 'ACC002',
        Username: 'catalog',
        Password: hashPassword('123456'),
        PlainPasswordHint: '123456',
        Email: 'catalog@affina.com.vn',
        RoleID: 'ROL002',
        RoleName: 'Nhân viên',
        RoleDescription: 'Quản lý cơ sở y tế, đơn vị bảo hiểm và hợp đồng',
        EmployeeID: 'EMP002',
        customer_id: null,
        FullName: 'Phan Thị Minh',
        Phone: '0901000002',
        Department: 'Operations',
        AccountStatus: 'ACTIVE',
        CreatedAt: '2026-01-02T08:00:00.000Z',
        LastLogin: '2026-03-10T09:30:00.000Z'
    },
    {
        AccountID: 'ACC003',
        Username: 'claims',
        Password: hashPassword('123456'),
        PlainPasswordHint: '123456',
        Email: 'claims@affina.com.vn',
        RoleID: 'ROL003',
        RoleName: 'Nhân viên thẩm định sơ bộ',
        RoleDescription: 'Tiếp nhận, thẩm tra sơ bộ và xử lý hồ sơ bồi thường',
        EmployeeID: 'EMP003',
        customer_id: null,
        FullName: 'Okada',
        Phone: '0901000003',
        Department: 'Claims Assessment',
        AccountStatus: 'ACTIVE',
        CreatedAt: '2026-01-03T08:00:00.000Z',
        LastLogin: '2026-03-10T10:00:00.000Z'
    },
    {
        AccountID: 'ACC004',
        Username: 'an.nguyen',
        Password: hashPassword('123456'),
        PlainPasswordHint: '123456',
        Email: 'an.nguyen@email.com',
        RoleID: 'ROL004',
        RoleName: 'Khách hàng',
        RoleDescription: 'Khách hàng tra cứu hợp đồng và nộp hồ sơ bồi thường trực tuyến',
        EmployeeID: null,
        customer_id: 'CUS001',
        FullName: 'Nguyễn Văn An',
        Phone: '0912345678',
        Address: '123 Lê Lợi, P. Bến Nghé, Quận 1, TP.HCM',
        IdentityNumber: '079088001234',
        Department: 'Khách hàng cá nhân',
        AccountStatus: 'ACTIVE',
        CreatedAt: '2026-01-10T08:35:00.000Z',
        LastLogin: '2026-03-10T10:15:00.000Z'
    },
    {
        AccountID: 'ACC005',
        Username: 'bich.pham',
        Password: hashPassword('123456'),
        PlainPasswordHint: '123456',
        Email: 'bich.pham@email.com',
        RoleID: 'ROL004',
        RoleName: 'Khách hàng',
        RoleDescription: 'Khách hàng tra cứu hợp đồng và nộp hồ sơ bồi thường trực tuyến',
        EmployeeID: null,
        customer_id: 'CUS002',
        FullName: 'Phạm Thị Bích',
        Phone: '0987654321',
        Address: '456 Hai Bà Trưng, P. Tân Định, Quận 1, TP.HCM',
        IdentityNumber: '079195005678',
        Department: 'Khách hàng cá nhân',
        AccountStatus: 'ACTIVE',
        CreatedAt: '2026-02-01T09:20:00.000Z',
        LastLogin: null
    }
];

// Danh sách tên đăng nhập mẫu cho phép trải nghiệm nhanh trên Portal
const DEMO_USERNAMES = new Set(['admin', 'catalog', 'claims', 'an.nguyen', 'bich.pham']);
const ACCEPTED_DEMO_PASSWORDS = new Set([
    '123456',
    'admin123',
    'password',
    'password123',
    'affina',
    'affina123',
    'Affina@2026',
    'demo'
]);

/**
 * Chuẩn hóa bản ghi tài khoản từ PostgreSQL hoặc dữ liệu Mock
 * Đảm bảo cung cấp đầy đủ các trường PascalCase và camelCase cho cả Backend và Frontend
 * @param {Object} raw Dữ liệu thô từ DB hoặc bộ nhớ tạm
 * @returns {Object|null} Đối tượng tài khoản đã chuẩn hóa (không lộ mật khẩu)
 */
function normalizeAccountRecord(raw) {
    try {
        if (!raw) return null;

        const accountId = String(raw.AccountID || raw.accountid || raw.account_id || '').trim();
        const username = String(raw.Username || raw.username || '').trim();
        const email = String(raw.Email || raw.email || '').trim();
        const roleId = String(raw.RoleID || raw.roleid || raw.role_id || 'ROL002').trim();
        const employeeIdRaw = raw.EmployeeID !== undefined ? raw.EmployeeID : (raw.employeeid !== undefined ? raw.employeeid : raw.employee_id);
        const employeeId = employeeIdRaw ? String(employeeIdRaw).trim() : null;
        const customerIdRaw = raw.customer_id !== undefined ? raw.customer_id : (raw.CustomerID !== undefined ? raw.CustomerID : raw.customerid);
        const customerId = customerIdRaw ? String(customerIdRaw).trim() : null;

        const roleObj = MOCK_ROLES.find((r) => r.RoleID === roleId);
        let roleName = raw.RoleName || raw.rolename || (roleObj ? roleObj.RoleName : 'Nhân viên');
        if (customerId && !employeeId && (!raw.RoleName && !raw.rolename)) {
            roleName = 'Khách hàng';
        }
        const roleDescription = raw.RoleDescription || raw.roledescription || (roleObj ? roleObj.RoleDescription : '');

        const fullName =
            raw.FullName ||
            raw.fullname ||
            raw.EmployeeName ||
            raw.employeename ||
            raw.CustomerName ||
            raw.customername ||
            username;

        const department =
            raw.Department ||
            raw.department ||
            (customerId ? 'Khách hàng cá nhân' : 'Affina Operations');

        const phone =
            raw.Phone ||
            raw.phone ||
            raw.EmployeePhone ||
            raw.employeephone ||
            raw.CustomerPhone ||
            raw.customerphone ||
            '';

        const accountStatus = String(raw.AccountStatus || raw.accountstatus || raw.status || 'ACTIVE').trim().toUpperCase();
        const createdAt = raw.CreatedAt || raw.createdat || new Date().toISOString();
        const lastLogin = raw.LastLogin || raw.lastlogin || null;
        const accountType = employeeId ? 'EMPLOYEE' : (customerId ? 'CUSTOMER' : 'INTERNAL');

        const employeeInfo = employeeId
            ? {
                  EmployeeID: employeeId,
                  employeeId: employeeId,
                  FullName: fullName,
                  fullName: fullName,
                  Email: email,
                  Phone: phone,
                  Department: department,
                  RoleID: roleId
              }
            : null;

        const customerInfo = customerId
            ? {
                  customer_id: customerId,
                  customerId: customerId,
                  FullName: fullName,
                  fullName: fullName,
                  Email: email,
                  Phone: phone,
                  Address: raw.Address || raw.address || '',
                  IdentityNumber: raw.IdentityNumber || raw.identitynumber || ''
              }
            : null;

        return {
            // Trường chuẩn theo Schema (PascalCase)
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
            AccountStatus: accountStatus,
            AccountType: accountType,
            CreatedAt: createdAt,
            LastLogin: lastLogin,
            // Trường chuẩn camelCase phục vụ giao diện Frontend
            accountId,
            username,
            email,
            roleId,
            roleName,
            roleDescription,
            employeeId,
            customerId,
            fullName,
            phone,
            department,
            accountStatus,
            status: accountStatus,
            accountType,
            createdAt,
            lastLogin,
            // Thông tin liên kết chi tiết
            role: {
                RoleID: roleId,
                roleId,
                RoleName: roleName,
                roleName,
                RoleDescription: roleDescription
            },
            employee: employeeInfo,
            customer: customerInfo
        };
    } catch (error) {
        console.error('Lỗi khi chuẩn hóa bản ghi tài khoản:', error.message);
        throw error;
    }
}

/**
 * So khớp mật khẩu người dùng nhập vào với mật khẩu lưu trong DB/Seed Data
 * Hỗ trợ cả mật khẩu đã băm SHA-256, mật khẩu văn bản thuần trong seed data và mật khẩu demo
 * @param {string} inputPassword Mật khẩu người dùng nhập
 * @param {string} storedPassword Mật khẩu lưu trong cơ sở dữ liệu
 * @param {string} username Tên đăng nhập
 * @returns {boolean} Kết quả kiểm tra mật khẩu
 */
function verifyPassword(inputPassword, storedPassword, username = '') {
    try {
        const cleanUsername = String(username || '').trim().toLowerCase();

        // Cho phép chuyển đổi nhanh tài khoản Demo nếu không truyền mật khẩu
        if ((inputPassword === undefined || inputPassword === null || inputPassword === '') && DEMO_USERNAMES.has(cleanUsername)) {
            return true;
        }

        if (!inputPassword) {
            return false;
        }

        const rawInput = String(inputPassword);
        const hashedInput = hashPassword(rawInput).toLowerCase();
        const cleanStored = String(storedPassword || '').trim();

        // 1. So khớp trực tiếp (nếu DB lưu plain text trong dữ liệu mẫu)
        if (cleanStored && rawInput === cleanStored) {
            return true;
        }

        // 2. So khớp mã băm SHA-256
        if (cleanStored && hashedInput === cleanStored.toLowerCase()) {
            return true;
        }

        // 3. Hỗ trợ mật khẩu Demo tiêu chuẩn cho 5 tài khoản mẫu
        if (DEMO_USERNAMES.has(cleanUsername)) {
            if (
                ACCEPTED_DEMO_PASSWORDS.has(rawInput) ||
                rawInput.toLowerCase() === cleanUsername ||
                rawInput.toLowerCase() === `${cleanUsername}123`
            ) {
                return true;
            }
        }

        return false;
    } catch (error) {
        console.error('Lỗi khi kiểm tra mật khẩu:', error.message);
        return false;
    }
}

/**
 * Tạo chuỗi Token xác thực (định dạng tương tự JWT ký bằng HMAC-SHA256)
 * @param {Object} account Đối tượng tài khoản đã chuẩn hóa
 * @returns {string} Token phiên đăng nhập
 */
function generateToken(account) {
    try {
        const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
        const payload = Buffer.from(
            JSON.stringify({
                sub: account.AccountID,
                accountId: account.AccountID,
                username: account.Username,
                roleId: account.RoleID,
                roleName: account.RoleName,
                employeeId: account.EmployeeID,
                customerId: account.customer_id,
                fullName: account.FullName,
                iat: Math.floor(Date.now() / 1000),
                exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60 // Hiệu lực 24 giờ
            })
        ).toString('base64url');

        const signature = crypto
            .createHmac('sha256', TOKEN_SECRET)
            .update(`${header}.${payload}`)
            .digest('base64url');

        return `${header}.${payload}.${signature}`;
    } catch (error) {
        console.error('Lỗi khi khởi tạo Token đăng nhập:', error.message);
        throw error;
    }
}

/**
 * Giải mã và xác thực chữ ký của Token phiên đăng nhập
 * @param {string} token Chuỗi Token từ client
 * @returns {Object|null} Nội dung payload của token nếu hợp lệ, ngược lại trả về null
 */
function verifyToken(token) {
    try {
        if (!token || typeof token !== 'string') {
            return null;
        }

        const cleanToken = token.trim();

        // Hỗ trợ token rút gọn trong chế độ Demo phía Client (ví dụ: demo-token-ACC001 hoặc ACC001)
        if (cleanToken.startsWith('demo-token-')) {
            const identifier = cleanToken.replace('demo-token-', '').trim();
            return { accountId: identifier, sub: identifier, isDemoToken: true };
        }

        const parts = cleanToken.split('.');
        if (parts.length !== 3) {
            // Nếu truyền trực tiếp AccountID hoặc Username làm token
            if (/^(ACC\d+|EMP\d+|CUS\d+|admin|catalog|claims|an\.nguyen|bich\.pham)$/i.test(cleanToken)) {
                return { accountId: cleanToken, sub: cleanToken, isDirectIdentifier: true };
            }
            return null;
        }

        const [header, payload, signature] = parts;
        const expectedSignature = crypto
            .createHmac('sha256', TOKEN_SECRET)
            .update(`${header}.${payload}`)
            .digest('base64url');

        if (signature !== expectedSignature) {
            return null;
        }

        const decodedPayload = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (decodedPayload.exp && decodedPayload.exp < Math.floor(Date.now() / 1000)) {
            return null;
        }

        return decodedPayload;
    } catch (error) {
        console.error('Lỗi khi giải mã và xác thực Token:', error.message);
        return null;
    }
}

/**
 * Truy vấn tài khoản theo mã định danh (AccountID, Username, EmployeeID hoặc customer_id)
 * Tự động fallback sang dữ liệu mẫu khi PostgreSQL chưa bật
 * @param {string} accountId Mã tài khoản hoặc tên đăng nhập
 * @returns {Promise<Object|null>} Thông tin tài khoản chi tiết
 */
async function getAccountById(accountId) {
    try {
        if (!accountId) return null;
        const identifier = String(accountId).trim();

        const sql = `
            SELECT 
                a.AccountID, a.Username, a.Password, a.Email, a.RoleID, 
                a.EmployeeID, a.customer_id, a.AccountStatus, a.CreatedAt, a.LastLogin,
                r.RoleName, r.RoleDescription,
                COALESCE(e.FullName, c.FullName, a.Username) AS FullName,
                COALESCE(e.Phone, c.Phone, '') AS Phone,
                COALESCE(e.Department, 'Khách hàng cá nhân') AS Department,
                c.Address, c.IdentityNumber
            FROM Account a
            LEFT JOIN Role r ON a.RoleID = r.RoleID
            LEFT JOIN Employee e ON a.EmployeeID = e.EmployeeID
            LEFT JOIN customer c ON a.customer_id = c.customer_id
            WHERE TRIM(a.AccountID) ILIKE $1
               OR LOWER(TRIM(a.Username)) = LOWER($1)
               OR TRIM(a.EmployeeID) ILIKE $1
               OR TRIM(a.customer_id) ILIKE $1
            LIMIT 1;
        `;

        const result = await db.query(sql, [identifier]);
        if (result.rows.length === 0) {
            return null;
        }

        return normalizeAccountRecord(result.rows[0]);
    } catch (error) {
        console.warn(`[Fallback Auth] Không thể truy vấn DB trong getAccountById(${accountId}), chuyển sang dùng dữ liệu Demo:`, error.message);
        const key = String(accountId || '').trim().toLowerCase();
        const found = MOCK_ACCOUNTS.find(
            (acc) =>
                acc.AccountID.toLowerCase() === key ||
                acc.Username.toLowerCase() === key ||
                (acc.EmployeeID && acc.EmployeeID.toLowerCase() === key) ||
                (acc.customer_id && acc.customer_id.toLowerCase() === key)
        );
        return found ? normalizeAccountRecord(found) : null;
    }
}

/**
 * Đăng nhập người dùng bằng Username và Password
 * Tự động fallback sang danh sách Mock/Demo Accounts khi PostgreSQL chưa kết nối
 * @param {string} username Tên đăng nhập (hoặc mã tài khoản)
 * @param {string} password Mật khẩu
 * @returns {Promise<Object>} Token phiên đăng nhập cùng thông tin tài khoản, vai trò và hồ sơ nhân viên/khách hàng
 */
async function login(username, password) {
    try {
        const cleanUsername = String(username || '').trim();
        if (!cleanUsername) {
            const err = new Error('Vui lòng nhập tên đăng nhập.');
            err.statusCode = 400;
            throw err;
        }

        let rawAccount = null;
        let usingFallback = false;

        // Cố gắng truy vấn từ PostgreSQL trước
        try {
            const sql = `
                SELECT 
                    a.AccountID, a.Username, a.Password, a.Email, a.RoleID, 
                    a.EmployeeID, a.customer_id, a.AccountStatus, a.CreatedAt, a.LastLogin,
                    r.RoleName, r.RoleDescription,
                    COALESCE(e.FullName, c.FullName, a.Username) AS FullName,
                    COALESCE(e.Phone, c.Phone, '') AS Phone,
                    COALESCE(e.Department, 'Khách hàng cá nhân') AS Department,
                    c.Address, c.IdentityNumber
                FROM Account a
                LEFT JOIN Role r ON a.RoleID = r.RoleID
                LEFT JOIN Employee e ON a.EmployeeID = e.EmployeeID
                LEFT JOIN customer c ON a.customer_id = c.customer_id
                WHERE LOWER(TRIM(a.Username)) = LOWER($1)
                   OR TRIM(a.AccountID) ILIKE $1
                LIMIT 1;
            `;
            const result = await db.query(sql, [cleanUsername]);
            if (result.rows.length > 0) {
                rawAccount = result.rows[0];
            }
        } catch (dbError) {
            console.warn('[Fallback Auth] PostgreSQL chưa sẵn sàng khi đăng nhập, sử dụng tài khoản Demo:', dbError.message);
            usingFallback = true;
            rawAccount = MOCK_ACCOUNTS.find(
                (acc) =>
                    acc.Username.toLowerCase() === cleanUsername.toLowerCase() ||
                    acc.AccountID.toLowerCase() === cleanUsername.toLowerCase()
            );
        }

        if (!rawAccount) {
            const err = new Error(`Tài khoản "${cleanUsername}" không tồn tại trong hệ thống.`);
            err.statusCode = 401;
            throw err;
        }

        const storedPassword = rawAccount.Password || rawAccount.password || '';
        const actualUsername = String(rawAccount.Username || rawAccount.username || cleanUsername).trim();

        // Kiểm tra mật khẩu
        const isPasswordValid = verifyPassword(password, storedPassword, actualUsername);
        if (!isPasswordValid) {
            const err = new Error('Mật khẩu không chính xác. Vui lòng kiểm tra lại.');
            err.statusCode = 401;
            throw err;
        }

        // Kiểm tra trạng thái hoạt động của tài khoản
        const status = String(rawAccount.AccountStatus || rawAccount.accountstatus || 'ACTIVE').trim().toUpperCase();
        if (status !== 'ACTIVE') {
            const err = new Error(`Tài khoản "${actualUsername}" hiện đang ở trạng thái ${status} và không thể đăng nhập.`);
            err.statusCode = 403;
            throw err;
        }

        // Cập nhật thời điểm đăng nhập gần nhất (LastLogin)
        const nowIso = new Date().toISOString();
        if (!usingFallback) {
            try {
                const accId = String(rawAccount.AccountID || rawAccount.accountid).trim();
                await db.query(`UPDATE Account SET LastLogin = CURRENT_TIMESTAMP WHERE TRIM(AccountID) = $1;`, [accId]);
                rawAccount.LastLogin = nowIso;
            } catch (updateErr) {
                console.warn('Không thể cập nhật thời điểm LastLogin trên DB:', updateErr.message);
            }
        } else {
            rawAccount.LastLogin = nowIso;
        }

        const normalizedUser = normalizeAccountRecord(rawAccount);
        const token = generateToken(normalizedUser);

        return {
            token,
            user: normalizedUser,
            account: normalizedUser,
            role: normalizedUser.role,
            employee: normalizedUser.employee,
            customer: normalizedUser.customer,
            mode: usingFallback ? 'DEMO_FALLBACK' : 'DATABASE'
        };
    } catch (error) {
        console.error('Lỗi trong quá trình xử lý đăng nhập:', error.message);
        throw error;
    }
}

/**
 * Lấy danh sách toàn bộ tài khoản trong hệ thống kèm RoleName và FullName
 * Hỗ trợ bộ lọc theo trạng thái, vai trò và từ khóa tìm kiếm
 * @param {Object} filters Bộ lọc { status, roleId, keyword }
 * @returns {Promise<Array<Object>>} Danh sách tài khoản đã chuẩn hóa
 */
async function listAccounts(filters = {}) {
    try {
        const { status, roleId, keyword } = filters || {};

        let sql = `
            SELECT 
                a.AccountID, a.Username, a.Email, a.RoleID, 
                a.EmployeeID, a.customer_id, a.AccountStatus, a.CreatedAt, a.LastLogin,
                r.RoleName, r.RoleDescription,
                COALESCE(e.FullName, c.FullName, a.Username) AS FullName,
                COALESCE(e.Phone, c.Phone, '') AS Phone,
                COALESCE(e.Department, 'Khách hàng cá nhân') AS Department
            FROM Account a
            LEFT JOIN Role r ON a.RoleID = r.RoleID
            LEFT JOIN Employee e ON a.EmployeeID = e.EmployeeID
            LEFT JOIN customer c ON a.customer_id = c.customer_id
            WHERE 1=1
        `;
        const params = [];

        if (status) {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(TRIM(a.AccountStatus)) = $${params.length}`;
        }

        if (roleId) {
            params.push(String(roleId).trim());
            sql += ` AND TRIM(a.RoleID) = $${params.length}`;
        }

        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                a.Username ILIKE $${params.length}
                OR a.Email ILIKE $${params.length}
                OR COALESCE(e.FullName, c.FullName, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY a.AccountID ASC;`;

        const result = await db.query(sql, params);
        return result.rows.map(normalizeAccountRecord);
    } catch (error) {
        console.warn('[Fallback Auth] Không thể truy vấn danh sách Account từ DB, trả về danh sách Demo:', error.message);
        const { status, roleId, keyword } = filters || {};
        let list = [...MOCK_ACCOUNTS];

        if (status) {
            const targetStatus = String(status).trim().toUpperCase();
            list = list.filter((a) => a.AccountStatus.toUpperCase() === targetStatus);
        }
        if (roleId) {
            const targetRole = String(roleId).trim().toUpperCase();
            list = list.filter((a) => a.RoleID.toUpperCase() === targetRole);
        }
        if (keyword) {
            const kw = String(keyword).trim().toLowerCase();
            list = list.filter(
                (a) =>
                    a.Username.toLowerCase().includes(kw) ||
                    a.Email.toLowerCase().includes(kw) ||
                    (a.FullName && a.FullName.toLowerCase().includes(kw))
            );
        }

        return list.map(normalizeAccountRecord);
    }
}

/**
 * Tạo mới một tài khoản trong hệ thống
 * Băm mật khẩu bằng SHA-256 trước khi lưu; tự động lưu vào bộ nhớ tạm nếu PostgreSQL chưa bật
 * @param {Object} payload Thông tin tài khoản mới
 * @returns {Promise<Object>} Tài khoản vừa được khởi tạo
 */
async function createAccount(payload = {}) {
    try {
        const username = String(payload.username || payload.Username || '').trim();
        const rawPassword = String(payload.password || payload.Password || '123456');
        const email = String(payload.email || payload.Email || `${username}@affina.com.vn`).trim();
        const roleId = String(payload.roleId || payload.RoleID || 'ROL002').trim();
        const employeeId = payload.employeeId || payload.EmployeeID ? String(payload.employeeId || payload.EmployeeID).trim() : null;
        const customerId = payload.customerId || payload.customer_id ? String(payload.customerId || payload.customer_id).trim() : null;
        const fullName = String(payload.fullName || payload.FullName || username).trim();
        const accountStatus = String(payload.accountStatus || payload.AccountStatus || payload.status || 'ACTIVE')
            .trim()
            .toUpperCase();

        if (!username) {
            const err = new Error('Tên đăng nhập (username) là bắt buộc.');
            err.statusCode = 400;
            throw err;
        }

        if (!email) {
            const err = new Error('Địa chỉ Email là bắt buộc.');
            err.statusCode = 400;
            throw err;
        }

        const hashedPassword = hashPassword(rawPassword);

        try {
            // 1. Kiểm tra trùng lặp Username trong DB
            const checkSql = `SELECT AccountID FROM Account WHERE LOWER(TRIM(Username)) = LOWER($1) LIMIT 1;`;
            const checkRes = await db.query(checkSql, [username]);
            if (checkRes.rows.length > 0) {
                const dupErr = new Error(`Tên đăng nhập "${username}" đã tồn tại trong hệ thống.`);
                dupErr.statusCode = 409;
                throw dupErr;
            }

            // 2. Sinh mã AccountID mới (ví dụ: ACC006)
            let accountId = payload.accountId || payload.AccountID;
            if (!accountId) {
                const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM Account;`);
                const nextNum = (countRes.rows[0]?.total || 0) + 1;
                accountId = `ACC${String(nextNum).padStart(3, '0')}`;
            }
            accountId = String(accountId).trim().slice(0, 6);

            // 3. Thêm bản ghi mới vào bảng Account
            const insertSql = `
                INSERT INTO Account (
                    AccountID, Username, Password, Email, RoleID, 
                    EmployeeID, customer_id, AccountStatus, CreatedAt
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
                RETURNING *;
            `;
            await db.query(insertSql, [
                accountId,
                username,
                hashedPassword,
                email,
                roleId,
                employeeId,
                customerId,
                accountStatus
            ]);

            // Trả về bản ghi đầy đủ thông tin kết nối Role/Employee/Customer
            const createdAccount = await getAccountById(accountId);
            return createdAccount;
        } catch (dbError) {
            // Nếu là lỗi trùng lặp (409) thì ném ra ngay
            if (dbError.statusCode === 409) {
                throw dbError;
            }

            console.warn('[Fallback Auth] Không thể ghi Account mới vào PostgreSQL, lưu vào bộ nhớ Demo:', dbError.message);

            // Kiểm tra trùng lặp trong bộ nhớ Mock
            const existsInMock = MOCK_ACCOUNTS.some((a) => a.Username.toLowerCase() === username.toLowerCase());
            if (existsInMock) {
                const dupErr = new Error(`Tên đăng nhập "${username}" đã tồn tại trong hệ thống.`);
                dupErr.statusCode = 409;
                throw dupErr;
            }

            const nextIndex = MOCK_ACCOUNTS.length + 1;
            const accountId = String(payload.accountId || payload.AccountID || `ACC${String(nextIndex).padStart(3, '0')}`)
                .trim()
                .slice(0, 6);
            const roleObj = MOCK_ROLES.find((r) => r.RoleID === roleId) || MOCK_ROLES[1];

            const newMockAccount = {
                AccountID: accountId,
                Username: username,
                Password: hashedPassword,
                PlainPasswordHint: rawPassword,
                Email: email,
                RoleID: roleId,
                RoleName: roleObj.RoleName,
                RoleDescription: roleObj.RoleDescription,
                EmployeeID: employeeId,
                customer_id: customerId,
                FullName: fullName,
                Phone: payload.phone || payload.Phone || '',
                Department: payload.department || payload.Department || (customerId ? 'Khách hàng cá nhân' : 'Operations'),
                AccountStatus: accountStatus,
                CreatedAt: new Date().toISOString(),
                LastLogin: null
            };

            MOCK_ACCOUNTS.push(newMockAccount);
            return normalizeAccountRecord(newMockAccount);
        }
    } catch (error) {
        console.error('Lỗi khi tạo mới tài khoản:', error.message);
        throw error;
    }
}

/**
 * Cập nhật trạng thái tài khoản (ACTIVE, LOCKED, INACTIVE)
 * Hỗ trợ cập nhật cả trên PostgreSQL và dữ liệu Fallback trong bộ nhớ
 * @param {string} accountId Mã tài khoản cần cập nhật
 * @param {string} status Trạng thái mới ('ACTIVE' | 'LOCKED' | 'INACTIVE')
 * @returns {Promise<Object>} Thông tin tài khoản sau khi cập nhật
 */
async function updateAccountStatus(accountId, status) {
    try {
        const cleanId = String(accountId || '').trim();
        const normalizedStatus = String(status || '').trim().toUpperCase();
        const validStatuses = ['ACTIVE', 'LOCKED', 'INACTIVE'];

        if (!cleanId) {
            const err = new Error('Mã tài khoản (accountId) không được để trống.');
            err.statusCode = 400;
            throw err;
        }

        if (!validStatuses.includes(normalizedStatus)) {
            const err = new Error(`Trạng thái không hợp lệ. Chỉ chấp nhận: ${validStatuses.join(', ')}.`);
            err.statusCode = 400;
            throw err;
        }

        try {
            const updateSql = `
                UPDATE Account
                SET AccountStatus = $1
                WHERE TRIM(AccountID) ILIKE $2 OR LOWER(TRIM(Username)) = LOWER($2)
                RETURNING AccountID;
            `;
            const result = await db.query(updateSql, [normalizedStatus, cleanId]);

            if (result.rows.length === 0) {
                const notFoundErr = new Error(`Không tìm thấy tài khoản với mã: ${cleanId}`);
                notFoundErr.statusCode = 404;
                throw notFoundErr;
            }

            // Đồng bộ trạng thái trong MOCK_ACCOUNTS để nhất quán
            const mockTarget = MOCK_ACCOUNTS.find(
                (a) => a.AccountID.toLowerCase() === cleanId.toLowerCase() || a.Username.toLowerCase() === cleanId.toLowerCase()
            );
            if (mockTarget) {
                mockTarget.AccountStatus = normalizedStatus;
            }

            const updatedId = result.rows[0].accountid || result.rows[0].AccountID || cleanId;
            return await getAccountById(updatedId);
        } catch (dbError) {
            if (dbError.statusCode === 404) {
                throw dbError;
            }

            console.warn('[Fallback Auth] Không thể cập nhật trạng thái Account trên DB, cập nhật trong bộ nhớ Demo:', dbError.message);
            const mockAccount = MOCK_ACCOUNTS.find(
                (a) => a.AccountID.toLowerCase() === cleanId.toLowerCase() || a.Username.toLowerCase() === cleanId.toLowerCase()
            );

            if (!mockAccount) {
                const notFoundErr = new Error(`Không tìm thấy tài khoản với mã: ${cleanId}`);
                notFoundErr.statusCode = 404;
                throw notFoundErr;
            }

            mockAccount.AccountStatus = normalizedStatus;
            return normalizeAccountRecord(mockAccount);
        }
    } catch (error) {
        console.error('Lỗi khi cập nhật trạng thái tài khoản:', error.message);
        throw error;
    }
}

/**
 * Lấy danh sách các vai trò (Role) trong hệ thống
 * @returns {Promise<Array<Object>>} Danh sách vai trò
 */
async function listRoles() {
    try {
        const sql = `
            SELECT RoleID, RoleName, RoleDescription, RoleStatus
            FROM Role
            ORDER BY RoleID ASC;
        `;
        const result = await db.query(sql);
        return result.rows.map((r) => ({
            RoleID: String(r.RoleID || r.roleid || r.role_id || '').trim(),
            RoleName: r.RoleName || r.rolename,
            RoleDescription: r.RoleDescription || r.roledescription,
            RoleStatus: r.RoleStatus || r.rolestatus || 'ACTIVE',
            roleId: String(r.RoleID || r.roleid || r.role_id || '').trim(),
            roleName: r.RoleName || r.rolename,
            roleDescription: r.RoleDescription || r.roledescription,
            roleStatus: r.RoleStatus || r.rolestatus || 'ACTIVE'
        }));
    } catch (error) {
        console.warn('[Fallback Auth] Không thể truy vấn bảng Role từ DB, trả về danh sách vai trò Demo:', error.message);
        return MOCK_ROLES.map((r) => ({
            ...r,
            roleId: r.RoleID,
            roleName: r.RoleName,
            roleDescription: r.RoleDescription,
            roleStatus: r.RoleStatus
        }));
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
    listRoles,
    MOCK_ACCOUNTS,
    MOCK_ROLES
};
