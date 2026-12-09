/**
 * @file backupService.js
 * @description Dịch vụ Sao lưu & Khôi phục toàn bộ dữ liệu PostgreSQL (17 bảng) và tệp chứng từ (uploads/).
 *              Đóng gói nén Gzip (.json.gz) kèm kiểm tra toàn vẹn SHA-256, tự động tạo bản dự phòng
 *              (PRE_RESTORE) và khôi phục trong 1 PostgreSQL Transaction an toàn.
 * @project Hệ thống trung gian bồi thường bảo hiểm (Keigo Portal)
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { promisify } = require('util');

const db = require('../config/database');
const storageService = require('./storageService');

const gzipAsync = promisify(zlib.gzip);
const gunzipAsync = promisify(zlib.gunzip);

const BACKUP_FORMAT_VERSION = '1.0';

// Thứ tự 17 bảng theo phân cấp khóa ngoại (Bậc 1 -> Bậc 2 -> Bậc 3) để sao lưu & khôi phục không lỗi FK
const BACKUP_TABLE_ORDER = [
    'KhachHang',
    'VaiTro',
    'NhanVien',
    'TaiKhoan',
    'PhienDangNhap',
    'CoSoYTe',
    'NhaBaoHiem',
    'HopDongBaoHiem',
    'YeuCauBoiThuong',
    'HoSoYTe',
    'ChungTuBoiThuong',
    'ChiPhiBoiThuong',
    'LichSuBoiThuong',
    'LuotGuiBoiThuong',
    'PhanHoiNhaBaoHiem',
    'YeuCauBoSungThongTin',
    'NhatKyTichHop'
];

// Danh sách bảng có cột BIGINT GENERATED ALWAYS AS IDENTITY cần OVERRIDING SYSTEM VALUE và đồng bộ sequence
const IDENTITY_COLUMNS = {
    LuotGuiBoiThuong: 'MaLuotGui',
    PhanHoiNhaBaoHiem: 'MaPhanHoi',
    YeuCauBoSungThongTin: 'MaYCBS',
    NhatKyTichHop: 'MaNhatKy'
};

/**
 * Tạo đối tượng lỗi HTTP có statusCode chuẩn
 * @param {string} message Thông báo lỗi
 * @param {number} [statusCode=400] Mã trạng thái HTTP
 * @returns {Error}
 */
function createHttpError(message, statusCode = 400) {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
}

/**
 * Lấy đường dẫn tuyệt đối tới thư mục lưu trữ bản sao lưu
 * @returns {string}
 */
function getBackupDir() {
    try {
        const configured = process.env.BACKUP_DIR;
        if (configured && configured.trim()) {
            return path.resolve(process.cwd(), configured.trim());
        }
        return path.resolve(__dirname, '../../backups');
    } catch (error) {
        console.error('[BackupService] Lỗi xác định thư mục backups:', error.message);
        throw error;
    }
}

/**
 * Đảm bảo thư mục backups tồn tại trên đĩa
 * @returns {Promise<string>}
 */
async function ensureBackupDir() {
    try {
        const dir = getBackupDir();
        await fs.promises.mkdir(dir, { recursive: true });
        return dir;
    } catch (error) {
        console.error('[BackupService] Không thể khởi tạo thư mục backups:', error.message);
        throw error;
    }
}

/**
 * Kiểm tra đường dẫn tệp sao lưu nằm an toàn trong thư mục BACKUP_DIR (chống Path Traversal)
 * @param {string} filename Tên tệp sao lưu
 * @returns {string} Đường dẫn tuyệt đối hợp lệ
 */
function resolveSafeBackupPath(filename) {
    try {
        const base = path.basename(String(filename || ''));
        if (!base || base !== filename || !/^[a-zA-Z0-9._-]+$/.test(base)) {
            throw createHttpError('Tên tệp sao lưu không hợp lệ.', 400);
        }
        const dir = getBackupDir();
        const resolved = path.resolve(dir, base);
        const rel = path.relative(dir, resolved);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
            throw createHttpError('Đường dẫn tệp sao lưu vượt ngoài phạm vi cho phép.', 400);
        }
        return resolved;
    } catch (error) {
        console.error('[BackupService] Lỗi kiểm tra đường dẫn tệp sao lưu:', error.message);
        throw error;
    }
}

/**
 * Đọc danh sách metadata các bản sao lưu từ backups/manifest.json
 * @returns {Promise<Array<Object>>}
 */
