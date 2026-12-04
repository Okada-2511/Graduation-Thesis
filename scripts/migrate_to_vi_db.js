/**
 * @file migrate_to_vi_db.js
 * @description Script di trú toàn bộ dữ liệu thực tế từ database PostgreSQL cũ (Insurance - schema tiếng Anh)
 *              sang database mới (Insurance_VI - schema tiếng Việt theo init_schema_vi.sql).
 *              Giữ nguyên hoàn toàn database nguồn (chỉ đọc), sử dụng Transaction và đối soát số dòng sau khi đổ.
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const { Pool } = require('pg');
require('dotenv').config();

const SOURCE_DB = process.env.SOURCE_DB_NAME || 'Insurance';
const TARGET_DB = process.env.TARGET_DB_NAME || 'Insurance_VI';

/**
 * Tạo Pool kết nối tới một database PostgreSQL cụ thể
 * @param {string} dbName Tên database
 * @returns {Pool}
 */
function createPool(dbName) {
    return new Pool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: dbName,
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
    });
}

/**
 * Định nghĩa ánh xạ 17 bảng theo đúng thứ tự phụ thuộc khóa ngoại (Bậc 1 -> Bậc 2 -> Bậc 3)
 */
const TABLE_MIGRATIONS = [
    {
        source: 'khachhang_src',
        sourceTable: 'customer',
        targetTable: 'KhachHang',
        columns: [
            ['customer_id', 'MaKH'],
            ['fullname', 'TenKH'],
            ['dateofbirth', 'NgaySinh'],
            ['phone', 'SoDienThoai'],
            ['email', 'Email'],
            ['address', 'DiaChi'],
            ['identitynumber', 'SoCCCD'],
            ['consentat', 'ThoiGianDongY'],
            ['consentversion', 'PhienBanDongY']
        ]
    },
    {
        sourceTable: 'role',
        targetTable: 'VaiTro',
        columns: [
            ['role_id', 'MaVaiTro'],
            ['rolename', 'TenVaiTro'],
            ['roledescription', 'MoTaVaiTro'],
            ['rolestatus', 'TrangThaiVaiTro'],
            ['permissions', 'QuyenHan']
        ]
    },
    {
        sourceTable: 'employee',
        targetTable: 'NhanVien',
        columns: [
            ['employee_id', 'MaNV'],
            ['role_id', 'MaVaiTro'],
            ['fullname', 'TenNV'],
            ['email', 'Email'],
            ['phone', 'SoDienThoai'],
            ['department', 'PhongBan'],
            ['employeestatus', 'TrangThaiNV'],
            ['address', 'DiaChi', (v) => (v && String(v).trim() ? v : 'Chưa cập nhật')]
        ]
    },
    {
        sourceTable: 'account',
        targetTable: 'TaiKhoan',
        columns: [
            ['account_id', 'MaTaiKhoan'],
            ['username', 'TenDangNhap'],
            ['password', 'MatKhau'],
            ['email', 'Email'],
            ['role_id', 'MaVaiTro'],
            ['employee_id', 'MaNV'],
            ['customer_id', 'MaKH', (v) => v ?? null],
            ['accountstatus', 'TrangThaiTaiKhoan'],
            ['custom_permissions', 'QuyenTuyChinh', (v) => (v && typeof v === 'object' ? JSON.stringify(v) : '{}')],
            ['createdat', 'ThoiGianTao'],
            ['lastlogin', 'DangNhapCuoi']
        ]
    },
    {
        sourceTable: 'user_session',
        targetTable: 'PhienDangNhap',
        columns: [
            ['session_id', 'MaPhien'],
            ['account_id', 'MaTaiKhoan'],
            ['device_name', 'TenThietBi'],
            ['os_name', 'TenHeDieuHanh'],
            ['browser_name', 'TenTrinhDuyet'],
            ['device_type', 'LoaiThietBi'],
            ['user_agent', 'ThongTinTrinhDuyet'],
            ['ip_address', 'DiaChiIP'],
            ['status', 'TrangThai'],
            ['security_flag', 'CoBaoMat'],
            ['security_note', 'GhiChuBaoMat'],
            ['created_at', 'ThoiGianTao'],
            ['last_activity_at', 'HoatDongCuoi'],
            ['expires_at', 'ThoiGianHetHan'],
            ['revoked_at', 'ThoiGianThuHoi'],
            ['revoked_by', 'NguoiThuHoi'],
            ['revoke_reason', 'LyDoThuHoi']
        ]
    },
    {
        sourceTable: 'healthcareprovider',
        targetTable: 'CoSoYTe',
        columns: [
            ['provider_id', 'MaCSYT'],
            ['providername', 'TenCSYT'],
            ['providertype', 'LoaiCSYT'],
            ['address', 'DiaChi'],
            ['phone', 'SoDienThoai'],
            ['iscashlessnetwork', 'ThuocMangLuoiBaoLanh'],
            ['providerstatus', 'TrangThaiCSYT']
        ]
    },
    {
        sourceTable: 'insurer',
        targetTable: 'NhaBaoHiem',
        columns: [
            ['insurer_id', 'MaNBH'],
            ['insurercode', 'KyHieuNBH'],
            ['insurername', 'TenNBH'],
            ['apibaseurl', 'DuongDanAPI'],
            ['apiversion', 'PhienBanAPI'],
            ['authtype', 'LoaiXacThuc'],
            ['credentialref', 'ThamChieuXacThuc'],
            ['webhooksecretref', 'ThamChieuBiMatWebhook'],
            ['providercodemapping', 'AnhXaMaCSYT', (v) => (v !== null && v !== undefined ? JSON.stringify(v) : null)],
            ['contactemail', 'EmailLienHe'],
            ['insurerstatus', 'TrangThaiNBH']
        ]
    },
    {
        sourceTable: 'insurancepolicy',
        targetTable: 'HopDongBaoHiem',
        columns: [
            ['policy_id', 'MaHDBH'],
            ['insurer_id', 'MaNBH'],
            ['customer_id', 'MaKH'],
            ['policynumber', 'SoHopDong'],
            ['insurerpolicynumber', 'SoHopDongNBH'],
            ['startdate', 'NgayBatDau'],
            ['enddate', 'NgayKetThuc'],
            ['policystatus', 'TrangThaiHDBH'],
            ['createdat', 'ThoiGianTao'],
            ['lastsyncedat', 'ThoiGianDongBoCuoi']
        ]
    },
    {
        sourceTable: 'claim',
        targetTable: 'YeuCauBoiThuong',
        columns: [
            ['claim_id', 'MaYCBT'],
            ['policy_id', 'MaHDBH'],
            ['insurer_id', 'MaNBH'],
            ['claimnumber', 'SoYCBT'],
            ['insurerclaimref', 'MaThamChieuNBH'],
            ['claimtype', 'LoaiYCBT'],
            ['claimdate', 'NgayYeuCau'],
            ['incidentdate', 'NgaySuCo'],
            ['claimamount', 'SoTienYeuCau'],
            ['claimstatus', 'TrangThaiYCBT'],
            ['description', 'MoTa', (v) => (v !== null && v !== undefined ? v : '')],
            ['receivedchannel', 'KenhTiepNhan'],
            ['created_by', 'NguoiTao', (v) => (v && String(v).trim() ? v : 'EMP003')],
            ['assignedto', 'NguoiXuLy']
        ]
    },
    {
        sourceTable: 'medicalrecord',
        targetTable: 'HoSoYTe',
        columns: [
            ['record_id', 'MaHSYT'],
            ['claim_id', 'MaYCBT'],
            ['provider_id', 'MaCSYT'],
            ['diagnosiscode', 'MaChanDoan'],
            ['diagnosisdescription', 'MoTaChanDoan'],
            ['admissiondate', 'NgayNhapVien'],
            ['dischargedate', 'NgayXuatVien'],
            ['treatmenttype', 'LoaiDieuTri']
        ]
    },
    {
        sourceTable: 'claimdocument',
        targetTable: 'ChungTuBoiThuong',
        columns: [
            ['document_id', 'MaChungTu'],
            ['claim_id', 'MaYCBT'],
            ['documenttype', 'LoaiChungTu'],
            ['filepath', 'DuongDanTep'],
            ['mimetype', 'DinhDangTep'],
            ['filesize', 'KichThuocTep'],
            ['filehash', 'MaBamTep'],
            ['source', 'NguonTaiLen'],
            ['uploadedat', 'ThoiGianTaiLen'],
            ['verificationstatus', 'TrangThaiXacMinh'],
            ['verifiedby', 'NguoiXacMinh'],
            ['verifiedat', 'ThoiGianXacMinh'],
            ['senttoinsurerat', 'ThoiGianGuiNBH']
        ]
    },
    {
        sourceTable: 'claimexpense',
        targetTable: 'ChiPhiBoiThuong',
        columns: [
            ['expense_id', 'MaChiPhi'],
            ['claim_id', 'MaYCBT'],
            ['expensetype', 'LoaiChiPhi'],
            ['benefitcode', 'MaQuyenLoi'],
            ['requestedamount', 'SoTienYeuCau'],
            ['eligibleamount', 'SoTienHopLe'],
            ['rejectedamount', 'SoTienTuChoi'],
            ['approvedamount', 'SoTienDuyet'],
            ['reason', 'LyDo']
        ]
    },
    {
        sourceTable: 'claimhistory',
        targetTable: 'LichSuBoiThuong',
        columns: [
            ['history_id', 'MaLichSu'],
            ['claim_id', 'MaYCBT'],
            ['actortype', 'LoaiTacNhan'],
            ['actorid', 'MaTacNhan'],
            ['oldstatus', 'TrangThaiCu'],
            ['newstatus', 'TrangThaiMoi'],
            ['note', 'GhiChu'],
            ['changedat', 'ThoiGianThayDoi']
        ]
    },
    {
        sourceTable: 'claimsubmission',
        targetTable: 'LuotGuiBoiThuong',
        overridingSystemValue: true,
        sequenceCol: 'maluotgui',
        columns: [
            ['submission_id', 'MaLuotGui'],
            ['claim_id', 'MaYCBT'],
            ['insurer_id', 'MaNBH'],
            ['insurerclaimref', 'MaThamChieuNBH'],
            ['idempotencykey', 'KhoaChongTrungLap'],
            ['requestpayloadhash', 'MaBamDuLieuGui'],
            ['attemptno', 'LanThu'],
            ['submissionstatus', 'TrangThaiGui'],
            ['submittedat', 'ThoiGianGui'],
            ['nextretryat', 'ThoiGianThuLaiTiepTheo'],
            ['callbackreceivedat', 'ThoiGianNhanCallback'],
            ['errormessage', 'ThongBaoLoi']
        ]
    },
    {
        sourceTable: 'insurerresponse',
        targetTable: 'PhanHoiNhaBaoHiem',
        overridingSystemValue: true,
        sequenceCol: 'maphanhoi',
        columns: [
            ['response_id', 'MaPhanHoi'],
            ['submission_id', 'MaLuotGui'],
            ['decision', 'QuyetDinh'],
            ['approvedamount', 'SoTienDuyet'],
            ['rejectedamount', 'SoTienTuChoi'],
            ['reason', 'LyDo'],
            ['receivedat', 'ThoiGianNhan'],
            ['rawpayload', 'DuLieuGoc', (v) => (v !== null && v !== undefined ? JSON.stringify(v) : '{}')]
        ]
    },
    {
        sourceTable: 'inforequest',
        targetTable: 'YeuCauBoSungThongTin',
        overridingSystemValue: true,
        sequenceCol: 'maycbs',
        columns: [
            ['request_id', 'MaYCBS'],
            ['claim_id', 'MaYCBT'],
            ['submission_id', 'MaLuotGui'],
            ['requestcontent', 'NoiDungYeuCau'],
            ['requestedat', 'ThoiGianYeuCau'],
            ['duedate', 'HanHoanThanh'],
            ['inforequeststatus', 'TrangThaiYCBS', (v) => v || 'OPEN'],
            ['resolvedat', 'ThoiGianHoanThanh']
        ]
    },
    {
        sourceTable: 'integrationlog',
        targetTable: 'NhatKyTichHop',
        overridingSystemValue: true,
        sequenceCol: 'manhatky',
        columns: [
            ['log_id', 'MaNhatKy'],
            ['correlation_id', 'MaTuongQuan'],
            ['insurer_id', 'MaNBH'],
            ['submission_id', 'MaLuotGui'],
            ['direction', 'HuongGiaoDich'],
            ['endpoint', 'DiemCuoiAPI'],
            ['httpmethod', 'PhuongThucHTTP'],
            ['httpstatus', 'MaTrangThaiHTTP'],
            ['requestpayload', 'DuLieuGui', (v) => (v !== null && v !== undefined ? JSON.stringify(v) : null)],
            ['responsepayload', 'DuLieuNhan', (v) => (v !== null && v !== undefined ? JSON.stringify(v) : null)],
            ['latencyms', 'DoTreMs'],
            ['createdat', 'ThoiGianTao']
        ]
    }
];

