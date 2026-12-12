/**
 * @file catalogService.js
 * @description Dịch vụ quản trị Danh mục Hệ thống (Cơ sở y tế, Đơn vị bảo hiểm, Hợp đồng & Khách hàng)
 *              hỗ trợ CRUD trực tiếp PostgreSQL, Import hàng loạt (Upsert .xlsx/.csv) và Export danh sách.
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const db = require('../config/database');
const tabularFileService = require('./tabularFileService');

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
 * Sinh mã định danh CHAR(6) tiếp theo cho một bảng (VD: HCP001, INS001, POL001, CUS001)
 * @param {Object} client Kết nối PostgreSQL (pool hoặc transaction client)
 * @param {string} tableName Tên bảng
 * @param {string} idColumn Tên cột khóa chính
 * @param {string} prefix Tiền tố 3 ký tự
 * @returns {Promise<string>}
 */
async function generateNextCode(client, tableName, idColumn, prefix) {
    try {
        const res = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(${idColumn} FROM 4) AS INTEGER)), 0) AS max_num
             FROM ${tableName}
             WHERE ${idColumn} ~ $1;`,
            [`^${prefix}[0-9]+$`]
        );
        const nextNum = Number(res.rows[0]?.max_num || 0) + 1;
        return `${prefix}${String(nextNum).padStart(3, '0')}`;
    } catch (error) {
        console.error(`Lỗi khi sinh mã tự động ${prefix} cho bảng ${tableName}:`, error.message);
        throw error;
    }
}

/**
 * Định dạng ngày YYYY-MM-DD phục vụ xuất Excel/CSV
 * @param {*} rawDate Giá trị ngày từ PostgreSQL
 * @returns {string}
 */
function formatIsoDate(rawDate) {
    if (!rawDate) return '';
    try {
        const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
        if (Number.isNaN(d.getTime())) return String(rawDate);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    } catch {
        return String(rawDate || '');
    }
}

// ============================================================================
// 1. DANH MỤC KHÁCH HÀNG (CUSTOMER)
// ============================================================================

/**
 * Tra cứu danh sách khách hàng phục vụ liên kết khi tạo/sửa hợp đồng
 * @param {string} [keyword=''] Từ khóa tìm kiếm (tên, CCCD, SĐT, email, mã KH)
 * @returns {Promise<Array<Object>>}
 */
async function listCustomers(keyword = '') {
    try {
        let sql = `
            SELECT MaKH, TenKH, NgaySinh, SoDienThoai, Email, DiaChi,
                   SoCCCD, ThoiGianDongY, PhienBanDongY
            FROM KhachHang
            WHERE 1=1
        `;
        const params = [];
        const cleanKw = String(keyword || '').trim();
        if (cleanKw) {
            params.push(`%${cleanKw}%`);
            sql += ` AND (
                MaKH ILIKE $${params.length}
                OR TenKH ILIKE $${params.length}
                OR SoCCCD ILIKE $${params.length}
                OR SoDienThoai ILIKE $${params.length}
                OR Email ILIKE $${params.length}
            )`;
        }
        sql += ` ORDER BY TenKH ASC, MaKH ASC LIMIT 300;`;
        const res = await db.query(sql, params);
        return res.rows.map((r) => ({
            customer_id: String(r.makh || r.customer_id || '').trim(),
            FullName: r.tenkh || r.fullname || '',
            DateOfBirth: formatIsoDate(r.ngaysinh || r.dateofbirth),
            Phone: r.sodienthoai || r.phone || '',
            Email: r.email || '',
            Address: r.diachi || r.address || '',
            IdentityNumber: r.socccd || r.identitynumber || '',
            ConsentAt: r.thoigiandongy || r.consentat || null,
            ConsentVersion: r.phienbandongy || r.consentversion || null
        }));
    } catch (error) {
        console.error('Lỗi trong listCustomers:', error.message);
        throw error;
    }
}

/**
 * Tạo mới hoặc cập nhật bản ghi Khách hàng trong Transaction hiện hành
 * @param {Object} client Client giao dịch PostgreSQL
 * @param {Object} input Thông tin khách hàng
 * @returns {Promise<string>} Mã customer_id đã tạo/cập nhật
 */
async function upsertCustomerInTx(client, input = {}) {
    try {
        const customerId = String(input.customerId || input.customer_id || '').trim();
        const fullName = String(input.fullName || input.FullName || input.customerName || '').trim();
        const rawDob = tabularFileService.parseDateInput(input.dateOfBirth || input.DateOfBirth || input.customerDob || '');
        const rawPhone = String(input.phone || input.Phone || input.customerPhone || '').trim();
        const rawEmail = String(input.email || input.Email || input.customerEmail || '').trim();
        const rawAddress = String(input.address || input.Address || input.customerAddress || '').trim();
        const identityNumber = String(input.identityNumber || input.IdentityNumber || '').trim();
        const consentVersion = String(input.consentVersion || input.ConsentVersion || '').trim();

        const dob = rawDob || '1990-01-01';
        const phone = rawPhone || '0900000000';
        const email = rawEmail || 'customer@affina.vn';
        const address = rawAddress || 'Chưa cập nhật';

        // Trường hợp 1: Có truyền customer_id cụ thể -> kiểm tra tồn tại và cập nhật các trường được cung cấp
        if (customerId) {
            const existById = await client.query(
                `SELECT MaKH FROM KhachHang WHERE MaKH = $1 LIMIT 1;`,
                [customerId]
            );
            if (existById.rowCount > 0) {
                const hasAnyField = Boolean(
                    fullName || rawDob || rawPhone || rawEmail || rawAddress || identityNumber || consentVersion
                );
                if (hasAnyField) {
                    // Chỉ ghi nhận thời điểm đồng thuận khi có phiên bản điều khoản đồng thuận đi kèm
                    await client.query(
                        `UPDATE KhachHang
                         SET TenKH = COALESCE(NULLIF($1, ''), TenKH),
                             NgaySinh = COALESCE($2::date, NgaySinh),
                             SoDienThoai = COALESCE(NULLIF($3, ''), SoDienThoai),
                             Email = COALESCE(NULLIF($4, ''), Email),
                             DiaChi = COALESCE(NULLIF($5, ''), DiaChi),
                             SoCCCD = COALESCE(NULLIF($6, ''), SoCCCD),
                             PhienBanDongY = COALESCE(NULLIF($7, ''), PhienBanDongY),
                             ThoiGianDongY = CASE WHEN NULLIF($7, '') IS NOT NULL
                                                  THEN COALESCE(ThoiGianDongY, CURRENT_TIMESTAMP)
                                                  ELSE ThoiGianDongY END
                         WHERE MaKH = $8;`,
                        [fullName, rawDob, rawPhone, rawEmail, rawAddress, identityNumber, consentVersion, customerId]
                    );
                }
                return customerId;
            }
        }

        if (!fullName) {
            throw createHttpError('Họ và tên khách hàng là bắt buộc khi tạo mới khách hàng.', 400);
        }
        if (!identityNumber) {
            throw createHttpError('Số CCCD / Định danh khách hàng là bắt buộc.', 400);
        }

        // Trường hợp 2: Tìm theo CCCD (SoCCCD) để tránh tạo trùng khách hàng
        const existByIdNo = await client.query(
            `SELECT MaKH FROM KhachHang WHERE TRIM(SoCCCD) = TRIM($1) LIMIT 1;`,
            [identityNumber]
        );
        if (existByIdNo.rowCount > 0) {
            const existingCustId = String(existByIdNo.rows[0].makh || existByIdNo.rows[0].customer_id || '').trim();
            // Chỉ cập nhật các trường được cung cấp: trường bỏ trống giữ nguyên giá trị cũ (không ghi đè bằng giá trị mặc định)
            // và tuyệt đối không xóa thông tin đồng thuận (NĐ 13/2023) đã ghi nhận trước đó
            await client.query(
                `UPDATE KhachHang
                 SET TenKH = $1,
                     NgaySinh = COALESCE($2::date, NgaySinh),
                     SoDienThoai = COALESCE(NULLIF($3, ''), SoDienThoai),
                     Email = COALESCE(NULLIF($4, ''), Email),
                     DiaChi = COALESCE(NULLIF($5, ''), DiaChi),
                     PhienBanDongY = COALESCE(NULLIF($6, ''), PhienBanDongY),
                     ThoiGianDongY = CASE WHEN NULLIF($6, '') IS NOT NULL
                                          THEN COALESCE(ThoiGianDongY, CURRENT_TIMESTAMP)
                                          ELSE ThoiGianDongY END
                 WHERE MaKH = $7;`,
                [fullName, rawDob, rawPhone, rawEmail, rawAddress, consentVersion, existingCustId]
            );
            return existingCustId;
        }

        // Trường hợp 3: Sinh mã CUSxxx mới và thêm bản ghi KhachHang.
        // Chưa có phiên bản đồng thuận thì để trống cả ThoiGianDongY & PhienBanDongY (không tự ghi nhận đồng thuận thay khách hàng).
        const newCustomerId = await generateNextCode(client, 'KhachHang', 'MaKH', 'CUS');
        await client.query(
            `INSERT INTO KhachHang (
                MaKH, TenKH, NgaySinh, SoDienThoai, Email,
                DiaChi, SoCCCD, ThoiGianDongY, PhienBanDongY
            ) VALUES (
                $1, $2, $3::date, $4, $5, $6, $7,
                CASE WHEN NULLIF($8, '') IS NOT NULL THEN CURRENT_TIMESTAMP ELSE NULL END,
                NULLIF($8, '')
            );`,
            [newCustomerId, fullName, dob, phone, email, address, identityNumber, consentVersion]
        );
        return newCustomerId;
    } catch (error) {
        console.error('Lỗi trong upsertCustomerInTx:', error.message);
        throw error;
    }
}

// ============================================================================
// 2. DANH MỤC CƠ SỞ Y TẾ / BỆNH VIỆN BẢO LÃNH (HEALTHCARE PROVIDER)
// ============================================================================

/**
 * Chuẩn hóa dòng dữ liệu Cơ sở y tế từ PostgreSQL
 * @param {Object} r Dòng kết quả PostgreSQL
 * @returns {Object}
 */
function normalizeProviderRow(r) {
    return {
        ProviderID: String(r.macsyt || r.provider_id || r.providerid || r.ProviderID || '').trim(),
        ProviderName: r.tencsyt || r.providername || r.ProviderName || '',
        ProviderType: r.loaicsyt || r.providertype || r.ProviderType || '',
        Address: r.diachi || r.address || r.Address || '',
        Phone: r.sodienthoai || r.phone || r.Phone || '',
        IsCashlessNetwork: Boolean(r.thuocmangluoibaolanh ?? r.iscashlessnetwork ?? r.IsCashlessNetwork),
        ProviderStatus: String(r.trangthaicsyt || r.providerstatus || r.ProviderStatus || 'ACTIVE').trim().toUpperCase()
    };
}

/**
 * Tra cứu danh sách cơ sở y tế theo bộ lọc
 * @param {Object} [filters={}] ({ isCashless, status, keyword })
 * @returns {Promise<Array<Object>>}
 */
async function listProviders(filters = {}) {
    try {
        const { isCashless, status, keyword } = filters || {};
        let sql = `SELECT * FROM CoSoYTe WHERE 1=1`;
        const params = [];

        if (isCashless !== undefined && isCashless !== '' && isCashless !== null) {
            params.push(String(isCashless) === 'true' || isCashless === true);
            sql += ` AND ThuocMangLuoiBaoLanh = $${params.length}`;
        }
        if (status && String(status).toUpperCase() !== 'ALL') {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(TrangThaiCSYT) = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                TenCSYT ILIKE $${params.length}
                OR DiaChi ILIKE $${params.length}
                OR LoaiCSYT ILIKE $${params.length}
                OR SoDienThoai ILIKE $${params.length}
                OR MaCSYT ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY TenCSYT ASC, MaCSYT ASC;`;
        const result = await db.query(sql, params);
        return result.rows.map(normalizeProviderRow);
    } catch (error) {
        console.error('Lỗi trong listProviders:', error.message);
        throw error;
    }
}

