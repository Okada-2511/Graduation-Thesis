-- ============================================================================
-- DỰ ÁN: HỆ THỐNG TRUNG GIAN QUẢN LÝ BỒI THƯỜNG BẢO HIỂM
-- RDBMS: PostgreSQL (Hỗ trợ phiên bản 13, 14, 15, 16+)
-- MÔ TẢ: Khởi tạo toàn bộ 17 bảng theo chuẩn quy trình bồi thường hoàn trả
--        (Phiên bản ký hiệu Tiếng Việt đồng bộ)
-- GHI CHÚ: Tất cả Foreign Key đặt ON DELETE NO ACTION, ON UPDATE NO ACTION
-- ============================================================================

BEGIN;

-- ============================================================================
-- PHẦN 1: XÓA CÁC BẢNG NẾU ĐÃ TỒN TẠI (Đảm bảo chạy lại script không bị lỗi)
-- ============================================================================
DROP TABLE IF EXISTS NhatKyTichHop CASCADE;
DROP TABLE IF EXISTS PhienDangNhap CASCADE;
DROP TABLE IF EXISTS YeuCauBoSungThongTin CASCADE;
DROP TABLE IF EXISTS PhanHoiNhaBaoHiem CASCADE;
DROP TABLE IF EXISTS LuotGuiBoiThuong CASCADE;
DROP TABLE IF EXISTS LichSuBoiThuong CASCADE;
DROP TABLE IF EXISTS ChiPhiBoiThuong CASCADE;
DROP TABLE IF EXISTS ChungTuBoiThuong CASCADE;
DROP TABLE IF EXISTS HoSoYTe CASCADE;
DROP TABLE IF EXISTS YeuCauBoiThuong CASCADE;
DROP TABLE IF EXISTS HopDongBaoHiem CASCADE;
DROP TABLE IF EXISTS NhaBaoHiem CASCADE;
DROP TABLE IF EXISTS CoSoYTe CASCADE;
DROP TABLE IF EXISTS TaiKhoan CASCADE;
DROP TABLE IF EXISTS NhanVien CASCADE;
DROP TABLE IF EXISTS VaiTro CASCADE;
DROP TABLE IF EXISTS KhachHang CASCADE;


-- ============================================================================
-- PHẦN 2: TẠO CÁC BẢNG DANH MỤC & THAM CHIẾU (BẬC 1)
-- ============================================================================

-- 1. Bảng Khách hàng
CREATE TABLE KhachHang (
    MaKH CHAR(6) NOT NULL,
    TenKH VARCHAR(255) NOT NULL,
    NgaySinh DATE NOT NULL,
    SoDienThoai VARCHAR(20) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    DiaChi VARCHAR(255) NOT NULL,
    SoCCCD VARCHAR(255) NOT NULL,         -- Số CCCD/CMND (Nên mã hóa AES-256 theo NĐ 13/2023)
    ThoiGianDongY TIMESTAMPTZ,            -- Thời điểm khách hàng chấp thuận chia sẻ dữ liệu
    PhienBanDongY VARCHAR(20),            -- Phiên bản điều khoản đồng thuận
    CONSTRAINT pk_khach_hang PRIMARY KEY (MaKH)
);

COMMENT ON TABLE KhachHang IS 'Danh mục thông tin khách hàng yêu cầu bồi thường';
COMMENT ON COLUMN KhachHang.SoCCCD IS 'Số định danh cá nhân (CCCD/CMND) - Bắt buộc mã hóa bảo mật';

-- 2. Bảng Vai trò nhân viên
CREATE TABLE VaiTro (
    MaVaiTro CHAR(6) NOT NULL,
    TenVaiTro VARCHAR(255) NOT NULL,
    MoTaVaiTro VARCHAR(255) NOT NULL,
    TrangThaiVaiTro VARCHAR(50) NOT NULL,
    QuyenHan JSONB,                       -- Ma trận quyền hạn mặc định theo 5 phân hệ (JSONB)
    CONSTRAINT pk_vai_tro PRIMARY KEY (MaVaiTro)
);

