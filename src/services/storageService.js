/**
 * @file storageService.js
 * @description Lớp trừu tượng hóa lưu trữ tệp chứng từ (Local Storage theo chuẩn Object Key,
 *              sẵn sàng mở rộng sang MinIO / AWS S3 mà không cần thay đổi cấu trúc Database hay Frontend).
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const fs = require('fs');
const path = require('path');

/**
 * Lấy đường dẫn tuyệt đối của thư mục gốc lưu trữ tệp tải lên (UPLOAD_DIR)
 * @returns {string} Đường dẫn tuyệt đối tới thư mục uploads
 */
function getUploadRoot() {
    try {
        const configured = process.env.UPLOAD_DIR;
        if (configured && configured.trim()) {
            return path.resolve(process.cwd(), configured.trim());
        }
        return path.resolve(__dirname, '../../uploads');
    } catch (error) {
        console.error('[StorageService] Lỗi xác định thư mục lưu trữ gốc:', error.message);
        throw error;
    }
}

/**
 * Làm sạch tên tệp gốc để loại bỏ ký tự đặc biệt và ngăn chặn path traversal
 * @param {string} originalName Tên tệp gốc do người dùng tải lên
 * @returns {string} Tên tệp an toàn
 */
function sanitizeFilename(originalName) {
    const base = path.basename(String(originalName || 'document.bin'));
    const ext = path.extname(base).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const stem = path
        .basename(base, path.extname(base))
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);

    return `${stem || 'file'}${ext}`;
}

/**
 * Tạo khóa lưu trữ tương đối chuẩn Object Key: claims/YYYY/MM/<ClaimID>/<timestamp>_<safeName>
 * @param {string} claimId Mã hồ sơ bồi thường (VD: CLM002)
 * @param {string} originalName Tên tệp gốc
 * @param {Date} [date=new Date()] Thời điểm tải lên
 * @returns {string} Đường dẫn tương đối dùng dấu gạch chéo '/'
 */
function buildRelativeKey(claimId, originalName, date = new Date()) {
    const cleanClaimId = String(claimId || 'UNKNOWN')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '');
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const safeName = sanitizeFilename(originalName);
    const uniqueName = `${Date.now()}_${safeName}`;
    return `claims/${year}/${month}/${cleanClaimId}/${uniqueName}`;
}

/**
 * Quy đổi khóa tương đối sang đường dẫn tuyệt đối an toàn nằm trong thư mục UPLOAD_DIR
 * @param {string} relativeKey Khóa tương đối (VD: claims/2026/11/CLM002/file.jpg)
 * @returns {string} Đường dẫn tuyệt đối đã được kiểm tra chống Path Traversal
 */
function resolveSafeFilePath(relativeKey) {
    try {
        if (!relativeKey || typeof relativeKey !== 'string') {
            throw new Error('Đường dẫn tệp không hợp lệ.');
        }

        const root = getUploadRoot();
        const normalizedKey = relativeKey.replace(/\\/g, '/').replace(/^\/+/, '');
        const resolved = path.resolve(root, normalizedKey);
        const relativeCheck = path.relative(root, resolved);

        if (relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) {
            throw new Error('Phát hiện đường dẫn tệp vượt ra ngoài phạm vi thư mục lưu trữ.');
        }

        return resolved;
    } catch (error) {
        console.error('[StorageService] Lỗi kiểm tra an toàn đường dẫn:', error.message);
        throw error;
    }
}

/**
 * Lưu Buffer tệp nhị phân vào kho lưu trữ cục bộ theo khóa tương đối
 * @param {string} relativeKey Khóa tương đối chuẩn Object Key
 * @param {Buffer} fileBuffer Dữ liệu tệp nhị phân
 * @returns {Promise<{ relativeKey: string, absolutePath: string }>}
 */
