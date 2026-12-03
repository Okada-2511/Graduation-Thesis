/**
 * @file icd10Catalog.js
 * @description Danh mục mã bệnh ICD-10 chuẩn hóa (WHO / Bộ Y tế) phục vụ tra cứu và chọn mã bệnh
 *              trên biểu mẫu nộp hồ sơ bồi thường bảo hiểm sức khỏe.
 *              Bao phủ toàn bộ mã bệnh trong dữ liệu mẫu và các mã phổ biến theo từng chuyên khoa.
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu để hỗ trợ tìm kiếm linh hoạt
 * @param {string} value Chuỗi đầu vào
 * @returns {string} Chuỗi đã bỏ dấu và chuyển chữ thường
 */
function normalizeSearchText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();
}

/**
 * Danh mục mã bệnh ICD-10 quy định sẵn (Mã, Tên bệnh chuẩn tiếng Việt, Nhóm bệnh)
 * @type {Array<{ code: string, name: string, group: string }>}
 */
const ICD10_CATALOG = [
    // --- Nhóm A00-B99: Bệnh nhiễm trùng và ký sinh trùng ---
    { code: 'A09', name: 'Viêm dạ dày ruột và viêm đại tràng do nhiễm trùng', group: 'Nhiễm trùng' },
    { code: 'A04.9', name: 'Nhiễm khuẩn đường ruột, không xác định', group: 'Nhiễm trùng' },
    { code: 'A05.9', name: 'Ngộ độc thực phẩm do vi khuẩn, không xác định', group: 'Nhiễm trùng' },
    { code: 'A97.0', name: 'Sốt xuất huyết Dengue không có dấu hiệu cảnh báo', group: 'Nhiễm trùng' },
    { code: 'A97.1', name: 'Sốt xuất huyết Dengue có dấu hiệu cảnh báo', group: 'Nhiễm trùng' },
    { code: 'B01.9', name: 'Thủy đậu không có biến chứng', group: 'Nhiễm trùng' },
    { code: 'B02.9', name: 'Zona thần kinh không có biến chứng', group: 'Nhiễm trùng' },
    { code: 'B08.4', name: 'Bệnh tay chân miệng (Viêm miệng mụn nước kèm phát ban)', group: 'Nhiễm trùng' },
    { code: 'B18.1', name: 'Viêm gan virus B mạn tính không có tác nhân delta', group: 'Nhiễm trùng' },
    { code: 'B34.9', name: 'Nhiễm virus, không xác định', group: 'Nhiễm trùng' },

    // --- Nhóm D50-D89 & E00-E90: Nội tiết, chuyển hóa & huyết học ---
    { code: 'D50.9', name: 'Thiếu máu do thiếu sắt, không xác định', group: 'Huyết học' },
    { code: 'E03.9', name: 'Suy giáp, không xác định', group: 'Nội tiết' },
    { code: 'E05.9', name: 'Cường giáp (Nhiễm độc giáp), không xác định', group: 'Nội tiết' },
    { code: 'E11.9', name: 'Đái tháo đường týp 2 không có biến chứng', group: 'Nội tiết' },
    { code: 'E78.0', name: 'Tăng cholesterol máu đơn thuần', group: 'Nội tiết' },
    { code: 'E78.5', name: 'Rối loạn chuyển hóa lipid máu, không xác định', group: 'Nội tiết' },
    { code: 'E79.0', name: 'Tăng acid uric máu không có dấu hiệu viêm khớp', group: 'Nội tiết' },

    // --- Nhóm G00-G99: Bệnh hệ thần kinh ---
    { code: 'G43.9', name: 'Đau nửa đầu (Migraine), không xác định', group: 'Thần kinh' },
    { code: 'G44.2', name: 'Đau đầu do căng thẳng', group: 'Thần kinh' },
    { code: 'G47.0', name: 'Rối loạn bắt đầu và duy trì giấc ngủ (Mất ngủ)', group: 'Thần kinh' },
    { code: 'G56.0', name: 'Hội chứng ống cổ tay', group: 'Thần kinh' },

    // --- Nhóm H00-H95: Mắt và Tai - Mũi - Họng ---
    { code: 'H00.0', name: 'Lẹo mắt và các tình trạng viêm sâu khác của mí mắt', group: 'Mắt' },
    { code: 'H04.1', name: 'Hội chứng khô mắt và rối loạn tuyến lệ khác', group: 'Mắt' },
    { code: 'H10.9', name: 'Viêm kết mạc, không xác định', group: 'Mắt' },
    { code: 'H16.9', name: 'Viêm giác mạc, không xác định', group: 'Mắt' },
    { code: 'H25.9', name: 'Đục thủy tinh thể tuổi già, không xác định', group: 'Mắt' },
    { code: 'H60.9', name: 'Viêm tai ngoài, không xác định', group: 'Tai - Mũi - Họng' },
    { code: 'H66.0', name: 'Viêm tai giữa có mủ cấp tính', group: 'Tai - Mũi - Họng' },
    { code: 'H66.9', name: 'Viêm tai giữa, không xác định', group: 'Tai - Mũi - Họng' },
    { code: 'H81.1', name: 'Chóng mặt kịch phát lành tính', group: 'Tai - Mũi - Họng' },
    { code: 'H81.9', name: 'Rối loạn chức năng tiền đình, không xác định', group: 'Tai - Mũi - Họng' },

    // --- Nhóm I00-I99: Bệnh hệ tuần hoàn / Tim mạch ---
    { code: 'I10', name: 'Tăng huyết áp vô căn (nguyên phát)', group: 'Tim mạch' },
    { code: 'I20.9', name: 'Đau thắt ngực, không xác định', group: 'Tim mạch' },
    { code: 'I25.9', name: 'Bệnh tim thiếu máu cục bộ mạn tính, không xác định', group: 'Tim mạch' },
    { code: 'I48.9', name: 'Rung nhĩ và cuồng nhĩ, không xác định', group: 'Tim mạch' },
    { code: 'I63.9', name: 'Nhồi máu não, không xác định', group: 'Tim mạch' },
    { code: 'I83.9', name: 'Giãn tĩnh mạch chi dưới không loét hoặc viêm', group: 'Tim mạch' },

    // --- Nhóm J00-J99: Bệnh hệ hô hấp ---
    { code: 'J00', name: 'Viêm mũi họng cấp tính (Cảm lạnh thông thường)', group: 'Hô hấp' },
    { code: 'J01.9', name: 'Viêm xoang cấp tính, không xác định', group: 'Hô hấp' },
    { code: 'J02.9', name: 'Viêm họng cấp tính, không xác định', group: 'Hô hấp' },
    { code: 'J03.9', name: 'Viêm amidan cấp tính, không xác định', group: 'Hô hấp' },
    { code: 'J04.0', name: 'Viêm thanh quản cấp tính', group: 'Hô hấp' },
    { code: 'J06.9', name: 'Nhiễm trùng đường hô hấp trên cấp tính, không xác định', group: 'Hô hấp' },
    { code: 'J11.1', name: 'Cúm có biểu hiện hô hấp khác, không xác định virus', group: 'Hô hấp' },
    { code: 'J18.9', name: 'Viêm phổi, không xác định tác nhân', group: 'Hô hấp' },
    { code: 'J20.9', name: 'Viêm phế quản cấp tính, không xác định', group: 'Hô hấp' },
    { code: 'J30.4', name: 'Viêm mũi dị ứng, không xác định', group: 'Hô hấp' },
    { code: 'J32.9', name: 'Viêm xoang mạn tính, không xác định', group: 'Hô hấp' },
    { code: 'J45.9', name: 'Hen phế quản, không xác định', group: 'Hô hấp' },

    // --- Nhóm K00-K14: Nha khoa / Răng Hàm Mặt ---
    { code: 'K01.1', name: 'Răng mọc kẹt', group: 'Nha khoa' },
    { code: 'K02.1', name: 'Sâu ngà răng', group: 'Nha khoa' },
    { code: 'K02.9', name: 'Sâu răng, không xác định', group: 'Nha khoa' },
    { code: 'K03.6', name: 'Mảng bám trên răng (cao răng)', group: 'Nha khoa' },
    { code: 'K04.0', name: 'Viêm tủy răng cấp tính', group: 'Nha khoa' },
    { code: 'K04.7', name: 'Áp xe quanh chóp răng không có lỗ dò', group: 'Nha khoa' },
    { code: 'K05.0', name: 'Viêm lợi cấp tính', group: 'Nha khoa' },
    { code: 'K05.3', name: 'Viêm nha chu mạn tính', group: 'Nha khoa' },

    // --- Nhóm K20-K93: Bệnh hệ tiêu hóa ---
    { code: 'K21.0', name: 'Trào ngược dạ dày - thực quản có viêm thực quản', group: 'Tiêu hóa' },
    { code: 'K21.9', name: 'Trào ngược dạ dày - thực quản không có viêm thực quản', group: 'Tiêu hóa' },
    { code: 'K25.9', name: 'Loét dạ dày, không xác định cấp hay mạn tính', group: 'Tiêu hóa' },
    { code: 'K29.1', name: 'Viêm dạ dày cấp tính khác', group: 'Tiêu hóa' },
    { code: 'K29.5', name: 'Viêm dạ dày mạn tính, không xác định', group: 'Tiêu hóa' },
    { code: 'K29.7', name: 'Viêm dạ dày, không xác định', group: 'Tiêu hóa' },
    { code: 'K30', name: 'Rối loạn tiêu hóa chức năng (Khó tiêu)', group: 'Tiêu hóa' },
    { code: 'K35.8', name: 'Viêm ruột thừa cấp tính, không xác định', group: 'Tiêu hóa' },
    { code: 'K52.9', name: 'Viêm dạ dày ruột và đại tràng không nhiễm trùng', group: 'Tiêu hóa' },
    { code: 'K58.9', name: 'Hội chứng ruột kích thích không kèm tiêu chảy', group: 'Tiêu hóa' },
    { code: 'K64.9', name: 'Bệnh trĩ, không xác định', group: 'Tiêu hóa' },
    { code: 'K76.0', name: 'Gan nhiễm mỡ không do rượu', group: 'Tiêu hóa' },
    { code: 'K80.2', name: 'Sỏi túi mật không viêm túi mật', group: 'Tiêu hóa' },
    { code: 'K81.0', name: 'Viêm túi mật cấp tính', group: 'Tiêu hóa' },

    // --- Nhóm L00-L99: Da liễu ---
    { code: 'L02.9', name: 'Áp xe da, nhọt và nhọt cụm, không xác định', group: 'Da liễu' },
    { code: 'L20.9', name: 'Viêm da cơ địa, không xác định', group: 'Da liễu' },
    { code: 'L23.9', name: 'Viêm da tiếp xúc dị ứng, nguyên nhân không xác định', group: 'Da liễu' },
    { code: 'L30.9', name: 'Viêm da, không xác định', group: 'Da liễu' },
    { code: 'L50.0', name: 'Mày đay dị ứng', group: 'Da liễu' },
    { code: 'L50.9', name: 'Mày đay, không xác định', group: 'Da liễu' },

    // --- Nhóm M00-M99: Cơ xương khớp ---
    { code: 'M10.9', name: 'Bệnh Gút (Gout), không xác định', group: 'Cơ xương khớp' },
    { code: 'M17.9', name: 'Thoái hóa khớp gối, không xác định', group: 'Cơ xương khớp' },
    { code: 'M47.8', name: 'Thoái hóa cột sống khác', group: 'Cơ xương khớp' },
    { code: 'M51.2', name: 'Thoát vị đĩa đệm gian đốt sống khác', group: 'Cơ xương khớp' },
    { code: 'M54.2', name: 'Đau vùng cổ vai gáy', group: 'Cơ xương khớp' },
    { code: 'M54.5', name: 'Đau thắt lưng', group: 'Cơ xương khớp' },
    { code: 'M75.0', name: 'Viêm quanh khớp vai (Đông cứng khớp vai)', group: 'Cơ xương khớp' },
    { code: 'M79.1', name: 'Đau cơ', group: 'Cơ xương khớp' },

    // --- Nhóm N00-N99: Tiết niệu & Sinh dục ---
    { code: 'N20.0', name: 'Sỏi thận', group: 'Tiết niệu' },
    { code: 'N20.1', name: 'Sỏi niệu quản', group: 'Tiết niệu' },
    { code: 'N30.0', name: 'Viêm bàng quang cấp tính', group: 'Tiết niệu' },
    { code: 'N39.0', name: 'Nhiễm khuẩn đường tiết niệu không xác định vị trí', group: 'Tiết niệu' },
    { code: 'N76.0', name: 'Viêm âm đạo cấp tính', group: 'Sản phụ khoa' },

    // --- Nhóm O00-O99: Thai sản ---
    { code: 'O21.0', name: 'Nôn nghén nhẹ trong thai kỳ', group: 'Thai sản' },
    { code: 'O24.4', name: 'Đái tháo đường thai kỳ', group: 'Thai sản' },
    { code: 'O80', name: 'Đẻ thường một thai', group: 'Thai sản' },
    { code: 'O82', name: 'Sinh mổ lấy thai (Đẻ một thai bằng mổ lấy thai)', group: 'Thai sản' },

    // --- Nhóm R00-R99: Triệu chứng lâm sàng ---
    { code: 'R10.4', name: 'Đau bụng khác và không xác định', group: 'Triệu chứng' },
    { code: 'R42', name: 'Hoa mắt, chóng mặt', group: 'Triệu chứng' },
    { code: 'R50.9', name: 'Sốt không rõ nguyên nhân', group: 'Triệu chứng' },
    { code: 'R51', name: 'Đau đầu', group: 'Triệu chứng' },

    // --- Nhóm S00-T98: Chấn thương & Tai nạn ---
    { code: 'S00.9', name: 'Tổn thương nông ở đầu, không xác định', group: 'Chấn thương' },
    { code: 'S42.0', name: 'Gãy xương đòn', group: 'Chấn thương' },
    { code: 'S52.5', name: 'Gãy đầu dưới xương quay', group: 'Chấn thương' },
    { code: 'S61.9', name: 'Vết thương hở ở cổ tay và bàn tay', group: 'Chấn thương' },
    { code: 'S82.2', name: 'Gãy thân xương chày', group: 'Chấn thương' },
    { code: 'S83.6', name: 'Bong gân và căng cơ các phần khác của khớp gối', group: 'Chấn thương' },
    { code: 'S93.4', name: 'Bong gân và căng cơ cổ chân', group: 'Chấn thương' },
    { code: 'T14.1', name: 'Vết thương hở ở vùng cơ thể không xác định', group: 'Chấn thương' },
    { code: 'T30.0', name: 'Bỏng ở vùng cơ thể không xác định, độ không xác định', group: 'Chấn thương' },
    { code: 'T78.4', name: 'Dị ứng, không xác định', group: 'Chấn thương' },

    // --- Nhóm Z00-Z99: Khám sức khỏe & theo dõi ---
    { code: 'Z00.0', name: 'Khám sức khỏe tổng quát', group: 'Khám định kỳ' },
    { code: 'Z09.8', name: 'Khám theo dõi sau điều trị các tình trạng khác', group: 'Khám định kỳ' },
    { code: 'Z34.9', name: 'Theo dõi thai nghén bình thường, không xác định', group: 'Thai sản' }
];

