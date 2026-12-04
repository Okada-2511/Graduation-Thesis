/**
 * @file authService.js
 * @description Dịch vụ Xác thực người dùng và Quản lý Tài khoản (Auth & Account Service) kết nối trực tiếp PostgreSQL
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const crypto = require('crypto');
const db = require('../config/database');
const sessionService = require('./sessionService');

// Khóa bí mật dùng để ký và xác thực Token phiên đăng nhập (HMAC-SHA256)
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || 'affina-reimbursement-portal-secret-key-2026';

/**
 * Định nghĩa 5 nhóm phân hệ & các mức độ quyền hợp lệ cho Ma trận phân quyền linh hoạt
 */
const PERMISSION_MODULES = [
    {
        key: 'DASHBOARD',
        label: 'Tổng quan & Báo cáo KPI',
        description: 'Xem bảng điều khiển tổng quan KPI và thống kê bồi thường theo DNBH.',
        levels: [
            { value: 'NONE', label: 'Không' },
            { value: 'VIEW', label: 'Xem' },
            { value: 'FULL', label: 'Toàn quyền' }
        ]
    },
    {
        key: 'CLAIMS_INTAKE',
        label: 'Tiếp nhận & Nộp hồ sơ mới',
        description: 'Xem danh sách/chi tiết hồ sơ, lịch sử xử lý và nộp hồ sơ bồi thường mới.',
        levels: [
            { value: 'NONE', label: 'Không' },
            { value: 'VIEW', label: 'Chỉ xem' },
            { value: 'CREATE', label: 'Tạo & Xem' },
            { value: 'FULL', label: 'Toàn quyền' }
        ]
    },
    {
        key: 'CLAIMS_ASSESSMENT',
        label: 'Thẩm định sơ bộ & Kiểm tra chứng từ',
        description: 'Tải lên/xác thực chứng từ, chạy tiền kiểm Pre-validation, gửi DNBH và ghi nhận kết quả DNBH.',
        levels: [
            { value: 'NONE', label: 'Không' },
            { value: 'EXECUTE', label: 'Thực hiện' },
            { value: 'FULL', label: 'Toàn quyền' }
        ]
    },
    {
        key: 'CATALOGS',
        label: 'Quản trị Danh mục (CSYT, Đối tác, HĐ)',
        description: 'Tra cứu và quản trị danh mục Cơ sở y tế, Doanh nghiệp bảo hiểm và Hợp đồng.',
        levels: [
            { value: 'NONE', label: 'Không' },
            { value: 'VIEW', label: 'Chỉ xem' },
            { value: 'FULL', label: 'Toàn quyền' }
        ]
    },
    {
        key: 'SYSTEM_CONFIG',
        label: 'Cấu hình hệ thống & Tài khoản nội bộ',
        description: 'Quản lý tài khoản nội bộ, đổi vai trò, tùy chỉnh ma trận phân quyền và giám sát thiết bị.',
        levels: [
            { value: 'NONE', label: 'Không' },
            { value: 'FULL', label: 'Toàn quyền' }
        ]
    }
];

const PERMISSION_MODULE_MAP = new Map(PERMISSION_MODULES.map((m) => [m.key, m]));

const PERMISSION_LEVEL_RANK = {
    NONE: 0,
    VIEW: 1,
    CREATE: 2,
    EXECUTE: 2,
    FULL: 3
};

/**
 * Ma trận quyền mặc định theo từng vai trò nội bộ (dùng làm giá trị khởi tạo & khôi phục mặc định)
 */
const DEFAULT_ROLE_PERMISSIONS = {
    ROL001: {
        DASHBOARD: 'FULL',
        CLAIMS_INTAKE: 'FULL',
        CLAIMS_ASSESSMENT: 'FULL',
        CATALOGS: 'FULL',
        SYSTEM_CONFIG: 'FULL'
    },
    ROL002: {
        DASHBOARD: 'VIEW',
        CLAIMS_INTAKE: 'CREATE',
        CLAIMS_ASSESSMENT: 'NONE',
        CATALOGS: 'FULL',
        SYSTEM_CONFIG: 'NONE'
    },
    ROL003: {
        DASHBOARD: 'VIEW',
        CLAIMS_INTAKE: 'CREATE',
        CLAIMS_ASSESSMENT: 'EXECUTE',
        CATALOGS: 'VIEW',
        SYSTEM_CONFIG: 'NONE'
    },
    ROL004: {
        DASHBOARD: 'VIEW',
        CLAIMS_INTAKE: 'CREATE',
        CLAIMS_ASSESSMENT: 'EXECUTE',
        CATALOGS: 'VIEW',
        SYSTEM_CONFIG: 'NONE'
    },
    ROL005: {
        DASHBOARD: 'VIEW',
        CLAIMS_INTAKE: 'CREATE',
        CLAIMS_ASSESSMENT: 'NONE',
        CATALOGS: 'VIEW',
        SYSTEM_CONFIG: 'NONE'
    }
};

