/**
 * @file authRoutes.js
 * @description Định tuyến API Xác thực người dùng và Quản trị Tài khoản (Module Auth & Account Management)
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const express = require('express');
const router = express.Router();
const authService = require('../services/authService');
const { authenticate, optionalAuthenticate, authorizeRoles } = require('../middlewares/authMiddleware');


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

        const loginResult = await authService.login(username, password);

        res.json({
            success: true,
            message: 'Đăng nhập hệ thống thành công.',
            token: loginResult.token,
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
 * GET /api/auth/roles
 * Lấy danh sách các vai trò (Role) nội bộ trong hệ thống
 */
router.get('/roles', async (req, res, next) => {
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
 * GET /api/auth/employees
 * Lấy danh sách nhân viên nội bộ để liên kết khi tạo tài khoản
 */
router.get('/employees', async (req, res, next) => {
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
 */
router.get('/accounts', async (req, res, next) => {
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
 */
router.get('/accounts/:id', async (req, res, next) => {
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
 * Tạo mới tài khoản người dùng trong hệ thống
 */
router.post('/accounts', async (req, res, next) => {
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

        const updatedAccount = await authService.updateAccountStatus(accountId, targetStatus);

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
 * Cập nhật trạng thái tài khoản (ACTIVE, LOCKED, INACTIVE)
 */
router.patch('/accounts/:id/status', handleUpdateAccountStatus);

/**
 * PUT /api/auth/accounts/:id/status
 * Hỗ trợ thêm phương thức PUT tương đương PATCH để tương thích tối đa với Client
 */
router.put('/accounts/:id/status', handleUpdateAccountStatus);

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
 * Thay đổi mật khẩu tài khoản
 */
router.patch('/accounts/:id/password', handleChangeAccountPassword);

/**
 * PUT /api/auth/accounts/:id/password
 * Hỗ trợ thêm phương thức PUT tương đương PATCH
 */
router.put('/accounts/:id/password', handleChangeAccountPassword);

module.exports = router;
