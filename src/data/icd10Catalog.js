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

/**
 * Từ điển từ khóa đồng nghĩa, cách gọi phổ thông và viết tắt lâm sàng theo mã ICD-10
 * giúp tự động gợi ý mã bệnh chính xác ngay cả khi người dùng nhập chẩn đoán tự do
 */
const ICD10_KEYWORDS_MAP = {
    'A09': ['tieu chay', 'dau bung di ngoai', 'roi loan tieu hoa nhiem khuan', 'viem ruot'],
    'A05.9': ['ngo doc thuc an', 'ngo doc', 'non oi tieu chay'],
    'A97.0': ['sot xuat huyet', 'dengue', 'sxh'],
    'A97.1': ['sot xuat huyet canh bao', 'sot xuat huyet nang', 'sxh canh bao'],
    'B01.9': ['thuy dau', 'trai ra'],
    'B02.9': ['zona', 'gioi leo'],
    'B08.4': ['tay chan mieng', 'tcm'],
    'B18.1': ['viem gan b', 'viem gan sieu vi b', 'hbv'],
    'B34.9': ['sot sieu vi', 'nhiem sieu vi', 'sot virus'],
    'D50.9': ['thieu mau', 'thieu sat'],
    'E03.9': ['suy giap', 'tuyen giap'],
    'E05.9': ['cuong giap', 'basedow', 'buou co'],
    'E11.9': ['tieu duong', 'dai thao duong', 'duong huyet cao'],
    'E78.0': ['mo mau', 'cholesterol cao'],
    'E78.5': ['roi loan mo mau', 'mo mau cao', 'lipid mau'],
    'E79.0': ['acid uric cao', 'tang axit uric'],
    'G43.9': ['dau nua dau', 'migraine'],
    'G44.2': ['dau dau cang thang', 'nhuc dau'],
    'G47.0': ['mat ngu', 'kho ngu', 'roi loan giac ngu'],
    'G56.0': ['ong co tay', 'te tay'],
    'H00.0': ['leo mat', 'chap mat', 'sung mi mat'],
    'H04.1': ['kho mat', 'moi mat'],
    'H10.9': ['dau mat do', 'viem ket mac', 'do mat'],
    'H16.9': ['viem giac mac'],
    'H25.9': ['duc thuy tinh the', 'cuom kho'],
    'H60.9': ['viem tai ngoai', 'dau tai'],
    'H66.0': ['viem tai giua cap', 'chay mu tai'],
    'H66.9': ['viem tai giua', 'u tai dau tai'],
    'H81.1': ['chong mat', 'quay cuong'],
    'H81.9': ['roi loan tien dinh', 'tien dinh', 'chong mat buon non'],
    'I10': ['cao huyet ap', 'tang huyet ap', 'huyet ap cao'],
    'I20.9': ['dau that nguc', 'dau nguc', 'tuc nguc'],
    'I25.9': ['thieu mau co tim', 'benh mach vanh'],
    'I48.9': ['rung nhi', 'roi loan nhip tim', 'tim dap nhanh'],
    'I63.9': ['dot quy', 'nhoi mau nao', 'tai bien mach mau nao'],
    'I83.9': ['suy gian tinh mach', 'gian tinh mach chan'],
    'J00': ['cam lanh', 'cam cum nhe', 'so mui', 'nghet mui', 'viem mui hong'],
    'J01.9': ['viem xoang', 'viem xoang cap', 'dau xoang'],
    'J02.9': ['viem hong', 'dau hong', 'rat hong', 'ho dau hong'],
    'J03.9': ['viem amidan', 'amidan', 'sung amidan'],
    'J04.0': ['viem thanh quan', 'khan tieng', 'mat tieng'],
    'J06.9': ['viem ho hap tren', 'ho sot', 'cam sot', 'viem duong ho hap'],
    'J11.1': ['cum', 'cam cum', 'cum mua', 'sot ho so mui'],
    'J18.9': ['viem phoi', 'ho co dom', 'sot cao kho tho'],
    'J20.9': ['viem phe quan', 'ho keo dai', 'ho phe quan'],
    'J30.4': ['viem mui di ung', 'hat hoi so mui'],
    'J32.9': ['viem xoang man', 'xoang man tinh'],
    'J45.9': ['hen suyen', 'hen phe quan', 'kho tho kho khe'],
    'K01.1': ['rang khon moc lech', 'rang moc ket', 'nho rang khon'],
    'K02.1': ['sau rang', 'sau nga rang', 'dau rang'],
    'K02.9': ['sau rang', 'dau nhuc rang', 'tram rang'],
    'K03.6': ['cao rang', 'voi rang', 'lay cao rang'],
    'K04.0': ['viem tuy rang', 'dieu tri tuy', 'chua tuy rang'],
    'K04.7': ['ap xe rang', 'sung nuou co mu'],
    'K05.0': ['viem nuou', 'viem loi', 'chay mau chan rang'],
    'K05.3': ['viem nha chu', 'nha chu'],
    'K21.0': ['trao nguoc da day thuc quan', 'viem thuc quan trao nguoc', 'gerd'],
    'K21.9': ['trao nguoc da day', 'o chua', 'o nong', 'gerd', 'trao nguoc'],
    'K25.9': ['loet da day', 'viem loet da day', 'loet bao tu'],
    'K29.1': ['viem da day cap', 'dau da day cap', 'dau bao tu cap'],
    'K29.5': ['viem da day man', 'dau da day man tinh', 'dau bao tu man'],
    'K29.7': ['dau da day', 'dau bao tu', 'viem da day', 'viem bao tu', 'dau thuong vi'],
    'K30': ['kho tieu', 'day bung', 'roi loan tieu hoa', 'an khong tieu'],
    'K35.8': ['viem ruot thua', 'dau ruot thua', 'mo ruot thua'],
    'K52.9': ['viem dai trang', 'viem ruot'],
    'K58.9': ['ruot kich thich', 'dai trang co that'],
    'K64.9': ['benh tri', 'tri noi', 'tri ngoai', 'cat tri'],
    'K76.0': ['gan nhiem mo'],
    'K80.2': ['soi mat', 'soi tui mat'],
    'K81.0': ['viem tui mat'],
    'L02.9': ['nhot', 'ap xe da', 'sung tay co mu'],
    'L20.9': ['viem da co dia', 'cham', 'eczema', 'ngua da'],
    'L23.9': ['viem da tiep xuc', 'di ung da'],
    'L30.9': ['viem da', 'noi man do', 'ngua'],
    'L50.0': ['me day di ung', 'noi me day'],
    'L50.9': ['me day', 'noi man ngua'],
    'M10.9': ['gut', 'gout', 'dau ngon chan cai', 'viem khop gut'],
    'M17.9': ['thoai hoa khop goi', 'dau khop goi', 'dau dau goi'],
    'M47.8': ['thoai hoa cot song', 'thoai hoa dot song'],
    'M51.2': ['thoat vi dia dem', 'chen ep day than kinh'],
    'M54.2': ['dau co vai gay', 'moi vai gay', 'dau vai gay'],
    'M54.5': ['dau lung', 'dau that lung', 'dau cot song that lung'],
    'M75.0': ['viem quanh khop vai', 'dau khop vai'],
    'M79.1': ['dau co', 'cang co', 'nhuc moi co'],
    'N20.0': ['soi than', 'tan soi than'],
    'N20.1': ['soi nieu quan'],
    'N30.0': ['viem bang quang', 'tieu buot', 'tieu rat'],
    'N39.0': ['nhiem trung tiet nieu', 'viem duong tiet nieu', 'tieu buot tieu dat'],
    'N76.0': ['viem phu khoa', 'viem am dao'],
    'O21.0': ['om nghen', 'non nghen thai ky'],
    'O24.4': ['tieu duong thai ky', 'dai thao duong thai ky'],
    'O80': ['sinh thuong', 'de thuong'],
    'O82': ['sinh mo', 'de mo', 'mo lay thai'],
    'R10.4': ['dau bung', 'quan bung'],
    'R42': ['hoa mat', 'chong mat', 'choang vang'],
    'R50.9': ['sot cao', 'sot khong ro nguyen nhan', 'sot'],
    'R51': ['dau dau', 'nhuc dau'],
    'S00.9': ['chan thuong dau', 'va dap dau'],
    'S42.0': ['gay xuong don', 'gay vai'],
    'S52.5': ['gay tay', 'gay co tay', 'gay xuong tay', 'gay xuong quay'],
    'S61.9': ['rach tay', 'dut tay', 'vet thuong ban tay', 'khau vet thuong tay'],
    'S82.2': ['gay chan', 'gay xuong chan', 'gay cang chan', 'gay xuong chay'],
    'S83.6': ['bong gan goi', 'gian day chang goi', 'chan thuong khop goi'],
    'S93.4': ['bong gan co chan', 'lat so mi', 'trat co chan', 'bong gan'],
    'T14.1': ['vet thuong ho', 'rach da', 'khau vet thuong', 'tai nan'],
    'T30.0': ['bong', 'phong nuoc soi', 'bong nhiet'],
    'T78.4': ['di ung', 'soc phan ve nhe', 'di ung thuoc', 'di ung thuc an'],
    'Z00.0': ['kham tong quat', 'kham suc khoe dinh ky', 'tam soat'],
    'Z09.8': ['tai kham', 'kham theo doi'],
    'Z34.9': ['kham thai', 'sieu am thai', 'theo doi thai']
};

