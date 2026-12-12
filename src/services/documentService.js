/**
 * @file documentService.js
 * @description Xử lý tiếp nhận, tính toán mã băm SHA-256 và kiểm tra trùng lặp chứng từ (UC29)
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const crypto = require('crypto');
const path = require('path');
const db = require('../config/database');
const storageService = require('./storageService');

/**
 * Tính toán mã băm SHA-256 từ Buffer dữ liệu file
 * @param {Buffer} fileBuffer Dữ liệu tệp nhị phân
 * @returns {string} Chuỗi băm 64 ký tự hexa SHA-256
 */
function calculateSHA256(fileBuffer) {
    try {
        const hash = crypto.createHash('sha256');
        hash.update(fileBuffer);
        return hash.digest('hex');
    } catch (error) {
        console.error('Lỗi khi tính toán mã băm SHA-256:', error.message);
        throw error;
    }
}

/**
 * Kiểm tra xem tệp có bị trùng lặp mã băm trong hệ thống hay không
 * @param {string} fileHash Mã băm SHA-256 của file
 * @param {string} currentClaimId Mã hồ sơ hiện tại (tùy chọn)
 * @returns {Promise<Object>} Thông tin trùng lặp nếu tìm thấy
 */
async function checkDuplicateDocument(fileHash, currentClaimId = null) {
    try {
        const sql = `
            SELECT d.MaChungTu AS document_id, d.MaYCBT AS claim_id, d.LoaiChungTu AS DocumentType,
                   d.ThoiGianTaiLen AS UploadedAt, c.SoYCBT AS ClaimNumber
            FROM ChungTuBoiThuong d
            JOIN YeuCauBoiThuong c ON d.MaYCBT = c.MaYCBT
            WHERE d.MaBamTep = $1
            LIMIT 1;
        `;
        const result = await db.query(sql, [fileHash]);

        if (result.rows.length > 0) {
            const existing = result.rows[0];
            const existingClaimId = String(existing.claim_id || existing.claimid || '').trim();
            const existingDocId = String(existing.document_id || existing.documentid || '').trim();
            const existingClaimNum = existing.claimnumber || existing.ClaimNumber || existingClaimId;
            const isSameClaim = existingClaimId === String(currentClaimId || '').trim();
            return {
                isDuplicate: true,
                isSameClaim,
                existingDocumentId: existingDocId,
                existingClaimNumber: existingClaimNum,
                message: isSameClaim
                    ? `Tệp này đã được tải lên trước đó cho chính hồ sơ này (Mã tài liệu: ${existingDocId}).`
                    : `Cảnh báo: Tệp này có nội dung trùng khớp hoàn toàn với chứng từ thuộc hồ sơ ${existingClaimNum}!`
            };
        }

        return { isDuplicate: false };
    } catch (error) {
        console.error('Lỗi khi kiểm tra trùng lặp chứng từ trong database:', error.message);
        throw error;
    }
}

/**
 * Tiếp nhận và lưu trữ thông tin chứng từ vào bảng ClaimDocument
 * @param {Object} docData Thông tin chứng từ cần lưu
 * @param {Buffer} fileBuffer Dữ liệu tệp
 * @returns {Promise<Object>} Bản ghi chứng từ đã được tạo
 */
