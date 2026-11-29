/**
 * @file tabularFileService.js
 * @description Tiện ích đọc/ghi tệp dữ liệu dạng bảng (Excel .xlsx qua ExcelJS và CSV UTF-8 có BOM)
 *              phục vụ Import/Export danh sách và tạo Tệp mẫu (Template) cho Portal.
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const ExcelJS = require('exceljs');

/**
 * Chuẩn hóa chuỗi tiêu đề cột để so khớp linh hoạt (không phân biệt hoa thường, bỏ dấu tiếng Việt & ký tự đặc biệt)
 * @param {string} rawHeader Tên cột gốc
 * @returns {string}
 */
function normalizeHeaderKey(rawHeader) {
    try {
        return String(rawHeader || '')
            .replace(/^\uFEFF/, '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '');
    } catch (error) {
        console.warn('Cảnh báo khi chuẩn hóa tiêu đề cột:', error.message);
        return String(rawHeader || '').trim().toLowerCase();
    }
}

/**
 * Chuyển đổi giá trị ô ExcelJS sang chuỗi/số gọn gàng
 * @param {*} rawValue Giá trị ô từ ExcelJS
 * @returns {string}
 */
function stringifyCellValue(rawValue) {
    if (rawValue === null || rawValue === undefined) return '';
    if (rawValue instanceof Date) {
        if (Number.isNaN(rawValue.getTime())) return '';
        const y = rawValue.getFullYear();
        const m = String(rawValue.getMonth() + 1).padStart(2, '0');
        const d = String(rawValue.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    if (typeof rawValue === 'object') {
        if (rawValue.text !== undefined) return String(rawValue.text).trim();
        if (rawValue.result !== undefined) return stringifyCellValue(rawValue.result);
        if (Array.isArray(rawValue.richText)) {
            return rawValue.richText.map((rt) => rt.text || '').join('').trim();
        }
        return String(rawValue).trim();
    }
    return String(rawValue).trim();
}

/**
 * Phân tích nội dung chuỗi CSV (hỗ trợ cả dấu phẩy `,` và dấu chấm phẩy `;` của Excel vùng Việt Nam)
 * @param {string} csvText Nội dung văn bản CSV
 * @returns {Array<{ rowNumber: number, values: Object }>}
 */
function parseCsvText(csvText) {
    try {
        const cleanText = String(csvText || '').replace(/^\uFEFF/, '');
        if (!cleanText.trim()) return [];

        // Tự động nhận diện dấu phân cách ở dòng tiêu đề đầu tiên
        const firstLine = cleanText.split(/\r?\n/)[0] || '';
        const commaCount = (firstLine.match(/,/g) || []).length;
        const semiCount = (firstLine.match(/;/g) || []).length;
        const delimiter = semiCount > commaCount ? ';' : ',';

        // Parser RFC 4180 hỗ trợ chuỗi có dấu ngoặc kép và xuống dòng bên trong
        const matrix = [];
        let currentRow = [];
        let currentField = '';
        let inQuotes = false;

        for (let i = 0; i < cleanText.length; i += 1) {
            const ch = cleanText[i];
            const next = cleanText[i + 1];

            if (inQuotes) {
                if (ch === '"' && next === '"') {
                    currentField += '"';
                    i += 1;
                } else if (ch === '"') {
                    inQuotes = false;
                } else {
                    currentField += ch;
                }
            } else if (ch === '"') {
                inQuotes = true;
            } else if (ch === delimiter) {
                currentRow.push(currentField.trim());
                currentField = '';
            } else if (ch === '\r' && next === '\n') {
                currentRow.push(currentField.trim());
                matrix.push(currentRow);
                currentRow = [];
                currentField = '';
                i += 1;
            } else if (ch === '\n' || ch === '\r') {
                currentRow.push(currentField.trim());
                matrix.push(currentRow);
                currentRow = [];
                currentField = '';
            } else {
                currentField += ch;
            }
        }

        if (currentField.length > 0 || currentRow.length > 0) {
            currentRow.push(currentField.trim());
            matrix.push(currentRow);
        }

        if (matrix.length < 2) return [];

        const headers = matrix[0].map((h) => normalizeHeaderKey(h));
        const rows = [];

        for (let r = 1; r < matrix.length; r += 1) {
            const cells = matrix[r];
            const hasAnyValue = cells.some((v) => String(v || '').trim() !== '');
            if (!hasAnyValue) continue;

            const values = {};
            for (let c = 0; c < headers.length; c += 1) {
                const key = headers[c];
                if (!key) continue;
                values[key] = cells[c] !== undefined ? String(cells[c]).trim() : '';
            }
            rows.push({ rowNumber: r + 1, values });
        }

        return rows;
    } catch (error) {
        console.error('Lỗi khi phân tích nội dung CSV:', error.message);
        throw error;
    }
}

/**
 * Đọc Buffer tệp Excel (.xlsx) hoặc CSV (.csv) thành danh sách bản ghi chuẩn hóa kèm số dòng gốc
 * @param {Buffer} buffer Dữ liệu nhị phân của tệp tải lên
 * @param {string} [originalName=''] Tên tệp gốc
 * @param {string} [mimeType=''] Kiểu MIME
 * @returns {Promise<Array<{ rowNumber: number, values: Object }>>}
 */
async function parseTabularBuffer(buffer, originalName = '', mimeType = '') {
    try {
        if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
            const err = new Error('Tệp tải lên rỗng hoặc không hợp lệ.');
            err.statusCode = 400;
            throw err;
        }

        const lowerName = String(originalName || '').toLowerCase();
        const lowerMime = String(mimeType || '').toLowerCase();
        const isCsv =
            lowerName.endsWith('.csv') ||
            lowerMime.includes('text/csv') ||
            lowerMime.includes('text/plain');

        if (isCsv) {
            return parseCsvText(buffer.toString('utf8'));
        }

        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(buffer);
        const worksheet = workbook.worksheets[0];
        if (!worksheet || worksheet.rowCount < 2) {
            return [];
        }

        const headerRow = worksheet.getRow(1);
        const headers = [];
        headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            headers[colNumber] = normalizeHeaderKey(stringifyCellValue(cell.value));
        });

        const rows = [];
        for (let r = 2; r <= worksheet.rowCount; r += 1) {
            const row = worksheet.getRow(r);
            const values = {};
            let hasAnyValue = false;

            for (let col = 1; col < headers.length; col += 1) {
                const key = headers[col];
                if (!key) continue;
                const val = stringifyCellValue(row.getCell(col).value);
                if (val !== '') hasAnyValue = true;
                values[key] = val;
            }

            if (hasAnyValue) {
                rows.push({ rowNumber: r, values });
            }
        }

        return rows;
    } catch (error) {
        console.error('Lỗi khi đọc tệp bảng Excel/CSV:', error.message);
        if (!error.statusCode) {
            error.statusCode = 400;
            error.message = `Không thể đọc tệp Excel/CSV: ${error.message}`;
        }
        throw error;
    }
}

