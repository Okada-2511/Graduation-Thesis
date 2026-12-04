/**
 * @file sessionService.js
 * @description Dịch vụ Giám sát Thiết bị & Quản lý Phiên đăng nhập (Device & Session Monitoring Service)
 *              lưu trữ trực tiếp trên PostgreSQL, hỗ trợ phân tích User-Agent, phát hiện cảnh báo bảo mật
 *              và thu hồi phiên tức thì.
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const crypto = require('crypto');
const db = require('../config/database');

// Thời hạn mặc định của một phiên đăng nhập (24 giờ, đồng bộ với exp của Token)
const DEFAULT_SESSION_TTL_SECONDS = 24 * 60 * 60;
// Khoảng thời gian tối thiểu giữa 2 lần ghi cập nhật last_activity_at xuống PostgreSQL (60 giây)
const ACTIVITY_TOUCH_THROTTLE_MS = 60 * 1000;

let sessionSchemaChecked = false;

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
 * Đảm bảo bảng user_session và các chỉ mục cần thiết đã tồn tại trong PostgreSQL
 * @returns {Promise<void>}
 */
async function ensureSessionSchema() {
    if (sessionSchemaChecked) return;
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS PhienDangNhap (
                MaPhien VARCHAR(36) NOT NULL,
                MaTaiKhoan CHAR(6) NOT NULL,
                TenThietBi VARCHAR(120) NOT NULL,
                TenHeDieuHanh VARCHAR(60),
                TenTrinhDuyet VARCHAR(60),
                LoaiThietBi VARCHAR(30) NOT NULL DEFAULT 'DESKTOP',
                ThongTinTrinhDuyet VARCHAR(500),
                DiaChiIP VARCHAR(64),
                TrangThai VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
                CoBaoMat VARCHAR(50),
                GhiChuBaoMat VARCHAR(255),
                ThoiGianTao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                HoatDongCuoi TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
                ThoiGianHetHan TIMESTAMPTZ NOT NULL,
                ThoiGianThuHoi TIMESTAMPTZ,
                NguoiThuHoi CHAR(6),
                LyDoThuHoi VARCHAR(255),
                CONSTRAINT pk_phien_dang_nhap PRIMARY KEY (MaPhien),
                CONSTRAINT fk_phien_dang_nhap_tai_khoan FOREIGN KEY (MaTaiKhoan)
                    REFERENCES TaiKhoan(MaTaiKhoan) ON DELETE NO ACTION ON UPDATE NO ACTION
            );
        `);

        await db.query(`
            CREATE INDEX IF NOT EXISTS idx_phien_tai_khoan_trang_thai
            ON PhienDangNhap(MaTaiKhoan, TrangThai);
        `);
        await db.query(`
            CREATE INDEX IF NOT EXISTS idx_phien_trang_thai_hoat_dong
            ON PhienDangNhap(TrangThai, HoatDongCuoi DESC);
        `);
        await db.query(`
            CREATE INDEX IF NOT EXISTS idx_phien_thoi_gian_tao
            ON PhienDangNhap(ThoiGianTao DESC);
        `);

        sessionSchemaChecked = true;
    } catch (error) {
        console.error('Lỗi khi kiểm tra/khởi tạo schema bảng PhienDangNhap:', error.message);
        throw error;
    }
}

/**
 * Chuẩn hóa địa chỉ IP từ Express Request
 * @param {string} rawIp Chuỗi IP thô
 * @returns {string}
 */
function normalizeIpAddress(rawIp) {
    try {
        if (!rawIp) return '127.0.0.1';
        let ip = String(rawIp).split(',')[0].trim();
        if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return '127.0.0.1';
        if (ip.startsWith('::ffff:')) {
            ip = ip.slice(7);
        }
        return ip || '127.0.0.1';
    } catch (error) {
        console.warn('Cảnh báo khi chuẩn hóa địa chỉ IP:', error.message);
        return '127.0.0.1';
    }
}

/**
 * Trích xuất ngữ cảnh thiết bị (IP và User-Agent) từ Express Request
 * @param {Object} req Đối tượng Request của Express
 * @returns {{ ipAddress: string, userAgent: string }}
 */
function extractClientContext(req) {
    try {
        const forwarded = req?.headers?.['x-forwarded-for'] || req?.headers?.['x-real-ip'] || '';
        const rawIp = forwarded || req?.ip || req?.socket?.remoteAddress || req?.connection?.remoteAddress || '';
        const userAgent = String(req?.headers?.['user-agent'] || '').trim().slice(0, 500);
        return {
            ipAddress: normalizeIpAddress(rawIp),
            userAgent
        };
    } catch (error) {
        console.warn('Cảnh báo khi trích xuất ngữ cảnh client:', error.message);
        return {
            ipAddress: '127.0.0.1',
            userAgent: ''
        };
    }
}

/**
 * Phân tích chuỗi User-Agent để nhận diện Hệ điều hành, Trình duyệt và Loại thiết bị
 * @param {string} uaString Chuỗi User-Agent
 * @returns {{ osName: string, browserName: string, deviceType: string, deviceName: string }}
 */
function parseUserAgent(uaString) {
    try {
        const ua = String(uaString || '').trim();
        if (!ua) {
            return {
                osName: 'Không xác định',
                browserName: 'Trình duyệt ẩn danh',
                deviceType: 'UNKNOWN',
                deviceName: 'Thiết bị không xác định'
            };
        }

        // 1. Nhận diện loại thiết bị
        let deviceType = 'DESKTOP';
        if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
            deviceType = 'TABLET';
        } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|Opera Mini|IEMobile/i.test(ua)) {
            deviceType = 'MOBILE';
        }

        // 2. Nhận diện Hệ điều hành
        let osName = 'Không xác định';
        if (/Windows NT 10\.0/i.test(ua)) {
            osName = 'Windows 10/11';
        } else if (/Windows NT 6\.3/i.test(ua)) {
            osName = 'Windows 8.1';
        } else if (/Windows NT 6\.2/i.test(ua)) {
            osName = 'Windows 8';
        } else if (/Windows NT 6\.1/i.test(ua)) {
            osName = 'Windows 7';
        } else if (/Windows/i.test(ua)) {
            osName = 'Windows';
        } else if (/iPhone OS (\d+[._]\d+)/i.test(ua)) {
            const ver = ua.match(/iPhone OS (\d+[._]\d+)/i)?.[1]?.replace('_', '.') || '';
            osName = ver ? `iOS ${ver}` : 'iOS';
        } else if (/CPU OS (\d+[._]\d+)/i.test(ua) && /iPad/i.test(ua)) {
            const ver = ua.match(/CPU OS (\d+[._]\d+)/i)?.[1]?.replace('_', '.') || '';
            osName = ver ? `iPadOS ${ver}` : 'iPadOS';
        } else if (/Mac OS X (\d+[._]\d+)/i.test(ua)) {
            const ver = ua.match(/Mac OS X (\d+[._]\d+)/i)?.[1]?.replace('_', '.') || '';
            osName = ver ? `macOS ${ver}` : 'macOS';
        } else if (/Macintosh/i.test(ua)) {
            osName = 'macOS';
        } else if (/Android (\d+(?:\.\d+)?)/i.test(ua)) {
            const ver = ua.match(/Android (\d+(?:\.\d+)?)/i)?.[1] || '';
            osName = ver ? `Android ${ver}` : 'Android';
        } else if (/Linux/i.test(ua)) {
            osName = 'Linux';
        }

        // 3. Nhận diện Trình duyệt
        let browserName = 'Trình duyệt khác';
        let match;
        if ((match = ua.match(/Edg(?:A|iOS)?\/(\d+)/i))) {
            browserName = `Edge ${match[1]}`;
        } else if ((match = ua.match(/OPR\/(\d+)/i))) {
            browserName = `Opera ${match[1]}`;
        } else if ((match = ua.match(/CocCocBrowser\/(\d+)/i))) {
            browserName = `Cốc Cốc ${match[1]}`;
        } else if ((match = ua.match(/Firefox\/(\d+)/i))) {
            browserName = `Firefox ${match[1]}`;
        } else if ((match = ua.match(/(?:Chrome|CriOS)\/(\d+)/i))) {
            browserName = `Chrome ${match[1]}`;
        } else if (/Safari\//i.test(ua) && (match = ua.match(/Version\/(\d+)/i))) {
            browserName = `Safari ${match[1]}`;
        } else if (/curl\//i.test(ua)) {
            browserName = 'cURL Client';
            deviceType = 'UNKNOWN';
        } else if (/PostmanRuntime/i.test(ua)) {
            browserName = 'Postman';
            deviceType = 'UNKNOWN';
        } else if (/node|undici|axios/i.test(ua)) {
            browserName = 'API Client';
            deviceType = 'UNKNOWN';
        }

        const deviceName = `${osName} · ${browserName}`;
        return {
            osName,
            browserName,
            deviceType,
            deviceName
        };
    } catch (error) {
        console.warn('Cảnh báo khi phân tích User-Agent:', error.message);
        return {
            osName: 'Không xác định',
            browserName: 'Trình duyệt khác',
            deviceType: 'UNKNOWN',
            deviceName: 'Thiết bị không xác định'
        };
    }
}

/**
 * Chuẩn hóa bản ghi phiên từ PostgreSQL sang định dạng thống nhất cho API
 * @param {Object} row Dòng dữ liệu PostgreSQL
 * @param {string|null} [currentSessionId=null] Mã phiên hiện tại của người gọi API
 * @returns {Object|null}
 */
function normalizeSessionRecord(row, currentSessionId = null) {
    if (!row) return null;
    const sessionId = String(row.maphien || row.session_id || row.SessionID || '').trim();
    const accountId = String(row.mataikhoan || row.account_id || row.AccountID || '').trim();
    const rawRevokedBy = row.nguoithuhoi || row.revoked_by || null;
    const revokedBy = rawRevokedBy ? String(rawRevokedBy).trim() : null;
    const rawRoleId = row.mavaitro || row.role_id || null;
    const isCurrentSession = Boolean(currentSessionId && sessionId === String(currentSessionId).trim());

    return {
        SessionID: sessionId,
        AccountID: accountId,
        Username: row.tendangnhap || row.username || row.Username || '',
        FullName: row.fullname || row.tennv || row.FullName || row.tendangnhap || row.username || '',
        RoleID: rawRoleId ? String(rawRoleId).trim() : null,
        RoleName: row.tenvaitro || row.rolename || row.RoleName || '',
        Department: row.phongban || row.department || row.Department || '',
        DeviceName: row.tenthietbi || row.device_name || row.DeviceName || 'Thiết bị không xác định',
        OSName: row.tenhedieuhanh || row.os_name || row.OSName || '',
        BrowserName: row.tentrinhduyet || row.browser_name || row.BrowserName || '',
        DeviceType: row.loaithietbi || row.device_type || row.DeviceType || 'DESKTOP',
        UserAgent: row.thongtintrinhduyet || row.user_agent || row.UserAgent || '',
        IPAddress: row.diachiip || row.ip_address || row.IPAddress || '127.0.0.1',
        Status: String(row.trangthai || row.status || row.Status || 'ACTIVE').toUpperCase(),
        SecurityFlag: row.cobaomat || row.security_flag || row.SecurityFlag || null,
        SecurityNote: row.ghichubaomat || row.security_note || row.SecurityNote || null,
        CreatedAt: row.thoigiantao || row.created_at || row.CreatedAt || null,
        LastActivityAt: row.hoatdongcuoi || row.last_activity_at || row.LastActivityAt || null,
        ExpiresAt: row.thoigianhethan || row.expires_at || row.ExpiresAt || null,
        RevokedAt: row.thoigianthuhoi || row.revoked_at || row.RevokedAt || null,
        RevokedBy: revokedBy,
        RevokedByUsername: row.revoked_by_username || row.RevokedByUsername || null,
        RevokeReason: row.lydothuhoi || row.revoke_reason || row.RevokeReason || null,
        IsCurrentSession: isCurrentSession
    };
}

/**
 * Đồng bộ trạng thái các phiên ACTIVE đã quá hạn ThoiGianHetHan sang EXPIRED
 * @returns {Promise<void>}
 */
async function expireOverdueSessions() {
    try {
        await ensureSessionSchema();
        await db.query(`
            UPDATE PhienDangNhap
            SET TrangThai = 'EXPIRED'
            WHERE TrangThai = 'ACTIVE' AND ThoiGianHetHan <= CURRENT_TIMESTAMP;
        `);
    } catch (error) {
        console.error('Lỗi khi đồng bộ phiên hết hạn:', error.message);
    }
}

/**
 * Đánh giá cảnh báo bảo mật khi tài khoản tạo phiên đăng nhập mới
 * Quy tắc:
 *  1. MULTI_IP_CONCURRENT: Tài khoản đang có phiên ACTIVE khác ở địa chỉ IP khác
 *  2. EXCESSIVE_SESSIONS: Tài khoản đang có >= 3 phiên ACTIVE đồng thời (tính thêm phiên mới là > 3)
 *  3. NEW_IP: Tài khoản đã từng đăng nhập trước đó nhưng lần này từ IP khác với phiên gần nhất
 * @param {string} accountId Mã tài khoản
 * @param {string} ipAddress Địa chỉ IP hiện tại
 * @returns {Promise<{ securityFlag: string|null, securityNote: string|null }>}
 */
async function evaluateSecurityAnomaly(accountId, ipAddress) {
    try {
        const cleanAccId = String(accountId || '').trim();
        const cleanIp = String(ipAddress || '').trim();

        const activeRes = await db.query(
            `SELECT MaPhien, DiaChiIP
             FROM PhienDangNhap
             WHERE MaTaiKhoan = $1
               AND TrangThai = 'ACTIVE'
               AND ThoiGianHetHan > CURRENT_TIMESTAMP;`,
            [cleanAccId]
        );

        const activeSessions = activeRes.rows || [];
        const otherActiveIps = new Set(
            activeSessions
                .map((r) => String(r.diachiip || r.ip_address || '').trim())
                .filter((ip) => ip && ip !== cleanIp)
        );

        if (otherActiveIps.size > 0) {
            return {
                securityFlag: 'MULTI_IP_CONCURRENT',
                securityNote: `Tài khoản đang hoạt động đồng thời trên nhiều địa chỉ IP (${Array.from(otherActiveIps).join(', ')} và ${cleanIp}).`
            };
        }

        if (activeSessions.length >= 3) {
            return {
                securityFlag: 'EXCESSIVE_SESSIONS',
                securityNote: `Tài khoản đang mở đồng thời ${activeSessions.length + 1} phiên hoạt động.`
            };
        }

        const lastRes = await db.query(
            `SELECT DiaChiIP
             FROM PhienDangNhap
             WHERE MaTaiKhoan = $1
             ORDER BY ThoiGianTao DESC
             LIMIT 1;`,
            [cleanAccId]
        );

        if (lastRes.rowCount > 0) {
            const lastIp = String(lastRes.rows[0].diachiip || lastRes.rows[0].ip_address || '').trim();
            if (lastIp && cleanIp && lastIp !== cleanIp) {
                return {
                    securityFlag: 'NEW_IP',
                    securityNote: `Đăng nhập từ địa chỉ IP mới (${cleanIp}) khác với phiên gần nhất (${lastIp}).`
                };
            }
        }

        return { securityFlag: null, securityNote: null };
    } catch (error) {
        console.warn('Cảnh báo khi đánh giá bất thường bảo mật phiên đăng nhập:', error.message);
        return { securityFlag: null, securityNote: null };
    }
}

/**
 * Tạo mới một phiên đăng nhập thiết bị trong bảng user_session
 * @param {Object} account Thông tin tài khoản đã chuẩn hóa
 * @param {Object} [clientContext={}] { ipAddress, userAgent }
 * @param {number} [ttlSeconds=DEFAULT_SESSION_TTL_SECONDS] Thời hạn phiên (giây)
 * @returns {Promise<Object>} Bản ghi phiên đã chuẩn hóa
 */
async function createSession(account, clientContext = {}, ttlSeconds = DEFAULT_SESSION_TTL_SECONDS) {
    try {
        await ensureSessionSchema();
        await expireOverdueSessions();

        const accountId = String(account?.AccountID || account?.account_id || '').trim();
        if (!accountId) {
            throw createHttpError('Thiếu mã tài khoản để khởi tạo phiên thiết bị.', 400);
        }

        const ipAddress = normalizeIpAddress(clientContext.ipAddress || '');
        const userAgent = String(clientContext.userAgent || '').trim().slice(0, 500);
        const parsed = parseUserAgent(userAgent);
        const { securityFlag, securityNote } = await evaluateSecurityAnomaly(accountId, ipAddress);

        const sessionId = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + Number(ttlSeconds || DEFAULT_SESSION_TTL_SECONDS) * 1000);

        const insertSql = `
            INSERT INTO PhienDangNhap (
                MaPhien, MaTaiKhoan, TenThietBi, TenHeDieuHanh, TenTrinhDuyet,
                LoaiThietBi, ThongTinTrinhDuyet, DiaChiIP, TrangThai,
                CoBaoMat, GhiChuBaoMat, ThoiGianTao, HoatDongCuoi, ThoiGianHetHan
            ) VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, 'ACTIVE',
                $9, $10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, $11
            )
            RETURNING *;
        `;

        const result = await db.query(insertSql, [
            sessionId,
            accountId,
            parsed.deviceName,
            parsed.osName,
            parsed.browserName,
            parsed.deviceType,
            userAgent,
            ipAddress,
            securityFlag,
            securityNote,
            expiresAt.toISOString()
        ]);

        return normalizeSessionRecord(
            {
                ...result.rows[0],
                username: account.Username,
                fullname: account.FullName,
                role_id: account.RoleID,
                rolename: account.RoleName,
                department: account.Department
            },
            sessionId
        );
    } catch (error) {
        console.error('Lỗi trong createSession:', error.message);
        throw error;
    }
}

/**
 * Xác thực trạng thái phiên trong PostgreSQL và cập nhật last_activity_at (có throttle 60s)
 * @param {string} sessionId Mã phiên (sid từ token)
 * @returns {Promise<{ valid: boolean, reason?: string, code?: string, session?: Object }>}
 */
async function validateAndTouchSession(sessionId) {
    try {
        await ensureSessionSchema();
        const cleanSid = String(sessionId || '').trim();
        if (!cleanSid) {
            return { valid: false, code: 'SESSION_INVALID', reason: 'Thiếu mã phiên đăng nhập.' };
        }

        const res = await db.query(
            `SELECT MaPhien, MaTaiKhoan, TrangThai, HoatDongCuoi, ThoiGianHetHan, LyDoThuHoi
             FROM PhienDangNhap
             WHERE MaPhien = $1
             LIMIT 1;`,
            [cleanSid]
        );

        if (res.rowCount === 0) {
            return {
                valid: false,
                code: 'SESSION_EXPIRED',
                reason: 'Phiên đăng nhập không tồn tại hoặc đã bị xóa. Vui lòng đăng nhập lại.'
            };
        }

        const row = res.rows[0];
        const status = String(row.trangthai || row.status || '').toUpperCase();
        const now = Date.now();
        const rawExpires = row.thoigianhethan || row.expires_at;
        const expiresMs = rawExpires ? new Date(rawExpires).getTime() : 0;
        const revokeReason = row.lydothuhoi || row.revoke_reason;

        if (status === 'REVOKED') {
            return {
                valid: false,
                code: 'SESSION_REVOKED',
                reason: revokeReason
                    ? `Phiên đăng nhập đã bị thu hồi: ${revokeReason}`
                    : 'Phiên đăng nhập của bạn đã bị quản trị viên thu hồi. Vui lòng đăng nhập lại.'
            };
        }

        if (status === 'LOGGED_OUT') {
            return {
                valid: false,
                code: 'SESSION_EXPIRED',
                reason: 'Phiên đăng nhập này đã được đăng xuất. Vui lòng đăng nhập lại.'
            };
        }

        if (status === 'EXPIRED' || (expiresMs > 0 && expiresMs <= now)) {
            if (status === 'ACTIVE') {
                await db.query(
                    `UPDATE PhienDangNhap SET TrangThai = 'EXPIRED' WHERE MaPhien = $1;`,
                    [cleanSid]
                );
            }
            return {
                valid: false,
                code: 'SESSION_EXPIRED',
                reason: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
            };
        }

        // Throttle cập nhật HoatDongCuoi mỗi 60 giây để tránh ghi DB liên tục trên mọi request
        const rawLastAct = row.hoatdongcuoi || row.last_activity_at;
        const lastActMs = rawLastAct ? new Date(rawLastAct).getTime() : 0;
        if (!lastActMs || now - lastActMs >= ACTIVITY_TOUCH_THROTTLE_MS) {
            await db.query(
                `UPDATE PhienDangNhap SET HoatDongCuoi = CURRENT_TIMESTAMP WHERE MaPhien = $1;`,
                [cleanSid]
            );
        }

        return {
            valid: true,
            session: {
                SessionID: cleanSid,
                AccountID: String(row.mataikhoan || row.account_id || '').trim(),
                Status: 'ACTIVE'
            }
        };
    } catch (error) {
        console.error('Lỗi trong validateAndTouchSession:', error.message);
        throw error;
    }
}

/**
 * Lấy danh sách phiên thiết bị kèm chỉ số tổng hợp KPI từ PostgreSQL
 * @param {Object} [options={}] { status, keyword, onlyAlerts, currentSessionId }
 * @returns {Promise<{ summary: Object, currentSessionId: string|null, sessions: Array<Object> }>}
 */
async function listSessions(options = {}) {
    try {
        await ensureSessionSchema();
        await expireOverdueSessions();

        const statusFilter = String(options.status || 'ACTIVE').trim().toUpperCase();
        const keyword = String(options.keyword || '').trim();
        const onlyAlerts = options.onlyAlerts === true || String(options.onlyAlerts).toLowerCase() === 'true';
        const currentSessionId = options.currentSessionId ? String(options.currentSessionId).trim() : null;

        // 1. Truy vấn số liệu tổng hợp KPI
        const summarySql = `
            SELECT
                COUNT(*) FILTER (WHERE TrangThai = 'ACTIVE' AND ThoiGianHetHan > CURRENT_TIMESTAMP)::int AS active_devices_count,
                COUNT(*) FILTER (WHERE ThoiGianTao >= CURRENT_TIMESTAMP - INTERVAL '24 hours')::int AS logins_last_24h_count,
                COUNT(*) FILTER (
                    WHERE TrangThai = 'ACTIVE'
                      AND ThoiGianHetHan > CURRENT_TIMESTAMP
                      AND CoBaoMat IS NOT NULL
                )::int AS security_alerts_count,
                COUNT(*) FILTER (
                    WHERE TrangThai = 'REVOKED'
                      AND ThoiGianThuHoi >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
                )::int AS revoked_last_24h_count
            FROM PhienDangNhap;
        `;
        const summaryRes = await db.query(summarySql);
        const sRow = summaryRes.rows[0] || {};

        // 2. Truy vấn danh sách phiên theo bộ lọc
        let sql = `
            SELECT
                s.*,
                a.TenDangNhap,
                a.MaVaiTro,
                r.TenVaiTro,
                COALESCE(e.TenNV, a.TenDangNhap) AS fullname,
                e.PhongBan,
                ra.TenDangNhap AS revoked_by_username
            FROM PhienDangNhap s
            JOIN TaiKhoan a ON s.MaTaiKhoan = a.MaTaiKhoan
            LEFT JOIN VaiTro r ON a.MaVaiTro = r.MaVaiTro
            LEFT JOIN NhanVien e ON a.MaNV = e.MaNV
            LEFT JOIN TaiKhoan ra ON s.NguoiThuHoi = ra.MaTaiKhoan
            WHERE 1=1
        `;
        const params = [];

        if (statusFilter && statusFilter !== 'ALL') {
            params.push(statusFilter);
            sql += ` AND UPPER(s.TrangThai) = $${params.length}`;
        }

        if (onlyAlerts) {
            sql += ` AND s.CoBaoMat IS NOT NULL`;
        }

        if (keyword) {
            params.push(`%${keyword}%`);
            sql += ` AND (
                a.TenDangNhap ILIKE $${params.length}
                OR COALESCE(e.TenNV, '') ILIKE $${params.length}
                OR COALESCE(s.DiaChiIP, '') ILIKE $${params.length}
                OR COALESCE(s.TenThietBi, '') ILIKE $${params.length}
                OR COALESCE(s.TenHeDieuHanh, '') ILIKE $${params.length}
                OR COALESCE(s.TenTrinhDuyet, '') ILIKE $${params.length}
            )`;
        }

        sql += `
            ORDER BY
                CASE WHEN s.TrangThai = 'ACTIVE' THEN 0 ELSE 1 END ASC,
                s.HoatDongCuoi DESC,
                s.ThoiGianTao DESC
            LIMIT 200;
        `;

        const listRes = await db.query(sql, params);
        const sessions = listRes.rows.map((r) => normalizeSessionRecord(r, currentSessionId));

        return {
            summary: {
                activeDevicesCount: Number(sRow.active_devices_count || 0),
                loginsLast24hCount: Number(sRow.logins_last_24h_count || 0),
                securityAlertsCount: Number(sRow.security_alerts_count || 0),
                revokedLast24hCount: Number(sRow.revoked_last_24h_count || 0)
            },
            currentSessionId,
            sessions
        };
    } catch (error) {
        console.error('Lỗi trong listSessions:', error.message);
        throw error;
    }
}

/**
 * Thu hồi một phiên đăng nhập cụ thể
 * @param {string} sessionId Mã phiên cần thu hồi
 * @param {string|null} actorAccountId Mã tài khoản quản trị viên thực hiện
 * @param {string} [reason] Lý do thu hồi
 * @param {string|null} [currentSessionId] Mã phiên hiện tại (chống tự thu hồi)
 * @returns {Promise<Object>}
 */
async function revokeSession(sessionId, actorAccountId = null, reason = '', currentSessionId = null) {
    try {
        await ensureSessionSchema();
        const cleanSid = String(sessionId || '').trim();
        if (!cleanSid) {
            throw createHttpError('Thiếu mã phiên cần thu hồi.', 400);
        }

        if (currentSessionId && cleanSid === String(currentSessionId).trim()) {
            throw createHttpError(
                'Không thể tự thu hồi phiên đang sử dụng hiện tại. Vui lòng dùng nút Đăng xuất nếu muốn thoát.',
                400
            );
        }

        const cleanReason = String(reason || '').trim().slice(0, 255) || 'Thu hồi bởi Quản trị viên';
        const cleanActor = actorAccountId ? String(actorAccountId).trim() : null;

        const updateRes = await db.query(
            `UPDATE PhienDangNhap
             SET TrangThai = 'REVOKED',
                 ThoiGianThuHoi = CURRENT_TIMESTAMP,
                 NguoiThuHoi = $1,
                 LyDoThuHoi = $2
             WHERE MaPhien = $3
             RETURNING *;`,
            [cleanActor, cleanReason, cleanSid]
        );

        if (updateRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy phiên thiết bị với mã: ${cleanSid}`, 404);
        }

        return normalizeSessionRecord(updateRes.rows[0], currentSessionId);
    } catch (error) {
        console.error('Lỗi trong revokeSession:', error.message);
        throw error;
    }
}