let permissionSchemaChecked = false;

/**
 * Đảm bảo cột permissions (JSONB) trên bảng role và custom_permissions (JSONB) trên bảng account đã sẵn sàng
 * @returns {Promise<void>}
 */
async function ensurePermissionSchema() {
    if (permissionSchemaChecked) return;
    try {
        await db.query(`ALTER TABLE VaiTro ADD COLUMN IF NOT EXISTS QuyenHan JSONB;`);
        await db.query(`ALTER TABLE TaiKhoan ADD COLUMN IF NOT EXISTS QuyenTuyChinh JSONB NOT NULL DEFAULT '{}'::jsonb;`);
        for (const [roleId, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
            await db.query(
                `UPDATE VaiTro SET QuyenHan = $1::jsonb WHERE MaVaiTro = $2 AND QuyenHan IS NULL;`,
                [JSON.stringify(perms), roleId]
            );
        }
        permissionSchemaChecked = true;
    } catch (error) {
        console.warn('Cảnh báo khi kiểm tra schema phân quyền JSONB:', error.message);
    }
}

/**
 * Chuẩn hóa đối tượng quyền (JSONB/Object) về các khóa và mức quyền hợp lệ
 * @param {Object|string|null} rawPerms Dữ liệu quyền đầu vào
 * @param {boolean} [allowPartial=false] Cho phép chỉ chứa các khóa ghi đè (custom_permissions)
 * @returns {Object}
 */
function sanitizePermissionsMap(rawPerms, allowPartial = false) {
    let parsed = rawPerms;
    if (typeof rawPerms === 'string') {
        try {
            parsed = JSON.parse(rawPerms);
        } catch {
            parsed = {};
        }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        parsed = {};
    }

    const result = {};
    for (const mod of PERMISSION_MODULES) {
        const rawVal = parsed[mod.key];
        if (rawVal === undefined || rawVal === null || rawVal === '') {
            continue;
        }
        const upperVal = String(rawVal).trim().toUpperCase();
        if (allowPartial && upperVal === 'INHERIT') {
            continue;
        }
        const validLevels = new Set(mod.levels.map((l) => l.value));
        if (validLevels.has(upperVal)) {
            result[mod.key] = upperVal;
        }
    }
    return result;
}

/**
 * Hợp nhất quyền gốc của Vai trò và quyền ghi đè riêng của Tài khoản thành Quyền hiệu lực (EffectivePermissions)
 * @param {string} roleId Mã vai trò
 * @param {Object|string|null} rolePermsRaw Cột role.permissions
 * @param {Object|string|null} customPermsRaw Cột account.custom_permissions
 * @returns {{ rolePermissions: Object, customPermissions: Object, effectivePermissions: Object }}
 */
function resolveAccountPermissions(roleId, rolePermsRaw, customPermsRaw) {
    const cleanRoleId = String(roleId || 'ROL003').trim().toUpperCase();
    const fallbackDefaults = DEFAULT_ROLE_PERMISSIONS[cleanRoleId] || DEFAULT_ROLE_PERMISSIONS.ROL003;
    const rolePerms = {
        ...fallbackDefaults,
        ...sanitizePermissionsMap(rolePermsRaw, false)
    };
    if (cleanRoleId === 'ROL001') {
        rolePerms.SYSTEM_CONFIG = 'FULL';
    }

    const customPerms = sanitizePermissionsMap(customPermsRaw, true);
    const effectivePerms = {
        ...rolePerms,
        ...customPerms
    };

    return {
        rolePermissions: rolePerms,
        customPermissions: customPerms,
        effectivePermissions: effectivePerms
    };
}

/**
 * Kiểm tra một tài khoản đã chuẩn hóa có đủ mức quyền yêu cầu trên phân hệ hay không
 * @param {Object|null} account Tài khoản (req.user)
 * @param {string} moduleKey Mã phân hệ (VD: 'CLAIMS_ASSESSMENT', 'SYSTEM_CONFIG')
 * @param {string} [minLevel='VIEW'] Mức quyền tối thiểu ('VIEW' | 'CREATE' | 'EXECUTE' | 'FULL')
 * @returns {boolean}
 */
function hasEffectivePermission(account, moduleKey, minLevel = 'VIEW') {
    try {
        if (!account || !moduleKey) return false;
        const modKey = String(moduleKey).trim().toUpperCase();
        const requiredLevel = String(minLevel || 'VIEW').trim().toUpperCase();
        const requiredRank = PERMISSION_LEVEL_RANK[requiredLevel] ?? 1;

        let effective = account.EffectivePermissions || account.effectivePermissions || null;
        if (!effective || typeof effective !== 'object') {
            effective = resolveAccountPermissions(
                account.RoleID || account.roleId || account.role_id,
                account.RolePermissions || account.rolePermissions,
                account.CustomPermissions || account.customPermissions
            ).effectivePermissions;
        }

        const currentLevel = String(effective[modKey] || 'NONE').trim().toUpperCase();
        const currentRank = PERMISSION_LEVEL_RANK[currentLevel] ?? 0;
        return currentRank >= requiredRank;
    } catch (error) {
        console.error('Lỗi khi kiểm tra hasEffectivePermission:', error.message);
        return false;
    }
}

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

    const accountId = String(row.AccountID || row.accountid || row.account_id || row.mataikhoan || '').trim();
    const username = row.Username || row.username || row.tendangnhap;
    const email = row.Email || row.email;
    const roleId = String(row.RoleID || row.roleid || row.role_id || row.mavaitro || '').trim();
    const roleName = row.RoleName || row.rolename || row.tenvaitro || null;
    const roleDescription = row.RoleDescription || row.roledescription || row.motavaitro || null;
    const rawEmpId = row.EmployeeID || row.employeeid || row.employee_id || row.manv || null;
    const employeeId = rawEmpId ? String(rawEmpId).trim() : null;
    const rawCustId = row.customer_id || row.CustomerID || row.customerid || row.makh || null;
    const customerId = rawCustId ? String(rawCustId).trim() : null;
    const fullName =
        row.FullName ||
        row.fullname ||
        row.tennv ||
        row.tenkh ||
        row.EmployeeName ||
        row.employeename ||
        row.CustomerName ||
        row.customername ||
        username;
    const phone = row.Phone || row.phone || row.sodienthoai || null;
    const department = row.Department || row.department || row.phongban || null;
    const employeeFullName = row.employee_fullname || row.EmployeeFullName || row.tennv || fullName;
    const employeeEmail = row.employee_email || row.EmployeeEmail || email;
    const employeeStatus = row.employee_status || row.EmployeeStatus || row.employeestatus || row.trangthainv || null;
    const rawEmpRoleId = row.employee_role_id || row.EmployeeRoleID || roleId;
    const employeeRoleId = rawEmpRoleId ? String(rawEmpRoleId).trim() : roleId;
    const employeeRoleName = row.employee_rolename || row.EmployeeRoleName || roleName;
    const accountStatus = row.AccountStatus || row.accountstatus || row.trangthaitaikhoan || 'ACTIVE';
    const createdAt = row.CreatedAt || row.createdat || row.thoigiantao || null;
    const lastLogin = row.LastLogin || row.lastlogin || row.dangnhapcuoi || null;

    const { rolePermissions, customPermissions, effectivePermissions } = resolveAccountPermissions(
        roleId,
        row.role_permissions ?? row.RolePermissions ?? row.permissions ?? row.quyenhan,
        row.custom_permissions ?? row.CustomPermissions ?? row.quyentuychinh
    );

    const roleObj = {
        RoleID: roleId,
        RoleName: roleName,
        RoleDescription: roleDescription,
        Permissions: rolePermissions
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
        RolePermissions: rolePermissions,
        CustomPermissions: customPermissions,
        EffectivePermissions: effectivePermissions,
        HasCustomPermissions: Object.keys(customPermissions).length > 0,
        role: roleObj,
        employee: employeeObj,
        customer: customerObj
    };
}

