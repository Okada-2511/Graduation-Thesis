# TỔNG HỢP HIỆN TRẠNG HỆ THỐNG WEB VÀ ĐỐI CHIẾU TRỰC TIẾP VỚI CHƯƠNG 3 BÁO CÁO

**Đề tài:** Xây dựng Hệ thống Trung gian Quản lý Bồi thường Bảo hiểm (Affina Reimbursement Portal / Keigo Portal)  
**Tài liệu đối chiếu gốc:** `Document/2321004059_PhanHongPhuc_BaoCao.docx` (Tập trung Chương 3: Phân tích thiết kế cơ sở dữ liệu / hệ thống)  
**Mục đích tài liệu:** Thống kê toàn diện những gì phần lập trình Web đã triển khai thực tế, đối chiếu trực tiếp từng mục vào Chương 3 để xác định rõ: **(1) Phần đã làm trên Web cần lấy chi tiết bổ sung vào báo cáo**, **(2) Phần mới phát sinh từ thực tế lập trình cần thêm mới**, **(3) Phần giữ lại cho giai đoạn hoàn thiện tiếp theo (Export/Import, Sao lưu/Phục hồi, Thêm/Sửa/Xóa)** và **(4) Các điểm sai lệch công nghệ hoặc đánh mã cần hiệu chỉnh**.

---

## PHẦN 1: TỔNG HỢP NHỮNG GÌ PHẦN LẬP TRÌNH WEB ĐÃ TRIỂN KHAI THỰC TẾ

### 1.1. Kiến trúc công nghệ và tổ chức mã nguồn thực tế

Hệ thống đang được xây dựng dưới dạng **Ứng dụng Web Portal tập trung (Web-based Application)** theo kiến trúc phân tầng rõ ràng, sử dụng hoàn toàn hệ quản trị cơ sở dữ liệu **PostgreSQL** (không sử dụng nền tảng `.NET` hay WinForms):

| Tầng kiến trúc | Công nghệ / Thư viện | Tệp mã nguồn thực tế | Vai trò trong hệ thống |
| :--- | :--- | :--- | :--- |
| **Giao diện người dùng (Frontend SPA)** | HTML5, CSS3 (Biến giao diện Sáng/Tối), Vanilla JavaScript (ES6+), Fetch API | `public/index.html`, `public/css/portal.css`, `public/js/api.js`, `public/js/app.js` | Giao diện một trang (Single-Page Workspace) gồm màn hình Đăng nhập và 6 phân hệ nghiệp vụ/quản trị, chuẩn hóa dữ liệu từ API và kiểm soát hiển thị theo phân quyền. |
| **Định tuyến API (Routing Layer)** | Node.js, Express.js (`^4.19.2`), Multer (`^1.4.5-lts.1`), CORS | `src/server.js`, `src/routes/authRoutes.js`, `src/routes/portalRoutes.js`, `src/routes/claimRoutes.js`, `src/routes/catalogRoutes.js` | Tiếp nhận yêu cầu RESTful HTTP/JSON, kiểm tra định dạng/dung lượng tệp tải lên (tối đa 25MB) và điều phối tới tầng dịch vụ. |
| **Kiểm soát truy cập & Bắt lỗi (Middlewares)** | Node.js `crypto` (HMAC-SHA256), Express Middleware | `src/middlewares/authMiddleware.js`, `src/middlewares/errorHandler.js` | Xác thực phiên đăng nhập qua Bearer Token / `x-account-id`, phân quyền linh hoạt theo Ma trận phân hệ (`authorizePermission`) và chuẩn hóa phản hồi lỗi JSON tập trung. |
| **Xử lý nghiệp vụ (Service Layer)** | JavaScript (CommonJS), Node.js `crypto` (SHA-256) | `src/preValidationService.js`, `src/services/authService.js`, `src/services/portalService.js`, `src/services/claimService.js`, `src/services/documentService.js`, `src/services/storageService.js` | Thực thi toàn bộ quy tắc nghiệp vụ: tiền kiểm hồ sơ tự động, băm SHA-256 chống trùng hóa đơn, giao dịch ACID chuyển trạng thái, liên thông API Outbound/Inbound với DNBH và lưu trữ tệp an toàn. |
| **Cơ sở dữ liệu & Lưu trữ vật lý (Data & Storage Layer)** | PostgreSQL (13–16+), thư viện `pg` (`Connection Pool`), Local Object-Key Storage | `src/config/database.js`, `init_schema.sql`, `seed_data.sql`, thư mục `uploads/` | Quản lý kết nối `pg.Pool` (tối đa 20 kết nối), giao dịch `BEGIN/COMMIT/ROLLBACK`, lưu trữ **16 bảng dữ liệu**, **8 chỉ mục (Indexes)** và kho tệp phân cấp `claims/YYYY/MM/<ClaimID>/`. |

---

### 1.2. Danh sách 21 API Endpoints đã lập trình hoàn chỉnh trên Backend

Toàn bộ các điểm cuối API dưới đây đã hoạt động trực tiếp với PostgreSQL và được bao bọc xử lý lỗi `try-catch` đầy đủ:

| STT | Nhóm | Phương thức & Đường dẫn API | Chức năng thực tế đã lập trình | Phân quyền kiểm soát | Bảng CSDL tác động |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | Hệ thống | `GET /health` | Kiểm tra trạng thái máy chủ Express và kết nối `PostgreSQL Pool` | Công khai | Hệ thống DB |
| 2 | Xác thực | `POST /api/auth/login` | Xác thực `Username`/`Password` (hỗ trợ SHA-256), kiểm tra trạng thái khóa, cập nhật `LastLogin`, cấp `HMAC-SHA256 Token` | Công khai | `Account`, `Role`, `Employee` |
| 3 | Xác thực | `GET /api/auth/me` | Khôi phục thông tin phiên đăng nhập hiện tại từ Bearer Token | Đã đăng nhập | `Account`, `Role`, `Employee` |
| 4 | Phân quyền | `GET /api/auth/roles` | Lấy danh sách 5 vai trò nội bộ kèm cấu hình quyền mặc định | Đã đăng nhập | `Role` |
| 5 | Phân quyền | `GET /api/auth/permissions/matrix` | Tải định nghĩa 5 phân hệ và Ma trận phân quyền hiện hành | Đã đăng nhập | `Role` |
| 6 | Phân quyền | `PUT` / `PATCH /api/auth/permissions/matrix` | Lưu cập nhật Ma trận phân quyền theo từng vai trò (bảo vệ an toàn cho `ROL001`) | `SYSTEM_CONFIG: FULL` | `Role` |
| 7 | Tài khoản | `GET /api/auth/employees` | Lấy danh sách nhân sự nội bộ để liên kết khi cấp tài khoản | `SYSTEM_CONFIG: FULL` | `Employee` |
| 8 | Tài khoản | `GET /api/auth/accounts` | Tìm kiếm, lọc danh sách tài khoản theo vai trò, trạng thái, từ khóa | `SYSTEM_CONFIG: FULL` | `Account`, `Role`, `Employee` |
| 9 | Tài khoản | `GET /api/auth/accounts/:id` | Xem chi tiết tài khoản, hồ sơ nhân sự liên kết và quyền hiệu lực | Admin hoặc Chính chủ | `Account`, `Role`, `Employee` |
| 10 | Tài khoản | `POST /api/auth/accounts` | Tạo tài khoản nội bộ mới, băm mật khẩu SHA-256, đồng bộ vai trò sang `Employee` | `SYSTEM_CONFIG: FULL` | `Account`, `Employee` |
| 11 | Tài khoản | `PATCH` / `PUT /api/auth/accounts/:id/status` | Khóa (`LOCKED`), mở khóa (`ACTIVE`) hoặc ngưng kích hoạt (`INACTIVE`) tài khoản | `SYSTEM_CONFIG: FULL` | `Account` |
| 12 | Tài khoản | `PATCH` / `PUT /api/auth/accounts/:id/permissions` | Đổi vai trò và cấu hình quyền ghi đè riêng (`CustomPermissions`), chống tự tước quyền Admin cuối cùng | `SYSTEM_CONFIG: FULL` | `Account`, `Employee` |
| 13 | Tài khoản | `PATCH` / `PUT /api/auth/accounts/:id/password` | Đổi/đặt lại mật khẩu mới (băm SHA-256, tối thiểu 6 ký tự) | Admin hoặc Chính chủ | `Account` |
| 14 | Thống kê | `GET /api/portal/dashboard` | Tổng hợp KPI số lượng/tổng tiền theo trạng thái, tổng tiền duyệt, thống kê theo từng DNBH và 10 hồ sơ mới nhất | `DASHBOARD: VIEW` | `Claim`, `Insurer`, `InsurerResponse`, `ClaimExpense` |
| 15 | Hồ sơ | `GET /api/portal/claims` & `GET /api/claims` | Tra cứu, lọc danh sách hồ sơ theo nhóm trạng thái chuẩn hóa, người xử lý, từ khóa, phân trang | `CLAIMS_INTAKE: VIEW` | `Claim`, `InsurancePolicy`, `customer`, `Insurer` |
| 16 | Hồ sơ | `GET /api/portal/claims/:id` & `GET /api/claims/:id` | Xem toàn bộ chi tiết hồ sơ (Hợp đồng, Khách hàng, Y tế, Chi phí, Chứng từ, Lượt gửi, Phản hồi DNBH, Yêu cầu bổ sung, Lịch sử) | `CLAIMS_INTAKE: VIEW` | 12 bảng nghiệp vụ liên kết |
| 17 | Hồ sơ | `POST /api/portal/claims` | Tiếp nhận tạo mới hồ sơ bồi thường đa thành phần trong 1 Transaction | `CLAIMS_INTAKE: CREATE` | `Claim`, `MedicalRecord`, `ClaimExpense`, `ClaimHistory` |
| 18 | Thẩm định | `POST /api/portal/claims/:id/validate` & `POST /api/claims/:id/validate` | Kích hoạt động cơ tiền kiểm `Pre-validation Engine` và tự động chuyển trạng thái `PreValidationOk` / `NeedMoreInfo` | `CLAIMS_ASSESSMENT: EXECUTE` | `Claim`, `ClaimHistory` (+ đọc 6 bảng) |
| 19 | Chứng từ | `POST /api/claims/:id/documents` | Tải lên tệp chứng từ, kiểm tra MIME/kích thước, băm `SHA-256` chống trùng hóa đơn, lưu kho phân cấp | `CLAIMS_ASSESSMENT: EXECUTE` | `ClaimDocument`, `Claim` |
| 20 | Chứng từ | `GET /api/claims/:id/documents/:documentId/content` | Xem trực tiếp (`inline`) hoặc tải xuống (`attachment`) chứng từ; tự sinh bản mẫu xem trước cho dữ liệu seed | Đã đăng nhập | `ClaimDocument` |
| 21 | Chứng từ | `PATCH /api/claims/:id/documents/:documentId/verify` & `POST .../verify-all` | Xác thực hợp lệ (`VERIFIED`), từ chối (`REJECTED`), đặt lại (`PENDING`) đơn lẻ hoặc xác thực đồng loạt toàn bộ chứng từ chờ duyệt | `CLAIMS_ASSESSMENT: EXECUTE` | `ClaimDocument`, `Employee`, `ClaimHistory` |
| 22 | Liên thông DNBH | `POST /api/portal/claims/:id/submit-insurer` | Đóng gói gửi hồ sơ sang DNBH qua API Outbound, sinh `IdempotencyKey`, chống gửi trùng, tăng `AttemptNo`, đóng `InfoRequest` cũ | `CLAIMS_ASSESSMENT: EXECUTE` | `ClaimSubmission`, `Claim`, `ClaimDocument`, `InfoRequest`, `ClaimHistory`, `IntegrationLog` |
| 23 | Liên thông DNBH | `POST /api/portal/claims/:id/insurer-decision` | Ghi nhận kết quả thẩm định từ DNBH (`Approved`, `Partially approved`, `Rejected`, `Need more info`), đối soát từng khoản mục `ClaimExpense`, tạo/đóng `InfoRequest` | `CLAIMS_ASSESSMENT: EXECUTE` | `InsurerResponse`, `ClaimExpense`, `InfoRequest`, `ClaimSubmission`, `Claim`, `ClaimHistory`, `IntegrationLog` |
| 24 | Lịch sử & Log | `GET /api/portal/claim-history` & `GET /api/portal/claim-history/:id` | Tra cứu dòng thời gian xử lý hợp nhất theo tác nhân (`Employee`, `System`, `Insurer`) và sổ nhật ký kỹ thuật API (`IntegrationLog`) | `CLAIMS_INTAKE: VIEW` | `ClaimHistory`, `ClaimSubmission`, `InsurerResponse`, `InfoRequest`, `IntegrationLog`, `ClaimDocument` |
| 25 | Danh mục | `GET /api/catalogs/providers`, `/insurers`, `/policies`, `/policies/:id` | Tra cứu CSYT (lọc bảo lãnh viện phí), DNBH đối tác (ẩn trường secret), Hợp đồng và xem chi tiết Hợp đồng kèm danh sách hồ sơ bồi thường liên quan | `CATALOGS: VIEW` | `HealthcareProvider`, `Insurer`, `InsurancePolicy`, `customer`, `Claim` |