/**
 * Thu hồi toàn bộ các phiên đang hoạt động khác trên hệ thống (giữ lại phiên hiện tại của quản trị viên)
 * @param {string|null} currentSessionId Mã phiên hiện tại cần giữ lại
 * @param {string|null} actorAccountId Mã tài khoản quản trị viên thực hiện
 * @param {string} [reason] Lý do thu hồi
 * @returns {Promise<{ revokedCount: number }>}
 */
async function revokeOtherSessions(currentSessionId, actorAccountId = null, reason = '') {
    try {
        await ensureSessionSchema();
        const cleanSid = currentSessionId ? String(currentSessionId).trim() : null;
        const cleanActor = actorAccountId ? String(actorAccountId).trim() : null;
        const cleanReason = String(reason || '').trim().slice(0, 255) || 'Thu hồi hàng loạt bởi Quản trị viên';

        let result;
        if (cleanSid) {
            result = await db.query(
                `UPDATE PhienDangNhap
                 SET TrangThai = 'REVOKED',
                     ThoiGianThuHoi = CURRENT_TIMESTAMP,
                     NguoiThuHoi = $1,
                     LyDoThuHoi = $2
                 WHERE TrangThai = 'ACTIVE'
                   AND MaPhien <> $3;`,
                [cleanActor, cleanReason, cleanSid]
            );
        } else {
            result = await db.query(
                `UPDATE PhienDangNhap
                 SET TrangThai = 'REVOKED',
                     ThoiGianThuHoi = CURRENT_TIMESTAMP,
                     NguoiThuHoi = $1,
                     LyDoThuHoi = $2
                 WHERE TrangThai = 'ACTIVE';`,
                [cleanActor, cleanReason]
            );
        }

        return {
            revokedCount: Number(result.rowCount || 0)
        };
    } catch (error) {
        console.error('Lỗi trong revokeOtherSessions:', error.message);
        throw error;
    }
}

