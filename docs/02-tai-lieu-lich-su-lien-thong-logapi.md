# Tài liệu nghiệp vụ: Lịch sử xử lý hồ sơ, Liên thông DNBH & Log API

> **Phạm vi:** Màn hình **Lịch sử xử lý** (`tab-claim-history`) gồm 3 sub-tab: *Lịch sử xử lý*, *Liên thông DNBH*, *Log API*.
> **Nguồn đối chiếu:** `getClaimHistorySummaryList`, `getClaimHistoryDetail`, `submitClaimToInsurer`, `recordInsurerDecision` trong `src/services/portalService.js`; `renderClaimHistoryTable`, `renderClaimHistoryDetail`, `renderUnifiedHistoryTimeline`, `renderHistorySubmissionsAndResponses`, `renderIntegrationLogsTable` trong `public/js/app.js`; markup trong `public/index.html`.
> **Kiểm chứng:** Các ví dụ JSON bên dưới được lấy từ lần chạy thật trên bản sao CSDL dựng bằng `init_schema_vi.sql` + `seed_data_vi.sql` (hồ sơ thử `CLM031`).
> Tài liệu liên quan: [01 – Hồ sơ bồi thường](01-tai-lieu-nghiep-vu-ho-so-boi-thuong.md).

---

## 1. Kiến trúc dữ liệu của màn hình

```mermaid
flowchart LR
    subgraph Portal
      LS[LichSuBoiThuong<br/>nhật ký trạng thái & thao tác]
      CT[ChungTuBoiThuong<br/>sự kiện chứng từ]
    end
    subgraph "Liên thông DNBH"
      LG[LuotGuiBoiThuong<br/>lượt gửi Outbound]
      PH[PhanHoiNhaBaoHiem<br/>kết quả Inbound]
      YC[YeuCauBoSungThongTin<br/>yêu cầu bổ sung]
      NK[NhatKyTichHop<br/>log kỹ thuật API]
    end
    YCBT[(YeuCauBoiThuong)] --> LS
    YCBT --> CT
    YCBT --> LG
    LG --> PH
    YCBT --> YC
    LG -. MaLuotGui .-> YC
    LG -- MaLuotGui --> NK
```

- `PhanHoiNhaBaoHiem` và `NhatKyTichHop` **không** có cột `MaYCBT`. Chúng được gắn vào hồ sơ thông qua `MaLuotGui` → `LuotGuiBoiThuong.MaYCBT`. Một log có `MaLuotGui = NULL` sẽ không hiện ở bất kỳ hồ sơ nào.
- Bốn bảng tích hợp dùng khóa `BIGINT GENERATED ALWAYS AS IDENTITY`. Trước mỗi lần gửi hoặc ghi kết quả, hệ thống gọi `setval(...)` để đồng bộ sequence với `MAX(id)`.

---

## 2. Danh sách hồ sơ bên trái màn hình

**API:** `GET /api/portal/claim-history?status=&keyword=` (quyền `CLAIMS_INTAKE ≥ VIEW`).

| Thành phần | Cách tính |
|---|---|
| Bộ lọc trạng thái | Giống mục Hồ sơ: mã chuẩn hóa được mở rộng thành các biến thể DB |
| Từ khóa | `ILIKE` trên Số hồ sơ, Tên khách hàng, Số hợp đồng, Mã tham chiếu DNBH, **Mã hệ thống `MaYCBT`** |
| `HistoryCount`, `LastChangedAt`, `LastNote` | LATERAL subquery trên `LichSuBoiThuong`: đếm số dòng, `MAX(ThoiGianThayDoi)`, ghi chú mới nhất |
| `SubmissionCount` | LATERAL: `COUNT(*)` các lượt gửi của hồ sơ |
| `IntegrationLogCount` | LATERAL: `COUNT` log `NhatKyTichHop` qua `LuotGuiBoiThuong` |
| Sắp xếp | `COALESCE(LastChangedAt, NgayYeuCau) DESC, MaYCBT DESC`, tức hồ sơ vừa xử lý nổi lên đầu |

Bảng trên giao diện hiển thị 4 cột: **Mã hồ sơ** (`SoYCBT`), **Khách hàng**, **Đơn vị bảo hiểm**, **Cập nhật gần nhất** (`LastChangedAt`, hoặc ngày nộp nếu chưa có lịch sử), cùng nút **Xem lịch sử**. Giao diện phân trang ở phía trình duyệt. Ba con số `HistoryCount`, `SubmissionCount`, `IntegrationLogCount` có trong API nhưng hiện chưa hiển thị trên bảng.

