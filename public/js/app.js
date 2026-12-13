/**
 * @file app.js
 * @description Kịch bản điều khiển giao diện người dùng (Frontend Controller & State Management)
 *              cho Hệ thống Trung gian Quản lý Bồi thường Bảo hiểm (Affina Reimbursement Portal).
 *              Quản lý trạng thái ứng dụng, điều hướng Tab, Dashboard KPI, Thẩm định hồ sơ,
 *              Pre-validation Engine, Đính kèm chứng từ SHA-256, Nộp hồ sơ mới và Quản trị Tài khoản (Account).
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

(function (window, document) {
    'use strict';

    // ============================================================================
    // 1. TRẠNG THÁI ỨNG DỤNG TRUNG TÂM (APPLICATION STATE)
    // ============================================================================
    const PAGE_SIZE = 20;

    const AppState = {
        currentUser: null,
        currentTab: 'tab-dashboard',
        currentSubTab: 'subtab-providers',
        isDemoMode: false,
        dashboard: null,
        dashboardFilter: {
            range: 'all',
            year: null
        },
        insurerChartMode: 'amount',
        charts: {
            monthly: null,
            status: null,
            insurer: null,
            claimType: null
        },
        claims: [],
        selectedClaimId: null,
        selectedClaimDetail: null,
        pendingInboundFeedback: null,
        claimHistoryList: [],
        selectedHistoryClaimId: null,
        selectedHistoryDetail: null,
        currentHistorySubTab: 'subtab-history-timeline',
        historyActorFilter: 'ALL',
        providers: [],
        insurers: [],
        policies: [],
        selectedPolicyDetail: null,
        lastPolicyTriggerEl: null,
        accounts: [],
        selectedAccountDetail: null,
        roles: [],
        employees: [],
        permissionsMatrix: null,
        permissionsMatrixDirty: false,
        deviceSessions: [],
        deviceSessionsSummary: null,
        currentSessionId: null,
        pagination: {
            claims: 1,
            claimHistory: 1,
            providers: 1,
            insurers: 1,
            policies: 1,
            accounts: 1
        }
    };

    // Cấu hình tiêu đề cho từng phân hệ điều hướng
    const TAB_META = {
        'tab-dashboard': {
            title: 'Tổng quan',
            subtitle: ''
        },
        'tab-claims': {
            title: 'Hồ sơ bồi thường',
            subtitle: ''
        },
        'tab-new-claim': {
            title: 'Nộp hồ sơ mới',
            subtitle: ''
        },
        'tab-claim-history': {
            title: 'Lịch sử xử lý hồ sơ',
            subtitle: ''
        },
        'tab-catalogs': {
            title: 'Danh mục',
            subtitle: ''
        },
        'tab-accounts': {
            title: 'Cấu hình',
            subtitle: ''
        }
    };

    // ============================================================================
    // 2. CÁC HÀM TIỆN ÍCH ĐỊNH DẠNG & HIỂN THỊ THÔNG BÁO (UI HELPERS)
    // ============================================================================

    /**
     * Chống tấn công XSS khi chèn chuỗi văn bản vào HTML
     * @param {*} value Giá trị đầu vào
     * @returns {string} Chuỗi an toàn
     */
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Định dạng số tiền sang chuẩn tiền tệ Việt Nam (VNĐ)
     * @param {number|string} amount Số tiền
     * @returns {string} Chuỗi định dạng tiền tệ (VD: 2.500.000 ₫)
     */
    function formatCurrency(amount) {
        const num = Number(amount || 0);
        if (Number.isNaN(num)) return '0 ₫';
        return `${num.toLocaleString('vi-VN')} ₫`;
    }

    /**
     * Định dạng ngày tháng sang chuẩn tiếng Việt (DD/MM/YYYY)
     * @param {string|Date} dateVal Giá trị ngày
     * @param {boolean} [includeTime=false] Có hiển thị giờ phút hay không
     * @returns {string}
     */
    function formatDate(dateVal, includeTime = false) {
        if (!dateVal) return '-';
        try {
            const d = new Date(dateVal);
            if (Number.isNaN(d.getTime())) return String(dateVal);
            if (includeTime) {
                return d.toLocaleString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
            }
            return d.toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
            });
        } catch (error) {
            return String(dateVal);
        }
    }

    /**
     * Định dạng ngày giờ đầy đủ sang chuẩn tiếng Việt (DD/MM/YYYY HH:mm)
     * @param {string|Date} dateVal Giá trị ngày giờ
     * @returns {string}
     */
    function formatDateTime(dateVal) {
        return formatDate(dateVal, true);
    }

    /**
     * Định dạng dung lượng tệp tin (Bytes -> KB/MB)
     * @param {number} bytes Kích thước tính bằng byte
     * @returns {string}
     */
    function formatFileSize(bytes) {
        const num = Number(bytes || 0);
        if (!num || Number.isNaN(num)) return '-';
        if (num < 1024) return `${num} B`;
        if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
        return `${(num / (1024 * 1024)).toFixed(2)} MB`;
    }

    /**
     * Ánh xạ thông tin hiển thị tiếng Việt và lớp badge cho mọi biến thể trạng thái hồ sơ
     * @param {string} status Trạng thái thô hoặc đã chuẩn hóa
     * @returns {{ key: string, cls: string, label: string }}
     */
    function getClaimStatusMeta(status) {
        const raw = String(status || 'Received').trim();
        const canonical = raw.toLowerCase().replace(/[\s_]+/g, '');
        const table = {
            received: { key: 'Received', cls: 'badge-received', label: 'Mới tiếp nhận' },
            pendingverification: { key: 'PendingVerification', cls: 'badge-received', label: 'Chờ kiểm tra' },
            prevalidationok: { key: 'PreValidationOk', cls: 'badge-preval-ok', label: 'Đạt tiền kiểm' },
            readytosubmit: { key: 'PreValidationOk', cls: 'badge-preval-ok', label: 'Đạt tiền kiểm' },
            needmoreinfo: { key: 'NeedMoreInfo', cls: 'badge-need-info', label: 'Cần bổ sung' },
            pendingdocs: { key: 'NeedMoreInfo', cls: 'badge-need-info', label: 'Cần bổ sung' },
            failedsubmission: { key: 'FailedSubmission', cls: 'badge-rejected', label: 'Lỗi gửi DNBH' },
            submittedtoinsurer: { key: 'SubmittedToInsurer', cls: 'badge-submitted', label: 'Đã gửi DNBH' },
            submitted: { key: 'SubmittedToInsurer', cls: 'badge-submitted', label: 'Đã gửi DNBH' },
            approved: { key: 'Approved', cls: 'badge-approved', label: 'Đã duyệt' },
            partiallyapproved: { key: 'PartiallyApproved', cls: 'badge-partial', label: 'Duyệt một phần' },
            rejected: { key: 'Rejected', cls: 'badge-rejected', label: 'Từ chối' }
        };
        return table[canonical] || { key: raw || 'Received', cls: 'badge-neutral', label: raw || 'Không xác định' };
    }

    /**
     * Tạo mã HTML huy hiệu (Badge) cho trạng thái hồ sơ bồi thường
     * @param {string} status Trạng thái hồ sơ
     * @returns {string} Chuỗi HTML của badge
     */
    function renderClaimStatusBadge(status) {
        const info = getClaimStatusMeta(status);
        return `<span class="badge ${info.cls}">${escapeHtml(info.label)}</span>`;
    }

    /**
     * Ánh xạ trạng thái lượt gửi hồ sơ sang DNBH sang nhãn tiếng Việt và lớp badge
     * @param {string} status Trạng thái lượt gửi (Sent | Acknowledged | Pending | Failed)
     * @returns {{ cls: string, label: string }}
     */
    function getSubmissionStatusMeta(status) {
        const st = String(status || '').trim().toUpperCase();
        if (st === 'ACKNOWLEDGED') return { cls: 'badge-success', label: 'Đã tiếp nhận' };
        if (st === 'SENT') return { cls: 'badge-info', label: 'Đã gửi' };
        if (st === 'PENDING') return { cls: 'badge-warning', label: 'Đang chờ gửi' };
        if (st === 'FAILED') return { cls: 'badge-danger', label: 'Gửi thất bại' };
        return { cls: 'badge-info', label: status || 'Đang chờ gửi' };
    }

    /**
     * Ánh xạ quyết định phản hồi từ DNBH sang nhãn tiếng Việt và lớp badge
     * @param {string} decision Quyết định từ DNBH (Approved | Partially approved | Rejected | Need more info)
     * @returns {{ cls: string, label: string }}
     */
    function getInsurerDecisionMeta(decision) {
        const dec = String(decision || '').trim().toUpperCase();
        if (dec.includes('REJECT')) return { cls: 'badge-danger', label: 'Từ chối' };
        if (dec.includes('PARTIAL')) return { cls: 'badge-partial', label: 'Duyệt một phần' };
        if (dec.includes('NEED') || dec.includes('INFO')) return { cls: 'badge-warning', label: 'Yêu cầu bổ sung' };
        if (dec.includes('APPROV')) return { cls: 'badge-success', label: 'Chấp thuận' };
        return { cls: 'badge-info', label: decision || '-' };
    }

    /**
     * Ánh xạ trạng thái yêu cầu bổ sung sang nhãn tiếng Việt và lớp badge
     * @param {string} status Trạng thái yêu cầu bổ sung (Open | Resolved | Expired)
     * @returns {{ cls: string, label: string }}
     */
    function getInfoRequestStatusMeta(status) {
        const st = String(status || '').trim().toUpperCase();
        if (st === 'RESOLVED') return { cls: 'badge-success', label: 'Đã bổ sung' };
        if (st === 'EXPIRED') return { cls: 'badge-danger', label: 'Quá hạn' };
        if (st === 'OPEN' || !st) return { cls: 'badge-warning', label: 'Đang chờ bổ sung' };
        return { cls: 'badge-warning', label: status };
    }

    /**
     * Tạo mã HTML huy hiệu cho trạng thái tài khoản (ACTIVE / LOCKED / INACTIVE)
     * @param {string} status Trạng thái tài khoản
     * @returns {string}
     */
    function renderAccountStatusBadge(status) {
        const st = String(status || 'ACTIVE').toUpperCase();
        if (st === 'ACTIVE') {
            return '<span class="badge badge-active">Hoạt động</span>';
        }
        if (st === 'LOCKED') {
            return '<span class="badge badge-locked">Đã khóa</span>';
        }
        return `<span class="badge badge-neutral">${escapeHtml(st)}</span>`;
    }

    /**
     * Hiển thị thông báo nổi (Toast Notification) góc dưới bên phải màn hình
     * @param {string} message Nội dung thông báo thân thiện
     * @param {'info'|'success'|'warning'|'error'} [type='info'] Loại thông báo
     */
    function showToast(message, type = 'info') {
        try {
            const container = document.getElementById('toast-container');
            if (!container) return;

            const toast = document.createElement('div');
            toast.className = `toast toast-${type}`;
            toast.textContent = message;
            container.appendChild(toast);

            window.setTimeout(() => {
                try {
                    toast.style.opacity = '0';
                    toast.style.transition = 'opacity 0.25s ease';
                    window.setTimeout(() => {
                        if (toast.parentNode) toast.parentNode.removeChild(toast);
                    }, 260);
                } catch (err) {
                    // Bỏ qua lỗi xóa phần tử DOM
                }
            }, 3800);
        } catch (error) {
            console.warn('[PortalApp] Không thể hiển thị Toast:', error.message);
        }
    }

    /**
     * Mở cửa sổ Modal theo ID
     * @param {string} modalId ID của phần tử modal
     */
    function openModal(modalId) {
        try {
            const modal = document.getElementById(modalId);
            if (modal) {
                modal.classList.remove('hidden');
            }
        } catch (error) {
            console.error(`[PortalApp] Lỗi khi mở modal ${modalId}:`, error.message);
        }
    }

    /**
     * Đóng cửa sổ Modal theo ID
     * @param {string} modalId ID của phần tử modal
     */
    function closeModal(modalId) {
        try {
            const modal = document.getElementById(modalId);
            if (modal) {
                modal.classList.add('hidden');
            }
        } catch (error) {
            console.error(`[PortalApp] Lỗi khi đóng modal ${modalId}:`, error.message);
        }
    }

    // ============================================================================
    // 3. QUẢN LÝ PHIÊN ĐĂNG NHẬP, PHÂN QUYỀN (RBAC), HEADER & ĐIỀU HƯỚNG TAB
    // ============================================================================

    /**
     * Ma trận quyền hạn dự phòng theo vai trò nội bộ (Fallback khi chưa có EffectivePermissions từ server)
     */
    const ROLE_PERMISSIONS = {
        VIEW_DASHBOARD: new Set(['ROL001', 'ROL002', 'ROL003', 'ROL004', 'ROL005']),
        VIEW_CLAIMS: new Set(['ROL001', 'ROL002', 'ROL003', 'ROL004', 'ROL005']),
        CREATE_CLAIMS: new Set(['ROL001', 'ROL002', 'ROL003', 'ROL004', 'ROL005']),
        CREATE_AND_VIEW_CLAIMS: new Set(['ROL001', 'ROL002', 'ROL003', 'ROL004', 'ROL005']),
        ASSESS_CLAIMS: new Set(['ROL001', 'ROL003', 'ROL004']),
        VIEW_CATALOGS: new Set(['ROL001', 'ROL002', 'ROL003', 'ROL004', 'ROL005']),
        MANAGE_CATALOGS: new Set(['ROL001', 'ROL002']),
        MANAGE_SYSTEM_CONFIG: new Set(['ROL001'])
    };

    /**
     * Thang điểm mức quyền tương đồng với Backend để kiểm tra linh hoạt theo phân hệ
     */
    const PERMISSION_LEVEL_RANK = {
        NONE: 0,
        VIEW: 1,
        CREATE: 2,
        EXECUTE: 2,
        FULL: 3
    };

    const PERMISSION_KEY_REQUIREMENTS = {
        VIEW_DASHBOARD: { module: 'DASHBOARD', minLevel: 'VIEW' },
        VIEW_CLAIMS: { module: 'CLAIMS_INTAKE', minLevel: 'VIEW' },
        CREATE_CLAIMS: { module: 'CLAIMS_INTAKE', minLevel: 'CREATE' },
        CREATE_AND_VIEW_CLAIMS: { module: 'CLAIMS_INTAKE', minLevel: 'CREATE' },
        ASSESS_CLAIMS: { module: 'CLAIMS_ASSESSMENT', minLevel: 'EXECUTE' },
        VIEW_CATALOGS: { module: 'CATALOGS', minLevel: 'VIEW' },
        MANAGE_CATALOGS: { module: 'CATALOGS', minLevel: 'FULL' },
        MANAGE_SYSTEM_CONFIG: { module: 'SYSTEM_CONFIG', minLevel: 'FULL' }
    };

    /**
     * Cấu hình 5 phân hệ mặc định (sử dụng khi chưa tải được danh mục từ API)
     */
    const FALLBACK_PERMISSION_MODULES = [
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

    /**
     * Lấy mã vai trò (RoleID) chuẩn hóa của tài khoản đang đăng nhập
     * @param {Object} [user] Đối tượng người dùng (mặc định lấy từ AppState hoặc PortalAPI)
     * @returns {string} Mã vai trò (VD: 'ROL001', 'ROL002', 'ROL003', 'ROL004')
     */
    function getUserRoleId(user) {
        try {
            const targetUser = user || AppState.currentUser || window.PortalAPI.getCurrentUser();
            if (!targetUser) return '';

            const rawRoleId = String(
                targetUser.RoleID ||
                targetUser.roleId ||
                targetUser.role_id ||
                (targetUser.role && (targetUser.role.RoleID || targetUser.role.roleId)) ||
                ''
            )
                .trim()
                .toUpperCase();

            if (rawRoleId) return rawRoleId;

            const rawRoleName = String(targetUser.RoleName || targetUser.roleName || '').trim().toUpperCase();
            if (rawRoleName.includes('QUẢN TRỊ')) return 'ROL001';
            if (rawRoleName.includes('DANH MỤC')) return 'ROL002';
            if (rawRoleName.includes('CAO CẤP')) return 'ROL004';
            if (rawRoleName.includes('THẨM ĐỊNH')) return 'ROL003';

            return 'ROL003';
        } catch (error) {
            console.warn('[PortalApp] Lỗi khi xác định RoleID người dùng:', error.message);
            return 'ROL003';
        }
    }

    /**
     * Kiểm tra người dùng hiện tại có quyền thực hiện chức năng hay không
     * Ưu tiên kiểm tra theo EffectivePermissions động từ PostgreSQL (Role.Permissions + Account.CustomPermissions)
     * @param {string} permissionKey Khóa quyền hạn trong PERMISSION_KEY_REQUIREMENTS / ROLE_PERMISSIONS
     * @param {Object} [user] Đối tượng tài khoản cần kiểm tra
     * @returns {boolean}
     */
    function hasPermission(permissionKey, user) {
        try {
            const targetUser = user || AppState.currentUser || window.PortalAPI.getCurrentUser();
            if (!targetUser) return false;

            const effective = targetUser.EffectivePermissions || targetUser.effectivePermissions;
            const req = PERMISSION_KEY_REQUIREMENTS[permissionKey];
            if (effective && typeof effective === 'object' && req) {
                const currentLevel = String(effective[req.module] || 'NONE').trim().toUpperCase();
                const currentRank = PERMISSION_LEVEL_RANK[currentLevel] ?? 0;
                const requiredRank = PERMISSION_LEVEL_RANK[req.minLevel] ?? 1;
                return currentRank >= requiredRank;
            }

            const roleId = getUserRoleId(targetUser);
            if (!roleId) return false;
            if (roleId === 'ROL001') return true; // Quản trị viên có toàn quyền
            const allowedRoles = ROLE_PERMISSIONS[permissionKey];
            return allowedRoles ? allowedRoles.has(roleId) : false;
        } catch (error) {
            console.warn(`[PortalApp] Lỗi khi kiểm tra quyền ${permissionKey}:`, error.message);
            return false;
        }
    }

    /**
     * Kiểm tra xem người dùng hiện tại có được phép mở một Tab điều hướng hay không
     * @param {string} tabId Mã tab ('tab-dashboard', 'tab-claims', 'tab-new-claim', 'tab-catalogs', 'tab-accounts')
     * @param {Object} [user] Đối tượng tài khoản
     * @returns {boolean}
     */
    function canAccessTab(tabId, user) {
        if (tabId === 'tab-dashboard') return hasPermission('VIEW_DASHBOARD', user);
        if (tabId === 'tab-claims' || tabId === 'tab-claim-history') {
            return hasPermission('VIEW_CLAIMS', user);
        }
        if (tabId === 'tab-new-claim') {
            return hasPermission('CREATE_CLAIMS', user);
        }
        if (tabId === 'tab-catalogs') return hasPermission('VIEW_CATALOGS', user);
        if (tabId === 'tab-accounts') return hasPermission('MANAGE_SYSTEM_CONFIG', user);
        return true;
    }

    /**
     * Áp dụng phân quyền giao diện (Ẩn hoàn toàn các Tab trên Sidebar và các nút chức năng không có quyền)
     * @param {Object} [user] Đối tượng tài khoản đang đăng nhập
     */
    function applyRolePermissionsUI(user) {
        try {
            const targetUser = user || AppState.currentUser || window.PortalAPI.getCurrentUser();
            if (!targetUser) return;

            const canDashboard = hasPermission('VIEW_DASHBOARD', targetUser);
            const canConfig = hasPermission('MANAGE_SYSTEM_CONFIG', targetUser);
            const canAssess = hasPermission('ASSESS_CLAIMS', targetUser);
            const canViewClaims = hasPermission('VIEW_CLAIMS', targetUser);
            const canCreateClaim = hasPermission('CREATE_CLAIMS', targetUser);
            const canViewCatalogs = hasPermission('VIEW_CATALOGS', targetUser);
            const canManageCatalogs = hasPermission('MANAGE_CATALOGS', targetUser);

            // Ẩn / Hiện các nút Thêm mới, Chỉnh sửa, Import danh mục theo quyền CATALOGS = FULL
            document.querySelectorAll('.catalog-manage-only').forEach((el) => {
                el.classList.toggle('hidden', !canManageCatalogs);
            });

            // 1. Ẩn / Hiện các Tab trên Sidebar theo quyền truy cập
            const navDashboardBtn = document.getElementById('nav-tab-dashboard');
            if (navDashboardBtn) {
                navDashboardBtn.classList.toggle('hidden', !canDashboard);
            }

            const navAccountsBtn = document.getElementById('nav-tab-accounts');
            if (navAccountsBtn) {
                navAccountsBtn.classList.toggle('hidden', !canConfig);
            }

            const navCatalogsBtn = document.getElementById('nav-tab-catalogs');
            if (navCatalogsBtn) {
                navCatalogsBtn.classList.toggle('hidden', !canViewCatalogs);
            }

            const navClaimsBtn = document.getElementById('nav-tab-claims');
            if (navClaimsBtn) {
                navClaimsBtn.classList.toggle('hidden', !canViewClaims);
            }

            const navNewClaimBtn = document.getElementById('nav-tab-new-claim');
            if (navNewClaimBtn) {
                navNewClaimBtn.classList.toggle('hidden', !canCreateClaim);
            }

            const navClaimHistoryBtn = document.getElementById('nav-tab-claim-history');
            if (navClaimHistoryBtn) {
                navClaimHistoryBtn.classList.toggle('hidden', !canViewClaims);
            }

            // Ẩn / Hiện các nút chuyển nhanh sang Nộp hồ sơ mới & Xem tất cả hồ sơ
            document.querySelectorAll('[data-goto-tab="tab-new-claim"]').forEach((btn) => {
                btn.classList.toggle('hidden', !canCreateClaim);
            });
            document.querySelectorAll('[data-goto-tab="tab-claims"]').forEach((btn) => {
                btn.classList.toggle('hidden', !canViewClaims);
            });

            // 2. Ẩn / Hiện các nút chức năng Thẩm định sơ bộ & Kiểm tra chứng từ (khi vai trò là ROL002 - Nhân viên danh mục)
            const prevalBtn = document.getElementById('btn-run-prevalidation');
            const submitInsurerBtn = document.getElementById('btn-submit-to-insurer');
            const topbarConfirmBtn = document.getElementById('btn-topbar-confirm-insurer');
            const openDecisionBtn = document.getElementById('btn-open-insurer-decision-dialog');
            const uploadDocForm = document.getElementById('claim-document-upload-form');
            const uploadDocPanelBody = uploadDocForm ? uploadDocForm.closest('.panel-body') : null;

            // Tiền kiểm & Xác nhận kết quả DNBH còn phụ thuộc trạng thái hồ sơ (renderClaimInsurerFeedback quyết định hiện);
            // ở đây chỉ ẩn khi tài khoản không có quyền thẩm định
            if (prevalBtn && !canAssess) prevalBtn.classList.add('hidden');
            if (submitInsurerBtn) submitInsurerBtn.classList.toggle('hidden', !canAssess);
            if (topbarConfirmBtn && !canAssess) topbarConfirmBtn.classList.add('hidden');
            if (openDecisionBtn && !canAssess) openDecisionBtn.classList.add('hidden');
            if (uploadDocPanelBody) {
                uploadDocPanelBody.classList.toggle('hidden', !canAssess);
            } else if (uploadDocForm) {
                uploadDocForm.classList.toggle('hidden', !canAssess);
            }

            // 3. Ẩn / Hiện các nút Quản trị tài khoản trong tab Cấu hình nếu không phải Admin
            const openCreateAccBtn = document.getElementById('btn-open-create-account');
            const detailToggleStatusBtn = document.getElementById('btn-detail-toggle-account-status');
            const backFromAccDetailBtn = document.getElementById('btn-back-from-account-detail');
            const configSubtabBar = document.querySelector('#tab-accounts .subtab-bar');

            if (openCreateAccBtn) openCreateAccBtn.classList.toggle('hidden', !canConfig);
            if (detailToggleStatusBtn) detailToggleStatusBtn.classList.toggle('hidden', !canConfig);
            if (backFromAccDetailBtn) backFromAccDetailBtn.classList.toggle('hidden', !canConfig);
            if (configSubtabBar) configSubtabBar.classList.toggle('hidden', !canConfig);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi áp dụng phân quyền giao diện:', error.message);
        }
    }

    /**
     * Cập nhật giao diện Header hiển thị thông tin người dùng hiện tại
     * @param {Object} user Đối tượng tài khoản đang đăng nhập
     */
    function updateHeaderUserUI(user) {
        try {
            if (!user) return;
            AppState.currentUser = user;

            const nameEl = document.getElementById('current-user-name');
            const roleEl = document.getElementById('current-user-role');
            const avatarEl = document.getElementById('current-user-avatar');
            const switcherEl = document.getElementById('quick-account-switcher');

            const fullName = user.FullName || user.Username || 'Người dùng';
            const roleName = user.RoleName || 'Nhân viên';
            const roleId = user.RoleID || 'ROL003';
            const username = user.Username || 'admin';

            if (nameEl) nameEl.textContent = fullName;
            if (roleEl) roleEl.textContent = roleName;

            if (avatarEl) {
                const parts = String(fullName).trim().split(/\s+/);
                const initials =
                    parts.length >= 2
                        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
                        : String(username).slice(0, 2).toUpperCase();
                avatarEl.textContent = initials;
            }

            if (switcherEl && username) {
                const hasOpt = Array.from(switcherEl.options).some((opt) => opt.value === username);
                if (hasOpt) {
                    switcherEl.value = username;
                }
            }

            // Đồng bộ ẩn/hiện các Tab và nút chức năng theo vai trò người dùng
            applyRolePermissionsUI(user);
        } catch (error) {
            console.error('[PortalApp] Lỗi cập nhật thông tin người dùng trên Header:', error.message);
        }
    }

    /**
     * Kiểm tra kết nối Server / PostgreSQL và cập nhật huy hiệu trạng thái trên Header
     */
    async function checkAndRenderServerStatus() {
        try {
            const badge = document.getElementById('db-status-badge');
            const textEl = document.getElementById('db-status-text');
            const health = await window.PortalAPI.checkHealth();

            AppState.isDemoMode = Boolean(health.isDemoMode);

            if (!badge || !textEl) return;
            badge.classList.remove('status-checking', 'status-online', 'status-demo', 'status-warning');

            if (health.database && health.database.connected) {
                badge.classList.add('status-online');
                textEl.textContent = 'PostgreSQL: Đã kết nối';
            } else {
                badge.classList.add('status-demo');
                textEl.textContent = 'Chế độ Demo (In-Memory)';
            }
        } catch (error) {
            console.warn('[PortalApp] Lỗi kiểm tra trạng thái máy chủ:', error.message);
        }
    }

    /**
     * Chuyển đổi giữa 5 phân hệ nghiệp vụ chính (Tab Navigation)
     * @param {string} tabId Mã tab cần chuyển tới (VD: 'tab-dashboard', 'tab-claims', ...)
     * @param {Object} [options={}] Tùy chọn ({ allowSelfProfile: boolean })
     */
    async function switchTab(tabId, options = {}) {
        try {
            if (!tabId) return;

            // Kiểm tra quyền truy cập phân hệ trước khi chuyển tab
            if (!options.allowSelfProfile && !canAccessTab(tabId)) {
                const currentUser = AppState.currentUser || window.PortalAPI.getCurrentUser();
                const roleLabel = currentUser?.RoleName || getUserRoleId(currentUser) || 'Hiện tại';
                showToast(
                    `Từ chối truy cập: Vai trò "${roleLabel}" không có quyền truy cập phân hệ này.`,
                    'error'
                );
                if (tabId !== 'tab-dashboard') {
                    return await switchTab('tab-dashboard');
                }
                return;
            }

            AppState.currentTab = tabId;

            // Cập nhật trạng thái active cho nút điều hướng trên Sidebar
            const navButtons = document.querySelectorAll('.nav-item[data-tab]');
            navButtons.forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
            });

            // Hiển thị vùng nội dung của tab tương ứng
            const panes = document.querySelectorAll('.tab-pane');
            panes.forEach((pane) => {
                pane.classList.toggle('active', pane.id === tabId);
            });

            // Cập nhật tiêu đề trên Header
            const meta = TAB_META[tabId];
            if (meta) {
                const titleEl = document.getElementById('current-page-title');
                const subEl = document.getElementById('current-page-subtitle');
                if (titleEl) {
                    titleEl.textContent =
                        options.allowSelfProfile && !hasPermission('MANAGE_SYSTEM_CONFIG')
                            ? 'Thông tin tài khoản cá nhân'
                            : meta.title;
                }
                if (subEl) subEl.textContent = meta.subtitle;
            }

            // Đóng sidebar trên thiết bị di động nếu đang mở
            const sidebar = document.getElementById('app-sidebar');
            if (sidebar) sidebar.classList.remove('open');

            // Tải dữ liệu tươi mới cho phân hệ vừa chọn
            if (tabId === 'tab-dashboard') {
                await loadDashboard();
            } else if (tabId === 'tab-claims') {
                showClaimsListView();
                await loadClaimsList();
            } else if (tabId === 'tab-new-claim') {
                await prepareNewClaimForm();
            } else if (tabId === 'tab-claim-history') {
                showClaimHistoryListView();
                await loadClaimHistoryList();
            } else if (tabId === 'tab-catalogs') {
                showPoliciesListView();
                await loadAllCatalogs();
            } else if (tabId === 'tab-accounts') {
                switchConfigSubTab('subtab-config-accounts');
                if (hasPermission('MANAGE_SYSTEM_CONFIG')) {
                    showAccountsListView();
                    await Promise.all([
                        loadAccountsList(),
                        loadPermissionsMatrix(),
                        loadDeviceSessions()
                    ]);
                }
            }
        } catch (error) {
            console.error(`[PortalApp] Lỗi khi chuyển sang phân hệ ${tabId}:`, error.message);
            showToast(`Không thể tải phân hệ: ${error.message}`, 'error');
        }
    }

    /**
     * Chuyển đổi giữa các Sub-tab trong phân hệ Danh mục Hệ thống
     * @param {string} subTabId Mã sub-tab ('subtab-providers' | 'subtab-insurers' | 'subtab-policies')
     */
    function switchCatalogSubTab(subTabId) {
        try {
            AppState.currentSubTab = subTabId;
            document.querySelectorAll('#tab-catalogs .subtab-btn[data-subtab]').forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-subtab') === subTabId);
            });
            document.querySelectorAll('#tab-catalogs .subtab-pane').forEach((pane) => {
                pane.classList.toggle('active', pane.id === subTabId);
            });
            if (subTabId === 'subtab-policies') {
                showPoliciesListView();
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi chuyển sub-tab danh mục:', error.message);
        }
    }

    /**
     * Chuyển đổi giữa các Sub-tab trong phân hệ Cấu hình Hệ thống
     * @param {string} subTabId Mã sub-tab ('subtab-config-accounts' | 'subtab-config-permissions' | 'subtab-config-devices')
     */
    function switchConfigSubTab(subTabId) {
        try {
            document.querySelectorAll('#tab-accounts .subtab-btn[data-config-subtab]').forEach((btn) => {
                const isActive = btn.getAttribute('data-config-subtab') === subTabId;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            document.querySelectorAll('#tab-accounts .subtab-pane').forEach((pane) => {
                pane.classList.toggle('active', pane.id === subTabId);
            });
        } catch (error) {
            console.error('[PortalApp] Lỗi chuyển sub-tab cấu hình:', error.message);
        }
    }

    // ============================================================================
    // 4. PHÂN HỆ 1: TỔNG QUAN DASHBOARD KPI & BIỂU ĐỒ
    // ============================================================================

    const CLAIM_TYPE_LABELS = {
        OUTPATIENT: 'Ngoại trú',
        INPATIENT: 'Nội trú',
        DENTAL: 'Nha khoa',
        ACCIDENT: 'Tai nạn',
        MATERNITY: 'Thai sản',
        CRITICAL_ILLNESS: 'Bệnh hiểm nghèo',
        OTHER: 'Khác'
    };

    const DASHBOARD_STATUS_META = [
        { key: 'Approved', filterValue: 'Approved', label: 'Đã duyệt toàn bộ', color: '#16a34a' },
        { key: 'PartiallyApproved', filterValue: 'PartiallyApproved', label: 'Duyệt một phần', color: '#0ea5e9' },
        { key: 'SubmittedToInsurer', filterValue: 'SubmittedToInsurer', label: 'Đã gửi DNBH', color: '#7c3aed' },
        { key: 'NeedMoreInfo', filterValue: 'NeedMoreInfo', label: 'Cần bổ sung', color: '#d97706' },
        { key: 'PendingVerification', filterValue: 'PendingVerification', label: 'Chờ kiểm tra', color: '#2563eb' },
        { key: 'Received', filterValue: 'Received', label: 'Mới tiếp nhận', color: '#06b6d4' },
        { key: 'PreValidationOk', filterValue: 'PreValidationOk', label: 'Đạt tiền kiểm', color: '#0d9488' },
        { key: 'FailedSubmission', filterValue: 'FailedSubmission', label: 'Lỗi gửi DNBH', color: '#f97316' },
        { key: 'Rejected', filterValue: 'Rejected', label: 'Từ chối', color: '#dc2626' }
    ];

    /**
     * Định dạng tiền tệ rút gọn cho nhãn trục biểu đồ (VD: 125 Tr, 1,4 Tỷ)
     * @param {number} value Giá trị tiền VNĐ
     * @returns {string}
     */
    function formatCompactVnd(value) {
        const num = Number(value || 0);
        if (!Number.isFinite(num) || num === 0) return '0';
        const abs = Math.abs(num);
        if (abs >= 1_000_000_000) {
            return `${(num / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1).replace('.', ',')} Tỷ`;
        }
        if (abs >= 1_000_000) {
            return `${(num / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1).replace('.', ',')} Tr`;
        }
        if (abs >= 1_000) {
            return `${Math.round(num / 1_000)} N`;
        }
        return num.toLocaleString('vi-VN');
    }

    /**
     * Định dạng mã tháng 'YYYY-MM' thành 'Thg MM/YYYY'
     * @param {string} monthKey Chuỗi YYYY-MM
     * @returns {string}
     */
    function formatMonthLabel(monthKey) {
        const parts = String(monthKey || '').split('-');
        if (parts.length !== 2) return String(monthKey || '');
        return `Thg ${parts[1]}/${parts[0]}`;
    }

    /**
     * Đọc các token màu từ CSS hiện hành để biểu đồ tự đồng bộ Light / Dark mode
     * @returns {{ textMain: string, textMuted: string, gridColor: string, surfaceBg: string, borderColor: string, fontFamily: string }}
     */
    function getChartThemeTokens() {
        const styles = window.getComputedStyle(document.documentElement);
        const readVar = (name, fallback) => (styles.getPropertyValue(name) || '').trim() || fallback;
        const borderColor = readVar('--border-color', '#e2e8f0');
        return {
            textMain: readVar('--text-main', '#0f172a'),
            textMuted: readVar('--text-muted', '#475569'),
            gridColor: borderColor,
            surfaceBg: readVar('--bg-surface', '#ffffff'),
            borderColor,
            fontFamily: readVar('--font-sans', "'Be Vietnam Pro', sans-serif")
        };
    }

    /**
     * Hủy instance Chart.js cũ theo khóa để tránh chồng canvas và rò rỉ bộ nhớ
     * @param {string} key Khóa biểu đồ trong AppState.charts
     */
    function destroyDashboardChart(key) {
        try {
            if (AppState.charts && AppState.charts[key]) {
                AppState.charts[key].destroy();
                AppState.charts[key] = null;
            }
        } catch (err) {
            console.warn(`[PortalApp] Không thể hủy biểu đồ ${key}:`, err.message);
        }
    }

    /**
     * Đồng bộ danh sách các năm phát sinh hồ sơ vào bộ lọc thời gian Dashboard
     * @param {Array<number>} availableYears Danh sách năm từ PostgreSQL
     */
    function syncDashboardYearOptions(availableYears) {
        const selectEl = document.getElementById('dashboard-filter-range');
        if (!selectEl) return;

        const currentVal = selectEl.value || 'all';
        // Xóa các option năm cũ trước khi gắn lại danh sách mới
        selectEl.querySelectorAll('option[data-dynamic-year="true"]').forEach((opt) => opt.remove());

        const years = Array.isArray(availableYears) ? availableYears : [];
        years.forEach((yr) => {
            const opt = document.createElement('option');
            opt.value = `year:${yr}`;
            opt.textContent = `Năm ${yr}`;
            opt.setAttribute('data-dynamic-year', 'true');
            selectEl.appendChild(opt);
        });

        const hasCurrent = Array.from(selectEl.options).some((o) => o.value === currentVal);
        selectEl.value = hasCurrent ? currentVal : 'all';
    }

    /**
     * Chuyển nhanh sang tab Hồ sơ bồi thường và lọc theo trạng thái được chọn từ biểu đồ
     * @param {string} filterValue Giá trị bộ lọc trạng thái
     */
    function navigateToClaimsByStatus(filterValue) {
        try {
            const statusSelect = document.getElementById('filter-claim-status');
            if (statusSelect && filterValue) {
                const hasOpt = Array.from(statusSelect.options).some((o) => o.value === filterValue);
                if (hasOpt) {
                    statusSelect.value = filterValue;
                } else {
                    statusSelect.value = 'ALL';
                }
            }
            const kwInput = document.getElementById('filter-claim-search');
            if (kwInput) kwInput.value = '';
            switchMainTab('tab-claims');
        } catch (err) {
            console.error('[PortalApp] Lỗi điều hướng lọc trạng thái hồ sơ:', err.message);
        }
    }

    /**
     * Tải và hiển thị dữ liệu Dashboard KPI, hồ sơ mới nhất và 4 biểu đồ thống kê
     */
    async function loadDashboard() {
        try {
            const res = await window.PortalAPI.getDashboard(AppState.dashboardFilter);
            const data = res.data || {};
            AppState.dashboard = data;

            syncDashboardYearOptions(data.availableYears || []);

            const summary = data.summary || {};
            const byStatus = data.byStatus || {};

            // 1. Cập nhật 4 thẻ KPI đã chuẩn hóa
            const totalClaims = Number(summary.totalClaims ?? data.totalClaims ?? 0);
            const totalReqAmt = Number(summary.totalRequestedAmount ?? data.totalRequestedAmount ?? 0);
            const inProgress = Number(
                summary.inProgressCount ??
                    ((byStatus.Received || 0) +
                        (byStatus.PendingVerification || 0) +
                        (byStatus.PreValidationOk || 0) +
                        (byStatus.SubmittedToInsurer || 0) +
                        (byStatus.FailedSubmission || 0))
            );
            const internalCount = Number(
                summary.internalProcessingCount ??
                    ((byStatus.Received || 0) +
                        (byStatus.PendingVerification || 0) +
                        (byStatus.PreValidationOk || 0))
            );
            const submittedCount = Number(summary.submittedToInsurerCount ?? byStatus.SubmittedToInsurer ?? 0);
            const failedCount = Number(summary.failedSubmissionCount ?? byStatus.FailedSubmission ?? 0);

            const needInfo = Number(summary.needMoreInfoCount ?? byStatus.NeedMoreInfo ?? 0);
            const fullApproved = Number(summary.fullApprovedCount ?? byStatus.Approved ?? 0);
            const partialApproved = Number(summary.partiallyApprovedCount ?? byStatus.PartiallyApproved ?? 0);
            const approvedTotal = Number(summary.approvedCount ?? (fullApproved + partialApproved));
            const approvedAmt = Number(summary.totalApprovedAmount ?? data.totalApprovedAmount ?? 0);

            const elTotalClaims = document.getElementById('kpi-total-claims');
            const elTotalAmt = document.getElementById('kpi-total-amount');
            const elInProgress = document.getElementById('kpi-in-progress');
            const elInProgressBreakdown = document.getElementById('kpi-in-progress-breakdown');
            const elNeedInfo = document.getElementById('kpi-need-more-info');
            const elApproved = document.getElementById('kpi-approved');
            const elApprovedAmt = document.getElementById('kpi-approved-amount');
            const elApprovedFooter = document.getElementById('kpi-approved-footer');

            if (elTotalClaims) elTotalClaims.textContent = totalClaims.toLocaleString('vi-VN');
            if (elTotalAmt) elTotalAmt.textContent = formatCurrency(totalReqAmt);
            if (elInProgress) elInProgress.textContent = inProgress.toLocaleString('vi-VN');
            if (elInProgressBreakdown) {
                const parts = [`${internalCount} nội bộ`, `${submittedCount} chờ DNBH`];
                if (failedCount > 0) parts.push(`${failedCount} lỗi gửi`);
                elInProgressBreakdown.textContent = parts.join(' · ');
            }
            if (elNeedInfo) elNeedInfo.textContent = needInfo.toLocaleString('vi-VN');
            if (elApproved) elApproved.textContent = approvedTotal.toLocaleString('vi-VN');
            if (elApprovedAmt) elApprovedAmt.textContent = formatCurrency(approvedAmt);
            if (elApprovedFooter) {
                elApprovedFooter.title = `${fullApproved} duyệt toàn bộ · ${partialApproved} duyệt một phần`;
            }

            // 2. Render Bảng hồ sơ bồi thường mới nhất (Hàng 2)
            renderDashboardRecentClaims(data.recentClaims || []);

            // 3. Render 4 Biểu đồ thống kê trực quan (Hàng 3+)
            renderAllDashboardCharts(data);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải Dashboard:', error.message);
            showToast('Không thể tải dữ liệu tổng quan Dashboard.', 'error');
        }
    }

    /**
     * Vẽ lại toàn bộ 4 biểu đồ thống kê trên Dashboard từ dữ liệu đã tải
     * @param {Object|null} data Dữ liệu Dashboard
     */
    function renderAllDashboardCharts(data) {
        if (!data) return;
        const totalClaims = Number(data.summary?.totalClaims ?? data.totalClaims ?? 0);
        renderMonthlyClaimsChart(data.monthlyStats || []);
        renderStatusDoughnutChart(data.byStatus || {}, totalClaims);
        renderInsurerBarChart(data.byInsurer || []);
        renderClaimTypeChart(data.byClaimType || []);
    }

    /**
     * Biểu đồ 1: Xu hướng hồ sơ (Cột) & Chi phí bồi thường yêu cầu / đã duyệt (Đường) theo tháng
     * @param {Array<Object>} monthlyStats Thống kê theo tháng
     */
    function renderMonthlyClaimsChart(monthlyStats) {
        const canvas = document.getElementById('chart-claims-monthly');
        const emptyEl = document.getElementById('chart-monthly-empty');
        if (!canvas || typeof window.Chart === 'undefined') return;

        destroyDashboardChart('monthly');

        const rows = Array.isArray(monthlyStats) ? monthlyStats : [];
        if (rows.length === 0) {
            if (emptyEl) emptyEl.classList.remove('hidden');
            return;
        }
        if (emptyEl) emptyEl.classList.add('hidden');

        const theme = getChartThemeTokens();
        const labels = rows.map((r) => formatMonthLabel(r.month));
        const claimCounts = rows.map((r) => Number(r.totalClaims || 0));
        const requestedAmounts = rows.map((r) => Number(r.totalRequestedAmount || 0));
        const approvedAmounts = rows.map((r) => Number(r.totalApprovedAmount || 0));

        AppState.charts.monthly = new window.Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        type: 'bar',
                        label: 'Số hồ sơ',
                        data: claimCounts,
                        yAxisID: 'yCount',
                        backgroundColor: 'rgba(37, 99, 235, 0.78)',
                        hoverBackgroundColor: 'rgba(29, 78, 216, 0.92)',
                        borderRadius: 6,
                        maxBarThickness: 42,
                        order: 3
                    },
                    {
                        type: 'line',
                        label: 'Tiền yêu cầu',
                        data: requestedAmounts,
                        yAxisID: 'yAmount',
                        borderColor: '#d97706',
                        backgroundColor: 'rgba(217, 119, 6, 0.14)',
                        borderWidth: 2.5,
                        pointRadius: 4,
                        pointHoverRadius: 6,
                        tension: 0.3,
                        fill: false,
                        order: 2
                    },
                    {
                        type: 'line',
                        label: 'Tiền đã duyệt',
                        data: approvedAmounts,
                        yAxisID: 'yAmount',
                        borderColor: '#16a34a',
                        backgroundColor: 'rgba(22, 163, 74, 0.14)',
                        borderWidth: 2.5,
                        pointRadius: 4,
                        pointHoverRadius: 6,
                        tension: 0.3,
                        fill: false,
                        order: 1
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: {
                            color: theme.textMuted,
                            usePointStyle: true,
                            boxWidth: 8,
                            padding: 14,
                            font: { family: theme.fontFamily, size: 12, weight: '500' }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label(ctx) {
                                const val = Number(ctx.parsed.y || 0);
                                if (ctx.dataset.yAxisID === 'yCount') {
                                    return ` ${ctx.dataset.label}: ${val.toLocaleString('vi-VN')} hồ sơ`;
                                }
                                return ` ${ctx.dataset.label}: ${formatCurrency(val)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: theme.textMuted, font: { family: theme.fontFamily, size: 12 } }
                    },
                    yCount: {
                        type: 'linear',
                        position: 'left',
                        beginAtZero: true,
                        grid: { color: theme.gridColor },
                        ticks: {
                            precision: 0,
                            color: theme.textMuted,
                            font: { family: theme.fontFamily, size: 11 }
                        },
                        title: {
                            display: true,
                            text: 'Số hồ sơ',
                            color: theme.textMuted,
                            font: { family: theme.fontFamily, size: 11, weight: '600' }
                        }
                    },
                    yAmount: {
                        type: 'linear',
                        position: 'right',
                        beginAtZero: true,
                        grid: { drawOnChartArea: false },
                        ticks: {
                            color: theme.textMuted,
                            font: { family: theme.fontFamily, size: 11 },
                            callback: (val) => formatCompactVnd(val)
                        },
                        title: {
                            display: true,
                            text: 'Số tiền (VNĐ)',
                            color: theme.textMuted,
                            font: { family: theme.fontFamily, size: 11, weight: '600' }
                        }
                    }
                }
            }
        });
    }

    /**
     * Biểu đồ 2: Phân bổ hồ sơ theo trạng thái (Doughnut Chart + Chú giải tương tác)
     * @param {Object} byStatus Số lượng hồ sơ theo từng trạng thái
     * @param {number} total Tổng số hồ sơ
     */
    function renderStatusDoughnutChart(byStatus, total) {
        const canvas = document.getElementById('chart-claims-status');
        const legendEl = document.getElementById('chart-status-legend');
        const centerTotalEl = document.getElementById('chart-status-center-total');
        const emptyEl = document.getElementById('chart-status-empty');
        if (!canvas || typeof window.Chart === 'undefined') return;

        destroyDashboardChart('status');

        if (centerTotalEl) centerTotalEl.textContent = Number(total || 0).toLocaleString('vi-VN');

        const activeItems = DASHBOARD_STATUS_META.map((meta) => ({
            ...meta,
            count: Number(byStatus[meta.key] || 0)
        })).filter((item) => item.count > 0);

        if (activeItems.length === 0) {
            if (emptyEl) emptyEl.classList.remove('hidden');
            if (legendEl) legendEl.innerHTML = '<li class="text-muted" style="font-size: 13px;">Chưa có dữ liệu trạng thái.</li>';
            return;
        }
        if (emptyEl) emptyEl.classList.add('hidden');

        const safeTotal = total > 0 ? total : activeItems.reduce((sum, i) => sum + i.count, 0) || 1;
        const theme = getChartThemeTokens();

        AppState.charts.status = new window.Chart(canvas.getContext('2d'), {
            type: 'doughnut',
            data: {
                labels: activeItems.map((i) => i.label),
                datasets: [
                    {
                        data: activeItems.map((i) => i.count),
                        backgroundColor: activeItems.map((i) => i.color),
                        borderColor: theme.surfaceBg,
                        borderWidth: 2,
                        hoverOffset: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '68%',
                onClick(_evt, elements) {
                    if (elements && elements.length > 0) {
                        const idx = elements[0].index;
                        const picked = activeItems[idx];
                        if (picked) navigateToClaimsByStatus(picked.filterValue);
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label(ctx) {
                                const val = Number(ctx.parsed || 0);
                                const pct = Math.round((val / safeTotal) * 100);
                                return ` ${ctx.label}: ${val} hồ sơ (${pct}%)`;
                            }
                        }
                    }
                }
            }
        });

        if (legendEl) {
            legendEl.innerHTML = activeItems
                .map((item) => {
                    const pct = Math.round((item.count / safeTotal) * 100);
                    return `
                        <li class="status-legend-item" data-status-filter="${escapeHtml(item.filterValue)}" title="Nhấn để xem danh sách hồ sơ ở trạng thái ${escapeHtml(item.label)}">
                            <span class="status-legend-left">
                                <span class="status-legend-dot" style="background: ${item.color};"></span>
                                <span class="status-legend-name">${escapeHtml(item.label)}</span>
                            </span>
                            <span class="status-legend-meta">
                                <span class="status-legend-count">${item.count}</span>
                                <span class="status-legend-pct">${pct}%</span>
                            </span>
                        </li>
                    `;
                })
                .join('');

            legendEl.querySelectorAll('.status-legend-item').forEach((li) => {
                li.addEventListener('click', () => {
                    const filterVal = li.getAttribute('data-status-filter');
                    if (filterVal) navigateToClaimsByStatus(filterVal);
                });
            });
        }
    }

    /**
     * Biểu đồ 3: Bồi thường theo Doanh nghiệp Bảo hiểm (Top 8 phát sinh cao nhất)
     * Hỗ trợ chuyển chế độ xem giữa 'amount' (Tiền yêu cầu vs Đã duyệt) và 'count' (Số lượng hồ sơ)
     * @param {Array<Object>} insurersList Danh sách thống kê theo DNBH
     */
    function renderInsurerBarChart(insurersList) {
        const canvas = document.getElementById('chart-claims-insurer');
        const emptyEl = document.getElementById('chart-insurer-empty');
        if (!canvas || typeof window.Chart === 'undefined') return;

        destroyDashboardChart('insurer');

        const activeInsurers = (Array.isArray(insurersList) ? insurersList : []).filter(
            (ins) => Number(ins.totalClaims ?? ins.claimCount ?? 0) > 0
        );

        if (activeInsurers.length === 0) {
            if (emptyEl) emptyEl.classList.remove('hidden');
            return;
        }
        if (emptyEl) emptyEl.classList.add('hidden');

        const mode = AppState.insurerChartMode === 'count' ? 'count' : 'amount';
        const sorted = [...activeInsurers]
            .sort((a, b) => {
                if (mode === 'count') {
                    return (
                        Number(b.totalClaims || 0) - Number(a.totalClaims || 0) ||
                        Number(b.totalRequestedAmount || 0) - Number(a.totalRequestedAmount || 0)
                    );
                }
                return (
                    Number(b.totalRequestedAmount || 0) - Number(a.totalRequestedAmount || 0) ||
                    Number(b.totalClaims || 0) - Number(a.totalClaims || 0)
                );
            })
            .slice(0, 8);

        const theme = getChartThemeTokens();
        const labels = sorted.map((ins) => ins.InsurerCode || ins.InsurerName || 'DNBH');

        const datasets =
            mode === 'count'
                ? [
                      {
                          label: 'Đã duyệt',
                          data: sorted.map((i) => Number(i.approvedCount || 0)),
                          backgroundColor: '#16a34a',
                          borderRadius: 4
                      },
                      {
                          label: 'Đang xử lý',
                          data: sorted.map((i) => Number(i.pendingCount || 0)),
                          backgroundColor: '#2563eb',
                          borderRadius: 4
                      },
                      {
                          label: 'Từ chối',
                          data: sorted.map((i) => Number(i.rejectedCount || 0)),
                          backgroundColor: '#dc2626',
                          borderRadius: 4
                      }
                  ]
                : [
                      {
                          label: 'Tiền yêu cầu',
                          data: sorted.map((i) => Number(i.totalRequestedAmount || 0)),
                          backgroundColor: 'rgba(37, 99, 235, 0.82)',
                          borderRadius: 4
                      },
                      {
                          label: 'Tiền đã duyệt',
                          data: sorted.map((i) => Number(i.totalApprovedAmount || 0)),
                          backgroundColor: 'rgba(22, 163, 74, 0.86)',
                          borderRadius: 4
                      }
                  ];

        AppState.charts.insurer = new window.Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: { labels, datasets },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: {
                            color: theme.textMuted,
                            usePointStyle: true,
                            boxWidth: 8,
                            padding: 12,
                            font: { family: theme.fontFamily, size: 12 }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            title(items) {
                                const idx = items[0]?.dataIndex ?? 0;
                                const ins = sorted[idx];
                                return ins ? `${ins.InsurerName} (${ins.InsurerCode})` : '';
                            },
                            label(ctx) {
                                const val = Number(ctx.parsed.x || 0);
                                if (mode === 'count') {
                                    return ` ${ctx.dataset.label}: ${val} hồ sơ`;
                                }
                                return ` ${ctx.dataset.label}: ${formatCurrency(val)}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        stacked: mode === 'count',
                        beginAtZero: true,
                        grid: { color: theme.gridColor },
                        ticks: {
                            precision: mode === 'count' ? 0 : undefined,
                            color: theme.textMuted,
                            font: { family: theme.fontFamily, size: 11 },
                            callback: (val) => (mode === 'count' ? val : formatCompactVnd(val))
                        }
                    },
                    y: {
                        stacked: mode === 'count',
                        grid: { display: false },
                        ticks: {
                            color: theme.textMain,
                            font: { family: theme.fontFamily, size: 12, weight: '600' }
                        }
                    }
                }
            }
        });
    }

    /**
     * Biểu đồ 4: Cơ cấu hồ sơ bồi thường theo Loại quyền lợi (LoaiYCBT)
     * @param {Array<Object>} claimTypeList Thống kê theo loại quyền lợi
     */
    function renderClaimTypeChart(claimTypeList) {
        const canvas = document.getElementById('chart-claims-type');
        const emptyEl = document.getElementById('chart-type-empty');
        if (!canvas || typeof window.Chart === 'undefined') return;

        destroyDashboardChart('claimType');

        const rows = Array.isArray(claimTypeList) ? claimTypeList : [];
        if (rows.length === 0) {
            if (emptyEl) emptyEl.classList.remove('hidden');
            return;
        }
        if (emptyEl) emptyEl.classList.add('hidden');

        const theme = getChartThemeTokens();
        const palette = ['#2563eb', '#0f766e', '#7c3aed', '#d97706', '#ec4899', '#64748b'];
        const labels = rows.map((r) => CLAIM_TYPE_LABELS[r.claimType] || r.claimType);

        AppState.charts.claimType = new window.Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Số hồ sơ',
                        data: rows.map((r) => Number(r.totalClaims || 0)),
                        backgroundColor: rows.map((_, idx) => palette[idx % palette.length]),
                        borderRadius: 6,
                        maxBarThickness: 32
                    }
                ]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label(ctx) {
                                const row = rows[ctx.dataIndex];
                                if (!row) return '';
                                return [
                                    ` Số hồ sơ: ${Number(row.totalClaims || 0)} hồ sơ`,
                                    ` Tiền yêu cầu: ${formatCurrency(row.totalRequestedAmount || 0)}`,
                                    ` Tiền đã duyệt: ${formatCurrency(row.totalApprovedAmount || 0)}`
                                ];
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        grid: { color: theme.gridColor },
                        ticks: {
                            precision: 0,
                            color: theme.textMuted,
                            font: { family: theme.fontFamily, size: 11 }
                        }
                    },
                    y: {
                        grid: { display: false },
                        ticks: {
                            color: theme.textMain,
                            font: { family: theme.fontFamily, size: 12, weight: '600' }
                        }
                    }
                }
            }
        });
    }

    /**
     * Render bảng danh sách hồ sơ bồi thường mới nhất trên Dashboard
     * @param {Array} recentClaims Danh sách hồ sơ gần đây
     */
    function renderDashboardRecentClaims(recentClaims) {
        const tbody = document.getElementById('dashboard-recent-claims-tbody');
        if (!tbody) return;

        if (!recentClaims || recentClaims.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-muted">Chưa có hồ sơ bồi thường nào.</td>
                </tr>
            `;
            return;
        }

        // Chỉ hiển thị tối đa 5 hồ sơ mới nhất để giữ giao diện gọn nhẹ
        tbody.innerHTML = recentClaims
            .slice(0, 5)
            .map((c) => {
                const claimId = escapeHtml(c.ClaimID);
                return `
                    <tr>
                        <td><strong>${escapeHtml(c.ClaimNumber || c.ClaimID)}</strong></td>
                        <td>${escapeHtml(c.CustomerName || '-')}</td>
                        <td>${formatDate(c.ClaimDate)}</td>
                        <td class="text-right highlight-amount">${formatCurrency(c.ClaimAmount)}</td>
                        <td>${renderClaimStatusBadge(c.ClaimStatus)}</td>
                        <td class="text-right">
                            <button type="button" class="btn btn-outline btn-sm" data-action="view-claim" data-claim-id="${claimId}">
                                Chi tiết
                            </button>
                        </td>
                    </tr>
                `;
            })
            .join('');
    }

    // ============================================================================
    // 5. PHÂN HỆ 2: DANH SÁCH HỒ SƠ, MODAL CHI TIẾT, PRE-VALIDATION & DNBH
    // ============================================================================

    /**
     * Cắt dữ liệu theo trang hiện tại (mặc định tối đa PAGE_SIZE = 20 dòng/trang)
     * @param {Array} items Danh sách đầy đủ
     * @param {string} pageKey Khóa phân trang trong AppState.pagination
     * @returns {{ pageItems: Array, currentPage: number, totalPages: number, totalItems: number, startIndex: number, endIndex: number }}
     */
    function getPaginatedSlice(items, pageKey) {
        const list = Array.isArray(items) ? items : [];
        const totalItems = list.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
        const requested = Number(AppState.pagination[pageKey]) || 1;
        const currentPage = Math.min(Math.max(1, requested), totalPages);
        AppState.pagination[pageKey] = currentPage;

        const offset = (currentPage - 1) * PAGE_SIZE;
        const pageItems = list.slice(offset, offset + PAGE_SIZE);
        const startIndex = totalItems === 0 ? 0 : offset + 1;
        const endIndex = Math.min(offset + PAGE_SIZE, totalItems);

        return { pageItems, currentPage, totalPages, totalItems, startIndex, endIndex };
    }

    /**
     * Render thanh điều hướng phân trang (Trước / Tiếp theo) dùng chung cho các bảng danh sách
     * @param {string} containerId ID phần tử .pagination-bar
     * @param {string} pageKey Khóa phân trang trong AppState.pagination
     * @param {{ currentPage: number, totalPages: number, totalItems: number, startIndex: number, endIndex: number }} meta
     * @param {Function} onPageChange Callback render lại bảng khi đổi trang
     */
    function renderPaginationControls(containerId, pageKey, meta, onPageChange) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (!meta || meta.totalItems === 0) {
            container.innerHTML = '';
            container.classList.add('hidden');
            return;
        }

        container.classList.remove('hidden');
        container.innerHTML = `
            <span class="pagination-info">
                Hiển thị <strong>${meta.startIndex}–${meta.endIndex}</strong> / ${meta.totalItems} mục
            </span>
            <div class="pagination-controls">
                <button type="button" class="btn btn-outline btn-sm" data-page-action="prev" ${meta.currentPage <= 1 ? 'disabled' : ''
            }>
                    ← Trước
                </button>
                <span class="pagination-page-label">
                    Trang ${meta.currentPage} / ${meta.totalPages}
                </span>
                <button type="button" class="btn btn-outline btn-sm" data-page-action="next" ${meta.currentPage >= meta.totalPages ? 'disabled' : ''
            }>
                    Tiếp theo →
                </button>
            </div>
        `;

        const prevBtn = container.querySelector('[data-page-action="prev"]');
        const nextBtn = container.querySelector('[data-page-action="next"]');

        prevBtn?.addEventListener('click', () => {
            if (meta.currentPage > 1) {
                AppState.pagination[pageKey] = meta.currentPage - 1;
                onPageChange();
            }
        });

        nextBtn?.addEventListener('click', () => {
            if (meta.currentPage < meta.totalPages) {
                AppState.pagination[pageKey] = meta.currentPage + 1;
                onPageChange();
            }
        });
    }

    /**
     * Tải và hiển thị danh sách hồ sơ bồi thường có áp dụng bộ lọc trạng thái và từ khóa
     */
    async function loadClaimsList() {
        try {
            const statusEl = document.getElementById('filter-claim-status');
            const searchEl = document.getElementById('filter-claim-search');

            const filters = {
                status: statusEl ? statusEl.value : '',
                keyword: searchEl ? searchEl.value.trim() : ''
            };

            const res = await window.PortalAPI.getClaims(filters);
            const claims = res.data || [];
            AppState.claims = claims;
            AppState.pagination.claims = 1;

            const badgeEl = document.getElementById('claims-count-badge');
            if (badgeEl) badgeEl.textContent = String(claims.length);

            renderClaimsTable();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải danh sách hồ sơ:', error.message);
            showToast(`Lỗi tải danh sách hồ sơ: ${error.message}`, 'error');
        }
    }

    /**
     * Render bảng danh sách hồ sơ bồi thường theo trang hiện tại
     */
    function renderClaimsTable() {
        const tbody = document.getElementById('claims-table-tbody');
        if (!tbody) return;

        const claims = AppState.claims || [];
        if (claims.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="text-center text-muted">
                        Không tìm thấy hồ sơ bồi thường nào.
                    </td>
                </tr>
            `;
            renderPaginationControls('claims-pagination', 'claims', { totalItems: 0 }, renderClaimsTable);
            return;
        }

        const meta = getPaginatedSlice(claims, 'claims');

        tbody.innerHTML = meta.pageItems
            .map((c) => {
                const claimId = escapeHtml(c.ClaimID);
                const claimCode = escapeHtml(c.ClaimNumber || c.ClaimID);
                const status = String(c.ClaimStatus || 'Received');

                return `
                    <tr class="claim-clickable-row" data-claim-row-id="${claimId}" tabindex="0"
                        title="Nhấn để xem chi tiết hồ sơ ${claimCode}">
                        <td><strong class="claim-row-code">${claimCode}</strong></td>
                        <td>${escapeHtml(c.CustomerName || '-')}</td>
                        <td>${escapeHtml(c.InsurerName || '-')}</td>
                        <td class="claim-row-date">${formatDate(c.ClaimDate)}</td>
                        <td>${renderClaimStatusBadge(status)}</td>
                    </tr>
                `;
            })
            .join('');

        renderPaginationControls('claims-pagination', 'claims', meta, renderClaimsTable);
    }

    /**
     * Quay lại màn hình Danh sách hồ sơ bồi thường trong tab Hồ sơ bồi thường
     */
    function showClaimsListView() {
        const listView = document.getElementById('claims-list-view');
        const detailView = document.getElementById('claim-detail-view');
        if (detailView) detailView.classList.add('hidden');
        if (listView) listView.classList.remove('hidden');
    }

    // ============================================================================
    // 5B. PHÂN HỆ LỊCH SỬ XỬ LÝ HỒ SƠ & NHẬT KÝ HỆ THỐNG (tab-claim-history)
    // ============================================================================

    /**
     * Chuyển chuỗi hoặc đối tượng JSON thành chuỗi định dạng đẹp để hiển thị trong khung log
     * @param {*} value Dữ liệu JSON cần định dạng
     * @returns {string} Chuỗi JSON đã định dạng
     */
    function formatPrettyJson(value) {
        if (value === null || value === undefined || value === '') return '{}';
        try {
            const parsed = typeof value === 'string' ? JSON.parse(value) : value;
            return JSON.stringify(parsed, null, 2);
        } catch (error) {
            return String(value);
        }
    }

    /**
     * Hiển thị màn hình Danh sách hồ sơ trong tab Lịch sử xử lý
     */
    function showClaimHistoryListView() {
        const listView = document.getElementById('claim-history-list-view');
        const detailView = document.getElementById('claim-history-detail-view');
        if (detailView) detailView.classList.add('hidden');
        if (listView) listView.classList.remove('hidden');
    }

    /**
     * Hiển thị màn hình Chi tiết Lịch sử & Logs trong tab Lịch sử xử lý
     */
    function showClaimHistoryDetailView() {
        const listView = document.getElementById('claim-history-list-view');
        const detailView = document.getElementById('claim-history-detail-view');
        if (listView) listView.classList.add('hidden');
        if (detailView) detailView.classList.remove('hidden');
    }

    /**
     * Chuyển đổi giữa 4 sub-tab phân loại log trong màn hình Chi tiết Lịch sử xử lý
     * @param {string} subTabId Mã sub-tab mục tiêu
     */
    function switchHistorySubTab(subTabId) {
        try {
            if (!subTabId) return;
            AppState.currentHistorySubTab = subTabId;

            document.querySelectorAll('#tab-claim-history .subtab-btn[data-history-subtab]').forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-history-subtab') === subTabId);
            });

            document.querySelectorAll('#claim-history-detail-view .subtab-pane').forEach((pane) => {
                pane.classList.toggle('active', pane.id === subTabId);
            });
        } catch (error) {
            console.error('[PortalApp] Lỗi khi chuyển sub-tab lịch sử:', error.message);
        }
    }

    /**
     * Tải danh sách hồ sơ bồi thường kèm thống kê lịch sử & log từ API
     */
    async function loadClaimHistoryList() {
        const tbody = document.getElementById('claim-history-table-tbody');
        try {
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Đang tải danh sách lịch sử hồ sơ...</td></tr>';
            }

            const searchEl = document.getElementById('filter-history-search');
            const filters = {
                keyword: searchEl ? searchEl.value.trim() : ''
            };

            const res = await window.PortalAPI.getClaimHistoryList(filters);
            const rows = res.data || [];
            AppState.claimHistoryList = rows;
            AppState.pagination.claimHistory = 1;

            const countBadge = document.getElementById('claim-history-count-badge');
            if (countBadge) countBadge.textContent = String(rows.length);

            renderClaimHistoryTable();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải danh sách lịch sử xử lý hồ sơ:', error.message);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Không thể tải dữ liệu: ${escapeHtml(error.message)}</td></tr>`;
            }
            showToast(`Lỗi tải danh sách lịch sử hồ sơ: ${error.message}`, 'error');
        }
    }

    /**
     * Render bảng danh sách hồ sơ bồi thường tối giản trong tab Lịch sử xử lý
     */
    function renderClaimHistoryTable() {
        const tbody = document.getElementById('claim-history-table-tbody');
        if (!tbody) return;

        const items = AppState.claimHistoryList || [];
        if (items.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="text-center text-muted">
                        Không tìm thấy hồ sơ bồi thường nào phù hợp.
                    </td>
                </tr>
            `;
            renderPaginationControls('claim-history-pagination', 'claimHistory', { totalItems: 0 }, renderClaimHistoryTable);
            return;
        }

        const meta = getPaginatedSlice(items, 'claimHistory');

        tbody.innerHTML = meta.pageItems
            .map((c) => {
                const claimId = escapeHtml(c.ClaimID);
                const lastTime = c.LastChangedAt ? formatDate(c.LastChangedAt, true) : formatDate(c.ClaimDate);

                return `
                    <tr class="history-clickable-row" data-history-claim-id="${claimId}" title="Nhấn để xem lịch sử xử lý hồ sơ ${escapeHtml(c.ClaimNumber || c.ClaimID)}">
                        <td><span class="history-claim-code">${escapeHtml(c.ClaimNumber || c.ClaimID)}</span></td>
                        <td>${escapeHtml(c.CustomerName || '-')}</td>
                        <td>${escapeHtml(c.InsurerName || '-')}</td>
                        <td style="white-space: nowrap; color: var(--text-secondary); font-size: 13px;">${escapeHtml(lastTime)}</td>
                        <td class="text-right">
                            <button type="button" class="btn btn-outline btn-sm" data-action="view-claim-history" data-claim-id="${claimId}">
                                Xem lịch sử
                            </button>
                        </td>
                    </tr>
                `;
            })
            .join('');

        renderPaginationControls('claim-history-pagination', 'claimHistory', meta, renderClaimHistoryTable);
    }

    /**
     * Tải và hiển thị chi tiết toàn bộ lịch sử xử lý & logs của một hồ sơ bồi thường
     * @param {string} claimId Mã hồ sơ bồi thường
     */
    async function openClaimHistoryDetail(claimId) {
        try {
            if (!claimId) return;
            AppState.selectedHistoryClaimId = claimId;
            AppState.historyActorFilter = 'ALL';

            // Đảm bảo đang ở tab Lịch sử xử lý
            if (AppState.currentTab !== 'tab-claim-history') {
                AppState.currentTab = 'tab-claim-history';
                document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
                    btn.classList.toggle('active', btn.getAttribute('data-tab') === 'tab-claim-history');
                });
                document.querySelectorAll('.tab-pane').forEach((pane) => {
                    pane.classList.toggle('active', pane.id === 'tab-claim-history');
                });
                const meta = TAB_META['tab-claim-history'];
                if (meta) {
                    const titleEl = document.getElementById('current-page-title');
                    if (titleEl) titleEl.textContent = meta.title;
                }
            }

            showClaimHistoryDetailView();
            switchHistorySubTab('subtab-history-timeline');

            const timelineEl = document.getElementById('history-unified-timeline');
            if (timelineEl) {
                timelineEl.innerHTML = '<div class="text-muted">Đang tải lịch sử xử lý và nhật ký kỹ thuật...</div>';
            }

            // Đặt lại trạng thái nút lọc tác nhân
            document.querySelectorAll('#history-actor-filter-bar [data-actor-filter]').forEach((btn) => {
                const isAll = btn.getAttribute('data-actor-filter') === 'ALL';
                btn.classList.toggle('active', isAll);
                btn.classList.toggle('btn-secondary', isAll);
                btn.classList.toggle('btn-outline', !isAll);
            });

            const res = await window.PortalAPI.getClaimHistoryDetail(claimId);
            const detail = res.data;
            AppState.selectedHistoryDetail = detail;

            renderClaimHistoryDetail(detail);
        } catch (error) {
            console.error(`[PortalApp] Lỗi khi mở lịch sử hồ sơ ${claimId}:`, error.message);
            showToast(`Không thể tải lịch sử xử lý hồ sơ: ${error.message}`, 'error');
        }
    }

    /**
     * Render toàn bộ dữ liệu chi tiết lịch sử xử lý & logs lên màn hình (gọn nhẹ)
     * @param {Object} detail Dữ liệu chi tiết từ API /api/portal/claim-history/:id
     */
    function renderClaimHistoryDetail(detail) {
        if (!detail || !detail.claim) return;

        const {
            claim,
            claimSubmissions = [],
            insurerResponses = [],
            infoRequests = [],
            integrationLogs = []
        } = detail;

        const setElText = (id, text) => {
            const el = document.getElementById(id);
            if (el) el.textContent = text;
        };

        setElText('history-detail-claim-number', claim.ClaimNumber || claim.ClaimID || '-');
        const metaParts = [
            claim.CustomerName,
            claim.InsurerName,
            formatCurrency(claim.ClaimAmount)
        ].filter(Boolean);
        setElText('history-detail-meta-inline', metaParts.join(' · '));

        // Cập nhật huy hiệu số lượng trên 3 sub-tab
        const totalSubRespCount = claimSubmissions.length + insurerResponses.length + infoRequests.length;
        setElText('badge-count-submissions', String(totalSubRespCount));
        setElText('badge-count-integration', String(integrationLogs.length));

        // Render 3 sub-tab
        const totalTimelineItems = renderUnifiedHistoryTimeline(detail, AppState.historyActorFilter || 'ALL');
        setElText('badge-count-timeline', String(totalTimelineItems));

        renderHistorySubmissionsAndResponses(claimSubmissions, insurerResponses, infoRequests);
        renderIntegrationLogsTable(integrationLogs);
    }

    /**
     * Hợp nhất các mốc sự kiện xử lý chính thành dòng thời gian tinh gọn, sắp xếp mới nhất -> cũ nhất
     * @param {Object} detail Dữ liệu chi tiết lịch sử
     * @param {string} [actorFilter='ALL'] Bộ lọc tác nhân ('ALL' | 'Employee' | 'System' | 'Insurer')
     * @returns {number} Tổng số sự kiện trước khi lọc
     */
    function renderUnifiedHistoryTimeline(detail, actorFilter = 'ALL') {
        const container = document.getElementById('history-unified-timeline');
        if (!container || !detail) return 0;

        const events = [];

        // 1. Nhật ký xử lý & chuyển trạng thái (ClaimHistory)
        (detail.history || []).forEach((h) => {
            const actorType = h.ActorType || 'System';
            const actorLabel = h.ActorName || h.ActorID || 'Hệ thống';
            const statusChanged = h.OldStatus && h.NewStatus && h.OldStatus !== h.NewStatus;
            const oldLabel = h.OldStatus ? getClaimStatusMeta(h.OldStatus).label : '';
            const newLabel = h.NewStatus ? getClaimStatusMeta(h.NewStatus).label : '';
            const statusText = statusChanged ? `${oldLabel} → ${newLabel}` : (newLabel || 'Cập nhật hồ sơ');
            const titleText = h.Note ? h.Note : statusText;

            const metaItems = [actorLabel];
            if (statusChanged && h.Note) {
                metaItems.push(statusText);
            }

            events.push({
                time: h.ChangedAt,
                actorGroup: actorType,
                typeClass: 'timeline-type-status',
                badgeText: statusChanged ? 'Trạng thái' : 'Xử lý',
                badgeClass: 'badge-info',
                title: titleText,
                meta: metaItems
            });
        });

        // 2. Lượt gửi hồ sơ sang DNBH (ClaimSubmission)
        (detail.claimSubmissions || []).forEach((s) => {
            const isFailed = String(s.SubmissionStatus || '').toUpperCase() === 'FAILED';
            events.push({
                time: s.SubmittedAt,
                actorGroup: 'System',
                typeClass: isFailed ? 'timeline-type-api-error' : 'timeline-type-submission',
                badgeText: `Gửi DNBH #${s.AttemptNo || 1}`,
                badgeClass: isFailed ? 'badge-danger' : 'badge-purple',
                title: isFailed
                    ? `Gửi hồ sơ thất bại: ${s.ErrorMessage || 'Lỗi kết nối DNBH'}`
                    : `Đã chuyển hồ sơ sang ${s.InsurerName || detail.claim?.InsurerName || 'DNBH'}`,
                meta: s.InsurerClaimRef ? [`Mã DNBH: ${s.InsurerClaimRef}`] : []
            });
        });

        // 3. Phản hồi thẩm định từ DNBH (InsurerResponse)
        (detail.insurerResponses || []).forEach((r) => {
            const metaItems = [];
            if (r.ApprovedAmount !== null && r.ApprovedAmount !== undefined && r.ApprovedAmount > 0) {
                metaItems.push(`Duyệt: ${formatCurrency(r.ApprovedAmount)}`);
            }
            if (r.RejectedAmount !== null && r.RejectedAmount !== undefined && r.RejectedAmount > 0) {
                metaItems.push(`Từ chối: ${formatCurrency(r.RejectedAmount)}`);
            }
            const decMeta = r.Decision
                ? getInsurerDecisionMeta(r.Decision)
                : { cls: 'badge-success', label: 'Phản hồi DNBH' };
            events.push({
                time: r.ReceivedAt,
                actorGroup: 'Insurer',
                typeClass: 'timeline-type-response',
                badgeText: decMeta.label,
                badgeClass: decMeta.cls,
                title: r.Reason || 'Đã nhận kết quả thẩm định từ DNBH',
                meta: metaItems
            });
        });

        // 4. Yêu cầu bổ sung (InfoRequest)
        (detail.infoRequests || []).forEach((ir) => {
            events.push({
                time: ir.RequestedAt,
                actorGroup: 'Insurer',
                typeClass: 'timeline-type-inforequest',
                badgeText: 'Yêu cầu bổ sung',
                badgeClass: 'badge-warning',
                title: ir.RequestContent || 'Yêu cầu bổ sung chứng từ',
                meta: ir.DueDate ? [`Hạn bổ sung: ${formatDate(ir.DueDate)}`] : []
            });
        });

        // 5. Log API lỗi (chỉ hiển thị các API lỗi lên dòng thời gian để tránh nhiễu; log đầy đủ ở tab Log API)
        (detail.integrationLogs || []).forEach((log) => {
            const isErr = Number(log.HttpStatus || 0) >= 400;
            if (!isErr) return;
            events.push({
                time: log.CreatedAt,
                actorGroup: 'System',
                typeClass: 'timeline-type-api-error',
                badgeText: `API ${log.HttpStatus}`,
                badgeClass: 'badge-danger',
                title: `Lỗi gọi ${log.HttpMethod || 'POST'} ${log.Endpoint || '-'}`,
                meta: log.LatencyMs ? [`Độ trễ: ${log.LatencyMs} ms`] : []
            });
        });

        // Sắp xếp theo thời gian giảm dần (mới nhất lên đầu)
        events.sort((a, b) => {
            const ta = a.time ? new Date(a.time).getTime() : 0;
            const tb = b.time ? new Date(b.time).getTime() : 0;
            return tb - ta;
        });

        const filtered = actorFilter === 'ALL'
            ? events
            : events.filter((ev) => String(ev.actorGroup || '').toLowerCase() === String(actorFilter).toLowerCase());

        if (filtered.length === 0) {
            container.innerHTML = '<div class="text-muted">Không có sự kiện nào phù hợp.</div>';
            return events.length;
        }

        container.innerHTML = filtered
            .map((ev) => `
                <article class="timeline-entry ${escapeHtml(ev.typeClass)}">
                    <div class="timeline-entry-main">
                        <div class="timeline-entry-header">
                            <span class="badge ${escapeHtml(ev.badgeClass)}">${escapeHtml(ev.badgeText)}</span>
                            <span class="timeline-entry-title">${escapeHtml(ev.title)}</span>
                        </div>
                        ${ev.meta.length > 0
                    ? `<div class="timeline-entry-meta">${ev.meta.map((m) => `<span>${escapeHtml(m)}</span>`).join('')}</div>`
                    : ''}
                    </div>
                    <div class="timeline-entry-time">${escapeHtml(formatDate(ev.time, true))}</div>
                </article>
            `)
            .join('');

        return events.length;
    }

    /**
     * Render bảng lượt gửi DNBH (ClaimSubmission), phản hồi thẩm định (InsurerResponse) và yêu cầu bổ sung (InfoRequest)
     */
    function renderHistorySubmissionsAndResponses(submissions = [], responses = [], infoRequests = []) {
        // 1. Bảng ClaimSubmission (tối giản 5 cột)
        const subTbody = document.getElementById('history-submissions-tbody');
        if (subTbody) {
            if (!submissions || submissions.length === 0) {
                subTbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Hồ sơ chưa được gửi sang DNBH.</td></tr>';
            } else {
                subTbody.innerHTML = submissions
                    .map((s) => {
                        const subMeta = getSubmissionStatusMeta(s.SubmissionStatus);
                        const stBadge = `<span class="badge ${subMeta.cls}">${escapeHtml(subMeta.label)}</span>`;

                        return `
                            <tr>
                                <td><strong>#${escapeHtml(String(s.AttemptNo || 1))}</strong></td>
                                <td><span class="code-pill">${escapeHtml(s.InsurerClaimRef || '-')}</span></td>
                                <td>${stBadge}</td>
                                <td style="white-space: nowrap;">${escapeHtml(formatDate(s.SubmittedAt, true))}</td>
                                <td>
                                    ${s.ErrorMessage ? `<span class="text-danger">${escapeHtml(s.ErrorMessage)}</span>` : '<span class="text-muted">Thành công</span>'}
                                </td>
                            </tr>
                        `;
                    })
                    .join('');
            }
        }

        // 2. Danh sách InsurerResponse
        const respList = document.getElementById('history-responses-list');
        if (respList) {
            if (!responses || responses.length === 0) {
                respList.innerHTML = '<div class="text-muted">Chưa có phản hồi từ DNBH.</div>';
            } else {
                respList.innerHTML = responses
                    .map((r) => {
                        const decMeta = getInsurerDecisionMeta(r.Decision);

                        return `
                            <div class="history-item" style="flex-direction: column; align-items: stretch; gap: 0.4rem;">
                                <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;">
                                    <span class="badge ${decMeta.cls}">${escapeHtml(decMeta.label)}</span>
                                    <span class="text-muted" style="font-size: 12px;">${escapeHtml(formatDate(r.ReceivedAt, true))}</span>
                                </div>
                                <div>${escapeHtml(r.Reason || '-')}</div>
                                ${r.ApprovedAmount !== null && r.ApprovedAmount !== undefined
                                ? `<div style="font-size: 12.5px;">Duyệt chi trả: <strong class="text-success">${formatCurrency(r.ApprovedAmount)}</strong></div>`
                                : ''}
                            </div>
                        `;
                    })
                    .join('');
            }
        }

        // 3. Danh sách InfoRequest (chỉ hiện card khi có yêu cầu bổ sung)
        const infoCard = document.getElementById('history-inforequests-card');
        const infoList = document.getElementById('history-inforequests-list');
        if (infoCard && infoList) {
            if (!infoRequests || infoRequests.length === 0) {
                infoCard.classList.add('hidden');
                infoList.innerHTML = '';
            } else {
                infoCard.classList.remove('hidden');
                infoList.innerHTML = infoRequests
                    .map((ir) => {
                        const infoMeta = getInfoRequestStatusMeta(ir.InfoRequestStatus);

                        return `
                            <div class="history-item">
                                <div>
                                    <span class="badge ${infoMeta.cls}">${escapeHtml(infoMeta.label)}</span>
                                    <span style="margin-left: 8px;">${escapeHtml(ir.RequestContent || '-')}</span>
                                </div>
                                <div class="text-muted" style="font-size: 11.5px; white-space: nowrap;">
                                    ${escapeHtml(formatDate(ir.RequestedAt, true))}
                                </div>
                            </div>
                        `;
                    })
                    .join('');
            }
        }
    }

    /**
     * Render bảng Sổ nhật ký kỹ thuật API (IntegrationLog tối giản 6 cột) kèm JSON Payload
     * @param {Array} integrationLogs Danh sách bản ghi IntegrationLog
     */
    function renderIntegrationLogsTable(integrationLogs = []) {
        const tbody = document.getElementById('history-integration-tbody');
        if (!tbody) return;

        if (!integrationLogs || integrationLogs.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Chưa có nhật ký kỹ thuật API.</td></tr>';
            return;
        }

        tbody.innerHTML = integrationLogs
            .map((log, idx) => {
                const statusNum = Number(log.HttpStatus || 0);
                const statusClass = statusNum >= 500
                    ? 'http-status-5xx'
                    : statusNum >= 400
                        ? 'http-status-4xx'
                        : 'http-status-2xx';
                const isInbound = String(log.Direction || '').toLowerCase() === 'inbound';
                const dirBadge = isInbound
                    ? '<span class="badge badge-success">Inbound</span>'
                    : '<span class="badge badge-info">Outbound</span>';
                const payloadRowId = `integration-payload-row-${escapeHtml(String(log.LogID || idx))}`;

                return `
                    <tr>
                        <td style="white-space: nowrap; font-size: 12.5px;">${escapeHtml(formatDate(log.CreatedAt, true))}</td>
                        <td>${dirBadge}</td>
                        <td>
                            <span class="code-pill">${escapeHtml(log.HttpMethod || 'POST')}</span>
                            <span style="margin-left: 6px; font-family: 'JetBrains Mono', monospace; font-size: 12px;">${escapeHtml(log.Endpoint || '-')}</span>
                        </td>
                        <td><span class="http-status-pill ${statusClass}">${escapeHtml(String(log.HttpStatus || '-'))}</span></td>
                        <td style="white-space: nowrap;">${log.LatencyMs !== null && log.LatencyMs !== undefined ? `${escapeHtml(String(log.LatencyMs))} ms` : '-'}</td>
                        <td class="text-right">
                            <button type="button" class="btn btn-outline btn-sm"
                                data-action="toggle-log-payload"
                                data-target-row="${payloadRowId}"
                                aria-expanded="false">
                                JSON
                            </button>
                        </td>
                    </tr>
                    <tr id="${payloadRowId}" class="log-payload-row hidden">
                        <td colspan="6">
                            <div class="log-payload-grid">
                                <div class="log-payload-box">
                                    <div class="log-payload-box-header">Request Payload</div>
                                    <pre class="log-json-pre">${escapeHtml(formatPrettyJson(log.RequestPayload))}</pre>
                                </div>
                                <div class="log-payload-box">
                                    <div class="log-payload-box-header">Response Payload</div>
                                    <pre class="log-json-pre">${escapeHtml(formatPrettyJson(log.ResponsePayload))}</pre>
                                </div>
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join('');
    }

    /**
     * Chuyển sang màn hình Chi tiết hồ sơ toàn vùng làm việc trong tab Hồ sơ bồi thường
     */
    function showClaimDetailView() {
        if (AppState.currentTab !== 'tab-claims') {
            AppState.currentTab = 'tab-claims';
            document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-tab') === 'tab-claims');
            });
            document.querySelectorAll('.tab-pane').forEach((pane) => {
                pane.classList.toggle('active', pane.id === 'tab-claims');
            });
            const meta = TAB_META['tab-claims'];
            if (meta) {
                const titleEl = document.getElementById('current-page-title');
                const subEl = document.getElementById('current-page-subtitle');
                if (titleEl) titleEl.textContent = meta.title;
                if (subEl) subEl.textContent = meta.subtitle;
            }
        }

        const listView = document.getElementById('claims-list-view');
        const detailView = document.getElementById('claim-detail-view');
        if (listView) listView.classList.add('hidden');
        if (detailView) detailView.classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    /**
     * Định dạng nhãn loại hình điều trị / bồi thường sang tiếng Việt
     * @param {string} claimType Mã loại bồi thường
     * @returns {string}
     */
    function formatClaimTypeLabel(claimType) {
        const t = String(claimType || 'OUTPATIENT').toUpperCase();
        const map = {
            OUTPATIENT: 'Ngoại trú',
            INPATIENT: 'Nội trú',
            DENTAL: 'Nha khoa',
            MATERNITY: 'Thai sản',
            ACCIDENT: 'Tai nạn'
        };
        return map[t] || t;
    }

    /**
     * Định dạng nhãn kênh tiếp nhận hồ sơ
     * @param {string} channel Mã kênh tiếp nhận
     * @returns {string}
     */
    function formatChannelLabel(channel) {
        const c = String(channel || 'WEB_PORTAL').toUpperCase();
        const map = {
            WEB_PORTAL: 'Kênh: Web Portal',
            MOBILE_APP: 'Kênh: Mobile App',
            ZALO_MINI_APP: 'Kênh: Zalo Mini App',
            STAFF_ENTRY: 'Kênh: Chuyên viên nhập'
        };
        return map[c] || `Kênh: ${c}`;
    }

    /**
     * Định dạng tên loại chứng từ sang tiếng Việt
     * @param {string} docType Mã loại chứng từ
     * @returns {string}
     */
    function formatDocTypeLabel(docType) {
        const raw = String(docType || 'OTHER').trim();
        const d = raw.toUpperCase();
        const map = {
            FINANCIAL_INVOICE: 'Hóa đơn tài chính (GTGT)',
            MEDICAL_PRESCRIPTION: 'Toa thuốc bác sĩ',
            DISCHARGE_SUMMARY: 'Giấy ra viện',
            DISCHARGE_PAPER: 'Giấy ra viện',
            DIAGNOSIS_REPORT: 'Chẩn đoán hình ảnh / Cận lâm sàng',
            MEDICAL_REPORT: 'Báo cáo y tế / Bệnh án',
            TEST_RESULT: 'Kết quả xét nghiệm',
            OTHER: 'Chứng từ khác'
        };
        return map[d] || raw;
    }

    /**
     * Định dạng nguồn cung cấp chứng từ sang tiếng Việt
     * @param {string} source Nguồn tải lên
     * @returns {string}
     */
    function formatDocSourceLabel(source) {
        const s = String(source || 'customer').toLowerCase();
        const map = {
            customer: 'Khách hàng',
            employee: 'Chuyên viên Affina',
            provider: 'Cơ sở y tế',
            insurer: 'Đơn vị bảo hiểm'
        };
        return map[s] || s;
    }

    /**
     * Định dạng mã quyền lợi chi phí kèm giải thích tiếng Việt
     * @param {string} code Mã quyền lợi
     * @returns {string}
     */
    function formatBenefitLabel(code) {
        const c = String(code || 'OUT_GEN').toUpperCase();
        const map = {
            OUT_EXAM: 'Khám ngoại trú',
            OUT_DRUG: 'Thuốc kê đơn',
            OUT_LAB: 'Xét nghiệm ngoại trú',
            OUT_TEST: 'Xét nghiệm / CĐHA',
            INP_SURG: 'Phẫu thuật nội trú',
            SURGERY: 'Phẫu thuật',
            INP_ROOM: 'Tiền giường nội trú',
            IN_HOSP: 'Viện phí nội trú',
            INP_DRUG: 'Thuốc & VTYT nội trú',
            INP_LAB: 'Cận lâm sàng nội trú',
            INP_MISC: 'Dịch vụ phát sinh khác',
            DEN_ROOT: 'Điều trị tủy răng',
            DEN_XRAY: 'Chụp X-Quang răng',
            DEN_SCAL: 'Cạo vôi răng',
            DEN_COSM: 'Nha khoa thẩm mỹ',
            DEN_EXTR: 'Tiểu phẫu nhổ răng',
            DEN_FILL: 'Trám răng bệnh lý',
            ACC_EMER: 'Cấp cứu tai nạn',
            ACC_IMAG: 'CĐHA chấn thương',
            ACC_DRUG: 'Thuốc điều trị tai nạn',
            ACC_EXAM: 'Khám chấn thương',
            MAT_DELV: 'Sinh con / Thai sản',
            MAT_ROOM: 'Phòng hậu sản',
            OUT_GEN: 'Quyền lợi chung'
        };
        return map[c] || c;
    }

    /**
     * Mở màn hình Chi tiết hồ sơ bồi thường toàn vùng làm việc và nạp toàn bộ dữ liệu liên quan
     * @param {string} claimId Mã định danh hồ sơ
     * @param {Object} [validationBanner] Kết quả tiền kiểm tra vừa chạy (nếu có) để hiển thị ngay
     */
    async function openClaimDetailModal(claimId, validationBanner = null) {
        try {
            if (!claimId) return;
            AppState.selectedClaimId = claimId;

            const res = await window.PortalAPI.getClaimById(claimId);
            const detail = res.data;
            AppState.selectedClaimDetail = detail;

            const {
                claim = {},
                policy = {},
                customer = {},
                insurer = {},
                medicalRecord = null,
                expenses = [],
                documents = [],
                history = [],
                infoRequests = [],
                insurerResponses = [],
                claimSubmissions = []
            } = detail;

            // Chuyển sang màn hình chi tiết trong tab Hồ sơ bồi thường
            showClaimDetailView();

            const setField = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val !== undefined && val !== null && val !== '' ? String(val) : '-';
            };

            const setHtml = (id, html) => {
                const el = document.getElementById(id);
                if (el) el.innerHTML = html;
            };

            // 1. Thanh điều hướng trên cùng (Tầng 1): Hiển thị mã hồ sơ & huy hiệu trạng thái hiện tại
            setField('detail-topbar-claim-number', claim.ClaimNumber || claim.ClaimID || '-');
            setHtml('detail-topbar-status-badge', renderClaimStatusBadge(claim.ClaimStatus));

            // 2. Tính toán tổng hợp các khoản mục chi phí cho bảng kê và ô số tiền duyệt
            let totalReq = 0;
            let totalElig = 0;
            let totalRej = 0;
            let totalApp = 0;
            let hasEvaluatedAmounts = false;

            if (Array.isArray(expenses) && expenses.length > 0) {
                expenses.forEach((ex) => {
                    totalReq += Number(ex.RequestedAmount || 0);
                    if (ex.EligibleAmount !== null && ex.EligibleAmount !== undefined) {
                        totalElig += Number(ex.EligibleAmount || 0);
                    }
                    if (ex.RejectedAmount !== null && ex.RejectedAmount !== undefined) {
                        totalRej += Number(ex.RejectedAmount || 0);
                    }
                    if (ex.ApprovedAmount !== null && ex.ApprovedAmount !== undefined) {
                        totalApp += Number(ex.ApprovedAmount || 0);
                        hasEvaluatedAmounts = true;
                    }
                });
            }

            const finalReqAmount = totalReq || Number(claim.ClaimAmount || 0);

            // 3. Thẻ 1: Thông tin Hợp đồng Bảo hiểm & Đơn vị Bảo hiểm
            setField('detail-policy-number', policy.PolicyNumber || claim.PolicyNumber || '-');
            setField('detail-policy-id', policy.PolicyID || claim.PolicyID || '-');
            setField('detail-insurer-policy-number', policy.InsurerPolicyNumber || '-');

            const polSt = String(policy.PolicyStatus || 'EFFECTIVE').toUpperCase();
            if (polSt === 'EFFECTIVE') {
                setHtml('detail-policy-status', '<span class="badge badge-active">Còn hiệu lực</span>');
            } else if (polSt === 'EXPIRED') {
                setHtml('detail-policy-status', '<span class="badge badge-danger">Đã hết hạn</span>');
            } else {
                setHtml('detail-policy-status', `<span class="badge badge-warning">${escapeHtml(polSt)}</span>`);
            }

            setField(
                'detail-policy-period',
                `${formatDate(policy.StartDate)} → ${formatDate(policy.EndDate)}`
            );
            setField('detail-insurer-name', insurer.InsurerName || claim.InsurerName || '-');
            setField('detail-insurer-code', `${insurer.InsurerCode || '-'} (${insurer.InsurerID || '-'})`);
            setField('detail-insurer-email', insurer.ContactEmail || 'Đang cập nhật');
            setField('detail-policy-synced', policy.LastSyncedAt ? formatDate(policy.LastSyncedAt, true) : formatDate(policy.CreatedAt, true));

            // 4. Thẻ 2: Thông tin Khách hàng / Người được bảo hiểm
            setField('detail-customer-name', customer.FullName || claim.CustomerName || '-');
            setField('detail-customer-id', customer.customer_id || '-');
            setField('detail-customer-dob', formatDate(customer.DateOfBirth));
            setField('detail-customer-identity', customer.IdentityNumber || '-');
            setField('detail-customer-phone', customer.Phone || '-');
            setField('detail-customer-email', customer.Email || '-');
            setField('detail-customer-address', customer.Address || '-');

            if (customer.ConsentAt && customer.ConsentVersion) {
                setHtml(
                    'detail-customer-consent',
                    `<span class="badge badge-success">Đã đồng thuận (${escapeHtml(customer.ConsentVersion)})</span>`
                );
                setField('detail-customer-consent-at', formatDate(customer.ConsentAt, true));
            } else {
                setHtml('detail-customer-consent', '<span class="badge badge-warning">Chưa ký Consent</span>');
                setField('detail-customer-consent-at', '-');
            }

            // 5. Thẻ 3: Thông tin Hồ sơ Bồi thường & Điều trị Y tế
            setField('detail-claim-type', formatClaimTypeLabel(claim.ClaimType));
            setField('detail-insurer-ref', claim.InsurerClaimRef || 'Chưa cấp mã tham chiếu');
            setField('detail-incident-date', formatDate(claim.IncidentDate));
            setField('detail-claim-date', formatDate(claim.ClaimDate));

            const assignedLabel = claim.AssignedTo
                ? `${claim.AssignedToName || claim.AssignedTo} (${claim.AssignedTo})`
                : `Chờ phân công · Tạo bởi ${claim.CreatedByName || claim.CreatedBy || 'Hệ thống'}`;
            setField('detail-assigned-to', assignedLabel);
            setField('detail-description', claim.Description || '-');

            if (medicalRecord) {
                const prov =
                    AppState.providers.find((p) => p.ProviderID === medicalRecord.ProviderID) || {};
                const provName = medicalRecord.ProviderName || prov.ProviderName || medicalRecord.ProviderID || '-';
                setField('detail-provider-name', provName);

                const isCashless =
                    medicalRecord.IsCashlessNetwork !== undefined
                        ? Boolean(medicalRecord.IsCashlessNetwork)
                        : Boolean(prov.IsCashlessNetwork);
                setHtml(
                    'detail-provider-network',
                    isCashless
                        ? '<span class="badge badge-teal">Thuộc mạng bảo lãnh viện phí</span>'
                        : '<span class="badge badge-neutral">Thanh toán hoàn trả sau</span>'
                );

                setField('detail-diagnosis-code', medicalRecord.DiagnosisCode || '-');
                setField('detail-diagnosis-desc', medicalRecord.DiagnosisDescription || '-');
                setField('detail-treatment-type', medicalRecord.TreatmentType || claim.ClaimType || '-');
                setField('detail-admission-date', formatDate(medicalRecord.AdmissionDate));
                setField(
                    'detail-discharge-date',
                    medicalRecord.DischargeDate ? formatDate(medicalRecord.DischargeDate) : 'Điều trị trong ngày (Ngoại trú)'
                );
            } else {
                setField('detail-provider-name', 'Chưa khai báo cơ sở y tế');
                setHtml('detail-provider-network', '<span class="badge badge-neutral">-</span>');
                setField('detail-diagnosis-code', '-');
                setField('detail-diagnosis-desc', '-');
                setField('detail-treatment-type', '-');
                setField('detail-admission-date', '-');
                setField('detail-discharge-date', '-');
            }

            // Đặt giá trị mặc định cho ô số tiền duyệt trong khung Phán quyết DNBH
            const decisionAmtInput = document.getElementById('decision-approved-amount');
            if (decisionAmtInput) {
                decisionAmtInput.value = hasEvaluatedAmounts ? totalApp : finalReqAmount;
            }

            // 6. Bảng kê các khoản mục chi phí liên quan (ClaimExpense)
            const expTbody = document.getElementById('detail-expenses-tbody');
            setField('detail-expenses-count-badge', String(expenses.length));

            if (expTbody) {
                if (!expenses || expenses.length === 0) {
                    expTbody.innerHTML = `
                        <tr>
                            <td colspan="7" class="text-center text-muted">Chưa có khoản mục chi phí nào trong hồ sơ.</td>
                        </tr>
                    `;
                } else {
                    expTbody.innerHTML = expenses
                        .map((ex) => {
                            const req = Number(ex.RequestedAmount || 0);
                            const eligHtml =
                                ex.EligibleAmount !== null && ex.EligibleAmount !== undefined
                                    ? formatCurrency(ex.EligibleAmount)
                                    : '<span class="text-muted">-</span>';
                            const rejHtml =
                                ex.RejectedAmount !== null && ex.RejectedAmount !== undefined
                                    ? `<span class="${Number(ex.RejectedAmount) > 0 ? 'text-danger' : ''}">${formatCurrency(ex.RejectedAmount)}</span>`
                                    : '<span class="text-muted">-</span>';
                            const appHtml =
                                ex.ApprovedAmount !== null && ex.ApprovedAmount !== undefined
                                    ? `<strong class="text-success">${formatCurrency(ex.ApprovedAmount)}</strong>`
                                    : '<span class="badge badge-neutral">Chờ duyệt</span>';

                            return `
                                <tr>
                                    <td><strong>${escapeHtml(ex.ExpenseType || '-')}</strong></td>
                                    <td><span class="badge badge-neutral">${escapeHtml(formatBenefitLabel(ex.BenefitCode))}</span></td>
                                    <td class="text-right highlight-amount">${formatCurrency(req)}</td>
                                    <td class="text-right">${eligHtml}</td>
                                    <td class="text-right">${rejHtml}</td>
                                    <td class="text-right">${appHtml}</td>
                                    <td>${escapeHtml(ex.Reason || 'Đang trong quá trình đối soát')}</td>
                                </tr>
                            `;
                        })
                        .join('');
                }
            }

            setField('detail-expenses-total', formatCurrency(finalReqAmount));
            setField('detail-expenses-eligible-total', totalElig > 0 || hasEvaluatedAmounts ? formatCurrency(totalElig) : '-');
            setField('detail-expenses-rejected-total', totalRej > 0 || hasEvaluatedAmounts ? formatCurrency(totalRej) : '0 ₫');
            setField('detail-expenses-approved-total', hasEvaluatedAmounts ? formatCurrency(totalApp) : 'Chờ duyệt');

            // 7. Bảng chứng từ đính kèm (ClaimDocument)
            const docTbody = document.getElementById('detail-documents-tbody');
            const verifyAllBtn = document.getElementById('btn-verify-all-documents');
            const canAssessDocs = hasPermission('ASSESS_CLAIMS');
            setField('detail-documents-count-badge', String(documents.length));

            const pendingDocsCount = (documents || []).filter(
                (d) => String(d.VerificationStatus || 'PENDING').toUpperCase() === 'PENDING'
            ).length;
            if (verifyAllBtn) {
                const showVerifyAll = canAssessDocs && pendingDocsCount > 0;
                verifyAllBtn.classList.toggle('hidden', !showVerifyAll);
                verifyAllBtn.textContent = `Xác thực tất cả (${pendingDocsCount})`;
            }

            if (docTbody) {
                if (!documents || documents.length === 0) {
                    docTbody.innerHTML = `
                        <tr>
                            <td colspan="5" class="text-center text-muted">
                                Chưa có chứng từ đính kèm cho hồ sơ này.
                            </td>
                        </tr>
                    `;
                } else {
                    const currentClaimId = escapeHtml(claim.ClaimID || claimId);
                    docTbody.innerHTML = documents
                        .map((doc) => {
                            const verStatus = String(doc.VerificationStatus || 'PENDING').toUpperCase();
                            const isVerified = verStatus === 'VERIFIED';
                            const isRejected = verStatus === 'REJECTED';
                            const fileName = String(doc.FilePath || '-').split('/').pop();
                            const sourceLabel = formatDocSourceLabel(doc.Source);
                            const uploadedStr = doc.UploadedAt ? formatDate(doc.UploadedAt, true) : '-';
                            const docId = escapeHtml(String(doc.DocumentID || '').trim());

                            let statusBadgeHtml = '<span class="badge badge-warning">Chờ xác minh</span>';
                            if (isVerified) {
                                statusBadgeHtml = '<span class="badge badge-success">Đã xác thực</span>';
                            } else if (isRejected) {
                                statusBadgeHtml = '<span class="badge badge-danger">Không hợp lệ</span>';
                            }

                            const verifierLabel = doc.VerifiedByName || doc.VerifiedBy || '';
                            const verifiedMetaHtml =
                                (isVerified || isRejected) && (verifierLabel || doc.VerifiedAt)
                                    ? `<div class="doc-verify-meta">Bởi: ${escapeHtml(verifierLabel || 'Nhân viên')}${doc.VerifiedAt ? ` · ${escapeHtml(formatDate(doc.VerifiedAt, true))}` : ''}</div>`
                                    : '';

                            let verifyActionsHtml = '';
                            if (canAssessDocs) {
                                if (!isVerified && !isRejected) {
                                    verifyActionsHtml = `
                                        <button type="button" class="btn btn-teal btn-sm"
                                            data-action="verify-document"
                                            data-claim-id="${currentClaimId}"
                                            data-document-id="${docId}"
                                            title="Xác thực chứng từ hợp lệ">
                                            Xác thực
                                        </button>
                                        <button type="button" class="btn btn-danger-ghost btn-sm"
                                            data-action="reject-document"
                                            data-claim-id="${currentClaimId}"
                                            data-document-id="${docId}"
                                            title="Đánh dấu chứng từ không hợp lệ">
                                            Từ chối
                                        </button>
                                    `;
                                } else {
                                    verifyActionsHtml = `
                                        <button type="button" class="btn btn-outline btn-sm"
                                            data-action="reset-document-verify"
                                            data-claim-id="${currentClaimId}"
                                            data-document-id="${docId}"
                                            title="Đặt lại về trạng thái chờ xác minh">
                                            Đặt lại
                                        </button>
                                    `;
                                }
                            }

                            return `
                                <tr>
                                    <td>
                                        <div><strong>${escapeHtml(formatDocTypeLabel(doc.DocumentType))}</strong></div>
                                    </td>
                                    <td title="${escapeHtml(doc.FilePath || '')}">
                                        <div><strong>${escapeHtml(fileName)}</strong></div>
                                        <div class="text-muted" style="font-size: 11.5px;">Nguồn: ${escapeHtml(sourceLabel)} · ${escapeHtml(uploadedStr)}</div>
                                    </td>
                                    <td>${formatFileSize(doc.FileSize)}</td>
                                    <td>
                                        ${statusBadgeHtml}
                                        ${verifiedMetaHtml}
                                    </td>
                                    <td class="text-right">
                                        <div class="action-btn-group doc-action-group">
                                            <button type="button" class="btn btn-outline btn-sm"
                                                data-action="preview-document"
                                                data-claim-id="${currentClaimId}"
                                                data-document-id="${docId}"
                                                aria-label="Xem chứng từ ${escapeHtml(fileName)}">
                                                Xem
                                            </button>
                                            ${verifyActionsHtml}
                                        </div>
                                    </td>
                                </tr>
                            `;
                        })
                        .join('');
                }
            }

            // 8. Kết quả thẩm định từ DNBH (InsurerResponse), Lượt gửi Outbound (ClaimSubmission) & Yêu cầu bổ sung (InfoRequest)
            renderClaimInsurerFeedback(insurerResponses, infoRequests, claim, claimSubmissions);

            // 9. Hiển thị hộp kết quả Pre-validation nếu có
            renderPrevalidationBox(validationBanner);

            // 11. Đồng bộ ẩn/hiện các nút nghiệp vụ thẩm định theo quyền của người dùng hiện tại
            applyRolePermissionsUI();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi mở chi tiết hồ sơ:', error.message);
            showToast(`Không thể mở chi tiết hồ sơ: ${error.message}`, 'error');
        }
    }

    /**
     * Render danh sách phản hồi thẩm định (InsurerResponse), lịch sử gửi Outbound (ClaimSubmission) và các yêu cầu bổ sung (InfoRequest) từ DNBH
     * @param {Array} insurerResponses Danh sách kết quả thẩm định từ DNBH
     * @param {Array} infoRequests Danh sách yêu cầu bổ sung chứng từ
     * @param {Object} claim Đối tượng hồ sơ bồi thường
     * @param {Array} [claimSubmissions=[]] Danh sách các lượt gửi hồ sơ sang DNBH (Outbound)
     */
    function renderClaimInsurerFeedback(insurerResponses = [], infoRequests = [], claim = {}, claimSubmissions = []) {
        const flowTracker = document.getElementById('detail-insurer-flow-tracker');
        const outboundList = document.getElementById('detail-outbound-submissions-list');
        const respContainer = document.getElementById('detail-insurer-responses-list');
        const infoSection = document.getElementById('detail-info-requests-section');
        const infoList = document.getElementById('detail-info-requests-list');
        const openBanner = document.getElementById('detail-open-inforequest-banner');
        const openBannerBody = document.getElementById('detail-open-inforequest-body');
        const openDialogBtn = document.getElementById('btn-open-insurer-decision-dialog');
        const submitBtn = document.getElementById('btn-submit-to-insurer');
        const topbarConfirmBtn = document.getElementById('btn-topbar-confirm-insurer');
        const canAssess = hasPermission('ASSESS_CLAIMS');

        const normStatus = String(claim.ClaimStatus || 'Received');
        const editClaimBtn = document.getElementById('btn-open-edit-claim');
        if (editClaimBtn) {
            const canEditStatus = ['Received', 'PreValidationOk', 'NeedMoreInfo', 'FailedSubmission'].includes(normStatus);
            const canEditPerm = hasPermission('CREATE_CLAIMS') || canAssess;
            editClaimBtn.classList.toggle('hidden', !(canEditStatus && canEditPerm));
        }
        const submissions = Array.isArray(claimSubmissions) ? claimSubmissions : [];
        const latestSub = submissions[0] || null;
        const hasSuccessfulSub = submissions.some((s) => {
            const st = String(s.SubmissionStatus || '').toUpperCase();
            return st === 'SENT' || st === 'ACKNOWLEDGED';
        });
        const hasFailedOnly = submissions.length > 0 && !hasSuccessfulSub;
        const hasInsurerRef = Boolean(claim.InsurerClaimRef || (latestSub && latestSub.InsurerClaimRef));
        const activeRef = claim.InsurerClaimRef || (latestSub && latestSub.InsurerClaimRef) || '';
        const hasResponses = Array.isArray(insurerResponses) && insurerResponses.length > 0;
        const isFinalApproved = normStatus === 'Approved' || normStatus === 'PartiallyApproved';
        const isFinalDecision = isFinalApproved || normStatus === 'Rejected';
        const isSentToInsurer =
            hasSuccessfulSub ||
            hasInsurerRef ||
            hasResponses ||
            normStatus === 'SubmittedToInsurer' ||
            isFinalDecision;

        // Quy tắc đồng bộ với server: chỉ gửi DNBH khi Đạt tiền kiểm; không tiền kiểm lại khi đã gửi/đã có kết quả;
        // chỉ xác nhận kết quả DNBH khi lượt gửi mới nhất đã gửi thành công (Sent/Acknowledged)
        const latestSubState = String(latestSub?.SubmissionStatus || '').toUpperCase();
        const canSubmitStatus = normStatus === 'PreValidationOk';
        const canRunValidationStatus = !['SubmittedToInsurer', 'Approved', 'PartiallyApproved', 'Rejected'].includes(normStatus);
        const canDecideStatus =
            ['SubmittedToInsurer', 'NeedMoreInfo', 'Approved', 'PartiallyApproved', 'Rejected'].includes(normStatus) &&
            (latestSubState === 'SENT' || latestSubState === 'ACKNOWLEDGED');

        const prevalBtn = document.getElementById('btn-run-prevalidation');
        if (prevalBtn) {
            prevalBtn.classList.toggle('hidden', !(canAssess && canRunValidationStatus));
        }

        // 1. Render thanh tiến trình 3 bước Gửi – Nhận (Tiền kiểm -> Outbound -> Inbound)
        if (flowTracker) {
            let step1Class = 'step-active';
            let step1Sub = 'Chờ chạy tiền kiểm';
            if (normStatus === 'PreValidationOk' || normStatus === 'Ready to Submit' || isSentToInsurer || hasFailedOnly) {
                step1Class = 'step-done';
                step1Sub = 'Đã đạt tiền kiểm tra';
            } else if (normStatus === 'NeedMoreInfo' && !isSentToInsurer) {
                step1Class = 'step-warning';
                step1Sub = 'Cần bổ sung hồ sơ';
            }

            let step2Class = 'step-pending';
            let step2Sub = 'Chưa gửi sang DNBH';
            if (isSentToInsurer) {
                step2Class = 'step-done';
                step2Sub = 'Đã chuyển giao API';
            } else if (hasFailedOnly || normStatus === 'FailedSubmission') {
                step2Class = 'step-warning';
                step2Sub = 'Lỗi kết nối, cần gửi lại';
            } else if (normStatus === 'PreValidationOk' || normStatus === 'Ready to Submit') {
                step2Class = 'step-active';
                step2Sub = 'Sẵn sàng bấm Gửi DNBH';
            }

            let step3Class = 'step-pending';
            let step3Sub = 'Chờ kết quả từ DNBH';
            if (normStatus === 'Approved') {
                step3Class = 'step-done';
                step3Sub = 'DNBH đã chấp thuận 100%';
            } else if (normStatus === 'PartiallyApproved') {
                step3Class = 'step-done';
                step3Sub = 'DNBH duyệt một phần';
            } else if (normStatus === 'Rejected') {
                step3Class = 'step-warning';
                step3Sub = 'DNBH đã từ chối';
            } else if (normStatus === 'NeedMoreInfo' && isSentToInsurer) {
                step3Class = 'step-warning';
                step3Sub = 'DNBH yêu cầu bổ sung';
            } else if (normStatus === 'SubmittedToInsurer' || (isSentToInsurer && !isFinalDecision)) {
                step3Class = 'step-active';
                step3Sub = 'Chờ xác nhận kết quả DNBH';
            }

            let guideHtml = '';
            if (normStatus === 'Received' || normStatus === 'PendingVerification' || normStatus === 'Pending_Verification') {
                guideHtml = '<strong>Bước hiện tại (1/3):</strong> Hồ sơ mới tiếp nhận. Hãy nhấn <strong>Tiền kiểm tra</strong> ở góc trên để kiểm tra tự động trước khi gửi sang DNBH.';
            } else if (normStatus === 'PreValidationOk' || normStatus === 'Ready to Submit') {
                guideHtml = '<strong>Bước hiện tại (2/3 - Chiều gửi Outbound):</strong> Hồ sơ đã đạt tiền kiểm nội bộ. Hãy nhấn <strong>Gửi DNBH</strong> ở góc trên để đẩy hồ sơ sang hệ thống Doanh nghiệp bảo hiểm.';
            } else if (normStatus === 'FailedSubmission' || hasFailedOnly) {
                guideHtml = '<strong>Cảnh báo gửi DNBH:</strong> Lượt gửi trước gặp lỗi kết nối API tới DNBH. Vui lòng nhấn <strong>Tiền kiểm tra</strong>; khi hồ sơ đạt tiền kiểm, nhấn <strong>Gửi lại DNBH</strong> để thử gửi lại.';
            } else if (normStatus === 'SubmittedToInsurer') {
                guideHtml = '<strong>Bước hiện tại (3/3 - Xác nhận phản hồi Inbound):</strong> Hồ sơ đã gửi sang DNBH. Khi nhận được kết quả thẩm định từ DNBH, nhấn <strong>Xác nhận kết quả DNBH</strong> để đối soát chi tiết từng khoản mục chi phí.';
            } else if (normStatus === 'NeedMoreInfo') {
                guideHtml = isSentToInsurer
                    ? '<strong>Trạng thái:</strong> DNBH yêu cầu bổ sung chứng từ / thông tin. Sau khi tải thêm chứng từ, nhấn <strong>Tiền kiểm tra</strong>; khi hồ sơ đạt tiền kiểm, nhấn <strong>Gửi lại DNBH</strong> để tiếp tục thẩm định.'
                    : '<strong>Trạng thái:</strong> Hồ sơ chưa đạt tiền kiểm. Hãy bổ sung chứng từ / chỉnh sửa thông tin theo danh sách lỗi, rồi nhấn <strong>Tiền kiểm tra</strong> lại. Chỉ gửi được DNBH khi hồ sơ đạt tiền kiểm.';
            } else if (isFinalDecision) {
                guideHtml = '<strong>Hoàn tất chu trình Gửi – Nhận (3/3):</strong> Đã xác nhận và đối soát phán quyết chính thức từ Doanh nghiệp bảo hiểm trên bảng kê chi phí.';
            }

            flowTracker.innerHTML = `
                <div class="insurer-flow-steps">
                    <div class="insurer-flow-step ${step1Class}">
                        <span class="flow-step-index">1</span>
                        <div class="flow-step-text">
                            <strong>Tiền kiểm nội bộ</strong>
                            <span>${step1Sub}</span>
                        </div>
                    </div>
                    <div class="insurer-flow-step ${step2Class}">
                        <span class="flow-step-index">2</span>
                        <div class="flow-step-text">
                            <strong>Gửi DNBH (Outbound)</strong>
                            <span>${step2Sub}</span>
                        </div>
                    </div>
                    <div class="insurer-flow-step ${step3Class}">
                        <span class="flow-step-index">3</span>
                        <div class="flow-step-text">
                            <strong>Phản hồi DNBH (Inbound)</strong>
                            <span>${step3Sub}</span>
                        </div>
                    </div>
                </div>
                ${guideHtml ? `<div class="insurer-flow-guide">${guideHtml}</div>` : ''}
            `;
        }

        // 1b. Đồng bộ trạng thái nút trên Topbar & Panel theo đúng bước quy trình (chống gửi trùng)
        if (submitBtn) {
            if (normStatus === 'SubmittedToInsurer') {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Đã gửi DNBH (Chờ phản hồi)';
            } else if (isFinalDecision) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Đã hoàn tất DNBH';
            } else if (canSubmitStatus) {
                submitBtn.disabled = false;
                submitBtn.textContent = submissions.length > 0 ? 'Gửi lại DNBH' : 'Gửi DNBH';
            } else {
                // Chưa đạt tiền kiểm (Mới tiếp nhận / Chờ kiểm tra / Cần bổ sung / Lỗi gửi DNBH): không cho gửi
                submitBtn.disabled = true;
                submitBtn.textContent = submissions.length > 0 ? 'Gửi lại DNBH' : 'Gửi DNBH';
            }
            submitBtn.title = !canSubmitStatus && !isFinalDecision && normStatus !== 'SubmittedToInsurer'
                ? 'Hồ sơ cần đạt tiền kiểm trước khi gửi sang DNBH'
                : '';
        }

        const isNeedInfoAcknowledged =
            normStatus === 'NeedMoreInfo' &&
            ((infoRequests || []).some((req) => String(req.InfoRequestStatus || '').toUpperCase() === 'OPEN') ||
                latestSubState === 'ACKNOWLEDGED');
        const isViewOnlyResult = isFinalDecision || isNeedInfoAcknowledged;

        if (topbarConfirmBtn) {
            const shouldShowTopbarConfirm = canAssess && canDecideStatus;
            topbarConfirmBtn.classList.toggle('hidden', !shouldShowTopbarConfirm);
            topbarConfirmBtn.classList.toggle('btn-primary', normStatus === 'SubmittedToInsurer');
            topbarConfirmBtn.classList.toggle('btn-outline', normStatus !== 'SubmittedToInsurer');
            topbarConfirmBtn.textContent = isViewOnlyResult ? 'Xem kết quả DNBH' : 'Xác nhận kết quả DNBH';
        }

        if (openDialogBtn) {
            openDialogBtn.classList.toggle('hidden', !(canAssess && canDecideStatus));
            openDialogBtn.textContent = isViewOnlyResult ? 'Xem kết quả DNBH' : 'Xác nhận kết quả DNBH';
            openDialogBtn.classList.toggle('btn-primary', normStatus === 'SubmittedToInsurer');
            openDialogBtn.classList.toggle('btn-outline', normStatus !== 'SubmittedToInsurer');
        }

        // 1c. Render danh sách các lượt gửi hồ sơ sang DNBH (ClaimSubmission - Outbound)
        if (outboundList) {
            if (submissions.length === 0) {
                outboundList.innerHTML = '';
            } else {
                outboundList.innerHTML = submissions
                    .map((sub) => {
                        const subSt = String(sub.SubmissionStatus || 'Sent').toUpperCase();
                        let subBadge = '<span class="badge badge-info">Đã gửi (Sent)</span>';
                        if (subSt === 'ACKNOWLEDGED') {
                            subBadge = '<span class="badge badge-success">DNBH đã tiếp nhận & phản hồi</span>';
                        } else if (subSt === 'FAILED') {
                            subBadge = '<span class="badge badge-danger">Gửi thất bại (Failed)</span>';
                        } else if (subSt === 'PENDING') {
                            subBadge = '<span class="badge badge-warning">Đang chờ gửi</span>';
                        }

                        return `
                            <div class="outbound-submission-card">
                                <div class="outbound-submission-header">
                                    <div>
                                        <strong>Lượt gửi #${escapeHtml(sub.AttemptNo || 1)} (Outbound)</strong>
                                    </div>
                                    ${subBadge}
                                </div>
                                <div class="text-muted" style="font-size: 12px;">
                                    Thời điểm gửi: <strong>${formatDate(sub.SubmittedAt, true)}</strong>
                                    ${sub.CallbackReceivedAt ? ` · Nhận phản hồi: <strong>${formatDate(sub.CallbackReceivedAt, true)}</strong>` : ''}
                                </div>
                                ${sub.ErrorMessage ? `<div class="text-danger" style="font-size: 12px;">Lỗi kỹ thuật: ${escapeHtml(sub.ErrorMessage)}</div>` : ''}
                            </div>
                        `;
                    })
                    .join('');
            }
        }

        // Cảnh báo nổi bật phía trên nếu có yêu cầu bổ sung đang mở (Open)
        const openRequests = (infoRequests || []).filter(
            (req) => String(req.InfoRequestStatus || '').toUpperCase() === 'OPEN'
        );

        if (openBanner && openBannerBody) {
            if (openRequests.length > 0) {
                const todayIso = new Date().toISOString().slice(0, 10);
                openBanner.classList.remove('hidden');
                openBannerBody.innerHTML = openRequests
                    .map((req) => {
                        const dueIso = req.DueDate ? String(req.DueDate).slice(0, 10) : '';
                        const isOverdue = Boolean(dueIso && dueIso < todayIso);
                        const dueStatusBadge = isOverdue
                            ? '<span class="badge badge-danger" style="margin-inline-start: 6px;">Quá hạn</span>'
                            : dueIso
                                ? '<span class="badge badge-neutral" style="margin-inline-start: 6px;">Trong hạn</span>'
                                : '';
                        return `
                        <div>
                            • <strong>Nội dung yêu cầu:</strong> ${escapeHtml(req.RequestContent)}
                            <span class="code-pill" style="margin-inline-start: 6px;">Hạn bổ sung: ${formatDate(req.DueDate)}</span>
                            ${dueStatusBadge}
                        </div>
                    `;
                    })
                    .join('');
            } else {
                openBanner.classList.add('hidden');
                openBannerBody.innerHTML = '';
            }
        }

        // Danh sách phản hồi từ DNBH
        if (respContainer) {
            if (!insurerResponses || insurerResponses.length === 0) {
                respContainer.innerHTML = `
                    <div class="insurer-response-card">
                        <div class="text-muted">
                            ${claim.InsurerClaimRef || isSentToInsurer
                        ? 'Đã gửi hồ sơ sang DNBH, hiện đang chờ kết quả phản hồi thẩm định (Inbound).'
                        : 'Chưa có phản hồi từ DNBH (hồ sơ cần được Tiền kiểm và Gửi DNBH trước khi nhận phán quyết).'
                    }
                        </div>
                    </div>
                `;
            } else {
                respContainer.innerHTML = insurerResponses
                    .map((ir) => {
                        const dec = String(ir.Decision || '').toUpperCase();
                        let badgeHtml = `<span class="badge badge-info">${escapeHtml(ir.Decision || '-')}</span>`;
                        if (dec.includes('PARTIAL')) {
                            badgeHtml = '<span class="badge badge-teal">Duyệt một phần (Partially Approved)</span>';
                        } else if (dec.includes('APPROV')) {
                            badgeHtml = '<span class="badge badge-success">Chấp thuận (Approved)</span>';
                        } else if (dec.includes('REJECT')) {
                            badgeHtml = '<span class="badge badge-danger">Từ chối (Rejected)</span>';
                        } else if (dec.includes('NEED') || dec.includes('INFO')) {
                            badgeHtml = '<span class="badge badge-warning">Yêu cầu bổ sung (Need More Info)</span>';
                        }

                        return `
                            <div class="insurer-response-card">
                                <div class="insurer-response-header">
                                    <div>
                                        ${badgeHtml}
                                    </div>
                                    <span class="text-muted" style="font-size: 11.5px;">${formatDate(ir.ReceivedAt, true)}</span>
                                </div>
                                <div style="display: flex; gap: 1rem; flex-wrap: wrap; margin-top: 2px;">
                                    <span>Duyệt chi trả: <strong class="text-success">${formatCurrency(ir.ApprovedAmount || 0)}</strong></span>
                                    <span>Từ chối: <strong class="text-danger">${formatCurrency(ir.RejectedAmount || 0)}</strong></span>
                                </div>
                                <div style="color: var(--text-secondary);">
                                    <strong>Lý do thẩm định:</strong> ${escapeHtml(ir.Reason || '-')}
                                </div>
                            </div>
                        `;
                    })
                    .join('');
            }
        }

        // Danh sách tất cả yêu cầu bổ sung (InfoRequest)
        if (infoSection && infoList) {
            if (!infoRequests || infoRequests.length === 0) {
                infoSection.classList.add('hidden');
                infoList.innerHTML = '';
            } else {
                infoSection.classList.remove('hidden');
                infoList.innerHTML = infoRequests
                    .map((req) => {
                        const st = String(req.InfoRequestStatus || 'Open').toUpperCase();
                        const isResolved = st === 'RESOLVED';
                        const isExpired = st === 'EXPIRED';
                        const stBadge = isResolved
                            ? '<span class="badge badge-success">Đã bổ sung</span>'
                            : isExpired
                                ? '<span class="badge badge-danger">Quá hạn</span>'
                                : '<span class="badge badge-warning">Đang chờ bổ sung</span>';

                        return `
                            <div class="info-request-item ${isResolved ? 'resolved' : ''}">
                                <div class="insurer-response-header">
                                    <strong>Yêu cầu #${escapeHtml(req.InfoRequestID || '-')}</strong>
                                    ${stBadge}
                                </div>
                                <div>${escapeHtml(req.RequestContent || '-')}</div>
                                <div class="text-muted" style="font-size: 11.5px;">
                                    Ngày yêu cầu: ${formatDate(req.RequestedAt, true)} · Hạn chót: <strong>${formatDate(req.DueDate)}</strong>
                                    ${req.ResolvedAt ? ` · Hoàn tất: ${formatDate(req.ResolvedAt, true)}` : ''}
                                </div>
                            </div>
                        `;
                    })
                    .join('');
            }
        }
    }

    /**
     * Hiển thị kết quả chạy Pre-validation Engine bên trong màn hình chi tiết
     * @param {Object|null} validationResult Kết quả từ API validate
     */
    function renderPrevalidationBox(validationResult) {
        const box = document.getElementById('detail-prevalidation-box');
        const statusEl = document.getElementById('detail-prevalidation-status');
        const listEl = document.getElementById('detail-prevalidation-messages');
        if (!box || !statusEl || !listEl) return;

        if (!validationResult) {
            box.classList.add('hidden');
            return;
        }

        box.classList.remove('hidden', 'valid', 'invalid');
        const isValid = Boolean(validationResult.isValid);
        box.classList.add(isValid ? 'valid' : 'invalid');

        statusEl.textContent = isValid
            ? 'KẾT QUẢ PRE-VALIDATION: HỒ SƠ HỢP LỆ (Sẵn sàng chuyển sang DNBH)'
            : 'KẾT QUẢ PRE-VALIDATION: HỒ SƠ CẦN BỔ SUNG THÔNG TIN / CHỨNG TỪ';

        const messages = [];
        if (Array.isArray(validationResult.errors)) {
            validationResult.errors.forEach((err) => messages.push(`Lỗi: ${err}`));
        }
        if (Array.isArray(validationResult.warnings)) {
            validationResult.warnings.forEach((w) => messages.push(`Cảnh báo: ${w}`));
        }
        if (messages.length === 0 && isValid) {
            messages.push(
                'Đầy đủ chữ ký đồng thuận dữ liệu cá nhân (Consent), Hợp đồng còn hiệu lực, Mã ICD-10 hợp lệ, Tổng chi phí khớp 100% và Chứng từ đã xác thực SHA-256.'
            );
        }

        listEl.innerHTML = messages.map((m) => `<li>${escapeHtml(m)}</li>`).join('');
    }

    /**
     * Thực thi Pre-validation Engine cho một hồ sơ bồi thường
     * @param {string} claimId Mã hồ sơ
     */
    async function handleRunPrevalidation(claimId) {
        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền thực hiện Tiền kiểm tra hồ sơ.', 'error');
                return;
            }
            const targetId = claimId || AppState.selectedClaimId;
            if (!targetId) return;

            const actorId =
                (AppState.currentUser && (AppState.currentUser.EmployeeID || AppState.currentUser.AccountID)) ||
                null;

            const res = await window.PortalAPI.validateClaim(targetId, actorId);
            const valResult =
                (res.data && res.data.validationResult) ||
                res.validationResult || {
                    isValid: true,
                    errors: [],
                    warnings: []
                };

            showToast(res.message || 'Đã chạy Pre-validation Engine.', valResult.isValid ? 'success' : 'warning');

            // Làm mới dữ liệu danh sách và mở/cập nhật màn hình chi tiết
            await loadClaimsList();
            if (AppState.currentTab === 'tab-dashboard') {
                await loadDashboard();
            }
            await openClaimDetailModal(targetId, valResult);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi chạy Pre-validation:', error.message);
            showToast(`Lỗi tiền kiểm tra: ${error.message}`, 'error');
        }
    }

    /**
     * Gửi hồ sơ bồi thường sang Doanh nghiệp bảo hiểm (ClaimSubmission)
     * @param {string} claimId Mã hồ sơ
     */
    async function handleSubmitToInsurer(claimId) {
        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền gửi hồ sơ sang Doanh nghiệp bảo hiểm.', 'error');
                return;
            }
            const targetId = claimId || AppState.selectedClaimId;
            if (!targetId) return;

            const actorId =
                (AppState.currentUser && (AppState.currentUser.EmployeeID || AppState.currentUser.AccountID)) ||
                null;

            const res = await window.PortalAPI.submitToInsurer(targetId, {
                employeeId: actorId,
                actorId
            });

            showToast(res.message || 'Đã gửi hồ sơ sang Doanh nghiệp bảo hiểm thành công!', 'success');

            await loadClaimsList();
            if (AppState.currentTab === 'tab-dashboard') {
                await loadDashboard();
            }
            const detailView = document.getElementById('claim-detail-view');
            if (detailView && !detailView.classList.contains('hidden')) {
                await openClaimDetailModal(targetId);
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi gửi hồ sơ sang DNBH:', error.message);
            showToast(`Không thể gửi hồ sơ sang DNBH: ${error.message}`, 'error');
        }
    }

    /**
     * Lấy badge hiển thị quyết định thẩm định cố định từ DNBH
     * @param {string} decision Mã quyết định (APPROVED | PARTIALLY_APPROVED | REJECTED | NEED_MORE_INFO)
     * @param {string} [label] Nhãn tiếng Việt trả về từ API
     * @returns {{ text: string, className: string }}
     */
    function getInboundDecisionBadgeMeta(decision, label = '') {
        const d = String(decision || '').toUpperCase();
        if (d === 'APPROVED') {
            return { text: label || 'Chấp thuận toàn bộ (Approved)', className: 'badge badge-success' };
        }
        if (d === 'PARTIALLY_APPROVED') {
            return { text: label || 'Chấp thuận một phần (Partially Approved)', className: 'badge badge-teal' };
        }
        if (d === 'REJECTED') {
            return { text: label || 'Từ chối bồi thường (Rejected)', className: 'badge badge-danger' };
        }
        if (d === 'NEED_MORE_INFO') {
            return { text: label || 'Yêu cầu bổ sung chứng từ (Need More Info)', className: 'badge badge-warning' };
        }
        return { text: label || d || '-', className: 'badge badge-info' };
    }

    /**
     * Mở hộp thoại xem và xác nhận thông tin kết quả phản hồi thẩm định từ DNBH (Inbound Read-only)
     */
    async function openInsurerDecisionDialog() {
        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền xác nhận kết quả thẩm định từ DNBH.', 'error');
                return;
            }
            const claimId = AppState.selectedClaimId;
            if (!claimId) return;

            const dialog = document.getElementById('insurer-decision-dialog');
            const noticeEl = document.getElementById('insurer-decision-dialog-notice');
            const attemptLabelEl = document.getElementById('inbound-attempt-label');
            const decisionBadgeEl = document.getElementById('inbound-decision-badge');
            const insurerNameEl = document.getElementById('inbound-insurer-name');
            const receivedAtEl = document.getElementById('inbound-received-at');
            const infoReqSection = document.getElementById('decision-inforequest-section');
            const dueDateEl = document.getElementById('inbound-due-date');
            const infoReqListEl = document.getElementById('inbound-inforequest-list');
            const expensesSection = document.getElementById('decision-expenses-section');
            const expTbody = document.getElementById('decision-expenses-tbody');
            const reasonTextEl = document.getElementById('inbound-reason-text');
            const historySection = document.getElementById('inbound-history-section');
            const historyToggleBtn = document.getElementById('btn-toggle-inbound-history');
            const historyListEl = document.getElementById('inbound-history-list');
            const recordBtn = document.getElementById('btn-record-insurer-decision');
            if (!dialog) return;

            const res = await window.PortalAPI.getInsurerInboundFeedback(claimId);
            const inbound = res.data || {};
            AppState.pendingInboundFeedback = inbound;

            const insurerName = escapeHtml(inbound.insurerName || 'Doanh nghiệp bảo hiểm');
            const isNeedInfo = String(inbound.decision || '').toUpperCase() === 'NEED_MORE_INFO';
            const isConfirmed = Boolean(inbound.alreadyConfirmed);
            const attemptNo = Number(inbound.attemptNo || 1);

            if (attemptLabelEl) {
                attemptLabelEl.textContent = attemptNo > 1 ? `(Lần #${attemptNo} - Mới nhất)` : `(Lần #${attemptNo})`;
            }

            if (noticeEl) {
                if (isNeedInfo && isConfirmed) {
                    noticeEl.innerHTML = `<strong>${insurerName}</strong> đã yêu cầu bổ sung chứng từ cho lượt gửi #${attemptNo}. Vui lòng tải chứng từ bổ sung, chạy <strong>Tiền kiểm tra</strong> rồi bấm <strong>Gửi lại DNBH</strong> để nhận kết quả lần tiếp theo.`;
                } else if (isConfirmed) {
                    noticeEl.innerHTML = `Kết quả thẩm định mới nhất (Lần #${attemptNo}) từ <strong>${insurerName}</strong> đã được xác nhận và lưu đối soát trên hệ thống.`;
                } else {
                    noticeEl.innerHTML = `Dữ liệu phản hồi (Inbound - Lần #${attemptNo}) trả về từ <strong>${insurerName}</strong>. Vui lòng đối chiếu và bấm xác nhận để lưu kết quả.`;
                }
            }

            if (decisionBadgeEl) {
                const badgeMeta = getInboundDecisionBadgeMeta(inbound.decision, inbound.decisionLabel);
                decisionBadgeEl.className = badgeMeta.className;
                decisionBadgeEl.textContent = badgeMeta.text;
            }
            if (insurerNameEl) insurerNameEl.textContent = inbound.insurerName || '-';
            if (receivedAtEl) receivedAtEl.textContent = inbound.receivedAt ? formatDate(inbound.receivedAt, true) : '-';

            if (infoReqSection) {
                infoReqSection.classList.toggle('hidden', !isNeedInfo);
            }
            if (dueDateEl) {
                dueDateEl.textContent = inbound.dueDate ? formatDate(inbound.dueDate) : '-';
            }
            if (infoReqListEl) {
                const openReqs = Array.isArray(inbound.openInfoRequests) ? inbound.openInfoRequests : [];
                if (isNeedInfo && openReqs.length > 0) {
                    infoReqListEl.innerHTML = openReqs
                        .map((req) => {
                            const dueText = req.dueDate ? formatDate(req.dueDate) : '-';
                            const overdueBadge = req.isOverdue
                                ? '<span class="badge badge-danger" style="margin-inline-start: 6px;">Quá hạn</span>'
                                : '';
                            return `<div>• ${escapeHtml(req.requestContent || '-')} <span class="text-muted">(Hạn: ${dueText})</span>${overdueBadge}</div>`;
                        })
                        .join('');
                } else {
                    infoReqListEl.innerHTML = '';
                }
            }

            if (expensesSection) {
                expensesSection.classList.toggle('hidden', isNeedInfo);
            }

            const expenses = Array.isArray(inbound.expenses) ? inbound.expenses : [];
            if (expTbody && !isNeedInfo) {
                if (expenses.length === 0) {
                    expTbody.innerHTML = `
                        <tr>
                            <td colspan="7" class="text-center text-muted">Hồ sơ không có khoản mục chi phí chi tiết.</td>
                        </tr>
                    `;
                } else {
                    expTbody.innerHTML = expenses
                        .map((ex) => {
                            const reqAmt = Number(ex.requestedAmount || 0);
                            const eligAmt = Number(ex.eligibleAmount || 0);
                            const appAmt = Number(ex.approvedAmount || 0);
                            const rejAmt = Number(ex.rejectedAmount || 0);
                            const covPct = Number(ex.coveragePercent ?? 0);
                            const covText = covPct > 0 && covPct < 100
                                ? `${covPct}% (đồng chi trả ${100 - covPct}%)`
                                : `${covPct}%`;

                            return `
                                <tr>
                                    <td>
                                        <div><strong>${escapeHtml(ex.expenseType || '-')}</strong></div>
                                        <div class="text-muted" style="font-size: 11.5px;">${escapeHtml(formatBenefitLabel(ex.benefitCode))}</div>
                                    </td>
                                    <td class="text-right highlight-amount">${formatCurrency(reqAmt)}</td>
                                    <td class="text-right text-teal">${formatCurrency(eligAmt)}</td>
                                    <td class="text-right text-muted">${escapeHtml(covText)}</td>
                                    <td class="text-right"><strong class="text-success">${formatCurrency(appAmt)}</strong></td>
                                    <td class="text-right"><span class="${rejAmt > 0 ? 'text-danger' : ''}">${formatCurrency(rejAmt)}</span></td>
                                    <td>${escapeHtml(ex.reason || '-')}</td>
                                </tr>
                            `;
                        })
                        .join('');
                }
            }

            const totals = inbound.totals || { requested: 0, eligible: 0, approved: 0, rejected: 0 };
            const setText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            setText('decision-sum-requested', formatCurrency(totals.requested || 0));
            setText('decision-sum-eligible', formatCurrency(totals.eligible || 0));
            setText('decision-sum-approved', formatCurrency(totals.approved || 0));
            setText('decision-sum-rejected', formatCurrency(totals.rejected || 0));

            if (reasonTextEl) {
                reasonTextEl.textContent = inbound.reason || '-';
            }

            // Hiển thị chức năng xem lịch sử các lần DNBH trả kết quả (khi có từ 2 lần hoặc đã có lịch sử trước đó)
            const responseHistory = Array.isArray(inbound.responseHistory) ? inbound.responseHistory : [];
            const hasHistoryToShow = isConfirmed ? responseHistory.length > 1 : responseHistory.length > 0;
            if (historySection && historyToggleBtn && historyListEl) {
                historySection.classList.toggle('hidden', !hasHistoryToShow);
                historyListEl.classList.add('hidden');
                historyToggleBtn.setAttribute('aria-expanded', 'false');
                if (hasHistoryToShow) {
                    historyToggleBtn.textContent = `Xem lịch sử các lần trả kết quả (${responseHistory.length})`;
                    historyListEl.innerHTML = responseHistory
                        .map((item, idx) => {
                            const bMeta = getInboundDecisionBadgeMeta(item.decision, item.decisionLabel);
                            const isLatestSaved = idx === 0 && isConfirmed;
                            const amtLine =
                                item.decision === 'NEED_MORE_INFO'
                                    ? ''
                                    : `<div style="display: flex; gap: 1rem; flex-wrap: wrap; margin-top: 2px;">
                                           <span>Duyệt chi trả: <strong class="text-success">${formatCurrency(item.approvedAmount || 0)}</strong></span>
                                           <span>Từ chối: <strong class="text-danger">${formatCurrency(item.rejectedAmount || 0)}</strong></span>
                                       </div>`;
                            return `
                                <div class="inbound-history-card">
                                    <div class="inbound-history-card-head">
                                        <div>
                                            <strong>Lần #${escapeHtml(item.attemptNo || 1)}${isLatestSaved ? ' (Mới nhất)' : ''}</strong>
                                            <span class="${bMeta.className}" style="margin-inline-start: 6px;">${escapeHtml(bMeta.text)}</span>
                                        </div>
                                        <span class="text-muted">${item.receivedAt ? formatDate(item.receivedAt, true) : '-'}</span>
                                    </div>
                                    ${amtLine}
                                    <div class="text-muted" style="margin-top: 2px;">${escapeHtml(item.reason || '-')}</div>
                                </div>
                            `;
                        })
                        .join('');
                } else {
                    historyListEl.innerHTML = '';
                }
            }

            if (recordBtn) {
                recordBtn.classList.toggle('hidden', isConfirmed);
            }

            if (!dialog.open) {
                dialog.showModal();
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi mở hộp thoại xác nhận phán quyết DNBH:', error.message);
            showToast(`Không thể tải kết quả DNBH trả về: ${error.message}`, 'error');
        }
    }

    /**
     * Xác nhận và lưu nguyên trạng phán quyết bồi thường từ Doanh nghiệp bảo hiểm trả về (Read-only Inbound)
     */
    async function handleRecordInsurerDecision() {
        const recordBtn = document.getElementById('btn-record-insurer-decision');
        if (recordBtn) {
            recordBtn.disabled = true;
            recordBtn.dataset.originalText = recordBtn.textContent;
            recordBtn.textContent = 'Đang lưu...';
        }

        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền lưu kết quả thẩm định từ DNBH.', 'error');
                return;
            }
            const claimId = AppState.selectedClaimId;
            const inbound = AppState.pendingInboundFeedback;
            if (!claimId || !inbound) {
                showToast('Không có dữ liệu kết quả DNBH để xác nhận.', 'warning');
                return;
            }

            if (inbound.alreadyConfirmed) {
                showToast('Kết quả thẩm định này đã được xác nhận trước đó.', 'info');
                return;
            }

            const decision = String(inbound.decision || 'APPROVED').toUpperCase();
            const isNeedInfo = decision === 'NEED_MORE_INFO';
            const expensesPayload = isNeedInfo
                ? []
                : (Array.isArray(inbound.expenses) ? inbound.expenses : []).map((ex) => ({
                    expenseId: ex.expenseId,
                    eligibleAmount: Number(ex.eligibleAmount || 0),
                    approvedAmount: Number(ex.approvedAmount || 0),
                    rejectedAmount: Number(ex.rejectedAmount || 0),
                    reason: ex.reason || ''
                }));

            const approvedAmount = isNeedInfo
                ? 0
                : Number(inbound.totals?.approved ?? expensesPayload.reduce((s, e) => s + e.approvedAmount, 0));

            const res = await window.PortalAPI.recordInsurerDecision(claimId, {
                decision,
                insurerClaimRef: inbound.insurerClaimRef || '',
                dueDate: isNeedInfo ? inbound.dueDate : undefined,
                approvedAmount,
                reason: inbound.reason || '',
                note: inbound.reason || '',
                expenses: expensesPayload
            });

            const dialog = document.getElementById('insurer-decision-dialog');
            if (dialog && dialog.open) {
                dialog.close();
            }
            AppState.pendingInboundFeedback = null;

            showToast(res.message || 'Đã xác nhận và lưu kết quả thẩm định từ DNBH thành công!', 'success');

            await openClaimDetailModal(claimId);
            await loadClaimsList();
            await loadDashboard();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi xác nhận phán quyết DNBH:', error.message);
            showToast(`Không thể lưu kết quả DNBH: ${error.message}`, 'error');
        } finally {
            if (recordBtn) {
                recordBtn.disabled = false;
                recordBtn.textContent = recordBtn.dataset.originalText || 'Xác nhận & Lưu kết quả DNBH';
            }
        }
    }

    /**
     * Xử lý tải lên chứng từ bổ sung và tính mã băm SHA-256 trong màn hình chi tiết hồ sơ
     * @param {Event} event Sự kiện submit form
     */
    async function handleUploadClaimDocument(event) {
        event.preventDefault();
        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền tải lên và đối chiếu chứng từ trong màn hình thẩm định.', 'error');
                return;
            }
            const claimId = AppState.selectedClaimId;
            if (!claimId) return;

            const docTypeEl = document.getElementById('upload-doc-type');
            const customNameWrap = document.getElementById('upload-doc-custom-name-wrap');
            const customNameEl = document.getElementById('upload-doc-custom-name');
            const sourceEl = document.getElementById('upload-doc-source');
            const fileEl = document.getElementById('upload-doc-file');

            const selectedDocType = docTypeEl ? docTypeEl.value : 'FINANCIAL_INVOICE';
            const customDocName = customNameEl ? customNameEl.value.trim() : '';

            if (selectedDocType === 'OTHER' && !customDocName) {
                showToast('Vui lòng nhập tên chứng từ khi chọn "Chứng từ khác".', 'warning');
                customNameEl?.focus();
                return;
            }

            if (!fileEl || !fileEl.files || fileEl.files.length === 0) {
                showToast('Vui lòng chọn một tệp chứng từ (PDF, JPG, PNG) để tải lên.', 'warning');
                return;
            }

            const file = fileEl.files[0];
            const formData = new FormData();
            formData.append('file', file);
            formData.append('documentType', selectedDocType);
            if (selectedDocType === 'OTHER' && customDocName) {
                formData.append('customDocumentName', customDocName);
            }
            formData.append('source', sourceEl ? sourceEl.value : 'customer');

            const res = await window.PortalAPI.uploadClaimDocument(claimId, formData);
            showToast(res.message || 'Đã tải lên và xác thực SHA-256 thành công!', 'success');
            if (res.warning) {
                showToast(res.warning, 'warning');
            }

            fileEl.value = '';
            if (customNameEl) {
                customNameEl.value = '';
                customNameEl.required = false;
            }
            if (customNameWrap && selectedDocType !== 'OTHER') {
                customNameWrap.classList.add('hidden');
            }
            await openClaimDetailModal(claimId);
        } catch (error) {
            console.error('[PortalApp] Lỗi tải lên chứng từ:', error.message);
            showToast(`Không thể tải lên chứng từ: ${error.message}`, 'error');
        }
    }

    // Trạng thái hiện tại của hộp thoại xem trước chứng từ
    const DocPreviewState = {
        objectUrl: null,
        claimId: null,
        documentId: null,
        fileName: '',
        zoom: 1
    };

    /**
     * Thu hồi Object URL đang mở trong hộp thoại xem trước để tránh rò rỉ bộ nhớ trình duyệt
     */
    function revokeDocumentPreviewUrl() {
        try {
            if (DocPreviewState.objectUrl) {
                URL.revokeObjectURL(DocPreviewState.objectUrl);
                DocPreviewState.objectUrl = null;
            }
        } catch (error) {
            console.warn('[PortalApp] Không thể thu hồi Object URL:', error.message);
        }
    }

    /**
     * Áp dụng tỷ lệ phóng to / thu nhỏ cho hình ảnh chứng từ đang xem trước
     * @param {number} nextZoom Tỷ lệ phóng đại (0.5 -> 3.0)
     */
    function applyDocumentPreviewZoom(nextZoom) {
        const clamped = Math.min(3, Math.max(0.5, Math.round(nextZoom * 100) / 100));
        DocPreviewState.zoom = clamped;
        const img = document.querySelector('#doc-preview-body .doc-preview-image');
        const label = document.getElementById('doc-preview-zoom-label');
        if (img) {
            img.style.transform = `scale(${clamped})`;
        }
        if (label) {
            label.textContent = `${Math.round(clamped * 100)}%`;
        }
    }

    /**
     * Đồng bộ huy hiệu trạng thái và các nút xác thực chứng từ trong hộp thoại xem trước
     * @param {Object} doc Bản ghi metadata của chứng từ đang xem
     */
    function syncDocumentPreviewVerifyUI(doc = {}) {
        try {
            const verifyBadge = document.getElementById('doc-preview-verify-badge');
            const verifyGroup = document.getElementById('doc-preview-verify-actions');
            const btnVerify = document.getElementById('btn-doc-preview-verify');
            const btnReject = document.getElementById('btn-doc-preview-reject');
            const btnReset = document.getElementById('btn-doc-preview-reset');

            const status = String(doc.VerificationStatus || 'PENDING').toUpperCase();
            const isVerified = status === 'VERIFIED';
            const isRejected = status === 'REJECTED';
            const canAssess = hasPermission('ASSESS_CLAIMS');

            if (verifyBadge) {
                verifyBadge.classList.remove('hidden', 'badge-success', 'badge-danger', 'badge-warning', 'badge-neutral');
                if (isVerified) {
                    verifyBadge.classList.add('badge-success');
                    verifyBadge.textContent = 'Đã xác thực';
                } else if (isRejected) {
                    verifyBadge.classList.add('badge-danger');
                    verifyBadge.textContent = 'Không hợp lệ';
                } else {
                    verifyBadge.classList.add('badge-warning');
                    verifyBadge.textContent = 'Chờ xác minh';
                }
            }

            if (verifyGroup) {
                verifyGroup.classList.toggle('hidden', !canAssess);
            }
            if (btnVerify) btnVerify.classList.toggle('hidden', isVerified || isRejected);
            if (btnReject) btnReject.classList.toggle('hidden', isVerified || isRejected);
            if (btnReset) btnReset.classList.toggle('hidden', !isVerified && !isRejected);
        } catch (error) {
            console.warn('[PortalApp] Lỗi đồng bộ nút xác thực trong xem trước chứng từ:', error.message);
        }
    }

    /**
     * Nhân viên thẩm định xác thực / từ chối / đặt lại trạng thái một chứng từ đính kèm
     * @param {string} claimId Mã hồ sơ bồi thường
     * @param {string} documentId Mã chứng từ
     * @param {'VERIFIED'|'REJECTED'|'PENDING'} status Trạng thái xác thực đích
     */
    async function handleVerifyDocument(claimId, documentId, status) {
        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền xác thực chứng từ.', 'error');
                return;
            }
            if (!claimId || !documentId) return;

            let note = '';
            if (status === 'REJECTED') {
                const input = window.prompt(
                    `Nhập lý do từ chối chứng từ ${documentId} (VD: Ảnh mờ, thiếu mã số thuế, sai ngày khám):`,
                    ''
                );
                if (input === null) return; // Người dùng bấm Hủy
                note = input.trim();
                if (!note) {
                    showToast('Vui lòng nhập lý do khi từ chối chứng từ không hợp lệ.', 'warning');
                    return;
                }
            }

            const res = await window.PortalAPI.verifyClaimDocument(claimId, documentId, { status, note });
            showToast(
                res.message || 'Đã cập nhật trạng thái xác thực chứng từ.',
                status === 'REJECTED' ? 'warning' : 'success'
            );

            await openClaimDetailModal(claimId);

            // Nếu hộp thoại xem trước đang mở đúng chứng từ vừa thao tác -> đồng bộ ngay huy hiệu & nút
            const previewDialog = document.getElementById('document-preview-dialog');
            if (
                previewDialog &&
                previewDialog.open &&
                String(DocPreviewState.documentId || '').trim() === String(documentId).trim()
            ) {
                const docs = (AppState.selectedClaimDetail && AppState.selectedClaimDetail.documents) || [];
                const freshDoc = docs.find((d) => String(d.DocumentID || '').trim() === String(documentId).trim()) || {};
                syncDocumentPreviewVerifyUI(freshDoc);
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi xác thực chứng từ:', error.message);
            showToast(`Không thể cập nhật trạng thái chứng từ: ${error.message}`, 'error');
        }
    }

    /**
     * Xác thực đồng loạt tất cả các chứng từ đang chờ xác minh (PENDING) của hồ sơ hiện tại
     * @param {string} claimId Mã hồ sơ bồi thường
     */
    async function handleVerifyAllDocuments(claimId) {
        try {
            if (!hasPermission('ASSESS_CLAIMS')) {
                showToast('Tài khoản của bạn không có quyền xác thực chứng từ.', 'error');
                return;
            }
            const targetId = claimId || AppState.selectedClaimId;
            if (!targetId) return;

            const res = await window.PortalAPI.verifyAllClaimDocuments(targetId);
            showToast(res.message || 'Đã xác thực toàn bộ chứng từ đang chờ xác minh.', 'success');
            await openClaimDetailModal(targetId);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi xác thực đồng loạt chứng từ:', error.message);
            showToast(`Không thể xác thực đồng loạt chứng từ: ${error.message}`, 'error');
        }
    }

    /**
     * Mở hộp thoại xem trước hình ảnh chụp hoặc tài liệu PDF của chứng từ đính kèm
     * @param {string} claimId Mã hồ sơ bồi thường
     * @param {string} documentId Mã chứng từ cần xem
     */
    async function openDocumentPreview(claimId, documentId) {
        try {
            const dialog = document.getElementById('document-preview-dialog');
            const titleEl = document.getElementById('doc-preview-title');
            const metaEl = document.getElementById('doc-preview-meta');
            const sampleBadge = document.getElementById('doc-preview-sample-badge');
            const zoomControls = document.getElementById('doc-preview-zoom-controls');
            const bodyEl = document.getElementById('doc-preview-body');

            if (!dialog || !bodyEl || !claimId || !documentId) return;

            revokeDocumentPreviewUrl();
            DocPreviewState.claimId = claimId;
            DocPreviewState.documentId = documentId;
            DocPreviewState.zoom = 1;

            // Tra cứu metadata chứng từ đang có trong AppState.selectedClaimDetail
            const docs = (AppState.selectedClaimDetail && AppState.selectedClaimDetail.documents) || [];
            const metaDoc = docs.find((d) => String(d.DocumentID || '').trim() === String(documentId).trim()) || {};
            const fallbackName = String(metaDoc.FilePath || documentId).split('/').pop();

            if (titleEl) titleEl.textContent = fallbackName || 'Xem chứng từ đính kèm';
            if (metaEl) {
                const docTypeLabel = metaDoc.DocumentType ? formatDocTypeLabel(metaDoc.DocumentType) : 'Chứng từ';
                const sizeLabel = metaDoc.FileSize ? formatFileSize(metaDoc.FileSize) : '-';
                metaEl.textContent = `${docTypeLabel} · Mã: ${documentId} · Dung lượng: ${sizeLabel}`;
            }
            syncDocumentPreviewVerifyUI(metaDoc);
            if (sampleBadge) sampleBadge.classList.add('hidden');
            if (zoomControls) zoomControls.classList.add('hidden');
            bodyEl.innerHTML = '<div class="doc-preview-state text-muted">Đang tải nội dung chứng từ...</div>';

            if (!dialog.open) {
                dialog.showModal();
            }

            const result = await window.PortalAPI.fetchClaimDocumentBlob(claimId, documentId, { download: false });
            const objectUrl = URL.createObjectURL(result.blob);
            DocPreviewState.objectUrl = objectUrl;
            DocPreviewState.fileName = result.fileName || fallbackName;

            if (titleEl) titleEl.textContent = DocPreviewState.fileName;
            if (sampleBadge) {
                sampleBadge.classList.toggle('hidden', !result.isSample);
            }

            const mime = String(result.contentType || '').toLowerCase();
            if (mime.startsWith('image/')) {
                if (zoomControls) zoomControls.classList.remove('hidden');
                bodyEl.innerHTML = `
                    <div class="doc-preview-image-stage">
                        <img class="doc-preview-image" src="${objectUrl}" alt="${escapeHtml(DocPreviewState.fileName)}" />
                    </div>
                `;
                applyDocumentPreviewZoom(1);
            } else if (mime.includes('pdf')) {
                bodyEl.innerHTML = `
                    <iframe class="doc-preview-frame" src="${objectUrl}" title="${escapeHtml(DocPreviewState.fileName)}"></iframe>
                `;
            } else {
                bodyEl.innerHTML = `
                    <div class="doc-preview-state">
                        <strong>Trình duyệt không hỗ trợ xem trực tiếp định dạng này (${escapeHtml(mime || 'không xác định')}).</strong>
                        <p class="text-muted">Bạn có thể nhấn nút <strong>Tải xuống</strong> để mở tệp trên thiết bị.</p>
                    </div>
                `;
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi mở xem trước chứng từ:', error.message);
            const bodyEl = document.getElementById('doc-preview-body');
            if (bodyEl) {
                bodyEl.innerHTML = `
                    <div class="doc-preview-state">
                        <strong class="text-danger">Không thể tải nội dung chứng từ</strong>
                        <p class="text-muted">${escapeHtml(error.message)}</p>
                    </div>
                `;
            }
            showToast(`Không thể xem chứng từ: ${error.message}`, 'error');
        }
    }

    /**
     * Tải xuống tệp chứng từ đính kèm từ máy chủ Backend
     * @param {string} claimId Mã hồ sơ bồi thường
     * @param {string} documentId Mã chứng từ cần tải
     */
    async function handleDownloadDocument(claimId, documentId) {
        try {
            if (!claimId || !documentId) return;
            const result = await window.PortalAPI.fetchClaimDocumentBlob(claimId, documentId, { download: true });
            const blobUrl = URL.createObjectURL(result.blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = result.fileName || `${documentId}`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải xuống chứng từ:', error.message);
            showToast(`Không thể tải xuống chứng từ: ${error.message}`, 'error');
        }
    }

    // ============================================================================
    // 6. PHÂN HỆ 3: BIỂU MẪU NỘP HỒ SƠ BỒI THƯỜNG MỚI (NEW CLAIM FORM)
    // ============================================================================

    /**
     * Lưu trữ tham chiếu các thành phần Tìm kiếm & Chọn (Searchable Combobox) của form nộp hồ sơ mới
     */
    const NewClaimComboboxes = {
        policy: null,
        provider: null,
        diagnosis: null,
        lastAutoFilledDiagnosis: '',
        isDiagnosisCodeManual: false,
        diagnosisSuggestTimer: null,
        diagnosisSuggestSeq: 0,
        currentIcd10Suggestions: [],
        documentRowSeq: 1
    };

    /**
     * Chuẩn hóa chuỗi tiếng Việt không dấu, chữ thường để hỗ trợ tìm kiếm linh hoạt
     * @param {string} value Chuỗi đầu vào
     * @returns {string}
     */
    function normalizeSearchText(value) {
        return String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .trim();
    }

    /**
     * Khởi tạo thành phần Tìm kiếm & Chọn (Searchable Combobox) tái sử dụng
     * @param {Object} config Cấu hình thành phần
     * @returns {Object|null} Bộ điều khiển combobox
     */
    function createSearchableSelect(config) {
        const rootEl = document.getElementById(config.rootId);
        const hiddenInput = document.getElementById(config.hiddenId);
        const searchInput = document.getElementById(config.inputId);
        const clearBtn = document.getElementById(config.clearId);
        const dropdownEl = document.getElementById(config.dropdownId);

        if (!rootEl || !hiddenInput || !searchInput || !dropdownEl) {
            return null;
        }

        let currentItems = [];
        let activeIndex = -1;
        let selectedItem = null;
        let selectedLabel = '';
        let debounceTimer = null;
        let requestSeq = 0;

        /**
         * Cập nhật trạng thái hiển thị nút xóa và viền đã chọn
         */
        function syncVisualState() {
            const hasValue = Boolean(hiddenInput.value);
            const hasText = Boolean(searchInput.value.trim());
            rootEl.classList.toggle('is-selected', hasValue);
            if (hasValue) {
                rootEl.classList.remove('is-invalid');
                searchInput.setAttribute('aria-invalid', 'false');
            }
            if (clearBtn) {
                clearBtn.classList.toggle('hidden', !hasValue && !hasText);
            }
        }

        /**
         * Đóng danh sách gợi ý
         */
        function closeDropdown() {
            dropdownEl.classList.add('hidden');
            searchInput.setAttribute('aria-expanded', 'false');
            activeIndex = -1;
        }

        /**
         * Mở danh sách gợi ý
         */
        function openDropdown() {
            dropdownEl.classList.remove('hidden');
            searchInput.setAttribute('aria-expanded', 'true');
        }

        /**
         * Highlight dòng đang chọn bằng bàn phím
         */
        function updateActiveOption() {
            const optionEls = dropdownEl.querySelectorAll('.searchable-select-option');
            optionEls.forEach((el, idx) => {
                const isActive = idx === activeIndex;
                el.classList.toggle('is-active', isActive);
                if (isActive) {
                    el.scrollIntoView({ block: 'nearest' });
                }
            });
        }

        /**
         * Chọn một mục từ danh sách kết quả
         * @param {Object} item Mục được chọn
         * @param {Object} [opts={}] Tùy chọn ({ silent: boolean })
         */
        function selectItem(item, opts = {}) {
            if (!item) return;
            selectedItem = item;
            const val = String(config.getValue(item) || '').trim();
            const label = String(config.getDisplayLabel(item) || '').trim();
            selectedLabel = label;
            hiddenInput.value = val;
            searchInput.value = label;
            syncVisualState();
            closeDropdown();
            if (!opts.silent && typeof config.onSelect === 'function') {
                config.onSelect(item);
            }
        }

        /**
         * Xóa lựa chọn hiện tại
         * @param {Object} [opts={}] ({ focus: boolean, silent: boolean })
         */
        function clearSelection(opts = {}) {
            selectedItem = null;
            selectedLabel = '';
            hiddenInput.value = '';
            searchInput.value = '';
            rootEl.classList.remove('is-invalid');
            searchInput.setAttribute('aria-invalid', 'false');
            syncVisualState();
            closeDropdown();
            if (!opts.silent && typeof config.onClear === 'function') {
                config.onClear();
            }
            if (opts.focus) {
                searchInput.focus();
            }
        }

        /**
         * Kết xuất danh sách gợi ý trong dropdown
         * @param {Array<Object>} items Danh sách mục
         * @param {string} keyword Từ khóa đang tìm
         */
        function renderDropdown(items, keyword) {
            currentItems = Array.isArray(items) ? items : [];
            activeIndex = currentItems.length > 0 ? 0 : -1;

            if (currentItems.length === 0) {
                const emptyText = keyword
                    ? config.emptyText || 'Không tìm thấy kết quả phù hợp.'
                    : config.hintText || 'Nhập từ khóa để tìm kiếm...';
                dropdownEl.innerHTML = `<div class="searchable-select-empty">${escapeHtml(emptyText)}</div>`;
                openDropdown();
                return;
            }

            const chosenVal = hiddenInput.value;
            const hintHtml = !keyword && config.hintText
                ? `<div class="searchable-select-hint">${escapeHtml(config.hintText)}</div>`
                : '';

            dropdownEl.innerHTML =
                hintHtml +
                currentItems
                    .map((item, idx) => {
                        const val = String(config.getValue(item) || '').trim();
                        const isChosen = Boolean(chosenVal && val === chosenVal);
                        const activeClass = idx === activeIndex ? 'is-active' : '';
                        const chosenClass = isChosen ? 'is-chosen' : '';
                        return `
                            <button type="button"
                                class="searchable-select-option ${activeClass} ${chosenClass}"
                                role="option"
                                aria-selected="${isChosen ? 'true' : 'false'}"
                                data-option-index="${idx}">
                                ${config.renderOption(item)}
                            </button>
                        `;
                    })
                    .join('');

            openDropdown();
        }

        /**
         * Thực thi tìm kiếm dữ liệu (hỗ trợ cả đồng bộ và bất đồng bộ)
         * @param {string} keyword Từ khóa tìm kiếm
         */
        async function executeSearch(keyword) {
            const seq = ++requestSeq;
            try {
                dropdownEl.innerHTML = '<div class="searchable-select-empty">Đang tìm kiếm...</div>';
                openDropdown();

                const results = await config.searchItems(keyword);
                if (seq !== requestSeq) return; // Bỏ qua kết quả cũ nếu người dùng đã gõ tiếp
                renderDropdown(results, keyword);
            } catch (error) {
                if (seq !== requestSeq) return;
                console.error(`[SearchableSelect:${config.rootId}] Lỗi tìm kiếm:`, error.message);
                dropdownEl.innerHTML =
                    '<div class="searchable-select-empty">Không thể tải dữ liệu tìm kiếm. Vui lòng thử lại.</div>';
                openDropdown();
            }
        }

        /**
         * Kích hoạt tìm kiếm có debounce
         * @param {string} keyword Từ khóa
         * @param {boolean} [immediate=false] Chạy ngay không chờ debounce
         */
        function triggerSearch(keyword, immediate = false) {
            if (debounceTimer) {
                window.clearTimeout(debounceTimer);
                debounceTimer = null;
            }
            if (immediate) {
                executeSearch(keyword);
                return;
            }
            const delay = typeof config.debounceMs === 'number' ? config.debounceMs : 200;
            debounceTimer = window.setTimeout(() => {
                executeSearch(keyword);
            }, delay);
        }

        // Gõ tìm kiếm
        searchInput.addEventListener('input', () => {
            const currentText = searchInput.value;
            if (selectedItem && currentText !== selectedLabel) {
                selectedItem = null;
                selectedLabel = '';
                hiddenInput.value = '';
                if (typeof config.onClear === 'function') {
                    config.onClear();
                }
            }
            syncVisualState();
            triggerSearch(currentText.trim(), false);
        });

        // Focus mở gợi ý tìm kiếm
        searchInput.addEventListener('focus', () => {
            const kw = hiddenInput.value ? '' : searchInput.value.trim();
            triggerSearch(kw, true);
        });

        // Điều hướng bàn phím
        searchInput.addEventListener('keydown', (e) => {
            const isOpen = !dropdownEl.classList.contains('hidden');
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (!isOpen) {
                    triggerSearch(hiddenInput.value ? '' : searchInput.value.trim(), true);
                    return;
                }
                if (currentItems.length > 0) {
                    activeIndex = (activeIndex + 1) % currentItems.length;
                    updateActiveOption();
                }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (!isOpen || currentItems.length === 0) return;
                activeIndex = (activeIndex - 1 + currentItems.length) % currentItems.length;
                updateActiveOption();
            } else if (e.key === 'Enter') {
                if (e.isComposing) return;
                if (isOpen && activeIndex >= 0 && currentItems[activeIndex]) {
                    e.preventDefault();
                    selectItem(currentItems[activeIndex]);
                }
            } else if (e.key === 'Escape') {
                if (isOpen) {
                    e.preventDefault();
                    closeDropdown();
                }
            }
        });

        // Click chọn mục trong dropdown (dùng mousedown để không bị blur trước khi chọn)
        dropdownEl.addEventListener('mousedown', (e) => {
            const optionBtn = e.target.closest('.searchable-select-option');
            if (!optionBtn) return;
            e.preventDefault();
            const idx = Number(optionBtn.getAttribute('data-option-index'));
            if (!Number.isNaN(idx) && currentItems[idx]) {
                selectItem(currentItems[idx]);
            }
        });

        // Nút xóa lựa chọn nhanh
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                clearSelection({ focus: true });
                triggerSearch('', true);
            });
        }

        // Click ra ngoài đóng dropdown
        document.addEventListener('click', (e) => {
            if (!rootEl.contains(e.target)) {
                closeDropdown();
            }
        });

        syncVisualState();

        return {
            selectItem,
            clear: clearSelection,
            getValue: () => hiddenInput.value.trim(),
            getSelectedItem: () => selectedItem,
            markInvalid: () => {
                rootEl.classList.add('is-invalid');
                searchInput.setAttribute('aria-invalid', 'true');
                searchInput.focus();
                triggerSearch(searchInput.value.trim(), true);
            },
            clearInvalid: () => {
                rootEl.classList.remove('is-invalid');
                searchInput.setAttribute('aria-invalid', 'false');
            }
        };
    }

    /**
     * Cập nhật khung tóm tắt gọn thông tin khách hàng / hợp đồng tại mục Thông tin chung
     * @param {Object|null} policy Bản ghi hợp đồng đã chọn (hoặc null để ẩn khung)
     */
    function updateNewClaimPolicySummary(policy) {
        try {
            const summaryCard = document.getElementById('new-claim-policy-summary');
            const nameEl = document.getElementById('summary-customer-name');
            const numberEl = document.getElementById('summary-policy-number');
            const insurerEl = document.getElementById('summary-insurer-name');
            if (!summaryCard) return;

            if (!policy) {
                summaryCard.classList.add('hidden');
                if (nameEl) nameEl.textContent = '—';
                if (numberEl) numberEl.textContent = '—';
                if (insurerEl) insurerEl.textContent = '—';
                return;
            }

            if (nameEl) nameEl.textContent = policy.CustomerName || '—';
            if (numberEl) numberEl.textContent = policy.PolicyNumber || policy.PolicyID || '—';
            if (insurerEl) insurerEl.textContent = policy.InsurerName || '—';
            summaryCard.classList.remove('hidden');
        } catch (error) {
            console.error('[PortalApp] Lỗi cập nhật khung tóm tắt hợp đồng:', error.message);
        }
    }

    /**
     * Hiển thị hàng chip gợi ý nhanh mã ICD-10 dựa trên nội dung chẩn đoán
     * @param {Array<Object>} items Danh sách mã ICD-10 gợi ý
     */
    function renderIcd10Suggestions(items) {
        try {
            const barEl = document.getElementById('icd10-suggestions-bar');
            const listEl = document.getElementById('icd10-suggestions-list');
            if (!barEl || !listEl) return;

            const safeItems = Array.isArray(items) ? items : [];
            NewClaimComboboxes.currentIcd10Suggestions = safeItems;

            if (safeItems.length === 0) {
                listEl.innerHTML = '';
                barEl.classList.add('hidden');
                return;
            }

            const selectedCode = document.getElementById('claim-diagnosis-code')?.value.trim().toUpperCase() || '';
            listEl.innerHTML = safeItems
                .slice(0, 4)
                .map((item, idx) => {
                    const isSelected = Boolean(selectedCode && item.code.toUpperCase() === selectedCode);
                    return `
                        <button type="button"
                            class="icd10-suggestion-chip ${isSelected ? 'is-selected' : ''}"
                            data-suggestion-index="${idx}"
                            title="${escapeHtml(`${item.code} - ${item.name}`)}">
                            <span class="icd10-chip-code">${escapeHtml(item.code)}</span>
                            <span class="icd10-chip-name">${escapeHtml(item.name)}</span>
                        </button>
                    `;
                })
                .join('');
            barEl.classList.remove('hidden');
        } catch (error) {
            console.error('[PortalApp] Lỗi hiển thị chip gợi ý ICD-10:', error.message);
        }
    }

    /**
     * Xóa và ẩn thanh gợi ý nhanh mã ICD-10
     */
    function clearIcd10Suggestions() {
        try {
            if (NewClaimComboboxes.diagnosisSuggestTimer) {
                window.clearTimeout(NewClaimComboboxes.diagnosisSuggestTimer);
                NewClaimComboboxes.diagnosisSuggestTimer = null;
            }
            NewClaimComboboxes.diagnosisSuggestSeq += 1;
            NewClaimComboboxes.currentIcd10Suggestions = [];
            renderIcd10Suggestions([]);
        } catch (error) {
            console.error('[PortalApp] Lỗi xóa thanh gợi ý ICD-10:', error.message);
        }
    }

    /**
     * Tự động dự đoán và gợi ý mã bệnh ICD-10 khi người dùng nhập Chẩn đoán
     * @param {string} diagnosisText Nội dung chẩn đoán người dùng nhập
     */
    function scheduleIcd10SuggestionFromDiagnosis(diagnosisText) {
        try {
            if (NewClaimComboboxes.diagnosisSuggestTimer) {
                window.clearTimeout(NewClaimComboboxes.diagnosisSuggestTimer);
                NewClaimComboboxes.diagnosisSuggestTimer = null;
            }

            const trimmed = String(diagnosisText || '').trim();
            if (trimmed.length < 2) {
                clearIcd10Suggestions();
                if (!NewClaimComboboxes.isDiagnosisCodeManual) {
                    NewClaimComboboxes.diagnosis?.clear({ silent: true });
                }
                return;
            }

            const seq = ++NewClaimComboboxes.diagnosisSuggestSeq;
            NewClaimComboboxes.diagnosisSuggestTimer = window.setTimeout(async () => {
                try {
                    const res = await window.PortalAPI.suggestIcd10(trimmed, 5);
                    if (seq !== NewClaimComboboxes.diagnosisSuggestSeq) return;

                    const suggestions = Array.isArray(res.data) ? res.data : [];
                    if (
                        suggestions.length > 0 &&
                        !NewClaimComboboxes.isDiagnosisCodeManual &&
                        (suggestions[0].confidence === 'high' || suggestions[0].confidence === 'medium')
                    ) {
                        NewClaimComboboxes.diagnosis?.selectItem(suggestions[0], { silent: true });
                    }
                    renderIcd10Suggestions(suggestions);
                } catch (err) {
                    if (seq !== NewClaimComboboxes.diagnosisSuggestSeq) return;
                    console.warn('[PortalApp] Không thể tự gợi ý mã ICD-10:', err.message);
                }
            }, 300);
        } catch (error) {
            console.error('[PortalApp] Lỗi lập lịch gợi ý ICD-10:', error.message);
        }
    }

    /**
     * Khởi tạo 3 bộ Tìm kiếm & Chọn cho Biểu mẫu Nộp hồ sơ mới (Hợp đồng, Cơ sở y tế, Mã bệnh ICD-10)
     */
    function initNewClaimComboboxes() {
        // 1. Combobox Hợp đồng (tối giản, bỏ thông tin trạng thái)
        if (!NewClaimComboboxes.policy) {
            NewClaimComboboxes.policy = createSearchableSelect({
                rootId: 'claim-policy-combobox',
                hiddenId: 'claim-policy-id',
                inputId: 'claim-policy-search',
                clearId: 'claim-policy-clear',
                dropdownId: 'claim-policy-dropdown',
                debounceMs: 180,
                emptyText: 'Không tìm thấy hợp đồng bảo hiểm phù hợp.',
                getValue: (p) => p.PolicyID,
                getDisplayLabel: (p) => `${p.CustomerName || ''} — ${p.PolicyNumber || p.PolicyID}`.trim(),
                renderOption: (p) => {
                    const subParts = [p.InsurerName, p.IdentityNumber ? `CCCD: ${p.IdentityNumber}` : ''].filter(Boolean);
                    return `
                        <div class="searchable-select-option-head">
                            <span class="searchable-select-option-title">${escapeHtml(p.CustomerName || '')} — ${escapeHtml(p.PolicyNumber || p.PolicyID)}</span>
                        </div>
                        <div class="searchable-select-option-sub">${escapeHtml(subParts.join(' • '))}</div>
                    `;
                },
                searchItems: async (keyword) => {
                    try {
                        // Đảm bảo đã có dữ liệu hợp đồng trong AppState
                        if (!Array.isArray(AppState.policies) || AppState.policies.length === 0) {
                            const res = await window.PortalAPI.getPolicies();
                            AppState.policies = res.data || [];
                        }
                        const kw = normalizeSearchText(keyword);
                        if (!kw) {
                            return AppState.policies.slice(0, 8);
                        }
                        const tokens = kw.split(/\s+/).filter(Boolean);
                        const matched = AppState.policies.filter((p) => {
                            const hay = normalizeSearchText(
                                `${p.PolicyID || ''} ${p.PolicyNumber || ''} ${p.InsurerPolicyNumber || ''} ${p.CustomerName || ''} ${p.IdentityNumber || ''} ${p.InsurerName || ''}`
                            );
                            return tokens.every((tok) => hay.includes(tok));
                        });
                        return matched.slice(0, 12);
                    } catch (error) {
                        console.error('[PortalApp] Lỗi tìm kiếm hợp đồng:', error.message);
                        throw error;
                    }
                },
                onSelect: (policy) => {
                    updateNewClaimPolicySummary(policy);
                },
                onClear: () => {
                    updateNewClaimPolicySummary(null);
                }
            });
        }

        // 2. Combobox Cơ sở y tế
        if (!NewClaimComboboxes.provider) {
            NewClaimComboboxes.provider = createSearchableSelect({
                rootId: 'claim-provider-combobox',
                hiddenId: 'claim-provider-id',
                inputId: 'claim-provider-search',
                clearId: 'claim-provider-clear',
                dropdownId: 'claim-provider-dropdown',
                debounceMs: 180,
                emptyText: 'Không tìm thấy cơ sở y tế phù hợp.',
                getValue: (pr) => pr.ProviderID,
                getDisplayLabel: (pr) => pr.ProviderName || pr.ProviderID,
                renderOption: (pr) => {
                    const subParts = [pr.ProviderType, pr.Address].filter(Boolean);
                    return `
                        <div class="searchable-select-option-head">
                            <span class="searchable-select-option-title">${escapeHtml(pr.ProviderName || pr.ProviderID)}</span>
                        </div>
                        <div class="searchable-select-option-sub">${escapeHtml(subParts.join(' • '))}</div>
                    `;
                },
                searchItems: async (keyword) => {
                    try {
                        if (!Array.isArray(AppState.providers) || AppState.providers.length === 0) {
                            const res = await window.PortalAPI.getProviders();
                            AppState.providers = res.data || [];
                        }
                        const kw = normalizeSearchText(keyword);
                        if (!kw) {
                            return AppState.providers.slice(0, 8);
                        }
                        const tokens = kw.split(/\s+/).filter(Boolean);
                        const matched = AppState.providers.filter((pr) => {
                            const hay = normalizeSearchText(
                                `${pr.ProviderID || ''} ${pr.ProviderName || ''} ${pr.ProviderType || ''} ${pr.Address || ''} ${pr.Phone || ''}`
                            );
                            return tokens.every((tok) => hay.includes(tok));
                        });
                        return matched.slice(0, 12);
                    } catch (error) {
                        console.error('[PortalApp] Lỗi tìm kiếm cơ sở y tế:', error.message);
                        throw error;
                    }
                }
            });
        }

        // 3. Combobox Mã bệnh (ICD-10) quy định sẵn
        if (!NewClaimComboboxes.diagnosis) {
            NewClaimComboboxes.diagnosis = createSearchableSelect({
                rootId: 'claim-diagnosis-combobox',
                hiddenId: 'claim-diagnosis-code',
                inputId: 'claim-diagnosis-search',
                clearId: 'claim-diagnosis-clear',
                dropdownId: 'claim-diagnosis-dropdown',
                debounceMs: 200,
                emptyText: 'Không tìm thấy mã bệnh ICD-10 phù hợp trong danh mục quy định.',
                getValue: (item) => item.code,
                getDisplayLabel: (item) => `${item.code} - ${item.name}`,
                renderOption: (item) => `
                    <div class="searchable-select-option-head">
                        <span class="searchable-select-option-title">${escapeHtml(item.name)}</span>
                        <span class="searchable-select-tag tag-primary">${escapeHtml(item.code)}</span>
                    </div>
                    <div class="searchable-select-option-sub">Nhóm bệnh: ${escapeHtml(item.group || 'Chung')}</div>
                `,
                searchItems: async (keyword) => {
                    try {
                        const res = await window.PortalAPI.getIcd10Codes({ keyword, limit: 15 });
                        return res.data || [];
                    } catch (error) {
                        console.error('[PortalApp] Lỗi tra cứu mã bệnh ICD-10:', error.message);
                        throw error;
                    }
                },
                onSelect: (item) => {
                    // Đánh dấu người dùng đã chủ động chọn mã ICD-10 để không bị tự động ghi đè
                    NewClaimComboboxes.isDiagnosisCodeManual = true;
                    // Tự động gợi ý điền ô Chẩn đoán nếu đang trống hoặc đang giữ gợi ý cũ (vẫn cho phép người dùng sửa tự do)
                    const descInput = document.getElementById('claim-diagnosis-desc');
                    if (descInput && item && item.name) {
                        const currentDesc = descInput.value.trim();
                        if (!currentDesc || currentDesc === NewClaimComboboxes.lastAutoFilledDiagnosis) {
                            descInput.value = item.name;
                            NewClaimComboboxes.lastAutoFilledDiagnosis = item.name;
                        }
                    }
                    if (NewClaimComboboxes.currentIcd10Suggestions.length > 0) {
                        renderIcd10Suggestions(NewClaimComboboxes.currentIcd10Suggestions);
                    }
                },
                onClear: () => {
                    NewClaimComboboxes.isDiagnosisCodeManual = false;
                    if (NewClaimComboboxes.currentIcd10Suggestions.length > 0) {
                        renderIcd10Suggestions(NewClaimComboboxes.currentIcd10Suggestions);
                    }
                }
            });
        }
    }

    /**
     * Chuẩn bị dữ liệu danh mục Hợp đồng, Cơ sở y tế và ngày mặc định cho Form nộp hồ sơ mới
     */
    async function prepareNewClaimForm() {
        try {
            initNewClaimComboboxes();

            const [polRes, provRes] = await Promise.all([
                window.PortalAPI.getPolicies(),
                window.PortalAPI.getProviders()
            ]);

            AppState.policies = polRes.data || [];
            AppState.providers = provRes.data || [];

            // Đặt ngày mặc định là hôm nay nếu chưa có
            const today = new Date().toISOString().slice(0, 10);
            const incidentDateInput = document.getElementById('claim-incident-date');
            const admissionDateInput = document.getElementById('claim-admission-date');
            if (incidentDateInput && !incidentDateInput.value) incidentDateInput.value = today;
            if (admissionDateInput && !admissionDateInput.value) admissionDateInput.value = today;

            recalculateNewClaimTotal();
        } catch (error) {
            console.error('[PortalApp] Lỗi chuẩn bị form nộp hồ sơ mới:', error.message);
        }
    }

    /**
     * Thêm một dòng khoản mục chi phí mới vào bảng kê chi phí động
     */
    function addExpenseRow() {
        try {
            const tbody = document.getElementById('expense-rows-tbody');
            if (!tbody) return;

            const tr = document.createElement('tr');
            tr.className = 'expense-row';
            tr.innerHTML = `
                <td>
                    <input
                        type="text"
                        class="form-input expense-type-input"
                        placeholder="VD: Xét nghiệm sinh hóa máu / Chụp X-Quang"
                        required
                    />
                </td>
                <td>
                    <select class="form-select expense-benefit-input">
                        <option value="OUT_EXAM">Khám ngoại trú</option>
                        <option value="OUT_DRUG">Thuốc theo toa</option>
                        <option value="OUT_TEST" selected>Xét nghiệm / Chẩn đoán hình ảnh</option>
                        <option value="IN_HOSP">Viện phí nội trú</option>
                        <option value="SURGERY">Phẫu thuật</option>
                    </select>
                </td>
                <td>
                    <input
                        type="number"
                        class="form-input text-right expense-amount-input"
                        min="0"
                        step="10000"
                        value="350000"
                        required
                    />
                </td>
                <td class="text-center">
                    <button type="button" class="btn btn-danger-ghost btn-sm btn-remove-expense" title="Xóa dòng">✕</button>
                </td>
            `;
            tbody.appendChild(tr);
            recalculateNewClaimTotal();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi thêm dòng chi phí:', error.message);
        }
    }

    /**
     * Thêm một dòng chứng từ đính kèm mới vào biểu mẫu nộp hồ sơ (tối đa 10 tệp)
     * @param {string} [defaultDocType='MEDICAL_PRESCRIPTION'] Loại chứng từ mặc định của dòng mới
     */
    function addDocumentRow(defaultDocType = 'MEDICAL_PRESCRIPTION') {
        try {
            const container = document.getElementById('document-rows-container');
            if (!container) return;

            const currentRows = container.querySelectorAll('.document-upload-row');
            if (currentRows.length >= 10) {
                showToast('Mỗi hồ sơ chỉ hỗ trợ đính kèm tối đa 10 tệp chứng từ trong một lần nộp.', 'warning');
                return;
            }

            NewClaimComboboxes.documentRowSeq += 1;
            const seq = NewClaimComboboxes.documentRowSeq;
            const typeId = `new-claim-doc-type-${seq}`;
            const fileId = `new-claim-file-${seq}`;
            const customId = `new-claim-doc-custom-${seq}`;

            const rowEl = document.createElement('div');
            rowEl.className = 'document-upload-row';
            rowEl.innerHTML = `
                <div class="form-field">
                    <label for="${typeId}" class="form-label">Loại chứng từ <span class="required" aria-hidden="true">*</span></label>
                    <select id="${typeId}" class="form-select new-claim-doc-type" required>
                        <option value="FINANCIAL_INVOICE" ${defaultDocType === 'FINANCIAL_INVOICE' ? 'selected' : ''}>Hóa đơn tài chính</option>
                        <option value="MEDICAL_PRESCRIPTION" ${defaultDocType === 'MEDICAL_PRESCRIPTION' ? 'selected' : ''}>Toa thuốc</option>
                        <option value="DISCHARGE_SUMMARY" ${defaultDocType === 'DISCHARGE_SUMMARY' ? 'selected' : ''}>Giấy ra viện</option>
                        <option value="TEST_RESULT" ${defaultDocType === 'TEST_RESULT' ? 'selected' : ''}>Kết quả xét nghiệm</option>
                        <option value="OTHER" ${defaultDocType === 'OTHER' ? 'selected' : ''}>Khác</option>
                    </select>
                </div>
                <div class="form-field">
                    <label for="${fileId}" class="form-label">Chọn tệp (PDF, JPG, PNG, DOC) <span class="required" aria-hidden="true">*</span></label>
                    <input type="file" id="${fileId}" class="form-input new-claim-file-input"
                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" aria-invalid="false" required />
                </div>
                <div class="document-upload-row-action">
                    <button type="button" class="btn btn-danger-ghost btn-sm btn-remove-document"
                        title="Xóa chứng từ" aria-label="Xóa dòng chứng từ">✕</button>
                </div>
                <div class="form-field new-claim-doc-custom-wrap ${defaultDocType === 'OTHER' ? '' : 'hidden'}">
                    <label for="${customId}" class="form-label">Tên chứng từ khác <span class="required" aria-hidden="true">*</span></label>
                    <input type="text" id="${customId}" class="form-input new-claim-doc-custom-input"
                        maxlength="50" placeholder="VD: Bảng kê chi tiết thuốc, Bản sao Giấy chứng sinh..." />
                </div>
            `;
            container.appendChild(rowEl);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi thêm dòng chứng từ:', error.message);
        }
    }

    /**
     * Đặt lại khu vực chứng từ đính kèm về 1 dòng mặc định sạch sẽ
     */
    function resetDocumentRows() {
        try {
            const container = document.getElementById('document-rows-container');
            if (!container) return;
            container.innerHTML = '';
            NewClaimComboboxes.documentRowSeq = 0;
            addDocumentRow('FINANCIAL_INVOICE');
        } catch (error) {
            console.error('[PortalApp] Lỗi khi đặt lại danh sách chứng từ:', error.message);
        }
    }

    /**
     * Tính lại tổng số tiền yêu cầu bồi thường tự động từ các dòng chi phí
     * @returns {number} Tổng số tiền
     */
    function recalculateNewClaimTotal() {
        try {
            const amountInputs = document.querySelectorAll('#expense-rows-tbody .expense-amount-input');
            let sum = 0;
            amountInputs.forEach((input) => {
                const val = Number(input.value || 0);
                if (!Number.isNaN(val) && val > 0) {
                    sum += val;
                }
            });

            const totalEl = document.getElementById('new-claim-total-amount');
            if (totalEl) {
                totalEl.textContent = formatCurrency(sum);
            }
            return sum;
        } catch (error) {
            console.error('[PortalApp] Lỗi tính tổng chi phí:', error.message);
            return 0;
        }
    }

    /**
     * Xử lý sự kiện gửi Form nộp hồ sơ bồi thường mới
     * @param {Event} event Sự kiện submit form
     */
    async function handleCreateNewClaim(event) {
        event.preventDefault();
        try {
            const policyId = document.getElementById('claim-policy-id')?.value.trim() || '';
            const providerId = document.getElementById('claim-provider-id')?.value.trim() || '';
            const claimType = document.getElementById('claim-type')?.value || 'OUTPATIENT';
            const diagnosisCode = document.getElementById('claim-diagnosis-code')?.value.trim() || '';
            const diagnosisDescription = document.getElementById('claim-diagnosis-desc')?.value.trim() || '';
            const incidentDate = document.getElementById('claim-incident-date')?.value || '';
            const admissionDate = document.getElementById('claim-admission-date')?.value || incidentDate;
            const dischargeDate = document.getElementById('claim-discharge-date')?.value || '';
            const description = document.getElementById('claim-description')?.value.trim() || '';

            if (!policyId) {
                showToast('Vui lòng tìm kiếm và chọn một Hợp đồng bảo hiểm từ danh sách.', 'warning');
                NewClaimComboboxes.policy?.markInvalid();
                return;
            }
            if (!providerId) {
                showToast('Vui lòng tìm kiếm và chọn một Cơ sở y tế từ danh sách.', 'warning');
                NewClaimComboboxes.provider?.markInvalid();
                return;
            }
            if (!diagnosisCode) {
                showToast('Vui lòng tìm kiếm và chọn Mã bệnh (ICD-10) từ danh mục quy định sẵn.', 'warning');
                NewClaimComboboxes.diagnosis?.markInvalid();
                return;
            }
            if (!diagnosisDescription) {
                showToast('Vui lòng nhập nội dung Chẩn đoán y khoa.', 'warning');
                document.getElementById('claim-diagnosis-desc')?.focus();
                return;
            }
            if (!incidentDate) {
                showToast('Vui lòng chọn Ngày khám / xảy ra sự kiện bảo hiểm.', 'warning');
                document.getElementById('claim-incident-date')?.focus();
                return;
            }
            const todayIso = new Date().toISOString().slice(0, 10);
            if (incidentDate > todayIso) {
                showToast('Ngày khám / xảy ra sự kiện bảo hiểm không được lớn hơn ngày hiện tại.', 'warning');
                document.getElementById('claim-incident-date')?.focus();
                return;
            }
            if (admissionDate && admissionDate > todayIso) {
                showToast('Ngày nhập viện không được lớn hơn ngày hiện tại.', 'warning');
                document.getElementById('claim-admission-date')?.focus();
                return;
            }
            if (dischargeDate && dischargeDate < admissionDate) {
                showToast('Ngày xuất viện không được nhỏ hơn ngày nhập viện.', 'warning');
                document.getElementById('claim-discharge-date')?.focus();
                return;
            }
            if (!description) {
                showToast('Vui lòng nhập Ghi chú / mô tả yêu cầu bồi thường.', 'warning');
                document.getElementById('claim-description')?.focus();
                return;
            }

            // Thu thập toàn bộ danh sách tệp chứng từ đính kèm (tối thiểu 1 tệp, hỗ trợ nhiều tệp)
            const documentRowEls = document.querySelectorAll('#document-rows-container .document-upload-row');
            const documents = [];
            for (const rowEl of documentRowEls) {
                const fileInput = rowEl.querySelector('.new-claim-file-input');
                const docTypeEl = rowEl.querySelector('.new-claim-doc-type');
                const customInput = rowEl.querySelector('.new-claim-doc-custom-input');
                const selectedType = docTypeEl ? docTypeEl.value : 'FINANCIAL_INVOICE';
                const customName = customInput ? customInput.value.trim() : '';

                if (selectedType === 'OTHER' && !customName) {
                    showToast('Vui lòng nhập tên chứng từ khi chọn "Khác".', 'warning');
                    customInput?.focus();
                    return;
                }

                const pickedFile = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
                if (!pickedFile) {
                    if (fileInput) {
                        fileInput.setAttribute('aria-invalid', 'true');
                        fileInput.focus();
                    }
                    showToast('Vui lòng chọn tệp cho tất cả dòng chứng từ (hoặc xóa dòng chưa dùng).', 'warning');
                    return;
                }
                if (fileInput) fileInput.setAttribute('aria-invalid', 'false');
                documents.push({
                    file: pickedFile,
                    documentType: selectedType === 'OTHER' && customName ? customName : selectedType
                });
            }

            if (documents.length === 0) {
                showToast('Vui lòng đính kèm tối thiểu 1 tệp chứng từ trước khi nộp hồ sơ mới.', 'warning');
                return;
            }

            // Thu thập danh sách khoản mục chi phí
            const expenseRows = document.querySelectorAll('#expense-rows-tbody .expense-row');
            const expenses = [];
            expenseRows.forEach((row) => {
                const expType = row.querySelector('.expense-type-input')?.value.trim() || '';
                const benefitCode = row.querySelector('.expense-benefit-input')?.value || 'OUT_EXAM';
                const reqAmt = Number(row.querySelector('.expense-amount-input')?.value || 0);
                if (expType && reqAmt > 0) {
                    expenses.push({
                        expenseType: expType,
                        ExpenseType: expType,
                        benefitCode,
                        BenefitCode: benefitCode,
                        requestedAmount: reqAmt,
                        RequestedAmount: reqAmt
                    });
                }
            });

            if (expenses.length === 0) {
                showToast('Vui lòng thêm ít nhất một khoản mục chi phí hợp lệ lớn hơn 0 đ.', 'warning');
                return;
            }

            const totalClaimAmount = expenses.reduce((s, item) => s + item.requestedAmount, 0);
            const createdBy =
                (AppState.currentUser && (AppState.currentUser.EmployeeID || AppState.currentUser.AccountID)) ||
                null;

            const payload = {
                policyId,
                providerId,
                claimType,
                treatmentType: claimType,
                diagnosisCode,
                diagnosisDescription,
                incidentDate,
                admissionDate,
                dischargeDate: dischargeDate || null,
                description,
                claimAmount: totalClaimAmount,
                createdBy,
                expenses
            };

            const submitBtn = document.getElementById('btn-submit-new-claim');
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.dataset.originalText = submitBtn.textContent;
                submitBtn.textContent = 'Đang nộp...';
            }

            try {
                const res = await window.PortalAPI.createClaim(payload, documents);
                const createdClaim = res.data || {};
                const newClaimId = createdClaim.ClaimID || createdClaim.claimId;

                showToast(res.message || 'Nộp hồ sơ bồi thường mới thành công!', 'success');

                // Đặt lại lựa chọn tìm kiếm và danh sách chứng từ để lần nộp tiếp theo luôn sạch sẽ
                NewClaimComboboxes.policy?.clear({ silent: true });
                NewClaimComboboxes.provider?.clear({ silent: true });
                NewClaimComboboxes.diagnosis?.clear({ silent: true });
                NewClaimComboboxes.lastAutoFilledDiagnosis = '';
                NewClaimComboboxes.isDiagnosisCodeManual = false;
                updateNewClaimPolicySummary(null);
                clearIcd10Suggestions();
                resetDocumentRows();

                const descElAfterSubmit = document.getElementById('claim-diagnosis-desc');
                if (descElAfterSubmit) descElAfterSubmit.value = '';

                // Chuyển sang phân hệ Quản lý Hồ sơ và mở ngay Modal chi tiết hồ sơ vừa tạo
                await switchTab('tab-claims');
                if (newClaimId) {
                    await openClaimDetailModal(newClaimId);
                }
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = submitBtn.dataset.originalText || 'Nộp hồ sơ';
                }
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi nộp hồ sơ bồi thường mới:', error.message);
            showToast(`Không thể nộp hồ sơ: ${error.message}`, 'error');
        }
    }

    // ============================================================================
    // 7. PHÂN HỆ 4: DANH MỤC HỆ THỐNG (CSYT, DNBH, HỢP ĐỒNG)
    // ============================================================================

    /**
     * Tải đồng thời cả 3 danh mục hệ thống (Providers, Insurers, Policies)
     */
    async function loadAllCatalogs() {
        try {
            await Promise.all([loadCatalogProviders(), loadCatalogInsurers(), loadCatalogPolicies()]);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải danh mục hệ thống:', error.message);
        }
    }

    /**
     * Tải và hiển thị danh mục Cơ sở Y tế (HealthcareProvider)
     */
    async function loadCatalogProviders() {
        try {
            const cashlessEl = document.getElementById('filter-provider-cashless');
            const kwEl = document.getElementById('filter-provider-keyword');

            const res = await window.PortalAPI.getProviders({
                isCashless: cashlessEl ? cashlessEl.value : '',
                keyword: kwEl ? kwEl.value.trim() : ''
            });
            AppState.providers = res.data || [];
            AppState.pagination.providers = 1;
            renderProvidersTable();
        } catch (error) {
            console.error('[PortalApp] Lỗi tải danh mục CSYT:', error.message);
        }
    }

    /**
     * Render nút xóa dạng biểu tượng thùng rác màu đỏ gọn gàng ở cuối mỗi dòng danh mục
     * @param {string} action Tên hành động data-action
     * @param {string} idAttr Tên thuộc tính data-* chứa mã bản ghi
     * @param {string} idValue Mã bản ghi đã escape
     * @param {string} label Nhãn mô tả cho tooltip và trình đọc màn hình
     * @returns {string}
     */
    function renderCatalogDeleteButton(action, idAttr, idValue, label) {
        const safeLabel = escapeHtml(label || 'Xóa');
        return `
            <button
                type="button"
                class="btn-icon-delete"
                data-action="${action}"
                ${idAttr}="${idValue}"
                title="${safeLabel}"
                aria-label="${safeLabel}"
            >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                    <path d="M10 11v6"></path>
                    <path d="M14 11v6"></path>
                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                </svg>
            </button>
        `;
    }

    /**
     * Render bảng Cơ sở Y tế theo trang hiện tại
     */
    function renderProvidersTable() {
        const tbody = document.getElementById('catalog-providers-tbody');
        if (!tbody) return;

        const providers = AppState.providers || [];
        const canManageCatalogs = hasPermission('MANAGE_CATALOGS');
        if (providers.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-muted">Không tìm thấy cơ sở y tế phù hợp.</td>
                </tr>
            `;
            renderPaginationControls('providers-pagination', 'providers', { totalItems: 0 }, renderProvidersTable);
            return;
        }

        const meta = getPaginatedSlice(providers, 'providers');

        tbody.innerHTML = meta.pageItems
            .map((p) => {
                const isCashless = Boolean(p.IsCashlessNetwork);
                const provId = escapeHtml(String(p.ProviderID || p.provider_id || '').trim());
                const provName = String(p.ProviderName || provId);
                const isActive = String(p.ProviderStatus || 'ACTIVE').toUpperCase() === 'ACTIVE';
                return `
                    <tr class="clickable-row" data-provider-row-id="${provId}" title="Nhấn để xem chi tiết cơ sở y tế">
                        <td><strong>${escapeHtml(p.ProviderName)}</strong></td>
                        <td>${escapeHtml(p.ProviderType || '-')}</td>
                        <td>${escapeHtml(p.Address || '-')}</td>
                        <td>${escapeHtml(p.Phone || '-')}</td>
                        <td>
                            ${isCashless
                        ? '<span class="badge badge-teal">Có bảo lãnh</span>'
                        : '<span class="badge badge-neutral">Trả sau</span>'
                    }
                        </td>
                        <td><span class="badge ${isActive ? 'badge-active' : 'badge-warning'}">${isActive ? 'Hoạt động' : escapeHtml(p.ProviderStatus || 'Tạm ngưng')}</span></td>
                        <td class="col-action-compact">
                            ${canManageCatalogs
                        ? renderCatalogDeleteButton('delete-provider', 'data-provider-id', provId, `Xóa cơ sở y tế ${provName}`)
                        : ''
                    }
                        </td>
                    </tr>
                `;
            })
            .join('');

        renderPaginationControls('providers-pagination', 'providers', meta, renderProvidersTable);
    }

    /**
     * Tải và hiển thị danh mục Doanh nghiệp Bảo hiểm đối tác (Insurer)
     */
    async function loadCatalogInsurers() {
        try {
            const res = await window.PortalAPI.getInsurers();
            AppState.insurers = res.data || [];
            AppState.pagination.insurers = 1;
            renderInsurersTable();
        } catch (error) {
            console.error('[PortalApp] Lỗi tải danh mục DNBH:', error.message);
        }
    }

    /**
     * Render bảng Doanh nghiệp Bảo hiểm theo trang hiện tại
     */
    function renderInsurersTable() {
        const tbody = document.getElementById('catalog-insurers-tbody');
        if (!tbody) return;

        const kw = (document.getElementById('filter-insurer-keyword')?.value || '').trim().toLowerCase();
        const insurers = (AppState.insurers || []).filter((ins) => {
            if (!kw) return true;
            return (
                String(ins.InsurerCode || '').toLowerCase().includes(kw) ||
                String(ins.InsurerName || '').toLowerCase().includes(kw) ||
                String(ins.ContactEmail || '').toLowerCase().includes(kw)
            );
        });
        const canManageCatalogs = hasPermission('MANAGE_CATALOGS');
        if (insurers.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-muted">Không tìm thấy doanh nghiệp bảo hiểm đối tác phù hợp.</td>
                </tr>
            `;
            renderPaginationControls('insurers-pagination', 'insurers', { totalItems: 0 }, renderInsurersTable);
            return;
        }

        const meta = getPaginatedSlice(insurers, 'insurers');

        tbody.innerHTML = meta.pageItems
            .map((ins) => {
                const insId = escapeHtml(String(ins.InsurerID || ins.insurer_id || '').trim());
                const insName = String(ins.InsurerName || ins.InsurerCode || insId);
                const isActive = String(ins.InsurerStatus || 'ACTIVE').toUpperCase() === 'ACTIVE';
                return `
                <tr class="clickable-row" data-insurer-row-id="${insId}" title="Nhấn để xem chi tiết đơn vị bảo hiểm">
                    <td><span class="code-pill">${escapeHtml(ins.InsurerCode)}</span></td>
                    <td><strong>${escapeHtml(ins.InsurerName)}</strong></td>
                    <td><span class="badge badge-neutral">${escapeHtml(ins.AuthType || 'API_KEY')}</span></td>
                    <td>${escapeHtml(ins.ContactEmail || '-')}</td>
                    <td><span class="badge ${isActive ? 'badge-active' : 'badge-warning'}">${isActive ? 'Hoạt động' : escapeHtml(ins.InsurerStatus || 'Tạm ngưng')}</span></td>
                    <td class="col-action-compact">
                        ${canManageCatalogs
                    ? renderCatalogDeleteButton('delete-insurer', 'data-insurer-id', insId, `Xóa đơn vị bảo hiểm ${insName}`)
                    : ''
                }
                    </td>
                </tr>
            `;
            })
            .join('');

        renderPaginationControls('insurers-pagination', 'insurers', meta, renderInsurersTable);
    }

    /**
     * Tải và hiển thị danh mục Hợp đồng Bảo hiểm tham chiếu (InsurancePolicy)
     */
    async function loadCatalogPolicies() {
        try {
            const kwEl = document.getElementById('filter-policy-keyword');
            const res = await window.PortalAPI.getPolicies({
                keyword: kwEl ? kwEl.value.trim() : ''
            });
            AppState.policies = res.data || [];
            AppState.pagination.policies = 1;
            renderPoliciesTable();
        } catch (error) {
            console.error('[PortalApp] Lỗi tải danh mục hợp đồng:', error.message);
        }
    }

    /**
     * Render bảng Hợp đồng Bảo hiểm theo trang hiện tại
     */
    function renderPoliciesTable() {
        const tbody = document.getElementById('catalog-policies-tbody');
        if (!tbody) return;

        const policies = AppState.policies || [];
        const canManageCatalogs = hasPermission('MANAGE_CATALOGS');
        if (policies.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-muted">Không tìm thấy hợp đồng bảo hiểm phù hợp.</td>
                </tr>
            `;
            renderPaginationControls('policies-pagination', 'policies', { totalItems: 0 }, renderPoliciesTable);
            return;
        }

        const meta = getPaginatedSlice(policies, 'policies');

        tbody.innerHTML = meta.pageItems
            .map((pol) => {
                const policyId = escapeHtml(String(pol.PolicyID || pol.policy_id || '').trim());
                const policyNumber = escapeHtml(pol.PolicyNumber || policyId || '-');
                const isEffective = String(pol.PolicyStatus || '').toUpperCase() === 'EFFECTIVE';
                return `
                <tr class="clickable-row" data-policy-row-id="${policyId}">
                    <td>
                        <button
                            type="button"
                            class="table-row-link-btn"
                            data-action="view-policy-detail"
                            data-policy-id="${policyId}"
                            aria-label="Xem chi tiết hợp đồng ${policyNumber}"
                        >
                            ${policyNumber}
                        </button>
                    </td>
                    <td>${escapeHtml(pol.CustomerName || '-')}</td>
                    <td>${escapeHtml(pol.InsurerName || '-')}</td>
                    <td>${formatDate(pol.StartDate)} - ${formatDate(pol.EndDate)}</td>
                    <td>
                        <span class="badge ${isEffective ? 'badge-active' : 'badge-warning'}">
                            ${isEffective ? 'Còn hiệu lực' : escapeHtml(pol.PolicyStatus || 'Hiệu lực')}
                        </span>
                    </td>
                    <td class="col-action-compact">
                        ${canManageCatalogs
                    ? renderCatalogDeleteButton('delete-policy', 'data-policy-id', policyId, `Xóa hợp đồng ${pol.PolicyNumber || policyId}`)
                    : ''
                }
                    </td>
                </tr>
            `;
            })
            .join('');

        renderPaginationControls('policies-pagination', 'policies', meta, renderPoliciesTable);
    }

    /**
     * Quay lại màn hình Danh sách Hợp đồng trong tab Danh mục -> Hợp đồng
     */
    function showPoliciesListView() {
        try {
            const listView = document.getElementById('policies-list-view');
            const detailView = document.getElementById('policy-detail-view');
            if (detailView) detailView.classList.add('hidden');
            if (listView) listView.classList.remove('hidden');

            if (AppState.lastPolicyTriggerEl && document.contains(AppState.lastPolicyTriggerEl)) {
                AppState.lastPolicyTriggerEl.focus();
            }
            AppState.lastPolicyTriggerEl = null;
        } catch (error) {
            console.error('[PortalApp] Lỗi khi quay lại danh sách hợp đồng:', error.message);
        }
    }

    /**
     * Mở màn hình Chi tiết Hợp đồng & Thông tin Khách hàng từ PostgreSQL
     * @param {string} policyId Mã hợp đồng bảo hiểm
     * @param {HTMLElement|null} [triggerEl=null] Phần tử đã kích hoạt để khôi phục focus khi quay lại
     */
    async function openPolicyDetailView(policyId, triggerEl = null) {
        try {
            const cleanId = String(policyId || '').trim();
            if (!cleanId) return;

            AppState.lastPolicyTriggerEl = triggerEl || document.activeElement || null;

            const res = await window.PortalAPI.getPolicyById(cleanId);
            const detail = res.data;
            if (!detail || !detail.policy || !detail.policy.PolicyID) {
                showToast('Không tìm thấy thông tin chi tiết hợp đồng.', 'warning');
                return;
            }

            AppState.selectedPolicyDetail = detail;
            renderPolicyDetailView(detail);

            const listView = document.getElementById('policies-list-view');
            const detailView = document.getElementById('policy-detail-view');
            if (listView) listView.classList.add('hidden');
            if (detailView) detailView.classList.remove('hidden');

            window.scrollTo({ top: 0, behavior: 'smooth' });
            const titleEl = document.getElementById('policy-detail-title');
            if (titleEl) {
                titleEl.focus({ preventScroll: true });
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải chi tiết hợp đồng:', error.message);
            showToast(`Không thể tải chi tiết hợp đồng: ${error.message}`, 'error');
        }
    }

    /**
     * Đổ dữ liệu chi tiết Hợp đồng, Khách hàng, DNBH và Hồ sơ bồi thường liên quan lên giao diện
     * @param {Object} detail Dữ liệu chi tiết từ API ({ policy, customer, insurer, claims })
     */
    function renderPolicyDetailView(detail) {
        try {
            if (!detail) return;
            const pol = detail.policy || {};
            const cust = detail.customer || {};
            const ins = detail.insurer || {};
            const claims = Array.isArray(detail.claims) ? detail.claims : [];

            const setText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val !== null && val !== undefined && val !== '' ? String(val) : '-';
            };

            const isEffective = String(pol.PolicyStatus || '').toUpperCase() === 'EFFECTIVE';
            const policyStatusLabel = isEffective ? 'Còn hiệu lực' : (pol.PolicyStatus || 'Chưa xác định');
            const policyStatusClass = isEffective ? 'badge-active' : 'badge-warning';

            // 1. Thanh tiêu đề gọn nhẹ
            setText('policy-detail-number', pol.PolicyNumber || pol.PolicyID);

            const statusBadgeEl = document.getElementById('policy-detail-status-badge');
            if (statusBadgeEl) {
                statusBadgeEl.className = `badge ${policyStatusClass}`;
                statusBadgeEl.textContent = policyStatusLabel;
            }

            // 2. Thẻ 1: Thông tin Hợp đồng
            setText('pol-detail-policy-number', pol.PolicyNumber);
            setText('pol-detail-insurer-policy-number', pol.InsurerPolicyNumber);
            setText('pol-detail-period', `${formatDate(pol.StartDate)} → ${formatDate(pol.EndDate)}`);
            setText('pol-detail-last-synced', pol.LastSyncedAt ? formatDate(pol.LastSyncedAt, true) : 'Chưa đồng bộ');

            const polStatusEl = document.getElementById('pol-detail-status');
            if (polStatusEl) {
                polStatusEl.innerHTML = `<span class="badge ${policyStatusClass}">${escapeHtml(policyStatusLabel)}</span>`;
            }

            // 3. Thẻ 2: Thông tin Khách hàng
            setText('pol-detail-customer-name', cust.FullName);
            setText('pol-detail-customer-dob', cust.DateOfBirth ? formatDate(cust.DateOfBirth) : '-');
            setText('pol-detail-customer-identity', cust.IdentityNumber);
            setText('pol-detail-customer-phone', cust.Phone);
            setText('pol-detail-customer-email', cust.Email);
            setText('pol-detail-customer-address', cust.Address);

            const consentEl = document.getElementById('pol-detail-customer-consent');
            if (consentEl) {
                if (cust.ConsentAt) {
                    const verText = cust.ConsentVersion ? ` (${escapeHtml(cust.ConsentVersion)})` : '';
                    consentEl.innerHTML = `<span class="badge badge-active">Đã đồng thuận${verText}</span>`;
                } else {
                    consentEl.innerHTML = '<span class="badge badge-neutral">Chưa ghi nhận</span>';
                }
            }

            // 4. Thẻ 3: Thông tin Doanh nghiệp Bảo hiểm
            setText('pol-detail-insurer-name', ins.InsurerName);
            setText('pol-detail-insurer-code', ins.InsurerCode);
            setText('pol-detail-insurer-email', ins.ContactEmail);

            const insStatusEl = document.getElementById('pol-detail-insurer-status');
            if (insStatusEl) {
                const insActive = String(ins.InsurerStatus || '').toUpperCase() === 'ACTIVE';
                insStatusEl.innerHTML = `<span class="badge ${insActive ? 'badge-active' : 'badge-neutral'}">${insActive ? 'Hoạt động' : escapeHtml(ins.InsurerStatus || '-')}</span>`;
            }

            // 5. Bảng Hồ sơ bồi thường liên quan thuộc hợp đồng
            setText('policy-detail-claims-count', String(claims.length));
            const claimsTbody = document.getElementById('policy-detail-claims-tbody');
            if (claimsTbody) {
                if (claims.length === 0) {
                    claimsTbody.innerHTML = `
                        <tr>
                            <td colspan="6" class="text-center text-muted">
                                Hợp đồng này chưa có hồ sơ bồi thường nào.
                            </td>
                        </tr>
                    `;
                } else {
                    claimsTbody.innerHTML = claims
                        .map((c) => {
                            const cid = escapeHtml(c.ClaimID);
                            return `
                                <tr>
                                    <td><strong>${escapeHtml(c.ClaimNumber || c.ClaimID)}</strong></td>
                                    <td>${escapeHtml(formatClaimTypeLabel(c.ClaimType))}</td>
                                    <td>${formatDate(c.ClaimDate)}</td>
                                    <td class="text-right highlight-amount">${formatCurrency(c.ClaimAmount)}</td>
                                    <td>${renderClaimStatusBadge(c.ClaimStatus)}</td>
                                    <td class="text-right">
                                        <button type="button" class="btn btn-outline btn-sm" data-action="view-claim" data-claim-id="${cid}">
                                            Chi tiết
                                        </button>
                                    </td>
                                </tr>
                            `;
                        })
                        .join('');
                }
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi hiển thị chi tiết hợp đồng:', error.message);
        }
    }

    // ============================================================================
    // 7B. QUẢN TRỊ CHỈNH SỬA HỒ SƠ, DANH MỤC (HĐ/CSYT/DNBH) & IMPORT / EXPORT
    // ============================================================================

    /**
     * Chuyển đổi chuỗi ngày về định dạng YYYY-MM-DD cho thẻ <input type="date">
     * @param {*} rawDate Giá trị ngày
     * @returns {string}
     */
    function toInputDateValue(rawDate) {
        if (!rawDate) return '';
        try {
            if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) {
                return rawDate.slice(0, 10);
            }
            const d = new Date(rawDate);
            if (Number.isNaN(d.getTime())) return '';
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        } catch {
            return '';
        }
    }

    /**
     * Thêm một dòng khoản mục chi phí vào bảng trong hộp thoại Chỉnh sửa Hồ sơ bồi thường
     * @param {Object} [item={}] Thông tin khoản mục
     */
    function addEditClaimExpenseRow(item = {}) {
        const tbody = document.getElementById('edit-claim-expenses-tbody');
        if (!tbody) return;
        const tr = document.createElement('tr');
        tr.className = 'edit-expense-row';
        tr.setAttribute('data-expense-id', item.ExpenseID || '');
        const benefit = item.BenefitCode || 'OUT_EXAM';
        tr.innerHTML = `
            <td>
                <input type="text" class="form-input edit-expense-type-input"
                    value="${escapeHtml(item.ExpenseType || '')}" placeholder="Tên khoản mục chi phí" required />
            </td>
            <td>
                <select class="form-select edit-expense-benefit-input">
                    <option value="OUT_EXAM" ${benefit === 'OUT_EXAM' ? 'selected' : ''}>Khám ngoại trú</option>
                    <option value="OUT_DRUG" ${benefit === 'OUT_DRUG' ? 'selected' : ''}>Thuốc theo toa</option>
                    <option value="OUT_TEST" ${benefit === 'OUT_TEST' ? 'selected' : ''}>Xét nghiệm</option>
                    <option value="IN_HOSP" ${benefit === 'IN_HOSP' ? 'selected' : ''}>Nội trú</option>
                    <option value="OUT_GEN" ${!['OUT_EXAM', 'OUT_DRUG', 'OUT_TEST', 'IN_HOSP'].includes(benefit) ? 'selected' : ''}>Khác</option>
                </select>
            </td>
            <td>
                <input type="number" class="form-input text-right edit-expense-amount-input"
                    min="0" step="10000" value="${Number(item.RequestedAmount ?? 0)}" required />
            </td>
            <td class="text-center">
                <button type="button" class="btn btn-danger-ghost btn-sm btn-remove-edit-expense" title="Xóa dòng">✕</button>
            </td>
        `;
        tbody.appendChild(tr);
        recalcEditClaimTotal();
    }

    /**
     * Tính lại tổng số tiền yêu cầu trong hộp thoại Chỉnh sửa Hồ sơ
     */
    function recalcEditClaimTotal() {
        const totalEl = document.getElementById('edit-claim-total-amount');
        if (!totalEl) return;
        let sum = 0;
        document.querySelectorAll('#edit-claim-expenses-tbody .edit-expense-amount-input').forEach((inp) => {
            sum += Math.max(0, Number(inp.value || 0));
        });
        totalEl.textContent = formatCurrency(sum);
    }

    /**
     * Mở hộp thoại Chỉnh sửa Hồ sơ bồi thường hiện tại
     */
    async function openEditClaimDialog() {
        try {
            const detail = AppState.selectedClaimDetail;
            if (!detail || !detail.claim || !detail.claim.ClaimID) {
                showToast('Vui lòng chọn một hồ sơ bồi thường trước khi chỉnh sửa.', 'warning');
                return;
            }

            // Đảm bảo đã tải danh sách hợp đồng và cơ sở y tế cho dropdown
            if (!Array.isArray(AppState.policies) || AppState.policies.length === 0) {
                const polRes = await window.PortalAPI.getPolicies();
                AppState.policies = polRes.data || [];
            }
            if (!Array.isArray(AppState.providers) || AppState.providers.length === 0) {
                const provRes = await window.PortalAPI.getProviders();
                AppState.providers = provRes.data || [];
            }

            const policySel = document.getElementById('edit-claim-policy-id');
            if (policySel) {
                policySel.innerHTML = (AppState.policies || [])
                    .map((p) => {
                        const pid = String(p.PolicyID || p.policy_id || '').trim();
                        return `<option value="${escapeHtml(pid)}">${escapeHtml(p.PolicyNumber || pid)} - ${escapeHtml(p.CustomerName || '')}</option>`;
                    })
                    .join('');
            }

            const provSel = document.getElementById('edit-claim-provider-id');
            if (provSel) {
                provSel.innerHTML = (AppState.providers || [])
                    .map((pr) => {
                        const prid = String(pr.ProviderID || pr.provider_id || '').trim();
                        return `<option value="${escapeHtml(prid)}">${escapeHtml(pr.ProviderName || prid)}</option>`;
                    })
                    .join('');
            }

            const claim = detail.claim;
            const med = detail.medicalRecord || {};
            const expenses = Array.isArray(detail.expenses) ? detail.expenses : [];

            document.getElementById('edit-claim-id').value = claim.ClaimID;
            document.getElementById('claim-edit-dialog-title').textContent = `Chỉnh sửa hồ sơ ${claim.ClaimNumber || claim.ClaimID}`;
            if (policySel) policySel.value = detail.policy?.PolicyID || '';
            if (provSel) provSel.value = med.ProviderID || '';
            document.getElementById('edit-claim-type').value = claim.ClaimType || med.TreatmentType || 'OUTPATIENT';
            document.getElementById('edit-claim-diagnosis-code').value = med.DiagnosisCode || '';
            document.getElementById('edit-claim-diagnosis-desc').value = med.DiagnosisDescription || '';
            document.getElementById('edit-claim-incident-date').value = toInputDateValue(claim.IncidentDate);
            document.getElementById('edit-claim-admission-date').value = toInputDateValue(med.AdmissionDate || claim.IncidentDate);
            document.getElementById('edit-claim-discharge-date').value = toInputDateValue(med.DischargeDate);
            document.getElementById('edit-claim-description').value = claim.Description || '';

            const expTbody = document.getElementById('edit-claim-expenses-tbody');
            if (expTbody) {
                expTbody.innerHTML = '';
                if (expenses.length > 0) {
                    expenses.forEach((exp) => addEditClaimExpenseRow(exp));
                } else {
                    addEditClaimExpenseRow({ ExpenseType: 'Chi phí khám và điều trị', BenefitCode: 'OUT_EXAM', RequestedAmount: Number(claim.ClaimAmount || 0) });
                }
            }

            const dialog = document.getElementById('claim-edit-dialog');
            if (dialog && typeof dialog.showModal === 'function') {
                dialog.showModal();
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi mở hộp thoại chỉnh sửa hồ sơ:', error.message);
            showToast(`Không thể mở biểu mẫu chỉnh sửa hồ sơ: ${error.message}`, 'error');
        }
    }

    /**
     * Lưu thông tin Chỉnh sửa Hồ sơ bồi thường lên PostgreSQL
     * @param {Event} e Sự kiện submit form
     */
    async function handleSaveEditClaim(e) {
        e.preventDefault();
        try {
            const claimId = document.getElementById('edit-claim-id')?.value?.trim();
            if (!claimId) return;

            const expenses = [];
            document.querySelectorAll('#edit-claim-expenses-tbody .edit-expense-row').forEach((tr) => {
                const expenseId = tr.getAttribute('data-expense-id') || null;
                const expenseType = tr.querySelector('.edit-expense-type-input')?.value?.trim() || '';
                const benefitCode = tr.querySelector('.edit-expense-benefit-input')?.value || 'OUT_EXAM';
                const requestedAmount = Number(tr.querySelector('.edit-expense-amount-input')?.value || 0);
                if (expenseType) {
                    expenses.push({ expenseId, expenseType, benefitCode, requestedAmount });
                }
            });

            if (expenses.length === 0) {
                showToast('Vui lòng nhập ít nhất 1 khoản mục chi phí hợp lệ.', 'warning');
                return;
            }

            const payload = {
                policyId: document.getElementById('edit-claim-policy-id')?.value,
                providerId: document.getElementById('edit-claim-provider-id')?.value,
                claimType: document.getElementById('edit-claim-type')?.value,
                diagnosisCode: document.getElementById('edit-claim-diagnosis-code')?.value?.trim(),
                diagnosisDescription: document.getElementById('edit-claim-diagnosis-desc')?.value?.trim(),
                incidentDate: document.getElementById('edit-claim-incident-date')?.value,
                admissionDate: document.getElementById('edit-claim-admission-date')?.value,
                dischargeDate: document.getElementById('edit-claim-discharge-date')?.value || null,
                description: document.getElementById('edit-claim-description')?.value?.trim(),
                expenses
            };

            const res = await window.PortalAPI.updateClaim(claimId, payload);
            document.getElementById('claim-edit-dialog')?.close();
            showToast(res.message || 'Đã cập nhật hồ sơ bồi thường thành công.', 'success');
            await Promise.all([openClaimDetail(claimId), loadClaimsList()]);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi lưu chỉnh sửa hồ sơ:', error.message);
            showToast(`Không thể cập nhật hồ sơ: ${error.message}`, 'error');
        }
    }

    /**
     * Mở hộp thoại Xem chi tiết Cơ sở y tế / Bệnh viện bảo lãnh
     * @param {string} providerId Mã cơ sở y tế
     */
    function openProviderDetailDialog(providerId) {
        try {
            const cleanId = String(providerId || '').trim();
            if (!cleanId) return;
            const prov = (AppState.providers || []).find(
                (p) => String(p.ProviderID || p.provider_id || '').trim() === cleanId
            );
            if (!prov) {
                showToast('Không tìm thấy thông tin cơ sở y tế.', 'warning');
                return;
            }

            const isActive = String(prov.ProviderStatus || 'ACTIVE').toUpperCase() === 'ACTIVE';
            const isCashless = Boolean(prov.IsCashlessNetwork);
            const setText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val !== null && val !== undefined && val !== '' ? String(val) : '-';
            };

            document.getElementById('prov-detail-id').value = cleanId;
            setText('provider-detail-dialog-title', prov.ProviderName || 'Chi tiết cơ sở y tế');
            setText('prov-detail-code', prov.ProviderID || cleanId);
            setText('prov-detail-name', prov.ProviderName);
            setText('prov-detail-type', prov.ProviderType);
            setText('prov-detail-address', prov.Address);
            setText('prov-detail-phone', prov.Phone);

            const statusBadge = document.getElementById('prov-detail-status-badge');
            if (statusBadge) {
                statusBadge.className = `badge ${isActive ? 'badge-active' : 'badge-warning'}`;
                statusBadge.textContent = isActive ? 'Hoạt động' : prov.ProviderStatus || 'Tạm ngưng';
            }

            const cashlessEl = document.getElementById('prov-detail-cashless');
            if (cashlessEl) {
                cashlessEl.innerHTML = isCashless
                    ? '<span class="badge badge-teal">Có bảo lãnh viện phí</span>'
                    : '<span class="badge badge-neutral">Trả sau</span>';
            }

            const statusEl = document.getElementById('prov-detail-status');
            if (statusEl) {
                statusEl.innerHTML = `<span class="badge ${isActive ? 'badge-active' : 'badge-warning'}">${isActive ? 'Đang hoạt động (ACTIVE)' : escapeHtml(prov.ProviderStatus || 'Ngừng hợp tác')}</span>`;
            }

            const dialog = document.getElementById('provider-detail-dialog');
            if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        } catch (error) {
            console.error('[PortalApp] Lỗi mở hộp thoại chi tiết cơ sở y tế:', error.message);
            showToast(`Không thể xem chi tiết cơ sở y tế: ${error.message}`, 'error');
        }
    }

    /**
     * Xóa một Cơ sở y tế sau khi người dùng xác nhận
     * @param {string} providerId Mã cơ sở y tế
     */
    async function handleDeleteProvider(providerId) {
        try {
            const cleanId = String(providerId || '').trim();
            if (!cleanId) return;
            const prov = (AppState.providers || []).find(
                (p) => String(p.ProviderID || p.provider_id || '').trim() === cleanId
            );
            const label = prov ? `"${prov.ProviderName}" (${cleanId})` : cleanId;
            if (!window.confirm(`Bạn có chắc chắn muốn xóa cơ sở y tế ${label}?`)) return;

            const res = await window.PortalAPI.deleteProvider(cleanId);
            showToast(res.message || 'Đã xóa cơ sở y tế thành công.', 'success');
            await Promise.all([loadCatalogProviders(), prepareNewClaimForm()]);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi xóa cơ sở y tế:', error.message);
            showToast(error.message || 'Không thể xóa cơ sở y tế.', 'error');
        }
    }

    /**
     * Mở hộp thoại Xem chi tiết Đơn vị bảo hiểm đối tác
     * @param {string} insurerId Mã đơn vị bảo hiểm
     */
    function openInsurerDetailDialog(insurerId) {
        try {
            const cleanId = String(insurerId || '').trim();
            if (!cleanId) return;
            const ins = (AppState.insurers || []).find(
                (i) => String(i.InsurerID || i.insurer_id || '').trim() === cleanId
            );
            if (!ins) {
                showToast('Không tìm thấy thông tin đơn vị bảo hiểm.', 'warning');
                return;
            }

            const isActive = String(ins.InsurerStatus || 'ACTIVE').toUpperCase() === 'ACTIVE';
            const setText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val !== null && val !== undefined && val !== '' ? String(val) : '-';
            };

            document.getElementById('ins-detail-id').value = cleanId;
            setText('insurer-detail-dialog-title', ins.InsurerName || 'Chi tiết đơn vị bảo hiểm');
            setText('ins-detail-internal-id', ins.InsurerID || cleanId);
            setText('ins-detail-code', ins.InsurerCode);
            setText('ins-detail-name', ins.InsurerName);
            setText('ins-detail-api-version', ins.ApiVersion || 'v1');
            setText('ins-detail-api-url', ins.ApiBaseUrl);
            setText('ins-detail-email', ins.ContactEmail);

            const statusBadge = document.getElementById('ins-detail-status-badge');
            if (statusBadge) {
                statusBadge.className = `badge ${isActive ? 'badge-active' : 'badge-warning'}`;
                statusBadge.textContent = isActive ? 'Hoạt động' : ins.InsurerStatus || 'Tạm ngưng';
            }

            const authEl = document.getElementById('ins-detail-auth-type');
            if (authEl) {
                authEl.innerHTML = `<span class="badge badge-neutral">${escapeHtml(ins.AuthType || 'API_KEY')}</span>`;
            }

            const statusEl = document.getElementById('ins-detail-status');
            if (statusEl) {
                statusEl.innerHTML = `<span class="badge ${isActive ? 'badge-active' : 'badge-warning'}">${isActive ? 'Đang hoạt động (ACTIVE)' : escapeHtml(ins.InsurerStatus || 'Tạm ngưng')}</span>`;
            }

            const dialog = document.getElementById('insurer-detail-dialog');
            if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        } catch (error) {
            console.error('[PortalApp] Lỗi mở hộp thoại chi tiết đơn vị bảo hiểm:', error.message);
            showToast(`Không thể xem chi tiết đơn vị bảo hiểm: ${error.message}`, 'error');
        }
    }

    /**
     * Xóa một Đơn vị bảo hiểm đối tác sau khi người dùng xác nhận
     * @param {string} insurerId Mã đơn vị bảo hiểm
     */
    async function handleDeleteInsurer(insurerId) {
        try {
            const cleanId = String(insurerId || '').trim();
            if (!cleanId) return;
            const ins = (AppState.insurers || []).find(
                (i) => String(i.InsurerID || i.insurer_id || '').trim() === cleanId
            );
            const label = ins ? `"${ins.InsurerName}" (${ins.InsurerCode || cleanId})` : cleanId;
            if (!window.confirm(`Bạn có chắc chắn muốn xóa đơn vị bảo hiểm ${label}?`)) return;

            const res = await window.PortalAPI.deleteInsurer(cleanId);
            showToast(res.message || 'Đã xóa đơn vị bảo hiểm thành công.', 'success');
            await loadCatalogInsurers();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi xóa đơn vị bảo hiểm:', error.message);
            showToast(error.message || 'Không thể xóa đơn vị bảo hiểm.', 'error');
        }
    }

    /**
     * Xóa một Hợp đồng bảo hiểm sau khi người dùng xác nhận
     * @param {string} policyId Mã hợp đồng bảo hiểm
     */
    async function handleDeletePolicy(policyId) {
        try {
            const cleanId = String(policyId || '').trim();
            if (!cleanId) return;
            const pol = (AppState.policies || []).find(
                (p) => String(p.PolicyID || p.policy_id || '').trim() === cleanId
            );
            const label = pol ? `"${pol.PolicyNumber || cleanId}" (${pol.CustomerName || ''})` : cleanId;
            if (!window.confirm(`Bạn có chắc chắn muốn xóa hợp đồng ${label}?`)) return;

            const res = await window.PortalAPI.deletePolicy(cleanId);
            showToast(res.message || 'Đã xóa hợp đồng thành công.', 'success');
            await Promise.all([loadCatalogPolicies(), prepareNewClaimForm()]);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi xóa hợp đồng bảo hiểm:', error.message);
            showToast(error.message || 'Không thể xóa hợp đồng bảo hiểm.', 'error');
        }
    }

    /**
     * Mở hộp thoại Thêm mới hoặc Chỉnh sửa Cơ sở y tế / Bệnh viện bảo lãnh
     * @param {string|null} [providerId=null] Mã CSYT nếu đang chỉnh sửa
     */
    function openProviderDialog(providerId = null) {
        try {
            const dialog = document.getElementById('provider-form-dialog');
            const titleEl = document.getElementById('provider-form-dialog-title');
            const existing = providerId
                ? (AppState.providers || []).find((p) => String(p.ProviderID || p.provider_id || '').trim() === String(providerId).trim())
                : null;

            document.getElementById('prov-form-id').value = existing ? String(existing.ProviderID || existing.provider_id).trim() : '';
            document.getElementById('prov-form-name').value = existing ? existing.ProviderName || '' : '';
            document.getElementById('prov-form-type').value = existing ? existing.ProviderType || '' : 'Bệnh viện Đa khoa';
            document.getElementById('prov-form-phone').value = existing ? existing.Phone || '' : '';
            document.getElementById('prov-form-address').value = existing ? existing.Address || '' : '';
            document.getElementById('prov-form-status').value = existing ? String(existing.ProviderStatus || 'ACTIVE').toUpperCase() : 'ACTIVE';
            document.getElementById('prov-form-cashless').checked = existing ? Boolean(existing.IsCashlessNetwork) : true;

            if (titleEl) {
                titleEl.textContent = existing ? `Chỉnh sửa cơ sở y tế (${existing.ProviderID})` : 'Thêm cơ sở y tế mới';
            }
            if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        } catch (error) {
            console.error('[PortalApp] Lỗi mở hộp thoại cơ sở y tế:', error.message);
        }
    }

    /**
     * Lưu thông tin Thêm mới / Chỉnh sửa Cơ sở y tế
     */
    async function handleSaveProvider(e) {
        e.preventDefault();
        try {
            const providerId = document.getElementById('prov-form-id')?.value?.trim();
            const payload = {
                providerName: document.getElementById('prov-form-name')?.value?.trim(),
                providerType: document.getElementById('prov-form-type')?.value?.trim(),
                phone: document.getElementById('prov-form-phone')?.value?.trim(),
                address: document.getElementById('prov-form-address')?.value?.trim(),
                providerStatus: document.getElementById('prov-form-status')?.value || 'ACTIVE',
                isCashlessNetwork: Boolean(document.getElementById('prov-form-cashless')?.checked)
            };

            const res = providerId
                ? await window.PortalAPI.updateProvider(providerId, payload)
                : await window.PortalAPI.createProvider(payload);

            document.getElementById('provider-form-dialog')?.close();
            showToast(res.message || 'Lưu cơ sở y tế thành công.', 'success');
            await Promise.all([loadCatalogProviders(), prepareNewClaimForm()]);
        } catch (error) {
            console.error('[PortalApp] Lỗi khi lưu cơ sở y tế:', error.message);
            showToast(`Không thể lưu cơ sở y tế: ${error.message}`, 'error');
        }
    }

    /**
     * Mở hộp thoại Thêm mới hoặc Chỉnh sửa Đơn vị bảo hiểm đối tác
     * @param {string|null} [insurerId=null] Mã DNBH nếu đang chỉnh sửa
     */
    function openInsurerDialog(insurerId = null) {
        try {
            const dialog = document.getElementById('insurer-form-dialog');
            const titleEl = document.getElementById('insurer-form-dialog-title');
            const existing = insurerId
                ? (AppState.insurers || []).find((i) => String(i.InsurerID || i.insurer_id || '').trim() === String(insurerId).trim())
                : null;

            document.getElementById('ins-form-id').value = existing ? String(existing.InsurerID || existing.insurer_id).trim() : '';
            document.getElementById('ins-form-code').value = existing ? existing.InsurerCode || '' : '';
            document.getElementById('ins-form-name').value = existing ? existing.InsurerName || '' : '';
            document.getElementById('ins-form-api-url').value = existing ? existing.ApiBaseUrl || '' : '';
            document.getElementById('ins-form-api-version').value = existing ? existing.ApiVersion || 'v1' : 'v1';
            document.getElementById('ins-form-auth-type').value = existing ? String(existing.AuthType || 'API_KEY').toUpperCase() : 'API_KEY';
            document.getElementById('ins-form-email').value = existing ? existing.ContactEmail || '' : '';
            document.getElementById('ins-form-status').value = existing ? String(existing.InsurerStatus || 'ACTIVE').toUpperCase() : 'ACTIVE';

            if (titleEl) {
                titleEl.textContent = existing ? `Chỉnh sửa DNBH (${existing.InsurerCode})` : 'Thêm đơn vị bảo hiểm mới';
            }
            if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        } catch (error) {
            console.error('[PortalApp] Lỗi mở hộp thoại đơn vị bảo hiểm:', error.message);
        }
    }

    /**
     * Lưu thông tin Thêm mới / Chỉnh sửa Đơn vị bảo hiểm đối tác
     */
    async function handleSaveInsurer(e) {
        e.preventDefault();
        try {
            const insurerId = document.getElementById('ins-form-id')?.value?.trim();
            const payload = {
                insurerCode: document.getElementById('ins-form-code')?.value?.trim(),
                insurerName: document.getElementById('ins-form-name')?.value?.trim(),
                apiBaseUrl: document.getElementById('ins-form-api-url')?.value?.trim(),
                apiVersion: document.getElementById('ins-form-api-version')?.value?.trim() || 'v1',
                authType: document.getElementById('ins-form-auth-type')?.value || 'API_KEY',
                contactEmail: document.getElementById('ins-form-email')?.value?.trim(),
                insurerStatus: document.getElementById('ins-form-status')?.value || 'ACTIVE'
            };

            const res = insurerId
                ? await window.PortalAPI.updateInsurer(insurerId, payload)
                : await window.PortalAPI.createInsurer(payload);

            document.getElementById('insurer-form-dialog')?.close();
            showToast(res.message || 'Lưu đơn vị bảo hiểm thành công.', 'success');
            await loadCatalogInsurers();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi lưu đơn vị bảo hiểm:', error.message);
            showToast(`Không thể lưu đơn vị bảo hiểm: ${error.message}`, 'error');
        }
    }

    /**
     * Mở hộp thoại Thêm mới hoặc Chỉnh sửa Hợp đồng bảo hiểm & Khách hàng
     * @param {string|null} [policyId=null] Mã hợp đồng nếu đang chỉnh sửa
     */
    async function openPolicyDialog(policyId = null) {
        try {
            if (!Array.isArray(AppState.insurers) || AppState.insurers.length === 0) {
                const insRes = await window.PortalAPI.getInsurers();
                AppState.insurers = insRes.data || [];
            }

            const custRes = await window.PortalAPI.getCustomers();
            const customers = custRes.data || [];
            AppState.customersCache = customers;

            const insSel = document.getElementById('pol-form-insurer-id');
            if (insSel) {
                insSel.innerHTML = (AppState.insurers || [])
                    .map((i) => `<option value="${escapeHtml(i.InsurerID)}">${escapeHtml(i.InsurerCode)} - ${escapeHtml(i.InsurerName)}</option>`)
                    .join('');
            }

            const custSel = document.getElementById('pol-form-customer-select');
            if (custSel) {
                custSel.innerHTML =
                    '<option value="">-- Nhập khách hàng mới / theo CCCD --</option>' +
                    customers
                        .map(
                            (c) =>
                                `<option value="${escapeHtml(c.customer_id)}">${escapeHtml(c.FullName)} (${escapeHtml(c.IdentityNumber || c.customer_id)})</option>`
                        )
                        .join('');
            }

            let detail = null;
            if (policyId) {
                const detRes = await window.PortalAPI.getPolicyById(policyId);
                detail = detRes.data;
            }

            const pol = detail?.policy || {};
            const cust = detail?.customer || {};
            const ins = detail?.insurer || {};
            const today = new Date().toISOString().slice(0, 10);
            const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

            document.getElementById('policy-form-id').value = pol.PolicyID || '';
            document.getElementById('pol-form-number').value = pol.PolicyNumber || '';
            document.getElementById('pol-form-insurer-number').value = pol.InsurerPolicyNumber || '';
            if (insSel && ins.InsurerID) insSel.value = ins.InsurerID;
            document.getElementById('pol-form-start-date').value = toInputDateValue(pol.StartDate) || today;
            document.getElementById('pol-form-end-date').value = toInputDateValue(pol.EndDate) || nextYear;
            document.getElementById('pol-form-status').value = String(pol.PolicyStatus || 'EFFECTIVE').toUpperCase();

            if (custSel) custSel.value = cust.customer_id || '';
            document.getElementById('pol-form-cust-name').value = cust.FullName || '';
            document.getElementById('pol-form-cust-identity').value = cust.IdentityNumber || '';
            document.getElementById('pol-form-cust-dob').value = toInputDateValue(cust.DateOfBirth);
            document.getElementById('pol-form-cust-phone').value = cust.Phone || '';
            document.getElementById('pol-form-cust-email').value = cust.Email || '';
            document.getElementById('pol-form-cust-address').value = cust.Address || '';

            const titleEl = document.getElementById('policy-form-dialog-title');
            if (titleEl) {
                titleEl.textContent = pol.PolicyID ? `Chỉnh sửa hợp đồng ${pol.PolicyNumber || pol.PolicyID}` : 'Thêm hợp đồng bảo hiểm mới';
            }

            const dialog = document.getElementById('policy-form-dialog');
            if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi mở hộp thoại hợp đồng:', error.message);
            showToast(`Không thể mở biểu mẫu hợp đồng: ${error.message}`, 'error');
        }
    }

    /**
     * Lưu thông tin Thêm mới / Chỉnh sửa Hợp đồng bảo hiểm & Khách hàng
     */
    async function handleSavePolicy(e) {
        e.preventDefault();
        try {
            const policyId = document.getElementById('policy-form-id')?.value?.trim();
            const selectedCustId = document.getElementById('pol-form-customer-select')?.value?.trim() || null;

            const payload = {
                policyNumber: document.getElementById('pol-form-number')?.value?.trim(),
                insurerPolicyNumber: document.getElementById('pol-form-insurer-number')?.value?.trim(),
                insurerId: document.getElementById('pol-form-insurer-id')?.value,
                startDate: document.getElementById('pol-form-start-date')?.value,
                endDate: document.getElementById('pol-form-end-date')?.value,
                policyStatus: document.getElementById('pol-form-status')?.value || 'EFFECTIVE',
                customerId: selectedCustId,
                customer: {
                    customerId: selectedCustId,
                    fullName: document.getElementById('pol-form-cust-name')?.value?.trim(),
                    identityNumber: document.getElementById('pol-form-cust-identity')?.value?.trim(),
                    dateOfBirth: document.getElementById('pol-form-cust-dob')?.value || null,
                    phone: document.getElementById('pol-form-cust-phone')?.value?.trim(),
                    email: document.getElementById('pol-form-cust-email')?.value?.trim(),
                    address: document.getElementById('pol-form-cust-address')?.value?.trim()
                }
            };

            const res = policyId
                ? await window.PortalAPI.updatePolicy(policyId, payload)
                : await window.PortalAPI.createPolicy(payload);

            document.getElementById('policy-form-dialog')?.close();
            showToast(res.message || 'Lưu hợp đồng bảo hiểm thành công.', 'success');

            await Promise.all([loadCatalogPolicies(), prepareNewClaimForm()]);

            // Nếu đang mở màn hình chi tiết của chính hợp đồng vừa sửa thì làm mới lại chi tiết
            const detailView = document.getElementById('policy-detail-view');
            if (policyId && detailView && !detailView.classList.contains('hidden')) {
                await openPolicyDetailView(policyId);
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi lưu hợp đồng bảo hiểm:', error.message);
            showToast(`Không thể lưu hợp đồng: ${error.message}`, 'error');
        }
    }

    /**
     * Mở hộp thoại dùng chung để Import Excel/CSV cho Hợp đồng, Cơ sở y tế hoặc Đơn vị bảo hiểm
     * @param {'policies'|'providers'|'insurers'} entity Loại danh mục cần Import
     */
    function openCatalogImportDialog(entity = 'policies') {
        try {
            const normalizedEntity =
                entity === 'providers' ? 'providers' : entity === 'insurers' ? 'insurers' : 'policies';
            document.getElementById('catalog-import-entity').value = normalizedEntity;

            const titleMap = {
                policies: 'Import danh sách Hợp đồng bảo hiểm',
                providers: 'Import danh sách Cơ sở y tế / Bệnh viện bảo lãnh',
                insurers: 'Import danh sách Đơn vị bảo hiểm đối tác'
            };
            const guideMap = {
                policies:
                    'Các cột bắt buộc: <strong>Số hợp đồng</strong>, <strong>Mã DNBH</strong> (VD: BAOVIET, PVI, PTI), <strong>Ngày bắt đầu</strong>, <strong>Ngày kết thúc</strong>, <strong>Họ và tên</strong>, <strong>Số CCCD</strong>. Nếu số hợp đồng đã tồn tại, hệ thống sẽ tự động cập nhật (Upsert).',
                providers:
                    'Các cột bắt buộc: <strong>Tên cơ sở y tế</strong>, <strong>Địa chỉ</strong>, <strong>Số điện thoại</strong>. Cột <strong>Bảo lãnh viện phí</strong> chấp nhận giá trị <code>Có</code> / <code>Không</code> hoặc <code>true</code> / <code>false</code>.',
                insurers:
                    'Các cột bắt buộc: <strong>Mã đối tác</strong> (VD: BAOVIET, PVI, VBI), <strong>Tên doanh nghiệp bảo hiểm</strong>. Tùy chọn: <strong>Đường dẫn API</strong>, <strong>Phiên bản API</strong>, <strong>Loại xác thực</strong> (<code>API_KEY</code>, <code>OAUTH2</code>, <code>MTLS</code>), <strong>Email hỗ trợ</strong>, <strong>Trạng thái</strong>. Nếu mã đối tác đã tồn tại, hệ thống sẽ tự động cập nhật (Upsert).'
            };

            document.getElementById('catalog-import-title').textContent = titleMap[normalizedEntity];
            document.getElementById('catalog-import-guide').innerHTML = guideMap[normalizedEntity];

            const fileInput = document.getElementById('catalog-import-file');
            if (fileInput) fileInput.value = '';
            const reportEl = document.getElementById('catalog-import-report');
            if (reportEl) {
                reportEl.innerHTML = '';
                reportEl.classList.add('hidden');
            }

            const dialog = document.getElementById('catalog-import-dialog');
            if (dialog && typeof dialog.showModal === 'function') dialog.showModal();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi mở hộp thoại Import:', error.message);
        }
    }

    /**
     * Xử lý tải lên và Import tệp Excel/CSV danh mục vào PostgreSQL
     */
    async function handleCatalogImportSubmit(e) {
        e.preventDefault();
        const submitBtn = document.getElementById('btn-submit-catalog-import');
        try {
            const entity = document.getElementById('catalog-import-entity')?.value || 'policies';
            const fileInput = document.getElementById('catalog-import-file');
            const file = fileInput?.files?.[0];
            if (!file) {
                showToast('Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv) trước khi Import.', 'warning');
                return;
            }

            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Đang xử lý...';
            }

            let res;
            if (entity === 'providers') {
                res = await window.PortalAPI.importProviders(file);
            } else if (entity === 'insurers') {
                res = await window.PortalAPI.importInsurers(file);
            } else {
                res = await window.PortalAPI.importPolicies(file);
            }
            const report = res.data || {};

            const reportEl = document.getElementById('catalog-import-report');
            if (reportEl) {
                const errorsList = Array.isArray(report.errors) ? report.errors : [];
                const errHtml =
                    errorsList.length > 0
                        ? `
                        <div>
                            <strong>Chi tiết dòng lỗi (${errorsList.length}):</strong>
                            <ul class="import-errors-list">
                                ${errorsList.map((er) => `<li>Dòng ${escapeHtml(er.row)}: ${escapeHtml(er.message)}</li>`).join('')}
                            </ul>
                        </div>`
                        : '<p class="text-success" style="margin:0;font-size:13px;">✓ Tất cả các dòng đều hợp lệ và đã được lưu vào PostgreSQL.</p>';

                reportEl.innerHTML = `
                    <div class="import-stats-grid">
                        <div class="import-stat-chip"><span>Tổng dòng</span><strong>${Number(report.totalRows || 0)}</strong></div>
                        <div class="import-stat-chip"><span>Thêm mới</span><strong class="text-success">${Number(report.insertedCount || 0)}</strong></div>
                        <div class="import-stat-chip"><span>Cập nhật</span><strong class="text-teal">${Number(report.updatedCount || 0)}</strong></div>
                        <div class="import-stat-chip"><span>Lỗi</span><strong class="text-danger">${Number(report.errorCount || 0)}</strong></div>
                    </div>
                    ${errHtml}
                `;
                reportEl.classList.remove('hidden');
            }

            showToast(res.message || 'Import hoàn tất.', Number(report.errorCount || 0) > 0 ? 'warning' : 'success');

            if (entity === 'providers') {
                await Promise.all([loadCatalogProviders(), prepareNewClaimForm()]);
            } else if (entity === 'insurers') {
                await Promise.all([loadCatalogInsurers(), prepareNewClaimForm()]);
            } else {
                await Promise.all([loadCatalogPolicies(), prepareNewClaimForm()]);
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi Import dữ liệu:', error.message);
            showToast(`Import thất bại: ${error.message}`, 'error');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Thực hiện Import';
            }
        }
    }

    /**
     * Xuất danh sách theo bộ lọc hiện tại cho 4 phân hệ (claims | policies | providers | insurers)
     * @param {'claims'|'policies'|'providers'|'insurers'} entity Phân hệ cần xuất
     * @param {'xlsx'|'csv'} format Định dạng tệp
     */
    async function handleExportList(entity, format = 'xlsx') {
        try {
            let result;
            if (entity === 'claims') {
                const status = document.getElementById('filter-claim-status')?.value || '';
                const keyword = (document.getElementById('filter-claim-search')?.value || '').trim();
                result = await window.PortalAPI.exportClaims({ status, keyword }, format);
            } else if (entity === 'providers') {
                const isCashless = document.getElementById('filter-provider-cashless')?.value || '';
                const keyword = (document.getElementById('filter-provider-keyword')?.value || '').trim();
                result = await window.PortalAPI.exportProviders({ isCashless, keyword }, format);
            } else if (entity === 'insurers') {
                const keyword = (document.getElementById('filter-insurer-keyword')?.value || '').trim();
                result = await window.PortalAPI.exportInsurers({ keyword }, format);
            } else if (entity === 'policies') {
                const keyword = (document.getElementById('filter-policy-keyword')?.value || '').trim();
                result = await window.PortalAPI.exportPolicies({ keyword }, format);
            }
            if (result && result.fileName) {
                showToast(`Đã xuất tệp "${result.fileName}" thành công.`, 'success');
            }
        } catch (error) {
            console.error(`[PortalApp] Lỗi khi xuất danh sách ${entity}:`, error.message);
            showToast(`Không thể xuất dữ liệu: ${error.message}`, 'error');
        }
    }

    // ============================================================================
    // 8. PHÂN HỆ 5: QUẢN TRỊ TÀI KHOẢN & ĐĂNG NHẬP (ACCOUNT MANAGEMENT)
    // ============================================================================

    /**
     * Tải và hiển thị danh sách tài khoản trong bảng Account
     */
    async function loadAccountsList() {
        try {
            const roleEl = document.getElementById('filter-account-role');
            const statusEl = document.getElementById('filter-account-status');
            const searchEl = document.getElementById('filter-account-search');

            const res = await window.PortalAPI.getAccounts({
                roleId: roleEl ? roleEl.value : '',
                status: statusEl ? statusEl.value : '',
                keyword: searchEl ? searchEl.value.trim() : ''
            });

            AppState.accounts = res.data || [];
            AppState.pagination.accounts = 1;
            renderAccountsTable();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải danh sách tài khoản:', error.message);
            showToast(`Không thể tải danh sách tài khoản: ${error.message}`, 'error');
        }
    }

    /**
     * Render bảng danh sách tài khoản theo trang hiện tại
     */
    function renderAccountsTable() {
        const tbody = document.getElementById('accounts-table-tbody');
        if (!tbody) return;

        const accounts = AppState.accounts || [];
        if (accounts.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-muted">
                        Không tìm thấy tài khoản nào.
                    </td>
                </tr>
            `;
            renderPaginationControls('accounts-pagination', 'accounts', { totalItems: 0 }, renderAccountsTable);
            return;
        }

        const meta = getPaginatedSlice(accounts, 'accounts');

        tbody.innerHTML = meta.pageItems
            .map((acc) => {
                const accId = escapeHtml(acc.AccountID);
                const username = escapeHtml(acc.Username);
                const isLocked = String(acc.AccountStatus || '').toUpperCase() === 'LOCKED';
                const nextStatus = isLocked ? 'ACTIVE' : 'LOCKED';
                const customPermsCount = acc.CustomPermissions && typeof acc.CustomPermissions === 'object'
                    ? Object.keys(acc.CustomPermissions).length
                    : 0;
                const customBadgeHtml = customPermsCount > 0
                    ? `<span class="badge badge-override" title="Tài khoản có ${customPermsCount} phân hệ phân quyền ngoại lệ">+${customPermsCount} tùy chỉnh</span>`
                    : '';

                return `
                    <tr class="clickable-row" data-account-row-id="${accId}">
                        <td><strong>${username}</strong></td>
                        <td>${escapeHtml(acc.FullName || acc.Username)}</td>
                        <td>${escapeHtml(acc.Email || '-')}</td>
                        <td>
                            <span class="badge badge-purple">${escapeHtml(acc.RoleName || acc.RoleID)}</span>
                            ${customBadgeHtml}
                        </td>
                        <td>${renderAccountStatusBadge(acc.AccountStatus)}</td>
                        <td class="text-right">
                            <div class="action-btn-group">
                                <button
                                    type="button"
                                    class="btn btn-outline btn-sm"
                                    data-action="manage-account-permissions"
                                    data-account-id="${accId}"
                                    title="Đổi vai trò và phân quyền chi tiết cho tài khoản ${username}"
                                >
                                    Phân quyền
                                </button>
                                <button
                                    type="button"
                                    class="btn btn-outline btn-sm"
                                    data-action="view-account-detail"
                                    data-account-id="${accId}"
                                >
                                    Chi tiết
                                </button>
                                <button
                                    type="button"
                                    class="btn ${isLocked ? 'btn-teal' : 'btn-danger-ghost'} btn-sm"
                                    data-action="toggle-account-status"
                                    data-account-id="${accId}"
                                    data-next-status="${nextStatus}"
                                >
                                    ${isLocked ? 'Mở khóa' : 'Khóa'}
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join('');

        renderPaginationControls('accounts-pagination', 'accounts', meta, renderAccountsTable);
    }

    // Cấu hình mô tả quyền hạn theo vai trò nội bộ
    const INTERNAL_ROLE_META = {
        ROL001: {
            name: 'Quản trị viên',
            desc: 'Toàn quyền quản trị hệ thống nội bộ, phân quyền tài khoản nhân viên và theo dõi toàn bộ quy trình bồi thường.',
            perms: [
                'Quản lý danh sách, tạo mới và khóa/mở khóa tài khoản nội bộ',
                'Xem báo cáo KPI, hồ sơ bồi thường và nhật ký tích hợp',
                'Thực hiện mọi thao tác nghiệp vụ và danh mục hệ thống'
            ]
        },
        ROL002: {
            name: 'Nhân viên danh mục',
            desc: 'Quản lý danh mục cơ sở y tế, nhà bảo hiểm đối tác, hợp đồng bảo hiểm và hỗ trợ tiếp nhận hồ sơ.',
            perms: [
                'Tra cứu và cập nhật danh mục Cơ sở y tế, Đối tác, Hợp đồng',
                'Nộp và theo dõi hồ sơ bồi thường phát sinh',
                'Không có quyền thẩm định hồ sơ và quản trị tài khoản'
            ]
        },
        ROL003: {
            name: 'Chuyên viên thẩm định sơ bộ',
            desc: 'Tiếp nhận, kiểm tra chứng từ và thực hiện quyết định thẩm định (Duyệt / Từ chối / Yêu cầu bổ sung) cho hồ sơ bồi thường.',
            perms: [
                'Xem & xử lý danh sách hồ sơ bồi thường',
                'Thực hiện tiền kiểm, gửi DNBH & ghi nhận phản hồi thẩm định',
                'Tải lên và đối chiếu chứng từ y tế'
            ]
        },
        ROL004: {
            name: 'Chuyên viên thẩm định cao cấp',
            desc: 'Thẩm định hồ sơ nội trú, phẫu thuật và xử lý toàn bộ nghiệp vụ thẩm định bồi thường.',
            perms: [
                'Xem & xử lý danh sách hồ sơ bồi thường',
                'Thực hiện tiền kiểm, gửi DNBH & ghi nhận phản hồi thẩm định',
                'Tải lên và đối chiếu chứng từ y tế'
            ]
        }
    };

    /**
     * Đồng bộ thuộc tính aria-invalid và aria-describedby cho trường nhập liệu khi tạo tài khoản
     * @param {HTMLElement} el Phần tử input hoặc select
     */
    function syncCreateAccountFieldAria(el) {
        if (!el || !el.matches || !el.matches('input, select, textarea')) return;
        const errorId = el.dataset ? el.dataset.error : '';
        const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('selector(:user-invalid)');
        const isInvalid = supportsUserInvalid
            ? el.matches(':user-invalid')
            : el.classList.contains('user-invalid-fallback');

        el.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');

        if (errorId) {
            const ids = (el.getAttribute('aria-describedby') || '')
                .split(/\s+/)
                .filter((id) => id && id !== errorId);
            if (isInvalid) ids.push(errorId);
            if (ids.length > 0) {
                el.setAttribute('aria-describedby', ids.join(' '));
            } else {
                el.removeAttribute('aria-describedby');
            }
        }
    }

    /**
     * Cập nhật thẻ xem trước phạm vi quyền hạn theo vai trò nội bộ được chọn
     * Ưu tiên đọc từ Ma trận phân quyền động (PostgreSQL), dự phòng về INTERNAL_ROLE_META
     * @param {string} roleId Mã vai trò (ROL001..ROL005)
     */
    function updateAccountRolePreview(roleId) {
        const cleanRoleId = String(roleId || 'ROL003').trim().toUpperCase();
        const nameEl = document.getElementById('account-role-preview-name');
        const descEl = document.getElementById('account-role-preview-desc');
        const permsEl = document.getElementById('account-role-preview-perms');

        const matrix = AppState.permissionsMatrix;
        const dynamicRole = matrix?.roles?.find(
            (r) => String(r.RoleID || '').trim().toUpperCase() === cleanRoleId
        );

        if (dynamicRole && Array.isArray(matrix.modules) && matrix.modules.length > 0) {
            if (nameEl) nameEl.textContent = dynamicRole.RoleName || cleanRoleId;
            if (descEl) descEl.textContent = dynamicRole.RoleDescription || 'Quyền truy cập được cấu hình theo Ma trận phân quyền nội bộ.';
            if (permsEl) {
                const rolePerms = dynamicRole.Permissions || {};
                permsEl.innerHTML = matrix.modules
                    .map((mod) => {
                        const lvl = String(rolePerms[mod.key] || 'NONE').toUpperCase();
                        const lvlLabel = getPermissionLevelLabel(mod, lvl);
                        const prefix = lvl === 'NONE' ? '—' : '✓';
                        return `<li><strong>${escapeHtml(mod.label)}:</strong> ${prefix} ${escapeHtml(lvlLabel)}</li>`;
                    })
                    .join('');
            }
            return;
        }

        const meta = INTERNAL_ROLE_META[cleanRoleId] || INTERNAL_ROLE_META.ROL003;
        if (nameEl) nameEl.textContent = meta.name;
        if (descEl) descEl.textContent = meta.desc;
        if (permsEl) {
            permsEl.innerHTML = meta.perms.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
        }
    }

    /**
     * Lấy nhãn hiển thị tiếng Việt cho một mức quyền của phân hệ
     * @param {Object} moduleDef Định nghĩa phân hệ
     * @param {string} level Mã mức quyền ('NONE' | 'VIEW' | 'CREATE' | 'EXECUTE' | 'FULL')
     * @returns {string}
     */
    function getPermissionLevelLabel(moduleDef, level) {
        const clean = String(level || 'NONE').trim().toUpperCase();
        const found = moduleDef?.levels?.find((item) => item.value === clean);
        if (found) return found.label;
        const fallbackMap = {
            NONE: 'Không',
            VIEW: 'Chỉ xem',
            CREATE: 'Tạo & Xem',
            EXECUTE: 'Thực hiện',
            FULL: 'Toàn quyền'
        };
        return fallbackMap[clean] || clean;
    }

    /**
     * Lấy lớp CSS màu sắc tương ứng với mức quyền
     * @param {string} level Mã mức quyền
     * @returns {string}
     */
    function getPermissionLevelClass(level) {
        const clean = String(level || 'NONE').trim().toUpperCase();
        if (clean === 'FULL') return 'perm-level-full';
        if (clean === 'CREATE' || clean === 'EXECUTE') return 'perm-level-action';
        if (clean === 'VIEW') return 'perm-level-view';
        return 'perm-level-none';
    }

    /**
     * Render huy hiệu nhỏ hiển thị mức quyền hiệu lực
     * @param {Object} moduleDef Định nghĩa phân hệ
     * @param {string} level Mã mức quyền
     * @returns {string}
     */
    function renderPermissionLevelBadge(moduleDef, level) {
        const clean = String(level || 'NONE').trim().toUpperCase();
        const label = escapeHtml(getPermissionLevelLabel(moduleDef, clean));
        if (clean === 'NONE') {
            return `<span class="perm-deny">— ${label}</span>`;
        }
        return `<span class="perm-check">✓ ${label}</span>`;
    }

    /**
     * Đồng bộ danh sách Vai trò từ PostgreSQL vào các ô chọn (bộ lọc, tạo tài khoản, chi tiết tài khoản)
     * @param {Array<Object>} roles Danh sách vai trò từ API
     */
    function populateRoleDropdowns(roles = []) {
        try {
            if (!Array.isArray(roles) || roles.length === 0) return;
            AppState.roles = roles;

            const filterSelect = document.getElementById('filter-account-role');
            if (filterSelect) {
                const currentVal = filterSelect.value;
                filterSelect.innerHTML = [
                    '<option value="">Tất cả vai trò</option>',
                    ...roles.map((r) => `<option value="${escapeHtml(r.RoleID)}">${escapeHtml(r.RoleName || r.RoleID)}</option>`)
                ].join('');
                if (currentVal) filterSelect.value = currentVal;
            }

            const createSelect = document.getElementById('account-role-id');
            if (createSelect) {
                const currentVal = createSelect.value;
                createSelect.innerHTML = roles
                    .map((r) => `<option value="${escapeHtml(r.RoleID)}">${escapeHtml(r.RoleName || r.RoleID)}</option>`)
                    .join('');
                if (currentVal && roles.some((r) => r.RoleID === currentVal)) {
                    createSelect.value = currentVal;
                } else if (roles.some((r) => r.RoleID === 'ROL003')) {
                    createSelect.value = 'ROL003';
                } else if (roles[0]) {
                    createSelect.value = roles[0].RoleID;
                }
            }

            const detailSelect = document.getElementById('detail-edit-role-select');
            if (detailSelect) {
                const currentVal = detailSelect.value;
                detailSelect.innerHTML = roles
                    .map((r) => `<option value="${escapeHtml(r.RoleID)}">${escapeHtml(r.RoleName || r.RoleID)}</option>`)
                    .join('');
                if (currentVal && roles.some((r) => r.RoleID === currentVal)) {
                    detailSelect.value = currentVal;
                }
            }
        } catch (error) {
            console.warn('[PortalApp] Lỗi đồng bộ danh sách vai trò lên dropdown:', error.message);
        }
    }

    /**
     * Cập nhật huy hiệu trạng thái lưu của Ma trận phân quyền nội bộ
     * @param {boolean} isDirty Có thay đổi chưa lưu hay không
     */
    function setPermissionsMatrixDirtyState(isDirty) {
        AppState.permissionsMatrixDirty = Boolean(isDirty);
        const badge = document.getElementById('permissions-matrix-status-badge');
        if (!badge) return;
        if (isDirty) {
            badge.className = 'badge badge-warning';
            badge.textContent = 'Chưa lưu';
        } else {
            badge.className = 'badge badge-warning hidden';
            badge.textContent = '';
        }
    }

    /**
     * Tải Ma trận phân quyền nội bộ từ PostgreSQL và render lên Sub-tab Phân quyền
     */
    async function loadPermissionsMatrix() {
        try {
            const res = await window.PortalAPI.getPermissionsMatrix();
            const matrix = res.data || { modules: FALLBACK_PERMISSION_MODULES, roles: [], defaultRolePermissions: {} };
            AppState.permissionsMatrix = matrix;

            if (Array.isArray(matrix.roles) && matrix.roles.length > 0) {
                populateRoleDropdowns(matrix.roles);
            }
            renderPermissionsMatrix();
            setPermissionsMatrixDirtyState(false);

            const createRoleSelect = document.getElementById('account-role-id');
            if (createRoleSelect) {
                updateAccountRolePreview(createRoleSelect.value);
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi tải Ma trận phân quyền:', error.message);
            showToast(`Không thể tải Ma trận phân quyền: ${error.message}`, 'error');
        }
    }

    /**
     * Render bảng Ma trận phân quyền tương tác theo Vai trò (Sub-tab Phân quyền)
     */
    function renderPermissionsMatrix() {
        const thead = document.getElementById('permissions-matrix-thead');
        const tbody = document.getElementById('permissions-matrix-tbody');
        if (!thead || !tbody) return;

        const matrix = AppState.permissionsMatrix;
        const modules = (matrix && Array.isArray(matrix.modules) && matrix.modules.length > 0)
            ? matrix.modules
            : FALLBACK_PERMISSION_MODULES;
        const roles = (matrix && Array.isArray(matrix.roles)) ? matrix.roles : [];

        if (roles.length === 0) {
            thead.innerHTML = '<tr><th>Phân hệ / Chức năng</th><th class="text-center">Vai trò</th></tr>';
            tbody.innerHTML = '<tr><td colspan="2" class="text-center text-muted">Chưa có dữ liệu vai trò trong PostgreSQL.</td></tr>';
            return;
        }

        const canEdit = hasPermission('MANAGE_SYSTEM_CONFIG');

        thead.innerHTML = `
            <tr>
                <th>Phân hệ</th>
                ${roles
                    .map(
                        (role) => `
                    <th class="text-center" title="Mã vai trò: ${escapeHtml(role.RoleID)}">
                        <div class="matrix-role-header">
                            <span>${escapeHtml(role.RoleName || role.RoleID)}</span>
                        </div>
                    </th>
                `
                    )
                    .join('')}
            </tr>
        `;

        tbody.innerHTML = modules
            .map((mod) => {
                const cells = roles
                    .map((role) => {
                        const roleId = String(role.RoleID || '').trim().toUpperCase();
                        const currentVal = String((role.Permissions && role.Permissions[mod.key]) || 'NONE').toUpperCase();
                        const isProtectedAdmin = roleId === 'ROL001';

                        if (!canEdit || isProtectedAdmin) {
                            const lockNote = isProtectedAdmin
                                ? ' title="Vai trò Quản trị viên gốc luôn được bảo vệ toàn quyền"'
                                : '';
                            const label = escapeHtml(getPermissionLevelLabel(mod, currentVal));
                            return `<td class="text-center"${lockNote}><span class="matrix-perm-static">${label}</span></td>`;
                        }

                        const levelCls = getPermissionLevelClass(currentVal);
                        const optionsHtml = (mod.levels || [])
                            .map((lvl) => {
                                return `<option value="${escapeHtml(lvl.value)}"${lvl.value === currentVal ? ' selected' : ''}>${escapeHtml(lvl.label)}</option>`;
                            })
                            .join('');

                        return `
                            <td class="text-center">
                                <select
                                    class="matrix-perm-select ${levelCls}"
                                    data-matrix-role-id="${escapeHtml(roleId)}"
                                    data-matrix-module="${escapeHtml(mod.key)}"
                                    aria-label="${escapeHtml(mod.label)} - ${escapeHtml(role.RoleName || roleId)}"
                                >
                                    ${optionsHtml}
                                </select>
                            </td>
                        `;
                    })
                    .join('');

                return `
                    <tr>
                        <td>
                            <span class="matrix-module-title" title="${escapeHtml(mod.description || '')}">${escapeHtml(mod.label)}</span>
                        </td>
                        ${cells}
                    </tr>
                `;
            })
            .join('');
    }

    /**
     * Lưu các thay đổi trên Ma trận phân quyền nội bộ vào PostgreSQL
     */
    async function handleSavePermissionsMatrix() {
        const saveBtn = document.getElementById('btn-save-permissions-matrix');
        try {
            if (!hasPermission('MANAGE_SYSTEM_CONFIG')) {
                showToast('Chỉ Quản trị viên mới có quyền lưu Ma trận phân quyền.', 'error');
                return;
            }

            const selects = document.querySelectorAll('#permissions-matrix-tbody select[data-matrix-role-id]');
            const rolesPayload = {};
            selects.forEach((sel) => {
                const roleId = sel.getAttribute('data-matrix-role-id');
                const modKey = sel.getAttribute('data-matrix-module');
                if (!roleId || !modKey) return;
                if (!rolesPayload[roleId]) rolesPayload[roleId] = {};
                rolesPayload[roleId][modKey] = sel.value;
            });

            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.textContent = 'Đang lưu...';
            }

            const res = await window.PortalAPI.updatePermissionsMatrix(rolesPayload);
            AppState.permissionsMatrix = res.data;
            renderPermissionsMatrix();
            setPermissionsMatrixDirtyState(false);
            showToast(res.message || 'Đã lưu Ma trận phân quyền vào PostgreSQL thành công!', 'success');

            // Làm mới thông tin phiên hiện tại và danh sách tài khoản để đồng bộ quyền
            await Promise.all([
                loadAccountsList(),
                window.PortalAPI.getMe().then((me) => {
                    if (me && me.data) updateHeaderUserUI(me.data);
                }).catch(() => {})
            ]);
        } catch (error) {
            console.error('[PortalApp] Lỗi lưu Ma trận phân quyền:', error.message);
            showToast(`Không thể lưu Ma trận phân quyền: ${error.message}`, 'error');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Lưu thay đổi';
            }
        }
    }

    /**
     * Khôi phục các ô chọn trên Ma trận phân quyền về mức chuẩn mặc định (cần nhấn Lưu để ghi DB)
     */
    function handleResetPermissionsMatrix() {
        try {
            const defaults = AppState.permissionsMatrix?.defaultRolePermissions;
            if (!defaults) return;

            const selects = document.querySelectorAll('#permissions-matrix-tbody select[data-matrix-role-id]');
            selects.forEach((sel) => {
                const roleId = sel.getAttribute('data-matrix-role-id');
                const modKey = sel.getAttribute('data-matrix-module');
                const defVal = defaults[roleId]?.[modKey];
                if (defVal) {
                    sel.value = defVal;
                    sel.className = `matrix-perm-select ${getPermissionLevelClass(defVal)}`;
                }
            });

            setPermissionsMatrixDirtyState(true);
            showToast('Đã khôi phục giá trị mặc định trên bảng. Nhấn "Lưu thay đổi" để áp dụng vào PostgreSQL.', 'info');
        } catch (error) {
            console.error('[PortalApp] Lỗi khôi phục Ma trận phân quyền:', error.message);
        }
    }

    /**
     * Tải danh sách nhân viên nội bộ từ API để hiển thị trong dropdown Nhân viên liên kết
     */
    async function loadInternalEmployeesOptions() {
        const selectEl = document.getElementById('account-employee-id');
        if (!selectEl) return;

        try {
            const res = await window.PortalAPI.getEmployees();
            const employees = Array.isArray(res.data) ? res.data : [];
            AppState.employees = employees;

            const currentVal = selectEl.value;
            const optionsHtml = [
                '<option value="">-- Không liên kết nhân viên --</option>',
                ...employees.map((emp) => {
                    const empId = escapeHtml(emp.EmployeeID || emp.employee_id || '');
                    const fullName = escapeHtml(emp.FullName || emp.fullname || empId);
                    const dept = emp.Department ? ` (${escapeHtml(emp.Department)})` : '';
                    return `<option value="${empId}">${fullName}${dept}</option>`;
                })
            ].join('');

            selectEl.innerHTML = optionsHtml;
            if (currentVal && employees.some((e) => String(e.EmployeeID || e.employee_id || '') === currentVal)) {
                selectEl.value = currentVal;
            }
        } catch (error) {
            console.warn('[PortalApp] Không thể tải danh sách nhân viên từ PostgreSQL:', error.message);
        }
    }

    /**
     * Hiển thị màn hình Tạo tài khoản nội bộ rộng toàn vùng làm việc
     */
    async function showCreateAccountView() {
        if (!hasPermission('MANAGE_SYSTEM_CONFIG')) {
            showToast('Chỉ Quản trị viên mới có quyền tạo tài khoản nội bộ mới.', 'error');
            return;
        }
        const listView = document.getElementById('accounts-list-view');
        const createView = document.getElementById('account-create-view');
        const detailView = document.getElementById('account-detail-view');
        if (listView) listView.classList.add('hidden');
        if (detailView) detailView.classList.add('hidden');
        if (createView) createView.classList.remove('hidden');

        if (!AppState.permissionsMatrix || !Array.isArray(AppState.roles) || AppState.roles.length === 0) {
            await loadPermissionsMatrix();
        }

        const roleSelect = document.getElementById('account-role-id');
        updateAccountRolePreview(roleSelect ? roleSelect.value : 'ROL003');

        await loadInternalEmployeesOptions();

        const usernameInput = document.getElementById('account-username');
        if (usernameInput) {
            window.setTimeout(() => usernameInput.focus(), 50);
        }
    }

    /**
     * Quay lại màn hình Danh sách tài khoản
     */
    function showAccountsListView() {
        const listView = document.getElementById('accounts-list-view');
        const createView = document.getElementById('account-create-view');
        const detailView = document.getElementById('account-detail-view');
        if (createView) createView.classList.add('hidden');
        if (detailView) detailView.classList.add('hidden');
        if (listView) listView.classList.remove('hidden');
    }

    /**
     * Định dạng trạng thái nhân viên sang nhãn tiếng Việt
     * @param {string} status Trạng thái nhân viên từ bảng employee
     * @returns {{ label: string, badgeClass: string }}
     */
    function getEmployeeStatusMeta(status) {
        const normalized = String(status || '').trim().toUpperCase();
        if (normalized === 'ACTIVE' || normalized === 'WORKING') {
            return { label: 'Đang làm việc', badgeClass: 'badge-active' };
        }
        if (normalized === 'INACTIVE' || normalized === 'RESIGNED' || normalized === 'TERMINATED') {
            return { label: 'Ngưng công tác', badgeClass: 'badge-danger' };
        }
        return { label: status || 'Chưa xác định', badgeClass: 'badge-neutral' };
    }

    /**
     * Mở màn hình Chi tiết tài khoản & Hồ sơ nhân viên từ PostgreSQL
     * @param {string} accountId Mã tài khoản hoặc Username
     * @param {Object} [options={}] Tùy chọn ({ focusPermissions: boolean })
     */
    async function openAccountDetailView(accountId, options = {}) {
        try {
            if (!accountId) return;

            if (!AppState.permissionsMatrix) {
                await loadPermissionsMatrix();
            }

            const res = await window.PortalAPI.getAccountById(accountId);
            const acc = res.data;
            if (!acc) {
                showToast('Không tìm thấy thông tin chi tiết tài khoản.', 'warning');
                return;
            }

            AppState.selectedAccountDetail = acc;
            renderAccountDetailView(acc);

            const listView = document.getElementById('accounts-list-view');
            const createView = document.getElementById('account-create-view');
            const detailView = document.getElementById('account-detail-view');
            if (listView) listView.classList.add('hidden');
            if (createView) createView.classList.add('hidden');
            if (detailView) detailView.classList.remove('hidden');

            if (options && options.focusPermissions) {
                const permCard = document.getElementById('account-permissions-card');
                if (permCard) {
                    window.setTimeout(() => {
                        permCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        permCard.classList.add('perm-card-highlight');
                        window.setTimeout(() => permCard.classList.remove('perm-card-highlight'), 1400);
                    }, 80);
                }
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tải chi tiết tài khoản:', error.message);
            showToast(`Không thể tải chi tiết tài khoản: ${error.message}`, 'error');
        }
    }

    /**
     * Đổ dữ liệu tài khoản & thông tin nhân viên (từ bảng employee) lên màn hình chi tiết
     * @param {Object} acc Dữ liệu tài khoản đã chuẩn hóa
     */
    function renderAccountDetailView(acc) {
        if (!acc) return;

        const isLocked = String(acc.AccountStatus || '').toUpperCase() === 'LOCKED';
        const nextStatus = isLocked ? 'ACTIVE' : 'LOCKED';

        const titleEl = document.getElementById('account-detail-title');
        if (titleEl) titleEl.textContent = `Chi tiết tài khoản: ${acc.Username || acc.AccountID}`;

        const statusBadgeWrap = document.getElementById('account-detail-status-badge');
        if (statusBadgeWrap) {
            statusBadgeWrap.outerHTML = renderAccountStatusBadge(acc.AccountStatus).replace(
                '<span ',
                '<span id="account-detail-status-badge" '
            );
        }

        const toggleStatusBtn = document.getElementById('btn-detail-toggle-account-status');
        if (toggleStatusBtn) {
            const canConfig = hasPermission('MANAGE_SYSTEM_CONFIG');
            toggleStatusBtn.textContent = isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản';
            toggleStatusBtn.className = `btn ${isLocked ? 'btn-teal' : 'btn-danger-ghost'} btn-sm${canConfig ? '' : ' hidden'}`;
            toggleStatusBtn.setAttribute('data-account-id', acc.AccountID || '');
            toggleStatusBtn.setAttribute('data-next-status', nextStatus);
        }

        // Thông tin nhân viên từ bảng Employee
        const emp = acc.employee || null;
        const empEmptyEl = document.getElementById('emp-detail-empty');
        const empGridEl = document.getElementById('emp-detail-grid');
        const empFullNameEl = document.getElementById('emp-detail-fullname');
        const empStatusBadgeEl = document.getElementById('emp-detail-status-badge');

        if (emp && emp.EmployeeID) {
            const empStatus = getEmployeeStatusMeta(emp.EmployeeStatus);
            if (empEmptyEl) empEmptyEl.classList.add('hidden');
            if (empGridEl) empGridEl.classList.remove('hidden');
            if (empFullNameEl) empFullNameEl.textContent = emp.FullName || acc.FullName || '-';
            if (empStatusBadgeEl) {
                empStatusBadgeEl.className = `badge ${empStatus.badgeClass}`;
                empStatusBadgeEl.textContent = empStatus.label;
            }
            const setTxt = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val || '-';
            };
            setTxt('emp-detail-id', emp.EmployeeID);
            setTxt('emp-detail-department', emp.Department);
            setTxt('emp-detail-email', emp.Email);
            setTxt('emp-detail-phone', emp.Phone);
            setTxt('emp-detail-role', emp.RoleName || emp.RoleID);
            setTxt('emp-detail-status-text', empStatus.label);
        } else {
            if (empEmptyEl) empEmptyEl.classList.remove('hidden');
            if (empGridEl) empGridEl.classList.add('hidden');
            if (empFullNameEl) empFullNameEl.textContent = 'Chưa liên kết nhân viên';
            if (empStatusBadgeEl) {
                empStatusBadgeEl.className = 'badge badge-neutral';
                empStatusBadgeEl.textContent = 'Tài khoản hệ thống';
            }
        }

        // Thông tin tài khoản hệ thống
        const setAccTxt = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val || '-';
        };
        setAccTxt('acc-detail-id', acc.AccountID);
        setAccTxt('acc-detail-username', acc.Username);
        setAccTxt('acc-detail-email', acc.Email);
        setAccTxt('acc-detail-role-badge', acc.RoleName || acc.RoleID);
        setAccTxt('acc-detail-role-desc', acc.RoleDescription || acc.RoleName || '-');
        setAccTxt('acc-detail-created-at', acc.CreatedAt ? formatDate(acc.CreatedAt, true) : '-');
        setAccTxt('acc-detail-last-login', acc.LastLogin ? formatDate(acc.LastLogin, true) : 'Chưa đăng nhập');

        // Form đổi mật khẩu
        const pwdTargetEl = document.getElementById('pwd-target-username');
        const pwdAccIdEl = document.getElementById('pwd-account-id');
        if (pwdTargetEl) pwdTargetEl.textContent = acc.Username || acc.AccountID || '-';
        if (pwdAccIdEl) pwdAccIdEl.value = acc.AccountID || '';

        const pwdForm = document.getElementById('change-password-form');
        if (pwdForm) {
            pwdForm.reset();
            pwdForm.querySelectorAll('input').forEach((input) => {
                input.classList.remove('user-invalid-fallback');
                input.setCustomValidity('');
                syncCreateAccountFieldAria(input);
            });
        }

        // Khung Phân quyền linh hoạt cho tài khoản (Đổi vai trò + Ghi đè quyền riêng)
        renderAccountPermissionsSection(acc);
    }

    /**
     * Lấy bản đồ quyền mặc định của một RoleID từ Ma trận phân quyền đang tải
     * @param {string} roleId Mã vai trò
     * @returns {Object}
     */
    function getRoleDefaultPermissionsMap(roleId) {
        const cleanRoleId = String(roleId || 'ROL003').trim().toUpperCase();
        const roleFromMatrix = AppState.permissionsMatrix?.roles?.find(
            (r) => String(r.RoleID || '').trim().toUpperCase() === cleanRoleId
        );
        if (roleFromMatrix && roleFromMatrix.Permissions) {
            return roleFromMatrix.Permissions;
        }
        return AppState.permissionsMatrix?.defaultRolePermissions?.[cleanRoleId] || {
            DASHBOARD: 'VIEW',
            CLAIMS_INTAKE: 'CREATE',
            CLAIMS_ASSESSMENT: 'NONE',
            CATALOGS: 'VIEW',
            SYSTEM_CONFIG: 'NONE'
        };
    }

    /**
     * Render khu vực Phân quyền & Vai trò sử dụng bên trong màn hình Chi tiết tài khoản
     * @param {Object} acc Đối tượng tài khoản đang xem
     */
    function renderAccountPermissionsSection(acc) {
        const tbody = document.getElementById('detail-account-permissions-tbody');
        if (!tbody || !acc) return;

        const canManage = hasPermission('MANAGE_SYSTEM_CONFIG');
        const adminControls = document.getElementById('detail-permissions-admin-controls');
        const actionsBar = document.getElementById('detail-permissions-actions');
        const readonlyHint = document.getElementById('detail-permissions-readonly-hint');
        const overrideHeader = document.getElementById('detail-perm-override-col-header');
        const roleSelect = document.getElementById('detail-edit-role-select');
        const syncCheckbox = document.getElementById('detail-sync-employee-role');
        const syncHint = document.getElementById('detail-sync-employee-hint');

        if (adminControls) adminControls.classList.toggle('hidden', !canManage);
        if (actionsBar) actionsBar.classList.toggle('hidden', !canManage);
        if (readonlyHint) readonlyHint.classList.toggle('hidden', canManage);
        if (overrideHeader) {
            overrideHeader.textContent = canManage ? 'Tùy chỉnh cho tài khoản' : 'Nguồn áp dụng';
        }

        const accRoleId = String(acc.RoleID || 'ROL003').trim().toUpperCase();
        if (roleSelect) {
            if (AppState.roles && AppState.roles.length > 0) {
                populateRoleDropdowns(AppState.roles);
            }
            roleSelect.value = accRoleId;
        }

        if (syncCheckbox) {
            const hasEmp = Boolean(acc.EmployeeID);
            syncCheckbox.checked = hasEmp;
            syncCheckbox.disabled = !hasEmp;
            if (syncHint) {
                syncHint.textContent = hasEmp
                    ? `Tự động cập nhật vai trò cho nhân viên ${acc.EmployeeID} (${acc.FullName || ''}) trong bảng Nhân viên.`
                    : 'Tài khoản chưa liên kết nhân viên nên chỉ cập nhật trên bảng Tài khoản.';
            }
        }

        const modules = (AppState.permissionsMatrix?.modules && AppState.permissionsMatrix.modules.length > 0)
            ? AppState.permissionsMatrix.modules
            : FALLBACK_PERMISSION_MODULES;
        const roleDefaults = getRoleDefaultPermissionsMap(accRoleId);
        const customPerms = (acc.CustomPermissions && typeof acc.CustomPermissions === 'object')
            ? acc.CustomPermissions
            : {};

        updateAccountCustomPermBadge(customPerms);

        tbody.innerHTML = modules
            .map((mod) => {
                const defaultLevel = String(roleDefaults[mod.key] || 'NONE').toUpperCase();
                const customLevel = customPerms[mod.key] ? String(customPerms[mod.key]).toUpperCase() : 'INHERIT';
                const effectiveLevel = customLevel === 'INHERIT' ? defaultLevel : customLevel;

                if (!canManage) {
                    const sourceBadge = customLevel === 'INHERIT'
                        ? '<span class="badge badge-neutral">Theo vai trò</span>'
                        : '<span class="badge badge-override">Cấp riêng</span>';
                    return `
                        <tr>
                            <td><strong>${escapeHtml(mod.label)}</strong></td>
                            <td>${renderPermissionLevelBadge(mod, defaultLevel)}</td>
                            <td>${sourceBadge}</td>
                            <td class="text-right">${renderPermissionLevelBadge(mod, effectiveLevel)}</td>
                        </tr>
                    `;
                }

                const defaultLabel = getPermissionLevelLabel(mod, defaultLevel);
                const selectCls = [
                    'matrix-perm-select',
                    getPermissionLevelClass(effectiveLevel),
                    customLevel !== 'INHERIT' ? 'is-override' : ''
                ]
                    .filter(Boolean)
                    .join(' ');

                const optionsHtml = [
                    `<option value="INHERIT"${customLevel === 'INHERIT' ? ' selected' : ''}>Kế thừa vai trò (${escapeHtml(defaultLabel)})</option>`,
                    ...(mod.levels || []).map((lvl) => {
                        const prefix = lvl.value === 'NONE' ? '— ' : '✓ ';
                        return `<option value="${escapeHtml(lvl.value)}"${customLevel === lvl.value ? ' selected' : ''}>Ghi đè: ${prefix}${escapeHtml(lvl.label)}</option>`;
                    })
                ].join('');

                return `
                    <tr data-acc-perm-module="${escapeHtml(mod.key)}">
                        <td>
                            <span class="matrix-module-title">${escapeHtml(mod.label)}</span>
                            <span class="matrix-module-desc">${escapeHtml(mod.description || '')}</span>
                        </td>
                        <td data-col="role-default">${renderPermissionLevelBadge(mod, defaultLevel)}</td>
                        <td>
                            <select
                                class="${selectCls}"
                                data-account-perm-select="${escapeHtml(mod.key)}"
                                aria-label="Quyền tài khoản cho ${escapeHtml(mod.label)}"
                            >
                                ${optionsHtml}
                            </select>
                        </td>
                        <td class="text-right" data-col="effective">${renderPermissionLevelBadge(mod, effectiveLevel)}</td>
                    </tr>
                `;
            })
            .join('');
    }

    /**
     * Cập nhật huy hiệu trạng thái tùy chỉnh quyền trên tiêu đề thẻ Phân quyền tài khoản
     * @param {Object} customPerms Bản đồ quyền ghi đè hiện tại
     */
    function updateAccountCustomPermBadge(customPerms = {}) {
        const badge = document.getElementById('acc-detail-custom-perm-badge');
        if (!badge) return;
        const count = Object.keys(customPerms || {}).length;
        if (count > 0) {
            badge.className = 'badge badge-override';
            badge.textContent = `Ghi đè ${count} phân hệ`;
        } else {
            badge.className = 'badge badge-neutral';
            badge.textContent = 'Kế thừa theo vai trò';
        }
    }

    /**
     * Cập nhật xem trước cột "Mặc định vai trò" và "Hiệu lực" khi Admin đổi Vai trò hoặc đổi ô ghi đè quyền
     */
    function refreshAccountPermissionPreviewRows() {
        const roleSelect = document.getElementById('detail-edit-role-select');
        const selectedRoleId = roleSelect ? roleSelect.value : (AppState.selectedAccountDetail?.RoleID || 'ROL003');
        const roleDefaults = getRoleDefaultPermissionsMap(selectedRoleId);
        const modules = (AppState.permissionsMatrix?.modules && AppState.permissionsMatrix.modules.length > 0)
            ? AppState.permissionsMatrix.modules
            : FALLBACK_PERMISSION_MODULES;
        const modMap = new Map(modules.map((m) => [m.key, m]));

        const nextCustom = {};
        document.querySelectorAll('#detail-account-permissions-tbody tr[data-acc-perm-module]').forEach((row) => {
            const modKey = row.getAttribute('data-acc-perm-module');
            const mod = modMap.get(modKey);
            const sel = row.querySelector('select[data-account-perm-select]');
            if (!mod || !sel) return;

            const defaultLevel = String(roleDefaults[modKey] || 'NONE').toUpperCase();
            const defaultLabel = getPermissionLevelLabel(mod, defaultLevel);

            // Cập nhật nhãn của option INHERIT theo vai trò vừa chọn
            const inheritOpt = sel.querySelector('option[value="INHERIT"]');
            if (inheritOpt) {
                inheritOpt.textContent = `Kế thừa vai trò (${defaultLabel})`;
            }

            const chosenVal = sel.value;
            const isOverride = chosenVal !== 'INHERIT';
            if (isOverride) {
                nextCustom[modKey] = chosenVal;
            }
            const effectiveLevel = isOverride ? chosenVal : defaultLevel;

            sel.className = [
                'matrix-perm-select',
                getPermissionLevelClass(effectiveLevel),
                isOverride ? 'is-override' : ''
            ]
                .filter(Boolean)
                .join(' ');

            const defaultCell = row.querySelector('[data-col="role-default"]');
            const effCell = row.querySelector('[data-col="effective"]');
            if (defaultCell) defaultCell.innerHTML = renderPermissionLevelBadge(mod, defaultLevel);
            if (effCell) effCell.innerHTML = renderPermissionLevelBadge(mod, effectiveLevel);
        });

        updateAccountCustomPermBadge(nextCustom);
    }

    /**
     * Lưu thay đổi Vai trò (kèm đồng bộ bảng Employee) và Quyền ghi đè riêng cho tài khoản đang xem
     */
    async function handleSaveAccountPermissions() {
        const saveBtn = document.getElementById('btn-save-account-permissions');
        try {
            if (!hasPermission('MANAGE_SYSTEM_CONFIG')) {
                showToast('Chỉ Quản trị viên mới có quyền phân quyền tài khoản.', 'error');
                return;
            }

            const targetAcc = AppState.selectedAccountDetail;
            if (!targetAcc || !targetAcc.AccountID) {
                showToast('Không xác định được tài khoản cần phân quyền.', 'error');
                return;
            }

            const roleId = document.getElementById('detail-edit-role-select')?.value || targetAcc.RoleID;
            const syncCheckbox = document.getElementById('detail-sync-employee-role');
            const syncEmployeeRole = syncCheckbox ? Boolean(syncCheckbox.checked) : true;

            const customPermissions = {};
            document.querySelectorAll('#detail-account-permissions-tbody select[data-account-perm-select]').forEach((sel) => {
                const modKey = sel.getAttribute('data-account-perm-select');
                if (modKey && sel.value && sel.value !== 'INHERIT') {
                    customPermissions[modKey] = sel.value;
                }
            });

            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.textContent = 'Đang lưu...';
            }

            const res = await window.PortalAPI.updateAccountPermissions(targetAcc.AccountID, {
                roleId,
                customPermissions,
                syncEmployeeRole
            });

            const updatedAcc = res.data;
            AppState.selectedAccountDetail = updatedAcc;
            renderAccountDetailView(updatedAcc);
            showToast(res.message || `Đã cập nhật phân quyền cho tài khoản "${updatedAcc.Username}".`, 'success');

            // Nếu tài khoản vừa cập nhật là tài khoản đang đăng nhập -> đồng bộ ngay phiên làm việc & UI
            const currentUser = AppState.currentUser || window.PortalAPI.getCurrentUser();
            if (currentUser && String(currentUser.AccountID).trim() === String(updatedAcc.AccountID).trim()) {
                window.PortalAPI.setSession(updatedAcc);
                updateHeaderUserUI(updatedAcc);
            }

            // Làm mới bảng danh sách tài khoản ở nền
            await loadAccountsList();
        } catch (error) {
            console.error('[PortalApp] Lỗi lưu phân quyền tài khoản:', error.message);
            showToast(`Không thể lưu phân quyền: ${error.message}`, 'error');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'Lưu phân quyền';
            }
        }
    }

    /**
     * Đặt lại toàn bộ các ô ghi đè quyền của tài khoản đang xem về "Kế thừa theo vai trò"
     */
    function handleResetAccountPermissions() {
        try {
            document.querySelectorAll('#detail-account-permissions-tbody select[data-account-perm-select]').forEach((sel) => {
                sel.value = 'INHERIT';
            });
            refreshAccountPermissionPreviewRows();
            showToast('Đã đặt tất cả phân hệ về kế thừa theo vai trò. Nhấn "Lưu phân quyền" để lưu vào PostgreSQL.', 'info');
        } catch (error) {
            console.error('[PortalApp] Lỗi đặt lại quyền tài khoản:', error.message);
        }
    }

    /**
     * Bật/tắt hiển thị mật khẩu cho một ô input bất kỳ theo id
     * @param {string} inputId ID của thẻ input mật khẩu
     * @param {HTMLElement} toggleBtn Nút bấm tương ứng
     */
    function togglePasswordFieldById(inputId, toggleBtn) {
        const pwdInput = document.getElementById(inputId);
        if (!pwdInput || !toggleBtn) return;

        const isHidden = pwdInput.type === 'password';
        pwdInput.type = isHidden ? 'text' : 'password';
        toggleBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
        toggleBtn.setAttribute('aria-label', isHidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
        toggleBtn.textContent = isHidden ? 'Ẩn' : 'Hiện';
    }

    /**
     * Xử lý thay đổi mật khẩu tài khoản trong màn hình Chi tiết tài khoản
     * @param {Event} event Sự kiện submit form
     */
    async function handleChangeAccountPassword(event) {
        event.preventDefault();
        const form = event.currentTarget || document.getElementById('change-password-form');
        const submitBtn = document.getElementById('btn-submit-change-password');

        try {
            const accountId = document.getElementById('pwd-account-id')?.value.trim() || '';
            const newPwdInput = document.getElementById('account-new-password');
            const confirmPwdInput = document.getElementById('account-confirm-password');
            const newPassword = newPwdInput ? newPwdInput.value : '';
            const confirmPassword = confirmPwdInput ? confirmPwdInput.value : '';

            if (!accountId) {
                showToast('Không xác định được tài khoản cần đổi mật khẩu.', 'error');
                return;
            }

            if (confirmPwdInput) {
                if (newPassword !== confirmPassword) {
                    confirmPwdInput.setCustomValidity('Mật khẩu xác nhận không khớp.');
                } else {
                    confirmPwdInput.setCustomValidity('');
                }
            }

            if (form) {
                const inputs = form.querySelectorAll('input[type="password"], input[type="text"]');
                let firstInvalid = null;
                inputs.forEach((el) => {
                    if (!el.checkValidity()) {
                        el.classList.add('user-invalid-fallback');
                        if (!firstInvalid) firstInvalid = el;
                    } else {
                        el.classList.remove('user-invalid-fallback');
                    }
                    syncCreateAccountFieldAria(el);
                });

                if (firstInvalid) {
                    firstInvalid.focus();
                    showToast(
                        newPassword !== confirmPassword
                            ? 'Mật khẩu xác nhận không trùng khớp.'
                            : 'Mật khẩu mới phải có ít nhất 6 ký tự.',
                        'warning'
                    );
                    return;
                }
            }

            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Đang cập nhật...';
            }

            const res = await window.PortalAPI.changeAccountPassword(accountId, newPassword);
            showToast(res.message || 'Đã cập nhật mật khẩu thành công!', 'success');

            if (form) {
                form.reset();
                form.querySelectorAll('input').forEach((el) => {
                    el.classList.remove('user-invalid-fallback');
                    el.setCustomValidity('');
                    syncCreateAccountFieldAria(el);
                });
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khi thay đổi mật khẩu:', error.message);
            showToast(`Không thể đổi mật khẩu: ${error.message}`, 'error');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Cập nhật mật khẩu';
            }
        }
    }

    /**
     * Bật/tắt hiển thị mật khẩu khởi tạo trong màn hình tạo tài khoản
     */
    function toggleAccountPasswordVisibility() {
        const pwdInput = document.getElementById('account-password');
        const toggleBtn = document.getElementById('btn-toggle-account-password');
        if (!pwdInput || !toggleBtn) return;

        const isHidden = pwdInput.type === 'password';
        pwdInput.type = isHidden ? 'text' : 'password';
        toggleBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
        toggleBtn.setAttribute('aria-label', isHidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
        toggleBtn.textContent = isHidden ? 'Ẩn' : 'Hiện';
    }

    /**
     * Xử lý tạo tài khoản nội bộ mới từ màn hình Tạo tài khoản (#create-account-form)
     * @param {Event} event Sự kiện submit form
     */
    async function handleCreateAccount(event) {
        event.preventDefault();
        if (!hasPermission('MANAGE_SYSTEM_CONFIG')) {
            showToast('Chỉ Quản trị viên mới có quyền tạo tài khoản mới.', 'error');
            return;
        }
        const form = event.currentTarget || document.getElementById('create-account-form');
        const submitBtn = document.getElementById('btn-submit-account');

        try {
            if (form) {
                const controls = form.querySelectorAll('input, select, textarea');
                let firstInvalid = null;
                controls.forEach((el) => {
                    if (!el.checkValidity()) {
                        el.classList.add('user-invalid-fallback');
                        if (!firstInvalid) firstInvalid = el;
                    } else {
                        el.classList.remove('user-invalid-fallback');
                    }
                    syncCreateAccountFieldAria(el);
                });

                if (firstInvalid) {
                    firstInvalid.focus();
                    showToast('Vui lòng kiểm tra lại các trường thông tin bắt buộc.', 'warning');
                    return;
                }
            }

            const username = document.getElementById('account-username')?.value.trim() || '';
            const password = document.getElementById('account-password')?.value || '';
            const email = document.getElementById('account-email')?.value.trim() || '';
            const roleId = document.getElementById('account-role-id')?.value || 'ROL003';
            const accountStatus = document.getElementById('account-status')?.value || 'ACTIVE';
            const employeeId = document.getElementById('account-employee-id')?.value || null;

            if (!username || !email || password.length < 6) {
                showToast('Vui lòng nhập đầy đủ Tên đăng nhập, Email và Mật khẩu (tối thiểu 6 ký tự).', 'warning');
                return;
            }

            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Đang lưu...';
            }

            const res = await window.PortalAPI.createAccount({
                username,
                password,
                email,
                roleId,
                accountStatus,
                status: accountStatus,
                employeeId: employeeId || null
            });

            showToast(res.message || `Đã tạo tài khoản ${username} thành công!`, 'success');

            if (form) form.reset();
            showAccountsListView();
            await loadAccountsList();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi tạo tài khoản mới:', error.message);
            showToast(`Không thể tạo tài khoản: ${error.message}`, 'error');
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Lưu tài khoản';
            }
        }
    }

    /**
     * Đổi trạng thái tài khoản (ACTIVE <-> LOCKED)
     * @param {string} accountId Mã tài khoản
     * @param {string} nextStatus Trạng thái mới
     */
    async function handleToggleAccountStatus(accountId, nextStatus) {
        try {
            if (!hasPermission('MANAGE_SYSTEM_CONFIG')) {
                showToast('Chỉ Quản trị viên mới có quyền khóa hoặc mở khóa tài khoản.', 'error');
                return;
            }
            if (!accountId) return;
            const res = await window.PortalAPI.updateAccountStatus(accountId, nextStatus);
            showToast(res.message || `Đã cập nhật trạng thái tài khoản ${accountId}.`, 'success');
            await loadAccountsList();
        } catch (error) {
            console.error('[PortalApp] Lỗi cập nhật trạng thái tài khoản:', error.message);
            showToast(`Không thể cập nhật trạng thái: ${error.message}`, 'error');
        }
    }

    /**
     * Hiển thị màn hình đăng nhập toàn trang và ẩn giao diện Portal chính
     */
    function showAuthScreen() {
        const authEl = document.getElementById('auth-screen');
        const layoutEl = document.getElementById('app-layout');
        if (authEl) authEl.classList.remove('hidden');
        if (layoutEl) layoutEl.classList.add('hidden');
    }

    /**
     * Ẩn màn hình đăng nhập và hiển thị giao diện Portal chính
     */
    function showPortalLayout() {
        const authEl = document.getElementById('auth-screen');
        const layoutEl = document.getElementById('app-layout');
        if (authEl) authEl.classList.add('hidden');
        if (layoutEl) layoutEl.classList.remove('hidden');
    }

    /**
     * Thực hiện đăng nhập hoặc chuyển nhanh giữa các tài khoản Demo
     * @param {string} username Tên đăng nhập
     * @param {string} [password='123456'] Mật khẩu
     */
    async function performLogin(username, password = '123456') {
        try {
            const modalErrBox = document.getElementById('login-error-msg');
            const authErrBox = document.getElementById('auth-error-msg');
            if (modalErrBox) modalErrBox.classList.add('hidden');
            if (authErrBox) authErrBox.classList.add('hidden');

            const res = await window.PortalAPI.login(username, password);
            const acc = res.account || window.PortalAPI.getCurrentUser();
            updateHeaderUserUI(acc);
            closeModal('login-modal');
            showPortalLayout();

            // Khôi phục trạng thái thu gọn menu bên trái nếu người dùng đã chọn trước đó
            try {
                if (window.innerWidth > 768 && localStorage.getItem('affina_portal_sidebar_collapsed') === '1') {
                    document.getElementById('app-sidebar')?.classList.add('collapsed');
                }
            } catch (storageErr) {
                console.warn('[PortalApp] Không thể đọc trạng thái sidebar:', storageErr.message);
            }

            showToast(
                `Xin chào ${acc.FullName || acc.Username} (${acc.RoleName || acc.RoleID})!`,
                'success'
            );

            // Nếu tab hiện tại không thuộc quyền của tài khoản mới đăng nhập, tự động chuyển về Tổng quan
            const targetTab = canAccessTab(AppState.currentTab, acc)
                ? AppState.currentTab
                : 'tab-dashboard';

            // Kiểm tra trạng thái Server/DB và làm mới dữ liệu phân hệ hiện tại
            await Promise.all([
                checkAndRenderServerStatus(),
                prepareNewClaimForm(),
                switchTab(targetTab)
            ]);
        } catch (error) {
            console.error('[PortalApp] Lỗi đăng nhập:', error.message);
            const modalErrBox = document.getElementById('login-error-msg');
            const authErrBox = document.getElementById('auth-error-msg');
            if (modalErrBox) {
                modalErrBox.textContent = error.message;
                modalErrBox.classList.remove('hidden');
            }
            if (authErrBox) {
                authErrBox.textContent = error.message;
                authErrBox.classList.remove('hidden');
            }
            showToast(`Đăng nhập thất bại: ${error.message}`, 'error');
        }
    }

    /**
     * Định dạng thời gian tương đối tiếng Việt (VD: "Vừa xong", "5 phút trước", "2 giờ trước")
     * @param {string|Date} isoDate Thời điểm cần định dạng
     * @returns {string}
     */
    function formatRelativeTimeVi(isoDate) {
        try {
            if (!isoDate) return '—';
            const date = new Date(isoDate);
            if (Number.isNaN(date.getTime())) return '—';
            const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
            if (diffSec < 60) return 'Vừa xong';
            const diffMin = Math.floor(diffSec / 60);
            if (diffMin < 60) return `${diffMin} phút trước`;
            const diffHour = Math.floor(diffMin / 60);
            if (diffHour < 24) return `${diffHour} giờ trước`;
            const diffDay = Math.floor(diffHour / 24);
            if (diffDay < 7) return `${diffDay} ngày trước`;
            return formatDateTime(isoDate);
        } catch (error) {
            console.warn('[PortalApp] Lỗi định dạng thời gian tương đối:', error.message);
            return '—';
        }
    }

    /**
     * Tải danh sách thiết bị & phiên đăng nhập thực tế từ PostgreSQL
     */
    async function loadDeviceSessions() {
        const tbody = document.getElementById('device-sessions-tbody');
        try {
            if (!hasPermission('MANAGE_SYSTEM_CONFIG')) return;

            const keyword = (document.getElementById('filter-device-keyword')?.value || '').trim();
            const rawStatus = document.getElementById('filter-device-status')?.value || 'ACTIVE';
            const filters = {
                keyword,
                status: rawStatus === 'ALERTS' ? 'ACTIVE' : rawStatus,
                onlyAlerts: rawStatus === 'ALERTS'
            };

            const res = await window.PortalAPI.getDeviceSessions(filters);
            const sessions = Array.isArray(res.data) ? res.data : [];
            const summary = res.summary || {
                activeDevicesCount: 0,
                loginsLast24hCount: 0,
                securityAlertsCount: 0,
                revokedLast24hCount: 0
            };

            AppState.deviceSessions = sessions;
            AppState.deviceSessionsSummary = summary;
            AppState.currentSessionId = res.currentSessionId || null;

            const activeEl = document.getElementById('sessions-active-count');
            const logins24hEl = document.getElementById('sessions-24h-count');
            const alertsEl = document.getElementById('sessions-alerts-count');
            const alertsCardEl = document.getElementById('sessions-alerts-card');

            if (activeEl) activeEl.textContent = String(summary.activeDevicesCount ?? 0);
            if (logins24hEl) logins24hEl.textContent = String(summary.loginsLast24hCount ?? 0);
            if (alertsEl) alertsEl.textContent = String(summary.securityAlertsCount ?? 0);
            if (alertsCardEl) {
                alertsCardEl.classList.toggle('config-mini-stat-alert', Number(summary.securityAlertsCount || 0) > 0);
            }

            renderDeviceSessionsTable(sessions);
        } catch (error) {
            console.error('[PortalApp] Lỗi tải danh sách thiết bị & phiên đăng nhập:', error.message);
            if (tbody) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="text-center text-muted">
                            Không thể tải dữ liệu giám sát thiết bị: ${escapeHtml(error.message)}
                        </td>
                    </tr>
                `;
            }
            showToast(`Không thể tải danh sách phiên thiết bị: ${error.message}`, 'error');
        }
    }

    /**
     * Render bảng danh sách phiên thiết bị từ dữ liệu PostgreSQL
     * @param {Array<Object>} sessions Danh sách phiên đăng nhập
     */
    function renderDeviceSessionsTable(sessions) {
        try {
            const tbody = document.getElementById('device-sessions-tbody');
            if (!tbody) return;

            if (!Array.isArray(sessions) || sessions.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="text-center text-muted">
                            Không có phiên thiết bị nào phù hợp với bộ lọc hiện tại.
                        </td>
                    </tr>
                `;
                return;
            }

            const statusBadgeMap = {
                ACTIVE: '<span class="badge badge-active">Đang hoạt động</span>',
                REVOKED: '<span class="badge badge-danger">Đã thu hồi</span>',
                LOGGED_OUT: '<span class="badge badge-secondary">Đã đăng xuất</span>',
                EXPIRED: '<span class="badge badge-warning">Đã hết hạn</span>'
            };

            const securityLabelMap = {
                MULTI_IP_CONCURRENT: 'Nhiều IP đồng thời',
                NEW_IP: 'IP đăng nhập mới',
                EXCESSIVE_SESSIONS: 'Nhiều phiên đồng thời'
            };

            tbody.innerHTML = sessions
                .map((s) => {
                    const isCurrent = Boolean(s.IsCurrentSession);
                    const status = String(s.Status || 'ACTIVE').toUpperCase();
                    const statusBadge = statusBadgeMap[status] || `<span class="badge">${escapeHtml(status)}</span>`;

                    const relativeLast = formatRelativeTimeVi(s.LastActivityAt || s.CreatedAt);
                    const exactLast = formatDateTime(s.LastActivityAt || s.CreatedAt);
                    const exactCreated = formatDateTime(s.CreatedAt);

                    const secFlag = s.SecurityFlag ? String(s.SecurityFlag).toUpperCase() : '';
                    const secBadgeHtml = secFlag
                        ? `<span class="device-security-pill" title="${escapeHtml(s.SecurityNote || 'Phát hiện hoạt động bất thường')}">⚠ ${escapeHtml(
                              securityLabelMap[secFlag] || secFlag
                          )}</span>`
                        : '';

                    let actionHtml = '<span class="text-muted">—</span>';
                    if (isCurrent) {
                        actionHtml = '<span class="text-muted">Phiên hiện tại</span>';
                    } else if (status === 'ACTIVE') {
                        const targetLabel = `${s.Username || ''} (${s.DeviceName || ''})`.trim();
                        actionHtml = `
                            <button type="button" class="btn btn-danger-ghost btn-sm"
                                data-action="revoke-device-session"
                                data-session-id="${escapeHtml(s.SessionID)}"
                                data-session-label="${escapeHtml(targetLabel)}">Thu hồi phiên</button>
                        `;
                    } else if (status === 'REVOKED') {
                        const byText = s.RevokedByUsername ? `Bởi ${escapeHtml(s.RevokedByUsername)}` : 'Đã thu hồi';
                        actionHtml = `<span class="device-cell-sub" title="${escapeHtml(s.RevokeReason || '')}">${byText}</span>`;
                    }

                    return `
                        <tr class="${isCurrent ? 'device-current-row' : ''}" data-session-row="${escapeHtml(s.SessionID)}">
                            <td>
                                <div class="device-cell-stack">
                                    <div><strong>${escapeHtml(s.Username)}</strong>${
                        s.FullName && s.FullName !== s.Username ? ` (${escapeHtml(s.FullName)})` : ''
                    }</div>
                                    <span class="device-cell-sub">${escapeHtml(s.RoleName || s.RoleID || '')}${
                        s.Department ? ` · ${escapeHtml(s.Department)}` : ''
                    }</span>
                                </div>
                            </td>
                            <td>
                                <div class="device-cell-stack">
                                    <span>${escapeHtml(s.DeviceName || 'Thiết bị không xác định')}</span>
                                    ${secBadgeHtml}
                                </div>
                            </td>
                            <td><span class="code-pill">${escapeHtml(s.IPAddress || '127.0.0.1')}</span></td>
                            <td>
                                <div class="device-cell-stack" title="Hoạt động cuối: ${escapeHtml(exactLast)} | Đăng nhập lúc: ${escapeHtml(exactCreated)}">
                                    <span>${escapeHtml(relativeLast)}${isCurrent ? ' (Phiên hiện tại)' : ''}</span>
                                    <span class="device-cell-sub">Đăng nhập: ${escapeHtml(exactCreated)}</span>
                                </div>
                            </td>
                            <td>${statusBadge}</td>
                            <td class="text-right">${actionHtml}</td>
                        </tr>
                    `;
                })
                .join('');
        } catch (error) {
            console.error('[PortalApp] Lỗi render bảng phiên thiết bị:', error.message);
            const tbody = document.getElementById('device-sessions-tbody');
            if (tbody) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="text-center text-muted">
                            Không thể hiển thị danh sách thiết bị: ${escapeHtml(error.message)}
                        </td>
                    </tr>
                `;
            }
        }
    }

    /**
     * Thu hồi một phiên thiết bị cụ thể
     * @param {string} sessionId Mã phiên cần thu hồi
     * @param {string} [sessionLabel=''] Nhãn hiển thị để xác nhận
     */
    async function handleRevokeDeviceSession(sessionId, sessionLabel = '') {
        try {
            if (!sessionId) return;
            const confirmMsg = sessionLabel
                ? `Bạn có chắc chắn muốn thu hồi phiên đăng nhập của "${sessionLabel}"? Thiết bị này sẽ bị buộc đăng xuất ngay lập tức.`
                : 'Bạn có chắc chắn muốn thu hồi phiên đăng nhập này? Thiết bị sẽ bị buộc đăng xuất ngay lập tức.';
            if (!window.confirm(confirmMsg)) return;

            const res = await window.PortalAPI.revokeDeviceSession(sessionId, 'Thu hồi từ màn hình Giám sát thiết bị');
            showToast(res.message || 'Đã thu hồi phiên thiết bị thành công.', 'success');
            await loadDeviceSessions();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi thu hồi phiên thiết bị:', error.message);
            showToast(`Không thể thu hồi phiên: ${error.message}`, 'error');
        }
    }

    /**
     * Thu hồi toàn bộ các phiên đang hoạt động khác trên hệ thống (giữ lại phiên hiện tại)
     */
    async function handleRevokeOtherSessions() {
        try {
            const confirmMsg =
                'Bạn có chắc chắn muốn thu hồi TẤT CẢ các phiên đăng nhập khác đang hoạt động trên hệ thống? (Phiên hiện tại của bạn sẽ được giữ nguyên.)';
            if (!window.confirm(confirmMsg)) return;

            const res = await window.PortalAPI.revokeOtherDeviceSessions('Thu hồi hàng loạt từ màn hình Giám sát thiết bị');
            showToast(res.message || 'Đã thu hồi toàn bộ phiên thiết bị khác.', 'success');
            await loadDeviceSessions();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi thu hồi tất cả phiên khác:', error.message);
            showToast(`Không thể thu hồi hàng loạt: ${error.message}`, 'error');
        }
    }

    /**
     * Xử lý khi phiên đăng nhập hiện tại bị quản trị viên thu hồi hoặc hết hạn từ phía máy chủ
     * @param {CustomEvent} event Sự kiện portal:session-invalidated
     */
    function handleSessionInvalidated(event) {
        try {
            const detail = event?.detail || {};
            AppState.currentUser = null;
            AppState.currentSessionId = null;
            showAuthScreen();

            const authErrBox = document.getElementById('auth-error-msg');
            const message =
                detail.message || 'Phiên đăng nhập của bạn đã bị thu hồi hoặc hết hạn. Vui lòng đăng nhập lại.';
            if (authErrBox) {
                authErrBox.textContent = message;
                authErrBox.classList.remove('hidden');
            }
            showToast(message, 'warning');
        } catch (error) {
            console.error('[PortalApp] Lỗi xử lý phiên bị vô hiệu hóa:', error.message);
        }
    }

    // ============================================================================
    // 9B. SAO LƯU & KHÔI PHỤC DỮ LIỆU (Sub-tab 4 trong Cấu hình)
    // ============================================================================

    let pendingRestoreAction = null;

    /**
     * Tải và hiển thị danh sách các bản sao lưu từ máy chủ
     */
    async function loadBackupsList() {
        const tbody = document.getElementById('backups-tbody');
        if (!tbody || !hasPermission('MANAGE_SYSTEM_CONFIG')) return;
        try {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Đang tải danh sách bản sao lưu...</td></tr>';
            const backups = await window.PortalAPI.getBackups();

            if (!backups.length) {
                tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Chưa có bản sao lưu nào.</td></tr>';
                return;
            }

            tbody.innerHTML = backups.map((item) => {
                const isPreRestore = item.source === 'PRE_RESTORE';
                const sourceBadge = isPreRestore
                    ? '<span class="badge badge-warning">Dự phòng</span>'
                    : '<span class="badge badge-info">Thủ công</span>';
                const detailMeta = `${Number(item.totalRows || 0)} bản ghi · ${Number(item.totalFiles || 0)} tệp`;
                const noteText = item.note ? escapeHtml(item.note) : `<span class="text-muted">${detailMeta}</span>`;
                const disabledAttr = item.fileExists === false ? 'disabled title="Tệp không còn trên đĩa"' : '';

                return `
                    <tr>
                        <th scope="row">
                            <div>${escapeHtml(formatDateTime(item.createdAt))}</div>
                            <small class="text-muted">${escapeHtml(item.createdBy || 'Hệ thống')}</small>
                        </th>
                        <td>${sourceBadge}</td>
                        <td>
                            <div>${escapeHtml(formatFileSize(item.sizeBytes || 0))}</div>
                            <small class="text-muted">${detailMeta}</small>
                        </td>
                        <td>${noteText}</td>
                        <td class="text-right">
                            <div class="backup-row-actions">
                                <button type="button" class="btn btn-outline btn-sm" data-backup-action="download"
                                    data-backup-id="${escapeHtml(item.id)}" data-backup-filename="${escapeHtml(item.filename)}" ${disabledAttr}>Tải về</button>
                                <button type="button" class="btn btn-teal btn-sm" data-backup-action="restore"
                                    data-backup-id="${escapeHtml(item.id)}" data-backup-filename="${escapeHtml(item.filename)}" ${disabledAttr}>Khôi phục</button>
                                <button type="button" class="btn btn-danger-ghost btn-sm" data-backup-action="delete"
                                    data-backup-id="${escapeHtml(item.id)}">Xóa</button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (error) {
            console.error('[PortalApp] Lỗi tải danh sách bản sao lưu:', error.message);
            tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Không thể tải danh sách sao lưu: ${escapeHtml(error.message)}</td></tr>`;
        }
    }

    /**
     * Mở native <dialog> yêu cầu nhập KHOI PHUC trước khi thực hiện khôi phục dữ liệu
     * @param {string} summaryText Mô tả nguồn bản sao lưu sẽ khôi phục
     * @param {Function} onConfirm Hàm thực thi khi người dùng xác nhận
     */
    function openRestoreConfirmDialog(summaryText, onConfirm) {
        const dialog = document.getElementById('backup-restore-dialog');
        const summaryEl = document.getElementById('backup-restore-summary');
        const confirmInput = document.getElementById('backup-restore-confirm-input');
        const confirmBtn = document.getElementById('btn-confirm-restore');
        if (!dialog || !confirmInput || !confirmBtn) return;

        pendingRestoreAction = onConfirm;
        if (summaryEl) summaryEl.textContent = summaryText;
        confirmInput.value = '';
        confirmBtn.disabled = true;
        dialog.returnValue = '';
        dialog.showModal();
    }

    /**
     * Đăng ký các sự kiện cho phân mục Sao lưu & Khôi phục dữ liệu
     */
    function initBackupEvents() {
        const createBtn = document.getElementById('btn-create-backup');
        const noteInput = document.getElementById('backup-note-input');
        const uploadBtn = document.getElementById('btn-upload-restore');
        const uploadInput = document.getElementById('backup-upload-input');
        const tbody = document.getElementById('backups-tbody');
        const dialog = document.getElementById('backup-restore-dialog');
        const confirmInput = document.getElementById('backup-restore-confirm-input');
        const confirmBtn = document.getElementById('btn-confirm-restore');

        createBtn?.addEventListener('click', async () => {
            if (!hasPermission('MANAGE_SYSTEM_CONFIG')) return;
            try {
                createBtn.disabled = true;
                createBtn.textContent = 'Đang sao lưu...';
                const note = (noteInput?.value || '').trim();
                const res = await window.PortalAPI.createBackup(note);
                if (noteInput) noteInput.value = '';
                showToast(res.message || 'Đã tạo bản sao lưu thành công.', 'success');
                await loadBackupsList();
            } catch (error) {
                console.error('[PortalApp] Lỗi tạo bản sao lưu:', error.message);
                showToast(`Không thể tạo bản sao lưu: ${error.message}`, 'error');
            } finally {
                createBtn.disabled = false;
                createBtn.textContent = 'Sao lưu ngay';
            }
        });

        uploadBtn?.addEventListener('click', () => {
            if (!hasPermission('MANAGE_SYSTEM_CONFIG')) return;
            if (uploadInput) {
                uploadInput.value = '';
                uploadInput.click();
            }
        });

        uploadInput?.addEventListener('change', () => {
            const file = uploadInput.files && uploadInput.files[0];
            if (!file) return;
            openRestoreConfirmDialog(
                `Khôi phục từ tệp "${file.name}" (${formatFileSize(file.size)}). Dữ liệu hiện tại sẽ bị ghi đè sau khi hệ thống tự động tạo bản dự phòng PRE_RESTORE.`,
                async () => {
                    const res = await window.PortalAPI.restoreBackupUpload(file);
                    showToast(res.message || 'Khôi phục dữ liệu thành công.', 'success');
                    await loadBackupsList();
                }
            );
        });

        tbody?.addEventListener('click', async (e) => {
            const btn = e.target?.closest('button[data-backup-action]');
            if (!btn || !hasPermission('MANAGE_SYSTEM_CONFIG')) return;
            const action = btn.getAttribute('data-backup-action');
            const backupId = btn.getAttribute('data-backup-id');
            const filename = btn.getAttribute('data-backup-filename') || 'keigo-backup.json.gz';

            try {
                if (action === 'download') {
                    await window.PortalAPI.downloadBackup(backupId, filename);
                    showToast(`Đang tải xuống ${filename}.`, 'success');
                } else if (action === 'restore') {
                    openRestoreConfirmDialog(
                        `Khôi phục hệ thống về bản sao lưu "${filename}". Hệ thống sẽ tự động tạo 1 bản dự phòng PRE_RESTORE trước khi ghi đè dữ liệu hiện tại.`,
                        async () => {
                            const res = await window.PortalAPI.restoreBackup(backupId);
                            showToast(res.message || 'Khôi phục dữ liệu thành công.', 'success');
                            await loadBackupsList();
                        }
                    );
                } else if (action === 'delete') {
                    if (!window.confirm('Bạn có chắc chắn muốn xóa bản sao lưu này khỏi máy chủ?')) return;
                    await window.PortalAPI.deleteBackup(backupId);
                    showToast('Đã xóa bản sao lưu.', 'success');
                    await loadBackupsList();
                }
            } catch (error) {
                console.error(`[PortalApp] Lỗi thao tác sao lưu (${action}):`, error.message);
                showToast(`Thao tác thất bại: ${error.message}`, 'error');
            }
        });

        confirmInput?.addEventListener('input', () => {
            if (confirmBtn) {
                confirmBtn.disabled = confirmInput.value.trim().toUpperCase() !== 'KHOI PHUC';
            }
        });

        dialog?.addEventListener('close', async () => {
            const decision = dialog.returnValue;
            dialog.returnValue = ''; // Reset tránh rò rỉ returnValue ở lần mở sau
            const actionToRun = pendingRestoreAction;
            pendingRestoreAction = null;

            if (decision === 'confirm' && typeof actionToRun === 'function') {
                try {
                    showToast('Đang tạo bản dự phòng và khôi phục dữ liệu...', 'info');
                    await actionToRun();
                } catch (error) {
                    console.error('[PortalApp] Lỗi khôi phục dữ liệu:', error.message);
                    showToast(`Khôi phục thất bại: ${error.message}`, 'error');
                }
            }
        });
    }

    /**
     * Đăng xuất khỏi phiên hiện tại và quay về màn hình đăng nhập
     */
    async function performLogout() {
        try {
            await window.PortalAPI.logout();
            AppState.currentUser = null;
            AppState.currentSessionId = null;
            showAuthScreen();
            showToast('Đã đăng xuất khỏi hệ thống.', 'info');
        } catch (error) {
            console.error('[PortalApp] Lỗi khi đăng xuất:', error.message);
        }
    }

    /**
     * Khởi tạo nút chuyển đổi giao diện Sáng / Tối (mô hình 2 trạng thái theo chuẩn color-scheme)
     */
    function initThemeToggle() {
        try {
            const STORAGE_KEY = 'keigo_color_scheme';
            const toggleBtn = document.getElementById('btn-auth-theme-toggle');
            const metaScheme = document.querySelector('meta[name="color-scheme"]');
            if (!metaScheme) return;

            const getSystemScheme = () =>
                window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
                    ? 'dark'
                    : 'light';

            const applyScheme = (scheme) => {
                metaScheme.content = scheme === 'light' || scheme === 'dark' ? scheme : 'light dark';
                if (AppState.dashboard) {
                    window.requestAnimationFrame(() => renderAllDashboardCharts(AppState.dashboard));
                }
            };

            if (toggleBtn) {
                toggleBtn.addEventListener('click', () => {
                    try {
                        let stored = null;
                        try {
                            stored = localStorage.getItem(STORAGE_KEY);
                        } catch (readErr) {
                            console.warn('[PortalApp] Không thể đọc localStorage cho theme:', readErr.message);
                        }

                        const systemScheme = getSystemScheme();
                        const currentRendered = stored === 'light' || stored === 'dark' ? stored : systemScheme;
                        const targetScheme = currentRendered === 'dark' ? 'light' : 'dark';

                        if (targetScheme === systemScheme) {
                            try {
                                localStorage.removeItem(STORAGE_KEY);
                            } catch (rmErr) {
                                console.warn('[PortalApp] Không thể xóa cấu hình theme:', rmErr.message);
                            }
                            applyScheme('light dark');
                        } else {
                            try {
                                localStorage.setItem(STORAGE_KEY, targetScheme);
                            } catch (saveErr) {
                                console.warn('[PortalApp] Không thể lưu cấu hình theme:', saveErr.message);
                            }
                            applyScheme(targetScheme);
                        }
                    } catch (clickErr) {
                        console.error('[PortalApp] Lỗi khi chuyển đổi giao diện Sáng/Tối:', clickErr.message);
                    }
                });
            }

            // Đồng bộ chế độ Sáng/Tối khi thay đổi từ tab trình duyệt khác
            window.addEventListener('storage', (e) => {
                try {
                    if (e.key === STORAGE_KEY) {
                        applyScheme(e.newValue);
                    }
                } catch (syncErr) {
                    console.warn('[PortalApp] Lỗi đồng bộ theme giữa các tab:', syncErr.message);
                }
            });
        } catch (error) {
            console.error('[PortalApp] Lỗi khởi tạo nút chuyển đổi Sáng/Tối:', error.message);
        }
    }

    /**
     * Khởi tạo nút ẩn / hiện mật khẩu và đồng bộ trạng thái ARIA cho form đăng nhập
     */
    function initPasswordToggle() {
        try {
            const toggleBtn = document.getElementById('btn-toggle-password');
            const passwordInput = document.getElementById('auth-password');
            if (toggleBtn && passwordInput) {
                const eyeOpen = toggleBtn.querySelector('.icon-eye-open');
                const eyeClosed = toggleBtn.querySelector('.icon-eye-closed');

                toggleBtn.addEventListener('click', () => {
                    try {
                        const isCurrentlyHidden = passwordInput.type === 'password';
                        passwordInput.type = isCurrentlyHidden ? 'text' : 'password';
                        toggleBtn.setAttribute('aria-pressed', isCurrentlyHidden ? 'true' : 'false');
                        const nextLabel = isCurrentlyHidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu';
                        toggleBtn.setAttribute('aria-label', nextLabel);
                        toggleBtn.setAttribute('title', nextLabel);
                        if (eyeOpen) eyeOpen.classList.toggle('hidden', isCurrentlyHidden);
                        if (eyeClosed) eyeClosed.classList.toggle('hidden', !isCurrentlyHidden);
                    } catch (toggleErr) {
                        console.error('[PortalApp] Lỗi ẩn/hiện mật khẩu:', toggleErr.message);
                    }
                });
            }

            // Đồng bộ aria-invalid và aria-describedby cho các trường đăng nhập sau tương tác
            const authForm = document.getElementById('auth-login-form');
            if (authForm) {
                const syncAuthFieldAria = (el) => {
                    if (!el || !el.matches?.('input')) return;
                    const supportsUserInvalid = window.CSS && CSS.supports && CSS.supports('selector(:user-invalid)');
                    const isInvalid = supportsUserInvalid
                        ? el.matches(':user-invalid')
                        : el.classList.contains('user-invalid-fallback');
                    el.setAttribute('aria-invalid', isInvalid ? 'true' : 'false');
                    const errId = el.dataset?.error;
                    if (errId) {
                        if (isInvalid) {
                            el.setAttribute('aria-describedby', errId);
                        } else {
                            el.removeAttribute('aria-describedby');
                        }
                    }
                };

                authForm.querySelectorAll('input').forEach((input) => {
                    input.setAttribute('aria-invalid', 'false');
                    input.addEventListener('blur', () => {
                        if (!(window.CSS && CSS.supports && CSS.supports('selector(:user-invalid)'))) {
                            input.classList.toggle('user-invalid-fallback', !input.validity.valid);
                        }
                        syncAuthFieldAria(input);
                    });
                    input.addEventListener('input', () => {
                        if (input.classList.contains('user-invalid-fallback')) {
                            input.classList.toggle('user-invalid-fallback', !input.validity.valid);
                        }
                        syncAuthFieldAria(input);
                    });
                    input.addEventListener('invalid', () => {
                        if (!(window.CSS && CSS.supports && CSS.supports('selector(:user-invalid)'))) {
                            input.classList.add('user-invalid-fallback');
                        }
                        syncAuthFieldAria(input);
                    });
                });
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khởi tạo tương tác ô mật khẩu:', error.message);
        }
    }

    // ============================================================================
    // 9. ĐĂNG KÝ SỰ KIỆN GIAO DIỆN & KHỞI CHẠY ỨNG DỤNG (EVENT BINDINGS & INIT)
    // ============================================================================

    /**
     * Gắn kết toàn bộ sự kiện tương tác của người dùng trên DOM
     */
    function bindEvents() {
        try {
            // 1. Điều hướng Sidebar (5 phân hệ chính)
            document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const targetTab = btn.getAttribute('data-tab');
                    switchTab(targetTab);
                });
            });

            // Nút chuyển nhanh tab thông qua thuộc tính data-goto-tab
            document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const targetTab = btn.getAttribute('data-goto-tab');
                    switchTab(targetTab);
                });
            });

            // Nút thu gọn / mở rộng Sidebar (góc trái Header)
            const toggleSidebar = () => {
                try {
                    const sb = document.getElementById('app-sidebar');
                    if (!sb) return;
                    if (window.innerWidth <= 768) {
                        sb.classList.toggle('open');
                    } else {
                        const isCollapsed = sb.classList.toggle('collapsed');
                        localStorage.setItem('affina_portal_sidebar_collapsed', isCollapsed ? '1' : '0');
                    }
                } catch (err) {
                    console.error('[PortalApp] Lỗi khi đóng/mở menu:', err.message);
                }
            };

            document.getElementById('btn-toggle-sidebar')?.addEventListener('click', toggleSidebar);

            // 2. Nút Làm mới dữ liệu & Chuyển nhanh tài khoản trên Header
            const refreshBtn = document.getElementById('btn-refresh-data');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', async () => {
                    await checkAndRenderServerStatus();
                    await switchTab(AppState.currentTab);
                    showToast('Đã đồng bộ và làm mới dữ liệu hệ thống.', 'info');
                });
            }

            const quickSwitcher = document.getElementById('quick-account-switcher');
            if (quickSwitcher) {
                quickSwitcher.addEventListener('change', (e) => {
                    const selectedUser = e.target.value;
                    if (selectedUser) {
                        performLogin(selectedUser, '123456');
                    }
                });
            }

            const profileTrigger = document.getElementById('user-profile-trigger');
            if (profileTrigger) {
                profileTrigger.addEventListener('click', async () => {
                    const currentUser = AppState.currentUser || window.PortalAPI.getCurrentUser();
                    const targetId = currentUser?.AccountID || currentUser?.Username;
                    if (!targetId) return;
                    await switchTab('tab-accounts', { allowSelfProfile: true });
                    await openAccountDetailView(targetId);
                });
            }

            // 3. Sự kiện đóng Modal (nút [data-close-modal] và click vào nền overlay)
            document.querySelectorAll('[data-close-modal]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const modalId = btn.getAttribute('data-close-modal');
                    closeModal(modalId);
                });
            });

            document.querySelectorAll('.modal-overlay').forEach((overlay) => {
                overlay.addEventListener('click', (e) => {
                    if (e.target === overlay) {
                        overlay.classList.add('hidden');
                    }
                });
            });

            // 3B. Bộ lọc thời gian & chuyển chế độ biểu đồ trên Trang Tổng quan (tab-dashboard)
            document.getElementById('dashboard-filter-range')?.addEventListener('change', (e) => {
                const val = String(e.target?.value || 'all');
                if (val.startsWith('year:')) {
                    const yr = Number.parseInt(val.slice(5), 10);
                    AppState.dashboardFilter = { range: 'year', year: Number.isInteger(yr) ? yr : null };
                } else {
                    AppState.dashboardFilter = { range: val, year: null };
                }
                loadDashboard();
            });

            document.querySelectorAll('[data-insurer-chart-mode]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const mode = btn.getAttribute('data-insurer-chart-mode') === 'count' ? 'count' : 'amount';
                    AppState.insurerChartMode = mode;
                    document.querySelectorAll('[data-insurer-chart-mode]').forEach((b) => {
                        b.classList.toggle('active', b.getAttribute('data-insurer-chart-mode') === mode);
                    });
                    if (AppState.dashboard) {
                        renderInsurerBarChart(AppState.dashboard.byInsurer || []);
                    }
                });
            });

            // 4. Bộ lọc phân hệ Hồ sơ Bồi thường (tab-claims)
            document.getElementById('btn-filter-claims')?.addEventListener('click', () => loadClaimsList());
            document.getElementById('filter-claim-status')?.addEventListener('change', () => loadClaimsList());
            document.getElementById('filter-claim-search')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    loadClaimsList();
                }
            });
            document.getElementById('btn-reset-claims-filter')?.addEventListener('click', () => {
                const st = document.getElementById('filter-claim-status');
                const kw = document.getElementById('filter-claim-search');
                if (st) st.value = '';
                if (kw) kw.value = '';
                loadClaimsList();
            });

            // 4B. Bộ lọc & điều khiển phân hệ Lịch sử xử lý hồ sơ (tab-claim-history)
            document.getElementById('btn-filter-history')?.addEventListener('click', () => loadClaimHistoryList());
            document.getElementById('filter-history-status')?.addEventListener('change', () => loadClaimHistoryList());
            document.getElementById('filter-history-search')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    loadClaimHistoryList();
                }
            });
            document.getElementById('btn-reset-history-filter')?.addEventListener('click', () => {
                const st = document.getElementById('filter-history-status');
                const kw = document.getElementById('filter-history-search');
                if (st) st.value = '';
                if (kw) kw.value = '';
                loadClaimHistoryList();
            });

            document.getElementById('btn-back-to-claim-history')?.addEventListener('click', () => {
                showClaimHistoryListView();
            });

            document.getElementById('btn-refresh-claim-history')?.addEventListener('click', () => {
                if (AppState.selectedHistoryClaimId) {
                    openClaimHistoryDetail(AppState.selectedHistoryClaimId);
                }
            });

            document.getElementById('btn-open-full-claim-from-history')?.addEventListener('click', () => {
                if (AppState.selectedHistoryClaimId) {
                    openClaimDetailModal(AppState.selectedHistoryClaimId);
                }
            });

            document.querySelectorAll('#tab-claim-history .subtab-btn[data-history-subtab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const targetSubTab = btn.getAttribute('data-history-subtab');
                    if (targetSubTab) switchHistorySubTab(targetSubTab);
                });
            });

            document.querySelectorAll('#history-actor-filter-bar [data-actor-filter]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const actorFilter = btn.getAttribute('data-actor-filter') || 'ALL';
                    AppState.historyActorFilter = actorFilter;
                    document.querySelectorAll('#history-actor-filter-bar [data-actor-filter]').forEach((el) => {
                        const isSelected = el === btn;
                        el.classList.toggle('active', isSelected);
                        el.classList.toggle('btn-secondary', isSelected);
                        el.classList.toggle('btn-outline', !isSelected);
                    });
                    if (AppState.selectedHistoryDetail) {
                        renderUnifiedHistoryTimeline(AppState.selectedHistoryDetail, actorFilter);
                    }
                });
            });

            // 5. Ủy quyền sự kiện (Event Delegation) cho các nút hành động trong bảng
            document.body.addEventListener('click', (e) => {
                const togglePwdBtn = e.target.closest('[data-toggle-password]');
                if (togglePwdBtn) {
                    const targetInputId = togglePwdBtn.getAttribute('data-toggle-password');
                    if (targetInputId) togglePasswordFieldById(targetInputId, togglePwdBtn);
                    return;
                }

                const actionBtn = e.target.closest('[data-action]');
                if (actionBtn) {
                    const action = actionBtn.getAttribute('data-action');
                    const claimId = actionBtn.getAttribute('data-claim-id');

                    if (action === 'view-claim' && claimId) {
                        openClaimDetailModal(claimId);
                    } else if (action === 'view-claim-history' && claimId) {
                        openClaimHistoryDetail(claimId);
                    } else if (action === 'toggle-log-payload') {
                        const targetRowId = actionBtn.getAttribute('data-target-row');
                        const payloadRow = targetRowId ? document.getElementById(targetRowId) : null;
                        if (payloadRow) {
                            const isHidden = payloadRow.classList.toggle('hidden');
                            actionBtn.setAttribute('aria-expanded', String(!isHidden));
                            actionBtn.textContent = isHidden ? 'JSON' : 'Ẩn';
                        }
                    } else if (action === 'preview-document') {
                        const docId = actionBtn.getAttribute('data-document-id');
                        if (claimId && docId) openDocumentPreview(claimId, docId);
                    } else if (action === 'download-document') {
                        const docId = actionBtn.getAttribute('data-document-id');
                        if (claimId && docId) handleDownloadDocument(claimId, docId);
                    } else if (action === 'verify-document') {
                        const docId = actionBtn.getAttribute('data-document-id');
                        if (claimId && docId) handleVerifyDocument(claimId, docId, 'VERIFIED');
                    } else if (action === 'reject-document') {
                        const docId = actionBtn.getAttribute('data-document-id');
                        if (claimId && docId) handleVerifyDocument(claimId, docId, 'REJECTED');
                    } else if (action === 'reset-document-verify') {
                        const docId = actionBtn.getAttribute('data-document-id');
                        if (claimId && docId) handleVerifyDocument(claimId, docId, 'PENDING');
                    } else if (action === 'validate-claim' && claimId) {
                        handleRunPrevalidation(claimId);
                    } else if (action === 'submit-insurer' && claimId) {
                        handleSubmitToInsurer(claimId);
                    } else if (action === 'view-policy-detail') {
                        const polId = actionBtn.getAttribute('data-policy-id');
                        if (polId) openPolicyDetailView(polId, actionBtn);
                    } else if (action === 'edit-policy') {
                        const polId = actionBtn.getAttribute('data-policy-id');
                        if (polId) openPolicyDialog(polId);
                    } else if (action === 'delete-policy') {
                        const polId = actionBtn.getAttribute('data-policy-id');
                        if (polId) handleDeletePolicy(polId);
                    } else if (action === 'edit-provider') {
                        const provId = actionBtn.getAttribute('data-provider-id');
                        if (provId) openProviderDialog(provId);
                    } else if (action === 'delete-provider') {
                        const provId = actionBtn.getAttribute('data-provider-id');
                        if (provId) handleDeleteProvider(provId);
                    } else if (action === 'edit-insurer') {
                        const insId = actionBtn.getAttribute('data-insurer-id');
                        if (insId) openInsurerDialog(insId);
                    } else if (action === 'delete-insurer') {
                        const insId = actionBtn.getAttribute('data-insurer-id');
                        if (insId) handleDeleteInsurer(insId);
                    } else if (action === 'manage-account-permissions') {
                        const accId = actionBtn.getAttribute('data-account-id');
                        if (accId) openAccountDetailView(accId, { focusPermissions: true });
                    } else if (action === 'view-account-detail') {
                        const accId = actionBtn.getAttribute('data-account-id');
                        if (accId) openAccountDetailView(accId);
                    } else if (action === 'toggle-account-status') {
                        const accId = actionBtn.getAttribute('data-account-id');
                        const nextSt = actionBtn.getAttribute('data-next-status');
                        handleToggleAccountStatus(accId, nextSt);
                    } else if (action === 'revoke-device-session') {
                        const sessionId = actionBtn.getAttribute('data-session-id');
                        const sessionLabel = actionBtn.getAttribute('data-session-label') || '';
                        if (sessionId) handleRevokeDeviceSession(sessionId, sessionLabel);
                    }
                    return;
                }

                // Nhấn trực tiếp vào dòng tài khoản để mở màn hình Chi tiết tài khoản
                const accountRow = e.target.closest('tr[data-account-row-id]');
                if (accountRow) {
                    const accId = accountRow.getAttribute('data-account-row-id');
                    if (accId) openAccountDetailView(accId);
                    return;
                }

                // Nhấn trực tiếp vào dòng cơ sở y tế để xem chi tiết
                const providerRow = e.target.closest('tr[data-provider-row-id]');
                if (providerRow) {
                    const provId = providerRow.getAttribute('data-provider-row-id');
                    if (provId) openProviderDetailDialog(provId);
                    return;
                }

                // Nhấn trực tiếp vào dòng đơn vị bảo hiểm để xem chi tiết
                const insurerRow = e.target.closest('tr[data-insurer-row-id]');
                if (insurerRow) {
                    const insId = insurerRow.getAttribute('data-insurer-row-id');
                    if (insId) openInsurerDetailDialog(insId);
                    return;
                }

                // Nhấn trực tiếp vào dòng hợp đồng để mở màn hình Chi tiết hợp đồng & khách hàng
                const policyRow = e.target.closest('tr[data-policy-row-id]');
                if (policyRow) {
                    const polId = policyRow.getAttribute('data-policy-row-id');
                    const triggerBtn = policyRow.querySelector('[data-action="view-policy-detail"]');
                    if (polId) openPolicyDetailView(polId, triggerBtn);
                    return;
                }

                // Nhấn trực tiếp vào dòng hồ sơ trong tab Lịch sử xử lý để xem toàn bộ lịch sử & logs
                const historyRow = e.target.closest('tr[data-history-claim-id]');
                if (historyRow) {
                    const hClaimId = historyRow.getAttribute('data-history-claim-id');
                    if (hClaimId) openClaimHistoryDetail(hClaimId);
                    return;
                }

                // Nhấn trực tiếp vào dòng hồ sơ bồi thường để mở màn hình Chi tiết hồ sơ
                const claimRow = e.target.closest('tr[data-claim-row-id]');
                if (claimRow) {
                    const cId = claimRow.getAttribute('data-claim-row-id');
                    if (cId) openClaimDetailModal(cId);
                }
            });

            // Hỗ trợ mở chi tiết hồ sơ bằng bàn phím (Enter / Space) trên dòng danh sách
            document.getElementById('claims-table-tbody')?.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                const claimRow = e.target.closest('tr[data-claim-row-id]');
                if (!claimRow) return;
                e.preventDefault();
                const cId = claimRow.getAttribute('data-claim-row-id');
                if (cId) openClaimDetailModal(cId);
            });

            // 6. Các nút nghiệp vụ bên trong Màn hình Chi tiết Hồ sơ (#claim-detail-view)
            document.getElementById('btn-back-to-claims')?.addEventListener('click', () => {
                showClaimsListView();
            });
            document.getElementById('btn-run-prevalidation')?.addEventListener('click', () => {
                handleRunPrevalidation(AppState.selectedClaimId);
            });
            document.getElementById('btn-submit-to-insurer')?.addEventListener('click', () => {
                handleSubmitToInsurer(AppState.selectedClaimId);
            });
            document.getElementById('btn-topbar-confirm-insurer')?.addEventListener('click', () => {
                openInsurerDecisionDialog();
            });
            document.getElementById('btn-open-insurer-decision-dialog')?.addEventListener('click', () => {
                openInsurerDecisionDialog();
            });
            document.getElementById('btn-cancel-insurer-decision')?.addEventListener('click', () => {
                const dlg = document.getElementById('insurer-decision-dialog');
                if (dlg && dlg.open) dlg.close();
            });
            document.getElementById('btn-record-insurer-decision')?.addEventListener('click', () => {
                handleRecordInsurerDecision();
            });
            document
                .getElementById('claim-document-upload-form')
                ?.addEventListener('submit', handleUploadClaimDocument);

            // Ẩn/hiện ô nhập tên chứng từ khi chọn "Chứng từ khác" trong phần bổ sung chứng từ
            document.getElementById('upload-doc-type')?.addEventListener('change', (e) => {
                const isOther = e.target.value === 'OTHER';
                const wrap = document.getElementById('upload-doc-custom-name-wrap');
                const input = document.getElementById('upload-doc-custom-name');
                if (wrap) wrap.classList.toggle('hidden', !isOther);
                if (input) {
                    input.required = isOther;
                    if (isOther) input.focus();
                    else input.value = '';
                }
            });

            // Nút bật/tắt lịch sử các lần DNBH trả kết quả trong hộp thoại
            document.getElementById('btn-toggle-inbound-history')?.addEventListener('click', (e) => {
                const listEl = document.getElementById('inbound-history-list');
                if (!listEl) return;
                const willOpen = listEl.classList.contains('hidden');
                listEl.classList.toggle('hidden', !willOpen);
                e.currentTarget.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            });

            // 6b. Hộp thoại xem trước chứng từ & Hộp thoại ghi nhận phản hồi DNBH (Native <dialog> + fallback light-dismiss)
            const docPreviewDialog = document.getElementById('document-preview-dialog');
            if (docPreviewDialog) {
                docPreviewDialog.addEventListener('close', () => {
                    revokeDocumentPreviewUrl();
                    docPreviewDialog.returnValue = '';
                });
            }

            const insurerDecisionDialog = document.getElementById('insurer-decision-dialog');
            if (insurerDecisionDialog) {
                insurerDecisionDialog.addEventListener('close', () => {
                    insurerDecisionDialog.returnValue = '';
                });
            }

            if (!('closedBy' in HTMLDialogElement.prototype)) {
                const isOutsideDialog = (evt, dlg) => {
                    const r = dlg.getBoundingClientRect();
                    return evt.clientX < r.left || evt.clientX > r.right || evt.clientY < r.top || evt.clientY > r.bottom;
                };
                for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
                    let pressedOutside = false;
                    dlg.addEventListener('pointerdown', (evt) => {
                        pressedOutside = isOutsideDialog(evt, dlg);
                    });
                    dlg.addEventListener('pointerup', (evt) => {
                        if (pressedOutside && isOutsideDialog(evt, dlg)) {
                            dlg.close();
                        }
                    });
                }
            }

            document.getElementById('btn-doc-zoom-in')?.addEventListener('click', () => {
                applyDocumentPreviewZoom(DocPreviewState.zoom + 0.25);
            });
            document.getElementById('btn-doc-zoom-out')?.addEventListener('click', () => {
                applyDocumentPreviewZoom(DocPreviewState.zoom - 0.25);
            });
            document.getElementById('btn-doc-zoom-reset')?.addEventListener('click', () => {
                applyDocumentPreviewZoom(1);
            });
            document.getElementById('btn-doc-preview-open-tab')?.addEventListener('click', () => {
                if (DocPreviewState.objectUrl) {
                    window.open(DocPreviewState.objectUrl, '_blank', 'noopener,noreferrer');
                }
            });
            document.getElementById('btn-doc-preview-download')?.addEventListener('click', () => {
                if (DocPreviewState.claimId && DocPreviewState.documentId) {
                    handleDownloadDocument(DocPreviewState.claimId, DocPreviewState.documentId);
                }
            });
            document.getElementById('btn-verify-all-documents')?.addEventListener('click', () => {
                handleVerifyAllDocuments(AppState.selectedClaimId);
            });
            document.getElementById('btn-doc-preview-verify')?.addEventListener('click', () => {
                if (DocPreviewState.claimId && DocPreviewState.documentId) {
                    handleVerifyDocument(DocPreviewState.claimId, DocPreviewState.documentId, 'VERIFIED');
                }
            });
            document.getElementById('btn-doc-preview-reject')?.addEventListener('click', () => {
                if (DocPreviewState.claimId && DocPreviewState.documentId) {
                    handleVerifyDocument(DocPreviewState.claimId, DocPreviewState.documentId, 'REJECTED');
                }
            });
            document.getElementById('btn-doc-preview-reset')?.addEventListener('click', () => {
                if (DocPreviewState.claimId && DocPreviewState.documentId) {
                    handleVerifyDocument(DocPreviewState.claimId, DocPreviewState.documentId, 'PENDING');
                }
            });

            // 7. Biểu mẫu Nộp Hồ sơ Bồi thường Mới (tab-new-claim)
            document.getElementById('btn-add-expense-row')?.addEventListener('click', () => {
                addExpenseRow();
            });

            document.getElementById('btn-add-document-row')?.addEventListener('click', () => {
                addDocumentRow();
            });

            const documentRowsContainer = document.getElementById('document-rows-container');
            if (documentRowsContainer) {
                documentRowsContainer.addEventListener('click', (e) => {
                    const removeBtn = e.target.closest('.btn-remove-document');
                    if (!removeBtn) return;
                    const rows = documentRowsContainer.querySelectorAll('.document-upload-row');
                    if (rows.length <= 1) {
                        showToast('Hồ sơ bắt buộc phải có tối thiểu 1 chứng từ đính kèm.', 'warning');
                        return;
                    }
                    const row = removeBtn.closest('.document-upload-row');
                    if (row) row.remove();
                });
                documentRowsContainer.addEventListener('change', (e) => {
                    if (e.target.classList.contains('new-claim-file-input')) {
                        e.target.setAttribute('aria-invalid', 'false');
                    } else if (e.target.classList.contains('new-claim-doc-type')) {
                        const row = e.target.closest('.document-upload-row');
                        const wrap = row?.querySelector('.new-claim-doc-custom-wrap');
                        const input = row?.querySelector('.new-claim-doc-custom-input');
                        const isOther = e.target.value === 'OTHER';
                        if (wrap) wrap.classList.toggle('hidden', !isOther);
                        if (input) {
                            input.required = isOther;
                            if (isOther) input.focus();
                            else input.value = '';
                        }
                    }
                });
            }

            // Tự động đoán / gợi ý mã ICD-10 khi người dùng nhập nội dung Chẩn đoán
            document.getElementById('claim-diagnosis-desc')?.addEventListener('input', (e) => {
                NewClaimComboboxes.isDiagnosisCodeManual = false;
                scheduleIcd10SuggestionFromDiagnosis(e.target.value);
            });

            document.getElementById('icd10-suggestions-list')?.addEventListener('click', (e) => {
                const chipBtn = e.target.closest('.icd10-suggestion-chip');
                if (!chipBtn) return;
                const idx = Number(chipBtn.getAttribute('data-suggestion-index'));
                const chosen = NewClaimComboboxes.currentIcd10Suggestions[idx];
                if (!chosen) return;
                NewClaimComboboxes.isDiagnosisCodeManual = true;
                NewClaimComboboxes.diagnosis?.selectItem(chosen, { silent: true });
                renderIcd10Suggestions(NewClaimComboboxes.currentIcd10Suggestions);
            });

            const expenseTbody = document.getElementById('expense-rows-tbody');
            if (expenseTbody) {
                expenseTbody.addEventListener('input', (e) => {
                    if (e.target.classList.contains('expense-amount-input')) {
                        recalculateNewClaimTotal();
                    }
                });
                expenseTbody.addEventListener('click', (e) => {
                    const removeBtn = e.target.closest('.btn-remove-expense');
                    if (!removeBtn) return;
                    const rows = expenseTbody.querySelectorAll('.expense-row');
                    if (rows.length <= 1) {
                        showToast('Hồ sơ phải có ít nhất 1 dòng chi phí yêu cầu bồi thường.', 'warning');
                        return;
                    }
                    const row = removeBtn.closest('.expense-row');
                    if (row) row.remove();
                    recalculateNewClaimTotal();
                });
            }

            document.getElementById('new-claim-form')?.addEventListener('submit', handleCreateNewClaim);
            document.getElementById('btn-reset-new-claim')?.addEventListener('click', () => {
                NewClaimComboboxes.policy?.clear({ silent: true });
                NewClaimComboboxes.provider?.clear({ silent: true });
                NewClaimComboboxes.diagnosis?.clear({ silent: true });
                NewClaimComboboxes.lastAutoFilledDiagnosis = '';
                NewClaimComboboxes.isDiagnosisCodeManual = false;
                updateNewClaimPolicySummary(null);
                clearIcd10Suggestions();
                resetDocumentRows();
                window.setTimeout(() => {
                    const today = new Date().toISOString().slice(0, 10);
                    const incidentDateInput = document.getElementById('claim-incident-date');
                    const admissionDateInput = document.getElementById('claim-admission-date');
                    if (incidentDateInput && !incidentDateInput.value) incidentDateInput.value = today;
                    if (admissionDateInput && !admissionDateInput.value) admissionDateInput.value = today;
                    recalculateNewClaimTotal();
                }, 50);
            });

            // 8. Phân hệ Danh mục Hệ thống (Sub-tabs & Bộ lọc)
            document.querySelectorAll('.subtab-btn[data-subtab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    switchCatalogSubTab(btn.getAttribute('data-subtab'));
                });
            });
            document.getElementById('btn-filter-providers')?.addEventListener('click', () => loadCatalogProviders());
            document.getElementById('filter-provider-cashless')?.addEventListener('change', () => loadCatalogProviders());
            document.getElementById('btn-filter-policies')?.addEventListener('click', () => loadCatalogPolicies());
            document.getElementById('filter-policy-keyword')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    loadCatalogPolicies();
                }
            });
            document.getElementById('btn-back-to-policies')?.addEventListener('click', () => {
                showPoliciesListView();
            });

            // 8B. Sự kiện Chỉnh sửa Hồ sơ, Quản trị Danh mục (HĐ/CSYT/DNBH) & Import / Export
            document.getElementById('btn-export-claims-xlsx')?.addEventListener('click', () => handleExportList('claims', 'xlsx'));
            document.getElementById('btn-export-claims-csv')?.addEventListener('click', () => handleExportList('claims', 'csv'));
            document.getElementById('btn-open-edit-claim')?.addEventListener('click', () => openEditClaimDialog());
            document.getElementById('btn-edit-add-expense-row')?.addEventListener('click', () => addEditClaimExpenseRow());
            document.getElementById('edit-claim-expenses-tbody')?.addEventListener('input', (e) => {
                if (e.target && e.target.classList.contains('edit-expense-amount-input')) {
                    recalcEditClaimTotal();
                }
            });
            document.getElementById('edit-claim-expenses-tbody')?.addEventListener('click', (e) => {
                const rmBtn = e.target.closest('.btn-remove-edit-expense');
                if (rmBtn) {
                    const rows = document.querySelectorAll('#edit-claim-expenses-tbody .edit-expense-row');
                    if (rows.length <= 1) {
                        showToast('Hồ sơ phải có ít nhất 1 khoản mục chi phí.', 'warning');
                        return;
                    }
                    rmBtn.closest('tr')?.remove();
                    recalcEditClaimTotal();
                }
            });
            document.getElementById('claim-edit-form')?.addEventListener('submit', handleSaveEditClaim);

            // Cơ sở y tế: Thêm / Sửa từ chi tiết / Import / Export
            document.getElementById('btn-open-create-provider')?.addEventListener('click', () => openProviderDialog(null));
            document.getElementById('btn-edit-from-provider-detail')?.addEventListener('click', () => {
                const provId = document.getElementById('prov-detail-id')?.value?.trim();
                document.getElementById('provider-detail-dialog')?.close();
                if (provId) openProviderDialog(provId);
            });
            document.getElementById('btn-open-import-providers')?.addEventListener('click', () => openCatalogImportDialog('providers'));
            document.getElementById('btn-export-providers-xlsx')?.addEventListener('click', () => handleExportList('providers', 'xlsx'));
            document.getElementById('btn-export-providers-csv')?.addEventListener('click', () => handleExportList('providers', 'csv'));
            document.getElementById('provider-form')?.addEventListener('submit', handleSaveProvider);

            // Đơn vị bảo hiểm: Lọc / Thêm / Sửa từ chi tiết / Import / Export
            document.getElementById('btn-filter-insurers')?.addEventListener('click', () => renderInsurersTable());
            document.getElementById('filter-insurer-keyword')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    renderInsurersTable();
                }
            });
            document.getElementById('btn-open-create-insurer')?.addEventListener('click', () => openInsurerDialog(null));
            document.getElementById('btn-edit-from-insurer-detail')?.addEventListener('click', () => {
                const insId = document.getElementById('ins-detail-id')?.value?.trim();
                document.getElementById('insurer-detail-dialog')?.close();
                if (insId) openInsurerDialog(insId);
            });
            document.getElementById('btn-open-import-insurers')?.addEventListener('click', () => openCatalogImportDialog('insurers'));
            document.getElementById('btn-export-insurers-xlsx')?.addEventListener('click', () => handleExportList('insurers', 'xlsx'));
            document.getElementById('btn-export-insurers-csv')?.addEventListener('click', () => handleExportList('insurers', 'csv'));
            document.getElementById('insurer-form')?.addEventListener('submit', handleSaveInsurer);

            // Hợp đồng bảo hiểm: Thêm / Sửa từ chi tiết / Chọn KH sẵn có / Import / Export
            document.getElementById('btn-open-create-policy')?.addEventListener('click', () => openPolicyDialog(null));
            document.getElementById('btn-edit-current-policy')?.addEventListener('click', () => {
                const curPolId = AppState.selectedPolicyDetail?.policy?.PolicyID;
                if (curPolId) openPolicyDialog(curPolId);
            });
            document.getElementById('btn-open-import-policies')?.addEventListener('click', () => openCatalogImportDialog('policies'));
            document.getElementById('btn-export-policies-xlsx')?.addEventListener('click', () => handleExportList('policies', 'xlsx'));
            document.getElementById('btn-export-policies-csv')?.addEventListener('click', () => handleExportList('policies', 'csv'));
            document.getElementById('pol-form-customer-select')?.addEventListener('change', (e) => {
                const selectedId = String(e.target.value || '').trim();
                const found = (AppState.customersCache || []).find((c) => String(c.customer_id || '').trim() === selectedId);
                if (found) {
                    document.getElementById('pol-form-cust-name').value = found.FullName || '';
                    document.getElementById('pol-form-cust-identity').value = found.IdentityNumber || '';
                    document.getElementById('pol-form-cust-dob').value = toInputDateValue(found.DateOfBirth);
                    document.getElementById('pol-form-cust-phone').value = found.Phone || '';
                    document.getElementById('pol-form-cust-email').value = found.Email || '';
                    document.getElementById('pol-form-cust-address').value = found.Address || '';
                }
            });
            document.getElementById('policy-form')?.addEventListener('submit', handleSavePolicy);

            // Hộp thoại Import dùng chung (Tải mẫu + Submit Import)
            document.getElementById('btn-download-import-template-xlsx')?.addEventListener('click', async () => {
                try {
                    const entity = document.getElementById('catalog-import-entity')?.value || 'policies';
                    if (entity === 'providers') {
                        await window.PortalAPI.downloadProviderTemplate('xlsx');
                    } else if (entity === 'insurers') {
                        await window.PortalAPI.downloadInsurerTemplate('xlsx');
                    } else {
                        await window.PortalAPI.downloadPolicyTemplate('xlsx');
                    }
                    showToast('Đã tải tệp mẫu Excel (.xlsx) thành công.', 'success');
                } catch (err) {
                    showToast(`Không thể tải tệp mẫu: ${err.message}`, 'error');
                }
            });
            document.getElementById('btn-download-import-template-csv')?.addEventListener('click', async () => {
                try {
                    const entity = document.getElementById('catalog-import-entity')?.value || 'policies';
                    if (entity === 'providers') {
                        await window.PortalAPI.downloadProviderTemplate('csv');
                    } else if (entity === 'insurers') {
                        await window.PortalAPI.downloadInsurerTemplate('csv');
                    } else {
                        await window.PortalAPI.downloadPolicyTemplate('csv');
                    }
                    showToast('Đã tải tệp mẫu CSV (.csv) thành công.', 'success');
                } catch (err) {
                    showToast(`Không thể tải tệp mẫu: ${err.message}`, 'error');
                }
            });
            document.getElementById('catalog-import-form')?.addEventListener('submit', handleCatalogImportSubmit);

            // Nút đóng dùng chung cho các hộp thoại <dialog> mới
            document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const targetId = btn.getAttribute('data-close-dialog');
                    if (targetId) document.getElementById(targetId)?.close();
                });
            });

            // 9. Phân hệ Cấu hình (Sub-tabs, Quản trị Tài khoản, Chi tiết nhân viên, Phân quyền linh hoạt & Đổi mật khẩu)
            document.querySelectorAll('#tab-accounts .subtab-btn[data-config-subtab]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const subTabId = btn.getAttribute('data-config-subtab');
                    switchConfigSubTab(subTabId);
                    if (subTabId === 'subtab-config-accounts') {
                        showAccountsListView();
                    } else if (subTabId === 'subtab-config-permissions') {
                        loadPermissionsMatrix();
                    } else if (subTabId === 'subtab-config-devices') {
                        loadDeviceSessions();
                    } else if (subTabId === 'subtab-config-backups') {
                        loadBackupsList();
                    }
                });
            });

            // Sự kiện Ma trận phân quyền theo Vai trò (Sub-tab Phân quyền)
            document.getElementById('permissions-matrix-tbody')?.addEventListener('change', (e) => {
                if (e.target && e.target.matches('select[data-matrix-role-id]')) {
                    e.target.className = `matrix-perm-select ${getPermissionLevelClass(e.target.value)}`;
                    setPermissionsMatrixDirtyState(true);
                }
            });
            document.getElementById('btn-save-permissions-matrix')?.addEventListener('click', () => {
                handleSavePermissionsMatrix();
            });
            document.getElementById('btn-reset-permissions-matrix')?.addEventListener('click', () => {
                handleResetPermissionsMatrix();
            });

            // Sự kiện Phân quyền linh hoạt trong Chi tiết tài khoản
            document.getElementById('detail-edit-role-select')?.addEventListener('change', () => {
                refreshAccountPermissionPreviewRows();
            });
            document.getElementById('detail-account-permissions-tbody')?.addEventListener('change', (e) => {
                if (e.target && e.target.matches('select[data-account-perm-select]')) {
                    refreshAccountPermissionPreviewRows();
                }
            });
            document.getElementById('btn-save-account-permissions')?.addEventListener('click', () => {
                handleSaveAccountPermissions();
            });
            document.getElementById('btn-reset-account-permissions')?.addEventListener('click', () => {
                handleResetAccountPermissions();
            });

            document.getElementById('btn-open-create-account')?.addEventListener('click', () => {
                showCreateAccountView();
            });
            document.getElementById('btn-back-to-accounts')?.addEventListener('click', () => {
                showAccountsListView();
            });
            document.getElementById('btn-back-from-account-detail')?.addEventListener('click', () => {
                showAccountsListView();
            });
            document.getElementById('btn-detail-toggle-account-status')?.addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                const accId = btn.getAttribute('data-account-id');
                const nextSt = btn.getAttribute('data-next-status');
                if (!accId || !nextSt) return;
                await handleToggleAccountStatus(accId, nextSt);
                await openAccountDetailView(accId);
            });
            document.getElementById('btn-cancel-create-account')?.addEventListener('click', () => {
                showAccountsListView();
            });
            document.getElementById('btn-toggle-account-password')?.addEventListener('click', () => {
                toggleAccountPasswordVisibility();
            });
            document.getElementById('account-role-id')?.addEventListener('change', (e) => {
                updateAccountRolePreview(e.target.value);
            });
            document.getElementById('account-employee-id')?.addEventListener('change', (e) => {
                const empId = e.target.value;
                if (!empId || !AppState.employees) return;
                const emp = AppState.employees.find((item) => (item.EmployeeID || item.employee_id) === empId);
                if (!emp) return;

                const emailInput = document.getElementById('account-email');
                if (emailInput && !emailInput.value.trim() && emp.Email) {
                    emailInput.value = emp.Email;
                    syncCreateAccountFieldAria(emailInput);
                }
                const roleSelect = document.getElementById('account-role-id');
                if (roleSelect && emp.RoleID && INTERNAL_ROLE_META[emp.RoleID]) {
                    roleSelect.value = emp.RoleID;
                    updateAccountRolePreview(emp.RoleID);
                }
            });

            const createAccountForm = document.getElementById('create-account-form');
            if (createAccountForm) {
                createAccountForm.addEventListener('submit', handleCreateAccount);
                createAccountForm.addEventListener('blur', (e) => {
                    if (e.target.matches('input, select')) {
                        if (!e.target.checkValidity()) e.target.classList.add('user-invalid-fallback');
                        else e.target.classList.remove('user-invalid-fallback');
                        syncCreateAccountFieldAria(e.target);
                    }
                }, true);
                createAccountForm.addEventListener('input', (e) => {
                    if (e.target.matches('input, select')) {
                        if (e.target.checkValidity()) e.target.classList.remove('user-invalid-fallback');
                        syncCreateAccountFieldAria(e.target);
                    }
                });
                createAccountForm.addEventListener('reset', () => {
                    window.setTimeout(() => {
                        createAccountForm.querySelectorAll('input, select').forEach((el) => {
                            el.classList.remove('user-invalid-fallback');
                            syncCreateAccountFieldAria(el);
                        });
                        const roleEl = document.getElementById('account-role-id');
                        updateAccountRolePreview(roleEl ? roleEl.value : 'ROL003');
                    }, 0);
                });
            }

            const changePasswordForm = document.getElementById('change-password-form');
            if (changePasswordForm) {
                changePasswordForm.addEventListener('submit', handleChangeAccountPassword);
                changePasswordForm.addEventListener('input', (e) => {
                    if (e.target.matches('input')) {
                        const newPwd = document.getElementById('account-new-password');
                        const confirmPwd = document.getElementById('account-confirm-password');
                        if (newPwd && confirmPwd) {
                            if (confirmPwd.value && newPwd.value !== confirmPwd.value) {
                                confirmPwd.setCustomValidity('Mật khẩu xác nhận không khớp.');
                            } else {
                                confirmPwd.setCustomValidity('');
                            }
                        }
                        if (e.target.checkValidity()) e.target.classList.remove('user-invalid-fallback');
                        syncCreateAccountFieldAria(e.target);
                    }
                });
                changePasswordForm.addEventListener('reset', () => {
                    window.setTimeout(() => {
                        changePasswordForm.querySelectorAll('input').forEach((el) => {
                            el.classList.remove('user-invalid-fallback');
                            el.setCustomValidity('');
                            syncCreateAccountFieldAria(el);
                        });
                    }, 0);
                });
            }

            document.getElementById('btn-filter-accounts')?.addEventListener('click', () => loadAccountsList());
            document.getElementById('filter-account-role')?.addEventListener('change', () => loadAccountsList());
            document.getElementById('filter-account-status')?.addEventListener('change', () => loadAccountsList());

            // 10. Màn hình đăng nhập toàn trang & nút Đăng xuất
            document.getElementById('auth-login-form')?.addEventListener('submit', (e) => {
                e.preventDefault();
                const uname = document.getElementById('auth-username')?.value.trim() || '';
                const pwd = document.getElementById('auth-password')?.value || '';
                if (uname) {
                    performLogin(uname, pwd);
                }
            });

            document.querySelectorAll('.auth-demo-btn').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const uname = btn.getAttribute('data-username');
                    const pwd = btn.getAttribute('data-password') || '123456';
                    const userInput = document.getElementById('auth-username');
                    const passInput = document.getElementById('auth-password');
                    if (userInput && uname) userInput.value = uname;
                    if (passInput) passInput.value = pwd;
                    if (uname) performLogin(uname, pwd);
                });
            });

            document.getElementById('btn-logout')?.addEventListener('click', performLogout);

            // Sự kiện Giám sát thiết bị & Phiên đăng nhập (Sub-tab 3 trong Cấu hình)
            document.getElementById('btn-refresh-device-sessions')?.addEventListener('click', () => {
                loadDeviceSessions();
            });
            document.getElementById('btn-revoke-other-sessions')?.addEventListener('click', () => {
                handleRevokeOtherSessions();
            });
            document.getElementById('btn-filter-device-sessions')?.addEventListener('click', () => {
                loadDeviceSessions();
            });
            document.getElementById('filter-device-status')?.addEventListener('change', () => {
                loadDeviceSessions();
            });
            document.getElementById('filter-device-keyword')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    loadDeviceSessions();
                }
            });
            window.addEventListener('portal:session-invalidated', handleSessionInvalidated);

            // Sự kiện Sao lưu & Khôi phục dữ liệu (Sub-tab 4 trong Cấu hình)
            initBackupEvents();

            // 11. Khởi tạo nút chuyển đổi Sáng/Tối và ẩn/hiện mật khẩu màn hình đăng nhập
            initThemeToggle();
            initPasswordToggle();
        } catch (error) {
            console.error('[PortalApp] Lỗi khi đăng ký sự kiện DOM:', error.message);
        }
    }

    /**
     * Hàm khởi tạo ứng dụng khi trang HTML đã tải xong
     */
    async function initPortalApp() {
        try {
            bindEvents();

            // Nếu chưa có phiên đăng nhập thì hiển thị màn hình đăng nhập
            if (!window.PortalAPI.hasSession()) {
                showAuthScreen();
                return;
            }

            showPortalLayout();

            // Khôi phục trạng thái thu gọn menu bên trái nếu người dùng đã chọn trước đó
            try {
                if (window.innerWidth > 768 && localStorage.getItem('affina_portal_sidebar_collapsed') === '1') {
                    document.getElementById('app-sidebar')?.classList.add('collapsed');
                }
            } catch (storageErr) {
                console.warn('[PortalApp] Không thể đọc trạng thái sidebar:', storageErr.message);
            }

            // Hiển thị phiên người dùng hiện tại
            const initialUser = window.PortalAPI.getCurrentUser();
            updateHeaderUserUI(initialUser);

            // Kiểm tra kết nối Server/DB và tải dữ liệu Dashboard ban đầu
            await Promise.all([
                checkAndRenderServerStatus(),
                loadDashboard(),
                prepareNewClaimForm()
            ]);

            // Đồng bộ thông tin tài khoản từ /api/auth/me nếu có
            const meRes = await window.PortalAPI.getMe();
            if (meRes && meRes.data) {
                updateHeaderUserUI(meRes.data);
            }
        } catch (error) {
            console.error('[PortalApp] Lỗi khởi tạo ứng dụng:', error.message);
        }
    }

    // Khởi chạy khi DOM đã sẵn sàng
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPortalApp);
    } else {
        initPortalApp();
    }
})(window, document);
