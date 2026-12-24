import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { writeDailySnapshotFile } from '../server/dailyAutoSyncScheduler.ts';
import { getRealLotterySync } from '../server/lotteryApiService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DATA_DIR = path.resolve(__dirname, '..', 'src', 'data');
const BOOTSTRAP_FILE = path.resolve(SRC_DATA_DIR, 'latestResultsBootstrap.json');

async function main() {
  const startedAt = Date.now();
  console.log('[XoSoVN Daily Sync] Đang tự động lấy kết quả XSKT 3 miền & Vietlott thật từ Minh Ngọc...');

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

  // Write static real bootstrap snapshot for 0ms real-data initial render
  if (BOOTSTRAP_FILE.startsWith(SRC_DATA_DIR + path.sep)) {
    fs.mkdirSync(SRC_DATA_DIR, { recursive: true });
    const tmpBootstrap = `${BOOTSTRAP_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tmpBootstrap, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpBootstrap, BOOTSTRAP_FILE);
  }

  const elapsed = Date.now() - startedAt;
  console.log(
    `[XoSoVN Daily Sync] Hoàn tất trong ${elapsed}ms · Tổng ${payload.stats.total} bản ghi thật ` +
      `(MN: ${payload.stats.mn}, MT: ${payload.stats.mt}, MB: ${payload.stats.mb}, Vietlott: ${payload.stats.vietlott}) ` +
      `· Nguồn: ${payload.sources.join(' + ')}`
  );
}

main().catch((err) => {
  console.error('[XoSoVN Daily Sync] Lỗi:', err instanceof Error ? err.message : err);
  process.exit(1);
});
