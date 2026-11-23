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
            SELECT d.document_id, d.claim_id, d.DocumentType, d.UploadedAt, c.ClaimNumber
            FROM ClaimDocument d
            JOIN Claim c ON d.claim_id = c.claim_id
            WHERE d.FileHash = $1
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
                        WHEN TRIM(document_id) ~ '^DOC[0-9]+$'
                        THEN CAST(SUBSTRING(TRIM(document_id) FROM 4) AS INTEGER)
                        ELSE 0
                    END
                ),
                0
            ) AS max_num
            FROM ClaimDocument;
        `);
        const nextNum = parseInt(idResult.rows[0].max_num, 10) + 1;
        const documentId = `DOC${String(nextNum).padStart(3, '0')}`;

        // 5. Ghi thông tin vào bảng ClaimDocument
        const insertSql = `
            INSERT INTO ClaimDocument (
                document_id, claim_id, DocumentType, FilePath, MimeType, 
                FileSize, FileHash, Source, UploadedAt, VerificationStatus
            ) VALUES (
                $1, $2, $3, $4, $5, 
                $6, $7, $8, CURRENT_TIMESTAMP, 'PENDING'
            ) RETURNING *;
        `;
        const values = [
            documentId,
            docData.claimId,
            docData.documentType,
            relativeKey,
            docData.mimeType || 'application/octet-stream',
            fileBuffer.length,
            fileHash,
            docData.source || 'customer'
        ];

        const inserted = await db.query(insertSql, values);

        return {
            success: true,
            document: inserted.rows[0],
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
                document_id, claim_id, DocumentType, FilePath, MimeType,
                FileSize, FileHash, Source, UploadedAt, VerificationStatus
            FROM ClaimDocument
            WHERE TRIM(claim_id) = TRIM($1) AND TRIM(document_id) = TRIM($2)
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

module.exports = {
    calculateSHA256,
    checkDuplicateDocument,
    saveClaimDocument,
    getClaimDocumentContent
};

