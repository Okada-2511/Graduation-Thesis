/**
 * @file generate_import_test_samples.js
 * @description Sinh bộ tệp mẫu kiểm thử chức năng Import danh mục (Cơ sở y tế, Đơn vị bảo hiểm, Hợp đồng bảo hiểm & Khách hàng)
 *              ở cả 2 định dạng .xlsx và .csv vào thư mục docs/test-samples/.
 *              - Kịch bản "valid_upsert": toàn bộ dòng hợp lệ, gồm dòng thêm mới và dòng cập nhật (Upsert).
 *              - Kịch bản "mixed_errors": 1 dòng hợp lệ + các dòng lỗi có chủ đích để kiểm chứng cô lập lỗi bằng SAVEPOINT.
 *              Dữ liệu tham chiếu bám theo seed_data_vi.sql (HCP001, HCP021, INS001, INS002, POL021/CUS021...).
 *              Chạy lại bất cứ lúc nào: node scripts/generate_import_test_samples.js
 * @project Hệ thống trung gian bồi thường bảo hiểm (Affina Reimbursement Portal)
 */

const fs = require('fs');
const path = require('path');
const tabularFileService = require('../src/services/tabularFileService');

const OUTPUT_DIR = path.join(__dirname, '..', 'docs', 'test-samples');

// ============================================================================
// 1. ĐỊNH NGHĨA CỘT (TRÙNG TIÊU ĐỀ VỚI TỆP MẪU DO HỆ THỐNG SINH RA)
// ============================================================================

const PROVIDER_COLUMNS = [
    { header: 'Mã CSYT', key: 'ProviderID', width: 12 },
    { header: 'Tên cơ sở y tế', key: 'ProviderName', width: 40 },
    { header: 'Loại hình', key: 'ProviderType', width: 28 },
    { header: 'Địa chỉ', key: 'Address', width: 42 },
    { header: 'Số điện thoại', key: 'Phone', width: 16 },
    { header: 'Bảo lãnh viện phí', key: 'IsCashlessNetwork', width: 18 },
    { header: 'Trạng thái', key: 'ProviderStatus', width: 14 }
];

const INSURER_COLUMNS = [
    { header: 'Mã DNBH', key: 'InsurerID', width: 12 },
    { header: 'Mã đối tác', key: 'InsurerCode', width: 16 },
    { header: 'Tên doanh nghiệp bảo hiểm', key: 'InsurerName', width: 46 },
    { header: 'Đường dẫn API', key: 'ApiBaseUrl', width: 44 },
    { header: 'Phiên bản API', key: 'ApiVersion', width: 14 },
    { header: 'Loại xác thực', key: 'AuthType', width: 16 },
    { header: 'Email hỗ trợ', key: 'ContactEmail', width: 30 },
    { header: 'Trạng thái', key: 'InsurerStatus', width: 14 }
];

const POLICY_COLUMNS = [
    { header: 'Số hợp đồng', key: 'PolicyNumber', width: 24 },
    { header: 'Số HĐ tại DNBH', key: 'InsurerPolicyNumber', width: 22 },
    { header: 'Mã DNBH', key: 'InsurerCode', width: 30 },
    { header: 'Ngày bắt đầu', key: 'StartDate', width: 14 },
    { header: 'Ngày kết thúc', key: 'EndDate', width: 14 },
    { header: 'Trạng thái', key: 'PolicyStatus', width: 16 },
    { header: 'Họ và tên', key: 'CustomerName', width: 26 },
    { header: 'Số CCCD', key: 'IdentityNumber', width: 16 },
    { header: 'Ngày sinh', key: 'DateOfBirth', width: 14 },
    { header: 'Số điện thoại', key: 'Phone', width: 16 },
    { header: 'Email', key: 'Email', width: 28 },
    { header: 'Địa chỉ', key: 'Address', width: 48 },
    { header: 'Phiên bản đồng thuận', key: 'ConsentVersion', width: 20 }
];