---

### 1.3. Sáu phân hệ giao diện thực tế trên Web Portal (`public/index.html`)

1. **Màn hình Đăng nhập (`#auth-screen`)**: Bố cục 2 cột hiện đại, hỗ trợ chuyển đổi giao diện Sáng/Tối (Light/Dark Mode chống chớp sáng FOUC), kiểm tra dữ liệu đầu vào trực tiếp và lưu phiên `LocalStorage`.
2. **Tab 1 — Tổng quan (`#tab-dashboard`)**: Hiển thị 4 thẻ KPI thời gian thực (*Tổng hồ sơ & Tổng tiền yêu cầu*, *Đạt tiền kiểm*, *Cần bổ sung*, *Đã duyệt & Tổng tiền duyệt*) và bảng danh sách hồ sơ bồi thường mới nhất.
3. **Tab 2 — Quản lý Hồ sơ bồi thường (`#tab-claims`)**:
   - *Màn hình danh sách*: Tìm kiếm đa tiêu chí và lọc theo 7 nhóm trạng thái vòng đời chuẩn hóa, phân trang.
   - *Không gian làm việc Chi tiết hồ sơ (`#claim-detail-view`)*: Thanh tác vụ nghiệp vụ (*Tiền kiểm tra*, *Gửi DNBH*, *Xác nhận kết quả DNBH*), Hộp cảnh báo kết quả `Pre-validation`, Banner cảnh báo `InfoRequest` đang mở, Bảng kê đối soát 4 cột tiền (`Requested`, `Eligible`, `Rejected`, `Approved`), 3 thẻ thông tin nền tảng (*Hợp đồng*, *Khách hàng*, *Hồ sơ y tế*), Bảng chứng từ `SHA-256` kèm form tải lên bổ sung, Hộp thoại xem trước PDF/Ảnh có phóng to/thu nhỏ (`50%–300%`), và Hộp thoại đối soát kết quả DNBH có nút tính nhanh (*Duyệt 100%*, *Đồng chi trả 80%*, *Từ chối 100%*).
4. **Tab 3 — Nộp hồ sơ mới (`#tab-new-claim`)**: Biểu mẫu tiếp nhận hồ sơ trọn gói cho phép chọn hợp đồng, chọn cơ sở y tế, nhập chẩn đoán ICD-10, tự động thêm/xóa nhiều dòng chi phí `ClaimExpense` tự cộng tổng tiền theo thời gian thực và đính kèm ngay tệp chứng từ đầu tiên.
5. **Tab 4 — Lịch sử xử lý & Nhật ký tích hợp (`#tab-claim-history`)**: Chia thành 3 sub-tab chuyên sâu cho từng hồ sơ: *(1) Diễn biến xử lý* (lọc nhanh theo tác nhân Tất cả / Nhân viên / Hệ thống / DNBH), *(2) Liên thông DNBH* (`ClaimSubmission`, `InsurerResponse`, `InfoRequest`), và *(3) Log API* (`IntegrationLog` hiển thị chiều Outbound/Inbound, HTTP Status, độ trễ `LatencyMs` và Payload JSON).
6. **Tab 5 — Danh mục (`#tab-catalogs`) & Tab 6 — Cấu hình hệ thống (`#tab-accounts`)**:
   - *Danh mục*: Tra cứu Cơ sở y tế, Đơn vị bảo hiểm đối tác, Hợp đồng bảo hiểm và màn hình *Chi tiết hợp đồng & Khách hàng* kèm danh sách các hồ sơ phát sinh.
   - *Cấu hình*: Quản lý danh sách/tạo mới/chi tiết tài khoản nội bộ, liên kết hồ sơ `Employee`, đổi mật khẩu, cấu hình **Ma trận phân quyền 5 phân hệ x 5 vai trò**, ghi đè quyền riêng cho từng tài khoản và bản xem trước *Giám sát thiết bị*.

---

## PHẦN 2: BẢNG SO SÁNH ĐỐI CHIẾU TRỰC TIẾP VỚI TỪNG MỤC CỦA CHƯƠNG 3

### Quy ước ký hiệu trạng thái đối chiếu

- `✅ ĐÃ LÀM TRÊN WEB`: Chức năng/thiết kế đã có trong Chương 3 và đã lập trình chạy thực tế trên Web → **Giữ lại và bổ sung thêm chi tiết kỹ thuật thực tế từ code vào báo cáo**.
- `➕ BỔ SUNG MỚI TỪ WEB`: Phần lập trình Web đã triển khai rất hoàn chỉnh nhưng Chương 3 gốc chưa có hoặc bị bỏ sót → **Cần thêm mới vào Chương 3**.
- `⏳ GIỮ LẠI (HOÀN THIỆN SAU)`: Chức năng có trong Chương 3 gốc (như Export/Import file, Sao lưu, Phục hồi, Thêm/Sửa/Xóa danh mục, khách hàng, hợp đồng, hồ sơ) dự kiến tiếp tục hoàn thiện ở giai đoạn tiếp theo → **Giữ nguyên trong Chương 3 và chuẩn hóa đồng bộ mã số, dữ liệu với hệ thống hiện tại**.
- `🔧 HIỆU CHỈNH KỸ THUẬT`: Chi tiết bị lệch công nghệ (`.NET`), lệch mã số Use Case hoặc bỏ trống cột trong báo cáo gốc → **Cần sửa lại cho chính xác**.