async function readManifest() {
    try {
        const dir = await ensureBackupDir();
        const manifestPath = path.join(dir, 'manifest.json');
        try {
            const raw = await fs.promises.readFile(manifestPath, 'utf8');
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (readErr) {
            if (readErr.code === 'ENOENT') return [];
            throw readErr;
        }
    } catch (error) {
        console.error('[BackupService] Lỗi đọc manifest.json:', error.message);
        throw error;
    }
}

/**
 * Ghi danh sách metadata bản sao lưu xuống backups/manifest.json
 * @param {Array<Object>} entries Danh sách bản ghi sao lưu
 * @returns {Promise<void>}
 */
async function writeManifest(entries) {
    try {
        const dir = await ensureBackupDir();
        const manifestPath = path.join(dir, 'manifest.json');
        await fs.promises.writeFile(manifestPath, JSON.stringify(entries, null, 2), 'utf8');
    } catch (error) {
        console.error('[BackupService] Lỗi ghi manifest.json:', error.message);
        throw error;
    }
}

/**
 * Đọc đệ quy toàn bộ tệp trong thư mục uploads/ để đưa vào gói sao lưu
 * shortcut: giữ buffer trong RAM (< 100MB), nâng cấp sang luồng stream/tar khi uploads/ vượt vài trăm MB
 * @returns {Promise<Array<{ relativeKey: string, contentBase64: string, sizeBytes: number }>>}
 */
async function collectUploadFiles() {
    try {
        const uploadRoot = storageService.getUploadRoot();
        const collected = [];

        async function walk(currentDir) {
            let entries;
            try {
                entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
            } catch (err) {
                if (err.code === 'ENOENT') return;
                throw err;
            }

            for (const entry of entries) {
                if (entry.name.startsWith('.')) continue;
                const fullPath = path.join(currentDir, entry.name);
                if (entry.isDirectory()) {
                    await walk(fullPath);
                } else if (entry.isFile()) {
                    const buf = await fs.promises.readFile(fullPath);
                    const relativeKey = path.relative(uploadRoot, fullPath).replace(/\\/g, '/');
                    collected.push({
                        relativeKey,
                        contentBase64: buf.toString('base64'),
                        sizeBytes: buf.length
                    });
                }
            }
        }

        await walk(uploadRoot);
        return collected;
    } catch (error) {
        console.error('[BackupService] Lỗi thu thập tệp chứng từ uploads/:', error.message);
        throw error;
    }
}

/**
 * Tạo bản sao lưu đầy đủ (17 bảng PostgreSQL + tệp uploads/) nén Gzip kèm SHA-256
 * @param {Object} [options={}]
 * @param {string} [options.note=''] Ghi chú của quản trị viên
 * @param {string} [options.source='MANUAL'] Nguồn tạo ('MANUAL' | 'PRE_RESTORE')
 * @param {string} [options.actorName='Hệ thống'] Tên người thực hiện
 * @returns {Promise<Object>} Metadata bản sao lưu vừa tạo
 */
async function createBackup({ note = '', source = 'MANUAL', actorName = 'Hệ thống' } = {}) {
    const client = await db.getClient();
    let inTx = false;
    try {
        await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        inTx = true;

        const tables = {};
        let totalRows = 0;

        for (const tableName of BACKUP_TABLE_ORDER) {
            const res = await client.query(`SELECT * FROM ${tableName}`);
            tables[tableName] = res.rows;
            totalRows += res.rows.length;
        }

        await client.query('COMMIT');
        inTx = false;

        const files = await collectUploadFiles();
        const now = new Date();
        const stamp = now.toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
        const suffix = crypto.randomBytes(2).toString('hex');
        const id = `BKP_${stamp}_${suffix}`;
        const safeSource = String(source || 'MANUAL').toUpperCase() === 'PRE_RESTORE' ? 'PRE_RESTORE' : 'MANUAL';
        const filename = `keigo-backup-${stamp}-${suffix}.json.gz`;

        const payload = {
            formatVersion: BACKUP_FORMAT_VERSION,
            createdAt: now.toISOString(),
            source: safeSource,
            note: String(note || '').trim().slice(0, 255),
            createdBy: String(actorName || 'Hệ thống').trim(),
            tableOrder: BACKUP_TABLE_ORDER,
            tables,
            files
        };

        const gzBuffer = await gzipAsync(Buffer.from(JSON.stringify(payload), 'utf8'));
        const sha256 = crypto.createHash('sha256').update(gzBuffer).digest('hex');

        const dir = await ensureBackupDir();
        const filePath = path.join(dir, filename);
        await fs.promises.writeFile(filePath, gzBuffer);

        const entry = {
            id,
            filename,
            source: safeSource,
            note: payload.note,
            createdAt: payload.createdAt,
            createdBy: payload.createdBy,
            sizeBytes: gzBuffer.length,
            sha256,
            totalRows,
            totalFiles: files.length
        };

        const manifest = await readManifest();
        manifest.unshift(entry);
        await writeManifest(manifest);

        return entry;
    } catch (error) {
        if (inTx) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('[BackupService] Lỗi ROLLBACK phiên đọc sao lưu:', rbErr.message);
            }
        }
        console.error('[BackupService] Lỗi khi tạo bản sao lưu:', error.message);
        throw error;
    } finally {
        client.release();
    }
}