/**
 * Thu hồi toàn bộ phiên đang hoạt động của một tài khoản cụ thể (khi khóa tài khoản hoặc quản trị viên yêu cầu)
 * @param {string} accountId Mã tài khoản
 * @param {string|null} [actorAccountId=null] Người thực hiện
 * @param {string} [reason] Lý do thu hồi
 * @param {string|null} [excludeSessionId=null] Phiên cần giữ lại (nếu có)
 * @returns {Promise<{ revokedCount: number }>}
 */
async function revokeSessionsByAccount(accountId, actorAccountId = null, reason = '', excludeSessionId = null) {
    try {
        await ensureSessionSchema();
        const cleanAccId = String(accountId || '').trim();
        if (!cleanAccId) return { revokedCount: 0 };

        const cleanActor = actorAccountId ? String(actorAccountId).trim() : null;
        const cleanReason = String(reason || '').trim().slice(0, 255) || 'Thu hồi toàn bộ phiên tài khoản';
        const cleanExclude = excludeSessionId ? String(excludeSessionId).trim() : null;

        let result;
        if (cleanExclude) {
            result = await db.query(
                `UPDATE PhienDangNhap
                 SET TrangThai = 'REVOKED',
                     ThoiGianThuHoi = CURRENT_TIMESTAMP,
                     NguoiThuHoi = $1,
                     LyDoThuHoi = $2
                 WHERE MaTaiKhoan = $3
                   AND TrangThai = 'ACTIVE'
                   AND MaPhien <> $4;`,
                [cleanActor, cleanReason, cleanAccId, cleanExclude]
            );
        } else {
            result = await db.query(
                `UPDATE PhienDangNhap
                 SET TrangThai = 'REVOKED',
                     ThoiGianThuHoi = CURRENT_TIMESTAMP,
                     NguoiThuHoi = $1,
                     LyDoThuHoi = $2
                 WHERE MaTaiKhoan = $3
                   AND TrangThai = 'ACTIVE';`,
                [cleanActor, cleanReason, cleanAccId]
            );
        }

        return {
            revokedCount: Number(result.rowCount || 0)
        };
    } catch (error) {
        console.error('Lỗi trong revokeSessionsByAccount:', error.message);
        throw error;
    }
}

/**
 * Đánh dấu phiên đăng nhập là LOGGED_OUT khi người dùng chủ động đăng xuất
 * @param {string} sessionId Mã phiên hiện tại
 * @returns {Promise<boolean>}
 */
async function markSessionLoggedOut(sessionId) {
    try {
        await ensureSessionSchema();
        const cleanSid = String(sessionId || '').trim();
        if (!cleanSid) return false;

        const res = await db.query(
            `UPDATE PhienDangNhap
             SET TrangThai = 'LOGGED_OUT',
                 HoatDongCuoi = CURRENT_TIMESTAMP
             WHERE MaPhien = $1 AND TrangThai = 'ACTIVE';`,
            [cleanSid]
        );
        return res.rowCount > 0;
    } catch (error) {
        console.error('Lỗi trong markSessionLoggedOut:', error.message);
        return false;
    }
}

module.exports = {
    DEFAULT_SESSION_TTL_SECONDS,
    ensureSessionSchema,
    extractClientContext,
    parseUserAgent,
    createSession,
    validateAndTouchSession,
    listSessions,
    revokeSession,
    revokeOtherSessions,
    revokeSessionsByAccount,
    markSessionLoggedOut
};