async function saveClaimDocument(docData, fileBuffer) {
    try {
        if (!fileBuffer || !Buffer.isBuffer(fileBuffer)) {
            throw new Error('Dữ liệu tệp không hợp lệ.');
        }

        // 1. Tính toán mã băm SHA-256 của tệp
        const fileHash = calculateSHA256(fileBuffer);

        // 2. Kiểm tra phát hiện trùng lặp
        const duplicateCheck = await checkDuplicateDocument(fileHash, docData.claimId);
        if (duplicateCheck.isDuplicate && duplicateCheck.isSameClaim) {
            throw new Error(duplicateCheck.message);
        }

        // 3. Lưu tệp vào kho lưu trữ phân cấp theo chuẩn Object Key (claims/YYYY/MM/<ClaimID>/<timestamp>_<filename>)
        const relativeKey = storageService.buildRelativeKey(docData.claimId, docData.originalName || 'file');
        await storageService.saveFile(relativeKey, fileBuffer);

        // 4. Sinh mã DocumentID an toàn (Dạng CHAR(6) như DOC001, DOC002...)
        const idResult = await db.query(`
            SELECT COALESCE(
                MAX(
                    CASE
                        WHEN TRIM(MaChungTu) ~ '^DOC[0-9]+$'
                        THEN CAST(SUBSTRING(TRIM(MaChungTu) FROM 4) AS INTEGER)
                        ELSE 0
                    END
                ),
                0
            ) AS max_num
            FROM ChungTuBoiThuong;
        `);
        const nextNum = parseInt(idResult.rows[0].max_num, 10) + 1;
        const documentId = `DOC${String(nextNum).padStart(3, '0')}`;

        // 5. Ghi thông tin vào bảng ChungTuBoiThuong
        const insertSql = `
            INSERT INTO ChungTuBoiThuong (
                MaChungTu, MaYCBT, LoaiChungTu, DuongDanTep, DinhDangTep,
                KichThuocTep, MaBamTep, NguonTaiLen, ThoiGianTaiLen, TrangThaiXacMinh
            ) VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, CURRENT_TIMESTAMP, 'PENDING'
            ) RETURNING
                MaChungTu AS document_id,
                MaYCBT AS claim_id,
                LoaiChungTu AS documenttype,
                DuongDanTep AS filepath,
                DinhDangTep AS mimetype,
                KichThuocTep AS filesize,
                MaBamTep AS filehash,
                NguonTaiLen AS source,
                ThoiGianTaiLen AS uploadedat,
                TrangThaiXacMinh AS verificationstatus;
        `;
        const resolvedDocType = String(docData.documentType || 'OTHER').trim().slice(0, 50) || 'OTHER';
        const values = [
            documentId,
            docData.claimId,
            resolvedDocType,
            relativeKey,
            docData.mimeType || 'application/octet-stream',
            fileBuffer.length,
            fileHash,
            docData.source || 'customer'
        ];

        const inserted = await db.query(insertSql, values);
        const row = inserted.rows[0];

        return {
            success: true,
            document: {
                DocumentID: String(row.document_id || documentId).trim(),
                ClaimID: String(row.claim_id || docData.claimId).trim(),
                DocumentType: row.documenttype,
                FilePath: row.filepath,
                MimeType: row.mimetype,
                FileSize: row.filesize,
                FileHash: row.filehash,
                Source: row.source,
                UploadedAt: row.uploadedat,
                VerificationStatus: row.verificationstatus
            },
            warning: duplicateCheck.isDuplicate ? duplicateCheck.message : null
        };

    } catch (error) {
        console.error('Lỗi khi tiếp nhận và lưu trữ chứng từ bồi thường:', error.message);
        throw error;
    }
}

/**
 * Tra cứu chứng từ theo mã hồ sơ & mã chứng từ và định vị tệp vật lý an toàn để xem/tải
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {string} documentId Mã chứng từ
 * @returns {Promise<Object|null>} Thông tin chứng từ kèm đường dẫn tuyệt đối trên kho lưu trữ
 */