**API chi tiết:** `GET /api/portal/claim-history/:id` trả về các khối `claim`, `summary` (6 bộ đếm), `history`, `claimSubmissions`, `insurerResponses`, `infoRequests`, `integrationLogs`, `documentEvents`. Ví dụ `summary` của CLM031 sau khi tạo, tiền kiểm, xác thực chứng từ, gửi DNBH và nhận kết quả duyệt một phần:

```json
{ "historyCount": 12, "submissionCount": 1, "responseCount": 1,
  "infoRequestCount": 0, "integrationLogCount": 2, "documentCount": 2 }
```

Phần đầu khung chi tiết hiển thị Số hồ sơ và dòng thông tin "Khách hàng · DNBH · Tổng tiền". Ba huy hiệu số trên 3 sub-tab được tính như sau:

| Huy hiệu | Công thức |
|---|---|
| Lịch sử xử lý | Tổng số sự kiện của dòng thời gian **trước khi** áp bộ lọc tác nhân |
| Liên thông DNBH | `claimSubmissions + insurerResponses + infoRequests` |
| Log API | `integrationLogs.length` |

---

## 3. Sub-tab 1: Lịch sử xử lý (dòng thời gian hợp nhất)

### 3.1. Năm nguồn sự kiện

`renderUnifiedHistoryTimeline()` gộp 5 nguồn thành một danh sách, sắp xếp **thời gian giảm dần** (mới nhất ở trên):

| # | Nguồn | Mốc thời gian | Nhóm tác nhân (bộ lọc) | Huy hiệu | Tiêu đề | Dòng phụ |
|---|---|---|---|---|---|---|
| 1 | `LichSuBoiThuong` | `ThoiGianThayDoi` | Theo `LoaiTacNhan`: `Employee` / `System` / `Insurer` | "Trạng thái" nếu trạng thái cũ ≠ mới; "Xử lý" nếu giống nhau (vd xác thực chứng từ) | Ghi chú (`GhiChu`), nếu trống thì hiện "Nhãn cũ → Nhãn mới" | Tên nhân viên hoặc tên DNBH (join `NhanVien`/`NhaBaoHiem` theo `MaTacNhan`), kèm "cũ → mới" |
| 2 | `LuotGuiBoiThuong` | `ThoiGianGui` | `System` | "Gửi DNBH #<LanThu>" (màu đỏ nếu `Failed`) | "Đã chuyển hồ sơ sang <DNBH>" hoặc "Gửi hồ sơ thất bại: <ThongBaoLoi>" | "Mã DNBH: <MaThamChieuNBH>" |
| 3 | `PhanHoiNhaBaoHiem` | `ThoiGianNhan` | `Insurer` | Giá trị `QuyetDinh` | `LyDo` | "Duyệt: x đ", "Từ chối: y đ" (chỉ hiện khi > 0) |
| 4 | `YeuCauBoSungThongTin` | `ThoiGianYeuCau` | `Insurer` | "Yêu cầu bổ sung" | `NoiDungYeuCau` | "Hạn bổ sung: <HanHoanThanh>" |
| 5 | `NhatKyTichHop` **chỉ khi `MaTrangThaiHTTP ≥ 400`** | `ThoiGianTao` | `System` | "API <mã HTTP>" | "Lỗi gọi <METHOD> <Endpoint>" | "Độ trễ: n ms" |

Log thành công (2xx) **không** xuất hiện trên dòng thời gian để tránh nhiễu; xem đầy đủ ở tab Log API. Khối `documentEvents` có trong API nhưng **không** được đưa vào dòng thời gian (các thao tác trên chứng từ đã được thể hiện qua nguồn 1).

### 3.2. Bộ lọc tác nhân

Bốn nút `data-actor-filter`: **Tất cả** (`ALL`), **Nhân viên** (`Employee`), **Hệ thống** (`System`), **DNBH** (`Insurer`). Việc lọc so khớp không phân biệt hoa thường trên `actorGroup` và chạy hoàn toàn ở trình duyệt, không gọi lại API. Mỗi lần mở một hồ sơ, bộ lọc được đặt lại về `ALL`.