// Danh sách từ dừng (stop-words) thông dụng trong câu chẩn đoán lâm sàng tiếng Việt
const DIAGNOSIS_STOPWORDS = new Set([
    'benh', 'nhan', 'bi', 'kem', 'theo', 'doi', 'nghi', 'ngo', 'chan', 'doan',
    'nhe', 'nang', 'vua', 'cap', 'tinh', 'man', 'va', 'hoac', 'do', 'co',
    'khong', 'xac', 'dinh', 'khac', 'tai', 'o', 'vung', 'ben', 'trai', 'phai',
    'hai', 'sau', 'khi', 'nhieu', 'it', 'moi', 'ngay', 'tuan', 'thang', 'can',
    'dieu', 'tri', 'ngoai', 'tru', 'noi', 'kham', 'toa', 'bac', 'si'
]);

/**
 * Tách từ sạch không dấu (loại bỏ dấu câu) phục vụ chấm điểm gợi ý ICD-10
 * @param {string} normText Chuỗi đã chuẩn hóa bỏ dấu
 * @returns {string[]}
 */
function tokenizeNormalizedText(normText) {
    return String(normText || '')
        .replace(/[^a-z0-9.\s]/g, ' ')
        .split(/\s+/)
        .map((tok) => tok.trim())
        .filter((tok) => tok.length >= 2);
}