async function getClaimDocumentContent(claimId, documentId) {
    try {
        const sql = `
            SELECT
                MaChungTu AS document_id, MaYCBT AS claim_id, LoaiChungTu AS DocumentType,
                DuongDanTep AS FilePath, DinhDangTep AS MimeType, KichThuocTep AS FileSize,
                MaBamTep AS FileHash, NguonTaiLen AS Source, ThoiGianTaiLen AS UploadedAt,
                TrangThaiXacMinh AS VerificationStatus
            FROM ChungTuBoiThuong
            WHERE TRIM(MaYCBT) = TRIM($1) AND TRIM(MaChungTu) = TRIM($2)
            LIMIT 1;
        `;
        const result = await db.query(sql, [claimId, documentId]);

        if (result.rows.length === 0) {
            return null;
        }

        const doc = result.rows[0];
        const storedPath = doc.filepath || doc.FilePath || '';
        const storedMime = doc.mimetype || doc.MimeType || 'application/octet-stream';
        const displayFileName = path.basename(String(storedPath || `${documentId}.bin`));

        // Tìm tệp thật trong thư mục uploads/
        const realAbsolutePath = await storageService.findExistingFilePath(storedPath);
        if (realAbsolutePath) {
            return {
                document: doc,
                absolutePath: realAbsolutePath,
                mimeType: storedMime,
                fileName: displayFileName,
                isSample: false
            };
        }

        // Fallback bản xem trước mẫu cho các bản ghi dữ liệu seed chưa có tệp vật lý
        const sample = await storageService.ensureSampleDocument(storedMime);
        return {
            document: doc,
            absolutePath: sample.absolutePath,
            mimeType: sample.mimeType,
            fileName: displayFileName,
            isSample: true
        };
    } catch (error) {
        console.error('Lỗi khi truy xuất nội dung chứng từ bồi thường:', error.message);
        throw error;
    }
}

/**
 * Cập nhật trạng thái xác thực chứng từ đính kèm (VERIFIED / REJECTED / PENDING) bởi nhân viên thẩm định
 * Đồng thời ghi nhật ký truy vết (Audit Log) vào bảng ClaimHistory
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {string} documentId Mã chứng từ cần xác thực
 * @param {Object} [options={}] Tùy chọn ({ status, employeeId, note })
 * @returns {Promise<Object>} Thông tin chứng từ sau khi cập nhật
 */
