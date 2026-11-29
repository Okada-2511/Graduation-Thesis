/**
 * @file authRoutes.js
 * @description Định tuyến API Xác thực người dùng và Quản trị Tài khoản (Module Auth & Account Management)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const express = require('express');
const router = express.Router();
const authService = require('../services/authService');
const sessionService = require('../services/sessionService');
const { authenticate, optionalAuthenticate, authorizeRoles, authorizePermission } = require('../middlewares/authMiddleware');


/**
 * POST /api/auth/login
 * Đăng nhập hệ thống bằng Username/Password hoặc chuyển đổi nhanh tài khoản Demo
 * Trả về token + thông tin tài khoản + role + employee/customer info
 */
router.post('/login', async (req, res, next) => {
    try {
        const username =
            req.body?.username ||
            req.body?.Username ||
            req.body?.accountId ||
            req.body?.AccountID ||
            '';
        const password =
            req.body?.password !== undefined
                ? req.body.password
                : req.body?.Password;

        const clientContext = sessionService.extractClientContext(req);
        const loginResult = await authService.login(username, password, clientContext);

        res.json({
            success: true,
            message: 'Đăng nhập hệ thống thành công.',
            token: loginResult.token,
            sessionId: loginResult.sessionId,
            session: loginResult.session,
            user: loginResult.user,
            account: loginResult.account,
            role: loginResult.role,
            employee: loginResult.employee,
            customer: loginResult.customer,
            data: loginResult
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/logout
 * Đăng xuất phiên hiện tại và cập nhật trạng thái LOGGED_OUT trong PostgreSQL
 */
router.post('/logout', async (req, res, next) => {
    try {
        const authHeader = req.headers['authorization'] || req.headers['Authorization'] || '';
        let token = null;
        if (authHeader && typeof authHeader === 'string') {
            token = authHeader.toLowerCase().startsWith('bearer ')
                ? authHeader.slice(7).trim()
                : authHeader.trim();
        }

        let loggedOut = false;
        if (token) {
            const decoded = authService.verifyToken(token);
            if (decoded && decoded.sid) {
                loggedOut = await sessionService.markSessionLoggedOut(decoded.sid);
            }
        }

        res.json({
            success: true,
            message: 'Đã đăng xuất khỏi hệ thống.',
            loggedOut
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/auth/me
 * Lấy thông tin phiên đăng nhập hiện tại từ Bearer Token hoặc header x-account-id
 */
router.get('/me', optionalAuthenticate, async (req, res, next) => {
    try {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: {
                    message: 'Không tìm thấy phiên đăng nhập hiện tại.',
                    statusCode: 401
                }
            });
        }

        res.json({
            success: true,
            sessionId: req.sessionId || null,
            user: req.user,
            account: req.user,
            role: req.user.role,
            employee: req.user.employee,
            customer: req.user.customer,
            data: req.user
        });
    } catch (error) {
        next(error);
    }
});

/**
 * Middleware kiểm tra người dùng hiện tại là Quản trị viên (ROL001) hoặc là chính chủ của tài khoản đang thao tác (:id)
 */
function authorizeAdminOrSelf(req, res, next) {
    try {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                error: {
                    message: 'Chưa xác thực người dùng. Vui lòng đăng nhập.',
                    statusCode: 401
                }
            });
        }

        const userRoleId = String(req.user.RoleID || req.user.roleId || '').trim().toUpperCase();
        const userRoleName = String(req.user.RoleName || req.user.roleName || '').trim().toUpperCase();
        const isAdmin =
            authService.hasEffectivePermission(req.user, 'SYSTEM_CONFIG', 'FULL') ||
            userRoleId === 'ROL001' ||
            userRoleName === 'QUẢN TRỊ VIÊN' ||
            userRoleName === 'QUẢN TRỊ VIÊN HỆ THỐNG' ||
            userRoleName === 'ADMIN';

        const targetId = String(req.params.id || '').trim().toLowerCase();
        const currentAccId = String(req.user.AccountID || '').trim().toLowerCase();
        const currentUsername = String(req.user.Username || '').trim().toLowerCase();
        const isSelf = Boolean(targetId && (targetId === currentAccId || targetId === currentUsername));

        if (!isAdmin && !isSelf) {
            return res.status(403).json({
                success: false,
                error: {
                    message: `Tài khoản "${req.user.Username}" (${req.user.RoleName || userRoleId}) không có quyền truy cập hoặc chỉnh sửa thông tin tài khoản khác.`,
                    statusCode: 403
                }
            });
        }

        next();
    } catch (error) {
        console.error('Lỗi trong middleware authorizeAdminOrSelf:', error.message);
        next(error);
    }
}

/**
 * GET /api/auth/roles
 * Lấy danh sách các vai trò (Role) nội bộ trong hệ thống
 */
router.get('/roles', optionalAuthenticate, async (req, res, next) => {
    try {
        const roles = await authService.listRoles();

        res.json({
            success: true,
            total: roles.length,
            roles,
            data: roles
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/auth/permissions/matrix
 * Lấy định nghĩa 5 phân hệ và Ma trận phân quyền hiện hành của toàn bộ vai trò từ PostgreSQL
 */
router.get('/permissions/matrix', optionalAuthenticate, async (req, res, next) => {
    try {
        const matrix = await authService.getPermissionsMatrix();

        res.json({
            success: true,
            modules: matrix.modules,
            roles: matrix.roles,
            defaultRolePermissions: matrix.defaultRolePermissions,
            data: matrix
        });
    } catch (error) {
        next(error);
    }
});

/**
 * Hàm xử lý cập nhật Ma trận phân quyền theo Vai trò
 */
async function handleUpdatePermissionsMatrix(req, res, next) {
    try {
        const rolesInput = req.body?.roles || req.body?.matrix || req.body?.permissions || req.body;
        const updatedMatrix = await authService.updateRolePermissionsMatrix(rolesInput);

        res.json({
            success: true,
            message: 'Đã lưu Ma trận phân quyền nội bộ vào PostgreSQL thành công.',
            modules: updatedMatrix.modules,
            roles: updatedMatrix.roles,
            defaultRolePermissions: updatedMatrix.defaultRolePermissions,
            data: updatedMatrix
        });
    } catch (error) {
        next(error);
    }
}

/**
 * PUT /api/auth/permissions/matrix
 * Cập nhật Ma trận phân quyền mặc định theo Vai trò (Yêu cầu quyền SYSTEM_CONFIG = FULL)
 */
router.put(
    '/permissions/matrix',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    handleUpdatePermissionsMatrix
);

/**
 * PATCH /api/auth/permissions/matrix
 * Hỗ trợ thêm phương thức PATCH tương đương PUT
 */
router.patch(
    '/permissions/matrix',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    handleUpdatePermissionsMatrix
);

/**
 * GET /api/auth/employees
 * Lấy danh sách nhân viên nội bộ để liên kết khi tạo tài khoản
 */
router.get('/employees', optionalAuthenticate, authorizePermission('SYSTEM_CONFIG', 'FULL'), async (req, res, next) => {
    try {
        const employees = await authService.listInternalEmployees();

        res.json({
            success: true,
            total: employees.length,
            employees,
            data: employees
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/auth/accounts
 * Lấy danh sách toàn bộ tài khoản trong hệ thống (kèm RoleName, FullName)
 * Chỉ Quản trị viên (ROL001) mới có quyền xem danh sách tài khoản hệ thống
 */
router.get('/accounts', optionalAuthenticate, authorizePermission('SYSTEM_CONFIG', 'FULL'), async (req, res, next) => {
    try {
        const { status, roleId, keyword, search } = req.query;
        const accounts = await authService.listAccounts({
            status,
            roleId,
            keyword: keyword || search
        });

        res.json({
            success: true,
            total: accounts.length,
            accounts,
            data: accounts
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/auth/accounts/:id
 * Lấy thông tin chi tiết của một tài khoản theo AccountID hoặc Username
 * Cho phép Quản trị viên (ROL001) hoặc chính chủ tài khoản xem
 */
router.get('/accounts/:id', optionalAuthenticate, authorizeAdminOrSelf, async (req, res, next) => {
    try {
        const account = await authService.getAccountById(req.params.id);
        if (!account) {
            return res.status(404).json({
                success: false,
                error: {
                    message: `Không tìm thấy tài khoản với mã: ${req.params.id}`,
                    statusCode: 404
                }
            });
        }

        res.json({
            success: true,
            account,
            data: account
        });
    } catch (error) {
        next(error);
    }
});

/**
 * POST /api/auth/accounts
 * Tạo mới tài khoản người dùng trong hệ thống (Chỉ Quản trị viên ROL001)
 */
router.post('/accounts', optionalAuthenticate, authorizePermission('SYSTEM_CONFIG', 'FULL'), async (req, res, next) => {
    try {
        const newAccount = await authService.createAccount(req.body || {});

        res.status(201).json({
            success: true,
            message: `Tạo tài khoản "${newAccount.Username}" thành công.`,
            account: newAccount,
            data: newAccount
        });
    } catch (error) {
        next(error);
    }
});

/**
 * Hàm xử lý cập nhật trạng thái tài khoản (ACTIVE, LOCKED, INACTIVE)
 * Hỗ trợ truyền trạng thái mới hoặc tự động đảo trạng thái ACTIVE <-> LOCKED nếu không truyền
 */
async function handleUpdateAccountStatus(req, res, next) {
    try {
        const accountId = req.params.id;
        let targetStatus =
            req.body?.status ||
            req.body?.AccountStatus ||
            req.body?.accountStatus;

        // Nếu client không truyền status cụ thể, tự động đảo trạng thái giữa ACTIVE và LOCKED
        if (!targetStatus) {
            const currentAcc = await authService.getAccountById(accountId);
            if (!currentAcc) {
                return res.status(404).json({
                    success: false,
                    error: {
                        message: `Không tìm thấy tài khoản với mã: ${accountId}`,
                        statusCode: 404
                    }
                });
            }
            targetStatus = currentAcc.AccountStatus === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
        }

        const updatedAccount = await authService.updateAccountStatus(
            accountId,
            targetStatus,
            req.user?.AccountID || null
        );

        res.json({
            success: true,
            message: `Đã cập nhật trạng thái tài khoản "${updatedAccount.Username}" thành ${updatedAccount.AccountStatus}.`,
            account: updatedAccount,
            data: updatedAccount
        });
    } catch (error) {
        next(error);
    }
}

/**
 * PATCH /api/auth/accounts/:id/status
 * Cập nhật trạng thái tài khoản (ACTIVE, LOCKED, INACTIVE) - Yêu cầu quyền SYSTEM_CONFIG = FULL
 */
router.patch('/accounts/:id/status', optionalAuthenticate, authorizePermission('SYSTEM_CONFIG', 'FULL'), handleUpdateAccountStatus);

/**
 * PUT /api/auth/accounts/:id/status
 * Hỗ trợ thêm phương thức PUT tương đương PATCH để tương thích tối đa với Client
 */
router.put('/accounts/:id/status', optionalAuthenticate, authorizePermission('SYSTEM_CONFIG', 'FULL'), handleUpdateAccountStatus);

/**
 * Hàm xử lý cập nhật Vai trò (đồng bộ Employee) và Quyền ghi đè riêng của tài khoản
 */
async function handleUpdateAccountPermissions(req, res, next) {
    try {
        const accountId = req.params.id;
        const updatedAccount = await authService.updateAccountRoleAndPermissions(
            accountId,
            req.body || {},
            req.user
        );

        res.json({
            success: true,
            message: `Đã cập nhật vai trò và phân quyền cho tài khoản "${updatedAccount.Username}" thành công.`,
            account: updatedAccount,
            data: updatedAccount
        });
    } catch (error) {
        next(error);
    }
}

/**
 * PATCH /api/auth/accounts/:id/permissions
 * Cập nhật vai trò và quyền ghi đè riêng cho tài khoản (Yêu cầu quyền SYSTEM_CONFIG = FULL)
 */
router.patch(
    '/accounts/:id/permissions',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    handleUpdateAccountPermissions
);

/**
 * PUT /api/auth/accounts/:id/permissions
 * Hỗ trợ thêm phương thức PUT tương đương PATCH
 */
router.put(
    '/accounts/:id/permissions',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    handleUpdateAccountPermissions
);

/**
 * Hàm xử lý đổi mật khẩu tài khoản
 */
async function handleChangeAccountPassword(req, res, next) {
    try {
        const accountId = req.params.id;
        const newPassword = req.body?.newPassword || req.body?.password || '';
        const updated = await authService.changeAccountPassword(accountId, newPassword);

        res.json({
            success: true,
            message: `Đã cập nhật mật khẩu cho tài khoản "${updated.Username}" thành công.`,
            data: updated
        });
    } catch (error) {
        next(error);
    }
}

/**
 * PATCH /api/auth/accounts/:id/password
 * Thay đổi mật khẩu tài khoản (Quản trị viên ROL001 hoặc chính chủ tài khoản)
 */
router.patch('/accounts/:id/password', optionalAuthenticate, authorizeAdminOrSelf, handleChangeAccountPassword);

/**
 * PUT /api/auth/accounts/:id/password
 * Hỗ trợ thêm phương thức PUT tương đương PATCH
 */
router.put('/accounts/:id/password', optionalAuthenticate, authorizeAdminOrSelf, handleChangeAccountPassword);

// ============================================================================
// NHÓM API GIÁM SÁT THIẾT BỊ & PHIÊN ĐĂNG NHẬP (/api/auth/sessions/*)
// ============================================================================

/**
 * GET /api/auth/sessions
 * Lấy danh sách phiên thiết bị và thống kê KPI giám sát theo thời gian thực từ PostgreSQL
 * Yêu cầu quyền SYSTEM_CONFIG = FULL
 */
router.get(
    '/sessions',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    async (req, res, next) => {
        try {
            const { status, keyword, search, onlyAlerts } = req.query || {};
            const data = await sessionService.listSessions({
                status: status || 'ACTIVE',
                keyword: keyword || search || '',
                onlyAlerts: onlyAlerts === 'true' || onlyAlerts === '1',
                currentSessionId: req.sessionId || null
            });

            res.json({
                success: true,
                summary: data.summary,
                currentSessionId: data.currentSessionId,
                total: data.sessions.length,
                sessions: data.sessions,
                data
            });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * POST /api/auth/sessions/revoke-others
 * Thu hồi toàn bộ các phiên đang hoạt động khác trên hệ thống (giữ lại phiên hiện tại)
 * Yêu cầu quyền SYSTEM_CONFIG = FULL
 */
router.post(
    '/sessions/revoke-others',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    async (req, res, next) => {
        try {
            const reason = req.body?.reason || 'Thu hồi hàng loạt bởi Quản trị viên';
            const result = await sessionService.revokeOtherSessions(
                req.sessionId || null,
                req.user?.AccountID || null,
                reason
            );

            res.json({
                success: true,
                message:
                    result.revokedCount > 0
                        ? `Đã thu hồi thành công ${result.revokedCount} phiên thiết bị khác.`
                        : 'Hiện không có phiên thiết bị nào khác đang hoạt động.',
                revokedCount: result.revokedCount,
                data: result
            });
        } catch (error) {
            next(error);
        }
    }
);

/**
 * Hàm xử lý thu hồi một phiên đăng nhập thiết bị cụ thể
 */
async function handleRevokeSession(req, res, next) {
    try {
        const sessionId = req.params.sessionId;
        const reason = req.body?.reason || 'Thu hồi bởi Quản trị viên';
        const revokedSession = await sessionService.revokeSession(
            sessionId,
            req.user?.AccountID || null,
            reason,
            req.sessionId || null
        );

        res.json({
            success: true,
            message: 'Đã thu hồi phiên thiết bị thành công.',
            session: revokedSession,
            data: revokedSession
        });
    } catch (error) {
        next(error);
    }
}

/**
 * POST /api/auth/sessions/:sessionId/revoke
 * Thu hồi một phiên thiết bị cụ thể (Yêu cầu quyền SYSTEM_CONFIG = FULL)
 */
router.post(
    '/sessions/:sessionId/revoke',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    handleRevokeSession
);

/**
 * DELETE /api/auth/sessions/:sessionId
 * Hỗ trợ thêm phương thức DELETE tương đương POST /:sessionId/revoke
 */
router.delete(
    '/sessions/:sessionId',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    handleRevokeSession
);

/**
 * POST /api/auth/accounts/:id/revoke-sessions
 * Thu hồi toàn bộ phiên đang hoạt động của một tài khoản cụ thể (Yêu cầu quyền SYSTEM_CONFIG = FULL)
 */
router.post(
    '/accounts/:id/revoke-sessions',
    optionalAuthenticate,
    authorizePermission('SYSTEM_CONFIG', 'FULL'),
    async (req, res, next) => {
        try {
            const targetAccount = await authService.getAccountById(req.params.id);
            if (!targetAccount) {
                return res.status(404).json({
                    success: false,
                    error: {
                        message: `Không tìm thấy tài khoản với mã: ${req.params.id}`,
                        statusCode: 404
                    }
                });
            }

            const isSelf =
                req.user &&
                String(req.user.AccountID || '').trim().toUpperCase() ===
                    String(targetAccount.AccountID || '').trim().toUpperCase();
            const reason = req.body?.reason || 'Thu hồi toàn bộ phiên tài khoản bởi Quản trị viên';

            const result = await sessionService.revokeSessionsByAccount(
                targetAccount.AccountID,
                req.user?.AccountID || null,
                reason,
                isSelf ? req.sessionId || null : null
            );

            res.json({
                success: true,
                message: `Đã thu hồi ${result.revokedCount} phiên hoạt động của tài khoản "${targetAccount.Username}".`,
                revokedCount: result.revokedCount,
                data: result
            });
        } catch (error) {
            next(error);
        }
    }
);

module.exports = router;