Cần lưu ý cách các thao tác được ghi tác nhân trong `LichSuBoiThuong`:

| Thao tác | `LoaiTacNhan` | `MaTacNhan` |
|---|---|---|
| Tạo hồ sơ, Sửa hồ sơ, Gửi DNBH, Đồng bộ trạng thái đã gửi | `Employee` | Mã nhân viên của người thao tác |
| Xác thực / Từ chối / Đặt lại / Xác thực tất cả chứng từ | `Employee` | Mã nhân viên; riêng thao tác "Đặt lại" ghi `System` vì không lưu người xác minh |
| **Tiền kiểm tra** | **`System`** | Mã nhân viên bấm nút (nên lọc *Hệ thống* vẫn thấy tên nhân viên) |
| Ghi nhận kết quả DNBH | `Insurer` | `MaNBH` (giao diện hiển thị tên DNBH) |

Ngoài ra lượt gửi (nguồn 2) và log lỗi (nguồn 5) luôn thuộc nhóm `System`, còn phản hồi và yêu cầu bổ sung (nguồn 3, 4) thuộc nhóm `Insurer`.

Ví dụ dòng thời gian của CLM031 (trích `history`, mới nhất ở trên):

| Tác nhân | Cũ → Mới | Ghi chú |
|---|---|---|
| Insurer INS001 | SubmittedToInsurer → PartiallyApproved | Xác nhận phản hồi từ DNBH (Partially approved): Đồng chi trả |
| Employee EMP003 | PreValidationOk → SubmittedToInsurer | Đã chuyển hồ sơ sang Tổng Công ty Bảo hiểm Bảo Việt (Mã tham chiếu: BAOVIET-REF-91233) |
| System EMP003 | Received → PreValidationOk | Hồ sơ đã vượt qua tiền kiểm tra sơ bộ, đạt điều kiện gửi nhà bảo hiểm |
| Employee EMP003 | PreValidationOk → Received | Cập nhật thông tin hồ sơ bồi thường; tổng tiền 12.000.000 đ → 12.500.000 đ; 3 khoản mục chi phí; chuyển về Mới tiếp nhận để tiền kiểm lại |
| Employee EMP004 | NeedMoreInfo → NeedMoreInfo | Xác thực đồng loạt 2 chứng từ (DOC077, DOC076) đạt yêu cầu hợp lệ |
| System EMP003 | Received → NeedMoreInfo | Hồ sơ cần bổ sung: Hồ sơ chưa được tải lên bất kỳ tài liệu hay chứng từ nào. |
| Employee EMP003 | (trống) → Received | Hồ sơ bồi thường mới được khởi tạo qua Portal |

---

## 4. Sub-tab 2: Liên thông DNBH

### 4.1. Bảng Lượt gửi DNBH (`LuotGuiBoiThuong`)

Giao diện hiển thị 5 cột. Các trường khác có trong API nhưng không hiện trên bảng.

| Cột giao diện | Trường DB | Ý nghĩa / cách ghi |
|---|---|---|
| **Lần gửi** | `LanThu` (`AttemptNo`) | Bắt đầu từ 1. Mỗi lần gửi lại = `MAX(LanThu)+1` |
| **Mã DNBH** | `MaThamChieuNBH` (`InsurerClaimRef`) | Lần gửi đầu do Portal sinh (`<KyHieuNBH>-REF-xxxxx`). Các lần sau giữ nguyên mã của hồ sơ. Có thể được ghi đè khi xác nhận kết quả DNBH có truyền `insurerClaimRef` |
| **Trạng thái** | `TrangThaiGui` (`SubmissionStatus`) | `Sent` khi vừa gửi → `Acknowledged` khi đã ghi nhận phản hồi DNBH. `Failed` và `Pending` chỉ có trong dữ liệu seed (mã nguồn không ghi ra) |
| **Thời gian gửi** | `ThoiGianGui` (`SubmittedAt`) | Thời điểm tạo lượt gửi |
| **Ghi chú / Lỗi** | `ThongBaoLoi` (`ErrorMessage`) | Trống thì hiện "Thành công". Dữ liệu seed có ví dụ "HTTP 504 Gateway Timeout from insurer endpoint" |
| (API) Thời gian nhận callback | `ThoiGianNhanCallback` (`CallbackReceivedAt`) | Ghi khi DNBH trả kết quả (`recordInsurerDecision`) |
| (API) Thời điểm thử lại | `ThoiGianThuLaiTiepTheo` (`NextRetryAt`) | Có chỉ mục phục vụ job retry, nhưng hiện **không có mã nào ghi hay đọc** |
| (API) Khóa chống trùng | `KhoaChongTrungLap` (`IdempotencyKey`, UNIQUE) | `IDEMP-<MaYCBT>-ATT<n>-<timestamp>` (dữ liệu cũ có thể có dạng `AUTO-IDEMP-...` do phiên bản trước tự tạo khi ghi kết quả) |
| (API) Băm payload | `MaBamDuLieuGui` (`RequestPayloadHash`) | SHA-256 của JSON payload Outbound |

