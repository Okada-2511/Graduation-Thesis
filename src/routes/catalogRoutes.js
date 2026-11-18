/**
 * @file catalogRoutes.js
 * @description Định tuyến API quản lý các danh mục cơ sở y tế, đơn vị bảo hiểm và hợp đồng
 * @project Hệ thống trung gian bồi thường bảo hiểm
 */

const express = require('express');
const router = express.Router();
const db = require('../config/database');

/**
 * GET /api/catalogs/providers
 * Tra cứu danh sách cơ sở y tế (UC06)
 */
router.get('/providers', async (req, res, next) => {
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
router.get('/insurers', async (req, res, next) => {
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
router.get('/policies', async (req, res, next) => {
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
            sql += ` AND (p.PolicyNumber ILIKE $${params.length} OR p.InsurerPolicyNumber ILIKE $${params.length})`;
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

module.exports = router;

