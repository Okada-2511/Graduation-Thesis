/**
 * @file claimService.js
 * @description Quản lý nghiệp vụ hồ sơ bồi thường, liên kết Pre-validation và State Machine
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const db = require('../config/database');
const { validateClaimBeforeDispatch } = require('../preValidationService');

/**
 * Các trạng thái (đã chuẩn hóa) không được phép chạy lại tiền kiểm: hồ sơ đang chờ DNBH hoặc đã có kết quả cuối
 */
const VALIDATION_BLOCKED_STATUSES = new Set(['SubmittedToInsurer', 'Approved', 'PartiallyApproved', 'Rejected']);

/**
 * Lấy toàn bộ thông tin chi tiết của một hồ sơ bồi thường (UC26)
 * @param {string} claimId Mã định danh hồ sơ
 * @returns {Promise<Object>} Dữ liệu hợp nhất của hồ sơ
 */
async function getClaimDetails(claimId) {
    try {
        // 1. Lấy thông tin YeuCauBoiThuong, Hợp đồng, Khách hàng, Đơn vị bảo hiểm và Nhân viên xử lý
        const claimSql = `  
            SELECT 
                c.MaYCBT AS claim_id, c.MaHDBH AS policy_id, c.MaNBH AS insurer_id,
                c.SoYCBT AS ClaimNumber, c.MaThamChieuNBH AS InsurerClaimRef,
                c.LoaiYCBT AS ClaimType, c.NgayYeuCau AS ClaimDate, c.NgaySuCo AS IncidentDate,
                c.SoTienYeuCau AS ClaimAmount, c.TrangThaiYCBT AS ClaimStatus,
                c.MoTa AS Description, c.KenhTiepNhan AS ReceivedChannel,
                c.NguoiTao AS created_by, c.NguoiXuLy AS AssignedTo,
                p.MaHDBH AS policy_ref_id, p.SoHopDong AS PolicyNumber, p.SoHopDongNBH AS InsurerPolicyNumber,
                p.NgayBatDau AS PolicyStartDate, p.NgayKetThuc AS PolicyEndDate,
                p.TrangThaiHDBH AS PolicyStatus, p.ThoiGianTao AS PolicyCreatedAt, p.ThoiGianDongBoCuoi AS PolicyLastSyncedAt,
                cust.MaKH AS customer_id, cust.TenKH AS CustomerName, cust.NgaySinh AS CustomerDOB,
                cust.SoDienThoai AS CustomerPhone, cust.Email AS CustomerEmail, cust.DiaChi AS CustomerAddress,
                cust.SoCCCD AS IdentityNumber, cust.ThoiGianDongY AS ConsentAt, cust.PhienBanDongY AS ConsentVersion,
                ins.MaNBH AS insurer_ref_id, ins.KyHieuNBH AS InsurerCode, ins.TenNBH AS InsurerName,
                ins.EmailLienHe AS InsurerEmail, ins.TrangThaiNBH AS InsurerStatus,
                emp_create.TenNV AS CreatedByName,
                emp_assign.TenNV AS AssignedToName,
                emp_assign.PhongBan AS AssignedToDepartment
            FROM YeuCauBoiThuong c
            JOIN HopDongBaoHiem p ON c.MaHDBH = p.MaHDBH
            JOIN KhachHang cust ON p.MaKH = cust.MaKH
            JOIN NhaBaoHiem ins ON c.MaNBH = ins.MaNBH
            LEFT JOIN NhanVien emp_create ON c.NguoiTao = emp_create.MaNV
            LEFT JOIN NhanVien emp_assign ON c.NguoiXuLy = emp_assign.MaNV
            WHERE c.MaYCBT = $1;
        `;
        const claimResult = await db.query(claimSql, [claimId]);

        if (claimResult.rows.length === 0) {
            return null;
        }

        const raw = claimResult.rows[0];

        // 2. Lấy thông tin y tế (HoSoYTe) kèm thông tin Cơ sở y tế (CoSoYTe)
        const medSql = `
            SELECT 
                m.MaHSYT AS record_id, m.MaYCBT AS claim_id, m.MaCSYT AS provider_id,
                m.MaChanDoan AS DiagnosisCode, m.MoTaChanDoan AS DiagnosisDescription,
                m.NgayNhapVien AS AdmissionDate, m.NgayXuatVien AS DischargeDate,
                m.LoaiDieuTri AS TreatmentType,
                hp.TenCSYT AS ProviderName, hp.LoaiCSYT AS ProviderType, hp.DiaChi AS ProviderAddress,
                hp.SoDienThoai AS ProviderPhone, hp.ThuocMangLuoiBaoLanh AS IsCashlessNetwork, hp.TrangThaiCSYT AS ProviderStatus
            FROM HoSoYTe m
            LEFT JOIN CoSoYTe hp ON m.MaCSYT = hp.MaCSYT
            WHERE m.MaYCBT = $1
            ORDER BY m.MaHSYT ASC;
        `;
        const medResult = await db.query(medSql, [claimId]);

        // 3. Lấy danh sách chi phí (ChiPhiBoiThuong)
        const expSql = `
            SELECT
                MaChiPhi AS expense_id, MaYCBT AS claim_id, LoaiChiPhi AS ExpenseType,
                MaQuyenLoi AS BenefitCode, SoTienYeuCau AS RequestedAmount,
                SoTienHopLe AS EligibleAmount, SoTienTuChoi AS RejectedAmount,
                SoTienDuyet AS ApprovedAmount, LyDo AS Reason
            FROM ChiPhiBoiThuong
            WHERE MaYCBT = $1
            ORDER BY MaChiPhi ASC;
        `;
        const expResult = await db.query(expSql, [claimId]);

        // 4. Lấy danh sách chứng từ (ChungTuBoiThuong) kèm tên người xác minh
        const docSql = `
            SELECT 
                d.MaChungTu AS document_id, d.MaYCBT AS claim_id, d.LoaiChungTu AS DocumentType,
                d.DuongDanTep AS FilePath, d.DinhDangTep AS MimeType, d.KichThuocTep AS FileSize,
                d.MaBamTep AS FileHash, d.NguonTaiLen AS Source, d.ThoiGianTaiLen AS UploadedAt,
                d.TrangThaiXacMinh AS VerificationStatus, d.NguoiXacMinh AS VerifiedBy,
                d.ThoiGianXacMinh AS VerifiedAt, d.ThoiGianGuiNBH AS SentToInsurerAt,
                emp_ver.TenNV AS VerifiedByName
            FROM ChungTuBoiThuong d
            LEFT JOIN NhanVien emp_ver ON d.NguoiXacMinh = emp_ver.MaNV
            WHERE d.MaYCBT = $1
            ORDER BY d.ThoiGianTaiLen ASC, d.MaChungTu ASC;
        `;
        const docResult = await db.query(docSql, [claimId]);

        // 5. Lấy lịch sử xử lý (LichSuBoiThuong)
        const hisSql = `
            SELECT
                MaLichSu AS history_id, MaYCBT AS claim_id, LoaiTacNhan AS ActorType,
                MaTacNhan AS ActorID, TrangThaiCu AS OldStatus, TrangThaiMoi AS NewStatus,
                GhiChu AS Note, ThoiGianThayDoi AS ChangedAt
            FROM LichSuBoiThuong
            WHERE MaYCBT = $1
            ORDER BY ThoiGianThayDoi DESC, MaLichSu DESC;
        `;
        const hisResult = await db.query(hisSql, [claimId]);

        // 6. Lấy danh sách yêu cầu bổ sung chứng từ từ DNBH (YeuCauBoSungThongTin)
        let infoRequests = [];
        try {
            const infoReqSql = `
                SELECT
                    MaYCBS AS request_id, MaYCBT AS claim_id, MaLuotGui AS submission_id,
                    NoiDungYeuCau AS RequestContent, ThoiGianYeuCau AS RequestedAt,
                    HanHoanThanh AS DueDate, TrangThaiYCBS AS InfoRequestStatus,
                    ThoiGianHoanThanh AS ResolvedAt
                FROM YeuCauBoSungThongTin
                WHERE MaYCBT = $1
                ORDER BY ThoiGianYeuCau DESC;
            `;
            const infoReqRes = await db.query(infoReqSql, [claimId]);
            infoRequests = infoReqRes.rows.map(r => ({
                InfoRequestID: r.request_id || r.inforequestid,
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                SubmissionID: r.submission_id || r.submissionid,
                RequestContent: r.requestcontent,
                RequestedAt: r.requestedat,
                DueDate: r.duedate,
                InfoRequestStatus: r.inforequeststatus,
                ResolvedAt: r.resolvedat
            }));
        } catch (infoErr) {
            console.warn('Cảnh báo khi truy vấn YeuCauBoSungThongTin:', infoErr.message);
        }

        // 7. Lấy danh sách kết quả phản hồi thẩm định từ DNBH (PhanHoiNhaBaoHiem + LuotGuiBoiThuong)
        let insurerResponses = [];
        try {
            const respSql = `
                SELECT 
                    ir.MaPhanHoi AS response_id, ir.MaLuotGui AS submission_id,
                    ir.QuyetDinh AS Decision, ir.SoTienDuyet AS ApprovedAmount,
                    ir.SoTienTuChoi AS RejectedAmount, ir.LyDo AS Reason,
                    ir.ThoiGianNhan AS ReceivedAt,
                    cs.MaThamChieuNBH AS InsurerClaimRef,
                    cs.TrangThaiGui AS SubmissionStatus,
                    cs.ThoiGianGui AS SubmittedAt,
                    cs.LanThu AS AttemptNo
                FROM PhanHoiNhaBaoHiem ir
                JOIN LuotGuiBoiThuong cs ON ir.MaLuotGui = cs.MaLuotGui
                WHERE cs.MaYCBT = $1
                ORDER BY ir.ThoiGianNhan DESC, ir.MaPhanHoi DESC;
            `;
            const respRes = await db.query(respSql, [claimId]);
            insurerResponses = respRes.rows.map(r => ({
                ResponseID: r.response_id || r.responseid,
                SubmissionID: r.submission_id || r.submissionid,
                InsurerClaimRef: r.insurerclaimref,
                SubmissionStatus: r.submissionstatus,
                SubmittedAt: r.submittedat,
                AttemptNo: r.attemptno,
                Decision: r.decision,
                ApprovedAmount: r.approvedamount,
                RejectedAmount: r.rejectedamount,
                Reason: r.reason,
                ReceivedAt: r.receivedat
            }));
        } catch (respErr) {
            console.warn('Cảnh báo khi truy vấn PhanHoiNhaBaoHiem:', respErr.message);
        }

        // 8. Lấy danh sách lịch sử các lượt gửi hồ sơ sang DNBH (LuotGuiBoiThuong - Outbound)
        let claimSubmissions = [];
        try {
            const subSql = `
                SELECT
                    MaLuotGui AS submission_id, MaYCBT AS claim_id, MaNBH AS insurer_id,
                    MaThamChieuNBH AS InsurerClaimRef, KhoaChongTrungLap AS IdempotencyKey,
                    LanThu AS AttemptNo, TrangThaiGui AS SubmissionStatus,
                    ThoiGianGui AS SubmittedAt, ThoiGianThuLaiTiepTheo AS NextRetryAt,
                    ThoiGianNhanCallback AS CallbackReceivedAt, ThongBaoLoi AS ErrorMessage
                FROM LuotGuiBoiThuong
                WHERE MaYCBT = $1
                ORDER BY LanThu DESC, MaLuotGui DESC;
            `;
            const subRes = await db.query(subSql, [claimId]);
            claimSubmissions = subRes.rows.map(r => ({
                SubmissionID: r.submission_id || r.submissionid,
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                InsurerID: (r.insurer_id || r.insurerid || '').trim(),
                InsurerClaimRef: r.insurerclaimref,
                IdempotencyKey: r.idempotencykey,
                AttemptNo: Number(r.attemptno || 1),
                SubmissionStatus: r.submissionstatus,
                SubmittedAt: r.submittedat,
                NextRetryAt: r.nextretryat,
                CallbackReceivedAt: r.callbackreceivedat,
                ErrorMessage: r.errormessage
            }));
        } catch (subErr) {
            console.warn('Cảnh báo khi truy vấn LuotGuiBoiThuong:', subErr.message);
        }

        const primaryMed = medResult.rows[0] || null;

        return {
            claim: {
                ClaimID: (raw.claim_id || raw.claimid || '').trim(),
                ClaimNumber: raw.claimnumber,
                ClaimType: raw.claimtype,
                ClaimDate: raw.claimdate,
                IncidentDate: raw.incidentdate,
                ClaimAmount: raw.claimamount,
                ClaimStatus: raw.claimstatus,
                Description: raw.description,
                ReceivedChannel: raw.receivedchannel,
                CreatedBy: (raw.created_by || raw.createdby || '').trim(),
                CreatedByName: raw.createdbyname || null,
                AssignedTo: raw.assignedto ? raw.assignedto.trim() : null,
                AssignedToName: raw.assignedtoname || null,
                AssignedToDepartment: raw.assignedtodepartment || null,
                InsurerClaimRef: raw.insurerclaimref
            },
            policy: {
                PolicyID: (raw.policy_id || raw.policy_ref_id || raw.policyid || '').trim(),
                PolicyNumber: raw.policynumber,
                InsurerPolicyNumber: raw.insurerpolicynumber,
                StartDate: raw.policystartdate,
                EndDate: raw.policyenddate,
                PolicyStatus: raw.policystatus,
                CreatedAt: raw.policycreatedat,
                LastSyncedAt: raw.policylastsyncedat
            },
            customer: {
                customer_id: (raw.customer_id || '').trim(),
                FullName: raw.customername,
                DateOfBirth: raw.customerdob,
                Phone: raw.customerphone,
                Email: raw.customeremail,
                Address: raw.customeraddress,
                IdentityNumber: raw.identitynumber,
                ConsentAt: raw.consentat,
                ConsentVersion: raw.consentversion
            },
            insurer: {
                InsurerID: (raw.insurer_id || raw.insurer_ref_id || raw.insurerid || '').trim(),
                InsurerCode: raw.insurercode,
                InsurerName: raw.insurername,
                ContactEmail: raw.insureremail,
                InsurerStatus: raw.insurerstatus
            },
            medicalRecord: primaryMed ? {
                RecordID: (primaryMed.record_id || primaryMed.recordid || '').trim(),
                ProviderID: (primaryMed.provider_id || primaryMed.providerid || '').trim(),
                ProviderName: primaryMed.providername,
                ProviderType: primaryMed.providertype,
                ProviderAddress: primaryMed.provideraddress,
                ProviderPhone: primaryMed.providerphone,
                IsCashlessNetwork: primaryMed.iscashlessnetwork,
                ProviderStatus: primaryMed.providerstatus,
                DiagnosisCode: primaryMed.diagnosiscode,
                DiagnosisDescription: primaryMed.diagnosisdescription,
                AdmissionDate: primaryMed.admissiondate,
                DischargeDate: primaryMed.dischargedate,
                TreatmentType: primaryMed.treatmenttype
            } : null,
            expenses: expResult.rows.map(r => ({
                ExpenseID: (r.expense_id || r.expenseid || '').trim(),
                ExpenseType: r.expensetype,
                BenefitCode: r.benefitcode,
                RequestedAmount: r.requestedamount,
                EligibleAmount: r.eligibleamount,
                ApprovedAmount: r.approvedamount,
                RejectedAmount: r.rejectedamount,
                Reason: r.reason
            })),
            documents: docResult.rows.map(r => ({
                DocumentID: (r.document_id || r.documentid || '').trim(),
                DocumentType: r.documenttype,
                FilePath: r.filepath,
                MimeType: r.mimetype,
                FileSize: r.filesize,
                FileHash: r.filehash,
                Source: r.source,
                UploadedAt: r.uploadedat,
                VerificationStatus: r.verificationstatus,
                VerifiedBy: r.verifiedby ? r.verifiedby.trim() : null,
                VerifiedByName: r.verifiedbyname || null,
                VerifiedAt: r.verifiedat,
                SentToInsurerAt: r.senttoinsurerat
            })),
            history: hisResult.rows.map(r => ({
                HistoryID: (r.history_id || r.historyid || '').trim(),
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                ActorType: r.actortype,
                ActorID: r.actorid ? r.actorid.trim() : null,
                OldStatus: r.oldstatus,
                NewStatus: r.newstatus,
                Note: r.note,
                ChangedAt: r.changedat
            })),
            infoRequests,
            insurerResponses,
            claimSubmissions
        };

    } catch (error) {
        console.error('Lỗi khi truy xuất chi tiết hồ sơ bồi thường:', error.message);
        throw error;
    }
}