**Vòng đời một lượt gửi:**

```mermaid
stateDiagram-v2
    [*] --> Sent: submit-insurer (nhánh 3)
    Sent --> Acknowledged: insurer-decision (bất kỳ quyết định)
    note right of Sent: Failed / Pending chỉ xuất hiện trong dữ liệu seed
```

**Cơ chế chống gửi trùng (3 lớp):**

1. **Giao diện:** nút *Gửi DNBH* bị vô hiệu với chữ "Đã gửi DNBH (Chờ phản hồi)" khi hồ sơ `SubmittedToInsurer`, và "Đã hoàn tất DNBH" khi đã có kết quả cuối.
2. **Server:** chỉ hồ sơ `PreValidationOk` mới được gửi (còn lại trả 400). Nếu hồ sơ đang `SubmittedToInsurer` và lượt mới nhất là `Sent`/`Acknowledged`, hệ thống không ghi gì và trả `alreadySubmitted: true`. Nếu hồ sơ `PreValidationOk` mà lượt gửi mới nhất vẫn `Sent` (dữ liệu lệch), hệ thống chỉ đồng bộ trạng thái (`syncedFromExisting: true`).
3. **CSDL:** ràng buộc `UNIQUE (KhoaChongTrungLap)`, và hồ sơ được khóa `SELECT ... FOR UPDATE` trong transaction.

### 4.2. Danh sách Phản hồi DNBH (`PhanHoiNhaBaoHiem`)

| Hiển thị | Trường | Ghi chú |
|---|---|---|
| Huy hiệu quyết định | `QuyetDinh` | Mã nguồn ghi `Approved` / `Partially approved` / `Rejected` / `Need more info`. Màu: chứa REJECT → đỏ, PARTIAL → cam, NEED → vàng, còn lại → xanh |
| Thời gian | `ThoiGianNhan` | |
| Nội dung | `LyDo` | Lý do chung; nếu trống thì ghi "Quyết định bồi thường: <QuyetDinh>" |
| "Duyệt chi trả: x đ" | `SoTienDuyet` | NULL khi `Need more info` thì không hiển thị |
| (API) | `SoTienTuChoi`, `DuLieuGoc` (JSONB) | `DuLieuGoc` lưu nguyên payload Inbound (xem 5.3) phục vụ đối soát |

Mỗi lần xác nhận hoặc cập nhật kết quả tạo **một dòng phản hồi mới**, gắn vào **lượt gửi mới nhất**. Lịch sử các lần cập nhật được giữ lại đầy đủ.

### 4.3. Yêu cầu bổ sung (`YeuCauBoSungThongTin`)

Thẻ này chỉ hiện khi hồ sơ có ít nhất 1 yêu cầu.

| Trường | Quy tắc |
|---|---|
| `NoiDungYeuCau` | Lấy từ lý do/ghi chú khi DNBH trả `NEED_MORE_INFO` (giao diện bắt buộc nhập) |
| `HanHoanThanh` | `dueDate` dạng `YYYY-MM-DD` nếu có; nếu không thì `CURRENT_DATE + 14 ngày`. Giao diện điền sẵn hôm nay + 14 |
| `TrangThaiYCBS` | `Open` khi tạo. Chuyển thành **`Resolved`** khi: (a) **tạo lượt gửi mới** sang DNBH (hồ sơ đã bổ sung và đạt tiền kiểm lại), hoặc (b) DNBH chốt quyết định `APPROVED`/`PARTIALLY_APPROVED`/`REJECTED`. `Expired` có huy hiệu đỏ nhưng **không có mã nào tự chuyển sang Expired** khi quá hạn |
| `ThoiGianHoanThanh` | Thời điểm chuyển `Resolved` |
| `MaLuotGui` | Lượt gửi đang được phản hồi |

