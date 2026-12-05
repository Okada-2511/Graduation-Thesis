/**
 * @file authMiddleware.js
 * @description Middleware xác thực phiên đăng nhập (Bearer Token / x-account-id) và phân quyền theo vai trò (Role-Based Access Control)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const authService = require('../services/authService');
const sessionService = require('../services/sessionService');

/**
 * Trích xuất chuỗi Token từ header Authorization hoặc mã tài khoản từ header x-account-id
 * @param {Object} req Đối tượng Request của Express
 * @returns {Object} { token, headerAccountId }
 */
function extractCredentials(req) {
    try {
        const authHeader = req.headers['authorization'] || req.headers['Authorization'] || '';
        let token = null;

        if (authHeader && typeof authHeader === 'string') {
            if (authHeader.toLowerCase().startsWith('bearer ')) {
                token = authHeader.slice(7).trim();
            } else {
                token = authHeader.trim();
            }
        }

        const headerAccountId =
            req.headers['x-account-id'] ||
            req.headers['X-Account-Id'] ||
            req.headers['x-user-id'] ||
            req.query?.accountId ||
            null;

        return {
            token: token || null,
            headerAccountId: headerAccountId ? String(headerAccountId).trim() : null
        };
    } catch (error) {
        console.error('Lỗi khi trích xuất thông tin xác thực từ Request Header:', error.message);
        return { token: null, headerAccountId: null };
    }
}

/**
 * Middleware bắt buộc xác thực người dùng
 * Đọc token từ header `Authorization: Bearer <token>` hoặc `x-account-id`,
 * giải mã thông tin người dùng và gắn vào `req.user`
 */
async function authenticate(req, res, next) {
    try {
        const { token, headerAccountId } = extractCredentials(req);

        if (!token && !headerAccountId) {
            return res.status(401).json({
                success: false,
                error: {
                    message: 'Yêu cầu xác thực: Vui lòng cung cấp Authorization Bearer Token hoặc header x-account-id.',
                    statusCode: 401
                }
            });
        }

        let account = null;
        let activeSessionId = null;

        // 1. Giải mã từ Bearer Token nếu có
        if (token) {
            const decoded = authService.verifyToken(token);
            if (decoded && (decoded.accountId || decoded.sub || decoded.username)) {
                // Kiểm tra trạng thái phiên trong PostgreSQL nếu token có gắn SessionID (sid)
                if (decoded.sid) {
                    const sessionCheck = await sessionService.validateAndTouchSession(decoded.sid);
                    if (!sessionCheck.valid) {
                        // Tuyệt đối không fallback sang x-account-id khi phiên đã bị thu hồi hoặc hết hạn
                        return res.status(401).json({
                            success: false,
                            error: {
                                message: sessionCheck.reason || 'Phiên đăng nhập đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại.',
                                code: sessionCheck.code || 'SESSION_REVOKED',
                                statusCode: 401
                            }
                        });
                    }
                    activeSessionId = decoded.sid;
                }
                account = await authService.getAccountById(decoded.accountId || decoded.sub || decoded.username);
            } else {
                // Thử tra cứu trực tiếp nếu client gửi mã AccountID/Username trong Bearer
                account = await authService.getAccountById(token);
            }
        }

        // 2. Nếu chưa tìm thấy từ token, kiểm tra tiếp header x-account-id
        if (!account && headerAccountId) {
            account = await authService.getAccountById(headerAccountId);
        }

        if (!account) {
            return res.status(401).json({
                success: false,
                error: {
                    message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
                    statusCode: 401
                }
            });
        }

        // 3. Kiểm tra trạng thái hoạt động của tài khoản
        if (account.AccountStatus && account.AccountStatus.toUpperCase() !== 'ACTIVE') {
            return res.status(403).json({
                success: false,
                error: {
                    message: `Tài khoản "${account.Username}" đang ở trạng thái ${account.AccountStatus} và không có quyền truy cập.`,
                    statusCode: 403
                }
            });
        }

        req.user = account;
        req.sessionId = activeSessionId;
        next();
    } catch (error) {
        console.error('Lỗi trong middleware xác thực người dùng:', error.message);
        next(error);
    }
}

/**
 * Middleware xác thực linh hoạt (Optional Authentication)
 * Nếu có gửi Token hoặc x-account-id thì giải mã và kiểm tra bình thường;
 * nếu chưa gửi sẽ tự động tra cứu tài khoản ACTIVE mặc định từ bảng TaiKhoan trong PostgreSQL
 */