// Tạo bản chỉ mục tiền xử lý (bỏ dấu tiếng Việt) để tìm kiếm nhanh O(n)
const INDEXED_ICD10 = ICD10_CATALOG.map((item) => {
    const rawKeywords = ICD10_KEYWORDS_MAP[item.code] || [];
    const keywordsNorm = rawKeywords.map((kw) => normalizeSearchText(kw)).filter(Boolean);
    const nameNorm = normalizeSearchText(item.name);
    const groupNorm = normalizeSearchText(item.group);
    const nameTokens = new Set(tokenizeNormalizedText(nameNorm));
    const keywordTokens = new Set(keywordsNorm.flatMap((kw) => tokenizeNormalizedText(kw)));

    return {
        ...item,
        _codeNorm: normalizeSearchText(item.code),
        _nameNorm: nameNorm,
        _groupNorm: groupNorm,
        _keywordsNorm: keywordsNorm,
        _nameTokens: nameTokens,
        _keywordTokens: keywordTokens
    };
});

/**
 * Tìm kiếm mã bệnh ICD-10 theo từ khóa (hỗ trợ mã, tên bệnh có/không dấu, nhóm bệnh và từ đồng nghĩa)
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
            const haystack = `${entry._codeNorm} ${entry._nameNorm} ${entry._groupNorm} ${entry._keywordsNorm.join(' ')}`;
            const matchesAll = tokens.every((tok) => haystack.includes(tok));
            if (!matchesAll) continue;

            // Xếp hạng ưu tiên: khớp chính xác mã > khớp tiền tố mã > khớp tên bệnh > khớp từ khóa > khớp nhóm bệnh
            let score = 0;
            if (entry._codeNorm === kw) score = 100;
            else if (entry._codeNorm.startsWith(kw)) score = 80;
            else if (entry._codeNorm.includes(kw)) score = 60;
            else if (entry._nameNorm.startsWith(kw)) score = 50;
            else if (entry._nameNorm.includes(kw)) score = 40;
            else if (entry._keywordsNorm.some((k) => k.includes(kw))) score = 35;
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
 * Tự động đoán và gợi ý các mã ICD-10 phù hợp nhất từ nội dung chẩn đoán tự do của người dùng
 * @param {string} [diagnosisText=''] Nội dung chẩn đoán (tiếng Việt có/không dấu hoặc kèm mã bệnh)
 * @param {number} [limit=5] Số lượng gợi ý tối đa
 * @returns {Array<{ code: string, name: string, group: string, score: number, confidence: 'high'|'medium'|'low' }>}
 */