COMMENT ON TABLE VaiTro IS 'Danh mục vai trò và phân quyền nhân viên';

-- 3. Bảng Nhân viên xử lý
CREATE TABLE NhanVien (
    MaNV CHAR(6) NOT NULL,
    MaVaiTro CHAR(6) NOT NULL,
    TenNV VARCHAR(255) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    SoDienThoai VARCHAR(20) NOT NULL,
    PhongBan VARCHAR(50) NOT NULL,
    TrangThaiNV VARCHAR(50) NOT NULL,
    DiaChi VARCHAR(255) NOT NULL,
    CONSTRAINT pk_nhan_vien PRIMARY KEY (MaNV),
    CONSTRAINT fk_nhan_vien_vai_tro FOREIGN KEY (MaVaiTro)
        REFERENCES VaiTro(MaVaiTro) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE NhanVien IS 'Danh mục nhân viên xử lý hồ sơ và quản trị';

-- 3b. Bảng Tài khoản đăng nhập hệ thống
CREATE TABLE TaiKhoan (
    MaTaiKhoan CHAR(6) NOT NULL,
    TenDangNhap VARCHAR(50) NOT NULL,
    MatKhau VARCHAR(255) NOT NULL,
    Email VARCHAR(100) NOT NULL,
    MaVaiTro CHAR(6) NOT NULL,
    MaNV CHAR(6),
    MaKH CHAR(6),
    TrangThaiTaiKhoan VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    QuyenTuyChinh JSONB NOT NULL DEFAULT '{}'::jsonb, -- Quyền ghi đè ngoại lệ riêng của tài khoản
    ThoiGianTao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    DangNhapCuoi TIMESTAMPTZ,
    CONSTRAINT pk_tai_khoan PRIMARY KEY (MaTaiKhoan),
    CONSTRAINT uq_tai_khoan_ten_dang_nhap UNIQUE (TenDangNhap),
    CONSTRAINT fk_tai_khoan_vai_tro FOREIGN KEY (MaVaiTro)
        REFERENCES VaiTro(MaVaiTro) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_tai_khoan_nhan_vien FOREIGN KEY (MaNV)
        REFERENCES NhanVien(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_tai_khoan_khach_hang FOREIGN KEY (MaKH)
        REFERENCES KhachHang(MaKH) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE TaiKhoan IS 'Danh mục tài khoản đăng nhập hệ thống dành cho nhân viên và khách hàng';

-- 3c. Bảng Giám sát thiết bị & Phiên đăng nhập
CREATE TABLE PhienDangNhap (
    MaPhien VARCHAR(36) NOT NULL,
    MaTaiKhoan CHAR(6) NOT NULL,
    TenThietBi VARCHAR(120) NOT NULL,
    TenHeDieuHanh VARCHAR(60),
    TenTrinhDuyet VARCHAR(60),
    LoaiThietBi VARCHAR(30) NOT NULL DEFAULT 'DESKTOP',
    ThongTinTrinhDuyet VARCHAR(500),
    DiaChiIP VARCHAR(64),
    TrangThai VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    CoBaoMat VARCHAR(50),
    GhiChuBaoMat VARCHAR(255),
    ThoiGianTao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    HoatDongCuoi TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ThoiGianHetHan TIMESTAMPTZ NOT NULL,
    ThoiGianThuHoi TIMESTAMPTZ,
    NguoiThuHoi CHAR(6),
    LyDoThuHoi VARCHAR(255),
    CONSTRAINT pk_phien_dang_nhap PRIMARY KEY (MaPhien),
    CONSTRAINT fk_phien_dang_nhap_tai_khoan FOREIGN KEY (MaTaiKhoan)
        REFERENCES TaiKhoan(MaTaiKhoan) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE PhienDangNhap IS 'Theo dõi thiết bị, phiên đăng nhập và trạng thái thu hồi phiên theo thời gian thực';

-- 4. Bảng Cơ sở y tế
CREATE TABLE CoSoYTe (
    MaCSYT CHAR(6) NOT NULL,
    TenCSYT VARCHAR(255) NOT NULL,
    LoaiCSYT VARCHAR(255) NOT NULL,
    DiaChi VARCHAR(255) NOT NULL,
    SoDienThoai VARCHAR(20) NOT NULL,
    ThuocMangLuoiBaoLanh BOOLEAN NOT NULL, -- Có thuộc mạng bảo lãnh viện phí trực tiếp không
    TrangThaiCSYT VARCHAR(50) NOT NULL,
    CONSTRAINT pk_co_so_y_te PRIMARY KEY (MaCSYT)
);

COMMENT ON TABLE CoSoYTe IS 'Danh mục bệnh viện, phòng khám tiếp nhận khám chữa bệnh';

-- 5. Bảng Nhà bảo hiểm đối tác
CREATE TABLE NhaBaoHiem (
    MaNBH CHAR(6) NOT NULL,
    KyHieuNBH VARCHAR(30) NOT NULL,
    TenNBH VARCHAR(255) NOT NULL,
    DuongDanAPI VARCHAR(255) NOT NULL,
    PhienBanAPI VARCHAR(20),
    LoaiXacThuc VARCHAR(30) NOT NULL,     -- API key, OAuth2, mTLS
    ThamChieuXacThuc VARCHAR(100),        -- Khóa định danh lưu trữ secret (Secret Manager), không lưu secret trực tiếp
    ThamChieuBiMatWebhook VARCHAR(100),   -- Khóa bí mật đối soát webhook
    AnhXaMaCSYT JSONB,                    -- Ánh xạ mã cơ sở y tế nội bộ -> mã của DNBH
    EmailLienHe VARCHAR(100),
    TrangThaiNBH VARCHAR(50) NOT NULL,
    CONSTRAINT pk_nha_bao_hiem PRIMARY KEY (MaNBH),
    CONSTRAINT uq_nha_bao_hiem_ky_hieu UNIQUE (KyHieuNBH)
);

COMMENT ON TABLE NhaBaoHiem IS 'Thông tin doanh nghiệp bảo hiểm đối tác và cấu hình tích hợp API';

-- 6. Bảng Hợp đồng bảo hiểm tham chiếu
CREATE TABLE HopDongBaoHiem (
    MaHDBH CHAR(6) NOT NULL,
    MaNBH CHAR(6) NOT NULL,
    MaKH CHAR(6) NOT NULL,
    SoHopDong VARCHAR(50) NOT NULL,       -- Mã hợp đồng nội bộ
    SoHopDongNBH VARCHAR(50) NOT NULL,    -- Số hợp đồng do DNBH cấp
    NgayBatDau DATE NOT NULL,
    NgayKetThuc DATE NOT NULL,
    TrangThaiHDBH VARCHAR(50) NOT NULL,
    ThoiGianTao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ThoiGianDongBoCuoi TIMESTAMPTZ,       -- Lần đồng bộ thông tin cuối từ DNBH
    CONSTRAINT pk_hop_dong_bao_hiem PRIMARY KEY (MaHDBH),
    CONSTRAINT fk_hdbh_nha_bao_hiem FOREIGN KEY (MaNBH)
        REFERENCES NhaBaoHiem(MaNBH) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_hdbh_khach_hang FOREIGN KEY (MaKH)
        REFERENCES KhachHang(MaKH) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE HopDongBaoHiem IS 'Thông tin hợp đồng bảo hiểm làm căn cứ bồi thường';


-- ============================================================================
-- PHẦN 3: TẠO CÁC BẢNG NGHIỆP VỤ BỒI THƯỜNG (BẬC 2)
-- ============================================================================

-- 7. Bảng Yêu cầu bồi thường
CREATE TABLE YeuCauBoiThuong (
    MaYCBT CHAR(6) NOT NULL,
    MaHDBH CHAR(6) NOT NULL,
    MaNBH CHAR(6) NOT NULL,
    SoYCBT VARCHAR(50) NOT NULL,          -- Mã định danh hồ sơ nội bộ duy nhất
    MaThamChieuNBH VARCHAR(50),           -- Mã hồ sơ do DNBH phản hồi khi tiếp nhận thành công
    LoaiYCBT VARCHAR(50) NOT NULL,
    NgayYeuCau DATE NOT NULL DEFAULT CURRENT_DATE,
    NgaySuCo DATE NOT NULL,
    SoTienYeuCau NUMERIC(18, 2) NOT NULL, -- Tổng số tiền yêu cầu bồi thường
    TrangThaiYCBT VARCHAR(50) NOT NULL,   -- Trạng thái vòng đời hồ sơ
    MoTa VARCHAR(255) NOT NULL,
    KenhTiepNhan VARCHAR(30) NOT NULL,    -- Web, App, Nhân viên nhập...
    NguoiTao CHAR(6) NOT NULL,
    NguoiXuLy CHAR(6),                    -- Chuyên viên đang thụ lý hồ sơ
    CONSTRAINT pk_yeu_cau_boi_thuong PRIMARY KEY (MaYCBT),
    CONSTRAINT uq_ycbt_so_ycbt UNIQUE (SoYCBT),
    CONSTRAINT fk_ycbt_hop_dong FOREIGN KEY (MaHDBH)
        REFERENCES HopDongBaoHiem(MaHDBH) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_ycbt_nha_bao_hiem FOREIGN KEY (MaNBH)
        REFERENCES NhaBaoHiem(MaNBH) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_ycbt_nguoi_tao FOREIGN KEY (NguoiTao)
        REFERENCES NhanVien(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_ycbt_nguoi_xu_ly FOREIGN KEY (NguoiXuLy)
        REFERENCES NhanVien(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE YeuCauBoiThuong IS 'Bảng hồ sơ bồi thường trung tâm của toàn hệ thống';

-- 8. Bảng Hồ sơ y tế
CREATE TABLE HoSoYTe (
    MaHSYT CHAR(6) NOT NULL,
    MaYCBT CHAR(6) NOT NULL,
    MaCSYT CHAR(6) NOT NULL,
    MaChanDoan VARCHAR(20) NOT NULL,          -- Mã chẩn đoán bệnh theo ICD-10
    MoTaChanDoan VARCHAR(500) NOT NULL,       -- Mô tả chi tiết chẩn đoán y khoa (cần bảo mật)
    NgayNhapVien DATE NOT NULL,               -- Ngày nhập viện
    NgayXuatVien DATE,                        -- Ngày xuất viện (NULL nếu điều trị ngoại trú)
    LoaiDieuTri VARCHAR(50) NOT NULL,         -- Nội trú, ngoại trú, nha khoa...
    CONSTRAINT pk_ho_so_y_te PRIMARY KEY (MaHSYT),
    CONSTRAINT fk_hsyt_ycbt FOREIGN KEY (MaYCBT)
        REFERENCES YeuCauBoiThuong(MaYCBT) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_hsyt_csyt FOREIGN KEY (MaCSYT)
        REFERENCES CoSoYTe(MaCSYT) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE HoSoYTe IS 'Thông tin bệnh án và chẩn đoán điều trị y tế';

-- 9. Bảng Chứng từ bồi thường
CREATE TABLE ChungTuBoiThuong (
    MaChungTu CHAR(6) NOT NULL,
    MaYCBT CHAR(6) NOT NULL,
    LoaiChungTu VARCHAR(50) NOT NULL,         -- Hóa đơn, toa thuốc, bảng kê, giấy ra viện...
    DuongDanTep VARCHAR(500) NOT NULL,        -- Đường dẫn khóa đối tượng trên Object Storage (S3/MinIO)
    DinhDangTep VARCHAR(100) NOT NULL,
    KichThuocTep BIGINT NOT NULL,             -- Dung lượng tệp tính bằng byte
    MaBamTep CHAR(64) NOT NULL,               -- Mã băm SHA-256 xác thực tính toàn vẹn và chống trùng
    NguonTaiLen VARCHAR(30) NOT NULL,         -- customer / employee / insurer
    ThoiGianTaiLen TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    TrangThaiXacMinh VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    NguoiXacMinh CHAR(6),                     -- Nhân viên xác minh tính hợp lệ
    ThoiGianXacMinh TIMESTAMPTZ,
    ThoiGianGuiNBH TIMESTAMPTZ,
    CONSTRAINT pk_chung_tu_boi_thuong PRIMARY KEY (MaChungTu),
    CONSTRAINT fk_chung_tu_ycbt FOREIGN KEY (MaYCBT)
        REFERENCES YeuCauBoiThuong(MaYCBT) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_chung_tu_nguoi_xac_minh FOREIGN KEY (NguoiXacMinh)
        REFERENCES NhanVien(MaNV) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE ChungTuBoiThuong IS 'Tài liệu, hóa đơn tài chính và bệnh án đính kèm hồ sơ';

-- 10. Bảng Chi phí bồi thường
CREATE TABLE ChiPhiBoiThuong (
    MaChiPhi CHAR(6) NOT NULL,
    MaYCBT CHAR(6) NOT NULL,
    LoaiChiPhi VARCHAR(255) NOT NULL,         -- Tiền phòng, tiền thuốc, xét nghiệm, phẫu thuật...
    MaQuyenLoi VARCHAR(50),                   -- Mã quyền lợi khớp với hệ thống của DNBH
    SoTienYeuCau NUMERIC(18, 2) NOT NULL,     -- Số tiền khách hàng yêu cầu
    SoTienHopLe NUMERIC(18, 2),               -- Số tiền hợp lệ theo quy định
    SoTienTuChoi NUMERIC(18, 2),              -- Số tiền bị từ chối
    SoTienDuyet NUMERIC(18, 2),               -- Số tiền được DNBH duyệt chi trả cuối cùng
    LyDo VARCHAR(255),                        -- Lý do duyệt hoặc từ chối bồi thường
    CONSTRAINT pk_chi_phi_boi_thuong PRIMARY KEY (MaChiPhi),
    CONSTRAINT fk_chi_phi_ycbt FOREIGN KEY (MaYCBT)
        REFERENCES YeuCauBoiThuong(MaYCBT) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE ChiPhiBoiThuong IS 'Bảng kê chi tiết các khoản chi phí bồi thường và kết quả duyệt';

-- 11. Bảng Lịch sử bồi thường (Audit Log)
CREATE TABLE LichSuBoiThuong (
    MaLichSu CHAR(6) NOT NULL,
    MaYCBT CHAR(6) NOT NULL,
    LoaiTacNhan VARCHAR(20) NOT NULL,         -- Employee / System / Insurer
    MaTacNhan VARCHAR(20),                    -- MaNV hoặc hệ thống thực hiện
    TrangThaiCu VARCHAR(50),                  -- Trạng thái trước khi đổi (NULL khi tạo mới)
    TrangThaiMoi VARCHAR(50) NOT NULL,        -- Trạng thái mới được chuyển sang
    GhiChu VARCHAR(255),
    ThoiGianThayDoi TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_lich_su_boi_thuong PRIMARY KEY (MaLichSu),
    CONSTRAINT fk_lich_su_ycbt FOREIGN KEY (MaYCBT)
        REFERENCES YeuCauBoiThuong(MaYCBT) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE LichSuBoiThuong IS 'Nhật ký truy vết toàn bộ vòng đời và lịch sử thay đổi trạng thái hồ sơ';


-- ============================================================================
-- PHẦN 4: TẠO CÁC BẢNG TÍCH HỢP DOANH NGHIỆP BẢO HIỂM (BẬC 3)
-- ============================================================================

-- 12. Bảng Lượt gửi bồi thường sang DNBH
CREATE TABLE LuotGuiBoiThuong (
    MaLuotGui BIGINT GENERATED ALWAYS AS IDENTITY,
    MaYCBT CHAR(6) NOT NULL,
    MaNBH CHAR(6) NOT NULL,
    MaThamChieuNBH VARCHAR(50),               -- Mã tham chiếu hồ sơ do DNBH trả về
    KhoaChongTrungLap VARCHAR(64) NOT NULL,   -- Khóa chống gửi trùng lặp giao dịch
    MaBamDuLieuGui CHAR(64),                  -- Hash kiểm tra tính toàn vẹn payload gửi đi
    LanThu INT NOT NULL DEFAULT 1,            -- Số lần thử gửi API
    TrangThaiGui VARCHAR(30) NOT NULL,        -- Pending / Sent / Acknowledged / Failed
    ThoiGianGui TIMESTAMPTZ,
    ThoiGianThuLaiTiepTheo TIMESTAMPTZ,       -- Thời điểm retry tiếp theo nếu gặp lỗi mạng
    ThoiGianNhanCallback TIMESTAMPTZ,         -- Thời điểm DNBH gọi Webhook phản hồi
    ThongBaoLoi VARCHAR(500),
    CONSTRAINT pk_luot_gui_boi_thuong PRIMARY KEY (MaLuotGui),
    CONSTRAINT uq_luot_gui_chong_trung UNIQUE (KhoaChongTrungLap),
    CONSTRAINT fk_luot_gui_ycbt FOREIGN KEY (MaYCBT)
        REFERENCES YeuCauBoiThuong(MaYCBT) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_luot_gui_nbh FOREIGN KEY (MaNBH)
        REFERENCES NhaBaoHiem(MaNBH) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE LuotGuiBoiThuong IS 'Quản lý các lượt chuyển giao hồ sơ qua API sang DNBH';

-- 13. Bảng Phản hồi nhà bảo hiểm
CREATE TABLE PhanHoiNhaBaoHiem (
    MaPhanHoi BIGINT GENERATED ALWAYS AS IDENTITY,
    MaLuotGui BIGINT NOT NULL,
    QuyetDinh VARCHAR(30) NOT NULL,           -- Approved / Rejected / Partially approved / Need more info
    SoTienDuyet NUMERIC(18, 2),
    SoTienTuChoi NUMERIC(18, 2),
    LyDo VARCHAR(500),                        -- Lý do thẩm định từ DNBH
    ThoiGianNhan TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    DuLieuGoc JSONB NOT NULL,                 -- Nguyên văn dữ liệu JSON phản hồi phục vụ đối soát
    CONSTRAINT pk_phan_hoi_nbh PRIMARY KEY (MaPhanHoi),
    CONSTRAINT fk_phan_hoi_luot_gui FOREIGN KEY (MaLuotGui)
        REFERENCES LuotGuiBoiThuong(MaLuotGui) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE PhanHoiNhaBaoHiem IS 'Kết quả thẩm định và quyết định bồi thường từ DNBH';

-- 14. Bảng Yêu cầu bổ sung thông tin từ DNBH
CREATE TABLE YeuCauBoSungThongTin (
    MaYCBS BIGINT GENERATED ALWAYS AS IDENTITY,
    MaYCBT CHAR(6) NOT NULL,
    MaLuotGui BIGINT,
    NoiDungYeuCau VARCHAR(1000) NOT NULL,     -- Nội dung chứng từ/thông tin DNBH yêu cầu bổ sung
    ThoiGianYeuCau TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    HanHoanThanh DATE,                        -- Hạn chót bổ sung chứng từ
    TrangThaiYCBS VARCHAR(30) NOT NULL DEFAULT 'OPEN', -- Open / Resolved / Expired
    ThoiGianHoanThanh TIMESTAMPTZ,
    CONSTRAINT pk_yeu_cau_bo_sung PRIMARY KEY (MaYCBS),
    CONSTRAINT fk_ycbs_ycbt FOREIGN KEY (MaYCBT)
        REFERENCES YeuCauBoiThuong(MaYCBT) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_ycbs_luot_gui FOREIGN KEY (MaLuotGui)
        REFERENCES LuotGuiBoiThuong(MaLuotGui) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE YeuCauBoSungThongTin IS 'Theo dõi các yêu cầu bổ sung chứng từ từ phía DNBH';

-- 15. Bảng Nhật ký tích hợp (Integration Logs)
CREATE TABLE NhatKyTichHop (
    MaNhatKy BIGINT GENERATED ALWAYS AS IDENTITY,
    MaTuongQuan VARCHAR(64) NOT NULL,         -- Mã liên kết toàn trình giữa request và response
    MaNBH CHAR(6) NOT NULL,
    MaLuotGui BIGINT,
    HuongGiaoDich VARCHAR(10) NOT NULL,       -- Outbound (gửi đi) / Inbound (nhận về)
    DiemCuoiAPI VARCHAR(255) NOT NULL,
    PhuongThucHTTP VARCHAR(10),               -- POST, GET, PUT...
    MaTrangThaiHTTP INT,                      -- 200, 400, 500...
    DuLieuGui JSONB,                          -- Payload gửi đi (che dữ liệu nhạy cảm)
    DuLieuNhan JSONB,                         -- Payload nhận về (che dữ liệu nhạy cảm)
    DoTreMs INT,                              -- Thời gian phản hồi tính bằng mili-giây
    ThoiGianTao TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_nhat_ky_tich_hop PRIMARY KEY (MaNhatKy),
    CONSTRAINT fk_nhat_ky_nbh FOREIGN KEY (MaNBH)
        REFERENCES NhaBaoHiem(MaNBH) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT fk_nhat_ky_luot_gui FOREIGN KEY (MaLuotGui)
        REFERENCES LuotGuiBoiThuong(MaLuotGui) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMENT ON TABLE NhatKyTichHop IS 'Sổ nhật ký ghi vết toàn bộ tương tác kỹ thuật với API nhà bảo hiểm';


-- ============================================================================
-- PHẦN 5: CÁC CHỈ MỤC TỐI ƯU HIỆU NĂNG TRUY VẤN (INDEXES)
-- ============================================================================

-- Chỉ mục lọc danh sách hồ sơ theo trạng thái và nhân viên xử lý (Dashboard chuyên viên)
CREATE INDEX idx_ycbt_trang_thai_nguoi_xu_ly ON YeuCauBoiThuong(TrangThaiYCBT, NguoiXuLy);

-- Chỉ mục tra cứu nhanh theo mã tham chiếu của nhà bảo hiểm
CREATE INDEX idx_ycbt_ma_tham_chieu_nbh ON YeuCauBoiThuong(MaThamChieuNBH);

-- Chỉ mục tìm kiếm hợp đồng theo mã nội bộ và mã DNBH
CREATE INDEX idx_hdbh_so_hop_dong ON HopDongBaoHiem(SoHopDong, SoHopDongNBH);

-- Chỉ mục kiểm tra phát hiện trùng lặp chứng từ theo mã băm SHA-256
CREATE INDEX idx_chung_tu_ma_bam_tep ON ChungTuBoiThuong(MaBamTep);

-- Chỉ mục tìm kiếm chứng từ theo từng hồ sơ bồi thường
CREATE INDEX idx_chung_tu_ma_ycbt ON ChungTuBoiThuong(MaYCBT);

-- Chỉ mục phục vụ tiến trình Worker quét các lượt gửi cần thử lại (Retry Job)
CREATE INDEX idx_luot_gui_thu_lai ON LuotGuiBoiThuong(TrangThaiGui, ThoiGianThuLaiTiepTheo)
    WHERE TrangThaiGui IN ('Pending', 'Failed');

-- Chỉ mục đối soát nhật ký API theo mã tương quan MaTuongQuan
CREATE INDEX idx_nhat_ky_ma_tuong_quan ON NhatKyTichHop(MaTuongQuan);

-- Chỉ mục phân tích thời gian gọi API
CREATE INDEX idx_nhat_ky_thoi_gian_tao ON NhatKyTichHop(ThoiGianTao);

-- Chỉ mục tối ưu truy vấn giám sát thiết bị & phiên đăng nhập
CREATE INDEX idx_phien_tai_khoan_trang_thai ON PhienDangNhap(MaTaiKhoan, TrangThai);
CREATE INDEX idx_phien_trang_thai_hoat_dong ON PhienDangNhap(TrangThai, HoatDongCuoi DESC);
CREATE INDEX idx_phien_thoi_gian_tao ON PhienDangNhap(ThoiGianTao DESC);

COMMIT;