/**
 * Tạo chuỗi Token xác thực (Base64URL Payload + Chữ ký HMAC-SHA256)
 * @param {Object} account Thông tin tài khoản đã chuẩn hóa
 * @param {string|null} [sessionId=null] Mã phiên thiết bị gắn với token
 * @returns {string} Chuỗi token
 */
function generateToken(account, sessionId = null) {
    try {
        const now = Math.floor(Date.now() / 1000);
        const payload = {
            sub: account.AccountID,
            sid: sessionId || null,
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
 * @param {Object} [clientContext={}] Ngữ cảnh thiết bị { ipAddress, userAgent }
 * @returns {Promise<Object>}
 */

async function login(username, password, clientContext = {}) {
    try {
        await ensurePermissionSchema();
        const cleanUsername = String(username || '').trim();
        if (!cleanUsername) {
            throw createHttpError('Vui lòng nhập tên đăng nhập.', 400);
        }

        const sql = `
            SELECT
                a.MaTaiKhoan, a.TenDangNhap, a.MatKhau, a.Email, a.MaVaiTro,
                a.MaNV, a.MaKH, a.TrangThaiTaiKhoan, a.ThoiGianTao, a.DangNhapCuoi,
                a.QuyenTuyChinh,
                r.TenVaiTro, r.MoTaVaiTro, r.QuyenHan AS role_permissions,
                COALESCE(e.TenNV, kh.TenKH, a.TenDangNhap) AS fullname,
                COALESCE(e.SoDienThoai, kh.SoDienThoai) AS phone,
                e.PhongBan
            FROM TaiKhoan a
            LEFT JOIN VaiTro r ON a.MaVaiTro = r.MaVaiTro
            LEFT JOIN NhanVien e ON a.MaNV = e.MaNV
            LEFT JOIN KhachHang kh ON a.MaKH = kh.MaKH
            WHERE LOWER(a.TenDangNhap) = LOWER($1) OR LOWER(a.MaTaiKhoan) = LOWER($1)
            LIMIT 1;
        `;

        const result = await db.query(sql, [cleanUsername]);
        if (result.rowCount === 0) {
            throw createHttpError('Tài khoản không tồn tại trong hệ thống.', 401);
        }

        const rawAccount = result.rows[0];
        const status = String(rawAccount.AccountStatus || rawAccount.accountstatus || rawAccount.trangthaitaikhoan || 'ACTIVE').toUpperCase();
        if (status === 'LOCKED' || status === 'INACTIVE') {
            throw createHttpError(`Tài khoản đang ở trạng thái ${status}, không thể đăng nhập.`, 403);
        }

        const storedPassword = rawAccount.Password || rawAccount.password || rawAccount.matkhau || '';
        if (!verifyPassword(password, storedPassword)) {
            throw createHttpError('Tên đăng nhập hoặc mật khẩu không chính xác.', 401);
        }

        const accId = String(rawAccount.mataikhoan || rawAccount.account_id || rawAccount.AccountID || rawAccount.accountid || '').trim();
        await db.query('UPDATE TaiKhoan SET DangNhapCuoi = CURRENT_TIMESTAMP WHERE MaTaiKhoan = $1;', [accId]);
        rawAccount.LastLogin = new Date().toISOString();

        const normalized = normalizeAccountRecord(rawAccount);
        let session = null;
        try {
            session = await sessionService.createSession(normalized, clientContext);
        } catch (sessionErr) {
            console.warn('Cảnh báo không thể lưu phiên thiết bị khi đăng nhập:', sessionErr.message);
        }
        const sessionId = session ? session.SessionID : null;
        const token = generateToken(normalized, sessionId);

        return {
            token,
            sessionId,
            session,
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
        await ensurePermissionSchema();
        const cleanId = String(accountId || '').trim();
        if (!cleanId) return null;

        const sql = `
            SELECT
                a.MaTaiKhoan, a.TenDangNhap, a.Email, a.MaVaiTro,
                a.MaNV, a.MaKH, a.TrangThaiTaiKhoan, a.ThoiGianTao, a.DangNhapCuoi,
                a.QuyenTuyChinh,
                r.TenVaiTro, r.MoTaVaiTro, r.QuyenHan AS role_permissions,
                COALESCE(e.TenNV, kh.TenKH, a.TenDangNhap) AS fullname,
                e.TenNV AS employee_fullname,
                e.Email AS employee_email,
                COALESCE(e.SoDienThoai, kh.SoDienThoai) AS phone,
                e.PhongBan,
                e.TrangThaiNV AS employee_status,
                e.MaVaiTro AS employee_role_id,
                er.TenVaiTro AS employee_rolename
            FROM TaiKhoan a
            LEFT JOIN VaiTro r ON a.MaVaiTro = r.MaVaiTro
            LEFT JOIN NhanVien e ON a.MaNV = e.MaNV
            LEFT JOIN KhachHang kh ON a.MaKH = kh.MaKH
            LEFT JOIN VaiTro er ON e.MaVaiTro = er.MaVaiTro
            WHERE a.MaTaiKhoan = $1 OR LOWER(a.TenDangNhap) = LOWER($1)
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
        await ensurePermissionSchema();
        const { status, roleId, keyword } = filters || {};

        let sql = `
            SELECT
                a.MaTaiKhoan, a.TenDangNhap, a.Email, a.MaVaiTro,
                a.MaNV, a.MaKH, a.TrangThaiTaiKhoan, a.ThoiGianTao, a.DangNhapCuoi,
                a.QuyenTuyChinh,
                r.TenVaiTro, r.MoTaVaiTro, r.QuyenHan AS role_permissions,
                COALESCE(e.TenNV, kh.TenKH, a.TenDangNhap) AS fullname,
                COALESCE(e.SoDienThoai, kh.SoDienThoai) AS phone,
                e.PhongBan
            FROM TaiKhoan a
            LEFT JOIN VaiTro r ON a.MaVaiTro = r.MaVaiTro
            LEFT JOIN NhanVien e ON a.MaNV = e.MaNV
            LEFT JOIN KhachHang kh ON a.MaKH = kh.MaKH
            WHERE 1=1
        `;
        const params = [];

        if (status) {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(a.TrangThaiTaiKhoan) = $${params.length}`;
        }
        if (roleId) {
            params.push(String(roleId).trim());
            sql += ` AND a.MaVaiTro = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                a.TenDangNhap ILIKE $${params.length}
                OR a.Email ILIKE $${params.length}
                OR a.MaTaiKhoan ILIKE $${params.length}
                OR COALESCE(e.TenNV, kh.TenKH, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY a.MaTaiKhoan ASC;`;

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

        const allowedStatuses = new Set(['ACTIVE', 'LOCKED', 'INACTIVE']);
        if (!allowedStatuses.has(accountStatus)) {
            throw createHttpError('Trạng thái tài khoản không hợp lệ', 400);
        }

        // Kiểm tra trùng tên đăng nhập trong PostgreSQL
        const existCheck = await db.query(
            'SELECT MaTaiKhoan FROM TaiKhoan WHERE LOWER(TenDangNhap) = LOWER($1) LIMIT 1;',
            [username]
        );
        if (existCheck.rowCount > 0) {
            throw createHttpError(`Tên đăng nhập "${username}" đã tồn tại.`, 409);
        }

        // Sinh AccountID mới dạng ACCxxx (CHAR(6))
        let newAccountId = String(payload.accountId || payload.AccountID || '').trim();
        if (!newAccountId) {
            const maxRes = await db.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(MaTaiKhoan FROM 4) AS INTEGER)), 0) AS max_num
                 FROM TaiKhoan WHERE MaTaiKhoan ~ '^ACC[0-9]+$';`
            );
            const nextNum = Number(maxRes.rows[0]?.max_num || 0) + 1;
            newAccountId = `ACC${String(nextNum).padStart(3, '0')}`;
        }

        await ensurePermissionSchema();
        const hashedPassword = hashPassword(password);
        const customPermissions = sanitizePermissionsMap(
            payload.customPermissions || payload.CustomPermissions || {},
            true
        );

        const insertSql = `
            INSERT INTO TaiKhoan (
                MaTaiKhoan, TenDangNhap, MatKhau, Email, MaVaiTro,
                MaNV, TrangThaiTaiKhoan, QuyenTuyChinh, ThoiGianTao
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, CURRENT_TIMESTAMP)
            RETURNING MaTaiKhoan;
        `;

        await db.query(insertSql, [
            newAccountId,
            username,
            hashedPassword,
            email,
            roleId,
            employeeId || null,
            accountStatus,
            JSON.stringify(customPermissions)
        ]);

        // Nếu tạo tài khoản gắn với nhân viên và bật đồng bộ vai trò
        if (employeeId && payload.syncEmployeeRole !== false) {
            try {
                await db.query('UPDATE NhanVien SET MaVaiTro = $1 WHERE MaNV = $2;', [
                    roleId,
                    String(employeeId).trim()
                ]);
            } catch (syncErr) {
                console.warn('Cảnh báo khi đồng bộ vai trò sang bảng NhanVien khi tạo tài khoản:', syncErr.message);
            }
        }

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
 * @param {string|null} [actorAccountId=null] Mã tài khoản quản trị viên thực hiện
 * @returns {Promise<Object>}
 */
async function updateAccountStatus(accountId, status, actorAccountId = null) {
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
            UPDATE TaiKhoan
            SET TrangThaiTaiKhoan = $1
            WHERE MaTaiKhoan = $2 OR LOWER(TenDangNhap) = LOWER($2)
            RETURNING MaTaiKhoan;
        `;
        const result = await db.query(updateSql, [nextStatus, cleanId]);

        if (result.rowCount === 0) {
            throw createHttpError(`Không tìm thấy tài khoản với mã: ${cleanId}`, 404);
        }

        const updatedAccId = String(result.rows[0].mataikhoan || result.rows[0].account_id || result.rows[0].AccountID || cleanId).trim();

        // Khi khóa hoặc ngừng kích hoạt tài khoản, tự động thu hồi toàn bộ phiên đang hoạt động
        if (nextStatus === 'LOCKED' || nextStatus === 'INACTIVE') {
            try {
                await sessionService.revokeSessionsByAccount(
                    updatedAccId,
                    actorAccountId,
                    `Tài khoản bị chuyển sang trạng thái ${nextStatus}`
                );
            } catch (revokeErr) {
                console.warn('Cảnh báo khi tự động thu hồi phiên của tài khoản bị khóa:', revokeErr.message);
            }
        }

        return await getAccountById(updatedAccId);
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
        await ensurePermissionSchema();
        const result = await db.query(
            'SELECT MaVaiTro, TenVaiTro, MoTaVaiTro, TrangThaiVaiTro, QuyenHan FROM VaiTro ORDER BY MaVaiTro ASC;'
        );
        return result.rows.map((r) => {
            const roleId = String(r.mavaitro || r.role_id || r.RoleID || r.roleid || '').trim();
            const { rolePermissions } = resolveAccountPermissions(roleId, r.quyenhan ?? r.permissions, null);
            return {
                RoleID: roleId,
                RoleName: r.tenvaitro || r.RoleName || r.rolename,
                RoleDescription: r.motavaitro || r.RoleDescription || r.roledescription,
                RoleStatus: r.trangthaivaitro || r.RoleStatus || r.rolestatus,
                Permissions: rolePermissions
            };
        });
    } catch (error) {
        console.error('Lỗi trong listRoles:', error.message);
        throw error;
    }
}

/**
 * Lấy định nghĩa 5 phân hệ và Ma trận phân quyền hiện hành của toàn bộ vai trò từ PostgreSQL
 * @returns {Promise<{ modules: Array<Object>, roles: Array<Object>, defaultRolePermissions: Object }>}
 */
async function getPermissionsMatrix() {
    try {
        await ensurePermissionSchema();
        const roles = await listRoles();
        return {
            modules: PERMISSION_MODULES,
            roles,
            defaultRolePermissions: DEFAULT_ROLE_PERMISSIONS
        };
    } catch (error) {
        console.error('Lỗi trong getPermissionsMatrix:', error.message);
        throw error;
    }
}

/**
 * Cập nhật Ma trận phân quyền mặc định theo từng Vai trò trực tiếp vào PostgreSQL (Transaction)
 * @param {Array<Object>|Object} rolesInput Danh sách hoặc bản đồ { [roleId]: { MODULE: LEVEL } }
 * @returns {Promise<{ modules: Array<Object>, roles: Array<Object>, defaultRolePermissions: Object }>}
 */
async function updateRolePermissionsMatrix(rolesInput) {
    let client = null;
    try {
        await ensurePermissionSchema();
        const entries = [];

        if (Array.isArray(rolesInput)) {
            for (const item of rolesInput) {
                const roleId = String(item?.roleId || item?.RoleID || '').trim().toUpperCase();
                if (!roleId) continue;
                entries.push([roleId, item.permissions || item.Permissions || {}]);
            }
        } else if (rolesInput && typeof rolesInput === 'object') {
            for (const [roleId, perms] of Object.entries(rolesInput)) {
                const cleanRoleId = String(roleId || '').trim().toUpperCase();
                if (!cleanRoleId) continue;
                entries.push([cleanRoleId, perms]);
            }
        }

        if (entries.length === 0) {
            throw createHttpError('Vui lòng cung cấp dữ liệu ma trận phân quyền cần cập nhật.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        for (const [roleId, rawPerms] of entries) {
            // Bảo vệ an toàn: Vai trò Quản trị viên gốc ROL001 luôn giữ Toàn quyền ở mọi phân hệ
            let nextPerms;
            if (roleId === 'ROL001') {
                nextPerms = { ...DEFAULT_ROLE_PERMISSIONS.ROL001 };
            } else {
                const fallback = DEFAULT_ROLE_PERMISSIONS[roleId] || DEFAULT_ROLE_PERMISSIONS.ROL003;
                nextPerms = {
                    ...fallback,
                    ...sanitizePermissionsMap(rawPerms, false)
                };
            }

            await client.query(
                `UPDATE VaiTro SET QuyenHan = $1::jsonb WHERE MaVaiTro = $2;`,
                [JSON.stringify(nextPerms), roleId]
            );
        }

        await client.query('COMMIT');
        return await getPermissionsMatrix();
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch cập nhật ma trận phân quyền:', rbErr.message);
            }
        }
        console.error('Lỗi trong updateRolePermissionsMatrix:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Cập nhật Vai trò (RoleID) và/hoặc Quyền ghi đè riêng (custom_permissions) cho một tài khoản cụ thể
 * Đồng thời đồng bộ vai trò sang bảng Employee trong cùng Transaction nếu được bật
 * @param {string} accountId Mã tài khoản hoặc Username
 * @param {Object} payload ({ roleId, customPermissions, resetCustomPermissions, syncEmployeeRole })
 * @param {Object|null} [actorUser=null] Người thực hiện thao tác (chống tự tước quyền Cấu hình)
 * @returns {Promise<Object>} Thông tin tài khoản sau khi cập nhật
 */
async function updateAccountRoleAndPermissions(accountId, payload = {}, actorUser = null) {
    let client = null;
    try {
        await ensurePermissionSchema();
        const cleanId = String(accountId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã tài khoản cần phân quyền.', 400);
        }

        const currentAccount = await getAccountById(cleanId);
        if (!currentAccount) {
            throw createHttpError(`Không tìm thấy tài khoản với mã: ${cleanId}`, 404);
        }

        const nextRoleId = String(
            payload.roleId || payload.RoleID || currentAccount.RoleID || 'ROL003'
        )
            .trim()
            .toUpperCase();

        // Kiểm tra vai trò đích tồn tại trong bảng VaiTro
        const roleCheck = await db.query(
            'SELECT MaVaiTro, TenVaiTro, QuyenHan FROM VaiTro WHERE MaVaiTro = $1 LIMIT 1;',
            [nextRoleId]
        );
        if (roleCheck.rowCount === 0) {
            throw createHttpError(`Vai trò "${nextRoleId}" không tồn tại trong hệ thống.`, 400);
        }

        let nextCustomPerms;
        if (payload.resetCustomPermissions === true) {
            nextCustomPerms = {};
        } else if (payload.customPermissions !== undefined || payload.CustomPermissions !== undefined) {
            nextCustomPerms = sanitizePermissionsMap(
                payload.customPermissions ?? payload.CustomPermissions,
                true
            );
        } else {
            nextCustomPerms = { ...(currentAccount.CustomPermissions || {}) };
        }

        // Tính quyền hiệu lực dự kiến để áp dụng chốt chặn chống tự khóa quyền Quản trị
        const previewResolved = resolveAccountPermissions(
            nextRoleId,
            roleCheck.rows[0].quyenhan ?? roleCheck.rows[0].permissions,
            nextCustomPerms
        );

        const isSelfTarget =
            actorUser &&
            (String(actorUser.AccountID || '').trim().toUpperCase() ===
                String(currentAccount.AccountID || '').trim().toUpperCase() ||
                String(actorUser.Username || '').trim().toLowerCase() ===
                String(currentAccount.Username || '').trim().toLowerCase());

        if (isSelfTarget && previewResolved.effectivePermissions.SYSTEM_CONFIG !== 'FULL') {
            throw createHttpError(
                'Không thể tự tước quyền "Cấu hình hệ thống & Tài khoản nội bộ" của chính tài khoản đang đăng nhập.',
                400
            );
        }

        // Nếu đang hạ quyền SYSTEM_CONFIG của một tài khoản quản trị, đảm bảo vẫn còn ít nhất 1 tài khoản quản trị ACTIVE khác
        if (
            currentAccount.EffectivePermissions?.SYSTEM_CONFIG === 'FULL' &&
            previewResolved.effectivePermissions.SYSTEM_CONFIG !== 'FULL'
        ) {
            const allAccounts = await listAccounts({ status: 'ACTIVE' });
            const remainingAdmins = allAccounts.filter(
                (acc) =>
                    String(acc.AccountID).trim().toUpperCase() !==
                        String(currentAccount.AccountID).trim().toUpperCase() &&
                    acc.EffectivePermissions?.SYSTEM_CONFIG === 'FULL'
            );
            if (remainingAdmins.length === 0) {
                throw createHttpError(
                    'Hệ thống phải duy trì ít nhất một tài khoản đang hoạt động có toàn quyền Cấu hình hệ thống.',
                    400
                );
            }
        }

        const shouldSyncEmployee = payload.syncEmployeeRole !== false;

        client = await db.getClient();
        await client.query('BEGIN');

        await client.query(
            `UPDATE TaiKhoan
             SET MaVaiTro = $1, QuyenTuyChinh = $2::jsonb
             WHERE MaTaiKhoan = $3;`,
            [nextRoleId, JSON.stringify(nextCustomPerms), currentAccount.AccountID]
        );

        if (shouldSyncEmployee && currentAccount.EmployeeID) {
            await client.query(
                `UPDATE NhanVien SET MaVaiTro = $1 WHERE MaNV = $2;`,
                [nextRoleId, currentAccount.EmployeeID]
            );
        }

        await client.query('COMMIT');
        return await getAccountById(currentAccount.AccountID);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch cập nhật phân quyền tài khoản:', rbErr.message);
            }
        }
        console.error('Lỗi trong updateAccountRoleAndPermissions:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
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
                e.MaNV,
                e.MaVaiTro,
                e.TenNV,
                e.Email,
                e.SoDienThoai,
                e.PhongBan,
                e.TrangThaiNV
            FROM NhanVien e
            ORDER BY e.TenNV ASC, e.MaNV ASC;
        `;
        const result = await db.query(sql);
        return result.rows.map((e) => ({
            EmployeeID: String(e.manv || e.employee_id || e.EmployeeID || e.employeeid || '').trim(),
            RoleID: e.mavaitro ? String(e.mavaitro).trim() : (e.role_id || e.RoleID || e.roleid || null),
            FullName: e.tennv || e.fullname || e.FullName || '',
            Email: e.email || e.Email || '',
            Phone: e.sodienthoai || e.phone || e.Phone || '',
            Department: e.phongban || e.department || e.Department || '',
            EmployeeStatus: e.trangthainv || e.employeestatus || e.EmployeeStatus || 'ACTIVE'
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
            UPDATE TaiKhoan
            SET MatKhau = $1
            WHERE MaTaiKhoan = $2 OR LOWER(TenDangNhap) = LOWER($2)
            RETURNING MaTaiKhoan, TenDangNhap;
        `;

        const result = await db.query(updateSql, [hashedPassword, cleanId]);
        if (result.rowCount === 0) {
            throw createHttpError(`Không tìm thấy tài khoản với mã: ${cleanId}`, 404);
        }

        return {
            AccountID: String(result.rows[0].mataikhoan || result.rows[0].account_id || '').trim(),
            Username: result.rows[0].tendangnhap || result.rows[0].username
        };
    } catch (error) {
        console.error('Lỗi trong changeAccountPassword:', error.message);
        throw error;
    }
}

module.exports = {
    PERMISSION_MODULES,
    PERMISSION_MODULE_MAP,
    PERMISSION_LEVEL_RANK,
    DEFAULT_ROLE_PERMISSIONS,
    ensurePermissionSchema,
    resolveAccountPermissions,
    hasEffectivePermission,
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
    listInternalEmployees,
    getPermissionsMatrix,
    updateRolePermissionsMatrix,
    updateAccountRoleAndPermissions
};