/**
 * Liệt kê danh sách các bản sao lưu hiện có kèm kiểm tra tệp vật lý
 * @returns {Promise<Array<Object>>}
 */
async function listBackups() {
    try {
        const manifest = await readManifest();
        const results = [];

        for (const item of manifest) {
            let exists = false;
            try {
                const filePath = resolveSafeBackupPath(item.filename);
                const stat = await fs.promises.stat(filePath);
                exists = stat.isFile();
            } catch {
                exists = false;
            }
            results.push({ ...item, fileExists: exists });
        }

        return results;
    } catch (error) {
        console.error('[BackupService] Lỗi lấy danh sách bản sao lưu:', error.message);
        throw error;
    }
}

/**
 * Tra cứu thông tin bản sao lưu và đường dẫn tuyệt đối trên đĩa theo mã ID
 * @param {string} backupId Mã bản sao lưu
 * @returns {Promise<{ entry: Object, filePath: string }>}
 */
async function getBackupFileInfo(backupId) {
    try {
        const manifest = await readManifest();
        const entry = manifest.find((item) => item.id === backupId);
        if (!entry) {
            throw createHttpError(`Không tìm thấy bản sao lưu với mã: ${backupId}`, 404);
        }

        const filePath = resolveSafeBackupPath(entry.filename);
        try {
            const stat = await fs.promises.stat(filePath);
            if (!stat.isFile()) {
                throw createHttpError('Tệp sao lưu không tồn tại trên máy chủ.', 404);
            }
        } catch (err) {
            if (err.statusCode) throw err;
            throw createHttpError('Tệp sao lưu không còn tồn tại trên máy chủ.', 404);
        }

        return { entry, filePath };
    } catch (error) {
        console.error('[BackupService] Lỗi tra cứu tệp sao lưu:', error.message);
        throw error;
    }
}

/**
 * Chuẩn hóa giá trị đầu vào trước khi chèn lại vào PostgreSQL (đảm bảo JSONB không bị lỗi array)
 * @param {*} value Giá trị cột từ bản sao lưu
 * @returns {*}
 */
function serializeColumnValue(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value)) {
        return JSON.stringify(value);
    }
    return value;
}

/**
 * Giải nén, kiểm tra cấu trúc và khôi phục toàn bộ DB + uploads/ từ Buffer tệp .json.gz
 * @param {Buffer} gzBuffer Nội dung tệp nén .json.gz
 * @param {Object} [options={}]
 * @param {string} [options.expectedSha256] Mã băm SHA-256 kỳ vọng để xác thực toàn vẹn
 * @param {string} [options.actorName='Quản trị viên'] Người thực hiện khôi phục
 * @returns {Promise<Object>} Kết quả khôi phục kèm thông tin bản dự phòng PRE_RESTORE
 */