/**
 * Tiêu đề tiếng Anh (alias) dùng riêng cho tệp 05_policies_valid_upsert.csv
 * để kiểm thử nhận diện tiêu đề không dấu/tiếng Anh và dấu phân cách chấm phẩy (;)
 */
const POLICY_ENGLISH_HEADERS = {
    PolicyNumber: 'policy_number',
    InsurerPolicyNumber: 'insurer_policy_number',
    InsurerCode: 'insurer_code',
    StartDate: 'start_date',
    EndDate: 'end_date',
    PolicyStatus: 'policy_status',
    CustomerName: 'customer_name',
    IdentityNumber: 'identity_number',
    DateOfBirth: 'date_of_birth',
    Phone: 'phone',
    Email: 'email',
    Address: 'address',
    ConsentVersion: 'consent_version'
};

// ============================================================================
// 2. DỮ LIỆU KỊCH BẢN KIỂM THỬ
// ============================================================================

const SCENARIOS = [
    {
        baseName: '01_providers_valid_upsert',
        sheetName: 'ImportCSYT',
        columns: PROVIDER_COLUMNS,
        rows: [
            {
                ProviderID: '',
                ProviderName: 'Bệnh viện Đa khoa Quốc tế Thu Thủy (Test)',
                ProviderType: 'Bệnh viện Đa khoa Quốc tế',
                Address: '45 Nguyễn Văn Cừ, P. Nguyễn Cư Trinh, Q.1, TP.HCM',
                Phone: '02873001001',
                IsCashlessNetwork: 'Có',
                ProviderStatus: 'ACTIVE'
            },
            {
                ProviderID: '',
                ProviderName: 'Phòng khám Nha khoa An Khang (Test)',
                ProviderType: 'Phòng khám Nha khoa',
                Address: '12 Lê Văn Sỹ, P.13, Q.3, TP.HCM',
                Phone: '02873001002',
                IsCashlessNetwork: 'Không',
                ProviderStatus: 'INACTIVE'
            },
            {
                ProviderID: '',
                ProviderName: 'Bệnh viện Mắt Sài Gòn (Test)',
                ProviderType: '',
                Address: '9 Trần Quốc Thảo, P. Võ Thị Sáu, Q.3, TP.HCM',
                Phone: '02873001003',
                IsCashlessNetwork: '',
                ProviderStatus: ''
            },
            {
                ProviderID: 'HCP021',
                ProviderName: 'Phòng khám Victoria Healthcare',
                ProviderType: 'Phòng khám Đa khoa Quốc tế',
                Address: '20 Đinh Tiên Hoàng, Q.1, TP.HCM',
                Phone: '02839104546',
                IsCashlessNetwork: 'Có',
                ProviderStatus: 'ACTIVE'
            },
            {
                ProviderID: '',
                ProviderName: 'Bệnh viện Chợ Rẫy',
                ProviderType: 'Bệnh viện Đa khoa Tuyến 1',
                Address: '201B Nguyễn Chí Thanh, Q.5, TP.HCM',
                Phone: '02838554137',
                IsCashlessNetwork: 'Có',
                ProviderStatus: 'ACTIVE'
            }
        ]
    },
    {
        baseName: '02_providers_mixed_errors',
        sheetName: 'ImportCSYT',
        columns: PROVIDER_COLUMNS,
        rows: [
            {
                ProviderID: '',
                ProviderName: 'Phòng khám Đa khoa Sài Gòn Xanh (Test)',
                ProviderType: 'Phòng khám Tư nhân',
                Address: '88 Cách Mạng Tháng Tám, Q.10, TP.HCM',
                Phone: '02873002001',
                IsCashlessNetwork: 'Không',
                ProviderStatus: 'ACTIVE'
            },
            {
                ProviderID: '',
                ProviderName: '',
                ProviderType: 'Phòng khám Tư nhân',
                Address: '1 Nguyễn Trãi, Q.5, TP.HCM',
                Phone: '02873002002',
                IsCashlessNetwork: 'Không',
                ProviderStatus: 'ACTIVE'
            },
            {
                ProviderID: '',
                ProviderName: 'Phòng khám thiếu địa chỉ (Test)',
                ProviderType: 'Phòng khám Tư nhân',
                Address: '',
                Phone: '02873002003',
                IsCashlessNetwork: 'Có',
                ProviderStatus: 'ACTIVE'
            },
            {
                ProviderID: '',
                ProviderName: 'Phòng khám thiếu số điện thoại (Test)',
                ProviderType: 'Phòng khám Tư nhân',
                Address: '3 Hai Bà Trưng, Q.1, TP.HCM',
                Phone: '',
                IsCashlessNetwork: 'Có',
                ProviderStatus: 'ACTIVE'
            }
        ]
    },
    {
        baseName: '03_insurers_valid_upsert',
        sheetName: 'ImportDNBH',
        columns: INSURER_COLUMNS,
        rows: [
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
                InsurerCode: 'MANULIFE',
                InsurerName: 'Công ty TNHH Manulife (Việt Nam)',
                ApiBaseUrl: '',
                ApiVersion: '',
                AuthType: 'MTLS',
                ContactEmail: 'claims@manulife.com.vn',
                InsurerStatus: 'Bảo trì'
            },
            {
                InsurerID: 'INS001',
                InsurerCode: 'BAOVIET',
                InsurerName: 'Tổng Công ty Bảo hiểm Bảo Việt',
                ApiBaseUrl: 'https://api-sandbox.baoviet.com.vn/claims/v1',
                ApiVersion: 'v1',
                AuthType: 'API_KEY',
                ContactEmail: 'claim-support@baoviet.com.vn',
                InsurerStatus: 'ACTIVE'
            },
            {
                InsurerID: '',
                InsurerCode: 'pvi',
                InsurerName: 'Tổng Công ty Bảo hiểm PVI',
                ApiBaseUrl: 'https://gateway-sandbox.pvi.com.vn/api/v2',
                ApiVersion: 'v2',
                AuthType: 'oauth2',
                ContactEmail: 'claims@pvi.com.vn',
                InsurerStatus: 'ACTIVE'
            }
        ]
    },
    {
        baseName: '04_insurers_mixed_errors',
        sheetName: 'ImportDNBH',
        columns: INSURER_COLUMNS,
        rows: [
            {
                InsurerID: '',
                InsurerCode: 'BAOLONG',
                InsurerName: 'Tổng Công ty Cổ phần Bảo hiểm Bảo Long',
                ApiBaseUrl: 'https://api-sandbox.baolonginsurance.com.vn/v1',
                ApiVersion: 'v1',
                AuthType: 'BASIC',
                ContactEmail: 'claims@baolonginsurance.com.vn',
                InsurerStatus: 'ACTIVE'
            },
            {
                InsurerID: '',
                InsurerCode: '',
                InsurerName: 'Doanh nghiệp thiếu mã đối tác (Test)',
                ApiBaseUrl: '',
                ApiVersion: '',
                AuthType: 'API_KEY',
                ContactEmail: '',
                InsurerStatus: 'ACTIVE'
            },
            {
                InsurerID: '',
                InsurerCode: 'NONAME',
                InsurerName: '',
                ApiBaseUrl: '',
                ApiVersion: '',
                AuthType: 'API_KEY',
                ContactEmail: '',
                InsurerStatus: 'ACTIVE'
            },
            {
                InsurerID: 'INS002',
                InsurerCode: 'BAOVIET',
                InsurerName: 'Tổng Công ty Bảo hiểm PVI',
                ApiBaseUrl: 'https://gateway-sandbox.pvi.com.vn/api/v2',
                ApiVersion: 'v2',
                AuthType: 'OAUTH2',
                ContactEmail: 'claims@pvi.com.vn',
                InsurerStatus: 'ACTIVE'
            }
        ]
    },
    {
        baseName: '05_policies_valid_upsert',
        sheetName: 'ImportHopDong',
        columns: POLICY_COLUMNS,
        csvDelimiter: ';',
        csvEnglishHeaders: true,
        rows: [
            {
                PolicyNumber: 'AFF-TEST-2026-901',
                InsurerPolicyNumber: 'BV-TEST-90100',
                InsurerCode: 'BAOVIET',
                StartDate: '2026-01-01',
                EndDate: '2026-12-31',
                PolicyStatus: 'Còn hiệu lực',
                CustomerName: 'Lê Minh Khôi (Test)',
                IdentityNumber: '079092990001',
                DateOfBirth: '1992-08-15',
                Phone: '0909990001',
                Email: 'khoi.test@email.com',
                Address: '15 Nguyễn Huệ, Quận 1, TP.HCM',
                ConsentVersion: 'v1.1-2026'
            },
            {
                PolicyNumber: 'AFF-TEST-2025-902',
                InsurerPolicyNumber: '',
                InsurerCode: 'Tổng Công ty Bảo hiểm PVI',
                StartDate: '01/03/2025',
                EndDate: '28/02/2026',
                PolicyStatus: 'Hết hạn',
                CustomerName: 'Phạm Thu Hà (Test)',
                IdentityNumber: '001195990002',
                DateOfBirth: '20/11/1995',
                Phone: '0909990002',
                Email: 'ha.test@email.com',
                Address: '27 Kim Mã, Ba Đình, Hà Nội',
                ConsentVersion: ''
            },
            {
                PolicyNumber: 'AFF-TEST-2026-903',
                InsurerPolicyNumber: 'BIC-TEST-90300',
                InsurerCode: 'INS004',
                StartDate: '2026-02-01',
                EndDate: '2027-01-31',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Trương Công Định',
                IdentityNumber: '074090021234',
                DateOfBirth: '1990-01-21',
                Phone: '0904121314',
                Email: 'dinh.truong@email.com',
                Address: '115 Đại lộ Bình Dương, P. Phú Hòa, TP. Thủ Dầu Một, Bình Dương'
            },
            {
                PolicyNumber: 'AFF-BAOVIET-2026-021',
                InsurerPolicyNumber: 'BAOVIET-HLT-88021',
                InsurerCode: 'BAOVIET',
                StartDate: '2026-01-22',
                EndDate: '2027-01-21',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Trương Công Định',
                IdentityNumber: '074090021234',
                DateOfBirth: '1990-01-21',
                Phone: '0904121314',
                Email: 'dinh.truong@email.com',
                Address: '115 Đại lộ Bình Dương, P. Phú Hòa, TP. Thủ Dầu Một, Bình Dương'
            }
        ]
    },
    {
        baseName: '06_policies_mixed_errors',
        sheetName: 'ImportHopDong',
        columns: POLICY_COLUMNS,
        rows: [
            {
                PolicyNumber: 'AFF-TEST-2026-904',
                InsurerPolicyNumber: 'PTI-TEST-90400',
                InsurerCode: 'PTI',
                StartDate: '2026-03-01',
                EndDate: '2027-02-28',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Đỗ Quốc Việt (Test)',
                IdentityNumber: '079099990004',
                DateOfBirth: '1999-04-04',
                Phone: '0909990004',
                Email: 'viet.test@email.com',
                Address: '200 Võ Văn Tần, Quận 3, TP.HCM',
                ConsentVersion: 'v1.1-2026'
            },
            {
                PolicyNumber: '',
                InsurerPolicyNumber: 'PTI-TEST-90500',
                InsurerCode: 'PTI',
                StartDate: '2026-03-01',
                EndDate: '2027-02-28',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Thiếu Số Hợp Đồng (Test)',
                IdentityNumber: '079099990005',
                DateOfBirth: '1999-05-05',
                Phone: '0909990005',
                Email: 'thieu.so.hd@email.com',
                Address: 'TP.HCM'
            },
            {
                PolicyNumber: 'AFF-TEST-2026-906',
                InsurerPolicyNumber: '',
                InsurerCode: 'UNKNOWN_INS',
                StartDate: '2026-03-01',
                EndDate: '2027-02-28',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Sai Mã DNBH (Test)',
                IdentityNumber: '079099990006',
                DateOfBirth: '1999-06-06',
                Phone: '0909990006',
                Email: 'sai.dnbh@email.com',
                Address: 'TP.HCM'
            },
            {
                PolicyNumber: 'AFF-TEST-2026-907',
                InsurerPolicyNumber: '',
                InsurerCode: 'PTI',
                StartDate: '2026-12-31',
                EndDate: '2026-01-01',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Ngày Ngược (Test)',
                IdentityNumber: '079099990007',
                DateOfBirth: '1999-07-07',
                Phone: '0909990007',
                Email: 'ngay.nguoc@email.com',
                Address: 'TP.HCM'
            },
            {
                PolicyNumber: 'AFF-TEST-2026-908',
                InsurerPolicyNumber: '',
                InsurerCode: 'PTI',
                StartDate: 'ngay-sai',
                EndDate: '2027-02-28',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Sai Định Dạng Ngày (Test)',
                IdentityNumber: '079099990008',
                DateOfBirth: '1999-08-08',
                Phone: '0909990008',
                Email: 'sai.ngay@email.com',
                Address: 'TP.HCM'
            },
            {
                PolicyNumber: 'AFF-TEST-2026-909',
                InsurerPolicyNumber: '',
                InsurerCode: 'PTI',
                StartDate: '2026-03-01',
                EndDate: '2027-02-28',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: '',
                IdentityNumber: '',
                DateOfBirth: '',
                Phone: '',
                Email: '',
                Address: ''
            },
            {
                PolicyNumber: 'AFF-TEST-2026-910',
                InsurerPolicyNumber: '',
                InsurerCode: 'PTI',
                StartDate: '31/02/2026',
                EndDate: '2027-02-28',
                PolicyStatus: 'EFFECTIVE',
                CustomerName: 'Ngày Không Tồn Tại (Test)',
                IdentityNumber: '079099990010',
                DateOfBirth: '1999-10-10',
                Phone: '0909990010',
                Email: 'ngay.khong.ton.tai@email.com',
                Address: 'TP.HCM'
            }
        ]
    }
];

