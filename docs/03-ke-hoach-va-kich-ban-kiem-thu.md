# Kế hoạch & Kịch bản kiểm thử: Hồ sơ bồi thường, Liên thông DNBH, Log API, Import danh mục

> **Đối tượng kiểm thử:** Affina Reimbursement Portal (`SystemKLTN`), backend Express + PostgreSQL, giao diện `public/`.
> **Tài liệu nghiệp vụ tham chiếu:** [01 – Hồ sơ bồi thường](01-tai-lieu-nghiep-vu-ho-so-boi-thuong.md), [02 – Lịch sử, Liên thông DNBH, Log API](02-tai-lieu-lich-su-lien-thong-logapi.md).
> **Tệp mẫu Import:** `docs/test-samples/` (sinh bằng `node scripts/generate_import_test_samples.js`).
> **Ký hiệu cột "Đã chạy":** ✔ = kết quả mong đợi đã được xác nhận bằng cách gọi trực tiếp service trên bản sao CSDL seed (06/12/2026); 🖐 = cần kiểm thử thủ công trên giao diện/HTTP; ⚠ = kết quả thực tế **khác** nghiệp vụ mong đợi (lỗi, xem [mục 9](#9-danh-sách-lỗi-phát-hiện-khi-kiểm-thử)).

---

## 1. Phạm vi & chiến lược

| Hạng mục | Trong phạm vi | Ngoài phạm vi |
|---|---|---|
| Chức năng | Tạo/sửa hồ sơ, chứng từ & SHA-256, tiền kiểm, gửi DNBH, kết quả DNBH, lịch sử, liên thông, log API, Import 3 danh mục, phân quyền theo vai trò | Dashboard KPI, quản trị tài khoản, giám sát phiên, Export danh mục |
| Mức kiểm thử | Chức năng (black-box) qua UI và API; kiểm tra dữ liệu DB sau mỗi bước | Hiệu năng, bảo mật xâm nhập |
| Kỹ thuật | Phân vùng tương đương, giá trị biên (dung sai 1đ, ngày hiệu lực), bảng quyết định (trạng thái × thao tác), chuyển trạng thái, kiểm thử đầu-cuối | |

**Tiêu chí đạt:** 100% TC nhóm 1–7 chạy; mọi TC ✔ cho kết quả đúng như mô tả; các lỗi ⚠ được ghi nhận vào danh sách lỗi.

---

## 2. Chuẩn bị môi trường

> [!IMPORTANT]
> Các TC **thay đổi dữ liệu** (trạng thái hồ sơ, khoản mục, danh mục, khách hàng). Hãy chạy trên một CSDL kiểm thử riêng dựng từ seed, **không** chạy trên `Insurance_VI` đang dùng. Mã hồ sơ/hợp đồng trong tài liệu này theo `seed_data_vi.sql` (khác DB hiện tại ở một điểm: `POL001` có số HĐ `AFF-BAOVIET-2026-001` thay vì `AFF-BV-2026-001`; tên đăng nhập `catalog_minh`, `claims_okada` thay vì `catalog`, `claims`).

1. Tạo CSDL kiểm thử và nạp dữ liệu (PowerShell, cần `psql` trong PATH):

```powershell
psql -U postgres -c "CREATE DATABASE insurance_vi_test"
```

```powershell
psql -U postgres -d insurance_vi_test -f init_schema_vi.sql
```

```powershell
psql -U postgres -d insurance_vi_test -f seed_data_vi.sql
```

2. Đổi `DB_NAME=insurance_vi_test` trong `.env`, chạy `npm start`, mở `http://localhost:3000`.
3. Muốn **làm lại từ đầu** một nhóm TC: chạy lại 2 lệnh `init_schema_vi.sql` + `seed_data_vi.sql` (script có `DROP TABLE` nên chạy lại được).
4. Tài khoản kiểm thử (mật khẩu theo `seed_data_vi.sql`):

| Tài khoản | Vai trò | Dùng cho |
|---|---|---|
| `admin` | ROL001 Quản trị viên | Toàn bộ |
| `catalog_minh` | ROL002 Nhân viên danh mục | Import danh mục; kiểm thử bị chặn thẩm định |
| `claims_okada` | ROL003 Thẩm định sơ bộ | Luồng hồ sơ |
| `senior_tuan` | ROL004 Thẩm định cao cấp | Luồng hồ sơ, xác thực chứng từ |
| *(tạo mới)* | ROL005 CSKH | TC-RBAC-04: tạo bằng `admin` ở tab Cấu hình |

5. **Khi kiểm thử API** (Postman/curl): đăng nhập `POST /api/auth/login` để lấy token và gửi `Authorization: Bearer <token>`. Không có token hợp lệ thì API trả 401 (DEF-05 đã sửa).

**Dữ liệu seed hay dùng:**

| Mã | Đặc điểm |
|---|---|
| CLM001 | `Approved` trong seed (DB `Insurance_VI` hiện tại đang để `Received`); CLM030 thì ngược lại |
| CLM002 | `Approved` |
| CLM008 | `Partially_Approved` |
| CLM012 | `Rejected` |
| CLM015 | `Need_More_Info`, có 2 yêu cầu bổ sung `Open`, 1 lượt gửi |
| CLM019 / CLM020 | `Failed_Submission` (CLM019 đã 2 lượt `Failed`) |
| CLM021 – CLM024 | `Submitted` (chờ kết quả DNBH) |
| CLM025 – CLM027 | `Pending_Verification` |
| CLM028, CLM029 | `Received`, chưa từng gửi |
| POL002 | EFFECTIVE 2026-02-01 → 2027-01-31 (PVI) |
| POL024 | **SUSPENDED** |
| POL028 | **EXPIRED** 2025-01-01 → 2025-12-31 |

---

## 3. Nhóm 1 – Tạo mới & chỉnh sửa hồ sơ (TC-CLM)

| Mã TC | Mục tiêu | Tiền điều kiện / Dữ liệu | Các bước | Kết quả mong đợi (UI / DB) | Đã chạy |
|---|---|---|---|---|:-:|
| TC-CLM-01 | Tạo hồ sơ **Nội trú** hợp lệ, 3 khoản mục | `claims_okada`; POL001, HCP001, ICD `K35.8`, ngày khám 10/06/2026, nhập viện 10/06, xuất viện 13/06; khoản: Tiền phòng 3.000.000 (IN_ROOM), Phẫu thuật 8.000.000, Thuốc 1.000.000 | Tab *Nộp hồ sơ mới* → nhập → *Nộp hồ sơ* | Toast "Khởi tạo hồ sơ bồi thường CLM-YYYYMMDD-nnnn thành công."; chuyển sang chi tiết hồ sơ. DB: `YeuCauBoiThuong` mới `CLMnnn`, `TrangThaiYCBT='Received'`, `SoTienYeuCau=12.000.000`, `NguoiTao=EMP003`; `HoSoYTe` `MEDnnn`, `LoaiDieuTri='INPATIENT'`; 3 dòng `ChiPhiBoiThuong` với `SoTienHopLe = SoTienYeuCau`, `SoTienDuyet/TuChoi/LyDo = NULL`; 1 dòng `LichSuBoiThuong` Employee `NULL→Received` | ✔ |
| TC-CLM-02 | Tạo hồ sơ Ngoại trú / Nha khoa / Thai sản | POL002 + `J06.9` (OUTPATIENT); POL004 + `K04.0` (DENTAL); POL030 + `O80` (MATERNITY) | Tạo 3 hồ sơ | Mỗi hồ sơ `Received`; `LoaiYCBT` = `HoSoYTe.LoaiDieuTri` = loại đã chọn | 🖐 |
| TC-CLM-03 | Chuẩn hóa mã ICD khi lưu | Gọi API `POST /api/portal/claims` với `diagnosisCode: "k35.8"` | Gửi request | `HoSoYTe.MaChanDoan = 'K35.8'` | ✔ |
| TC-CLM-04 | Kiểm tra bắt buộc trên form | Bỏ trống lần lượt: Hợp đồng, CSYT, ICD, Chẩn đoán, Ngày khám; khoản mục số tiền 0 | Bấm *Nộp hồ sơ* | Toast cảnh báo tương ứng (vd "Vui lòng thêm ít nhất một khoản mục chi phí hợp lệ lớn hơn 0 đ."); không gọi API, không có bản ghi mới | 🖐 |
| TC-CLM-05 | Lỗi API khi tạo | (a) `policyId: "POL999"`; (b) thiếu `providerId` | Gọi API | (a) 404 "Không tìm thấy hợp đồng bảo hiểm với mã POL999"; (b) 400 "Vui lòng chọn Cơ sở y tế khám/điều trị hợp lệ."; không ghi DB (ROLLBACK) | ✔ |
| TC-CLM-06 | Sửa hồ sơ `Received` | Hồ sơ của TC-CLM-01 | *Chỉnh sửa* → đổi mô tả, thêm 1 khoản 500.000 → *Lưu* | Trạng thái vẫn `Received`; `SoTienYeuCau = 12.500.000`; khoản mới `EXPnnn`; lịch sử "Cập nhật thông tin hồ sơ bồi thường; tổng tiền 12.000.000 đ → 12.500.000 đ; 4 khoản mục chi phí" | 🖐 |
| TC-CLM-07 | Sửa hồ sơ `PreValidationOk` → bắt buộc tiền kiểm lại | Hồ sơ đã đạt tiền kiểm (sau TC-VAL-10) | Sửa Tiền phòng 3.000.000 → 3.500.000 | Trạng thái → **`Received`**; `SoTienYeuCau = 12.500.000`; lịch sử `PreValidationOk → Received`, ghi chú kết thúc "...; chuyển về Mới tiếp nhận để tiền kiểm lại" | ✔ |
| TC-CLM-08 | Sửa hồ sơ `NeedMoreInfo` (DB lưu `Need_More_Info`) | CLM016 | Đổi mô tả → Lưu | Thành công; `TrangThaiYCBT` được ghi lại thành `NeedMoreInfo` | 🖐 |
| TC-CLM-09 | Sửa hồ sơ `FailedSubmission` | CLM020 | Đổi ICD → `K01.0` → Lưu | Thành công; trạng thái `FailedSubmission` | 🖐 |
| TC-CLM-10 | Xóa và thay khoản mục khi sửa | Hồ sơ `Received` có 3 khoản | Bỏ 1 khoản, thêm 1 khoản → Lưu | Khoản bị bỏ bị `DELETE`; khoản mới được thêm; tổng tiền tính lại | 🖐 |
| TC-CLM-11 | **Chặn sửa** ở 5 trạng thái cấm | CLM025 (Pending_Verification), CLM021 (Submitted), CLM002 (Approved), CLM008 (Partially_Approved), CLM012 (Rejected) | (a) Mở chi tiết; (b) gọi `PUT /api/portal/claims/:id` | (a) Nút *Chỉnh sửa* **ẩn**; (b) **400** `Hồ sơ CLMxxx đang ở trạng thái "<Mã chuẩn hóa>" (đã gửi DNBH hoặc đã chốt kết quả thẩm định) nên không thể chỉnh sửa.`; DB không đổi | ✔ (CLM025, PartiallyApproved) |
| TC-CLM-12 | Lỗi dữ liệu khi sửa | Hồ sơ `Received` | (a) `policyId: "POL999"`; (b) `expenses: []` | (a) 404 "Không tìm thấy hợp đồng bảo hiểm với mã POL999."; (b) 400 "Bảng kê chi phí phải có ít nhất 1 khoản mục hợp lệ." | ✔ |
| TC-CLM-13 | Đổi hợp đồng khi sửa → đổi DNBH | Hồ sơ `Received` trên POL001 (BAOVIET) | Đổi sang POL002 (PVI) → Lưu | `MaHDBH='POL002'`, `MaNBH='INS002'` | 🖐 |
| TC-CLM-14 | Lọc & tìm kiếm danh sách | – | Lọc *Cần bổ sung*; tìm "AFF-PVI"; tìm tên khách hàng | Lọc ra cả `Need_More_Info` và `NeedMoreInfo`; tìm theo số HĐ/tên KH/số hồ sơ | 🖐 |
| TC-CLM-15 | Xuất Excel/CSV theo bộ lọc | Lọc *Đã duyệt* | *Xuất Excel*, *Xuất CSV* | Tệp `danh-sach-ho-so-boi-thuong-YYYY-MM-DD.xlsx/.csv`, 16 cột, chỉ chứa hồ sơ `Approved`, cột Trạng thái là nhãn tiếng Việt; CSV mở bằng Excel không lỗi font | 🖐 |

---

## 4. Nhóm 2 – Chứng từ & Tiền kiểm (TC-DOC, TC-VAL)

### 4.1. Chứng từ

| Mã TC | Mục tiêu | Dữ liệu | Các bước | Kết quả mong đợi | Đã chạy |
|---|---|---|---|---|:-:|
| TC-DOC-01 | Tải chứng từ PDF/JPG | Hồ sơ TC-CLM-01; `hoadon.pdf` (Hóa đơn tài chính, nguồn Khách hàng), `toa.jpg` (Toa thuốc, nguồn Chuyên viên) | Khung *Tải chứng từ* → chọn → Tải lên | 201; 2 dòng `ChungTuBoiThuong` `DOCnnn`, `TrangThaiXacMinh='PENDING'`, `MaBamTep` 64 ký tự hex, `DuongDanTep = claims/YYYY/MM/<MaYCBT>/<timestamp>_<tên>` | ✔ |
| TC-DOC-02 | Chặn tải trùng trong cùng hồ sơ | Tải lại đúng `hoadon.pdf` (đổi tên tệp cũng vậy) | Tải lên | Lỗi "Tệp này đã được tải lên trước đó cho chính hồ sơ này (Mã tài liệu: DOCxxx)."; không có bản ghi mới. ⚠ HTTP trả **500** (DEF-04) | ✔ ⚠ |
| TC-DOC-03 | Cảnh báo trùng giữa các hồ sơ | Tải `hoadon.pdf` vào CLM028 | Tải lên | 201, **vẫn lưu**; toast cảnh báo "Cảnh báo: Tệp này có nội dung trùng khớp hoàn toàn với chứng từ thuộc hồ sơ CLM-...!" | ✔ |
| TC-DOC-04 | Chặn định dạng & dung lượng | `.exe` hoặc `.zip`; tệp > 25 MB | Tải lên | `.exe`: 400 "Định dạng tệp không được hỗ trợ..."; > 25 MB: bị Multer từ chối | 🖐 |
| TC-DOC-05 | Xác thực / Từ chối / Đặt lại | Chứng từ PENDING | Xem trước → *Xác thực*; chứng từ khác → *Từ chối* (ghi chú "Hóa đơn mờ"); → *Đặt lại* | `VERIFIED` + `NguoiXacMinh`; `REJECTED`; `PENDING` + xóa người/thời gian xác minh. Mỗi thao tác ghi 1 dòng lịch sử `TrangThaiCu = TrangThaiMoi`, vd "Từ chối (không hợp lệ) chứng từ DOC076 (FINANCIAL_INVOICE): Hóa đơn mờ" | ✔ |
| TC-DOC-06 | Xác thực tất cả | Hồ sơ có 2 chứng từ PENDING | *Xác thực tất cả* | "Đã xác thực thành công 2 chứng từ đang chờ xác minh."; lịch sử "Xác thực đồng loạt 2 chứng từ (...) đạt yêu cầu hợp lệ". Bấm lần 2: "Không có chứng từ nào đang ở trạng thái chờ xác minh." | ✔ |
| TC-DOC-07 | Xem chứng từ seed không có tệp | CLM002, chứng từ bất kỳ | Bấm xem | Hiển thị tệp mẫu thay thế; header `X-Document-Sample: true` | 🖐 |

### 4.2. Tiền kiểm (5 quy tắc + 3 cảnh báo)

Trừ khi ghi khác, mỗi hồ sơ thử có đủ Hóa đơn + Toa thuốc ở trạng thái PENDING, ngày sự kiện 01/06/2026, một khoản 500.000.

| Mã TC | Quy tắc | Dữ liệu | Kết quả mong đợi | Đã chạy |
|---|---|---|---|:-:|
| TC-VAL-01 | Hồ sơ chưa có chứng từ | Hồ sơ mới vừa tạo | `NeedMoreInfo`; lỗi "Hồ sơ chưa được tải lên bất kỳ tài liệu hay chứng từ nào."; lịch sử System `Received→NeedMoreInfo` | ✔ |
| TC-VAL-02 | #1 Thiếu đồng thuận | Đặt `KhachHang.ThoiGianDongY = NULL` cho khách của POL003, tạo hồ sơ trên POL003 | `NeedMoreInfo`; "Khách hàng chưa hoàn tất ký thỏa thuận đồng thuận chia sẻ dữ liệu cá nhân (Consent)." | ✔ |
| TC-VAL-03 | #2 HĐ tạm ngưng | POL024 (SUSPENDED) | `NeedMoreInfo`; "Hợp đồng bảo hiểm không ở trạng thái hiệu lực (Hiện tại: SUSPENDED)." | ✔ |
| TC-VAL-04 | #2 HĐ hết hạn | POL028, ngày sự kiện **01/06/2025** (trong hạn HĐ) | `NeedMoreInfo`; "... (Hiện tại: EXPIRED)." | ✔ |
| TC-VAL-05 | #2 Ngày sự kiện ngoài hạn HĐ | POL002, ngày sự kiện 01/06/2025 | `NeedMoreInfo`; "Ngày xảy ra sự kiện bảo hiểm (01/06/2025) nằm ngoài thời hạn hợp đồng (01/02/2026 đến 31/01/2027)." (ngày dạng DD/MM/YYYY) | ✔ |
| TC-VAL-06 | #3 ICD sai định dạng | `K2`; `K29.123` | `NeedMoreInfo`; "Mã chẩn đoán bệnh (K2) không đúng định dạng ICD-10." | ✔ |
| TC-VAL-07 | #4 Lệch tổng tiền – biên | API tạo hồ sơ với `claimAmount` = Σ khoản + **2**; và + **1** | +2: `NeedMoreInfo`, "Tổng chi tiết các khoản chi phí (500.000 đ) không khớp với tổng tiền yêu cầu (500.002 đ)."; +1: **PreValidationOk** (dung sai 1đ) | ✔ |
| TC-VAL-08 | #5 Thiếu hóa đơn / chứng từ y tế | (a) chỉ Toa thuốc; (b) Hóa đơn + `OTHER`; (c) chỉ `OTHER` | (a) "Thiếu hóa đơn tài chính..."; (b) "Thiếu chứng từ y tế hợp lệ..."; (c) cả 2 lỗi | ✔ |
| TC-VAL-09 | #5 Hóa đơn bị REJECTED không được tính | Hồ sơ đã đạt tiền kiểm; từ chối hóa đơn | Tiền kiểm lại → `NeedMoreInfo`; lỗi thiếu hóa đơn; 2 cảnh báo (1 REJECTED, 1 PENDING) | ✔ |
| TC-VAL-10 | Đạt **có** cảnh báo | Chứng từ còn PENDING | `PreValidationOk`; cảnh báo "Còn 2 chứng từ đang ở trạng thái chờ nhân viên xác minh (PENDING)..."; lịch sử "Hồ sơ đã vượt qua tiền kiểm tra sơ bộ, đạt điều kiện gửi nhà bảo hiểm" | ✔ |
| TC-VAL-11 | Đạt **không** cảnh báo | Sau *Xác thực tất cả* | `PreValidationOk`, `warnings = []`; thanh tiến trình bước 1 "Đã đạt 5 quy tắc", bước 2 "Sẵn sàng bấm Gửi DNBH" | ✔ |
| TC-VAL-12 | Nhiều lỗi cùng lúc | POL024 + ICD `K2` + `claimAmount` lệch + ngày sự kiện ngoài hạn | HTTP 200, `NeedMoreInfo`, `errors` đủ 4–5 lỗi; ghi chú lịch sử bị cắt còn ≤ 255 ký tự, kết thúc `...` (trước bản sửa: HTTP 500) | ✔ |
| TC-VAL-13 | Hai lỗi ngắn | POL024 + ICD `K2` | `NeedMoreInfo`, 2 lỗi (không vượt 255 ký tự) | ✔ |
| TC-VAL-14 | Chặn tiền kiểm khi đã gửi / đã có kết quả | CLM002 (Approved), CLM021 (Submitted) | Nút *Tiền kiểm tra* **ẩn**. Gọi API (cả `/api/portal/claims/:id/validate` và `/api/claims/:id/validate`): **400** `Hồ sơ CLM002 đang ở trạng thái "Đã duyệt" (đã gửi DNBH hoặc đã có kết quả thẩm định) nên không thể chạy tiền kiểm.`; trạng thái không đổi. Mã không tồn tại: **404** | ✔ |

---

## 5. Nhóm 3 – Gửi DNBH (TC-SUB)

| Mã TC | Mục tiêu | Tiền điều kiện | Các bước | Kết quả mong đợi | Đã chạy |
|---|---|---|---|---|:-:|
| TC-SUB-01 | Gửi lần 1 hồ sơ `PreValidationOk` | Hồ sơ TC-VAL-11 | *Gửi DNBH* | Toast "Hồ sơ CLMxxx đã được chuyển thành công sang Tổng Công ty Bảo hiểm Bảo Việt (Lần 1, mã tham chiếu: BAOVIET-REF-xxxxx)."; `SubmittedToInsurer`; `MaThamChieuNBH` có giá trị; `LuotGuiBoiThuong` `LanThu=1`, `Sent`, `KhoaChongTrungLap=IDEMP-...-ATT1-...`, `MaBamDuLieuGui` 64 hex; `NhatKyTichHop` Outbound `POST <DuongDanAPI>` 200, 145 ms; `ChungTuBoiThuong.ThoiGianGuiNBH` được ghi | ✔ |
| TC-SUB-02 | Chống gửi trùng | Ngay sau TC-SUB-01 | (a) Quan sát nút; (b) gọi lại API | (a) Nút vô hiệu "Đã gửi DNBH (Chờ phản hồi)"; (b) 200, `alreadySubmitted: true`, `attemptNo: 1`, không thêm lượt gửi hay log | ✔ |
| TC-SUB-03 | Gửi lại từ `FailedSubmission` | CLM019 (2 lượt Failed) | (1) Quan sát nút; (2) *Tiền kiểm tra*; (3) *Gửi lại DNBH* | (1) Nút *Gửi lại DNBH* **bị khoá**, hướng dẫn "...nhấn Tiền kiểm tra; khi hồ sơ đạt tiền kiểm, nhấn Gửi lại DNBH"; gọi API lúc này → 400. (2) `PreValidationOk`, nút bật. (3) `attemptNo = 3`; lượt mới `Sent`; lịch sử "Gửi lại hồ sơ lần 3 sang ..." | ✔ (bước 1) |
| TC-SUB-04 | Gửi lại từ `NeedMoreInfo` → đóng yêu cầu bổ sung | CLM015 (2 yêu cầu Open, chứng từ đã VERIFIED) | *Tiền kiểm tra* → *Gửi lại DNBH* | `attemptNo = 2`; giữ mã tham chiếu cũ `TOKIOMARINE-CLM-2026-7015`; cả 2 dòng `YeuCauBoSungThongTin` → `Resolved`, có `ThoiGianHoanThanh` | ✔ |
| TC-SUB-05 | Chặn gửi lại khi chưa tiền kiểm lại | CLM016 (Need_More_Info, đã gửi 1 lần) | Mở chi tiết; gọi API `submit-insurer` | Nút *Gửi lại DNBH* **bị khoá** (di chuột: "Hồ sơ cần đạt tiền kiểm trước khi gửi sang DNBH"); API **400** "...chưa đạt tiền kiểm (trạng thái hiện tại: "Cần bổ sung")..." | ✔ |
| TC-SUB-06 | Phân quyền gửi DNBH | `catalog_minh` (ROL002) | Mở chi tiết; gọi API với token ROL002 | Nút *Gửi DNBH* ẩn; API **403** "...không có quyền truy cập chức năng thuộc phân hệ "Thẩm định sơ bộ & Kiểm tra chứng từ"." | 🖐 |
| TC-SUB-07 | Chặn gửi hồ sơ chưa tiền kiểm | CLM028 (Received) | (1) Mở chi tiết; (2) gọi API; (3) *Tiền kiểm tra* → *Gửi DNBH* | (1) Nút *Gửi DNBH* bị khoá; (2) **400** "Hồ sơ CLM028 chưa đạt tiền kiểm (trạng thái hiện tại: "Mới tiếp nhận")..."; (3) sau khi đạt tiền kiểm nút bật, gửi thành công; nút *Tiền kiểm tra* ẩn, nút *Xác nhận kết quả DNBH* hiện | ✔ |

---

## 6. Nhóm 4 – Kết quả DNBH trả về (TC-DEC)

| Mã TC | Mục tiêu | Tiền điều kiện / Dữ liệu | Các bước | Kết quả mong đợi | Đã chạy |
|---|---|---|---|---|:-:|
| TC-DEC-01 | Duyệt toàn bộ (UI) | CLM024 (Submitted) | *Xác nhận kết quả DNBH* → *Chấp thuận toàn bộ* → Lưu | Bảng tự điền 100%; `Approved`; mọi khoản `HopLe = Duyet = YC`, `TuChoi = 0`; `PhanHoiNhaBaoHiem.QuyetDinh='Approved'`; lượt gửi → `Acknowledged` + `ThoiGianNhanCallback`; log Inbound `/webhooks/v1/insurer/claim-decision` 200, 110 ms; lịch sử tác nhân Insurer | 🖐 |
| TC-DEC-02 | Duyệt một phần **theo từng khoản mục** | Hồ sơ TC-SUB-01 (12.500.000; 3 khoản); lý do chung "Đồng chi trả" | Chọn *Chấp thuận một phần*; Tiền phòng duyệt 3.500.000 (lý do trống); Phẫu thuật hợp lệ 8.000.000, duyệt 4.000.000, lý do "Vượt hạn mức phẫu thuật"; Thuốc duyệt 0, lý do "Thuốc ngoài danh mục" → Lưu | `PartiallyApproved`; tổng duyệt **7.500.000**, từ chối **5.000.000**. Khoản: (3.500.000 / 3.500.000 / 0 / "Đồng chi trả"), (8.000.000 / 4.000.000 / 4.000.000 / "Vượt hạn mức phẫu thuật"), (0 / 0 / 1.000.000 / "Thuốc ngoài danh mục") theo thứ tự Hợp lệ / Duyệt / Từ chối / Lý do | ✔ |
| TC-DEC-03 | Chặn nhập sai trong hộp thoại | Hộp thoại đang mở | Nhập duyệt > yêu cầu; hợp lệ âm | Toast "Số tiền được duyệt của khoản mục EXPxxx phải nằm trong khoảng 0 đến ..."; không gọi API | 🖐 |
| TC-DEC-04 | Duyệt một phần **chế độ tổng quát** (API) | CLM022 (9.200.000: 6.800.000 + 2.400.000) | `POST .../insurer-decision` `{decision:"PARTIALLY_APPROVED", approvedAmount:5000000, reason:"Duyệt theo hạn mức"}` (không có `expenses`) | Phân bổ tuần tự: EXP043 Duyệt 5.000.000 / Từ chối 1.800.000; EXP044 Duyệt 0 / Từ chối 2.400.000; `HopLe = Duyet`; tổng duyệt 5.000.000, từ chối 4.200.000 | ✔ |
| TC-DEC-05 | Từ chối toàn bộ | CLM023; UI: bỏ trống lý do rồi nhập "Bệnh có sẵn" | Chọn *Từ chối* → Lưu | Khi trống lý do: toast "Vui lòng nhập lý do DNBH từ chối bồi thường.". Sau khi nhập: `Rejected`; mọi khoản `HopLe = Duyet = 0`, `TuChoi = YC`, `LyDo = 'Bệnh có sẵn'`; tổng từ chối 1.470.000 | ✔ |
| TC-DEC-06 | DNBH yêu cầu bổ sung → bổ sung → tiền kiểm lại → gửi lại → duyệt | CLM021 | (1) *Yêu cầu bổ sung*, nội dung "Bổ sung phiếu xét nghiệm", giữ hạn mặc định; (2) bấm *Gửi lại DNBH*; (3) tải thêm *Kết quả xét nghiệm*, *Tiền kiểm tra*; (4) *Gửi lại DNBH*; (5) *Chấp thuận toàn bộ* | (1) `NeedMoreInfo`; `QuyetDinh='Need more info'`, `SoTienDuyet/TuChoi = NULL`; 1 yêu cầu `Open`, hạn = hôm nay + 14; banner cảnh báo; khoản mục không đổi. (2) Nút bị khoá / API 400. (3) `PreValidationOk`; lúc này *Xác nhận kết quả DNBH* bị ẩn (đang chờ gửi lại). (4) `attemptNo = 2`, yêu cầu → `Resolved`. (5) `Approved`, khoản duyệt 100% | ✔ |
| TC-DEC-07 | Bắt buộc nhập nội dung bổ sung | Hộp thoại, chọn *Yêu cầu bổ sung*, để trống | Lưu | Toast "Vui lòng nhập nội dung chứng từ / thông tin mà DNBH yêu cầu bổ sung." | 🖐 |
| TC-DEC-08 | Cập nhật kết quả lần 2 | Hồ sơ đã `Approved` | *Cập nhật kết quả DNBH* → *Chấp thuận một phần* | Thêm dòng `PhanHoiNhaBaoHiem` mới (giữ dòng cũ); trạng thái → `PartiallyApproved` | 🖐 |
| TC-DEC-09 | Chặn ghi kết quả cho hồ sơ chưa gửi | CLM029 (Received) | Quan sát nút; gọi API `APPROVED` | Nút *Xác nhận kết quả DNBH* ẩn (gọi mở hộp thoại → toast cảnh báo); API **400** "Hồ sơ CLM029 chưa được gửi sang DNBH hoặc đang chờ gửi lại..."; không tạo lượt gửi nào | ✔ |

---

## 7. Nhóm 5 – Lịch sử xử lý, Liên thông DNBH, Log API (TC-HIS)

| Mã TC | Mục tiêu | Các bước | Kết quả mong đợi | Đã chạy |
|---|---|---|---|:-:|
| TC-HIS-01 | Danh sách lịch sử sắp theo lần xử lý gần nhất | Tab *Lịch sử xử lý*; tìm theo `CLM031` (mã hệ thống) | Hồ sơ vừa thao tác nằm đầu; tìm được theo mã hệ thống, số hồ sơ, tên KH, số HĐ, mã tham chiếu DNBH | 🖐 |
| TC-HIS-02 | Dòng thời gian hợp nhất của hồ sơ chạy TC-CLM-01 → TC-DEC-02 | *Xem lịch sử* | `summary`: lịch sử 12, lượt gửi 1, phản hồi 1, yêu cầu bổ sung 0, log 2, chứng từ 2. Sự kiện mới nhất trên cùng: "Xác nhận phản hồi từ DNBH (Partially approved)..."; có sự kiện "Gửi DNBH #1" và thẻ phản hồi "Duyệt: 7.500.000 đ · Từ chối: 5.000.000 đ"; huy hiệu tab *Liên thông DNBH* = 2 | ✔ (dữ liệu API) |
| TC-HIS-03 | Bộ lọc tác nhân | Bấm *Nhân viên* / *Hệ thống* / *DNBH* / *Tất cả* | *Nhân viên*: tạo, sửa, gửi, xác thực chứng từ. *Hệ thống*: các lần tiền kiểm (vẫn hiện tên nhân viên) + sự kiện "Gửi DNBH #n". *DNBH*: kết quả DNBH, phản hồi, yêu cầu bổ sung. Không gọi lại API | 🖐 |
| TC-HIS-04 | Log lỗi API trên dòng thời gian | Hồ sơ CLM019 (seed có log 502/504) | Xem lịch sử | Có sự kiện đỏ "API 502"/"API 504" "Lỗi gọi POST ..."; log 200 không hiện trên dòng thời gian | 🖐 |
| TC-HIS-05 | Tab Liên thông DNBH | CLM015 sau TC-SUB-04 | Mở tab | Bảng lượt gửi: #2 (Sent) và #1 (Acknowledged), mã DNBH, thời gian; thẻ yêu cầu bổ sung hiện 2 dòng `Resolved` | 🖐 |
| TC-HIS-06 | Tab Log API: hai chiều & payload | Hồ sơ TC-HIS-02 | Mở tab → bấm *JSON* từng dòng | 2 dòng: **Inbound** (xanh lá) `POST /webhooks/v1/insurer/claim-decision` 200, 110 ms; **Outbound** (xanh dương) `POST https://api-sandbox.baoviet.com.vn/claims/v1` 200, 145 ms. Payload khớp mẫu ở tài liệu 02, mục 5.3 | ✔ (dữ liệu API) |

---

## 8. Nhóm 6 – Phân quyền (TC-RBAC) và Nhóm 7 – Import danh mục (TC-IMP)

### 8.1. Phân quyền

| Mã TC | Tài khoản | Thao tác | Kết quả mong đợi | Đã chạy |
|---|---|---|---|:-:|
| TC-RBAC-01 | `admin` | Mọi nút | Thấy và dùng được tất cả | 🖐 |
| TC-RBAC-02 | `catalog_minh` (ROL002) | Mở chi tiết hồ sơ; tạo hồ sơ có đính kèm tệp | Ẩn *Tiền kiểm*, *Gửi DNBH*, *Xác nhận kết quả*, khung tải chứng từ; vẫn thấy *Chỉnh sửa* (có `CLAIMS_INTAKE=CREATE`). Tạo hồ sơ kèm tệp: hồ sơ **được tạo** nhưng bước tải tệp bị **403**, toast lỗi | 🖐 |
| TC-RBAC-03 | `claims_okada` / `senior_tuan` | Toàn bộ luồng thẩm định; Import danh mục | Thẩm định OK; nút Import ẩn; API import trả **403** (`CATALOGS = VIEW`) | 🖐 |
| TC-RBAC-04 | ROL005 (tạo mới) | Như TC-RBAC-02 | Giống ROL002 về hồ sơ; không vào được Import (`CATALOGS = VIEW`) | 🖐 |
| TC-RBAC-05 | Bắt buộc token hợp lệ | (a) Không header; (b) chỉ `x-account-id: ACC001`; (c) `Authorization: Bearer ACC001`; (d) token thật | (a) **401** `AUTH_REQUIRED`; (b), (c) **401** `SESSION_EXPIRED`; (d) 200. Trên giao diện, khi nhận 401 các mã này thì tự quay về màn hình đăng nhập | ✔ |
| TC-RBAC-06 | Quyền tùy chỉnh tài khoản | `admin` đặt `CLAIMS_ASSESSMENT=EXECUTE` cho `catalog_minh` | Đăng nhập lại `catalog_minh` | Thấy và dùng được *Tiền kiểm*, *Gửi DNBH* | 🖐 |

### 8.2. Bộ tệp mẫu Import

Mỗi kịch bản có 2 tệp cùng nội dung: `.xlsx` (tiêu đề tiếng Việt giống tệp mẫu do hệ thống sinh) và `.csv` (UTF-8 có BOM). **Riêng `05_policies_valid_upsert.csv`** dùng tiêu đề tiếng Anh (`policy_number`, `insurer_code`...) và **dấu phân cách `;`** để kiểm thử nhận diện alias và dấu phân cách.

| Tệp | Nội dung |
|---|---|
| `01_providers_valid_upsert` | 5 dòng: 3 CSYT mới (Có/ACTIVE; Không/INACTIVE; dòng để trống Loại hình/Bảo lãnh/Trạng thái để kiểm thử giá trị mặc định) + cập nhật **HCP021** theo mã (đổi SĐT thành `02839104546`) + cập nhật **"Bệnh viện Chợ Rẫy"** theo tên (không có mã, giữ nguyên giá trị) |
| `02_providers_mixed_errors` | 1 dòng hợp lệ + 3 dòng lỗi: thiếu tên, thiếu địa chỉ, thiếu SĐT |
| `03_insurers_valid_upsert` | VBI (OAUTH2), MANULIFE (MTLS, để trống URL/phiên bản, trạng thái "Bảo trì") + cập nhật INS001 BAOVIET theo mã (giá trị giữ nguyên) + cập nhật PVI theo ký hiệu viết thường `pvi`/`oauth2` |
| `04_insurers_mixed_errors` | BAOLONG hợp lệ (loại xác thực `BASIC` không hợp lệ → ép về `API_KEY`) + thiếu mã đối tác + thiếu tên + `Mã DNBH=INS002` dùng ký hiệu `BAOVIET` của INS001 |
| `05_policies_valid_upsert` | Có cột *Phiên bản đồng thuận* (dòng 1 = `v1.1-2026`, dòng 2 để trống, dòng 3–4 để trống để thử giữ nguyên dữ liệu cũ). HĐ mới + KH mới (ngày `YYYY-MM-DD`, "Còn hiệu lực"); HĐ mới tra DNBH **theo tên** "Tổng Công ty Bảo hiểm PVI" + KH mới (ngày `DD/MM/YYYY`, "Hết hạn", bỏ trống Số HĐ tại DNBH); HĐ mới cho **KH đã có** CCCD `074090021234` (CUS021), DNBH theo mã `INS004`; cập nhật HĐ đã có **`AFF-BAOVIET-2026-021`** (POL021) |
| `06_policies_mixed_errors` | 1 dòng hợp lệ + 6 dòng lỗi: thiếu Số HĐ, DNBH `UNKNOWN_INS`, ngày kết thúc < ngày bắt đầu, ngày `ngay-sai`, thiếu họ tên + CCCD, ngày không tồn tại `31/02/2026` |

> [!WARNING]
> Tệp `05` cập nhật POL021 và khách hàng CUS021. Chỉ import trên CSDL kiểm thử.

### 8.3. Kịch bản Import

Kết quả bên dưới là **lần import đầu tiên trên CSDL seed mới**, chạy theo thứ tự 01 → 06. Tệp `.xlsx` và `.csv` cho kết quả giống hệt nhau (đã chạy cả hai). Nếu import tệp thứ hai của cùng kịch bản (vd `.csv` sau khi đã import `.xlsx`), các dòng "thêm mới" sẽ thành "cập nhật", xem TC-IMP-07.

| Mã TC | Mục tiêu | Tệp / Dữ liệu | Kết quả mong đợi (báo cáo & DB) | Đã chạy |
|---|---|---|---|:-:|
| TC-IMP-01 | CSYT: thêm mới + Upsert | `01_providers_valid_upsert` | Báo cáo: tổng 5, **thêm mới 3, cập nhật 2, lỗi 0**. Toast "Import hoàn tất: Thêm mới 3, cập nhật 2, lỗi 0/5 dòng.". DB: HCP023 (bảo lãnh true, ACTIVE), HCP024 (false, INACTIVE), HCP025 (Loại hình mặc định **"Bệnh viện Đa khoa"**, bảo lãnh false, ACTIVE); HCP021 SĐT = `02839104546`; HCP001 giữ nguyên | ✔ |
| TC-IMP-02 | CSYT: cô lập lỗi từng dòng (SAVEPOINT) | `02_providers_mixed_errors` | Tổng 4, **thêm mới 1, lỗi 3**: "Dòng 3: Thiếu tên cơ sở y tế / bệnh viện.", "Dòng 4: Thiếu địa chỉ cơ sở y tế.", "Dòng 5: Thiếu số điện thoại liên hệ."; dòng 2 vẫn được lưu (HCP026); toast màu cảnh báo | ✔ |
| TC-IMP-03 | DNBH: thêm mới + Upsert, giữ nguyên khóa bí mật | `03_insurers_valid_upsert` | Tổng 4, **thêm mới 2, cập nhật 2, lỗi 0**. INS021 VBI OAUTH2; INS022 MANULIFE: `DuongDanAPI = https://api.manulife.vn/v1` (tự sinh), `PhienBanAPI = v1`, `TrangThaiNBH = MAINTENANCE`. INS001, INS002: `ThamChieuXacThuc`, `ThamChieuBiMatWebhook` **không đổi**; PVI ghi `LoaiXacThuc = OAUTH2` (chữ hoa) | ✔ |
| TC-IMP-04 | DNBH: lỗi từng dòng & xung đột ký hiệu | `04_insurers_mixed_errors` | Tổng 4, **thêm mới 1, lỗi 3**: "Dòng 3: Thiếu mã đối tác (VD: BAOVIET, PVI, PTI).", "Dòng 4: Thiếu tên doanh nghiệp bảo hiểm.", "Dòng 5: Mã đối tác "BAOVIET" đang thuộc về một DNBH khác."; BAOLONG lưu với `LoaiXacThuc = API_KEY`; INS002 không đổi | ✔ |
| TC-IMP-05 | Hợp đồng & KH: thêm mới, Upsert, 2 định dạng ngày, trạng thái tiếng Việt, tra DNBH theo mã/ký hiệu/tên, đồng thuận | `05_policies_valid_upsert` | Tổng 4, **thêm mới 3, cập nhật 1, lỗi 0**. POL031 (BAOVIET, CUS026 mới, EFFECTIVE, **PhienBanDongY = v1.1-2026 + ThoiGianDongY**); POL032 (INS002, 2025-03-01 → 2026-02-28, **EXPIRED**, `SoHopDongNBH` = số HĐ nội bộ, CUS027 mới **không có đồng thuận** vì để trống cột); POL033 (INS004, **CUS021**, không tạo KH trùng); POL021 cập nhật. CUS021 **giữ nguyên** `PhienBanDongY = v1.1-2026` và các trường cũ | ✔ |
| TC-IMP-06 | Hợp đồng: 6 loại lỗi | `06_policies_mixed_errors` | Tổng 7, **thêm mới 1, lỗi 6**: Dòng 3 "Thiếu Số hợp đồng."; Dòng 4 "Không tìm thấy Đơn vị bảo hiểm khớp với "UNKNOWN_INS"."; Dòng 5 "Ngày kết thúc phải lớn hơn hoặc bằng Ngày bắt đầu."; Dòng 6 "Thiếu hoặc sai định dạng Ngày bắt đầu / Ngày kết thúc (dùng YYYY-MM-DD hoặc DD/MM/YYYY)."; Dòng 7 "Thiếu Họ tên khách hàng hoặc Số CCCD."; Dòng 8 `date/time field value out of range: "2026-02-31"` (thông báo gốc của PostgreSQL, DEF-08). POL034 + CUS028 được lưu | ✔ |
| TC-IMP-07 | Import lại (idempotent / Upsert) | Import lại `01_...` lần 2 (hoặc tệp `.csv` sau `.xlsx`) | Thêm mới 0, **cập nhật 5**, không tạo bản ghi trùng (khớp theo tên). Tương tự: `03` → cập nhật 4; `05` → cập nhật 4; `02`/`04`/`06` → dòng hợp lệ thành cập nhật 1 | ✔ (tệp 01) |
| TC-IMP-08 | Nhận diện alias tiếng Anh + dấu `;` | `05_policies_valid_upsert.csv` | Kết quả giống TC-IMP-05 | ✔ |
| TC-IMP-09 | Tệp chỉ có dòng tiêu đề | Tải tệp mẫu của hệ thống, xóa dữ liệu, import | 400 "Tệp tải lên không có dòng dữ liệu nào để Import." | 🖐 |
| TC-IMP-10 | Sai định dạng tệp | `.txt` / `.xls` | 400 "Định dạng tệp không được hỗ trợ. Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv)." | 🖐 |
| TC-IMP-11 | Tệp `.xlsx` hỏng | Đổi tên một tệp `.txt` thành `.xlsx` | 400 "Không thể đọc tệp Excel/CSV: ..." | 🖐 |
| TC-IMP-12 | Không chọn tệp | Bấm Import khi chưa chọn tệp | Toast "Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv) trước khi Import."; gọi API thiếu tệp → 400 | 🖐 |
| TC-IMP-13 | Phân quyền Import | `claims_okada` (CATALOGS=VIEW); `catalog_minh` (FULL) | ROL003: 403 "...không có quyền truy cập chức năng thuộc phân hệ "Quản trị Danh mục (CSYT, Đối tác, HĐ)"."; ROL002: import thành công | 🖐 |
| TC-IMP-14 | Tải tệp mẫu của hệ thống | Nút *Tải tệp mẫu* (xlsx/csv) cho 3 danh mục | Tệp `mau-import-co-so-y-te`, `mau-import-don-vi-bao-hiem`, `mau-import-hop-dong`; import lại tệp mẫu đó thành công | 🖐 |
| TC-IMP-15 | Hệ quả nghiệp vụ sau import HĐ | Sau TC-IMP-05, tạo hồ sơ trên POL021 (đủ chứng từ) → Tiền kiểm; tạo hồ sơ trên POL032-khách CUS027 | POL021: `PreValidationOk` (đồng thuận không bị xóa). CUS027: trượt quy tắc đồng thuận, đúng vì khách chưa ký | 🖐 |
| TC-IMP-16 | Mở CSV bằng Excel tiếng Việt | Mở `.csv` bằng Excel, lưu lại (Excel vùng VN lưu bằng `;`), import | Font tiếng Việt đúng; parser tự nhận `;`; kết quả như bản gốc | 🖐 |

---

## 9. Danh sách lỗi phát hiện khi kiểm thử

| Mã | Mức độ | Mô tả | Tái hiện | Vị trí mã |
|---|---|---|---|---|
| DEF-01 | **Đã sửa** · Cao | Tiền kiểm trả **500** khi ghi chú lịch sử "Hồ sơ cần bổ sung: ..." dài hơn 255 ký tự; trạng thái không được cập nhật | TC-VAL-12 | `claimService.validateAndUpdateClaimStatus` (ghi `GhiChu VARCHAR(255)` không cắt chuỗi) |
| DEF-02 | **Đã sửa** · Cao | Server không kiểm tra trạng thái trước khi Tiền kiểm / Gửi DNBH / Ghi kết quả DNBH: hồ sơ đã có kết quả cuối có thể bị tiền kiểm lại (mất trạng thái kết quả), hồ sơ chưa tiền kiểm vẫn gửi được | TC-VAL-14, TC-SUB-07, TC-DEC-09 | `portalService.validatePortalClaim`, `submitClaimToInsurer`, `recordInsurerDecision`; UI `applyRolePermissionsUI` |
| DEF-03 | Trung bình | Mã nguồn không bao giờ sinh ra `PendingVerification`, `FailedSubmission`, lượt gửi `Failed`, yêu cầu bổ sung `Expired`; `ThoiGianThuLaiTiepTheo` không được dùng. Các trạng thái này chỉ có trong seed | Đọc mã | `portalService.js` |
| DEF-04 | Thấp | Trùng tệp trong cùng hồ sơ và tiền kiểm mã hồ sơ không tồn tại trả 500 thay vì 4xx | TC-DOC-02 | `documentService.saveClaimDocument`, `claimService.validateAndUpdateClaimStatus` |
| DEF-05 | **Đã sửa** · Cao (bảo mật) | Request không có token được gán tài khoản admin (`optionalAuthenticate` → `getDefaultActiveAccount`) | TC-RBAC-05 | `authMiddleware.optionalAuthenticate` |
| DEF-06 | **Đã sửa** · Thấp | Thông báo lỗi ngày sự kiện in đối tượng `Date` thô (dài, phụ thuộc múi giờ) | TC-VAL-05 | `preValidationService.js` nhóm 2 |
| DEF-07 | **Đã sửa** · Cao | Import hợp đồng ghi `PhienBanDongY = ''` cho khách hàng mới **và ghi đè** khách hàng đã có (tìm theo CCCD), làm hồ sơ của họ trượt tiền kiểm. Ngoài ra trường bỏ trống của KH đã có bị ghi đè bằng giá trị mặc định (`1990-01-01`, `0900000000`, `customer@affina.vn`, `Chưa cập nhật`) | TC-IMP-05, TC-IMP-15 | `catalogService.upsertCustomerInTx` (trường hợp 2) + `importPoliciesFromBuffer` (không truyền `consentVersion`) |
| DEF-08 | Thấp | Ngày không tồn tại (`31/02/2026`) vượt qua `parseDateInput` và rơi xuống lỗi gốc của PostgreSQL bằng tiếng Anh | TC-IMP-06 dòng 8 | `tabularFileService.parseDateInput` |
| DEF-09 | Thấp | Upsert CSYT theo tên ghi đè `TenCSYT` bằng đúng cách viết trong tệp (vd tệp ghi chữ thường thì tên trong DB thành chữ thường) | Tệp có tên khác hoa/thường | `catalogService.importProvidersFromBuffer` |
| DEF-10 | Trung bình (dữ liệu cá nhân) | Tệp xuất danh sách hồ sơ chứa CCCD dạng rõ, xuất được với quyền `CLAIMS_INTAKE=VIEW`; API xem nội dung chứng từ không kiểm tra quyền | TC-CLM-15, TC-DOC-07 | `portalService.exportClaims`, `claimRoutes` `/documents/:docId/content` |

---

## 10. Kiểm tra tự động đi kèm

| Lệnh | Mục đích | Kết quả mong đợi |
|---|---|---|
| `node scripts/generate_import_test_samples.js` | Sinh lại 12 tệp mẫu và đọc lại bằng `tabularFileService.parseTabularBuffer` | 12 dòng `[OK]`, đúng số dòng (5/4/4/4/4/7), tiêu đề tiếng Việt không lỗi font |
| `npm run test:validation` | Kiểm thử độc lập động cơ tiền kiểm (`src/test-validation.js`) | Chạy không lỗi |