async function restoreFromBuffer(gzBuffer, { expectedSha256 = null, actorName = 'Quản trị viên' } = {}) {
    try {
        if (!Buffer.isBuffer(gzBuffer) || gzBuffer.length === 0) {
            throw createHttpError('Tệp sao lưu rỗng hoặc không hợp lệ.', 400);
        }

        const actualSha256 = crypto.createHash('sha256').update(gzBuffer).digest('hex');
        if (expectedSha256 && actualSha256 !== expectedSha256) {
            throw createHttpError(
                'Kiểm tra toàn vẹn SHA-256 thất bại: Tệp sao lưu có thể đã bị hỏng hoặc bị chỉnh sửa.',
                400
            );
        }

        let payload;
        try {
            const rawJson = (await gunzipAsync(gzBuffer)).toString('utf8');
            payload = JSON.parse(rawJson);
        } catch {
            throw createHttpError('Tệp sao lưu không đúng định dạng nén Gzip/JSON của Keigo Portal.', 400);
        }

        if (!payload || payload.formatVersion !== BACKUP_FORMAT_VERSION || typeof payload.tables !== 'object') {
            throw createHttpError('Cấu trúc gói sao lưu không hợp lệ hoặc sai phiên bản.', 400);
        }

        // Luôn tạo bản dự phòng tự động trước khi ghi đè dữ liệu hiện tại
        const safetySnapshot = await createBackup({
            source: 'PRE_RESTORE',
            note: `Dự phòng tự động trước khi khôi phục (${payload.createdAt || 'tệp tải lên'})`,
            actorName
        });

        // Thực thi khôi phục PostgreSQL trong 1 Transaction duy nhất
        const client = await db.getClient();
        let restoredRows = 0;
        try {
            await client.query('BEGIN');

            // Xóa dữ liệu theo thứ tự ngược khóa ngoại
            for (let i = BACKUP_TABLE_ORDER.length - 1; i >= 0; i -= 1) {
                await client.query(`DELETE FROM ${BACKUP_TABLE_ORDER[i]}`);
            }

            // Chèn lại dữ liệu theo thứ tự xuôi khóa ngoại
            for (const tableName of BACKUP_TABLE_ORDER) {
                const rows = Array.isArray(payload.tables[tableName]) ? payload.tables[tableName] : [];
                const hasIdentity = Boolean(IDENTITY_COLUMNS[tableName]);

                for (const row of rows) {
                    const cols = Object.keys(row);
                    if (cols.length === 0) continue;
                    // Chỉ chấp nhận tên cột hợp lệ để tránh SQL injection từ tệp upload
                    if (cols.some((c) => !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c))) {
                        throw createHttpError(`Tên cột không hợp lệ trong bảng ${tableName}.`, 400);
                    }

                    const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
                    const overrideClause = hasIdentity ? 'OVERRIDING SYSTEM VALUE ' : '';
                    const sql = `INSERT INTO ${tableName} (${cols.join(', ')}) ${overrideClause}VALUES (${placeholders})`;
                    const values = cols.map((c) => serializeColumnValue(row[c]));
                    await client.query(sql, values);
                    restoredRows += 1;
                }
            }

            // Đồng bộ lại sequence cho 4 bảng dùng GENERATED ALWAYS AS IDENTITY
            for (const [tableName, idCol] of Object.entries(IDENTITY_COLUMNS)) {
                await client.query(
                    `SELECT setval(
                        pg_get_serial_sequence($1, $2),
                        COALESCE((SELECT MAX(${idCol}) FROM ${tableName}), 1),
                        (SELECT COUNT(*) > 0 FROM ${tableName})
                    )`,
                    [tableName.toLowerCase(), idCol.toLowerCase()]
                );
            }

            await client.query('COMMIT');
        } catch (dbError) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('[BackupService] Lỗi ROLLBACK khi khôi phục DB:', rbErr.message);
            }
            throw dbError;
        } finally {
            client.release();
        }

        // Khôi phục tệp chứng từ uploads/ (kiểm tra chống Path Traversal qua storageService)
        let restoredFiles = 0;
        if (Array.isArray(payload.files)) {
            for (const fileItem of payload.files) {
                if (!fileItem || !fileItem.relativeKey || typeof fileItem.contentBase64 !== 'string') continue;
                const fileBuffer = Buffer.from(fileItem.contentBase64, 'base64');
                await storageService.saveFile(fileItem.relativeKey, fileBuffer);
                restoredFiles += 1;
            }
        }

        return {
            restoredRows,
            restoredFiles,
            backupCreatedAt: payload.createdAt || null,
            safetySnapshotId: safetySnapshot.id
        };
    } catch (error) {
        console.error('[BackupService] Lỗi khi khôi phục dữ liệu:', error.message);
        throw error;
    }
}

/**
 * Khôi phục dữ liệu từ một bản sao lưu đã có trên máy chủ theo mã ID
 * @param {string} backupId Mã bản sao lưu
 * @param {Object} [options={}]
 * @returns {Promise<Object>}
 */
async function restoreById(backupId, { actorName = 'Quản trị viên' } = {}) {
    try {
        const { entry, filePath } = await getBackupFileInfo(backupId);
        const gzBuffer = await fs.promises.readFile(filePath);
        return await restoreFromBuffer(gzBuffer, {
            expectedSha256: entry.sha256,
            actorName
        });
    } catch (error) {
        console.error('[BackupService] Lỗi khôi phục theo mã ID:', error.message);
        throw error;
    }
}

/**
 * Xóa bản sao lưu khỏi đĩa và khỏi manifest.json
 * @param {string} backupId Mã bản sao lưu
 * @returns {Promise<{ deletedId: string }>}
 */
async function deleteBackup(backupId) {
    try {
        const manifest = await readManifest();
        const index = manifest.findIndex((item) => item.id === backupId);
        if (index === -1) {
            throw createHttpError(`Không tìm thấy bản sao lưu với mã: ${backupId}`, 404);
        }

        const [removed] = manifest.splice(index, 1);
        try {
            const filePath = resolveSafeBackupPath(removed.filename);
            await fs.promises.unlink(filePath);
        } catch (unlinkErr) {
            if (unlinkErr.code !== 'ENOENT') throw unlinkErr;
        }

        await writeManifest(manifest);
        return { deletedId: backupId };
    } catch (error) {
        console.error('[BackupService] Lỗi xóa bản sao lưu:', error.message);
        throw error;
    }
}

module.exports = {
    BACKUP_TABLE_ORDER,
    getBackupDir,
    createBackup,
    listBackups,
    getBackupFileInfo,
    restoreFromBuffer,
    restoreById,
    deleteBackup
};