/**
 * Tạo mới một Cơ sở y tế / Bệnh viện bảo lãnh
 * @param {Object} payload Dữ liệu đầu vào
 * @returns {Promise<Object>}
 */
async function createProvider(payload = {}) {
    let client = null;
    try {
        const providerName = String(payload.providerName || payload.ProviderName || '').trim();
        const providerType = String(payload.providerType || payload.ProviderType || 'Bệnh viện Đa khoa').trim();
        const address = String(payload.address || payload.Address || '').trim();
        const phone = String(payload.phone || payload.Phone || '').trim();
        const isCashless = tabularFileService.parseBooleanInput(
            payload.isCashlessNetwork ?? payload.IsCashlessNetwork ?? payload.isCashless,
            false
        );
        const providerStatus = String(payload.providerStatus || payload.ProviderStatus || 'ACTIVE').trim().toUpperCase();

        if (!providerName || !address || !phone) {
            throw createHttpError('Tên cơ sở y tế, Địa chỉ và Số điện thoại là bắt buộc.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        const dupCheck = await client.query(
            `SELECT MaCSYT FROM CoSoYTe WHERE LOWER(TRIM(TenCSYT)) = LOWER(TRIM($1)) LIMIT 1;`,
            [providerName]
        );
        if (dupCheck.rowCount > 0) {
            throw createHttpError(`Cơ sở y tế "${providerName}" đã tồn tại (${String(dupCheck.rows[0].macsyt || '').trim()}).`, 409);
        }

        const newId = await generateNextCode(client, 'CoSoYTe', 'MaCSYT', 'HCP');
        const insertRes = await client.query(
            `INSERT INTO CoSoYTe (
                MaCSYT, TenCSYT, LoaiCSYT, DiaChi, SoDienThoai, ThuocMangLuoiBaoLanh, TrangThaiCSYT
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *;`,
            [newId, providerName, providerType, address, phone, isCashless, providerStatus]
        );

        await client.query('COMMIT');
        return normalizeProviderRow(insertRes.rows[0]);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK createProvider:', rbErr.message);
            }
        }
        console.error('Lỗi trong createProvider:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Cập nhật thông tin một Cơ sở y tế / Bệnh viện bảo lãnh
 * @param {string} providerId Mã cơ sở y tế
 * @param {Object} payload Dữ liệu cần cập nhật
 * @returns {Promise<Object>}
 */
async function updateProvider(providerId, payload = {}) {
    try {
        const cleanId = String(providerId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã cơ sở y tế cần cập nhật.', 400);
        }

        const existRes = await db.query(`SELECT * FROM CoSoYTe WHERE MaCSYT = $1 LIMIT 1;`, [cleanId]);
        if (existRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy cơ sở y tế với mã ${cleanId}.`, 404);
        }
        const cur = normalizeProviderRow(existRes.rows[0]);

        const providerName = String(payload.providerName ?? payload.ProviderName ?? cur.ProviderName).trim();
        const providerType = String(payload.providerType ?? payload.ProviderType ?? cur.ProviderType).trim();
        const address = String(payload.address ?? payload.Address ?? cur.Address).trim();
        const phone = String(payload.phone ?? payload.Phone ?? cur.Phone).trim();
        const isCashless =
            payload.isCashlessNetwork !== undefined ||
            payload.IsCashlessNetwork !== undefined ||
            payload.isCashless !== undefined
                ? tabularFileService.parseBooleanInput(
                      payload.isCashlessNetwork ?? payload.IsCashlessNetwork ?? payload.isCashless,
                      cur.IsCashlessNetwork
                  )
                : cur.IsCashlessNetwork;
        const providerStatus = String(payload.providerStatus ?? payload.ProviderStatus ?? cur.ProviderStatus)
            .trim()
            .toUpperCase();

        if (!providerName || !address || !phone) {
            throw createHttpError('Tên cơ sở y tế, Địa chỉ và Số điện thoại không được để trống.', 400);
        }

        const updRes = await db.query(
            `UPDATE CoSoYTe
             SET TenCSYT = $1,
                 LoaiCSYT = $2,
                 DiaChi = $3,
                 SoDienThoai = $4,
                 ThuocMangLuoiBaoLanh = $5,
                 TrangThaiCSYT = $6
             WHERE MaCSYT = $7
             RETURNING *;`,
            [providerName, providerType, address, phone, isCashless, providerStatus, cleanId]
        );

        return normalizeProviderRow(updRes.rows[0]);
    } catch (error) {
        console.error('Lỗi trong updateProvider:', error.message);
        throw error;
    }
}

/**
 * Xóa một Cơ sở y tế / Bệnh viện bảo lãnh nếu chưa có hồ sơ y tế tham chiếu
 * @param {string} providerId Mã cơ sở y tế (MaCSYT)
 * @returns {Promise<Object>} Thông tin cơ sở y tế đã xóa
 */
async function deleteProvider(providerId) {
    let client = null;
    try {
        const cleanId = String(providerId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã cơ sở y tế cần xóa.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        const existRes = await client.query(`SELECT * FROM CoSoYTe WHERE MaCSYT = $1 FOR UPDATE;`, [cleanId]);
        if (existRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy cơ sở y tế với mã ${cleanId}.`, 404);
        }
        const target = normalizeProviderRow(existRes.rows[0]);

        const refRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM HoSoYTe WHERE MaCSYT = $1;`, [cleanId]);
        const refCount = Number(refRes.rows[0]?.cnt || 0);
        if (refCount > 0) {
            throw createHttpError(
                `Không thể xóa cơ sở y tế "${target.ProviderName}" vì đang được gắn với ${refCount} hồ sơ y tế / yêu cầu bồi thường. Bạn có thể chuyển trạng thái sang Ngừng hợp tác (INACTIVE).`,
                409
            );
        }

        const delRes = await client.query(`DELETE FROM CoSoYTe WHERE MaCSYT = $1 RETURNING *;`, [cleanId]);
        await client.query('COMMIT');
        return normalizeProviderRow(delRes.rows[0]);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK deleteProvider:', rbErr.message);
            }
        }
        if (error.code === '23503') {
            throw createHttpError(
                'Không thể xóa cơ sở y tế vì đang có dữ liệu liên kết trong hệ thống. Vui lòng chuyển trạng thái sang INACTIVE thay thế.',
                409
            );
        }
        console.error('Lỗi trong deleteProvider:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Import hàng loạt Cơ sở y tế / Bệnh viện bảo lãnh từ tệp Excel (.xlsx) hoặc CSV (.csv)
 * Sử dụng SAVEPOINT cho từng dòng để cô lập lỗi và Upsert an toàn.
 * @param {Buffer} buffer Dữ liệu nhị phân tệp
 * @param {string} originalName Tên tệp gốc
 * @param {string} mimeType Kiểu MIME
 * @returns {Promise<Object>} Báo cáo kết quả Import
 */
async function importProvidersFromBuffer(buffer, originalName, mimeType) {
    const parsedRows = await tabularFileService.parseTabularBuffer(buffer, originalName, mimeType);
    if (parsedRows.length === 0) {
        throw createHttpError('Tệp tải lên không có dòng dữ liệu nào để Import.', 400);
    }

    let client = null;
    const errors = [];
    let insertedCount = 0;
    let updatedCount = 0;

    try {
        client = await db.getClient();
        await client.query('BEGIN');

        for (let idx = 0; idx < parsedRows.length; idx += 1) {
            const { rowNumber, values } = parsedRows[idx];
            const spName = `sp_prov_${idx}`;
            await client.query(`SAVEPOINT ${spName};`);

            try {
                const inputId = tabularFileService.pickField(values, ['provider_id', 'providerid', 'ma_csyt', 'ma_benh_vien', 'ma']);
                const providerName = tabularFileService.pickField(values, ['provider_name', 'providername', 'ten_co_so_y_te', 'ten_benh_vien', 'ten_csyt']);
                const providerType =
                    tabularFileService.pickField(values, ['provider_type', 'providertype', 'loai_hinh', 'loai_co_so']) ||
                    'Bệnh viện Đa khoa';
                const address = tabularFileService.pickField(values, ['address', 'dia_chi']);
                const phone = tabularFileService.pickField(values, ['phone', 'dien_thoai', 'so_dien_thoai', 'sdt']);
                const cashlessRaw = tabularFileService.pickField(values, [
                    'is_cashless_network',
                    'iscashlessnetwork',
                    'bao_lanh',
                    'bao_lanh_vien_phi',
                    'co_bao_lanh'
                ]);
                const statusRaw =
                    tabularFileService.pickField(values, ['provider_status', 'providerstatus', 'trang_thai']) || 'ACTIVE';

                if (!providerName) {
                    throw new Error('Thiếu tên cơ sở y tế / bệnh viện.');
                }
                if (!address) {
                    throw new Error('Thiếu địa chỉ cơ sở y tế.');
                }
                if (!phone) {
                    throw new Error('Thiếu số điện thoại liên hệ.');
                }

                const isCashless = tabularFileService.parseBooleanInput(cashlessRaw, false);
                const normalizedStatus = ['ACTIVE', 'HOAT_DONG', 'HOAT DONG'].includes(
                    tabularFileService.normalizeHeaderKey(statusRaw).toUpperCase()
                )
                    ? 'ACTIVE'
                    : statusRaw.toUpperCase() === 'INACTIVE'
                      ? 'INACTIVE'
                      : 'ACTIVE';

                // Tìm bản ghi đã tồn tại theo MaCSYT hoặc TenCSYT
                let existingId = null;
                if (inputId) {
                    const byId = await client.query(
                        `SELECT MaCSYT FROM CoSoYTe WHERE TRIM(MaCSYT) = TRIM($1) LIMIT 1;`,
                        [inputId]
                    );
                    if (byId.rowCount > 0) existingId = String(byId.rows[0].macsyt || '').trim();
                }
                if (!existingId) {
                    const byName = await client.query(
                        `SELECT MaCSYT FROM CoSoYTe WHERE LOWER(TRIM(TenCSYT)) = LOWER(TRIM($1)) LIMIT 1;`,
                        [providerName]
                    );
                    if (byName.rowCount > 0) existingId = String(byName.rows[0].macsyt || '').trim();
                }

                if (existingId) {
                    await client.query(
                        `UPDATE CoSoYTe
                         SET TenCSYT = $1,
                             LoaiCSYT = $2,
                             DiaChi = $3,
                             SoDienThoai = $4,
                             ThuocMangLuoiBaoLanh = $5,
                             TrangThaiCSYT = $6
                         WHERE MaCSYT = $7;`,
                        [providerName, providerType, address, phone, isCashless, normalizedStatus, existingId]
                    );
                    updatedCount += 1;
                } else {
                    const newId = await generateNextCode(client, 'CoSoYTe', 'MaCSYT', 'HCP');
                    await client.query(
                        `INSERT INTO CoSoYTe (
                            MaCSYT, TenCSYT, LoaiCSYT, DiaChi, SoDienThoai, ThuocMangLuoiBaoLanh, TrangThaiCSYT
                        ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
                        [newId, providerName, providerType, address, phone, isCashless, normalizedStatus]
                    );
                    insertedCount += 1;
                }

                await client.query(`RELEASE SAVEPOINT ${spName};`);
            } catch (rowErr) {
                await client.query(`ROLLBACK TO SAVEPOINT ${spName};`);
                errors.push({ row: rowNumber, message: rowErr.message });
            }
        }

        await client.query('COMMIT');
        return {
            totalRows: parsedRows.length,
            insertedCount,
            updatedCount,
            errorCount: errors.length,
            errors
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK importProvidersFromBuffer:', rbErr.message);
            }
        }
        console.error('Lỗi trong importProvidersFromBuffer:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Xuất danh sách Cơ sở y tế ra tệp Excel (.xlsx) hoặc CSV (.csv)
 * @param {Object} filters Bộ lọc hiện hành
 * @param {string} [format='xlsx'] Định dạng xuất
 */
async function exportProviders(filters = {}, format = 'xlsx') {
    try {
        const list = await listProviders(filters);
        const columns = [
            { header: 'Mã CSYT', key: 'ProviderID', width: 12 },
            { header: 'Tên cơ sở y tế', key: 'ProviderName', width: 36 },
            { header: 'Loại hình', key: 'ProviderType', width: 26 },
            { header: 'Địa chỉ', key: 'Address', width: 40 },
            { header: 'Số điện thoại', key: 'Phone', width: 16 },
            { header: 'Bảo lãnh viện phí', key: 'CashlessLabel', width: 18 },
            { header: 'Trạng thái', key: 'ProviderStatus', width: 14 }
        ];
        const rows = list.map((p) => ({
            ...p,
            CashlessLabel: p.IsCashlessNetwork ? 'Có' : 'Không'
        }));

        return await tabularFileService.buildTabularBuffer({
            sheetName: 'CoSoYTe',
            columns,
            rows,
            format
        });
    } catch (error) {
        console.error('Lỗi trong exportProviders:', error.message);
        throw error;
    }
}

/**
 * Sinh Tệp mẫu (Template) để Import Cơ sở y tế / Bệnh viện bảo lãnh
 * @param {string} [format='xlsx'] Định dạng ('xlsx' | 'csv')
 */
async function generateProviderTemplate(format = 'xlsx') {
    const columns = [
        { header: 'Mã CSYT', key: 'ProviderID', width: 14 },
        { header: 'Tên cơ sở y tế', key: 'ProviderName', width: 34 },
        { header: 'Loại hình', key: 'ProviderType', width: 26 },
        { header: 'Địa chỉ', key: 'Address', width: 40 },
        { header: 'Số điện thoại', key: 'Phone', width: 16 },
        { header: 'Bảo lãnh viện phí', key: 'IsCashlessNetwork', width: 18 },
        { header: 'Trạng thái', key: 'ProviderStatus', width: 14 }
    ];
    const sampleRows = [
        {
            ProviderID: '',
            ProviderName: 'Bệnh viện Đa khoa Tâm Anh TP.HCM',
            ProviderType: 'Bệnh viện Đa khoa Quốc tế',
            Address: '2B Phổ Quang, P.2, Q. Tân Bình, TP.HCM',
            Phone: '02871026789',
            IsCashlessNetwork: 'Có',
            ProviderStatus: 'ACTIVE'
        },
        {
            ProviderID: '',
            ProviderName: 'Phòng khám Đa khoa Victoria Healthcare',
            ProviderType: 'Phòng khám Tư nhân',
            Address: '20 Đinh Tiên Hoàng, P. Đa Kao, Q.1, TP.HCM',
            Phone: '02839104545',
            IsCashlessNetwork: 'Không',
            ProviderStatus: 'ACTIVE'
        }
    ];
    return await tabularFileService.buildTabularBuffer({
        sheetName: 'MauImportCSYT',
        columns,
        rows: sampleRows,
        format
    });
}

// ============================================================================
// 3. DANH MỤC ĐƠN VỊ BẢO HIỂM ĐỐI TÁC (INSURER)
// ============================================================================

/**
 * Chuẩn hóa dòng Đơn vị bảo hiểm (tuyệt đối không trả trường bí mật secret)
 * @param {Object} r Dòng PostgreSQL
 * @returns {Object}
 */
function normalizeInsurerRow(r) {
    return {
        InsurerID: String(r.manbh || r.insurer_id || r.insurerid || r.InsurerID || '').trim(),
        InsurerCode: r.kyhieunbh || r.insurercode || r.InsurerCode || '',
        InsurerName: r.tennbh || r.insurername || r.InsurerName || '',
        ApiBaseUrl: r.duongdanapi || r.apibaseurl || r.ApiBaseUrl || '',
        ApiVersion: r.phienbanapi || r.apiversion || r.ApiVersion || 'v1',
        AuthType: r.loaixacthuc || r.authtype || r.AuthType || 'API_KEY',
        ContactEmail: r.emaillienhe || r.contactemail || r.ContactEmail || '',
        InsurerStatus: String(r.trangthainbh || r.insurerstatus || r.InsurerStatus || 'ACTIVE').trim().toUpperCase()
    };
}

/**
 * Tra cứu danh mục Doanh nghiệp Bảo hiểm đối tác
 * @param {Object} [filters={}] ({ keyword, status })
 * @returns {Promise<Array<Object>>}
 */
async function listInsurers(filters = {}) {
    try {
        const { keyword, status } = filters || {};
        let sql = `
            SELECT MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI,
                   LoaiXacThuc, EmailLienHe, TrangThaiNBH
            FROM NhaBaoHiem
            WHERE 1=1
        `;
        const params = [];

        if (status && String(status).toUpperCase() !== 'ALL') {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(TrangThaiNBH) = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                KyHieuNBH ILIKE $${params.length}
                OR TenNBH ILIKE $${params.length}
                OR COALESCE(EmailLienHe, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY TenNBH ASC, MaNBH ASC;`;
        const res = await db.query(sql, params);
        return res.rows.map(normalizeInsurerRow);
    } catch (error) {
        console.error('Lỗi trong listInsurers:', error.message);
        throw error;
    }
}

/**
 * Tạo mới một Đơn vị bảo hiểm đối tác
 * @param {Object} payload Thông tin DNBH
 * @returns {Promise<Object>}
 */
async function createInsurer(payload = {}) {
    let client = null;
    try {
        const insurerCode = String(payload.insurerCode || payload.InsurerCode || '').trim().toUpperCase();
        const insurerName = String(payload.insurerName || payload.InsurerName || '').trim();
        const apiBaseUrl = String(payload.apiBaseUrl || payload.ApiBaseUrl || '').trim() || `https://api.${insurerCode.toLowerCase()}.vn/v1`;
        const apiVersion = String(payload.apiVersion || payload.ApiVersion || 'v1').trim();
        const authType = String(payload.authType || payload.AuthType || 'API_KEY').trim().toUpperCase();
        const contactEmail = String(payload.contactEmail || payload.ContactEmail || '').trim();
        const insurerStatus = String(payload.insurerStatus || payload.InsurerStatus || 'ACTIVE').trim().toUpperCase();

        if (!insurerCode || !insurerName) {
            throw createHttpError('Mã đối tác (InsurerCode) và Tên doanh nghiệp bảo hiểm là bắt buộc.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        const dupCheck = await client.query(
            `SELECT MaNBH FROM NhaBaoHiem WHERE UPPER(TRIM(KyHieuNBH)) = $1 LIMIT 1;`,
            [insurerCode]
        );
        if (dupCheck.rowCount > 0) {
            throw createHttpError(`Mã đối tác "${insurerCode}" đã tồn tại trong hệ thống.`, 409);
        }

        const newId = await generateNextCode(client, 'NhaBaoHiem', 'MaNBH', 'INS');
        const insertRes = await client.query(
            `INSERT INTO NhaBaoHiem (
                MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI,
                LoaiXacThuc, EmailLienHe, TrangThaiNBH
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI, LoaiXacThuc, EmailLienHe, TrangThaiNBH;`,
            [newId, insurerCode, insurerName, apiBaseUrl, apiVersion, authType, contactEmail || null, insurerStatus]
        );

        await client.query('COMMIT');
        return normalizeInsurerRow(insertRes.rows[0]);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK createInsurer:', rbErr.message);
            }
        }
        console.error('Lỗi trong createInsurer:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Cập nhật thông tin một Đơn vị bảo hiểm đối tác
 * @param {string} insurerId Mã DNBH
 * @param {Object} payload Dữ liệu cần cập nhật
 * @returns {Promise<Object>}
 */
async function updateInsurer(insurerId, payload = {}) {
    try {
        const cleanId = String(insurerId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã đơn vị bảo hiểm cần cập nhật.', 400);
        }

        const existRes = await db.query(
            `SELECT MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI, LoaiXacThuc, EmailLienHe, TrangThaiNBH
             FROM NhaBaoHiem WHERE MaNBH = $1 LIMIT 1;`,
            [cleanId]
        );
        if (existRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy đơn vị bảo hiểm với mã ${cleanId}.`, 404);
        }
        const cur = normalizeInsurerRow(existRes.rows[0]);

        const insurerCode = String(payload.insurerCode ?? payload.InsurerCode ?? cur.InsurerCode).trim().toUpperCase();
        const insurerName = String(payload.insurerName ?? payload.InsurerName ?? cur.InsurerName).trim();
        const apiBaseUrl = String(payload.apiBaseUrl ?? payload.ApiBaseUrl ?? cur.ApiBaseUrl).trim();
        const apiVersion = String(payload.apiVersion ?? payload.ApiVersion ?? cur.ApiVersion).trim();
        const authType = String(payload.authType ?? payload.AuthType ?? cur.AuthType).trim().toUpperCase();
        const contactEmail = String(payload.contactEmail ?? payload.ContactEmail ?? cur.ContactEmail).trim();
        const insurerStatus = String(payload.insurerStatus ?? payload.InsurerStatus ?? cur.InsurerStatus).trim().toUpperCase();

        if (!insurerCode || !insurerName) {
            throw createHttpError('Mã đối tác và Tên doanh nghiệp bảo hiểm không được để trống.', 400);
        }

        const dupCheck = await db.query(
            `SELECT MaNBH FROM NhaBaoHiem WHERE UPPER(TRIM(KyHieuNBH)) = $1 AND MaNBH <> $2 LIMIT 1;`,
            [insurerCode, cleanId]
        );
        if (dupCheck.rowCount > 0) {
            throw createHttpError(`Mã đối tác "${insurerCode}" đang thuộc về một đơn vị bảo hiểm khác.`, 409);
        }

        const updRes = await db.query(
            `UPDATE NhaBaoHiem
             SET KyHieuNBH = $1,
                 TenNBH = $2,
                 DuongDanAPI = $3,
                 PhienBanAPI = $4,
                 LoaiXacThuc = $5,
                 EmailLienHe = $6,
                 TrangThaiNBH = $7
             WHERE MaNBH = $8
             RETURNING MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI, LoaiXacThuc, EmailLienHe, TrangThaiNBH;`,
            [insurerCode, insurerName, apiBaseUrl, apiVersion, authType, contactEmail || null, insurerStatus, cleanId]
        );

        return normalizeInsurerRow(updRes.rows[0]);
    } catch (error) {
        console.error('Lỗi trong updateInsurer:', error.message);
        throw error;
    }
}

/**
 * Xóa một Đơn vị bảo hiểm đối tác nếu chưa có hợp đồng, hồ sơ hoặc lịch sử liên thông tham chiếu
 * @param {string} insurerId Mã đơn vị bảo hiểm (MaNBH)
 * @returns {Promise<Object>} Thông tin đơn vị bảo hiểm đã xóa
 */
async function deleteInsurer(insurerId) {
    let client = null;
    try {
        const cleanId = String(insurerId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã đơn vị bảo hiểm cần xóa.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        const existRes = await client.query(
            `SELECT MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI, LoaiXacThuc, EmailLienHe, TrangThaiNBH
             FROM NhaBaoHiem WHERE MaNBH = $1 FOR UPDATE;`,
            [cleanId]
        );
        if (existRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy đơn vị bảo hiểm với mã ${cleanId}.`, 404);
        }
        const target = normalizeInsurerRow(existRes.rows[0]);

        const refRes = await client.query(
            `SELECT
                (SELECT COUNT(*)::int FROM HopDongBaoHiem WHERE MaNBH = $1) AS policy_count,
                (SELECT COUNT(*)::int FROM YeuCauBoiThuong WHERE MaNBH = $1) AS claim_count,
                (SELECT COUNT(*)::int FROM LuotGuiBoiThuong WHERE MaNBH = $1) AS submission_count,
                (SELECT COUNT(*)::int FROM NhatKyTichHop WHERE MaNBH = $1) AS log_count;`,
            [cleanId]
        );
        const refs = refRes.rows[0] || {};
        const parts = [];
        if (Number(refs.policy_count || 0) > 0) parts.push(`${refs.policy_count} hợp đồng`);
        if (Number(refs.claim_count || 0) > 0) parts.push(`${refs.claim_count} hồ sơ bồi thường`);
        if (Number(refs.submission_count || 0) > 0) parts.push(`${refs.submission_count} lượt gửi API`);
        if (Number(refs.log_count || 0) > 0) parts.push(`${refs.log_count} nhật ký tích hợp`);

        if (parts.length > 0) {
            throw createHttpError(
                `Không thể xóa đơn vị bảo hiểm "${target.InsurerName}" vì đang liên kết với ${parts.join(', ')}. Bạn có thể chuyển trạng thái sang Tạm ngưng (INACTIVE).`,
                409
            );
        }

        const delRes = await client.query(
            `DELETE FROM NhaBaoHiem WHERE MaNBH = $1
             RETURNING MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI, LoaiXacThuc, EmailLienHe, TrangThaiNBH;`,
            [cleanId]
        );
        await client.query('COMMIT');
        return normalizeInsurerRow(delRes.rows[0]);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK deleteInsurer:', rbErr.message);
            }
        }
        if (error.code === '23503') {
            throw createHttpError(
                'Không thể xóa đơn vị bảo hiểm vì đang có dữ liệu liên kết trong hệ thống. Vui lòng chuyển trạng thái sang INACTIVE thay thế.',
                409
            );
        }
        console.error('Lỗi trong deleteInsurer:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Import hàng loạt Đơn vị bảo hiểm đối tác (NhaBaoHiem) từ tệp Excel (.xlsx) hoặc CSV (.csv)
 * Sử dụng SAVEPOINT cho từng dòng để cô lập lỗi và Upsert theo MaNBH hoặc KyHieuNBH.
 * Tuyệt đối không ghi đè các trường khóa bí mật (ThamChieuXacThuc, ThamChieuBiMatWebhook).
 * @param {Buffer} buffer Dữ liệu nhị phân tệp
 * @param {string} originalName Tên tệp gốc
 * @param {string} mimeType Kiểu MIME
 * @returns {Promise<Object>} Báo cáo kết quả Import
 */
async function importInsurersFromBuffer(buffer, originalName, mimeType) {
    const parsedRows = await tabularFileService.parseTabularBuffer(buffer, originalName, mimeType);
    if (parsedRows.length === 0) {
        throw createHttpError('Tệp tải lên không có dòng dữ liệu nào để Import.', 400);
    }

    let client = null;
    const errors = [];
    let insertedCount = 0;
    let updatedCount = 0;

    try {
        client = await db.getClient();
        await client.query('BEGIN');

        for (let idx = 0; idx < parsedRows.length; idx += 1) {
            const { rowNumber, values } = parsedRows[idx];
            const spName = `sp_ins_${idx}`;
            await client.query(`SAVEPOINT ${spName};`);

            try {
                const inputId = tabularFileService.pickField(values, [
                    'insurer_id',
                    'insurerid',
                    'ma_dnbh',
                    'ma_nbh',
                    'manbh'
                ]);
                const insurerCodeRaw = tabularFileService.pickField(values, [
                    'insurer_code',
                    'insurercode',
                    'ma_doi_tac',
                    'ky_hieu_nbh',
                    'ky_hieu',
                    'ma'
                ]);
                const insurerName = tabularFileService.pickField(values, [
                    'insurer_name',
                    'insurername',
                    'ten_doanh_nghiep_bao_hiem',
                    'ten_don_vi_bao_hiem',
                    'ten_dnbh',
                    'ten_nbh'
                ]);
                const insurerCode = String(insurerCodeRaw || '').trim().toUpperCase();

                if (!insurerCode) {
                    throw new Error('Thiếu mã đối tác (VD: BAOVIET, PVI, PTI).');
                }
                if (!insurerName) {
                    throw new Error('Thiếu tên doanh nghiệp bảo hiểm.');
                }

                const apiBaseUrl =
                    tabularFileService.pickField(values, [
                        'api_base_url',
                        'apibaseurl',
                        'duong_dan_api',
                        'api_url',
                        'endpoint'
                    ]) || `https://api.${insurerCode.toLowerCase()}.vn/v1`;
                const apiVersion =
                    tabularFileService.pickField(values, ['api_version', 'apiversion', 'phien_ban_api']) || 'v1';

                const rawAuthType = String(
                    tabularFileService.pickField(values, ['auth_type', 'authtype', 'loai_xac_thuc', 'xac_thuc_api']) ||
                        'API_KEY'
                )
                    .trim()
                    .toUpperCase();
                const authType = ['API_KEY', 'OAUTH2', 'MTLS'].includes(rawAuthType) ? rawAuthType : 'API_KEY';

                const contactEmail = tabularFileService.pickField(values, [
                    'contact_email',
                    'contactemail',
                    'email_ho_tro',
                    'email_lien_he',
                    'email'
                ]);

                const statusRaw =
                    tabularFileService.pickField(values, ['insurer_status', 'insurerstatus', 'trang_thai']) || 'ACTIVE';
                const statusKey = tabularFileService.normalizeHeaderKey(statusRaw).toUpperCase();
                let normalizedStatus = 'ACTIVE';
                if (['MAINTENANCE', 'BAO_TRI', 'BAO TRI'].includes(statusKey)) {
                    normalizedStatus = 'MAINTENANCE';
                } else if (['INACTIVE', 'SUSPENDED', 'NGUNG', 'NGUNG_HOAT_DONG'].includes(statusKey)) {
                    normalizedStatus = 'INACTIVE';
                }

                // Tìm bản ghi đã tồn tại theo MaNBH hoặc KyHieuNBH
                let existingId = null;
                if (inputId) {
                    const byId = await client.query(
                        `SELECT MaNBH FROM NhaBaoHiem WHERE TRIM(MaNBH) = TRIM($1) LIMIT 1;`,
                        [inputId]
                    );
                    if (byId.rowCount > 0) existingId = String(byId.rows[0].manbh || '').trim();
                }
                if (!existingId) {
                    const byCode = await client.query(
                        `SELECT MaNBH FROM NhaBaoHiem WHERE UPPER(TRIM(KyHieuNBH)) = $1 LIMIT 1;`,
                        [insurerCode]
                    );
                    if (byCode.rowCount > 0) existingId = String(byCode.rows[0].manbh || '').trim();
                }

                if (existingId) {
                    const conflictCheck = await client.query(
                        `SELECT MaNBH FROM NhaBaoHiem WHERE UPPER(TRIM(KyHieuNBH)) = $1 AND MaNBH <> $2 LIMIT 1;`,
                        [insurerCode, existingId]
                    );
                    if (conflictCheck.rowCount > 0) {
                        throw new Error(`Mã đối tác "${insurerCode}" đang thuộc về một DNBH khác.`);
                    }

                    await client.query(
                        `UPDATE NhaBaoHiem
                         SET KyHieuNBH = $1,
                             TenNBH = $2,
                             DuongDanAPI = $3,
                             PhienBanAPI = $4,
                             LoaiXacThuc = $5,
                             EmailLienHe = $6,
                             TrangThaiNBH = $7
                         WHERE MaNBH = $8;`,
                        [insurerCode, insurerName, apiBaseUrl, apiVersion, authType, contactEmail || null, normalizedStatus, existingId]
                    );
                    updatedCount += 1;
                } else {
                    const newId = await generateNextCode(client, 'NhaBaoHiem', 'MaNBH', 'INS');
                    await client.query(
                        `INSERT INTO NhaBaoHiem (
                            MaNBH, KyHieuNBH, TenNBH, DuongDanAPI, PhienBanAPI,
                            LoaiXacThuc, EmailLienHe, TrangThaiNBH
                        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8);`,
                        [newId, insurerCode, insurerName, apiBaseUrl, apiVersion, authType, contactEmail || null, normalizedStatus]
                    );
                    insertedCount += 1;
                }

                await client.query(`RELEASE SAVEPOINT ${spName};`);
            } catch (rowErr) {
                await client.query(`ROLLBACK TO SAVEPOINT ${spName};`);
                errors.push({ row: rowNumber, message: rowErr.message });
            }
        }

        await client.query('COMMIT');
        return {
            totalRows: parsedRows.length,
            insertedCount,
            updatedCount,
            errorCount: errors.length,
            errors
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK importInsurersFromBuffer:', rbErr.message);
            }
        }
        console.error('Lỗi trong importInsurersFromBuffer:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Xuất danh sách Đơn vị bảo hiểm đối tác ra tệp Excel (.xlsx) hoặc CSV (.csv)
 * @param {Object} filters Bộ lọc hiện hành ({ keyword, status })
 * @param {string} [format='xlsx'] Định dạng xuất ('xlsx' | 'csv')
 * @returns {Promise<Object>}
 */
async function exportInsurers(filters = {}, format = 'xlsx') {
    try {
        const list = await listInsurers(filters);
        const columns = [
            { header: 'Mã DNBH', key: 'InsurerID', width: 12 },
            { header: 'Mã đối tác', key: 'InsurerCode', width: 16 },
            { header: 'Tên doanh nghiệp bảo hiểm', key: 'InsurerName', width: 42 },
            { header: 'Đường dẫn API', key: 'ApiBaseUrl', width: 38 },
            { header: 'Phiên bản API', key: 'ApiVersion', width: 14 },
            { header: 'Loại xác thực', key: 'AuthType', width: 16 },
            { header: 'Email hỗ trợ', key: 'ContactEmail', width: 28 },
            { header: 'Trạng thái', key: 'InsurerStatus', width: 16 }
        ];

        return await tabularFileService.buildTabularBuffer({
            sheetName: 'DonViBaoHiem',
            columns,
            rows: list,
            format
        });
    } catch (error) {
        console.error('Lỗi trong exportInsurers:', error.message);
        throw error;
    }
}

/**
 * Sinh Tệp mẫu (Template) để Import Đơn vị bảo hiểm đối tác
 * @param {string} [format='xlsx'] Định dạng ('xlsx' | 'csv')
 * @returns {Promise<Object>}
 */
async function generateInsurerTemplate(format = 'xlsx') {
    try {
        const columns = [
            { header: 'Mã DNBH', key: 'InsurerID', width: 12 },
            { header: 'Mã đối tác', key: 'InsurerCode', width: 16 },
            { header: 'Tên doanh nghiệp bảo hiểm', key: 'InsurerName', width: 42 },
            { header: 'Đường dẫn API', key: 'ApiBaseUrl', width: 38 },
            { header: 'Phiên bản API', key: 'ApiVersion', width: 14 },
            { header: 'Loại xác thực', key: 'AuthType', width: 16 },
            { header: 'Email hỗ trợ', key: 'ContactEmail', width: 28 },
            { header: 'Trạng thái', key: 'InsurerStatus', width: 16 }
        ];
        const sampleRows = [
            {
                InsurerID: '',
                InsurerCode: 'VBI',
                InsurerName: 'Tổng Công ty Cổ phần Bảo hiểm VietinBank (VBI)',
                ApiBaseUrl: 'https://api-sandbox.vbi.vn/claims/v1',
                ApiVersion: 'v1',
                AuthType: 'OAUTH2',
                ContactEmail: 'claims@vbi.vietinbank.vn',
                InsurerStatus: 'ACTIVE'
            },
            {
                InsurerID: '',
                InsurerCode: 'PRUDENTIAL',
                InsurerName: 'Công ty TNHH Bảo hiểm Nhân thọ Prudential Việt Nam',
                ApiBaseUrl: 'https://openapi.prudential.com.vn/claims/v2',
                ApiVersion: 'v2',
                AuthType: 'MTLS',
                ContactEmail: 'healthclaims@prudential.com.vn',
                InsurerStatus: 'ACTIVE'
            }
        ];
        return await tabularFileService.buildTabularBuffer({
            sheetName: 'MauImportDNBH',
            columns,
            rows: sampleRows,
            format
        });
    } catch (error) {
        console.error('Lỗi trong generateInsurerTemplate:', error.message);
        throw error;
    }
}

// ============================================================================
// 4. DANH MỤC HỢP ĐỒNG BẢO HIỂM & KHÁCH HÀNG (INSURANCE POLICY)
// ============================================================================

/**
 * Tra cứu danh sách Hợp đồng bảo hiểm kèm thông tin khách hàng và DNBH
 * @param {Object} [filters={}] ({ customerId, status, keyword })
 * @returns {Promise<Array<Object>>}
 */
async function listPolicies(filters = {}) {
    try {
        const { customerId, status, keyword } = filters || {};
        let sql = `
            SELECT
                p.MaHDBH AS policy_id,
                p.MaNBH AS insurer_id,
                p.MaKH AS customer_id,
                p.SoHopDong AS policynumber,
                p.SoHopDongNBH AS insurerpolicynumber,
                p.NgayBatDau AS startdate,
                p.NgayKetThuc AS enddate,
                p.TrangThaiHDBH AS policystatus,
                p.ThoiGianTao AS createdat,
                p.ThoiGianDongBoCuoi AS lastsyncedat,
                c.TenKH AS CustomerName,
                c.NgaySinh AS CustomerDOB,
                c.SoDienThoai AS CustomerPhone,
                c.Email AS CustomerEmail,
                c.DiaChi AS CustomerAddress,
                c.SoCCCD AS IdentityNumber,
                i.KyHieuNBH AS InsurerCode,
                i.TenNBH AS InsurerName
            FROM HopDongBaoHiem p
            JOIN KhachHang c ON p.MaKH = c.MaKH
            JOIN NhaBaoHiem i ON p.MaNBH = i.MaNBH
            WHERE 1=1
        `;
        const params = [];

        if (customerId) {
            params.push(String(customerId).trim());
            sql += ` AND p.MaKH = $${params.length}`;
        }
        if (status && String(status).toUpperCase() !== 'ALL') {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(p.TrangThaiHDBH) = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                p.SoHopDong ILIKE $${params.length}
                OR p.SoHopDongNBH ILIKE $${params.length}
                OR p.MaHDBH ILIKE $${params.length}
                OR c.TenKH ILIKE $${params.length}
                OR c.SoCCCD ILIKE $${params.length}
                OR i.TenNBH ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY p.ThoiGianTao DESC, p.MaHDBH DESC;`;
        const result = await db.query(sql, params);
        return result.rows;
    } catch (error) {
        console.error('Lỗi trong listPolicies:', error.message);
        throw error;
    }
}

/**
 * Tra cứu chi tiết một Hợp đồng bảo hiểm kèm Khách hàng, DNBH và Hồ sơ liên quan
 * @param {string} policyId Mã hợp đồng
 * @returns {Promise<Object|null>}
 */
async function getPolicyById(policyId) {
    try {
        const cleanId = String(policyId || '').trim();
        if (!cleanId) return null;

        const policySql = `
            SELECT
                p.MaHDBH AS policy_id,
                p.SoHopDong AS PolicyNumber,
                p.SoHopDongNBH AS InsurerPolicyNumber,
                p.NgayBatDau AS StartDate,
                p.NgayKetThuc AS EndDate,
                p.TrangThaiHDBH AS PolicyStatus,
                p.ThoiGianTao AS PolicyCreatedAt,
                p.ThoiGianDongBoCuoi AS PolicyLastSyncedAt,
                c.MaKH AS customer_id,
                c.TenKH AS CustomerName,
                c.NgaySinh AS CustomerDOB,
                c.SoDienThoai AS CustomerPhone,
                c.Email AS CustomerEmail,
                c.DiaChi AS CustomerAddress,
                c.SoCCCD AS IdentityNumber,
                c.ThoiGianDongY AS ConsentAt,
                c.PhienBanDongY AS ConsentVersion,
                i.MaNBH AS insurer_id,
                i.KyHieuNBH AS InsurerCode,
                i.TenNBH AS InsurerName,
                i.EmailLienHe AS InsurerEmail,
                i.TrangThaiNBH AS InsurerStatus
            FROM HopDongBaoHiem p
            JOIN KhachHang c ON p.MaKH = c.MaKH
            JOIN NhaBaoHiem i ON p.MaNBH = i.MaNBH
            WHERE p.MaHDBH = $1
            LIMIT 1;
        `;
        const policyResult = await db.query(policySql, [cleanId]);
        if (policyResult.rowCount === 0) return null;

        const raw = policyResult.rows[0];
        let claims = [];
        try {
            const claimsRes = await db.query(
                `SELECT
                    MaYCBT AS claim_id, SoYCBT AS ClaimNumber, LoaiYCBT AS ClaimType,
                    NgayYeuCau AS ClaimDate, NgaySuCo AS IncidentDate,
                    SoTienYeuCau AS ClaimAmount, TrangThaiYCBT AS ClaimStatus,
                    MaThamChieuNBH AS InsurerClaimRef, MoTa AS Description
                 FROM YeuCauBoiThuong
                 WHERE MaHDBH = $1
                 ORDER BY NgayYeuCau DESC, MaYCBT DESC;`,
                [cleanId]
            );
            claims = claimsRes.rows.map((r) => ({
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                ClaimNumber: r.claimnumber,
                ClaimType: r.claimtype,
                ClaimDate: r.claimdate,
                IncidentDate: r.incidentdate,
                ClaimAmount: Number(r.claimamount || 0),
                ClaimStatus: r.claimstatus,
                InsurerClaimRef: r.insurerclaimref,
                Description: r.description
            }));
        } catch (claimsErr) {
            console.warn('Cảnh báo khi truy vấn danh sách hồ sơ của hợp đồng:', claimsErr.message);
        }

        return {
            policy: {
                PolicyID: (raw.policy_id || raw.policyid || '').trim(),
                PolicyNumber: raw.policynumber,
                InsurerPolicyNumber: raw.insurerpolicynumber,
                StartDate: raw.startdate,
                EndDate: raw.enddate,
                PolicyStatus: raw.policystatus,
                CreatedAt: raw.policycreatedat,
                LastSyncedAt: raw.policylastsyncedat
            },
            customer: {
                customer_id: (raw.customer_id || '').trim(),
                FullName: raw.customername,
                DateOfBirth: raw.customerdob,
                Phone: raw.customerphone,
                Email: raw.customeremail,
                Address: raw.customeraddress,
                IdentityNumber: raw.identitynumber,
                ConsentAt: raw.consentat,
                ConsentVersion: raw.consentversion
            },
            insurer: {
                InsurerID: (raw.insurer_id || raw.insurerid || '').trim(),
                InsurerCode: raw.insurercode,
                InsurerName: raw.insurername,
                ContactEmail: raw.insureremail,
                InsurerStatus: raw.insurerstatus
            },
            claims
        };
    } catch (error) {
        console.error('Lỗi trong getPolicyById:', error.message);
        throw error;
    }
}

/**
 * Tạo mới Hợp đồng bảo hiểm (và tự động liên kết/tạo mới Khách hàng trong cùng Transaction)
 * @param {Object} payload Dữ liệu hợp đồng và khách hàng
 * @returns {Promise<Object>} Chi tiết hợp đồng vừa tạo
 */
async function createPolicy(payload = {}) {
    let client = null;
    try {
        const policyNumber = String(payload.policyNumber || payload.PolicyNumber || '').trim();
        const insurerPolicyNumber =
            String(payload.insurerPolicyNumber || payload.InsurerPolicyNumber || '').trim() || policyNumber;
        const insurerId = String(payload.insurerId || payload.InsurerID || '').trim();
        const startDate = tabularFileService.parseDateInput(payload.startDate || payload.StartDate);
        const endDate = tabularFileService.parseDateInput(payload.endDate || payload.EndDate);
        const policyStatus = String(payload.policyStatus || payload.PolicyStatus || 'EFFECTIVE').trim().toUpperCase();

        if (!policyNumber || !insurerId || !startDate || !endDate) {
            throw createHttpError('Số hợp đồng, Đơn vị bảo hiểm, Ngày bắt đầu và Ngày kết thúc là bắt buộc.', 400);
        }
        if (startDate > endDate) {
            throw createHttpError('Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        // Kiểm tra trùng số hợp đồng nội bộ
        const dupPol = await client.query(
            `SELECT MaHDBH FROM HopDongBaoHiem WHERE LOWER(TRIM(SoHopDong)) = LOWER(TRIM($1)) LIMIT 1;`,
            [policyNumber]
        );
        if (dupPol.rowCount > 0) {
            throw createHttpError(`Số hợp đồng "${policyNumber}" đã tồn tại trong hệ thống.`, 409);
        }

        // Kiểm tra DNBH tồn tại
        const insCheck = await client.query(`SELECT MaNBH FROM NhaBaoHiem WHERE MaNBH = $1 LIMIT 1;`, [insurerId]);
        if (insCheck.rowCount === 0) {
            throw createHttpError(`Không tìm thấy đơn vị bảo hiểm với mã ${insurerId}.`, 400);
        }

        const customerInput = payload.customer && typeof payload.customer === 'object' ? payload.customer : payload;
        const resolvedCustomerId = await upsertCustomerInTx(client, {
            ...customerInput,
            customerId: payload.customerId || payload.customer_id || customerInput.customerId || customerInput.customer_id
        });

        const newPolicyId = await generateNextCode(client, 'HopDongBaoHiem', 'MaHDBH', 'POL');
        await client.query(
            `INSERT INTO HopDongBaoHiem (
                MaHDBH, MaNBH, MaKH, SoHopDong, SoHopDongNBH,
                NgayBatDau, NgayKetThuc, TrangThaiHDBH, ThoiGianTao, ThoiGianDongBoCuoi
            ) VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);`,
            [newPolicyId, insurerId, resolvedCustomerId, policyNumber, insurerPolicyNumber, startDate, endDate, policyStatus]
        );

        await client.query('COMMIT');
        return await getPolicyById(newPolicyId);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK createPolicy:', rbErr.message);
            }
        }
        console.error('Lỗi trong createPolicy:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Chỉnh sửa Hợp đồng bảo hiểm và thông tin Khách hàng liên kết trong cùng Transaction
 * @param {string} policyId Mã hợp đồng
 * @param {Object} payload Dữ liệu cập nhật
 * @returns {Promise<Object>} Chi tiết hợp đồng sau khi cập nhật
 */
async function updatePolicy(policyId, payload = {}) {
    let client = null;
    try {
        const cleanId = String(policyId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã hợp đồng cần chỉnh sửa.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        const curRes = await client.query(`SELECT * FROM HopDongBaoHiem WHERE MaHDBH = $1 FOR UPDATE;`, [cleanId]);
        if (curRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy hợp đồng bảo hiểm với mã ${cleanId}.`, 404);
        }
        const cur = curRes.rows[0];

        const policyNumber = String(payload.policyNumber ?? payload.PolicyNumber ?? cur.sohopdong ?? cur.policynumber).trim();
        const insurerPolicyNumber = String(
            payload.insurerPolicyNumber ?? payload.InsurerPolicyNumber ?? cur.sohopdongnbh ?? cur.insurerpolicynumber
        ).trim();
        const insurerId = String(payload.insurerId ?? payload.InsurerID ?? cur.manbh ?? cur.insurer_id).trim();
        const startDate =
            tabularFileService.parseDateInput(payload.startDate ?? payload.StartDate) || formatIsoDate(cur.ngaybatdau || cur.startdate);
        const endDate =
            tabularFileService.parseDateInput(payload.endDate ?? payload.EndDate) || formatIsoDate(cur.ngayketthuc || cur.enddate);
        const policyStatus = String(payload.policyStatus ?? payload.PolicyStatus ?? cur.trangthaihdbh ?? cur.policystatus)
            .trim()
            .toUpperCase();

        if (!policyNumber || !insurerPolicyNumber || !insurerId || !startDate || !endDate) {
            throw createHttpError('Thông tin hợp đồng bắt buộc không được để trống.', 400);
        }
        if (startDate > endDate) {
            throw createHttpError('Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu.', 400);
        }

        // Kiểm tra trùng SoHopDong với hợp đồng khác
        const dupPol = await client.query(
            `SELECT MaHDBH FROM HopDongBaoHiem WHERE LOWER(TRIM(SoHopDong)) = LOWER(TRIM($1)) AND MaHDBH <> $2 LIMIT 1;`,
            [policyNumber, cleanId]
        );
        if (dupPol.rowCount > 0) {
            throw createHttpError(`Số hợp đồng "${policyNumber}" đang thuộc về hợp đồng khác.`, 409);
        }

        // Cập nhật khách hàng liên kết nếu client có truyền thông tin khách hàng
        const customerInput = payload.customer && typeof payload.customer === 'object' ? payload.customer : payload;
        const targetCustomerId = String(
            payload.customerId || payload.customer_id || customerInput.customerId || customerInput.customer_id || cur.makh || cur.customer_id
        ).trim();

        const hasCustomerFields = Boolean(
            customerInput.fullName ||
                customerInput.FullName ||
                customerInput.identityNumber ||
                customerInput.IdentityNumber ||
                customerInput.phone ||
                customerInput.Phone ||
                customerInput.email ||
                customerInput.Email ||
                customerInput.address ||
                customerInput.Address
        );

        let resolvedCustomerId = targetCustomerId;
        if (hasCustomerFields) {
            resolvedCustomerId = await upsertCustomerInTx(client, {
                ...customerInput,
                customerId: targetCustomerId
            });
        }

        await client.query(
            `UPDATE HopDongBaoHiem
             SET MaNBH = $1,
                 MaKH = $2,
                 SoHopDong = $3,
                 SoHopDongNBH = $4,
                 NgayBatDau = $5::date,
                 NgayKetThuc = $6::date,
                 TrangThaiHDBH = $7,
                 ThoiGianDongBoCuoi = CURRENT_TIMESTAMP
             WHERE MaHDBH = $8;`,
            [insurerId, resolvedCustomerId, policyNumber, insurerPolicyNumber, startDate, endDate, policyStatus, cleanId]
        );

        await client.query('COMMIT');
        return await getPolicyById(cleanId);
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK updatePolicy:', rbErr.message);
            }
        }
        console.error('Lỗi trong updatePolicy:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Xóa một Hợp đồng bảo hiểm nếu chưa phát sinh hồ sơ bồi thường liên kết
 * (Không xóa bản ghi khách hàng trong bảng KhachHang để bảo toàn dữ liệu tham chiếu)
 * @param {string} policyId Mã hợp đồng bảo hiểm (MaHDBH)
 * @returns {Promise<Object>} Thông tin hợp đồng đã xóa
 */
async function deletePolicy(policyId) {
    let client = null;
    try {
        const cleanId = String(policyId || '').trim();
        if (!cleanId) {
            throw createHttpError('Thiếu mã hợp đồng bảo hiểm cần xóa.', 400);
        }

        client = await db.getClient();
        await client.query('BEGIN');

        const existRes = await client.query(
            `SELECT MaHDBH, SoHopDong, SoHopDongNBH, TrangThaiHDBH
             FROM HopDongBaoHiem WHERE MaHDBH = $1 FOR UPDATE;`,
            [cleanId]
        );
        if (existRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy hợp đồng bảo hiểm với mã ${cleanId}.`, 404);
        }
        const target = existRes.rows[0];
        const policyNumber = target.sohopdong || cleanId;

        const refRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM YeuCauBoiThuong WHERE MaHDBH = $1;`, [cleanId]);
        const claimCount = Number(refRes.rows[0]?.cnt || 0);
        if (claimCount > 0) {
            throw createHttpError(
                `Không thể xóa hợp đồng "${policyNumber}" vì đang có ${claimCount} hồ sơ bồi thường liên kết. Bạn có thể chuyển trạng thái sang Đã hủy (CANCELLED) hoặc Hết hạn (EXPIRED).`,
                409
            );
        }

        await client.query(`DELETE FROM HopDongBaoHiem WHERE MaHDBH = $1;`, [cleanId]);
        await client.query('COMMIT');
        return {
            PolicyID: String(target.mahdbh || cleanId).trim(),
            PolicyNumber: policyNumber,
            InsurerPolicyNumber: target.sohopdongnbh || '',
            PolicyStatus: target.trangthaihdbh || ''
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK deletePolicy:', rbErr.message);
            }
        }
        if (error.code === '23503') {
            throw createHttpError(
                'Không thể xóa hợp đồng vì đang có hồ sơ bồi thường liên kết. Vui lòng chuyển trạng thái hợp đồng thay thế.',
                409
            );
        }
        console.error('Lỗi trong deletePolicy:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Import hàng loạt Hợp đồng bảo hiểm (kèm tự động Upsert Khách hàng theo CCCD và ánh xạ Mã DNBH)
 * @param {Buffer} buffer Dữ liệu nhị phân tệp .xlsx / .csv
 * @param {string} originalName Tên tệp gốc
 * @param {string} mimeType Kiểu MIME
 * @returns {Promise<Object>} Báo cáo kết quả Import
 */
async function importPoliciesFromBuffer(buffer, originalName, mimeType) {
    const parsedRows = await tabularFileService.parseTabularBuffer(buffer, originalName, mimeType);
    if (parsedRows.length === 0) {
        throw createHttpError('Tệp tải lên không có dòng dữ liệu nào để Import.', 400);
    }

    let client = null;
    const errors = [];
    let insertedCount = 0;
    let updatedCount = 0;

    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // Tải bản đồ ánh xạ DNBH theo MaNBH, KyHieuNBH và TenNBH
        const insRes = await client.query(`SELECT MaNBH, KyHieuNBH, TenNBH FROM NhaBaoHiem;`);
        const insurerLookup = new Map();
        for (const r of insRes.rows) {
            const id = String(r.manbh || r.insurer_id || '').trim();
            if (id) insurerLookup.set(id.toUpperCase(), id);
            if (r.kyhieunbh) insurerLookup.set(String(r.kyhieunbh).trim().toUpperCase(), id);
            if (r.tennbh) insurerLookup.set(String(r.tennbh).trim().toUpperCase(), id);
        }

        for (let idx = 0; idx < parsedRows.length; idx += 1) {
            const { rowNumber, values } = parsedRows[idx];
            const spName = `sp_pol_${idx}`;
            await client.query(`SAVEPOINT ${spName};`);

            try {
                const policyNumber = tabularFileService.pickField(values, [
                    'policy_number',
                    'policynumber',
                    'so_hop_dong',
                    'so_hd',
                    'so_hd_noi_bo'
                ]);
                const insurerPolicyNumber =
                    tabularFileService.pickField(values, [
                        'insurer_policy_number',
                        'insurerpolicynumber',
                        'so_hd_dnbh',
                        'so_hd_tai_dnbh',
                        'ma_hd_dnbh'
                    ]) || policyNumber;
                const insurerKey = tabularFileService.pickField(values, [
                    'insurer_code',
                    'insurercode',
                    'insurer_id',
                    'insurerid',
                    'ma_dnbh',
                    'don_vi_bao_hiem',
                    'ten_dnbh'
                ]);
                const startDate = tabularFileService.parseDateInput(
                    tabularFileService.pickField(values, ['start_date', 'startdate', 'ngay_bat_dau', 'tu_ngay', 'hieu_luc_tu'])
                );
                const endDate = tabularFileService.parseDateInput(
                    tabularFileService.pickField(values, ['end_date', 'enddate', 'ngay_ket_thuc', 'den_ngay', 'hieu_luc_den'])
                );
                const statusRaw =
                    tabularFileService.pickField(values, ['policy_status', 'policystatus', 'trang_thai']) || 'EFFECTIVE';

                const fullName = tabularFileService.pickField(values, [
                    'customer_name',
                    'customername',
                    'full_name',
                    'fullname',
                    'khach_hang',
                    'ho_ten',
                    'ho_va_ten'
                ]);
                const identityNumber = tabularFileService.pickField(values, [
                    'identity_number',
                    'identitynumber',
                    'cccd',
                    'so_cccd',
                    'cmnd',
                    'dinh_danh'
                ]);
                const dob = tabularFileService.pickField(values, ['date_of_birth', 'dateofbirth', 'ngay_sinh']);
                const phone = tabularFileService.pickField(values, ['phone', 'customer_phone', 'dien_thoai', 'so_dien_thoai', 'sdt']);
                const email = tabularFileService.pickField(values, ['email', 'customer_email']);
                const address = tabularFileService.pickField(values, ['address', 'customer_address', 'dia_chi']);
                const consentVersion = tabularFileService.pickField(values, [
                    'consent_version',
                    'consentversion',
                    'phien_ban_dong_thuan',
                    'phien_ban_dong_y',
                    'phien_ban_consent'
                ]);

                if (!policyNumber) throw new Error('Thiếu Số hợp đồng.');
                if (!insurerKey) throw new Error('Thiếu Mã hoặc Tên Đơn vị bảo hiểm (VD: BAOVIET, PVI, PTI).');
                const insurerId = insurerLookup.get(insurerKey.toUpperCase());
                if (!insurerId) {
                    throw new Error(`Không tìm thấy Đơn vị bảo hiểm khớp với "${insurerKey}".`);
                }
                if (!startDate || !endDate) {
                    throw new Error('Thiếu hoặc sai định dạng Ngày bắt đầu / Ngày kết thúc (dùng YYYY-MM-DD hoặc DD/MM/YYYY).');
                }
                if (startDate > endDate) {
                    throw new Error('Ngày kết thúc phải lớn hơn hoặc bằng Ngày bắt đầu.');
                }
                if (!fullName || !identityNumber) {
                    throw new Error('Thiếu Họ tên khách hàng hoặc Số CCCD.');
                }

                const statusKey = tabularFileService.normalizeHeaderKey(statusRaw).toUpperCase();
                let policyStatus = statusRaw.toUpperCase();
                if (['EFFECTIVE', 'CON_HIEU_LUC', 'HIEU_LUC', 'ACTIVE'].includes(statusKey)) {
                    policyStatus = 'EFFECTIVE';
                } else if (['EXPIRED', 'HET_HAN', 'HET_HIEU_LUC'].includes(statusKey)) {
                    policyStatus = 'EXPIRED';
                } else if (['CANCELLED', 'DA_HUY', 'HUY'].includes(statusKey)) {
                    policyStatus = 'CANCELLED';
                }

                const customerId = await upsertCustomerInTx(client, {
                    fullName,
                    identityNumber,
                    dateOfBirth: dob,
                    phone,
                    email,
                    address,
                    consentVersion
                });

                const existingPol = await client.query(
                    `SELECT MaHDBH FROM HopDongBaoHiem WHERE LOWER(TRIM(SoHopDong)) = LOWER(TRIM($1)) LIMIT 1;`,
                    [policyNumber]
                );

                if (existingPol.rowCount > 0) {
                    const existPolicyId = String(existingPol.rows[0].mahdbh || existingPol.rows[0].policy_id || '').trim();
                    await client.query(
                        `UPDATE HopDongBaoHiem
                         SET MaNBH = $1,
                             MaKH = $2,
                             SoHopDongNBH = $3,
                             NgayBatDau = $4::date,
                             NgayKetThuc = $5::date,
                             TrangThaiHDBH = $6,
                             ThoiGianDongBoCuoi = CURRENT_TIMESTAMP
                         WHERE MaHDBH = $7;`,
                        [insurerId, customerId, insurerPolicyNumber, startDate, endDate, policyStatus, existPolicyId]
                    );
                    updatedCount += 1;
                } else {
                    const newPolicyId = await generateNextCode(client, 'HopDongBaoHiem', 'MaHDBH', 'POL');
                    await client.query(
                        `INSERT INTO HopDongBaoHiem (
                            MaHDBH, MaNBH, MaKH, SoHopDong, SoHopDongNBH,
                            NgayBatDau, NgayKetThuc, TrangThaiHDBH, ThoiGianTao, ThoiGianDongBoCuoi
                        ) VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);`,
                        [newPolicyId, insurerId, customerId, policyNumber, insurerPolicyNumber, startDate, endDate, policyStatus]
                    );
                    insertedCount += 1;
                }

                await client.query(`RELEASE SAVEPOINT ${spName};`);
            } catch (rowErr) {
                await client.query(`ROLLBACK TO SAVEPOINT ${spName};`);
                errors.push({ row: rowNumber, message: rowErr.message });
            }
        }

        await client.query('COMMIT');
        return {
            totalRows: parsedRows.length,
            insertedCount,
            updatedCount,
            errorCount: errors.length,
            errors
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi ROLLBACK importPoliciesFromBuffer:', rbErr.message);
            }
        }
        console.error('Lỗi trong importPoliciesFromBuffer:', error.message);
        throw error;
    } finally {
        if (client) client.release();
    }
}

/**
 * Xuất danh sách Hợp đồng bảo hiểm ra tệp Excel (.xlsx) hoặc CSV (.csv)
 * @param {Object} filters Bộ lọc hiện hành
 * @param {string} [format='xlsx'] Định dạng xuất
 */
async function exportPolicies(filters = {}, format = 'xlsx') {
    try {
        const list = await listPolicies(filters);
        const columns = [
            { header: 'Mã HĐ', key: 'PolicyID', width: 12 },
            { header: 'Số hợp đồng', key: 'PolicyNumber', width: 22 },
            { header: 'Số HĐ tại DNBH', key: 'InsurerPolicyNumber', width: 22 },
            { header: 'Mã DNBH', key: 'InsurerCode', width: 14 },
            { header: 'Đơn vị bảo hiểm', key: 'InsurerName', width: 32 },
            { header: 'Khách hàng', key: 'CustomerName', width: 24 },
            { header: 'Số CCCD', key: 'IdentityNumber', width: 16 },
            { header: 'Ngày sinh', key: 'CustomerDOB', width: 14 },
            { header: 'Số điện thoại', key: 'CustomerPhone', width: 16 },
            { header: 'Email', key: 'CustomerEmail', width: 24 },
            { header: 'Địa chỉ', key: 'CustomerAddress', width: 34 },
            { header: 'Ngày bắt đầu', key: 'StartDate', width: 14 },
            { header: 'Ngày kết thúc', key: 'EndDate', width: 14 },
            { header: 'Trạng thái', key: 'PolicyStatus', width: 14 }
        ];

        const rows = list.map((r) => ({
            PolicyID: String(r.policy_id || '').trim(),
            PolicyNumber: r.policynumber || '',
            InsurerPolicyNumber: r.insurerpolicynumber || '',
            InsurerCode: r.insurercode || '',
            InsurerName: r.insurername || '',
            CustomerName: r.customername || '',
            IdentityNumber: r.identitynumber || '',
            CustomerDOB: formatIsoDate(r.customerdob),
            CustomerPhone: r.customerphone || '',
            CustomerEmail: r.customeremail || '',
            CustomerAddress: r.customeraddress || '',
            StartDate: formatIsoDate(r.startdate),
            EndDate: formatIsoDate(r.enddate),
            PolicyStatus: r.policystatus || ''
        }));

        return await tabularFileService.buildTabularBuffer({
            sheetName: 'HopDongBaoHiem',
            columns,
            rows,
            format
        });
    } catch (error) {
        console.error('Lỗi trong exportPolicies:', error.message);
        throw error;
    }
}

/**
 * Sinh Tệp mẫu (Template) để Import danh sách Hợp đồng bảo hiểm
 * @param {string} [format='xlsx'] Định dạng ('xlsx' | 'csv')
 */
async function generatePolicyTemplate(format = 'xlsx') {
    const columns = [
        { header: 'Số hợp đồng', key: 'PolicyNumber', width: 22 },
        { header: 'Số HĐ tại DNBH', key: 'InsurerPolicyNumber', width: 22 },
        { header: 'Mã DNBH', key: 'InsurerCode', width: 14 },
        { header: 'Ngày bắt đầu', key: 'StartDate', width: 14 },
        { header: 'Ngày kết thúc', key: 'EndDate', width: 14 },
        { header: 'Trạng thái', key: 'PolicyStatus', width: 14 },
        { header: 'Họ và tên', key: 'CustomerName', width: 24 },
        { header: 'Số CCCD', key: 'IdentityNumber', width: 16 },
        { header: 'Ngày sinh', key: 'DateOfBirth', width: 14 },
        { header: 'Số điện thoại', key: 'Phone', width: 16 },
        { header: 'Email', key: 'Email', width: 24 },
        { header: 'Địa chỉ', key: 'Address', width: 34 },
        { header: 'Phiên bản đồng thuận', key: 'ConsentVersion', width: 20 }
    ];
    const sampleRows = [
        {
            PolicyNumber: 'AFF-BV-2026-901',
            InsurerPolicyNumber: 'BV-HEALTH-90100',
            InsurerCode: 'BAOVIET',
            StartDate: '2026-01-01',
            EndDate: '2026-12-31',
            PolicyStatus: 'EFFECTIVE',
            CustomerName: 'Lê Minh Khôi',
            IdentityNumber: '079092008811',
            DateOfBirth: '1992-08-15',
            Phone: '0909123456',
            Email: 'khoi.le@email.com',
            Address: '15 Nguyễn Huệ, Quận 1, TP.HCM',
            ConsentVersion: 'v1.1-2026'
        }
    ];
    return await tabularFileService.buildTabularBuffer({
        sheetName: 'MauImportHopDong',
        columns,
        rows: sampleRows,
        format
    });
}

module.exports = {
    listCustomers,
    listProviders,
    createProvider,
    updateProvider,
    deleteProvider,
    importProvidersFromBuffer,
    exportProviders,
    generateProviderTemplate,
    listInsurers,
    createInsurer,
    updateInsurer,
    deleteInsurer,
    importInsurersFromBuffer,
    exportInsurers,
    generateInsurerTemplate,
    listPolicies,
    getPolicyById,
    createPolicy,
    updatePolicy,
    deletePolicy,
    importPoliciesFromBuffer,
    exportPolicies,
    generatePolicyTemplate
};
