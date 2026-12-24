import { writeDailySnapshotFile } from '../server/dailyAutoSyncScheduler.ts';
import { getRealLotterySync } from '../server/lotteryApiService.ts';

async function main() {
  const startedAt = Date.now();
  console.log('[XoSoVN Daily Sync] Đang tự động lấy kết quả XSKT 3 miền & Vietlott thật...');

  const payload = await getRealLotterySync(true);
  if (!payload.ok || payload.results.length === 0) {
    console.error('[XoSoVN Daily Sync] Không tải được dữ liệu mới từ nguồn xổ số.');
    process.exit(1);
  }

  const saved = writeDailySnapshotFile(payload);
  if (!saved) {
    console.error('[XoSoVN Daily Sync] Không thể ghi tệp public/data/latest-results.json.');
    process.exit(1);
  }

  const elapsed = Date.now() - startedAt;
  console.log(
    `[XoSoVN Daily Sync] Hoàn tất trong ${elapsed}ms · Tổng ${payload.stats.total} bản ghi ` +
      `(MN: ${payload.stats.mn}, MT: ${payload.stats.mt}, MB: ${payload.stats.mb}, Vietlott: ${payload.stats.vietlott}) ` +
      `· Nguồn: ${payload.sources.join(' + ')}`
  );
}

main().catch((err) => {
  console.error('[XoSoVN Daily Sync] Lỗi:', err instanceof Error ? err.message : err);
  process.exit(1);
});