---

### 2.1. Đối chiếu Mục 3.1: Quy trình bồi thường bảo hiểm (5 bước)

| Bước quy trình trong Chương 3 gốc | Thực tế lập trình trên Web | Hướng cập nhật vào Chương 3 |
| :--- | :--- | :--- |
| **Bước 1: Tiếp nhận yêu cầu bồi thường** | `✅ ĐÃ LÀM TRÊN WEB`: Tạo đồng thời `Claim` (sinh mã `CLMxxx` & `CLM-YYYYMMDD-xxxx`), `MedicalRecord`, nhiều dòng `ClaimExpense`, đính kèm chứng từ ban đầu và ghi bản ghi đầu tiên vào `ClaimHistory` ở trạng thái `Received`. | Bổ sung rõ cơ chế khởi tạo đồng bộ đa bảng trong một giao dịch (`Transaction`) và các kênh tiếp nhận chuẩn hóa (`WEB_PORTAL`, `MOBILE_APP`, `ZALO_MINI_APP`, `STAFF_ENTRY`). |
| **Bước 2: Kiểm tra và hoàn thiện hồ sơ** | `✅ ĐÃ LÀM` + `➕ MỞ RỘNG MẠNH`: Đã xây dựng **Động cơ tiền kiểm tự động (`Pre-validation Engine`)** kiểm tra 5 quy tắc (CCCD & đồng thuận NĐ 13/2023, hiệu lực hợp đồng, mã bệnh ICD-10, khớp tổng chi phí `ClaimExpense = ClaimAmount`, đủ Hóa đơn tài chính & Chứng từ y tế hợp lệ); kết hợp băm `SHA-256` chống trùng chứng từ và xác thực chứng từ (`VERIFIED`/`REJECTED`). | Bổ sung chi tiết 5 quy tắc kiểm tra tự động của `Pre-validation Engine` và cơ chế băm `SHA-256` kiểm soát trùng lặp hóa đơn vào nội dung Bước 2. |
| **Bước 3: Chuyển hồ sơ cho doanh nghiệp bảo hiểm** | `✅ ĐÃ LÀM TRÊN WEB`: Sinh khóa chống gửi trùng `IdempotencyKey`, mã băm gói tin `RequestPayloadHash` (SHA-256), quản lý số lần thử gửi `AttemptNo`, lưu mã tham chiếu `InsurerClaimRef`, cập nhật `SentToInsurerAt` trên chứng từ và ghi vết chiều `Outbound` vào `IntegrationLog`. | Giữ nguyên cấu trúc và bổ sung tên chuẩn của các trạng thái (`PreValidationOk` → `SubmittedToInsurer` / `FailedSubmission`). |
| **Bước 4: Tiếp nhận kết quả thẩm định và yêu cầu bổ sung** | `✅ ĐÃ LÀM TRÊN WEB`: Ghi nhận 4 loại quyết định (`Approved`, `Partially approved`, `Rejected`, `Need more info`), đối soát chi tiết từng dòng `ClaimExpense` (`EligibleAmount`, `ApprovedAmount`, `RejectedAmount`), tự động mở/đóng phiếu `InfoRequest` kèm hạn chót `DueDate`, ghi `IntegrationLog` chiều `Inbound` và `ClaimHistory`. | Bổ sung cơ chế đối soát chi tiết tới từng khoản mục chi phí (`ClaimExpense`) và cơ chế tự động chuyển trạng thái phiếu `InfoRequest` sang `Resolved` khi gửi bổ sung hoặc có phán quyết cuối. |
| **Bước 5: Thông báo kết quả và hoàn tất hồ sơ** | `✅ ĐÃ LÀM MỘT PHẦN` + `⏳ GIỮ LẠI`: Hệ thống đã lưu trữ kết quả thẩm định cuối cùng (`Approved`, `PartiallyApproved`, `Rejected`), tổng hợp lên Dashboard KPI và sổ tra cứu lịch sử toàn trình; tính năng gửi thông báo tự động/đóng hồ sơ mở rộng hoàn thiện tiếp. | Giữ đủ 5 bước, làm rõ nguyên tắc đơn vị trung gian Affina chỉ đối soát – chuyển tiếp kết quả từ DNBH chứ không trực tiếp chi trả thay DNBH. |

---

### 2.2. Đối chiếu Mục 3.2.1 & 3.2.2: Yêu cầu chức năng và Yêu cầu phi chức năng