/**
 * Thực hiện tiền kiểm tra và tự động cập nhật trạng thái hồ sơ bồi thường
 * @param {string} claimId Mã định danh hồ sơ
 * @param {string} actorId Mã nhân viên hoặc 'System'
 * @returns {Promise<Object>} Kết quả kiểm tra và trạng thái mới
 */
async function validateAndUpdateClaimStatus(claimId, actorId = 'System') {
    const client = await db.getClient();
    try {
        const claimData = await getClaimDetails(claimId);
        if (!claimData) {
            const notFoundErr = new Error(`Không tìm thấy hồ sơ bồi thường với ID: ${claimId}`);
            notFoundErr.statusCode = 404;
            throw notFoundErr;
        }

        // Không cho phép tiền kiểm lại khi hồ sơ đã gửi DNBH hoặc đã có kết quả thẩm định
        const { normalizeClaimStatus, getClaimStatusLabelVi } = require('./portalService');
        const normCurrentStatus = normalizeClaimStatus(claimData.claim.ClaimStatus);
        if (VALIDATION_BLOCKED_STATUSES.has(normCurrentStatus)) {
            const blockedErr = new Error(
                `Hồ sơ ${claimId} đang ở trạng thái "${getClaimStatusLabelVi(normCurrentStatus)}" (đã gửi DNBH hoặc đã có kết quả thẩm định) nên không thể chạy tiền kiểm.`
            );
            blockedErr.statusCode = 400;
            throw blockedErr;
        }

        // Chạy engine tiền kiểm tra sơ bộ
        const validationResult = validateClaimBeforeDispatch(claimData);
        const newStatus = validationResult.isValid ? 'PreValidationOk' : 'NeedMoreInfo';
        const oldStatus = claimData.claim.ClaimStatus;

        // Chỉ cập nhật DB nếu trạng thái có sự thay đổi
        if (oldStatus !== newStatus) {
            await client.query('BEGIN');

            // 1. Cập nhật trạng thái hồ sơ trong bảng YeuCauBoiThuong
            await client.query(
                `UPDATE YeuCauBoiThuong SET TrangThaiYCBT = $1 WHERE MaYCBT = $2;`,
                [newStatus, claimId]
            );

            // 2. Ghi nhật ký vào LichSuBoiThuong
            const hisMaxRes = await client.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(MaLichSu FROM 4) AS INTEGER)), 0) AS max_num
                 FROM LichSuBoiThuong WHERE MaLichSu ~ '^HIS[0-9]+$';`
            );
            const nextHisId = `HIS${String(Number(hisMaxRes.rows[0]?.max_num || 0) + 1).padStart(3, '0')}`;
            const rawNote = validationResult.isValid
                ? 'Hồ sơ đã vượt qua tiền kiểm tra sơ bộ, đạt điều kiện gửi nhà bảo hiểm'
                : `Hồ sơ cần bổ sung: ${validationResult.errors.join('; ')}`;
            // Cột LichSuBoiThuong.GhiChu là VARCHAR(255): cắt bớt để không làm hỏng cả giao dịch khi có nhiều lỗi
            const note = rawNote.length > 255 ? `${rawNote.slice(0, 252)}...` : rawNote;

            await client.query(
                `INSERT INTO LichSuBoiThuong (
                    MaLichSu, MaYCBT, LoaiTacNhan, MaTacNhan, TrangThaiCu, TrangThaiMoi, GhiChu, ThoiGianThayDoi
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP);`,
                [nextHisId, claimId, 'System', actorId, oldStatus, newStatus, note]
            );

            await client.query('COMMIT');
        }

        return {
            claimId,
            oldStatus,
            newStatus,
            validationResult
        };

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Lỗi khi thực hiện tiền kiểm tra và cập nhật trạng thái hồ sơ:', error.message);
        throw error;
    } finally {
        client.release();
    }
}

module.exports = {
    VALIDATION_BLOCKED_STATUSES,
    getClaimDetails,
    validateAndUpdateClaimStatus
};