function suggestIcd10FromDiagnosis(diagnosisText = '', limit = 5) {
    try {
        const safeLimit = Math.max(1, Math.min(Number(limit) || 5, 15));
        const normInput = normalizeSearchText(diagnosisText);
        if (!normInput || normInput.length < 2) {
            return [];
        }

        const rawTokens = tokenizeNormalizedText(normInput);
        const meaningfulTokens = rawTokens.filter((tok) => !DIAGNOSIS_STOPWORDS.has(tok));
        const activeTokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;

        // Tạo các cặp từ liên tiếp (bigram) để ưu tiên khớp cụm từ chuyên môn (VD: "dau da", "da day", "sot xuat")
        const bigrams = [];
        for (let i = 0; i < rawTokens.length - 1; i += 1) {
            bigrams.push(`${rawTokens[i]} ${rawTokens[i + 1]}`);
        }

        const scored = [];

        for (const entry of INDEXED_ICD10) {
            let score = 0;

            // 1. Kiểm tra nếu người dùng gõ trực tiếp mã ICD-10 trong chuỗi chẩn đoán
            if (entry._codeNorm === normInput) {
                score += 120;
            } else if (rawTokens.includes(entry._codeNorm)) {
                score += 90;
            }

            // 2. Khớp cụm từ trực tiếp với tên bệnh chuẩn hoặc danh sách từ khóa đồng nghĩa
            if (entry._nameNorm === normInput) {
                score += 100;
            } else if (entry._nameNorm.includes(normInput) && normInput.length >= 4) {
                score += 65;
            } else if (normInput.includes(entry._nameNorm) && entry._nameNorm.length >= 4) {
                score += 60;
            }

            let bestKeywordPhraseBonus = 0;
            for (const kwPhrase of entry._keywordsNorm) {
                if (kwPhrase === normInput) {
                    bestKeywordPhraseBonus = Math.max(bestKeywordPhraseBonus, 95);
                } else if (normInput.includes(kwPhrase) && kwPhrase.length >= 4) {
                    bestKeywordPhraseBonus = Math.max(bestKeywordPhraseBonus, 60 + Math.min(kwPhrase.length, 20));
                } else if (kwPhrase.includes(normInput) && normInput.length >= 4) {
                    bestKeywordPhraseBonus = Math.max(bestKeywordPhraseBonus, 50);
                }
            }
            score += bestKeywordPhraseBonus;

            // 3. Khớp cụm 2 từ liên tiếp (bigram)
            let bigramHits = 0;
            for (const bg of bigrams) {
                if (entry._nameNorm.includes(bg) || entry._keywordsNorm.some((kw) => kw.includes(bg))) {
                    bigramHits += 1;
                }
            }
            score += Math.min(bigramHits * 20, 60);

            // 4. Chấm điểm theo từng từ khóa có nghĩa khớp trên tên bệnh và từ đồng nghĩa
            let matchedCount = 0;
            for (const tok of activeTokens) {
                if (entry._nameTokens.has(tok)) {
                    score += 18;
                    matchedCount += 1;
                } else if (entry._keywordTokens.has(tok)) {
                    score += 15;
                    matchedCount += 1;
                } else if (tok.length >= 3 && (entry._nameNorm.includes(tok) || entry._keywordsNorm.some((kw) => kw.includes(tok)))) {
                    score += 8;
                    matchedCount += 1;
                }
            }

            // Thưởng thêm nếu khớp hầu hết các từ quan trọng người dùng nhập
            if (activeTokens.length > 0 && matchedCount > 0) {
                const coverage = matchedCount / activeTokens.length;
                score += Math.round(coverage * 20);
            }

            if (score >= 22) {
                const confidence = score >= 75 ? 'high' : score >= 45 ? 'medium' : 'low';
                scored.push({
                    code: entry.code,
                    name: entry.name,
                    group: entry.group,
                    score,
                    confidence
                });
            }
        }

        scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
        return scored.slice(0, safeLimit);
    } catch (error) {
        console.error('[icd10Catalog] Lỗi khi gợi ý mã ICD-10 từ chẩn đoán:', error.message);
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
    suggestIcd10FromDiagnosis,
    findIcd10ByCode
};