async function verifyClaimDocument(claimId, documentId, options = {}) {
    const rawStatus = String(options.status || 'VERIFIED').trim().toUpperCase();
    const allowedStatuses = new Set(['VERIFIED', 'REJECTED', 'PENDING']);
    if (!allowedStatuses.has(rawStatus)) {
        const err = new Error(`Trạng thái xác thực không hợp lệ: ${rawStatus}. Chỉ chấp nhận VERIFIED, REJECTED hoặc PENDING.`);
        err.statusCode = 400;
        throw err;
    }

    const inputEmployeeId = String(options.employeeId || '').trim();
    const note = String(options.note || '').trim();

    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        // 1. Kiểm tra tồn tại chứng từ thuộc đúng hồ sơ
        const docRes = await client.query(
            `SELECT
                d.MaChungTu AS document_id, d.MaYCBT AS claim_id, d.LoaiChungTu AS documenttype,
                c.TrangThaiYCBT AS claimstatus
             FROM ChungTuBoiThuong d
             JOIN YeuCauBoiThuong c ON d.MaYCBT = c.MaYCBT
             WHERE TRIM(d.MaYCBT) = TRIM($1) AND TRIM(d.MaChungTu) = TRIM($2)
             FOR UPDATE OF d;`,
            [claimId, documentId]
        );

        if (docRes.rows.length === 0) {
            const notFoundErr = new Error(`Không tìm thấy chứng từ ${documentId} thuộc hồ sơ ${claimId}.`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        const docRow = docRes.rows[0];
        const currentClaimStatus = docRow.claimstatus || 'Received';
        const docType = docRow.documenttype || 'OTHER';
        const docIdTrimmed = String(docRow.document_id || documentId).trim();
        const claimIdTrimmed = String(docRow.claim_id || claimId).trim();

        // 2. Xác thực mã nhân viên tồn tại trong bảng NhanVien (đảm bảo toàn vẹn khóa ngoại NguoiXacMinh)
        let verifiedById = null;
        let verifiedByName = null;
        if (rawStatus !== 'PENDING' && inputEmployeeId) {
            const empRes = await client.query(
                `SELECT MaNV AS employee_id, TenNV AS FullName FROM NhanVien WHERE TRIM(MaNV) = TRIM($1) LIMIT 1;`,
                [inputEmployeeId]
            );
            if (empRes.rows.length > 0) {
                verifiedById = String(empRes.rows[0].employee_id).trim();
                verifiedByName = empRes.rows[0].fullname || null;
            }
        }

        // 3. Cập nhật bảng ChungTuBoiThuong
        let updatedRes;
        if (rawStatus === 'PENDING') {
            updatedRes = await client.query(
                `UPDATE ChungTuBoiThuong
                 SET TrangThaiXacMinh = 'PENDING',
                     NguoiXacMinh = NULL,
                     ThoiGianXacMinh = NULL
                 WHERE TRIM(MaYCBT) = TRIM($1) AND TRIM(MaChungTu) = TRIM($2)
                 RETURNING MaChungTu AS document_id, MaYCBT AS claim_id, LoaiChungTu AS documenttype,
                           TrangThaiXacMinh AS verificationstatus, NguoiXacMinh AS verifiedby,
                           ThoiGianXacMinh AS verifiedat;`,
                [claimIdTrimmed, docIdTrimmed]
            );
        } else {
            updatedRes = await client.query(
                `UPDATE ChungTuBoiThuong
                 SET TrangThaiXacMinh = $1,
                     NguoiXacMinh = $2,
                     ThoiGianXacMinh = CURRENT_TIMESTAMP
                 WHERE TRIM(MaYCBT) = TRIM($3) AND TRIM(MaChungTu) = TRIM($4)
                 RETURNING MaChungTu AS document_id, MaYCBT AS claim_id, LoaiChungTu AS documenttype,
                           TrangThaiXacMinh AS verificationstatus, NguoiXacMinh AS verifiedby,
                           ThoiGianXacMinh AS verifiedat;`,
                [rawStatus, verifiedById, claimIdTrimmed, docIdTrimmed]
            );
        }

        // 4. Ghi nhật ký truy vết (Audit Log) vào bảng LichSuBoiThuong
        const hisMaxRes = await client.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
             FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
        );
        const nextHisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
        const actionLabel =
            rawStatus === 'VERIFIED'
                ? 'Xác thực hợp lệ'
                : rawStatus === 'REJECTED'
                  ? 'Từ chối (không hợp lệ)'
                  : 'Đặt lại chờ xác minh';
        const historyNote = note
            ? `${actionLabel} chứng từ ${docIdTrimmed} (${docType}): ${note}`
            : `${actionLabel} chứng từ ${docIdTrimmed} (${docType})`;

        await client.query(
            `INSERT INTO LichSuBoiThuong (
                MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
            ) VALUES ($1, $2, 'Employee', $3, $4, $4, $5, CURRENT_TIMESTAMP);`,
            [nextHisId, claimIdTrimmed, verifiedById || inputEmployeeId || 'System', currentClaimStatus, historyNote.slice(0, 255)]
        );

        await client.query('COMMIT');

        const updatedDoc = updatedRes.rows[0];
        return {
            DocumentID: String(updatedDoc.document_id || docIdTrimmed).trim(),
            ClaimID: String(updatedDoc.claim_id || claimIdTrimmed).trim(),
            DocumentType: updatedDoc.documenttype,
            VerificationStatus: updatedDoc.verificationstatus,
            VerifiedBy: updatedDoc.verifiedby ? String(updatedDoc.verifiedby).trim() : null,
            VerifiedByName: verifiedByName,
            VerifiedAt: updatedDoc.verifiedat,
            message:
                rawStatus === 'VERIFIED'
                    ? `Đã xác thực chứng từ ${docIdTrimmed} thành công.`
                    : rawStatus === 'REJECTED'
                      ? `Đã đánh dấu chứng từ ${docIdTrimmed} không hợp lệ.`
                      : `Đã đặt lại chứng từ ${docIdTrimmed} về trạng thái chờ xác minh.`
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch xác thực chứng từ:', rbErr.message);
            }
        }
        console.error('Lỗi khi cập nhật trạng thái xác thực chứng từ:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
    }
}

