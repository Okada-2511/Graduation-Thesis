# Tài liệu nghiệp vụ: Hồ sơ bồi thường & Chi tiết hồ sơ bồi thường

> **Phạm vi:** Giải thích luồng nghiệp vụ của phân hệ **Hồ sơ bồi thường** trên Affina Reimbursement Portal, bám đúng theo mã nguồn hiện tại.
> **Nguồn đối chiếu:** `src/services/portalService.js`, `src/services/claimService.js`, `src/preValidationService.js`, `src/services/documentService.js`, `src/routes/portalRoutes.js`, `src/routes/claimRoutes.js`, `src/services/authService.js`, `src/middlewares/authMiddleware.js`, `public/js/app.js`, `public/index.html`.
> **Kiểm chứng:** Các ví dụ kết quả trong tài liệu được chạy thật trên một bản sao CSDL dựng từ `init_schema_vi.sql` + `seed_data_vi.sql` (ngày 06/12/2026).

---

## Mục lục

1. [Tổng quan phân hệ](#1-tổng-quan-phân-hệ)
2. [Phân quyền thao tác](#2-phân-quyền-thao-tác)
3. [Vòng đời 9 trạng thái hồ sơ](#3-vòng-đời-9-trạng-thái-hồ-sơ)
4. [Mục Hồ sơ bồi thường: danh sách, lọc, xuất file](#4-mục-hồ-sơ-bồi-thường-danh-sách-lọc-xuất-file)
5. [Tạo hồ sơ mới](#5-tạo-hồ-sơ-mới)
6. [Mục Chi tiết hồ sơ bồi thường](#6-mục-chi-tiết-hồ-sơ-bồi-thường)
7. [Chỉnh sửa hồ sơ: khi nào được, khi nào bị chặn](#7-chỉnh-sửa-hồ-sơ-khi-nào-được-khi-nào-bị-chặn)
8. [Chứng từ đính kèm & mã băm SHA-256](#8-chứng-từ-đính-kèm--mã-băm-sha-256)
9. [Tiền kiểm tra (Pre-validation): đạt / không đạt](#9-tiền-kiểm-tra-pre-validation-đạt--không-đạt)
10. [Gửi nhà bảo hiểm (Outbound)](#10-gửi-nhà-bảo-hiểm-outbound)
11. [Ghi nhận kết quả DNBH (Inbound)](#11-ghi-nhận-kết-quả-dnbh-inbound)
12. [Công thức Số tiền yêu cầu / hợp lệ / duyệt / từ chối & Lý do](#12-công-thức-số-tiền-yêu-cầu--hợp-lệ--duyệt--từ-chối--lý-do)
13. [Các điểm cần lưu ý phát hiện khi đối chiếu mã nguồn](#13-các-điểm-cần-lưu-ý-phát-hiện-khi-đối-chiếu-mã-nguồn)

---

## 1. Tổng quan phân hệ

Hồ sơ bồi thường (bảng `YeuCauBoiThuong`) là bản ghi trung tâm. Mỗi hồ sơ gắn với:

| Thành phần | Bảng | Quan hệ |
|---|---|---|
| Hợp đồng bảo hiểm → Khách hàng, DNBH | `HopDongBaoHiem` → `KhachHang`, `NhaBaoHiem` | N-1 |
| Hồ sơ y tế (chẩn đoán ICD-10, ngày nhập/xuất viện, CSYT) | `HoSoYTe` → `CoSoYTe` | 1-N (giao diện chỉ dùng bản ghi đầu tiên theo `MaHSYT`) |
| Bảng kê chi phí | `ChiPhiBoiThuong` | 1-N |
| Chứng từ đính kèm | `ChungTuBoiThuong` | 1-N |
| Nhật ký xử lý | `LichSuBoiThuong` | 1-N |
| Lượt gửi DNBH → Phản hồi DNBH | `LuotGuiBoiThuong` → `PhanHoiNhaBaoHiem` | 1-N → 1-N |
| Yêu cầu bổ sung từ DNBH | `YeuCauBoSungThongTin` | 1-N |
| Log kỹ thuật API | `NhatKyTichHop` (gắn qua `MaLuotGui`) | 1-N |

Quy trình chuẩn có 3 bước, đúng như thanh tiến trình trên màn hình chi tiết (`renderClaimInsurerFeedback` trong `app.js`):

```mermaid
flowchart LR
    A[Tạo hồ sơ<br/>Received] --> B{Bước 1<br/>Tiền kiểm nội bộ}
    B -- Đạt --> C[PreValidationOk]
    B -- Không đạt --> D[NeedMoreInfo]
    D -- Bổ sung chứng từ / sửa hồ sơ --> B
    C --> E[Bước 2: Gửi DNBH - Outbound<br/>SubmittedToInsurer]
    E --> F{Bước 3: Kết quả DNBH - Inbound}
    F -- APPROVED --> G[Approved]
    F -- PARTIALLY_APPROVED --> H[PartiallyApproved]
    F -- REJECTED --> I[Rejected]
    F -- NEED_MORE_INFO --> D
```

---

## 2. Phân quyền thao tác

### 2.1. Mô hình quyền (RBAC theo 5 phân hệ)

Quyền hiệu lực của một tài khoản = **quyền của vai trò** (`VaiTro.QuyenHan`, JSONB) ghi đè bởi **quyền tùy chỉnh của tài khoản** (`TaiKhoan.QuyenTuyChinh`). Một mức quyền "đạt" khi thứ hạng của nó lớn hơn hoặc bằng mức yêu cầu: `NONE=0 < VIEW=1 < CREATE=EXECUTE=2 < FULL=3` (`PERMISSION_LEVEL_RANK`).

| Phân hệ | Ý nghĩa | Các mức |
|---|---|---|
| `DASHBOARD` | Tổng quan & KPI | NONE / VIEW / FULL |
| `CLAIMS_INTAKE` | Xem danh sách/chi tiết, lịch sử, nộp hồ sơ mới | NONE / VIEW / CREATE / FULL |
| `CLAIMS_ASSESSMENT` | Chứng từ, tiền kiểm, gửi DNBH, ghi nhận kết quả DNBH | NONE / EXECUTE / FULL |
| `CATALOGS` | Danh mục CSYT, DNBH, Hợp đồng | NONE / VIEW / FULL |
| `SYSTEM_CONFIG` | Tài khoản, phân quyền, giám sát thiết bị | NONE / FULL |

Quyền mặc định theo vai trò (`DEFAULT_ROLE_PERMISSIONS`, trùng với dữ liệu hiện có trong CSDL):

| Vai trò | DASHBOARD | CLAIMS_INTAKE | CLAIMS_ASSESSMENT | CATALOGS | SYSTEM_CONFIG |
|---|---|---|---|---|---|
| `ROL001` Quản trị viên | FULL | FULL | FULL | FULL | FULL |
| `ROL002` Nhân viên (danh mục) | VIEW | CREATE | NONE | FULL | NONE |
| `ROL003` Nhân viên thẩm định sơ bộ | VIEW | CREATE | EXECUTE | VIEW | NONE |
| `ROL004` Chuyên viên thẩm định cao cấp | VIEW | CREATE | EXECUTE | VIEW | NONE |
| `ROL005` Chuyên viên CSKH | VIEW | CREATE | NONE | VIEW | NONE |

### 2.2. Ma trận nút thao tác trong phân hệ Hồ sơ

| Thao tác | API | Quyền yêu cầu (server) | ROL001 | ROL002 | ROL003 | ROL004 | ROL005 |
|---|---|---|:-:|:-:|:-:|:-:|:-:|
| Xem danh sách / chi tiết / lịch sử | `GET /api/portal/claims[/:id]`, `GET /api/portal/claim-history[/:id]` | `CLAIMS_INTAKE ≥ VIEW` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Xuất Excel/CSV danh sách | `GET /api/portal/claims/export` | `CLAIMS_INTAKE ≥ VIEW` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Tạo hồ sơ mới | `POST /api/portal/claims` | `CLAIMS_INTAKE ≥ CREATE` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Chỉnh sửa hồ sơ | `PUT/PATCH /api/portal/claims/:id` | `CLAIMS_INTAKE ≥ CREATE` **hoặc** `CLAIMS_ASSESSMENT ≥ EXECUTE` | ✔ | ✔ | ✔ | ✔ | ✔ |
| Tải lên chứng từ | `POST /api/claims/:id/documents` | `CLAIMS_ASSESSMENT ≥ EXECUTE` | ✔ | ✘ | ✔ | ✔ | ✘ |
| Xác thực / từ chối / đặt lại chứng từ, Xác thực tất cả | `PATCH .../documents/:docId/verify`, `POST .../documents/verify-all` | `CLAIMS_ASSESSMENT ≥ EXECUTE` | ✔ | ✘ | ✔ | ✔ | ✘ |
| Xem nội dung chứng từ | `GET .../documents/:docId/content` | Chỉ yêu cầu đăng nhập, không kiểm tra quyền phân hệ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Tiền kiểm tra | `POST /api/portal/claims/:id/validate` | `CLAIMS_ASSESSMENT ≥ EXECUTE` | ✔ | ✘ | ✔ | ✔ | ✘ |
| Gửi DNBH / Gửi lại DNBH | `POST /api/portal/claims/:id/submit-insurer` | `CLAIMS_ASSESSMENT ≥ EXECUTE` | ✔ | ✘ | ✔ | ✔ | ✘ |
| Xác nhận / Cập nhật kết quả DNBH | `POST /api/portal/claims/:id/insurer-decision` | `CLAIMS_ASSESSMENT ≥ EXECUTE` | ✔ | ✘ | ✔ | ✔ | ✘ |

Trên giao diện, `applyRolePermissionsUI()` ẩn các nút **Tiền kiểm tra**, **Gửi DNBH**, **Xác nhận kết quả DNBH** và khung **Tải chứng từ** khi người dùng không có quyền `ASSESS_CLAIMS` (tương ứng `CLAIMS_ASSESSMENT ≥ EXECUTE`). Ngoài quyền, các nút này còn phụ thuộc trạng thái hồ sơ (mục 6).

> [!IMPORTANT]
> **Mọi API nghiệp vụ bắt buộc đăng nhập.** Middleware chỉ chấp nhận token do `POST /api/auth/login` cấp (chữ ký HMAC, hạn 24 giờ, phiên chưa bị thu hồi) trong header `Authorization: Bearer <token>`. Request không có token trả **401** `AUTH_REQUIRED`. Token sai/hết hạn, hoặc chỉ gửi `x-account-id` / mã tài khoản thô thì trả **401** `SESSION_EXPIRED`; giao diện khi đó tự đưa về màn hình đăng nhập. (Trước bản sửa ngày 06/12/2026, request không có token được tự gán quyền Quản trị viên.)

### 2.3. Tài khoản hiện có trong CSDL `Insurance_VI`

| Mã TK | Tên đăng nhập | Vai trò | Nhân viên |
|---|---|---|---|
| ACC001 | `admin` | ROL001 | EMP001 Phan Hồng Phúc |
| ACC002 | `catalog` (trong `seed_data_vi.sql`: `catalog_minh`) | ROL002 | EMP002 Phan Thị Minh |
| ACC003 | `claims` (trong `seed_data_vi.sql`: `claims_okada`) | ROL003 | EMP003 Okada |
| ACC004 | `senior_tuan` | ROL004 | EMP004 Nguyễn Minh Tuấn |

Chưa có tài khoản nào thuộc `ROL005`. Mật khẩu ban đầu theo `seed_data_vi.sql`.

---

## 3. Vòng đời 9 trạng thái hồ sơ

### 3.1. Bảng trạng thái

Trong CSDL, cùng một trạng thái có thể được lưu bằng nhiều cách viết khác nhau: dữ liệu seed dùng dạng có gạch dưới, còn mã nguồn ghi dạng PascalCase. Hàm `normalizeClaimStatus()` gộp tất cả về **mã chuẩn hóa** trước khi trả về giao diện, và `expandClaimStatusFilterGroup()` mở rộng ngược lại khi lọc.

| # | Mã chuẩn hóa | Các biến thể chấp nhận trong DB | Nhãn tiếng Việt | Ai/thao tác nào đặt trạng thái này | Thao tác hợp lệ tiếp theo (theo giao diện) |
|---|---|---|---|---|---|
| 1 | `Received` | Received, RECEIVED | Mới tiếp nhận | Tạo hồ sơ; Sửa hồ sơ đang `PreValidationOk` | Sửa, Tải chứng từ, Tiền kiểm |
| 2 | `PendingVerification` | PendingVerification, Pending_Verification, PENDING_VERIFICATION | Chờ kiểm tra | **Chỉ có trong dữ liệu seed**, không có mã nào ghi ra | Tiền kiểm (không được sửa) |
| 3 | `PreValidationOk` | PreValidationOk, Ready to Submit, READY TO SUBMIT | Đạt tiền kiểm | Tiền kiểm đạt | Gửi DNBH, Sửa (sẽ về `Received`) |
| 4 | `NeedMoreInfo` | NeedMoreInfo, Need_More_Info, NEED_MORE_INFO, Pending Docs, PENDING DOCS | Cần bổ sung | Tiền kiểm không đạt; DNBH trả `NEED_MORE_INFO` | Sửa, Tải chứng từ, Tiền kiểm lại (chỉ gửi lại DNBH sau khi đạt tiền kiểm). Nếu đã từng gửi: Cập nhật kết quả DNBH |
| 5 | `SubmittedToInsurer` | SubmittedToInsurer, Submitted, SUBMITTED | Đã gửi DNBH | Gửi DNBH thành công | Xác nhận kết quả DNBH |
| 6 | `FailedSubmission` | FailedSubmission, Failed_Submission, FAILED_SUBMISSION | Lỗi gửi DNBH | **Chỉ có trong dữ liệu seed** (hệ thống không gọi API thật nên không phát sinh lỗi) | Sửa, Tiền kiểm lại rồi mới Gửi lại DNBH |
| 7 | `Approved` | Approved, APPROVED | Đã duyệt | DNBH `APPROVED` | Cập nhật kết quả DNBH |
| 8 | `PartiallyApproved` | PartiallyApproved, Partially_Approved, Partially Approved, Partially approved, PARTIALLY_APPROVED | Duyệt một phần | DNBH `PARTIALLY_APPROVED` | Cập nhật kết quả DNBH |
| 9 | `Rejected` | Rejected, REJECTED | Từ chối | DNBH `REJECTED` | Cập nhật kết quả DNBH |

Phân bố hiện tại trong `Insurance_VI` (31 hồ sơ): Approved 7, Partially_Approved 4, Submitted 4, Need_More_Info 4 + NeedMoreInfo 1, Rejected 3, Received 3, Pending_Verification 3, Failed_Submission 2.

### 3.2. Sơ đồ chuyển trạng thái (theo mã nguồn)

```mermaid
stateDiagram-v2
    [*] --> Received: POST /claims (tạo mới)
    Received --> PreValidationOk: Tiền kiểm đạt
    Received --> NeedMoreInfo: Tiền kiểm không đạt
    PendingVerification --> PreValidationOk: Tiền kiểm đạt
    PendingVerification --> NeedMoreInfo: Tiền kiểm không đạt
    NeedMoreInfo --> PreValidationOk: Tiền kiểm lại đạt
    PreValidationOk --> Received: Sửa hồ sơ (bắt buộc tiền kiểm lại)
    PreValidationOk --> SubmittedToInsurer: Gửi DNBH
    FailedSubmission --> PreValidationOk: Tiền kiểm lại đạt
    FailedSubmission --> NeedMoreInfo: Tiền kiểm lại không đạt
    SubmittedToInsurer --> Approved: DNBH APPROVED
    SubmittedToInsurer --> PartiallyApproved: DNBH PARTIALLY_APPROVED
    SubmittedToInsurer --> Rejected: DNBH REJECTED
    SubmittedToInsurer --> NeedMoreInfo: DNBH NEED_MORE_INFO
    Approved --> [*]
    PartiallyApproved --> [*]
    Rejected --> [*]
```

Server **chặn** các bước nhảy ngoài sơ đồ (trả **400**):

| Thao tác | Chỉ được phép khi | Thông báo khi bị chặn |
|---|---|---|
| Tiền kiểm | Trạng thái **không** thuộc {SubmittedToInsurer, Approved, PartiallyApproved, Rejected} | `Hồ sơ CLMxxx đang ở trạng thái "Đã duyệt" (đã gửi DNBH hoặc đã có kết quả thẩm định) nên không thể chạy tiền kiểm.` |
| Gửi / Gửi lại DNBH | Trạng thái = **PreValidationOk** (hồ sơ đang chờ DNBH thì trả `alreadySubmitted`, không lỗi) | `Hồ sơ CLMxxx chưa đạt tiền kiểm (trạng thái hiện tại: "Mới tiếp nhận"). Vui lòng chạy Tiền kiểm tra và chỉ gửi DNBH khi hồ sơ ở trạng thái "Đạt tiền kiểm".` |
| Ghi kết quả DNBH | Lượt gửi mới nhất là `Sent`/`Acknowledged` **và** trạng thái thuộc {SubmittedToInsurer, NeedMoreInfo, Approved, PartiallyApproved, Rejected} | `Hồ sơ CLMxxx chưa được gửi sang DNBH hoặc đang chờ gửi lại (...). Chỉ ghi nhận kết quả DNBH sau khi hồ sơ đã được gửi thành công.` |

---

## 4. Mục Hồ sơ bồi thường: danh sách, lọc, xuất file

| Chức năng | API | Hành vi |
|---|---|---|
| Danh sách | `GET /api/portal/claims?status=&keyword=` | Trả toàn bộ hồ sơ (không phân trang), sắp xếp `NgayYeuCau DESC, MaYCBT DESC`. `ApprovedAmount` = `SUM(ChiPhiBoiThuong.SoTienDuyet)`. |
| Lọc trạng thái | tham số `status` | `status=ALL` hoặc để trống: không lọc. Một mã chuẩn hóa (vd `NeedMoreInfo`) được mở rộng thành mọi biến thể DB (`= ANY(...)`). |
| Tìm từ khóa | tham số `keyword` | `ILIKE` trên **Số hồ sơ (`SoYCBT`), Tên khách hàng, Số hợp đồng**. |
| Xuất file | `GET /api/portal/claims/export?status=&keyword=&format=xlsx\|csv` | Cùng bộ lọc. Từ khóa còn khớp thêm **Mã tham chiếu DNBH**. Tên tệp `danh-sach-ho-so-boi-thuong-YYYY-MM-DD.xlsx/csv`. CSV là UTF-8 có BOM, phân cách dấu phẩy. |

Các cột của tệp xuất: Mã hệ thống, Số hồ sơ, Số hợp đồng, Khách hàng, **Số CCCD**, Đơn vị bảo hiểm, Cơ sở y tế, Loại điều trị, Mã bệnh ICD-10, Chẩn đoán, Ngày khám, Ngày nộp, Số tiền yêu cầu, Số tiền được duyệt, Trạng thái (nhãn tiếng Việt), Mã tham chiếu DNBH.

> [!NOTE]
> Tệp xuất chứa **Số CCCD dạng rõ** (dữ liệu cá nhân theo NĐ 13/2023). Mọi vai trò có `CLAIMS_INTAKE ≥ VIEW` đều xuất được.

---

## 5. Tạo hồ sơ mới

### 5.1. Kiểm tra trên giao diện (tab *Nộp hồ sơ mới*, `handleCreateClaim`)

Bắt buộc: chọn Hợp đồng, chọn Cơ sở y tế, chọn Mã bệnh ICD-10 từ danh mục, nhập Chẩn đoán, chọn Ngày khám/sự kiện, và có ít nhất 1 khoản mục chi phí với **tên khác rỗng và số tiền > 0**. Tổng tiền yêu cầu do giao diện tự tính bằng tổng các khoản mục.

Loại điều trị (`LoaiYCBT` = `HoSoYTe.LoaiDieuTri`): `OUTPATIENT` Ngoại trú, `INPATIENT` Nội trú, `DENTAL` Nha khoa, `MATERNITY` Thai sản.

Nếu người dùng chọn kèm tệp đính kèm, sau khi tạo hồ sơ thành công giao diện gọi tiếp `POST /api/claims/:id/documents` với nguồn `customer`.

### 5.2. Xử lý tại server (`createClaim`, một transaction)

1. Bắt buộc có `policyId`, nếu thiếu thì trả **400** "Vui lòng chọn Hợp đồng bảo hiểm hợp lệ để tạo hồ sơ.". Bắt buộc có `providerId`, nếu thiếu thì trả **400** "Vui lòng chọn Cơ sở y tế khám/điều trị hợp lệ.". Hợp đồng không tồn tại thì trả **404**.
2. `MaNBH` lấy theo hợp đồng.
3. Sinh mã theo số lớn nhất hiện có cộng 1:
   - `MaYCBT = CLMnnn` (vd `CLM031`)
   - `SoYCBT = CLM-YYYYMMDD-nnnn`, trong đó ngày là ngày tạo **theo giờ UTC** (`toISOString`), ví dụ `CLM-20261205-0031`.
   - `MaHSYT = MEDnnn`, `MaChiPhi = EXPnnn`, `MaLichSu = HISnnn`
4. Ghi 4 bảng:

| Bảng | Giá trị chính |
|---|---|
| `YeuCauBoiThuong` | `TrangThaiYCBT='Received'`, `NgayYeuCau=CURRENT_DATE`, `SoTienYeuCau = claimAmount` (nếu có) hoặc tổng khoản mục, `KenhTiepNhan='WEB_PORTAL'` (mặc định), `NguoiTao` = nhân viên của tài khoản đăng nhập, `NguoiXuLy` = `assignedTo` hoặc người tạo |
| `HoSoYTe` | Mã ICD-10 được `trim().toUpperCase()` (vd `k35.8` → `K35.8`). Ngày nhập viện mặc định = ngày sự kiện. `LoaiDieuTri = LoaiYCBT` |
| `ChiPhiBoiThuong` | Mỗi khoản mục: `SoTienHopLe = SoTienYeuCau`; `SoTienTuChoi`, `SoTienDuyet`, `LyDo` = NULL. `MaQuyenLoi` mặc định `OUT_GEN` |
| `LichSuBoiThuong` | `LoaiTacNhan='Employee'`, `NULL → Received`, ghi chú "Hồ sơ bồi thường mới được khởi tạo qua Portal" |

Giá trị mặc định khi gọi API trực tiếp mà không truyền: mã chẩn đoán `K29.7`, loại `OUTPATIENT`, ngày sự kiện = hôm nay. Nếu không truyền `expenses`, hệ thống tạo 1 khoản "Chi phí khám và điều trị y tế" (`OUT_EXAM`) bằng `claimAmount`.

> [!NOTE]
> Server **không** kiểm tra định dạng ICD-10, trạng thái hợp đồng hay khớp tổng tiền khi tạo hồ sơ. Các điều kiện này chỉ được kiểm ở bước Tiền kiểm. Ví dụ đã chạy thử: tạo hồ sơ với ICD `K2` và `claimAmount=999.000` trong khi tổng khoản mục là 500.000 vẫn thành công.

---

## 6. Mục Chi tiết hồ sơ bồi thường

`GET /api/portal/claims/:id` (gọi `claimService.getClaimDetails`) trả về các khối sau, kèm `ClaimStatus` đã chuẩn hóa:

| Khối | Nội dung |
|---|---|
| `claim` | Mã, số hồ sơ, loại, ngày nộp, ngày sự kiện, tổng tiền, trạng thái, mô tả, kênh, người tạo, người xử lý (kèm phòng ban), mã tham chiếu DNBH |
| `policy` | Số HĐ nội bộ và tại DNBH, ngày bắt đầu/kết thúc, `PolicyStatus`, lần đồng bộ cuối |
| `customer` | Họ tên, ngày sinh, SĐT, email, địa chỉ, **CCCD**, `ConsentAt`, `ConsentVersion` |
| `insurer` | Mã, ký hiệu, tên, email, trạng thái DNBH |
| `medicalRecord` | Bản ghi `HoSoYTe` đầu tiên + thông tin CSYT (mạng bảo lãnh, trạng thái) |
| `expenses` | Bảng kê: yêu cầu, hợp lệ, duyệt, từ chối, lý do |
| `documents` | Chứng từ: loại, đường dẫn, MIME, dung lượng, **mã băm**, nguồn, trạng thái xác minh, người/thời gian xác minh, thời gian gửi DNBH |
| `history`, `infoRequests`, `insurerResponses`, `claimSubmissions` | Dữ liệu cho dòng thời gian và luồng liên thông DNBH (xem tài liệu 02) |

Các nút trên thanh công cụ của màn hình chi tiết:

| Nút | Hiện khi | Trạng thái nút |
|---|---|---|
| **Chỉnh sửa** (`btn-open-edit-claim`) | Trạng thái ∈ {Received, PreValidationOk, NeedMoreInfo, FailedSubmission} **và** có quyền tạo hoặc thẩm định | |
| **Tiền kiểm tra** (`btn-run-prevalidation`) | Có quyền thẩm định **và** trạng thái không thuộc {SubmittedToInsurer, Approved, PartiallyApproved, Rejected} | |
| **Gửi DNBH** (`btn-submit-to-insurer`) | Có quyền thẩm định | **Chỉ bật khi `PreValidationOk`** (chữ "Gửi lại DNBH" nếu đã có lượt gửi trước). `SubmittedToInsurer`: khoá, chữ "Đã gửi DNBH (Chờ phản hồi)". Kết quả cuối: khoá, chữ "Đã hoàn tất DNBH". Mọi trạng thái khác: khoá, di chuột hiện "Hồ sơ cần đạt tiền kiểm trước khi gửi sang DNBH" |
| **Xác nhận / Cập nhật kết quả DNBH** (topbar + khung) | Có quyền thẩm định **và** lượt gửi mới nhất `Sent`/`Acknowledged` **và** trạng thái thuộc {SubmittedToInsurer, NeedMoreInfo, Approved, PartiallyApproved, Rejected}. Hộp thoại kiểm tra lại điều kiện này khi mở | Chữ "Cập nhật kết quả DNBH" khi đã có phản hồi trước đó |

---

## 7. Chỉnh sửa hồ sơ: khi nào được, khi nào bị chặn

### 7.1. Điều kiện

| Điều kiện | Được sửa | Bị chặn |
|---|---|---|
| **Trạng thái** (sau chuẩn hóa) | `Received`, `PreValidationOk`, `NeedMoreInfo`, `FailedSubmission` | `PendingVerification`, `SubmittedToInsurer`, `Approved`, `PartiallyApproved`, `Rejected` |
| **Quyền** | `CLAIMS_INTAKE ≥ CREATE` **hoặc** `CLAIMS_ASSESSMENT ≥ EXECUTE` | Không có cả hai quyền thì trả 403 |
| **Giao diện** | Nút *Chỉnh sửa* hiện | Nút *Chỉnh sửa* bị ẩn |
| **API** | `PUT/PATCH /api/portal/claims/:id` trả 200 | Trả **400**: `Hồ sơ CLMxxx đang ở trạng thái "<Mã>" (đã gửi DNBH hoặc đã chốt kết quả thẩm định) nên không thể chỉnh sửa.` |

Lỗi khác: hợp đồng mới không tồn tại thì trả **404**. Gửi `expenses: []` thì trả **400** "Bảng kê chi phí phải có ít nhất 1 khoản mục hợp lệ.". Thiếu CSYT thì trả **400**.

### 7.2. Tác động khi lưu (`updateClaim`, một transaction có `SELECT ... FOR UPDATE`)

1. **Đổi hợp đồng** thì `MaNBH` tự đổi theo DNBH của hợp đồng mới.
2. **Bảng kê chi phí** (chỉ khi payload có mảng `expenses`):
   - Dòng có `expenseId` đã tồn tại được **cập nhật** loại, mã quyền lợi, `SoTienYeuCau`, và đặt `SoTienHopLe = SoTienYeuCau`.
   - Dòng không có `expenseId` được **thêm mới** với mã `EXPnnn`.
   - Dòng cũ không còn trong payload bị **xóa**.
   - `SoTienYeuCau` của hồ sơ được tính lại bằng tổng các khoản mục. Số tiền âm bị ép về 0.
3. **Trạng thái:** đang `PreValidationOk` thì tự chuyển về `Received` để bắt buộc tiền kiểm lại. Các trạng thái được phép sửa khác giữ nguyên. Riêng trạng thái lưu dạng cũ (vd `Need_More_Info`) sẽ được ghi lại thành dạng chuẩn `NeedMoreInfo`.
4. **Hồ sơ y tế:** cập nhật bản ghi `HoSoYTe` đầu tiên, hoặc tạo mới nếu chưa có. Gửi `dischargeDate: ''` hoặc `null` sẽ xóa ngày xuất viện. Ngày nhận cả định dạng `YYYY-MM-DD` và `DD/MM/YYYY`.
5. **Lịch sử:** ghi `LichSuBoiThuong` với `LoaiTacNhan='Employee'`. Ghi chú được ghép theo thay đổi và cắt còn tối đa 255 ký tự. Ví dụ đã chạy thử:
   > `Cập nhật thông tin hồ sơ bồi thường; tổng tiền 12.000.000 đ → 12.500.000 đ; 3 khoản mục chi phí; chuyển về Mới tiếp nhận để tiền kiểm lại`

> [!NOTE]
> Khi sửa, các cột `SoTienDuyet`, `SoTienTuChoi`, `LyDo` của khoản mục cũ **không bị xóa**. Trường hợp hồ sơ `NeedMoreInfo` đã từng có quyết định DNBH trước đó, các số liệu duyệt cũ vẫn còn hiển thị cho tới khi DNBH trả kết quả mới.

---

## 8. Chứng từ đính kèm & mã băm SHA-256

### 8.1. Tải lên (`POST /api/claims/:id/documents`, form-data `file`, `documentType`, `source`)

| Quy tắc | Giá trị |
|---|---|
| Định dạng cho phép | JPG, PNG, WEBP, GIF, PDF, DOC, DOCX (theo MIME) |
| Dung lượng tối đa | 25 MB |
| Loại chứng từ trên giao diện | `FINANCIAL_INVOICE` Hóa đơn tài chính, `MEDICAL_PRESCRIPTION` Toa thuốc, `DISCHARGE_SUMMARY` Giấy ra viện, `DIAGNOSIS_REPORT` Chẩn đoán hình ảnh, `TEST_RESULT` Kết quả xét nghiệm, `OTHER` |
| Nguồn | `customer` (mặc định) / `employee` / `insurer` |
| Lưu trữ | `uploads/claims/YYYY/MM/<MaYCBT>/<timestamp>_<tên tệp>` |
| Mã chứng từ | `DOCnnn` |
| Trạng thái ban đầu | `PENDING` |

### 8.2. Chống trùng bằng SHA-256

Hệ thống tính `SHA-256` trên toàn bộ nội dung tệp (64 ký tự hex, cột `MaBamTep`) rồi tìm trong toàn bộ `ChungTuBoiThuong`. Lưu ý truy vấn chỉ lấy **bản ghi trùng đầu tiên** (`LIMIT 1`):

| Trường hợp | Kết quả |
|---|---|
| Trùng với chứng từ **của chính hồ sơ này** | Từ chối lưu. Thông báo: `Tệp này đã được tải lên trước đó cho chính hồ sơ này (Mã tài liệu: DOCxxx).` (HTTP **500**, vì lỗi không gắn `statusCode`) |
| Trùng với chứng từ **của hồ sơ khác** | **Vẫn lưu**, trả HTTP 201 kèm `warning`: `Cảnh báo: Tệp này có nội dung trùng khớp hoàn toàn với chứng từ thuộc hồ sơ CLM-...!` |
| Không trùng | Lưu bình thường, `warning = null` |

### 8.3. Xác thực chứng từ

| Thao tác | API | Kết quả |
|---|---|---|
| Xác thực | `PATCH .../verify` `{status:'VERIFIED'}` | `TrangThaiXacMinh='VERIFIED'`, ghi người và thời gian xác minh |
| Từ chối | `{status:'REJECTED', note}` | `REJECTED`. Chứng từ này **bị loại khỏi** kiểm tra chứng từ tối thiểu khi tiền kiểm |
| Đặt lại | `{status:'PENDING'}` | Về `PENDING`, xóa người và thời gian xác minh |
| Xác thực tất cả | `POST .../verify-all` | Chuyển mọi chứng từ `PENDING` của hồ sơ sang `VERIFIED` |
| Trạng thái khác | | **400** "Trạng thái xác thực không hợp lệ..." |

Mỗi thao tác ghi 1 dòng `LichSuBoiThuong` với `TrangThaiCu = TrangThaiMoi` (trạng thái hồ sơ không đổi). Ví dụ ghi chú: `Từ chối (không hợp lệ) chứng từ DOC076 (FINANCIAL_INVOICE): Hóa đơn mờ`, `Xác thực đồng loạt 2 chứng từ (DOC077, DOC076) đạt yêu cầu hợp lệ`.

**Xem nội dung chứng từ:** `GET .../documents/:docId/content[?download=1]`. Với bản ghi seed không có tệp vật lý, server trả một **tệp mẫu thay thế** và gắn header `X-Document-Sample: true`.

---

## 9. Tiền kiểm tra (Pre-validation): đạt / không đạt

`POST /api/portal/claims/:id/validate` gọi `validateClaimBeforeDispatch()` trên toàn bộ dữ liệu chi tiết hồ sơ:

- **Đạt** khi `errors` rỗng. Hồ sơ chuyển sang `PreValidationOk` ("Đạt tiền kiểm").
- **Không đạt** khi có ít nhất 1 lỗi. Hồ sơ chuyển sang `NeedMoreInfo` ("Cần bổ sung").
- `warnings` **không** làm trượt tiền kiểm.

### 9.1. Năm nhóm điều kiện (lỗi chặn – `errors`)

| # | Nhóm | Điều kiện ĐẠT | Thông báo khi KHÔNG ĐẠT |
|---|---|---|---|
| 1 | Khách hàng & đồng thuận (NĐ 13) | `KhachHang.ThoiGianDongY` **và** `PhienBanDongY` khác rỗng; `SoCCCD` khác rỗng | "Khách hàng chưa hoàn tất ký thỏa thuận đồng thuận chia sẻ dữ liệu cá nhân (Consent)." / "Thiếu số định danh cá nhân (CCCD/CMND) của người được bảo hiểm." |
| 2 | Hiệu lực hợp đồng | `TrangThaiHDBH = 'EFFECTIVE'` (đúng chữ hoa) **và** `NgayBatDau ≤ NgaySuCo ≤ NgayKetThuc` | "Hợp đồng bảo hiểm không ở trạng thái hiệu lực (Hiện tại: SUSPENDED)." / "Ngày xảy ra sự kiện bảo hiểm (...) nằm ngoài thời hạn hợp đồng (... đến ...)." |
| 3 | Bệnh án & ICD-10 | Có `HoSoYTe`; mã khớp `^[A-Z][0-9]{2}(\.[0-9]{1,2})?$` (vd `A09`, `K29.7`, `M54.50`); có `NgayNhapVien` | "Mã chẩn đoán bệnh (K2) không đúng định dạng ICD-10." / "Thiếu ngày tiếp nhận khám/nhập viện." / "Thiếu thông tin bệnh án và chẩn đoán điều trị y tế." |
| 4 | Đối soát chi phí | Có ít nhất 1 khoản mục **và** \|Σ `ChiPhiBoiThuong.SoTienYeuCau` − `YeuCauBoiThuong.SoTienYeuCau`\| ≤ **1 đồng** | "Hồ sơ chưa có bất kỳ khoản mục chi phí yêu cầu bồi thường nào." / "Tổng chi tiết các khoản chi phí (500.000 đ) không khớp với tổng tiền yêu cầu (500.002 đ)." |
| 5 | Chứng từ tối thiểu | Có ít nhất 1 chứng từ. Trong các chứng từ **không bị REJECTED** phải có `FINANCIAL_INVOICE` **và** ít nhất 1 chứng từ y tế thuộc {`MEDICAL_PRESCRIPTION`, `DISCHARGE_PAPER`, `DISCHARGE_SUMMARY`, `MEDICAL_REPORT`, `DIAGNOSIS_REPORT`, `TEST_RESULT`} | "Hồ sơ chưa được tải lên bất kỳ tài liệu hay chứng từ nào." / "Thiếu hóa đơn tài chính / hóa đơn điện tử hợp lệ (Bắt buộc đối với thanh toán hoàn trả)." / "Thiếu chứng từ y tế hợp lệ (Toa thuốc, Giấy ra viện hoặc Bệnh án)." |

Chứng từ ở trạng thái `PENDING` vẫn được tính là hợp lệ cho nhóm 5. Chỉ chứng từ `REJECTED` mới bị loại.

### 9.2. Ba cảnh báo (`warnings`, không chặn)

| Cảnh báo | Điều kiện |
|---|---|
| "Có N chứng từ bị đánh dấu không hợp lệ (REJECTED)..." | Có chứng từ `REJECTED` |
| "Còn N chứng từ đang ở trạng thái chờ nhân viên xác minh (PENDING). Khuyến nghị xác thực trước khi gửi sang DNBH." | Có chứng từ `PENDING` |
| "Một số tệp đính kèm chưa hoàn tất tính toán mã băm SHA-256..." | Có chứng từ không bị REJECTED mà `MaBamTep` rỗng hoặc độ dài khác 64 |

### 9.3. Ghi nhận kết quả

- Nếu trạng thái **thô** trong DB khác trạng thái mới, hệ thống ghi `LichSuBoiThuong` với `LoaiTacNhan='System'`, `MaTacNhan` = nhân viên bấm nút, và ghi chú:
  - Khi đạt: "Hồ sơ đã vượt qua tiền kiểm tra sơ bộ, đạt điều kiện gửi nhà bảo hiểm"
  - Khi không đạt: "Hồ sơ cần bổ sung: " + các lỗi nối bằng "; "
- Kết quả `errors` và `warnings` được hiển thị ở hộp kết quả Pre-validation trên màn hình chi tiết.

Các ví dụ đã chạy thử trên bản sao CSDL (mỗi hồ sơ đều có đủ hóa đơn và toa thuốc ở trạng thái PENDING):

| Kịch bản | Trạng thái mới | Lỗi |
|---|---|---|
| Hồ sơ hợp lệ trên POL002 | PreValidationOk | (kèm 1 cảnh báo PENDING) |
| Hợp đồng POL024 (`SUSPENDED`) | NeedMoreInfo | Hợp đồng không ở trạng thái hiệu lực (SUSPENDED) |
| Hợp đồng POL028 (`EXPIRED`), sự kiện trong hạn HĐ | NeedMoreInfo | ... (Hiện tại: EXPIRED) |
| Ngày sự kiện 2025-06-01 trên POL002 (hiệu lực từ 2026-01-03) | NeedMoreInfo | Ngày xảy ra sự kiện... nằm ngoài thời hạn hợp đồng |
| ICD `K2` hoặc `K29.123` | NeedMoreInfo | Mã chẩn đoán bệnh không đúng định dạng ICD-10 |
| `claimAmount` lệch 2 đồng | NeedMoreInfo | Tổng chi tiết... không khớp |
| `claimAmount` lệch 1 đồng | **PreValidationOk** | (được dung sai) |
| Chỉ có toa thuốc | NeedMoreInfo | Thiếu hóa đơn tài chính |
| Hóa đơn + chứng từ `OTHER` | NeedMoreInfo | Thiếu chứng từ y tế hợp lệ |
| Hóa đơn bị đánh `REJECTED` | NeedMoreInfo | Thiếu hóa đơn tài chính (kèm cảnh báo REJECTED) |
| Khách hàng `ThoiGianDongY = NULL` | NeedMoreInfo | Khách hàng chưa hoàn tất... (Consent) |

> [!NOTE]
> Ghi chú lịch sử được cắt còn tối đa 255 ký tự (kết thúc bằng `...`) cho vừa cột `LichSuBoiThuong.GhiChu VARCHAR(255)`; danh sách lỗi đầy đủ vẫn trả về trong `validationResult.errors`. Ngày trong thông báo hiển thị dạng `DD/MM/YYYY`. (Trước bản sửa ngày 06/12/2026, hồ sơ có nhiều lỗi dài làm API trả 500 và trạng thái không đổi.)

---

## 10. Gửi nhà bảo hiểm (Outbound)

`POST /api/portal/claims/:id/submit-insurer` (`submitClaimToInsurer`, một transaction, khóa hồ sơ bằng `FOR UPDATE`). Trước khi xử lý, hệ thống đồng bộ sequence của 4 bảng IDENTITY (`syncIntegrationSequences`) để tránh trùng khóa khi dữ liệu seed được nạp bằng `OVERRIDING SYSTEM VALUE`.

> [!IMPORTANT]
> Hệ thống **không gọi HTTP thật** sang DNBH. Lượt gửi luôn được ghi `TrangThaiGui='Sent'` và log Outbound luôn là `HTTP 200`, độ trễ cố định `145 ms`. Mã tham chiếu DNBH do Portal tự sinh theo mẫu `<KyHieuNBH>-REF-<5 số cuối timestamp>`.

### 10.1. Ba nhánh xử lý

```mermaid
flowchart TD
    S[Bấm Gửi DNBH] --> L[Đọc lượt gửi mới nhất<br/>LuotGuiBoiThuong ORDER BY LanThu DESC]
    L --> A{Trạng thái = SubmittedToInsurer<br/>và lượt mới nhất Sent/Acknowledged?}
    A -- Có --> R1[Nhánh 1 - Chống gửi trùng<br/>Không ghi gì, trả alreadySubmitted: true]
    A -- Không --> G{Trạng thái = PreValidationOk?}
    G -- Không --> X[400 - chưa đạt tiền kiểm]
    G -- Có --> B{Lượt mới nhất = Sent<br/>chưa có phản hồi?}
    B -- Có --> R2[Nhánh 2 - Đồng bộ Mức 1 → Mức 2<br/>Chỉ đổi trạng thái sang SubmittedToInsurer<br/>+ 1 dòng lịch sử, trả syncedFromExisting: true]
    B -- Không --> R3[Nhánh 3 - Tạo lượt gửi mới<br/>LanThu = MAX + 1]
```

| Nhánh | Khi nào | Dữ liệu ghi | Ví dụ đã chạy thử |
|---|---|---|---|
| **1. Chống gửi trùng** | Hồ sơ đang `SubmittedToInsurer` và lượt gửi mới nhất là `Sent`/`Acknowledged` (và không truyền `forceResubmit`) | Không ghi gì | Gửi lần 2 hồ sơ CLM031 trả về `alreadySubmitted: true`, vẫn `attemptNo: 1` |
| **2. Đồng bộ trạng thái** (sửa dữ liệu lệch) | Hồ sơ `PreValidationOk` nhưng lượt gửi mới nhất vẫn `Sent` (đã gửi, DNBH chưa phản hồi) | `YeuCauBoiThuong` → `SubmittedToInsurer` + giữ mã tham chiếu cũ; 1 dòng lịch sử "Đồng bộ trạng thái đã gửi sang ... từ lượt gửi #n". **Không** tạo lượt gửi và log mới | Chỉ xảy ra với dữ liệu lệch; lượt gửi `Acknowledged` (DNBH đã phản hồi) luôn đi nhánh 3 |
| **3. Gửi mới / Gửi lại** | Hồ sơ `PreValidationOk`, các trường hợp còn lại | Xem bảng 10.2 | Hồ sơ mới: `attemptNo 1`; sau khi DNBH yêu cầu bổ sung → tiền kiểm lại → gửi: `attemptNo 2` |

### 10.2. Dữ liệu ghi ở nhánh 3

| Bảng | Ghi gì |
|---|---|
| `LuotGuiBoiThuong` | `LanThu = MAX(LanThu)+1`, `TrangThaiGui='Sent'`, `ThoiGianGui=now`, `MaThamChieuNBH` (giữ mã cũ nếu hồ sơ đã có, nếu chưa có thì sinh mới), `KhoaChongTrungLap = IDEMP-<MaYCBT>-ATT<n>-<timestamp>` (UNIQUE), `MaBamDuLieuGui = SHA-256(payload)` |
| `ChungTuBoiThuong` | `ThoiGianGuiNBH = COALESCE(ThoiGianGuiNBH, now)` cho mọi chứng từ của hồ sơ |
| `YeuCauBoSungThongTin` | Mọi yêu cầu `Open` của hồ sơ chuyển thành `Resolved` với `ThoiGianHoanThanh=now` (lượt gửi lại chính là phản hồi cho yêu cầu bổ sung) |
| `YeuCauBoiThuong` | `TrangThaiYCBT='SubmittedToInsurer'`, `MaThamChieuNBH` |
| `LichSuBoiThuong` | `Employee`; ghi chú "Đã chuyển hồ sơ sang <DNBH> (Mã tham chiếu: ...)" ở lần 1, hoặc "Gửi lại hồ sơ lần n sang ..." từ lần 2 |
| `NhatKyTichHop` | `Outbound`, `POST`, endpoint = `NhaBaoHiem.DuongDanAPI`, `200`, `145 ms`, `MaTuongQuan = CORR-<MaYCBT>-ATT<n>-<timestamp>` |

---

## 11. Ghi nhận kết quả DNBH (Inbound)

`POST /api/portal/claims/:id/insurer-decision`. Body: `decision`, `reason`/`note`, `insurerClaimRef`, `dueDate`, `approvedAmount`, `expenses[]`.

### 11.1. Bốn quyết định

| `decision` gửi lên (không phân biệt hoa thường) | Trạng thái hồ sơ mới | `PhanHoiNhaBaoHiem.QuyetDinh` |
|---|---|---|
| `APPROVED` (mặc định, cũng là nhánh rơi vào khi giá trị lạ) | `Approved` | `Approved` |
| `PARTIALLY_APPROVED`, `PARTIALLY APPROVED`, `PARTIAL` | `PartiallyApproved` | `Partially approved` |
| `REJECTED`, `REJECT` | `Rejected` | `Rejected` |
| `NEED_MORE_INFO`, `NEEDMOREINFO`, `PENDING_DOCS`, `NEED MORE INFO` | `NeedMoreInfo` | `Need more info` |

**Hộp thoại trên giao diện** (`openInsurerDecisionDialog` / `handleRecordInsurerDecision`):

- `NEED_MORE_INFO` ẩn bảng đối soát chi phí, hiện ô **Hạn bổ sung** (mặc định hôm nay + 14 ngày). **Bắt buộc** nhập nội dung yêu cầu.
- `REJECTED` **bắt buộc** nhập lý do từ chối.
- Bảng đối soát cho phép nhập *Tiền hợp lệ* và *Tiền được duyệt* cho từng khoản, chặn giá trị ngoài khoảng `0 … Tiền yêu cầu`. Tiền từ chối được tự tính.
- Chọn `APPROVED` tự điền 100%. Chọn `REJECTED` tự điền 0. Có nút điền nhanh 80%, làm tròn tới nghìn đồng.
- Giao diện **luôn gửi mảng `expenses`** khi quyết định khác `NEED_MORE_INFO`, nên trên UI hệ thống luôn dùng chế độ đối soát chi tiết.

### 11.2. Hai chế độ đối soát

**A. Chi tiết từng khoản mục** (khi `expenses` không rỗng và hồ sơ có khoản mục). Với mỗi khoản mục trong DB:

| Trường hợp | `SoTienDuyet` | `SoTienHopLe` | `SoTienTuChoi` | `LyDo` |
|---|---|---|---|---|
| Khoản có trong payload | `min(YC, max(0, approvedAmount))` | `eligibleAmount` nếu có truyền (kẹp trong `0…YC`), nếu không thì = `SoTienDuyet` | `YC − SoTienDuyet` | `reason` của dòng; nếu trống thì dùng lý do chung; nếu lý do chung cũng trống thì dùng câu mặc định theo mức duyệt (0 / một phần / đủ) |
| Khoản **không có** trong payload, quyết định REJECTED | 0 | 0 | YC | lý do chung hoặc "Bị DNBH từ chối bồi thường" |
| Khoản **không có** trong payload, quyết định khác | YC (duyệt đủ) | YC | 0 | lý do chung hoặc "Được DNBH phê duyệt chi trả" |

Tổng tiền duyệt và từ chối của hồ sơ bằng tổng tương ứng của các khoản. Hệ thống **không** kiểm tra quyết định có khớp với số liệu hay không (vd chọn `APPROVED` nhưng nhập duyệt một phần vẫn được chấp nhận).

**B. Chế độ tổng quát** (gọi API không truyền `expenses`):

| Quyết định | Tổng duyệt | Tổng từ chối | Cập nhật khoản mục |
|---|---|---|---|
| APPROVED | `min(ClaimAmount, approvedAmount ?? ClaimAmount)` | `ClaimAmount − duyệt` | Mọi khoản: `HopLe = Duyet = YC`, `TuChoi = 0` |
| PARTIALLY_APPROVED | `min(ClaimAmount, approvedAmount)` | `ClaimAmount − duyệt` | **Phân bổ tuần tự** theo thứ tự `MaChiPhi`: khoản đầu nhận `min(YC, phần còn lại)`, rồi tới khoản sau. `HopLe = Duyet = phần được phân bổ` |
| REJECTED | 0 | `ClaimAmount` | Mọi khoản: `HopLe = Duyet = 0`, `TuChoi = YC` |
| NEED_MORE_INFO | 0 | 0 | Không đụng tới khoản mục |

Trong nhánh APPROVED, nếu truyền `approvedAmount` nhỏ hơn tổng tiền, tổng duyệt trả về và ghi ở `PhanHoiNhaBaoHiem` sẽ nhỏ hơn, nhưng các khoản mục vẫn bị ghi duyệt 100%.

### 11.3. Dữ liệu ghi

| Bảng | Ghi gì |
|---|---|
| `LuotGuiBoiThuong` | Lượt gửi mới nhất: `TrangThaiGui='Acknowledged'`, `ThoiGianNhanCallback=now`, cập nhật mã tham chiếu nếu có truyền. Hồ sơ chưa có lượt gửi thành công thì bị chặn (400), không còn tự tạo lượt gửi |
| `PhanHoiNhaBaoHiem` | `QuyetDinh`, `SoTienDuyet`/`SoTienTuChoi` (NULL nếu NEED_MORE_INFO), `LyDo`, `DuLieuGoc` (JSON đầy đủ, xem tài liệu 02) |
| `YeuCauBoSungThongTin` | NEED_MORE_INFO: thêm 1 yêu cầu `Open`, hạn = `dueDate` (`YYYY-MM-DD`) hoặc `CURRENT_DATE + 14 ngày`. Quyết định khác: mọi yêu cầu `Open` chuyển thành `Resolved` |
| `YeuCauBoiThuong` | Trạng thái mới, mã tham chiếu |
| `NhatKyTichHop` | `Inbound`, `POST /webhooks/v1/insurer/claim-decision`, `200`, `110 ms`, `MaTuongQuan = CORR-INB-<MaYCBT>-<timestamp>` |
| `LichSuBoiThuong` | `LoaiTacNhan='Insurer'`, `MaTacNhan = MaNBH`; ghi chú "Xác nhận phản hồi từ DNBH (<QuyetDinh>): <lý do>" hoặc "Xác nhận kết quả thẩm định từ DNBH: <QuyetDinh> (Số tiền duyệt: x đ)" |

---

## 12. Công thức Số tiền yêu cầu / hợp lệ / duyệt / từ chối & Lý do

| Trường (`ChiPhiBoiThuong`) | Ý nghĩa | Khi tạo / sửa | Sau quyết định DNBH |
|---|---|---|---|
| **`SoTienYeuCau`** (YC) | Số tiền khách hàng yêu cầu cho khoản mục | Nhập trên form | Không đổi |
| **`SoTienHopLe`** | Phần chi phí hợp lệ theo điều khoản (căn cứ xét duyệt) | = YC | Chế độ chi tiết: `eligibleAmount` hoặc = Duyệt. Tổng quát: = Duyệt (APPROVED: = YC; REJECTED: 0) |
| **`SoTienDuyet`** | Số tiền DNBH chấp nhận chi trả | NULL | `min(YC, max(0, approvedAmount))` hoặc theo chế độ tổng quát |
| **`SoTienTuChoi`** | Phần không được chi trả | NULL | **= YC − Duyệt** (luôn tính từ YC, không tính từ HopLe) |
| **`LyDo`** | Lý do duyệt/từ chối khoản mục | NULL | Theo thứ tự ưu tiên ở mục 11.2 |

Cấp hồ sơ:

- `YeuCauBoiThuong.SoTienYeuCau` = Σ YC (khi tạo từ giao diện hoặc khi sửa bảng kê).
- Số tiền được duyệt hiển thị ở danh sách = Σ `SoTienDuyet`.
- `PhanHoiNhaBaoHiem.SoTienDuyet` / `SoTienTuChoi` = tổng của lần phản hồi đó.

**Ví dụ đã chạy thử (chế độ chi tiết, `PARTIALLY_APPROVED`, lý do chung "Đồng chi trả"):**

| Khoản | YC | Payload | Hợp lệ | Duyệt | Từ chối | Lý do lưu |
|---|---:|---|---:|---:|---:|---|
| EXP054 Tiền phòng | 3.500.000 | duyệt 3.500.000, lý do trống | 3.500.000 | 3.500.000 | 0 | Đồng chi trả |
| EXP055 Phẫu thuật | 8.000.000 | hợp lệ 8.000.000, duyệt 4.000.000 | 8.000.000 | 4.000.000 | 4.000.000 | Vượt hạn mức phẫu thuật |
| EXP056 Thuốc | 1.000.000 | duyệt 0 | 0 | 0 | 1.000.000 | Thuốc ngoài danh mục |
| **Tổng** | **12.500.000** | | | **7.500.000** | **5.000.000** | Trạng thái → `PartiallyApproved` |

**Ví dụ chế độ tổng quát `PARTIALLY_APPROVED`, `approvedAmount = 5.000.000`, hồ sơ CLM022 (9.200.000):**

| Khoản | YC | Hợp lệ = Duyệt | Từ chối |
|---|---:|---:|---:|
| EXP043 | 6.800.000 | 5.000.000 | 1.800.000 |
| EXP044 | 2.400.000 | 0 | 2.400.000 |

---

## 13. Các điểm cần lưu ý phát hiện khi đối chiếu mã nguồn

Các lỗi dưới đây được phát hiện khi viết tài liệu và **đã sửa ngày 06/12/2026**:

| # | Lỗi | Cách sửa |
|---|---|---|
| 1 | Tiền kiểm trả 500 khi ghi chú lịch sử vượt 255 ký tự; ngày in dạng `Date` thô | Cắt ghi chú còn 255 ký tự; định dạng ngày `DD/MM/YYYY` (`claimService`, `preValidationService`) |
| 2 | Server không chặn trạng thái cho Tiền kiểm / Gửi DNBH / Ghi kết quả DNBH; giao diện bật nút *Gửi DNBH* khi chưa tiền kiểm | Thêm kiểm tra trạng thái ở server (mục 3.2) và đồng bộ nút trên giao diện (mục 6) |
| 3 | Request không có token chạy với quyền admin; `x-account-id` đủ để mạo danh | Bắt buộc token có chữ ký (mục 2.2) |
| 4 | Import hợp đồng xóa `PhienBanDongY`, ghi đè dữ liệu khách hàng bằng giá trị mặc định | Giữ nguyên trường bỏ trống; chỉ ghi nhận đồng thuận khi tệp có cột *Phiên bản đồng thuận* (tài liệu 03, TC-IMP) |
| 5 | Tiền kiểm mã hồ sơ không tồn tại trả 500 | Trả 404 |

Còn tồn tại (chưa sửa):

1. **`PendingVerification` và `FailedSubmission` không phát sinh từ mã nguồn**, chỉ có trong dữ liệu seed. Lượt gửi `Failed` và log HTTP 502/503/504 trong DB cũng đều là dữ liệu seed.
2. **Trùng tệp trong cùng hồ sơ trả HTTP 500** thay vì 4xx.
3. **Ghi trạng thái theo hai cách viết:** dữ liệu cũ (`Need_More_Info`, `Partially_Approved`, `Submitted`...) song song với dạng mới. Các truy vấn thống kê trên Dashboard đếm trực tiếp theo chuỗi nên phải liệt kê đủ biến thể.
4. Tệp xuất danh sách hồ sơ chứa CCCD dạng rõ; API xem nội dung chứng từ chỉ yêu cầu đăng nhập, không kiểm tra quyền phân hệ.