| Hạng mục trong Chương 3 gốc | Trạng thái đối chiếu | Nhận xét & Nội dung cập nhật cụ thể vào Chương 3 |
| :--- | :---: | :--- |
| **Bảng Yêu cầu chức năng (gốc chỉ có 9 mục, đang thiếu chính nhóm nghiệp vụ Hồ sơ bồi thường!)** | `➕ BỔ SUNG MỚI` & `⏳ GIỮ LẠI` | **Phát hiện quan trọng:** Bảng 9 yêu cầu chức năng trong báo cáo gốc có Quản lý tài khoản, Phân quyền, Khách hàng, Hợp đồng, Quyền lợi, Cơ sở y tế, Thống kê, Nhắc việc, Xuất báo cáo — nhưng lại **quên liệt kê nhóm chức năng trung tâm nhất của đề tài là Quản lý hồ sơ bồi thường, Tiền kiểm tự động, Quản lý chứng từ và Liên thông API DNBH**! → Cần giữ nguyên 9 yêu cầu hiện có (bao gồm Export/Import, Sao lưu/Phục hồi) và **bổ sung thêm 4 nhóm yêu cầu cốt lõi đã làm trên Web** (nâng lên 13 nhóm yêu cầu chức năng toàn diện). |
| **YC2: Phân quyền người dùng** | `✅ ĐÃ LÀM` + `➕ MỞ RỘNG` | Bổ sung mô tả cơ chế **Ma trận phân quyền động theo 5 phân hệ** lưu dạng `JSONB` trên bảng `Role` kết hợp **quyền ghi đè ngoại lệ (`CustomPermissions`)** trên từng tài khoản `Account`. |
| **NFR #8: Khả năng sao lưu và phục hồi** | `⏳ GIỮ LẠI (HOÀN THIỆN SAU)` | Giữ nguyên trong bảng Yêu cầu phi chức năng để đồng bộ với hai Use Case Sao lưu và Phục hồi của Quản trị viên. |
| **NFR #12: Khả năng tương thích ("tương thích với môi trường Windows và các phiên bản nền tảng .NET...")** | `🔧 HIỆU CHỈNH KỸ THUẬT` | **Bắt buộc sửa:** Hệ thống thực tế là ứng dụng Web chạy trên **Node.js, Express.js, PostgreSQL** và tương thích đa nền tảng qua các trình duyệt Web hiện đại (Chrome, Edge, Firefox, Safari trên Windows, macOS, Linux; hỗ trợ chế độ hiển thị Sáng/Tối). Xóa bỏ cụm từ `.NET`. |
| **NFR #2, #3, #4, #5, #6, #13 (Bảo mật, Toàn vẹn, Nhất quán, Truy vết)** | `✅ ĐÃ LÀM TRÊN WEB` | Bổ sung các kỹ thuật đã lập trình vào cột mô tả: băm mật khẩu `SHA-256`, chữ ký số phiên `HMAC-SHA256`, kiểm tra đồng thuận Nghị định 13/2023/NĐ-CP, băm tệp `SHA-256` chống giả mạo/trùng lặp, giao dịch `ACID` với khóa dòng `SELECT ... FOR UPDATE`, truy vết kép trên `ClaimHistory` và `IntegrationLog`. |

---

### 2.3. Đối chiếu Mục 3.2.3: Tác nhân và Hệ thống Use Case (30 UC gốc + 6 UC mới = 36 UC)

#### A. Hiệu chỉnh Bảng Tác nhân và Lỗi lệch mã Use Case trong báo cáo gốc
1. **Bảng Tác nhân gốc**: Cột *Vai trò* đang bị bỏ trống hoàn toàn và dòng 3 gõ sai chính tả (*"Nhân viên xử lý bồi thưởng"*). → **Cập nhật:** Sửa lỗi chính tả, điền đầy đủ mô tả vai trò và ánh xạ trực tiếp với 5 mã vai trò thực tế trong CSDL (`ROL001` Quản trị viên hệ thống, `ROL002` Quản lý danh mục & Đối tác, `ROL003` Chuyên viên thẩm định sơ bộ, `ROL004` Chuyên viên thẩm định cao cấp, `ROL005` Chuyên viên chăm sóc khách hàng) cùng tác nhân hệ thống ngoài **Đơn vị bảo hiểm (Insurer System)**.
2. **Lỗi lệch mã Use Case trong báo cáo gốc**: Bảng tổng hợp danh sách Use Case trong báo cáo gốc đánh số từ `UC01` đến `UC25` (nhảy cóc mất `UC07`), trong khi 30 bảng kịch bản chi tiết ngay bên dưới lại đánh số từ `UC01` đến `UC30` (làm cho cùng một chức năng *Tạo hồ sơ bồi thường* ở bảng trên mang mã `UC19` nhưng xuống bảng chi tiết lại mang mã `UC24`). → **Cập nhật:** Chuẩn hóa thống nhất 100% mã số từ **`UC01` đến `UC36`** giữa Bảng tổng hợp và các Bảng đặc tả chi tiết!

#### B. Bảng đối chiếu chi tiết toàn bộ 36 Use Case