/**
 * Xác thực đồng loạt toàn bộ chứng từ đang chờ xác minh (PENDING) của một hồ sơ bồi thường
 * @param {string} claimId Mã hồ sơ bồi thường
 * @param {string} [employeeId] Mã nhân viên thực hiện xác thực
 * @returns {Promise<Object>} Kết quả số lượng chứng từ đã xác thực
 */
async function verifyAllPendingDocuments(claimId, employeeId = '') {
    const inputEmployeeId = String(employeeId || '').trim();
    let client = null;
    try {
        client = await db.getClient();
        await client.query('BEGIN');

        const claimRes = await client.query(
            `SELECT MaYCBT AS claim_id, TrangThaiYCBT AS ClaimStatus FROM YeuCauBoiThuong WHERE TRIM(MaYCBT) = TRIM($1) LIMIT 1;`,
            [claimId]
        );
        if (claimRes.rows.length === 0) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với mã ${claimId}.`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }
        const claimIdTrimmed = String(claimRes.rows[0].claim_id).trim();
        const currentClaimStatus = claimRes.rows[0].claimstatus || 'Received';

        let verifiedById = null;
        if (inputEmployeeId) {
            const empRes = await client.query(
                `SELECT MaNV AS employee_id FROM NhanVien WHERE TRIM(MaNV) = TRIM($1) LIMIT 1;`,
                [inputEmployeeId]
            );
            if (empRes.rows.length > 0) {
                verifiedById = String(empRes.rows[0].employee_id).trim();
            }
        }

        const updatedRes = await client.query(
            `UPDATE ChungTuBoiThuong
             SET TrangThaiXacMinh = 'VERIFIED',
                 NguoiXacMinh = $1,
                 ThoiGianXacMinh = CURRENT_TIMESTAMP
             WHERE TRIM(MaYCBT) = TRIM($2)
               AND UPPER(TrangThaiXacMinh) = 'PENDING'
             RETURNING MaChungTu AS document_id;`,
            [verifiedById, claimIdTrimmed]
        );

        const documentIds = updatedRes.rows.map((r) => String(r.document_id).trim());

        if (documentIds.length > 0) {
            const hisMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
                 FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
            );
            const nextHisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
            const historyNote = `Xác thực đồng loạt ${documentIds.length} chứng từ (${documentIds.join(', ')}) đạt yêu cầu hợp lệ`;

            await client.query(
                `INSERT INTO LichSuBoiThuong (
                    MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
                ) VALUES ($1, $2, 'Employee', $3, $4, $4, $5, CURRENT_TIMESTAMP);`,
                [nextHisId, claimIdTrimmed, verifiedById || inputEmployeeId || 'System', currentClaimStatus, historyNote.slice(0, 255)]
            );
        }

        await client.query('COMMIT');

        return {
            claimId: claimIdTrimmed,
            updatedCount: documentIds.length,
            documentIds,
            message:
                documentIds.length > 0
                    ? `Đã xác thực thành công ${documentIds.length} chứng từ đang chờ xác minh.`
                    : 'Không có chứng từ nào đang ở trạng thái chờ xác minh.'
        };
    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch xác thực đồng loạt chứng từ:', rbErr.message);
            }
        }
        console.error('Lỗi khi xác thực đồng loạt chứng từ:', error.message);
        throw error;
    } finally {
        if (client) {
            client.release();
        }
    }
}

module.exports = {
    calculateSHA256,
    checkDuplicateDocument,
    saveClaimDocument,
    getClaimDocumentContent,
    verifyClaimDocument,
    verifyAllPendingDocuments
};