// ============================================================================
// 3. HÀM TIỆN ÍCH SINH TỆP
// ============================================================================

/**
 * Thoát ký tự đặc biệt cho một ô CSV theo dấu phân cách chỉ định (RFC 4180)
 * @param {*} value Giá trị ô
 * @param {string} delimiter Dấu phân cách (',' hoặc ';')
 * @returns {string}
 */
function escapeCsvCell(value, delimiter) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    const needsQuote = str.includes('"') || str.includes('\n') || str.includes('\r') || str.includes(delimiter);
    return needsQuote ? `"${str.replace(/"/g, '""')}"` : str;
}

/**
 * Tạo Buffer CSV UTF-8 có BOM với dấu phân cách và bộ tiêu đề tùy chọn
 * @param {Object} scenario Kịch bản kiểm thử
 * @returns {Buffer}
 */
function buildCustomCsvBuffer(scenario) {
    try {
        const delimiter = scenario.csvDelimiter || ',';
        const headers = scenario.columns.map((col) =>
            scenario.csvEnglishHeaders ? POLICY_ENGLISH_HEADERS[col.key] || col.key : col.header
        );
        const lines = [headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];
        for (const row of scenario.rows) {
            lines.push(scenario.columns.map((col) => escapeCsvCell(row[col.key] ?? '', delimiter)).join(delimiter));
        }
        return Buffer.from(`﻿${lines.join('\r\n')}`, 'utf8');
    } catch (error) {
        console.error(`Lỗi khi tạo CSV tùy chỉnh cho ${scenario.baseName}:`, error.message);
        throw error;
    }
}