Ví dụ đã chạy thử: hồ sơ nhận `NEED_MORE_INFO` không kèm hạn → 1 yêu cầu `Open`, hạn = hôm nay + 14 ngày. Bấm *Gửi lại DNBH* ngay lúc này bị chặn (400, chưa đạt tiền kiểm). Tải thêm chứng từ → *Tiền kiểm tra* đạt → *Gửi lại DNBH* → `attemptNo 2`, yêu cầu chuyển `Resolved`. Sau đó DNBH `APPROVED` → hồ sơ `Approved`.

Trên màn hình **Chi tiết hồ sơ**, yêu cầu `Open` còn được hiển thị dưới dạng banner cảnh báo (`detail-open-inforequest-banner`).

---

## 5. Sub-tab 3: Log API (`NhatKyTichHop`)

### 5.1. Luồng ghi log hai chiều

```mermaid
sequenceDiagram
    autonumber
    actor NV as Chuyên viên
    participant P as Portal (Express)
    participant DB as PostgreSQL
    participant I as DNBH (mô phỏng)

    NV->>P: POST /api/portal/claims/:id/submit-insurer
    P->>DB: INSERT LuotGuiBoiThuong (Sent, LanThu=n)
    P->>DB: UPDATE YeuCauBoiThuong → SubmittedToInsurer
    Note over P,I: Không gọi HTTP thật, kết quả được mô phỏng
    P->>DB: INSERT NhatKyTichHop (Outbound, POST DuongDanAPI, 200, 145ms)
    P-->>NV: { attemptNo, insurerClaimRef }

    NV->>P: POST /api/portal/claims/:id/insurer-decision
    Note right of NV: Chuyên viên nhập kết quả DNBH gửi về
    P->>DB: UPDATE ChiPhiBoiThuong (Hợp lệ/Duyệt/Từ chối/Lý do)
    P->>DB: UPDATE LuotGuiBoiThuong → Acknowledged, ThoiGianNhanCallback
    P->>DB: INSERT PhanHoiNhaBaoHiem (DuLieuGoc)
    P->>DB: INSERT/UPDATE YeuCauBoSungThongTin
    P->>DB: INSERT NhatKyTichHop (Inbound, POST /webhooks/v1/insurer/claim-decision, 200, 110ms)
    P-->>NV: { decision, approvedAmount, rejectedAmount }
```

Endpoint Inbound `/webhooks/v1/insurer/claim-decision` chỉ là **nhãn ghi trong log**. Server không đăng ký route webhook này; kết quả DNBH được nhập tay qua hộp thoại *Xác nhận kết quả DNBH*.

### 5.2. Các cột hiển thị

| Cột | Trường DB → API | Giải thích |
|---|---|---|
| **Thời gian** | `ThoiGianTao` → `CreatedAt` | Bảng sắp xếp mới nhất trước |
| **Chiều** | `HuongGiaoDich` → `Direction` | **`Outbound`** (huy hiệu xanh dương): Portal gửi hồ sơ sang DNBH. **`Inbound`** (huy hiệu xanh lá): Portal nhận kết quả DNBH |
| **Endpoint** | `PhuongThucHTTP` + `DiemCuoiAPI` → `HttpMethod`, `Endpoint` | Outbound: `POST` + `NhaBaoHiem.DuongDanAPI` (vd `https://api-sandbox.baoviet.com.vn/claims/v1`; nếu DNBH không cấu hình thì dùng `https://gateway.insurer.vn/claims`). Inbound: `POST /webhooks/v1/insurer/claim-decision` |
| **HTTP** | `MaTrangThaiHTTP` → `HttpStatus` | Tô màu: `2xx` xanh, `4xx` cam (`http-status-4xx`), `≥ 500` đỏ (`http-status-5xx`). Mã nguồn luôn ghi 200; các mã 502/503/504 trong DB là dữ liệu seed |
| **Độ trễ** | `DoTreMs` → `LatencyMs` | Giá trị cố định: Outbound 145 ms, Inbound 110 ms |
| **JSON** (nút) | `DuLieuGui`, `DuLieuNhan` | Mở dòng phụ gồm 2 khung **Request Payload** và **Response Payload** (JSON định dạng đẹp) |
| (API) | `MaTuongQuan` → `CorrelationID` | Outbound `CORR-<MaYCBT>-ATT<n>-<timestamp>`, Inbound `CORR-INB-<MaYCBT>-<timestamp>` (có chỉ mục để đối soát) |
| (API) | `LanThu`, `MaThamChieuNBH`, tên DNBH | Lấy theo lượt gửi liên kết |