async function optionalAuthenticate(req, res, next) {
    try {
        const { token, headerAccountId } = extractCredentials(req);

        if (!token && !headerAccountId) {
            const defaultAccount = await authService.getDefaultActiveAccount();
            if (defaultAccount) {
                req.user = { ...defaultAccount, isDefaultDemo: true };
            }
            return next();
        }

        return await authenticate(req, res, next);
    } catch (error) {
        console.error('Lỗi trong middleware xác thực linh hoạt:', error.message);
        next(error);
    }
}

/**
 * Middleware phân quyền theo danh sách vai trò cho phép
 * @param  {...string} roles Danh sách RoleID (ví dụ: 'ROL001', 'ROL002') hoặc RoleName được phép truy cập
 * @returns {Function} Middleware kiểm tra quyền của req.user
 */
function authorizeRoles(...roles) {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    error: {
                        message: 'Chưa xác thực người dùng. Vui lòng đăng nhập trước khi thực hiện thao tác này.',
                        statusCode: 401
                    }
                });
            }

            // Nếu không giới hạn role cụ thể thì cho phép mọi user đã đăng nhập
            if (!roles || roles.length === 0) {
                return next();
            }

            const allowedSet = new Set(roles.map((r) => String(r).trim().toUpperCase()));
            const userRoleId = String(req.user.RoleID || req.user.roleId || '').trim().toUpperCase();
            const userRoleName = String(req.user.RoleName || req.user.roleName || '').trim().toUpperCase();

            // Quản trị viên (ROL001) luôn có quyền truy cập toàn hệ thống
            const isAdmin =
                userRoleId === 'ROL001' ||
                userRoleName === 'QUẢN TRỊ VIÊN' ||
                userRoleName === 'QUẢN TRỊ VIÊN HỆ THỐNG' ||
                userRoleName === 'ADMIN';
            const isAllowed = isAdmin || allowedSet.has(userRoleId) || allowedSet.has(userRoleName);

            if (!isAllowed) {
                return res.status(403).json({
                    success: false,
                    error: {
                        message: `Tài khoản "${req.user.Username}" (${req.user.RoleName}) không có quyền thực hiện thao tác này.`,
                        statusCode: 403
                    }
                });
            }

            next();
        } catch (error) {
            console.error('Lỗi trong middleware kiểm tra phân quyền authorizeRoles:', error.message);
            next(error);
        }
    };
}

/**
 * Middleware phân quyền linh hoạt theo Phân hệ (moduleKey) và Mức quyền tối thiểu (minLevel)
 * Kiểm tra dựa trên EffectivePermissions (hợp nhất từ Role.Permissions + Account.CustomPermissions)
 * @param {string} moduleKey Mã phân hệ ('DASHBOARD' | 'CLAIMS_INTAKE' | 'CLAIMS_ASSESSMENT' | 'CATALOGS' | 'SYSTEM_CONFIG')
 * @param {string} [minLevel='VIEW'] Mức quyền tối thiểu ('VIEW' | 'CREATE' | 'EXECUTE' | 'FULL')
 * @returns {Function} Middleware kiểm tra quyền của req.user
 */
function authorizePermission(moduleKey, minLevel = 'VIEW') {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    error: {
                        message: 'Chưa xác thực người dùng. Vui lòng đăng nhập trước khi thực hiện thao tác này.',
                        statusCode: 401
                    }
                });
            }

            const isAllowed = authService.hasEffectivePermission(req.user, moduleKey, minLevel);
            if (!isAllowed) {
                const modMeta = authService.PERMISSION_MODULE_MAP.get(String(moduleKey || '').toUpperCase());
                const modLabel = modMeta ? modMeta.label : moduleKey;
                return res.status(403).json({
                    success: false,
                    error: {
                        message: `Tài khoản "${req.user.Username}" (${req.user.RoleName || req.user.RoleID}) không có quyền truy cập chức năng thuộc phân hệ "${modLabel}".`,
                        statusCode: 403
                    }
                });
            }

            next();
        } catch (error) {
            console.error('Lỗi trong middleware kiểm tra phân quyền authorizePermission:', error.message);
            next(error);
        }
    };
}

// Gắn các thuộc tính vào hàm authenticate để hỗ trợ cả import trực tiếp lẫn destructuring
authenticate.authenticate = authenticate;
authenticate.authMiddleware = authenticate;
authenticate.requireAuth = authenticate;
authenticate.optionalAuthenticate = optionalAuthenticate;
authenticate.authorizeRoles = authorizeRoles;
authenticate.authorizePermission = authorizePermission;

module.exports = authenticate;