/**
 * Sinh cặp tệp .xlsx và .csv cho một kịch bản kiểm thử
 * @param {Object} scenario Kịch bản kiểm thử
 * @returns {Promise<Array<string>>} Danh sách đường dẫn tệp đã ghi
 */
async function writeScenarioFiles(scenario) {
    try {
        const written = [];

        const xlsx = await tabularFileService.buildTabularBuffer({
            sheetName: scenario.sheetName,
            columns: scenario.columns,
            rows: scenario.rows,
            format: 'xlsx'
        });
        const xlsxPath = path.join(OUTPUT_DIR, `${scenario.baseName}.xlsx`);
        fs.writeFileSync(xlsxPath, xlsx.buffer);
        written.push(xlsxPath);

        const csvBuffer = scenario.csvDelimiter || scenario.csvEnglishHeaders
            ? buildCustomCsvBuffer(scenario)
            : (await tabularFileService.buildTabularBuffer({
                sheetName: scenario.sheetName,
                columns: scenario.columns,
                rows: scenario.rows,
                format: 'csv'
            })).buffer;
        const csvPath = path.join(OUTPUT_DIR, `${scenario.baseName}.csv`);
        fs.writeFileSync(csvPath, csvBuffer);
        written.push(csvPath);

        return written;
    } catch (error) {
        console.error(`Lỗi khi sinh tệp cho kịch bản ${scenario.baseName}:`, error.message);
        throw error;
    }
}