/**
 * Lấy giá trị đầu tiên tồn tại theo danh sách tên cột tương đương (alias)
 * @param {Object} normalizedValues Bản đồ giá trị đã chuẩn hóa key
 * @param {Array<string>} aliases Danh sách tên cột tương đương
 * @returns {string}
 */
function pickField(normalizedValues, aliases = []) {
    if (!normalizedValues || typeof normalizedValues !== 'object') return '';
    for (const alias of aliases) {
        const key = normalizeHeaderKey(alias);
        if (normalizedValues[key] !== undefined && normalizedValues[key] !== null) {
            const val = String(normalizedValues[key]).trim();
            if (val !== '') return val;
        }
    }
    return '';
}

/**
 * Thoát ký tự đặc biệt cho một ô CSV chuẩn RFC 4180
 * @param {*} value Giá trị ô
 * @returns {string}
 */
function escapeCsvCell(value) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (/[",\r\n;]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

/**
 * Tạo Buffer tệp xuất dữ liệu (.xlsx hoặc .csv UTF-8 có BOM)
 * @param {Object} options
 * @param {string} [options.sheetName='DanhSach'] Tên sheet Excel
 * @param {Array<{ header: string, key: string, width?: number, numFmt?: string }>} options.columns Định nghĩa cột
 * @param {Array<Object>} options.rows Danh sách dòng dữ liệu
 * @param {string} [options.format='xlsx'] Định dạng xuất ('xlsx' | 'csv')
 * @returns {Promise<{ buffer: Buffer, contentType: string, extension: string }>}
 */
async function buildTabularBuffer({ sheetName = 'DanhSach', columns = [], rows = [], format = 'xlsx' }) {
    try {
        const cleanFormat = String(format || 'xlsx').trim().toLowerCase() === 'csv' ? 'csv' : 'xlsx';

        if (cleanFormat === 'csv') {
            const headerLine = columns.map((col) => escapeCsvCell(col.header)).join(',');
            const dataLines = rows.map((row) =>
                columns.map((col) => escapeCsvCell(row[col.key] ?? '')).join(',')
            );
            const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
            return {
                buffer: Buffer.from(csvContent, 'utf8'),
                contentType: 'text/csv; charset=utf-8',
                extension: 'csv'
            };
        }

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'Affina Reimbursement Portal';
        workbook.created = new Date();

        const safeSheetName = String(sheetName || 'DanhSach').replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'DanhSach';
        const worksheet = workbook.addWorksheet(safeSheetName, {
            views: [{ state: 'frozen', ySplit: 1 }]
        });

        worksheet.columns = columns.map((col) => ({
            header: col.header,
            key: col.key,
            width: col.width || 22
        }));

        // Định dạng dòng tiêu đề nổi bật, dễ đọc
        const headerRow = worksheet.getRow(1);
        headerRow.font = { bold: true, color: { argb: 'FF1E293B' }, size: 11 };
        headerRow.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE2E8F0' }
        };
        headerRow.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        headerRow.height = 24;

        for (const row of rows) {
            const addedRow = worksheet.addRow(row);
            addedRow.alignment = { vertical: 'middle', wrapText: false };
            columns.forEach((col, idx) => {
                if (col.numFmt) {
                    const cell = addedRow.getCell(idx + 1);
                    if (typeof cell.value === 'number') {
                        cell.numFmt = col.numFmt;
                    }
                }
            });
        }

        const arrayBuffer = await workbook.xlsx.writeBuffer();
        return {
            buffer: Buffer.from(arrayBuffer),
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            extension: 'xlsx'
        };
    } catch (error) {
        console.error('Lỗi khi tạo tệp bảng Excel/CSV:', error.message);
        throw error;
    }
}

/**
 * Chuẩn hóa chuỗi ngày về định dạng YYYY-MM-DD (hỗ trợ YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY)
 * @param {string} rawDate Chuỗi ngày đầu vào
 * @returns {string|null}
 */
function parseDateInput(rawDate) {
    try {
        const s = String(rawDate || '').trim();
        if (!s) return null;

        if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
            return s.slice(0, 10);
        }

        const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
        if (dmy) {
            const d = dmy[1].padStart(2, '0');
            const m = dmy[2].padStart(2, '0');
            const y = dmy[3];
            return `${y}-${m}-${d}`;
        }

        const parsed = new Date(s);
        if (!Number.isNaN(parsed.getTime())) {
            return parsed.toISOString().slice(0, 10);
        }
        return null;
    } catch {
        return null;
    }
}

/**
 * Chuẩn hóa giá trị boolean tiếng Việt/Anh (Có/Không, True/False, 1/0, Bảo lãnh)
 * @param {*} rawVal Giá trị đầu vào
 * @param {boolean} [defaultValue=false]
 * @returns {boolean}
 */
function parseBooleanInput(rawVal, defaultValue = false) {
    if (typeof rawVal === 'boolean') return rawVal;
    const s = normalizeHeaderKey(String(rawVal ?? ''));
    if (!s) return defaultValue;
    if (['true', '1', 'yes', 'y', 'co', 'co_bao_lanh', 'bao_lanh', 'active'].includes(s)) return true;
    if (['false', '0', 'no', 'n', 'khong', 'tra_sau', 'khong_bao_lanh'].includes(s)) return false;
    return defaultValue;
}

module.exports = {
    normalizeHeaderKey,
    parseTabularBuffer,
    pickField,
    buildTabularBuffer,
    parseDateInput,
    parseBooleanInput
};