| Mã UC chuẩn hóa | Mã trong bảng chi tiết gốc | Tên Use Case | Trạng thái trên Web hiện tại | Hành động biên tập trong Chương 3 mới |
| :---: | :---: | :--- | :---: | :--- |
| **UC01** | UC01 | Đăng nhập | `✅ Đã làm hoàn chỉnh` | Giữ & cập nhật luồng xác thực `HMAC-SHA256 Token`, kiểm tra `ACTIVE`/`LOCKED`/`INACTIVE`, cập nhật `LastLogin`. |
| **UC02** | UC02 | Đăng xuất | `✅ Đã làm hoàn chỉnh` | Giữ & cập nhật luồng hủy phiên Token trên trình duyệt và chuyển về màn hình đăng nhập. |
| **UC03** | UC03 | Thêm cơ sở y tế | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản thêm mới CSYT và bổ sung tùy chọn nhập danh mục từ tệp (Import) / xóa mềm (ngưng hợp tác). |
| **UC04** | UC04 | Xem chi tiết cơ sở y tế | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản xem chi tiết thông tin CSYT và mã ánh xạ `ProviderCodeMapping` tại các DNBH. |
| **UC05** | UC05 | Chỉnh sửa / Cập nhật trạng thái cơ sở y tế | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản chỉnh sửa và đổi trạng thái hoạt động/tạm ngưng (xóa mềm) của CSYT. |
| **UC06** | UC06 | Tìm kiếm và tra cứu cơ sở y tế | `✅ Đã làm hoàn chỉnh` | Giữ & cập nhật sát API `GET /api/catalogs/providers` (lọc mạng lưới bảo lãnh `IsCashlessNetwork`, tìm kiếm từ khóa, phân trang). |
| **UC07** | UC07 | Thêm đơn vị bảo hiểm | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản thêm đối tác DNBH, đảm bảo nguyên tắc chỉ lưu `CredentialRef` tham chiếu Vault, không lưu secret thô. |
| **UC08** | UC08 | Xem chi tiết đơn vị bảo hiểm | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản xem cấu hình endpoint API, phương thức xác thực và bảng ánh xạ mã CSYT. |
| **UC09** | UC09 | Chỉnh sửa / Cập nhật trạng thái đơn vị bảo hiểm | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản cập nhật thông tin đối tác và chuyển trạng thái bảo trì/ngưng kết nối. |
| **UC10** | UC10 | Tìm kiếm và tra cứu đơn vị bảo hiểm | `✅ Đã làm hoàn chỉnh` | Giữ & cập nhật sát API `GET /api/catalogs/insurers` (ẩn các trường nhạy cảm `CredentialRef`, `WebhookSecretRef`). |
| **UC11** | UC11 | Quản lý tài khoản người dùng | `✅ Đã làm hoàn chỉnh` | Giữ & cập nhật sát thực tế: tạo tài khoản gắn `Employee`, xem hồ sơ nhân sự, khóa/mở khóa/ngưng kích hoạt, đổi/đặt lại mật khẩu `SHA-256`. |
| **UC12** | UC12 | Phân quyền người dùng | `✅ Đã làm` + `➕ Mở rộng` | Cập nhật cơ chế **Ma trận phân quyền 5 phân hệ (`Role.Permissions`)** kết hợp **Quyền ghi đè riêng tài khoản (`Account.CustomPermissions`)** và chốt chặn chống tự khóa Admin cuối cùng. |
| **UC13** | UC13 | Sao lưu dữ liệu | `⏳ Hoàn thiện sau` | **Giữ nguyên** đầy đủ kịch bản sao lưu dữ liệu hệ thống PostgreSQL theo yêu cầu hoặc theo lịch. |
| **UC14** | UC14 | Phục hồi dữ liệu | `⏳ Hoàn thiện sau` | **Giữ nguyên** đầy đủ kịch bản phục hồi dữ liệu có xác thực mật khẩu Quản trị viên và kiểm tra toàn vẹn bản sao lưu. |
| **UC15** | UC15 | Thêm khách hàng | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản nhập khách hàng mới, kiểm tra trùng CCCD và ghi nhận đồng thuận Nghị định 13 (`ConsentAt`, `ConsentVersion`). |
| **UC16** | UC16 | Chỉnh sửa / Xóa thông tin khách hàng | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản cập nhật thông tin, cập nhật phiên bản đồng thuận mới và kiểm tra ràng buộc khóa ngoại trước khi xóa. |
| **UC17** | UC17 | Tìm kiếm thông tin khách hàng | `✅ Một phần` + `⏳ Mở rộng` | Giữ kịch bản tìm kiếm khách hàng (hiện đã tích hợp tìm theo tên/CCCD qua Hợp đồng & Hồ sơ, mở rộng màn hình tra cứu riêng sau). |
| **UC18** | UC18 | Xuất / Nhập dữ liệu khách hàng (Export/Import) | `⏳ Hoàn thiện sau` | **Giữ nguyên & mở rộng** cho phép xuất Excel/CSV (che thông tin nhạy cảm theo quyền) và nhập danh sách khách hàng hợp lệ từ tệp mẫu. |
| **UC19** | UC19 | Tạo hợp đồng bảo hiểm | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản tạo mới hoặc đồng bộ hợp đồng gắn với khách hàng và DNBH. |
| **UC20** | UC20 | Xem chi tiết hợp đồng bảo hiểm | `✅ Đã làm hoàn chỉnh` | Cập nhật sát màn hình `#policy-detail-view` & API `GET /api/catalogs/policies/:id` (3 thẻ Hợp đồng - Khách hàng - DNBH + bảng danh sách hồ sơ bồi thường liên quan). |
| **UC21** | UC21 | Chỉnh sửa / Hủy hợp đồng bảo hiểm | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản cập nhật thời hạn, trạng thái hợp đồng và kiểm tra cảnh báo khi còn hồ sơ đang xử lý. |
| **UC22** | UC22 | Tìm kiếm hợp đồng bảo hiểm | `✅ Đã làm hoàn chỉnh` | Cập nhật sát API `GET /api/catalogs/policies` (tìm theo mã nội bộ, số HĐ tại DNBH, tên khách hàng, số CCCD, phân trang). |
| **UC23** | UC23 | Xuất / Nhập dữ liệu hợp đồng (Export/Import) | `⏳ Hoàn thiện sau` | **Giữ nguyên & mở rộng** cho phép xuất danh sách hợp đồng ra Excel/CSV và nhập lô hợp đồng tham chiếu từ tệp đối tác. |
| **UC24** | UC24 | Tạo hồ sơ bồi thường | `✅ Đã làm hoàn chỉnh` | Cập nhật sát biểu mẫu `#tab-new-claim` & `POST /api/portal/claims` (nhập đa dòng `ClaimExpense` tự tính tổng tiền, chẩn đoán ICD-10, tùy chọn đính kèm chứng từ ngay khi nộp, ghi Transaction 4 bảng). |
| **UC25** | UC25 | Tìm kiếm và lọc hồ sơ bồi thường | `✅ Đã làm hoàn chỉnh` | Cập nhật sát bộ lọc 7 nhóm trạng thái chuẩn hóa và tìm kiếm từ khóa trên `GET /api/portal/claims`. |
| **UC26** | UC26 | Xem chi tiết hồ sơ bồi thường | `✅ Đã làm hoàn chỉnh` | Cập nhật sát không gian `#claim-detail-view` (bảng đối soát 4 cột chi phí, 3 thẻ nền tảng, chứng từ SHA-256, tiến trình 3 bước Gửi–Nhận DNBH, phản hồi, yêu cầu bổ sung, lịch sử). |
| **UC27** | UC27 | Chỉnh sửa / Hủy hồ sơ bồi thường | `⏳ Hoàn thiện sau` | **Giữ nguyên** kịch bản chỉnh sửa/hủy hồ sơ khi chưa gửi DNBH (`Received`, `NeedMoreInfo` nội bộ) và khóa sửa thông tin gốc sau khi đã gửi DNBH. |
| **UC28** | UC28 | Xem và tải xuống chứng từ đính kèm | `✅ Đã làm hoàn chỉnh` | Cập nhật sát `GET /api/claims/:id/documents/:documentId/content` và hộp thoại xem trước PDF/Ảnh có phóng to/thu nhỏ `50%–300%`, tải xuống tệp gốc. |
| **UC29** | UC29 | Tải lên chứng từ đính kèm | `✅ Đã làm hoàn chỉnh` | Cập nhật sát `POST /api/claims/:id/documents` (kiểm tra MIME, giới hạn 25MB, tính `SHA-256` chặn trùng trong cùng hồ sơ và cảnh báo trùng khác hồ sơ, lưu chuẩn `claims/YYYY/MM/<ClaimID>/`). |
| **UC30** | UC30 | Xem lịch sử xử lý hồ sơ | `✅ Đã làm hoàn chỉnh` | Cập nhật sát `#tab-claim-history` (lọc dòng thời gian theo tác nhân `Employee`, `System`, `Insurer`). |
| **UC31** | *(Chưa có)* | **Xác thực chứng từ đính kèm (Đơn lẻ & Đồng loạt)** | `➕ Mới lập trình trên Web` | **Bổ sung mới** từ `PATCH .../verify` & `POST .../verify-all`: Chuyên viên xác minh hợp lệ (`VERIFIED`), từ chối (`REJECTED`) hoặc xác thực đồng loạt kèm ghi vết `ClaimHistory`. |
| **UC32** | *(Chưa có)* | **Tiền kiểm tra hồ sơ tự động (Pre-validation Engine)** | `➕ Mới lập trình trên Web` | **Bổ sung mới** từ `POST /api/portal/claims/:id/validate`: Tự động kiểm tra 5 quy tắc nghiệp vụ và chuyển trạng thái sang `PreValidationOk` hoặc `NeedMoreInfo`. |
| **UC33** | *(Chưa có)* | **Chuyển hồ sơ bồi thường sang DNBH qua API (Outbound)** | `➕ Mới lập trình trên Web` | **Bổ sung mới** từ `POST /api/portal/claims/:id/submit-insurer`: Đóng gói gửi API sang DNBH, sinh `IdempotencyKey` chống gửi trùng, tăng `AttemptNo` khi gửi lại, ghi `ClaimSubmission` & `IntegrationLog`. |
| **UC34** | *(Chưa có)* | **Ghi nhận và đối soát kết quả thẩm định từ DNBH (Inbound)** | `➕ Mới lập trình trên Web` | **Bổ sung mới** từ `POST /api/portal/claims/:id/insurer-decision`: Ghi nhận quyết định, đối soát từng dòng `ClaimExpense` (hỗ trợ tỷ lệ 100%/80%/0%), tự động mở/đóng phiếu `InfoRequest`, ghi `InsurerResponse` & `IntegrationLog`. |
| **UC35** | *(Chưa có)* | **Xem bảng điều khiển thống kê KPI (Dashboard)** | `➕ Mới lập trình trên Web` | **Bổ sung mới** từ `GET /api/portal/dashboard`: Tổng hợp số lượng/số tiền theo trạng thái và hiệu suất giải quyết bồi thường theo từng DNBH đối tác. |
| **UC36** | *(Chưa có)* | **Tra cứu nhật ký kỹ thuật API & Xuất báo cáo hồ sơ** | `➕ Đã làm Log` + `⏳ Export sau` | **Bổ sung mới** kết hợp tra cứu sổ nhật ký `IntegrationLog` (đã chạy trên Web) và xuất danh sách hồ sơ/báo cáo thống kê ra Excel/PDF (hoàn thiện mở rộng). |

