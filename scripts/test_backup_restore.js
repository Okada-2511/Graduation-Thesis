/**
 * @file test_backup_restore.js
 * @description Kiểm thử tự động end-to-end chu trình Sao lưu & Khôi phục dữ liệu (PostgreSQL + uploads/ + SHA-256)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const db = require('../src/config/database');
const backupService = require('../src/services/backupService');

async function runTests() {
    const createdIds = [];
    const testHospitalId = 'CS9999';

    try {
        console.log('1. Kiểm tra kết nối PostgreSQL...');
        const healthy = await db.checkHealth();
        assert.strictEqual(healthy, true, 'PostgreSQL phải đang hoạt động');

        console.log('2. Tạo bản sao lưu chuẩn (MANUAL)...');
        const backup = await backupService.createBackup({
            note: 'Automated E2E Backup Test',
            source: 'MANUAL',
            actorName: 'TestRunner'
        });
        createdIds.push(backup.id);

        assert.ok(backup.id && backup.filename, 'Phải trả về id và filename');
        assert.ok(backup.sha256 && backup.sha256.length === 64, 'Phải có mã băm SHA-256 hợp lệ');
        assert.ok(backup.totalRows > 0, 'Phải sao lưu được dữ liệu từ PostgreSQL');

        const list = await backupService.listBackups();
        assert.ok(list.some((b) => b.id === backup.id && b.fileExists), 'Bản sao lưu phải xuất hiện trong danh sách');

        console.log('3. Chèn dữ liệu thử nghiệm tạm thời vào bảng CoSoYTe...');
        await db.query(
            `INSERT INTO CoSoYTe (MaCSYT, TenCSYT, LoaiCSYT, DiaChi, SoDienThoai, ThuocMangLuoiBaoLanh, TrangThaiCSYT)
             VALUES ($1, 'Bệnh viện Test Backup', 'Bệnh viện', 'TP.HCM', '0900000000', false, 'ACTIVE')
             ON CONFLICT (MaCSYT) DO NOTHING`,
            [testHospitalId]
        );
        const beforeRestore = await db.query('SELECT MaCSYT FROM CoSoYTe WHERE MaCSYT = $1', [testHospitalId]);
        assert.strictEqual(beforeRestore.rowCount, 1, 'Dữ liệu thử nghiệm phải tồn tại trước khi khôi phục');

        console.log('4. Chạy khôi phục dữ liệu từ bản sao lưu vừa tạo...');
        const restoreRes = await backupService.restoreById(backup.id, { actorName: 'TestRunner' });
        if (restoreRes.safetySnapshotId) {
            createdIds.push(restoreRes.safetySnapshotId);
        }

        assert.strictEqual(restoreRes.restoredRows, backup.totalRows, 'Số dòng khôi phục phải khớp số dòng đã sao lưu');
        assert.ok(restoreRes.safetySnapshotId, 'Phải tự động tạo bản dự phòng PRE_RESTORE');

        const afterRestore = await db.query('SELECT MaCSYT FROM CoSoYTe WHERE MaCSYT = $1', [testHospitalId]);
        assert.strictEqual(afterRestore.rowCount, 0, 'Dữ liệu thử nghiệm chèn sau thời điểm sao lưu phải được hoàn nguyên');

        console.log('5. Kiểm tra từ chối khôi phục khi tệp bị hỏng (sai SHA-256)...');
        const { filePath } = await backupService.getBackupFileInfo(backup.id);
        const originalBuf = await fs.promises.readFile(filePath);
        const corruptedBuf = Buffer.from(originalBuf);
        corruptedBuf[corruptedBuf.length - 1] ^= 0xff;
        await fs.promises.writeFile(filePath, corruptedBuf);

        let shaRejected = false;
        try {
            await backupService.restoreById(backup.id, { actorName: 'TestRunner' });
        } catch (err) {
            shaRejected = err.message.includes('SHA-256');
        } finally {
            await fs.promises.writeFile(filePath, originalBuf);
        }
        assert.strictEqual(shaRejected, true, 'Hệ thống phải từ chối khôi phục khi sai mã băm SHA-256');

        console.log('✅ TẤT CẢ KIỂM THỬ SAO LƯU & KHÔI PHỤC ĐỀU ĐẠT!');
    } finally {
        console.log('6. Dọn dẹp các bản sao lưu thử nghiệm...');
        for (const id of createdIds) {
            try {
                await backupService.deleteBackup(id);
            } catch (cleanupErr) {
                console.warn(`Không thể xóa bản test ${id}:`, cleanupErr.message);
            }
        }
        // Xóa manifest.json rỗng nếu thư mục backups không còn bản sao lưu nào
        try {
            const remaining = await backupService.listBackups();
            if (remaining.length === 0) {
                const manifestPath = path.join(backupService.getBackupDir(), 'manifest.json');
                await fs.promises.unlink(manifestPath).catch(() => {});
            }
        } catch {
            // Bỏ qua lỗi dọn dẹp không quan trọng
        }
        await db.pool.end();
    }
}

runTests().catch((error) => {
    console.error('❌ KIỂM THỬ THẤT BẠI:', error);
    process.exit(1);
});
