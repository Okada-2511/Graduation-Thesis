/**
 * @file catalogRoutes.js
 * @description Định tuyến API quản lý các danh mục cơ sở y tế, đơn vị bảo hiểm và hợp đồng
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { optionalAuthenticate, authorizePermission } = require('../middlewares/authMiddleware');

/**
 * GET /api/catalogs/providers
 * Tra cứu danh sách cơ sở y tế (UC06)
 */
router.get('/providers', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { isCashless, keyword } = req.query;
        let sql = `SELECT * FROM HealthcareProvider WHERE 1=1`;
        const params = [];

        if (isCashless !== undefined) {
            params.push(isCashless === 'true');
            sql += ` AND IsCashlessNetwork = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${keyword}%`);
            sql += ` AND (ProviderName ILIKE $${params.length} OR Address ILIKE $${params.length})`;
        }

        sql += ` ORDER BY ProviderName ASC;`;
        const result = await db.query(sql, params);

        res.json({
            success: true,
            total: result.rowCount,
            data: result.rows
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/insurers
 * Tra cứu danh mục doanh nghiệp bảo hiểm đối tác (UC10)
 */
router.get('/insurers', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        // Lưu ý: Không hiển thị trường CredentialRef và WebhookSecretRef ra ngoài API công khai
        const sql = `
            SELECT insurer_id, InsurerCode, InsurerName, ApiBaseUrl, ApiVersion, AuthType, ContactEmail, InsurerStatus
            FROM Insurer
            ORDER BY InsurerName ASC;
        `;
        const result = await db.query(sql);

        res.json({
            success: true,
            total: result.rowCount,
            data: result.rows
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/policies
 * Tra cứu danh mục hợp đồng bảo hiểm tham chiếu (UC22)
 */
router.get('/policies', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const { customerId, keyword } = req.query;
        let sql = `
            SELECT p.*, c.FullName AS CustomerName, c.IdentityNumber, i.InsurerName
            FROM InsurancePolicy p
            JOIN customer c ON p.customer_id = c.customer_id
            JOIN Insurer i ON p.insurer_id = i.insurer_id
            WHERE 1=1
        `;
        const params = [];

        if (customerId) {
            params.push(customerId);
            sql += ` AND p.customer_id = $${params.length}`;
        }
        if (keyword) {
            params.push(`%${keyword}%`);
            sql += ` AND (p.PolicyNumber ILIKE $${params.length} OR p.InsurerPolicyNumber ILIKE $${params.length} OR c.FullName ILIKE $${params.length} OR c.IdentityNumber ILIKE $${params.length})`;
        }

        sql += ` ORDER BY p.CreatedAt DESC;`;
        const result = await db.query(sql, params);

        res.json({
            success: true,
            total: result.rowCount,
            data: result.rows
        });
    } catch (error) {
        next(error);
    }
});

/**
 * GET /api/catalogs/policies/:id
 * Tra cứu chi tiết một hợp đồng bảo hiểm kèm thông tin khách hàng, DNBH và danh sách hồ sơ bồi thường liên quan
 */
router.get('/policies/:id', optionalAuthenticate, authorizePermission('CATALOGS', 'VIEW'), async (req, res, next) => {
    try {
        const policyId = String(req.params.id || '').trim();
        if (!policyId) {
            return res.status(400).json({
                success: false,
                message: 'Thiếu mã hợp đồng bảo hiểm cần tra cứu.'
            });
        }

        // 1. Truy vấn thông tin hợp đồng, khách hàng và doanh nghiệp bảo hiểm (không trả về trường bí mật của Insurer)
        const policySql = `
            SELECT
                p.policy_id,
                p.PolicyNumber,
                p.InsurerPolicyNumber,
                p.StartDate,
                p.EndDate,
                p.PolicyStatus,
                p.CreatedAt AS PolicyCreatedAt,
                p.LastSyncedAt AS PolicyLastSyncedAt,
                c.customer_id,
                c.FullName AS CustomerName,
                c.DateOfBirth AS CustomerDOB,
                c.Phone AS CustomerPhone,
                c.Email AS CustomerEmail,
                c.Address AS CustomerAddress,
                c.IdentityNumber,
                c.ConsentAt,
                c.ConsentVersion,
                i.insurer_id,
                i.InsurerCode,
                i.InsurerName,
                i.ContactEmail AS InsurerEmail,
                i.InsurerStatus
            FROM InsurancePolicy p
            JOIN customer c ON p.customer_id = c.customer_id
            JOIN Insurer i ON p.insurer_id = i.insurer_id
            WHERE p.policy_id = $1
            LIMIT 1;
        `;
        const policyResult = await db.query(policySql, [policyId]);

        if (policyResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: `Không tìm thấy hợp đồng bảo hiểm với mã ${policyId}.`
            });
        }

        const raw = policyResult.rows[0];

        // 2. Truy vấn danh sách hồ sơ bồi thường liên quan đến hợp đồng này
        let claims = [];
        try {
            const claimsSql = `
                SELECT
                    claim_id,
                    ClaimNumber,
                    ClaimType,
                    ClaimDate,
                    IncidentDate,
                    ClaimAmount,
                    ClaimStatus,
                    InsurerClaimRef,
                    Description
                FROM Claim
                WHERE policy_id = $1
                ORDER BY ClaimDate DESC, claim_id DESC;
            `;
            const claimsResult = await db.query(claimsSql, [policyId]);
            claims = claimsResult.rows.map((r) => ({
                ClaimID: (r.claim_id || r.claimid || '').trim(),
                ClaimNumber: r.claimnumber,
                ClaimType: r.claimtype,
                ClaimDate: r.claimdate,
                IncidentDate: r.incidentdate,
                ClaimAmount: Number(r.claimamount || 0),
                ClaimStatus: r.claimstatus,
                InsurerClaimRef: r.insurerclaimref,
                Description: r.description
            }));
        } catch (claimsErr) {
            console.warn('Cảnh báo khi truy vấn danh sách hồ sơ của hợp đồng:', claimsErr.message);
        }

        res.json({
            success: true,
            data: {
                policy: {
                    PolicyID: (raw.policy_id || raw.policyid || '').trim(),
                    PolicyNumber: raw.policynumber,
                    InsurerPolicyNumber: raw.insurerpolicynumber,
                    StartDate: raw.startdate,
                    EndDate: raw.enddate,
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
                    InsurerID: (raw.insurer_id || raw.insurerid || '').trim(),
                    InsurerCode: raw.insurercode,
                    InsurerName: raw.insurername,
                    ContactEmail: raw.insureremail,
                    InsurerStatus: raw.insurerstatus
                },
                claims
            }
        });
    } catch (error) {
        next(error);
    }
});

module.exports = router;

