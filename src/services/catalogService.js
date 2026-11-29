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
            SELECT customer_id, fullname, dateofbirth, phone, email, address,
                   identitynumber, consentat, consentversion
            FROM customer
            WHERE 1=1
        `;
        const params = [];
        const cleanKw = String(keyword || '').trim();
        if (cleanKw) {
            params.push(`%${cleanKw}%`);
            sql += ` AND (
                customer_id ILIKE $${params.length}
                OR fullname ILIKE $${params.length}
                OR identitynumber ILIKE $${params.length}
                OR phone ILIKE $${params.length}
                OR email ILIKE $${params.length}
            )`;
        }
        sql += ` ORDER BY fullname ASC, customer_id ASC LIMIT 300;`;
        const res = await db.query(sql, params);
        return res.rows.map((r) => ({
            customer_id: String(r.customer_id || '').trim(),
            FullName: r.fullname || '',
            DateOfBirth: formatIsoDate(r.dateofbirth),
            Phone: r.phone || '',
            Email: r.email || '',
            Address: r.address || '',
            IdentityNumber: r.identitynumber || '',
            ConsentAt: r.consentat || null,
            ConsentVersion: r.consentversion || null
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
                `SELECT customer_id FROM customer WHERE customer_id = $1 LIMIT 1;`,
                [customerId]
            );
            if (existById.rowCount > 0) {
                const hasAnyField = Boolean(
                    fullName || rawDob || rawPhone || rawEmail || rawAddress || identityNumber || consentVersion
                );
                if (hasAnyField) {
                    await client.query(
                        `UPDATE customer
                         SET fullname = COALESCE(NULLIF($1, ''), fullname),
                             dateofbirth = COALESCE($2::date, dateofbirth),
                             phone = COALESCE(NULLIF($3, ''), phone),
                             email = COALESCE(NULLIF($4, ''), email),
                             address = COALESCE(NULLIF($5, ''), address),
                             identitynumber = COALESCE(NULLIF($6, ''), identitynumber),
                             consentversion = COALESCE(NULLIF($7, ''), consentversion),
                             consentat = COALESCE(consentat, CURRENT_TIMESTAMP)
                         WHERE customer_id = $8;`,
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

        // Trường hợp 2: Tìm theo CCCD (IdentityNumber) để tránh tạo trùng khách hàng
        const existByIdNo = await client.query(
            `SELECT customer_id FROM customer WHERE TRIM(identitynumber) = TRIM($1) LIMIT 1;`,
            [identityNumber]
        );
        if (existByIdNo.rowCount > 0) {
            const existingCustId = String(existByIdNo.rows[0].customer_id).trim();
            await client.query(
                `UPDATE customer
                 SET fullname = $1,
                     dateofbirth = $2::date,
                     phone = $3,
                     email = $4,
                     address = $5,
                     consentversion = $6,
                     consentat = COALESCE(consentat, CURRENT_TIMESTAMP)
                 WHERE customer_id = $7;`,
                [fullName, dob, phone, email, address, consentVersion, existingCustId]
            );
            return existingCustId;
        }

        // Trường hợp 3: Sinh mã CUSxxx mới và thêm bản ghi customer
        const newCustomerId = await generateNextCode(client, 'customer', 'customer_id', 'CUS');
        await client.query(
            `INSERT INTO customer (
                customer_id, fullname, dateofbirth, phone, email,
                address, identitynumber, consentat, consentversion
            ) VALUES ($1, $2, $3::date, $4, $5, $6, $7, CURRENT_TIMESTAMP, $8);`,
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
        ProviderID: String(r.provider_id || r.providerid || r.ProviderID || '').trim(),
        ProviderName: r.providername || r.ProviderName || '',
        ProviderType: r.providertype || r.ProviderType || '',
        Address: r.address || r.Address || '',
        Phone: r.phone || r.Phone || '',
        IsCashlessNetwork: Boolean(r.iscashlessnetwork ?? r.IsCashlessNetwork),
        ProviderStatus: String(r.providerstatus || r.ProviderStatus || 'ACTIVE').trim().toUpperCase()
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
        let sql = `SELECT * FROM HealthcareProvider WHERE 1=1`;
        const params = [];

        if (isCashless !== undefined && isCashless !== '' && isCashless !== null) {
            params.push(String(isCashless) === 'true' || isCashless === true);
            sql += ` AND IsCashlessNetwork = $${params.length}`;
        }
        if (status && String(status).toUpperCase() !== 'ALL') {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(ProviderStatus) = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                ProviderName ILIKE $${params.length}
                OR Address ILIKE $${params.length}
                OR ProviderType ILIKE $${params.length}
                OR Phone ILIKE $${params.length}
                OR provider_id ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY ProviderName ASC, provider_id ASC;`;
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
            `SELECT provider_id FROM HealthcareProvider WHERE LOWER(TRIM(ProviderName)) = LOWER(TRIM($1)) LIMIT 1;`,
            [providerName]
        );
        if (dupCheck.rowCount > 0) {
            throw createHttpError(`Cơ sở y tế "${providerName}" đã tồn tại (${dupCheck.rows[0].provider_id.trim()}).`, 409);
        }

        const newId = await generateNextCode(client, 'HealthcareProvider', 'provider_id', 'HCP');
        const insertRes = await client.query(
            `INSERT INTO HealthcareProvider (
                provider_id, ProviderName, ProviderType, Address, Phone, IsCashlessNetwork, ProviderStatus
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

        const existRes = await db.query(`SELECT * FROM HealthcareProvider WHERE provider_id = $1 LIMIT 1;`, [cleanId]);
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
            `UPDATE HealthcareProvider
             SET ProviderName = $1,
                 ProviderType = $2,
                 Address = $3,
                 Phone = $4,
                 IsCashlessNetwork = $5,
                 ProviderStatus = $6
             WHERE provider_id = $7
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

                // Tìm bản ghi đã tồn tại theo ProviderID hoặc Tên CSYT
                let existingId = null;
                if (inputId) {
                    const byId = await client.query(
                        `SELECT provider_id FROM HealthcareProvider WHERE TRIM(provider_id) = TRIM($1) LIMIT 1;`,
                        [inputId]
                    );
                    if (byId.rowCount > 0) existingId = String(byId.rows[0].provider_id).trim();
                }
                if (!existingId) {
                    const byName = await client.query(
                        `SELECT provider_id FROM HealthcareProvider WHERE LOWER(TRIM(ProviderName)) = LOWER(TRIM($1)) LIMIT 1;`,
                        [providerName]
                    );
                    if (byName.rowCount > 0) existingId = String(byName.rows[0].provider_id).trim();
                }

                if (existingId) {
                    await client.query(
                        `UPDATE HealthcareProvider
                         SET ProviderName = $1,
                             ProviderType = $2,
                             Address = $3,
                             Phone = $4,
                             IsCashlessNetwork = $5,
                             ProviderStatus = $6
                         WHERE provider_id = $7;`,
                        [providerName, providerType, address, phone, isCashless, normalizedStatus, existingId]
                    );
                    updatedCount += 1;
                } else {
                    const newId = await generateNextCode(client, 'HealthcareProvider', 'provider_id', 'HCP');
                    await client.query(
                        `INSERT INTO HealthcareProvider (
                            provider_id, ProviderName, ProviderType, Address, Phone, IsCashlessNetwork, ProviderStatus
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
        InsurerID: String(r.insurer_id || r.insurerid || r.InsurerID || '').trim(),
        InsurerCode: r.insurercode || r.InsurerCode || '',
        InsurerName: r.insurername || r.InsurerName || '',
        ApiBaseUrl: r.apibaseurl || r.ApiBaseUrl || '',
        ApiVersion: r.apiversion || r.ApiVersion || 'v1',
        AuthType: r.authtype || r.AuthType || 'API_KEY',
        ContactEmail: r.contactemail || r.ContactEmail || '',
        InsurerStatus: String(r.insurerstatus || r.InsurerStatus || 'ACTIVE').trim().toUpperCase()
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
            SELECT insurer_id, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion,
                   AuthType, ContactEmail, InsurerStatus
            FROM Insurer
            WHERE 1=1
        `;
        const params = [];

        if (status && String(status).toUpperCase() !== 'ALL') {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(InsurerStatus) = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                InsurerCode ILIKE $${params.length}
                OR InsurerName ILIKE $${params.length}
                OR COALESCE(ContactEmail, '') ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY InsurerName ASC, insurer_id ASC;`;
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
            `SELECT insurer_id FROM Insurer WHERE UPPER(TRIM(InsurerCode)) = $1 LIMIT 1;`,
            [insurerCode]
        );
        if (dupCheck.rowCount > 0) {
            throw createHttpError(`Mã đối tác "${insurerCode}" đã tồn tại trong hệ thống.`, 409);
        }

        const newId = await generateNextCode(client, 'Insurer', 'insurer_id', 'INS');
        const insertRes = await client.query(
            `INSERT INTO Insurer (
                insurer_id, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion,
                AuthType, ContactEmail, InsurerStatus
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING insurer_id, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion, AuthType, ContactEmail, InsurerStatus;`,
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
            `SELECT insurer_id, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion, AuthType, ContactEmail, InsurerStatus
             FROM Insurer WHERE insurer_id = $1 LIMIT 1;`,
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
            `SELECT insurer_id FROM Insurer WHERE UPPER(TRIM(InsurerCode)) = $1 AND insurer_id <> $2 LIMIT 1;`,
            [insurerCode, cleanId]
        );
        if (dupCheck.rowCount > 0) {
            throw createHttpError(`Mã đối tác "${insurerCode}" đang thuộc về một đơn vị bảo hiểm khác.`, 409);
        }

        const updRes = await db.query(
            `UPDATE Insurer
             SET InsurerCode = $1,
                 InsurerName = $2,
                 ApiBaseUrl = $3,
                 ApiVersion = $4,
                 AuthType = $5,
                 ContactEmail = $6,
                 InsurerStatus = $7
             WHERE insurer_id = $8
             RETURNING insurer_id, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion, AuthType, ContactEmail, InsurerStatus;`,
            [insurerCode, insurerName, apiBaseUrl, apiVersion, authType, contactEmail || null, insurerStatus, cleanId]
        );

        return normalizeInsurerRow(updRes.rows[0]);
    } catch (error) {
        console.error('Lỗi trong updateInsurer:', error.message);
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
                p.*,
                c.FullName AS CustomerName,
                c.DateOfBirth AS CustomerDOB,
                c.Phone AS CustomerPhone,
                c.Email AS CustomerEmail,
                c.Address AS CustomerAddress,
                c.IdentityNumber,
                i.InsurerCode,
                i.InsurerName
            FROM InsurancePolicy p
            JOIN customer c ON p.customer_id = c.customer_id
            JOIN Insurer i ON p.insurer_id = i.insurer_id
            WHERE 1=1
        `;
        const params = [];

        if (customerId) {
            params.push(String(customerId).trim());
            sql += ` AND p.customer_id = $${params.length}`;
        }
        if (status && String(status).toUpperCase() !== 'ALL') {
            params.push(String(status).trim().toUpperCase());
            sql += ` AND UPPER(p.PolicyStatus) = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${String(keyword).trim()}%`);
            sql += ` AND (
                p.PolicyNumber ILIKE $${params.length}
                OR p.InsurerPolicyNumber ILIKE $${params.length}
                OR p.policy_id ILIKE $${params.length}
                OR c.FullName ILIKE $${params.length}
                OR c.IdentityNumber ILIKE $${params.length}
                OR i.InsurerName ILIKE $${params.length}
            )`;
        }

        sql += ` ORDER BY p.CreatedAt DESC, p.policy_id DESC;`;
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
                p.policy_id,
                p.PolicyNumber,
                p.InsurerPolicyNumber,
                p.StartDate,
                p.EndDate,
                p.PolicyStatus,
                p.CreatedAt AS PolicyCreatedAt,
                p.LastSyncedAt AS PolicyLastSyncedAt,
                c.customer_id,
                c.FullName AS CustomerName,
                c.DateOfBirth AS CustomerDOB,
                c.Phone AS CustomerPhone,
                c.Email AS CustomerEmail,
                c.Address AS CustomerAddress,
                c.IdentityNumber,
                c.ConsentAt,
                c.ConsentVersion,
                i.insurer_id,
                i.InsurerCode,
                i.InsurerName,
                i.ContactEmail AS InsurerEmail,
                i.InsurerStatus
            FROM InsurancePolicy p
            JOIN customer c ON p.customer_id = c.customer_id
            JOIN Insurer i ON p.insurer_id = i.insurer_id
            WHERE p.policy_id = $1
            LIMIT 1;
        `;
        const policyResult = await db.query(policySql, [cleanId]);
        if (policyResult.rowCount === 0) return null;

        const raw = policyResult.rows[0];
        let claims = [];
        try {
            const claimsRes = await db.query(
                `SELECT
                    claim_id, ClaimNumber, ClaimType, ClaimDate, IncidentDate,
                    ClaimAmount, ClaimStatus, InsurerClaimRef, Description
                 FROM Claim
                 WHERE policy_id = $1
                 ORDER BY ClaimDate DESC, claim_id DESC;`,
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
            `SELECT policy_id FROM InsurancePolicy WHERE LOWER(TRIM(PolicyNumber)) = LOWER(TRIM($1)) LIMIT 1;`,
            [policyNumber]
        );
        if (dupPol.rowCount > 0) {
            throw createHttpError(`Số hợp đồng "${policyNumber}" đã tồn tại trong hệ thống.`, 409);
        }

        // Kiểm tra DNBH tồn tại
        const insCheck = await client.query(`SELECT insurer_id FROM Insurer WHERE insurer_id = $1 LIMIT 1;`, [insurerId]);
        if (insCheck.rowCount === 0) {
            throw createHttpError(`Không tìm thấy đơn vị bảo hiểm với mã ${insurerId}.`, 400);
        }

        const customerInput = payload.customer && typeof payload.customer === 'object' ? payload.customer : payload;
        const resolvedCustomerId = await upsertCustomerInTx(client, {
            ...customerInput,
            customerId: payload.customerId || payload.customer_id || customerInput.customerId || customerInput.customer_id
        });

        const newPolicyId = await generateNextCode(client, 'InsurancePolicy', 'policy_id', 'POL');
        await client.query(
            `INSERT INTO InsurancePolicy (
                policy_id, insurer_id, customer_id, PolicyNumber, InsurerPolicyNumber,
                StartDate, EndDate, PolicyStatus, CreatedAt, LastSyncedAt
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

        const curRes = await client.query(`SELECT * FROM InsurancePolicy WHERE policy_id = $1 FOR UPDATE;`, [cleanId]);
        if (curRes.rowCount === 0) {
            throw createHttpError(`Không tìm thấy hợp đồng bảo hiểm với mã ${cleanId}.`, 404);
        }
        const cur = curRes.rows[0];

        const policyNumber = String(payload.policyNumber ?? payload.PolicyNumber ?? cur.policynumber).trim();
        const insurerPolicyNumber = String(
            payload.insurerPolicyNumber ?? payload.InsurerPolicyNumber ?? cur.insurerpolicynumber
        ).trim();
        const insurerId = String(payload.insurerId ?? payload.InsurerID ?? cur.insurer_id).trim();
        const startDate =
            tabularFileService.parseDateInput(payload.startDate ?? payload.StartDate) || formatIsoDate(cur.startdate);
        const endDate =
            tabularFileService.parseDateInput(payload.endDate ?? payload.EndDate) || formatIsoDate(cur.enddate);
        const policyStatus = String(payload.policyStatus ?? payload.PolicyStatus ?? cur.policystatus)
            .trim()
            .toUpperCase();

        if (!policyNumber || !insurerPolicyNumber || !insurerId || !startDate || !endDate) {
            throw createHttpError('Thông tin hợp đồng bắt buộc không được để trống.', 400);
        }
        if (startDate > endDate) {
            throw createHttpError('Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu.', 400);
        }

        // Kiểm tra trùng PolicyNumber với hợp đồng khác
        const dupPol = await client.query(
            `SELECT policy_id FROM InsurancePolicy WHERE LOWER(TRIM(PolicyNumber)) = LOWER(TRIM($1)) AND policy_id <> $2 LIMIT 1;`,
            [policyNumber, cleanId]
        );
        if (dupPol.rowCount > 0) {
            throw createHttpError(`Số hợp đồng "${policyNumber}" đang thuộc về hợp đồng khác.`, 409);
        }

        // Cập nhật khách hàng liên kết nếu client có truyền thông tin khách hàng
        const customerInput = payload.customer && typeof payload.customer === 'object' ? payload.customer : payload;
        const targetCustomerId = String(
            payload.customerId || payload.customer_id || customerInput.customerId || customerInput.customer_id || cur.customer_id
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
            `UPDATE InsurancePolicy
             SET insurer_id = $1,
                 customer_id = $2,
                 PolicyNumber = $3,
                 InsurerPolicyNumber = $4,
                 StartDate = $5::date,
                 EndDate = $6::date,
                 PolicyStatus = $7,
                 LastSyncedAt = CURRENT_TIMESTAMP
             WHERE policy_id = $8;`,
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

        // Tải bản đồ ánh xạ DNBH theo InsurerID, InsurerCode và InsurerName
        const insRes = await client.query(`SELECT insurer_id, InsurerCode, InsurerName FROM Insurer;`);
        const insurerLookup = new Map();
        for (const r of insRes.rows) {
            const id = String(r.insurer_id || '').trim();
            if (id) insurerLookup.set(id.toUpperCase(), id);
            if (r.insurercode) insurerLookup.set(String(r.insurercode).trim().toUpperCase(), id);
            if (r.insurername) insurerLookup.set(String(r.insurername).trim().toUpperCase(), id);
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
                    address
                });

                const existingPol = await client.query(
                    `SELECT policy_id FROM InsurancePolicy WHERE LOWER(TRIM(PolicyNumber)) = LOWER(TRIM($1)) LIMIT 1;`,
                    [policyNumber]
                );

                if (existingPol.rowCount > 0) {
                    const existPolicyId = String(existingPol.rows[0].policy_id).trim();
                    await client.query(
                        `UPDATE InsurancePolicy
                         SET insurer_id = $1,
                             customer_id = $2,
                             InsurerPolicyNumber = $3,
                             StartDate = $4::date,
                             EndDate = $5::date,
                             PolicyStatus = $6,
                             LastSyncedAt = CURRENT_TIMESTAMP
                         WHERE policy_id = $7;`,
                        [insurerId, customerId, insurerPolicyNumber, startDate, endDate, policyStatus, existPolicyId]
                    );
                    updatedCount += 1;
                } else {
                    const newPolicyId = await generateNextCode(client, 'InsurancePolicy', 'policy_id', 'POL');
                    await client.query(
                        `INSERT INTO InsurancePolicy (
                            policy_id, insurer_id, customer_id, PolicyNumber, InsurerPolicyNumber,
                            StartDate, EndDate, PolicyStatus, CreatedAt, LastSyncedAt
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
        { header: 'Địa chỉ', key: 'Address', width: 34 }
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
            Address: '15 Nguyễn Huệ, Quận 1, TP.HCM'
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
    importProvidersFromBuffer,
    exportProviders,
    generateProviderTemplate,
    listInsurers,
    createInsurer,
    updateInsurer,
    listPolicies,
    getPolicyById,
    createPolicy,
    updatePolicy,
    importPoliciesFromBuffer,
    exportPolicies,
    generatePolicyTemplate
};