// Tạo bản chỉ mục tiền xử lý (bỏ dấu tiếng Việt) để tìm kiếm nhanh O(n)
const INDEXED_ICD10 = ICD10_CATALOG.map((item) => ({
    ...item,
    _codeNorm: normalizeSearchText(item.code),
    _nameNorm: normalizeSearchText(item.name),
    _groupNorm: normalizeSearchText(item.group)
}));

/**
 * Tìm kiếm mã bệnh ICD-10 theo từ khóa (hỗ trợ mã, tên bệnh có/không dấu, nhóm bệnh)
 * @param {string} [keyword=''] Từ khóa tra cứu
 * @param {number} [limit=20] Số lượng kết quả tối đa trả về
 * @returns {Array<{ code: string, name: string, group: string }>}
 */
function searchIcd10(keyword = '', limit = 20) {
    try {
        const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 200));
        const kw = normalizeSearchText(keyword);

        if (!kw) {
            return INDEXED_ICD10.slice(0, safeLimit).map(({ code, name, group }) => ({
                code,
                name,
                group
            }));
        }

        const tokens = kw.split(/\s+/).filter(Boolean);
        const scored = [];

        for (const entry of INDEXED_ICD10) {
            const haystack = `${entry._codeNorm} ${entry._nameNorm} ${entry._groupNorm}`;
            const matchesAll = tokens.every((tok) => haystack.includes(tok));
            if (!matchesAll) continue;

            // Xếp hạng ưu tiên: khớp chính xác mã > khớp tiền tố mã > khớp tên bệnh > khớp nhóm bệnh
            let score = 0;
            if (entry._codeNorm === kw) score = 100;
            else if (entry._codeNorm.startsWith(kw)) score = 80;
            else if (entry._codeNorm.includes(kw)) score = 60;
            else if (entry._nameNorm.startsWith(kw)) score = 50;
            else if (entry._nameNorm.includes(kw)) score = 40;
            else score = 20;

            scored.push({ entry, score });
        }

        scored.sort((a, b) => b.score - a.score || a.entry.code.localeCompare(b.entry.code));

        return scored.slice(0, safeLimit).map(({ entry }) => ({
            code: entry.code,
            name: entry.name,
            group: entry.group
        }));
    } catch (error) {
        console.error('[icd10Catalog] Lỗi khi tìm kiếm danh mục ICD-10:', error.message);
        return [];
    }
}

/**
 * Tìm một mục ICD-10 theo mã chính xác
 * @param {string} code Mã bệnh ICD-10 (VD: K29.7)
 * @returns {{ code: string, name: string, group: string }|null}
 */
function findIcd10ByCode(code) {
    try {
        const target = String(code || '').trim().toUpperCase();
        if (!target) return null;
        const found = ICD10_CATALOG.find((item) => item.code.toUpperCase() === target);
        return found ? { ...found } : null;
    } catch (error) {
        console.error('[icd10Catalog] Lỗi khi tra cứu mã ICD-10:', error.message);
        return null;
    }
}

module.exports = {
    ICD10_CATALOG,
    searchIcd10,
    findIcd10ByCode
};
