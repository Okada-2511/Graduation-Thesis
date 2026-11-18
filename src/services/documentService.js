/**
 * @file documentService.js
 * @description Xử lý tiếp nhận, tính toán mã băm SHA-256 và kiểm tra trùng lặp chứng từ (UC29)
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../config/database');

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
            const isSameClaim = existing.claimid === currentClaimId;
            return {
                isDuplicate: true,
                isSameClaim,
                existingDocumentId: existing.documentid,
                existingClaimNumber: existing.claimnumber,
                message: isSameClaim
                    ? `Tệp này đã được tải lên trước đó cho chính hồ sơ này (Mã tài liệu: ${existing.documentid}).`
                    : `Cảnh báo: Tệp này có nội dung trùng khớp hoàn toàn với chứng từ thuộc hồ sơ ${existing.claimnumber}!`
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

        // 3. Giả lập lưu file vào thư mục lưu trữ cục bộ (hoặc S3 Object Storage)
        const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        const fileName = `${docData.claimId}_${Date.now()}_${path.basename(docData.originalName || 'file')}`;
        const targetPath = path.join(uploadDir, fileName);
        fs.writeFileSync(targetPath, fileBuffer);

        // 4. Sinh mã DocumentID (Dạng CHAR(6) như DOC001, DOC002...)
        const idResult = await db.query(`SELECT COUNT(*) AS total FROM ClaimDocument;`);
        const nextNum = parseInt(idResult.rows[0].total, 10) + 1;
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
            fileName,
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

module.exports = {
    calculateSHA256,
    checkDuplicateDocument,
    saveClaimDocument
};