### 5.3. Ví dụ payload thực tế (hồ sơ CLM031)

**Chiều Outbound** (khi bấm *Gửi DNBH*):

Request Payload (`DuLieuGui`), cũng chính là chuỗi dùng để tính `MaBamDuLieuGui`:

```json
{
  "claimId": "CLM031",
  "claimNumber": "CLM-20261205-0031",
  "claimAmount": "12500000.00",
  "attemptNo": 1,
  "timestamp": "2026-12-05T17:33:11.233Z"
}
```

Response Payload (`DuLieuNhan`):

```json
{ "status": "ACCEPTED", "insurerClaimRef": "BAOVIET-REF-91233", "attemptNo": 1 }
```

**Chiều Inbound** (khi *Xác nhận kết quả DNBH*, quyết định duyệt một phần theo từng khoản mục):

Request Payload (`DuLieuGui`), nội dung trùng với `PhanHoiNhaBaoHiem.DuLieuGoc`:

```json
{
  "claimId": "CLM031",
  "insurerClaimRef": "BAOVIET-REF-91233",
  "decision": "Partially approved",
  "approvedAmount": 7500000,
  "rejectedAmount": 5000000,
  "reason": "Đồng chi trả",
  "expenses": [
    { "expenseId": "EXP054", "requestedAmount": 3500000, "eligibleAmount": 3500000,
      "approvedAmount": 3500000, "rejectedAmount": 0, "reason": "Đồng chi trả" },
    { "expenseId": "EXP055", "requestedAmount": 8000000, "eligibleAmount": 8000000,
      "approvedAmount": 4000000, "rejectedAmount": 4000000, "reason": "Vượt hạn mức phẫu thuật" },
    { "expenseId": "EXP056", "requestedAmount": 1000000, "eligibleAmount": 0,
      "approvedAmount": 0, "rejectedAmount": 1000000, "reason": "Thuốc ngoài danh mục" }
  ],
  "receivedAt": "2026-12-05T17:33:11.240Z"
}
```

Response Payload (`DuLieuNhan`):

```json
{ "ack": true, "processedAt": "2026-12-05T17:33:11.242Z" }
```

Ở chế độ tổng quát (gọi API không truyền `expenses`) và với `NEED_MORE_INFO`, mảng `expenses` trong payload Inbound là `[]`. Với `NEED_MORE_INFO`, `approvedAmount` và `rejectedAmount` trong payload là `0`, nhưng hai cột tiền của `PhanHoiNhaBaoHiem` được ghi `NULL`.

---

## 6. Bảng tổng hợp: thao tác nào ghi vào đâu

| Thao tác | LichSu | LuotGui | PhanHoi | YCBS | NhatKy | Hiện ở sub-tab |
|---|:-:|:-:|:-:|:-:|:-:|---|
| Tạo hồ sơ | ✔ | | | | | Lịch sử |
| Sửa hồ sơ | ✔ | | | | | Lịch sử |
| Tải chứng từ | | | | | | (chỉ hiện ở Chi tiết hồ sơ) |
| Xác thực / từ chối / đặt lại chứng từ | ✔ | | | | | Lịch sử ("Xử lý") |
| Tiền kiểm (khi trạng thái thay đổi) | ✔ (System) | | | | | Lịch sử |
| Gửi DNBH: nhánh chống trùng | | | | | | – |
| Gửi DNBH: nhánh đồng bộ | ✔ | | | | | Lịch sử |
| Gửi DNBH: lượt mới (chỉ khi PreValidationOk) | ✔ | ✔ Sent | | Resolved các yêu cầu Open | ✔ Outbound | Cả 3 |
| Kết quả DNBH: APPROVED / PARTIAL / REJECTED | ✔ (Insurer) | → Acknowledged | ✔ | Resolved các yêu cầu Open | ✔ Inbound | Cả 3 |
| Kết quả DNBH: NEED_MORE_INFO | ✔ (Insurer) | → Acknowledged | ✔ | + 1 yêu cầu Open | ✔ Inbound | Cả 3 |