---

### 2.4. Đối chiếu Mục 3.5: Thiết kế cơ sở dữ liệu (14 bảng gốc vs 16 bảng PostgreSQL thực tế)

#### A. Hai bảng dữ liệu bắt buộc bổ sung vào Chương 3
| Tên bảng bổ sung | Hiện trạng trong Code & SQL | Lý do bắt buộc đưa vào Chương 3 |
| :--- | :--- | :--- |
| **Bảng `Account` (Tài khoản hệ thống)** | Đã tạo trong `init_schema.sql`, có dữ liệu trong `seed_data.sql` và là bảng trung tâm của toàn bộ `authService.js`, `authRoutes.js`, `authMiddleware.js`. | Báo cáo gốc có `UC01 Đăng nhập` và `UC11 Quản lý tài khoản` (nhắc tới tên đăng nhập, mật khẩu, trạng thái khóa), nhưng trong 14 bảng thiết kế CSDL lại **chưa có bảng nào lưu `Username`, `Password`, `AccountStatus`, `LastLogin`, `CustomPermissions`** (bảng `Employee` chỉ lưu hồ sơ hành chính nhân sự!). |
| **Bảng `IntegrationLog` (Nhật ký tích hợp API)** | Đã tạo trong `init_schema.sql` (bảng số 15/16), có 52 bản ghi trong `seed_data.sql`, được ghi trong `portalService.js` và hiển thị trên Sub-tab **Log API** của giao diện Web. | Trong văn bản Bước 3 của Chương 3 gốc đã viết *"Toàn bộ yêu cầu và phản hồi giữa hai bên được lưu thành nhật ký tích hợp để truy vết và đối soát"*, nhưng phần thiết kế CSDL bên dưới lại bỏ quên bảng này. |