/**
 * Đọc lại toàn bộ tệp vừa sinh bằng chính bộ phân tích của hệ thống để xác nhận số dòng & tiêu đề
 * @param {Array<string>} filePaths Danh sách tệp cần kiểm tra
 * @returns {Promise<boolean>} true nếu tất cả tệp đọc đúng số dòng kỳ vọng
 */
async function verifyGeneratedFiles(filePaths) {
    let allOk = true;
    for (const filePath of filePaths) {
        try {
            const baseName = path.basename(filePath).replace(/\.(xlsx|csv)$/, '');
            const scenario = SCENARIOS.find((s) => s.baseName === baseName);
            const rows = await tabularFileService.parseTabularBuffer(fs.readFileSync(filePath), path.basename(filePath), '');
            const expected = scenario ? scenario.rows.length : rows.length;
            const ok = rows.length === expected;
            if (!ok) allOk = false;
            const headerKeys = rows[0] ? Object.keys(rows[0].values).join(', ') : '(không có dòng)';
            console.log(`${ok ? '[OK]  ' : '[LỖI]'} ${path.basename(filePath)}: ${rows.length}/${expected} dòng | cột: ${headerKeys}`);
        } catch (error) {
            allOk = false;
            console.error(`[LỖI] Không đọc được ${filePath}:`, error.message);
        }
    }
    return allOk;
}

// ============================================================================
// 4. ĐIỂM KHỞI CHẠY
// ============================================================================

async function main() {
    try {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
        const allFiles = [];
        for (const scenario of SCENARIOS) {
            const files = await writeScenarioFiles(scenario);
            allFiles.push(...files);
        }
        console.log(`Đã sinh ${allFiles.length} tệp mẫu vào ${OUTPUT_DIR}`);
        const ok = await verifyGeneratedFiles(allFiles);
        if (!ok) {
            process.exitCode = 1;
        }
    } catch (error) {
        console.error('Sinh tệp mẫu Import thất bại:', error.message);
        process.exitCode = 1;
    }
}

if (require.main === module) {
    main();
}

module.exports = { SCENARIOS, OUTPUT_DIR };