/**
 * Thực thi di trú dữ liệu từ SOURCE_DB sang TARGET_DB
 */
async function migrateData() {
    const srcPool = createPool(SOURCE_DB);
    const dstPool = createPool(TARGET_DB);
    let dstClient = null;

    try {
        console.log(`================================================================`);
        console.log(`BẮT ĐẦU DI TRÚ DỮ LIỆU: "${SOURCE_DB}" -> "${TARGET_DB}"`);
        console.log(`================================================================`);

        dstClient = await dstPool.connect();
        await dstClient.query('BEGIN');

        // Làm sạch dữ liệu cũ (nếu có) trên DB đích theo thứ tự ngược khóa ngoại
        const reverseTargets = [...TABLE_MIGRATIONS].reverse().map((t) => t.targetTable).join(', ');
        await dstClient.query(`TRUNCATE TABLE ${reverseTargets} RESTART IDENTITY CASCADE;`);

        const summary = [];

        for (const item of TABLE_MIGRATIONS) {
            const srcRes = await srcPool.query(`SELECT * FROM ${item.sourceTable};`);
            const rows = srcRes.rows;

            if (rows.length > 0) {
                const targetCols = item.columns.map((c) => c[1]).join(', ');
                const placeholders = item.columns.map((_, idx) => `$${idx + 1}`).join(', ');
                const overrideClause = item.overridingSystemValue ? ' OVERRIDING SYSTEM VALUE' : '';
                const insertSql = `INSERT INTO ${item.targetTable} (${targetCols})${overrideClause} VALUES (${placeholders});`;

                for (const row of rows) {
                    const values = item.columns.map(([srcCol, , transform]) => {
                        let val = row[srcCol];
                        if (transform) {
                            val = transform(val);
                        } else if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
                            val = JSON.stringify(val);
                        }
                        return val;
                    });
                    await dstClient.query(insertSql, values);
                }
            }

            // Đồng bộ lại Sequence IDENTITY nếu có
            if (item.overridingSystemValue && item.sequenceCol) {
                const lowerTable = item.targetTable.toLowerCase();
                await dstClient.query(
                    `SELECT setval(
                        pg_get_serial_sequence('${lowerTable}', '${item.sequenceCol}'),
                        COALESCE((SELECT MAX(${item.sequenceCol}) FROM ${item.targetTable}), 1),
                        (SELECT COUNT(*) > 0 FROM ${item.targetTable})
                    );`
                );
            }

            const countRes = await dstClient.query(`SELECT COUNT(*)::INT AS cnt FROM ${item.targetTable};`);
            const dstCount = countRes.rows[0].cnt;

            summary.push({
                sourceTable: item.sourceTable,
                targetTable: item.targetTable,
                sourceRows: rows.length,
                targetRows: dstCount,
                matched: rows.length === dstCount
            });
        }

        await dstClient.query('COMMIT');

        console.log('\nKẾT QUẢ ĐỐI SOÁT SỐ BẢN GHI (17 BẢNG):');
        console.table(summary);

        const allMatched = summary.every((s) => s.matched);
        if (!allMatched) {
            throw new Error('Phát hiện sai lệch số lượng bản ghi sau khi di trú!');
        }

        console.log(`✅ Di trú dữ liệu thành công 100% từ "${SOURCE_DB}" sang "${TARGET_DB}".`);
    } catch (error) {
        if (dstClient) {
            try {
                await dstClient.query('ROLLBACK');
            } catch (rbErr) {
                console.error('Lỗi khi ROLLBACK giao dịch di trú:', rbErr.message);
            }
        }
        console.error('❌ Lỗi trong quá trình di trú dữ liệu:', error.message);
        process.exitCode = 1;
    } finally {
        if (dstClient) dstClient.release();
        await srcPool.end();
        await dstPool.end();
    }
}

migrateData();