#### B. Các thuộc tính (cột) và tiểu mục cần bổ sung/chuẩn hóa trong Mục 3.5
1. **Bảng `customer`**: Bổ sung cột `ConsentVersion VARCHAR(20)` vào mục *3.5.1* và *Bảng 1 ở 3.5.5* (hiện mới chỉ xuất hiện ở lược đồ 3.5.4, trong khi `preValidationService.js` kiểm tra bắt buộc cả `ConsentAt` lẫn `ConsentVersion`); tăng kích thước `IdentityNumber` từ `VARCHAR(30)` lên `VARCHAR(255)` để đáp ứng lưu trữ chuỗi mã hóa theo Nghị định 13/2023/NĐ-CP.
2. **Bảng `Role`**: Bổ sung cột `Permissions JSONB` lưu ma trận quyền hạn mặc định của 5 phân hệ.
3. **Bảng `Employee`**: Trong `init_schema.sql` có thêm `Address VARCHAR(255)` (tùy chọn đồng bộ hoặc ghi chú).
4. **Bảng `Claim`**: Bổ sung cột `AssignedTo CHAR(6)` (FK trỏ tới `Employee` — chuyên viên được phân công thụ lý hồ sơ) vào mục *3.5.1* và *Bảng 7 ở 3.5.5* (báo cáo gốc có liệt kê `AssignedTo` ở lược đồ 3.5.4 nhưng lại thiếu ở bảng chi tiết 3.5.5!).
5. **Bảng `ClaimDocument` & `InfoRequest`**: Bổ sung mô tả `FileHash` (vào mục 3.5.1 của `ClaimDocument`) và `DueDate` (vào mục 3.5.1 của `InfoRequest`) để khớp hoàn toàn với bảng cấu trúc ở 3.5.5; nâng `FilePath` lên `VARCHAR(500)` và `DiagnosisDescription` của `MedicalRecord` lên `VARCHAR(500)` theo đúng `init_schema.sql`.
6. **Kiểu dữ liệu chuẩn PostgreSQL**: Chuẩn hóa tên kiểu dữ liệu trong các bảng ở mục 3.5.5 sang đúng chuẩn PostgreSQL mà Chương 2 đã giới thiệu (`TIMESTAMPTZ` thay cho `Datetime`, `NUMERIC(18, 2)` thay cho `Decimal`, `JSONB` thay cho `Json`, `BIGINT GENERATED ALWAYS AS IDENTITY` cho khóa tự tăng).
7. **Lưu ý đồng bộ tên cột khóa (`snake_case` vs `PascalCase`)**: Trong báo cáo gốc, mục *3.5.4 Lược đồ CSDL* và tệp `seed_data.sql` + mã nguồn truy vấn SQL (`claimService.js`, `portalService.js`, `authService.js`) sử dụng tên cột khóa dạng `snake_case` (`customer_id`, `role_id`, `employee_id`, `account_id`, `provider_id`, `insurer_id`, `policy_id`, `claim_id`, `record_id`, `document_id`, `expense_id`, `history_id`, `submission_id`, `response_id`, `request_id`, `log_id`). Tài liệu `03_Chuong3_ThietKe_CSDL_16Bang_Va_RangBuoc` đã chuẩn hóa đồng bộ tên cột theo đúng thực tế PostgreSQL đang vận hành để đảm bảo tính nhất quán tuyệt đối từ Lược đồ → Bảng vật lý → Câu lệnh truy vấn chương trình.
8. **Bổ sung mới Mục 3.5.6 (Thiết kế chỉ mục - Indexes) và Mục 3.5.7 (Các ràng buộc toàn vẹn - Integrity Constraints)**:
   - *Mục 3.5.6*: Đưa toàn bộ **8 chỉ mục tối ưu hiệu năng** đã lập trình trong `init_schema.sql` (bao gồm cả Partial Index `idx_submission_retry` cho tiến trình gửi lại API) vào báo cáo.
   - *Mục 3.5.7*: Xây dựng đầy đủ hệ thống **Ràng buộc toàn vẹn (RBTV)** theo phân loại chuẩn học thuật: **(1) Ràng buộc miền giá trị**, **(2) Ràng buộc liên thuộc tính**, **(3) Ràng buộc liên bộ**, **(4) Ràng buộc liên quan hệ (phụ thuộc tồn tại/tham chiếu)** và **(5) Ràng buộc liên bộ – liên quan hệ (tổng hợp & chu trình khép kín)** kèm biểu thức tân từ logic và bảng tầm ảnh hưởng (`Thêm` / `Xóa` / `Sửa`).

---

### 2.5. Ghi chú về thành phần Giao diện Xem trước (Demo tĩnh)

- Tại phân hệ **Cấu hình hệ thống** trên giao diện (`public/index.html` dòng 1870–1942), hiện có sub-tab **"Giám sát thiết bị & Phiên đăng nhập"** gắn nhãn `Bản xem trước (Demo)` với 3 dòng dữ liệu minh họa tĩnh ở phía Client (chưa tạo bảng lưu thiết bị trong PostgreSQL).
- **Khuyến nghị sử dụng trong báo cáo:** Không đưa thành bảng CSDL ở Chương 3 để giữ tính chặt chẽ 100% của lược đồ 16 bảng; có thể giới thiệu ngắn gọn ở Chương 4 (phần giao diện mở rộng) hoặc Chương 5 (Hướng phát triển quản lý phiên đăng nhập đa thiết bị tập trung bằng Redis/Database).

---

## PHẦN 3: HƯỚNG DẪN SỬ DỤNG BỘ TÀI LIỆU CẬP NHẬT

Cùng với tệp đối chiếu tổng hợp này (`01_TongHop_Web_Va_SoSanh_Chuong3`), toàn bộ nội dung **Chương 3 hoàn chỉnh** đã được biên tập sẵn sàng ở cả định dạng `.md` và `.docx` gồm:

1. **`02_Chuong3_QuyTrinh_YeuCau_UseCase_BFD_DFD` (`.md` & `.docx`)**: Chứa nội dung hoàn chỉnh từ **Mục 3.1 đến Mục 3.4** (Quy trình 5 bước, 13 Yêu cầu chức năng, 15 Yêu cầu phi chức năng, Bảng Tác nhân đầy đủ vai trò, Bảng tổng hợp & 36 Bảng đặc tả chi tiết Use Case đồng bộ, thuyết minh và cấu trúc sơ đồ BFD, DFD Mức 0 & Mức 1).
2. **`03_Chuong3_ThietKe_CSDL_16Bang_Va_RangBuoc` (`.md` & `.docx`)**: Chứa nội dung hoàn chỉnh **Mục 3.5** (16 tập thực thể & thuộc tính, 16 mối kết hợp, sơ đồ ERD 16 bảng, 16 lược đồ quan hệ, 16 bảng cấu trúc vật lý PostgreSQL, 8 chỉ mục hiệu năng mục 3.5.6 và hệ thống Ràng buộc toàn vẹn chi tiết mục 3.5.7).

Bạn có thể mở trực tiếp các tệp `.docx` tương ứng trong Microsoft Word để sao chép và ghép thay thế vào Chương 3 của tệp báo cáo chính `2321004059_PhanHongPhuc_BaoCao.docx`, sau đó cập nhật lại các hình vẽ sơ đồ (Use Case, BFD, DFD, ERD) trong Enterprise Architect / PowerDesigner theo đúng bảng hướng dẫn trong tài liệu.