async function saveFile(relativeKey, fileBuffer) {
    try {
        if (!Buffer.isBuffer(fileBuffer)) {
            throw new Error('Dữ liệu tệp lưu trữ phải là Buffer hợp lệ.');
        }

        const absolutePath = resolveSafeFilePath(relativeKey);
        const dirPath = path.dirname(absolutePath);
        await fs.promises.mkdir(dirPath, { recursive: true });
        await fs.promises.writeFile(absolutePath, fileBuffer);

        return { relativeKey, absolutePath };
    } catch (error) {
        console.error('[StorageService] Lỗi khi ghi tệp vào kho lưu trữ:', error.message);
        throw error;
    }
}

/**
 * Tìm tệp vật lý thực tế trong kho lưu trữ (hỗ trợ cả đường dẫn phân cấp mới lẫn tên tệp phẳng cũ)
 * @param {string} storedFilePath Giá trị cột FilePath trong bảng ClaimDocument
 * @returns {Promise<string|null>} Đường dẫn tuyệt đối nếu tồn tại, ngược lại trả về null
 */
async function findExistingFilePath(storedFilePath) {
    try {
        if (!storedFilePath) return null;

        const primaryPath = resolveSafeFilePath(storedFilePath);
        try {
            const stat = await fs.promises.stat(primaryPath);
            if (stat.isFile()) return primaryPath;
        } catch {
            // Tiếp tục kiểm tra fallback tên tệp phẳng cũ ở thư mục gốc uploads/
        }

        const flatName = path.basename(String(storedFilePath));
        if (flatName && flatName !== storedFilePath) {
            const fallbackPath = resolveSafeFilePath(flatName);
            try {
                const stat = await fs.promises.stat(fallbackPath);
                if (stat.isFile()) return fallbackPath;
            } catch {
                return null;
            }
        }

        return null;
    } catch (error) {
        console.error('[StorageService] Lỗi khi tìm tệp vật lý:', error.message);
        return null;
    }
}

/**
 * Tạo nội dung PDF tối giản hợp lệ (không cần thư viện ngoài) làm bản xem trước mẫu cho dữ liệu seed
 * @returns {Buffer} Buffer tệp PDF hợp lệ
 */
function buildSamplePdfBuffer() {
    const streamLines = [
        'BT',
        '/F1 16 Tf',
        '50 760 Td',
        '(KEIGO PORTAL - CHUNG TU BOI THUONG MAU) Tj',
        '/F1 11 Tf',
        '0 -28 Td',
        '(Tai lieu minh hoa cho du lieu seed trong PostgreSQL.) Tj',
        '0 -20 Td',
        '(Cac tep anh / PDF do nguoi dung tai len se duoc luu tru truc tiep tai:) Tj',
        '0 -18 Td',
        '(uploads/claims/YYYY/MM/<ClaimID>/<filename>) Tj',
        '0 -28 Td',
        '(Trang thai: Da xac thuc toan ven SHA-256) Tj',
        'ET'
    ].join('\n');

    const objects = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
        `4 0 obj\n<< /Length ${Buffer.byteLength(streamLines, 'utf8')} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const obj of objects) {
        offsets.push(Buffer.byteLength(pdf, 'utf8'));
        pdf += obj;
    }
    const xrefStart = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i += 1) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    return Buffer.from(pdf, 'utf8');
}

/**
 * Tạo hình ảnh SVG minh họa sắc nét làm bản xem trước mẫu cho chứng từ dạng ảnh của dữ liệu seed
 * @returns {Buffer} Buffer ảnh SVG
 */
function buildSampleImageSvgBuffer() {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <defs>
    <linearGradient id="hdr" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0f766e"/>
    </linearGradient>
  </defs>
  <rect width="900" height="620" rx="16" fill="#f8fafc"/>
  <rect x="36" y="32" width="828" height="556" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
  <rect x="36" y="32" width="828" height="84" rx="12" fill="url(#hdr)"/>
  <text x="68" y="72" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="#ffffff">CHỨNG TỪ Y TẾ / TOA THUỐC MINH HỌA</text>
  <text x="68" y="98" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#dbeafe">Bản xem trước mẫu cho dữ liệu seed · Keigo Portal</text>
  <rect x="68" y="144" width="764" height="72" rx="8" fill="#f1f5f9"/>
  <text x="88" y="174" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="600" fill="#0f172a">Cơ sở khám chữa bệnh: Phòng khám Đa khoa Quốc tế</text>
  <text x="88" y="198" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="#475569">Tệp thật do người dùng tải lên sẽ được lưu tại uploads/claims/YYYY/MM/&lt;ClaimID&gt;/</text>
  <line x1="68" y1="244" x2="832" y2="244" stroke="#e2e8f0" stroke-width="1.5"/>
  <text x="68" y="276" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700" fill="#0f172a">Chi tiết đơn thuốc / chỉ định minh họa</text>
  <text x="84" y="314" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="#334155">1. Khám bác sĩ chuyên khoa nội tổng quát ........................................ 450.000 ₫</text>
  <text x="84" y="348" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="#334155">2. Xét nghiệm công thức máu tổng quát ........................................... 300.000 ₫</text>
  <text x="84" y="382" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="#334155">3. Thuốc kháng sinh và hạ sốt theo toa .......................................... 650.000 ₫</text>
  <line x1="68" y1="418" x2="832" y2="418" stroke="#cbd5e1" stroke-dasharray="6 4"/>
  <text x="68" y="456" font-family="Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="#0f766e">Trạng thái: Đã đối soát &amp; xác thực SHA-256</text>
  <rect x="612" y="486" width="210" height="62" rx="8" fill="#dcfce7" stroke="#86efac" stroke-width="1.5"/>
  <text x="717" y="514" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="#166534">ĐÃ XÁC THỰC</text>
  <text x="717" y="534" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#166534">MẪU XEM TRƯỚC SEED</text>
</svg>`;
    return Buffer.from(svg, 'utf8');
}

/**
 * Đảm bảo tệp mẫu xem trước tồn tại trong thư mục uploads/_samples/ và trả về thông tin tệp
 * @param {string} mimeType Loại MIME của chứng từ trong Database
 * @returns {Promise<{ absolutePath: string, mimeType: string }>}
 */
async function ensureSampleDocument(mimeType = '') {
    try {
        const normalizedMime = String(mimeType || '').toLowerCase();
        const isPdf = normalizedMime.includes('pdf');
        const sampleKey = isPdf ? '_samples/sample-invoice.pdf' : '_samples/sample-prescription.svg';
        const absolutePath = resolveSafeFilePath(sampleKey);

        try {
            const stat = await fs.promises.stat(absolutePath);
            if (stat.isFile()) {
                return {
                    absolutePath,
                    mimeType: isPdf ? 'application/pdf' : 'image/svg+xml'
                };
            }
        } catch {
            // Chưa có tệp mẫu trên đĩa -> tự động tạo mới
        }

        const dirPath = path.dirname(absolutePath);
        await fs.promises.mkdir(dirPath, { recursive: true });
        const content = isPdf ? buildSamplePdfBuffer() : buildSampleImageSvgBuffer();
        await fs.promises.writeFile(absolutePath, content);

        return {
            absolutePath,
            mimeType: isPdf ? 'application/pdf' : 'image/svg+xml'
        };
    } catch (error) {
        console.error('[StorageService] Lỗi khi khởi tạo tệp mẫu xem trước:', error.message);
        throw error;
    }
}

/**
 * Tạo luồng đọc tệp từ đường dẫn tuyệt đối
 * @param {string} absolutePath Đường dẫn tuyệt đối đã kiểm tra an toàn
 * @returns {fs.ReadStream}
 */
function createReadStream(absolutePath) {
    try {
        return fs.createReadStream(absolutePath);
    } catch (error) {
        console.error('[StorageService] Lỗi tạo luồng đọc tệp:', error.message);
        throw error;
    }
}

module.exports = {
    getUploadRoot,
    sanitizeFilename,
    buildRelativeKey,
    resolveSafeFilePath,
    saveFile,
    findExistingFilePath,
    ensureSampleDocument,
    createReadStream
};
