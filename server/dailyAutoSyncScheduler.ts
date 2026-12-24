import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getRealLotterySync, type RealLotterySyncPayload } from './lotteryApiService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Strictly confined fixed output path inside public/data/
const DATA_DIR = path.resolve(__dirname, '..', 'public', 'data');
const SNAPSHOT_FILE = path.resolve(DATA_DIR, 'latest-results.json');

export type AutoSyncTrigger = 'STARTUP' | 'SCHEDULED' | 'MANUAL';

export interface AutoSyncRunLog {
  id: string;
  at: string;
  trigger: AutoSyncTrigger;
  ok: boolean;
  total: number;
  mb: number;
  mn: number;
  mt: number;
  vietlott: number;
  durationMs: number;
  error?: string;
}

export interface DailySlotStatus {
  id: 'MN' | 'MT' | 'VIETLOTT' | 'MB';
  label: string;
  scheduleTimeVn: string;
  cronWindowVn: string;
  todayCompleted: boolean;
  todayCount: number;
}

export interface AutoSyncSchedulerStatus {
  enabled: boolean;
  timezone: 'Asia/Ho_Chi_Minh (UTC+7)';
  todayDateVn: string;
  inLiveWindow: boolean;
  currentWindowLabel: string;
  currentIntervalSeconds: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  snapshotUpdatedAt: string | null;
  totalRuns: number;
  slots: DailySlotStatus[];
  recentLogs: AutoSyncRunLog[];
}

function getVietnamDateParts(nowMs = Date.now()) {
  const vn = new Date(nowMs + 7 * 3600 * 1000);
  const yyyy = vn.getUTCFullYear();
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  return {
    dateIso: `${yyyy}-${mm}-${dd}`,
    hours: vn.getUTCHours(),
    minutes: vn.getUTCMinutes(),
    seconds: vn.getUTCSeconds(),
  };
}

function getAdaptiveWindow(nowMs = Date.now()): {
  inLiveWindow: boolean;
  label: string;
  intervalMs: number;
} {
  const { hours, minutes } = getVietnamDateParts(nowMs);
  const minsOfDay = hours * 60 + minutes;

  if (minsOfDay >= 16 * 60 + 10 && minsOfDay <= 16 * 60 + 50) {
    return {
      inLiveWindow: true,
      label: 'Khung giờ quay XSKT Miền Nam (16:10 – 16:50)',
      intervalMs: 2 * 60 * 1000,
    };
  }
  if (minsOfDay >= 17 * 60 + 10 && minsOfDay <= 17 * 60 + 50) {
    return {
      inLiveWindow: true,
      label: 'Khung giờ quay XSKT Miền Trung (17:10 – 17:50)',
      intervalMs: 2 * 60 * 1000,
    };
  }
  if (minsOfDay >= 17 * 60 + 58 && minsOfDay <= 18 * 60 + 55) {
    return {
      inLiveWindow: true,
      label: 'Khung giờ quay Vietlott & XSKT Miền Bắc (17:58 – 18:55)',
      intervalMs: 2 * 60 * 1000,
    };
  }
  return {
    inLiveWindow: false,
    label: 'Chế độ trực nền ngoài giờ quay (cập nhật định kỳ 30 phút)',
    intervalMs: 30 * 60 * 1000,
  };
}

export function writeDailySnapshotFile(payload: RealLotterySyncPayload): boolean {
  try {
    // Double-check fixed directory confinement
    if (!SNAPSHOT_FILE.startsWith(DATA_DIR + path.sep)) {
      return false;
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${SNAPSHOT_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpFile, SNAPSHOT_FILE);
    return true;
  } catch {
    return false;
  }
}

export function readDailySnapshotFile(): RealLotterySyncPayload | null {
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) return null;
    const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as RealLotterySyncPayload;
    if (parsed && parsed.ok && Array.isArray(parsed.results)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

class DailyAutoSyncScheduler {
  private started = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private lastRunAt: string | null = null;
  private nextRunAt: string | null = null;
  private snapshotUpdatedAt: string | null = null;
  private totalRuns = 0;
  private lastPayload: RealLotterySyncPayload | null = null;
  private recentLogs: AutoSyncRunLog[] = [];

  start() {
    if (this.started) return;
    this.started = true;

    // Load any existing snapshot immediately for instant status visibility
    const existing = readDailySnapshotFile();
    if (existing) {
      this.lastPayload = existing;
      this.snapshotUpdatedAt = existing.syncedAt;
    }

    // Warm up shortly after boot so server listening is never blocked
    this.timer = setTimeout(() => {
      void this.runCycle('STARTUP');
    }, 3500);
  }

  stop() {
    this.started = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext() {
    if (!this.started) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const win = getAdaptiveWindow();
    this.nextRunAt = new Date(Date.now() + win.intervalMs).toISOString();
    this.timer = setTimeout(() => {
      void this.runCycle('SCHEDULED');
    }, win.intervalMs);
  }

  async runCycle(trigger: AutoSyncTrigger): Promise<{
    ok: boolean;
    payload?: RealLotterySyncPayload;
    log: AutoSyncRunLog;
  }> {
    if (this.running && this.lastPayload) {
      return {
        ok: true,
        payload: this.lastPayload,
        log: this.recentLogs[0] || {
          id: `sync-${Date.now()}`,
          at: new Date().toISOString(),
          trigger,
          ok: true,
          total: this.lastPayload.stats.total,
          mb: this.lastPayload.stats.mb,
          mn: this.lastPayload.stats.mn,
          mt: this.lastPayload.stats.mt,
          vietlott: this.lastPayload.stats.vietlott,
          durationMs: 0,
        },
      };
    }

    this.running = true;
    const startedMs = Date.now();
    const force = trigger === 'MANUAL' || trigger === 'SCHEDULED';

    try {
      const payload = await getRealLotterySync(force);
      const durationMs = Date.now() - startedMs;
      const nowIso = new Date().toISOString();

      this.lastRunAt = nowIso;
      this.totalRuns += 1;

      if (payload.ok && payload.results.length > 0) {
        this.lastPayload = payload;
        if (writeDailySnapshotFile(payload)) {
          this.snapshotUpdatedAt = payload.syncedAt;
        }
      }

      const log: AutoSyncRunLog = {
        id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        at: nowIso,
        trigger,
        ok: payload.ok,
        total: payload.stats.total,
        mb: payload.stats.mb,
        mn: payload.stats.mn,
        mt: payload.stats.mt,
        vietlott: payload.stats.vietlott,
        durationMs,
        ...(payload.ok ? {} : { error: 'Không nhận được dữ liệu mới từ nguồn RSS/Vietlott.' }),
      };

      this.recentLogs = [log, ...this.recentLogs].slice(0, 12);
      return { ok: payload.ok, payload, log };
    } catch (err) {
      const durationMs = Date.now() - startedMs;
      const nowIso = new Date().toISOString();
      this.lastRunAt = nowIso;
      this.totalRuns += 1;

      const log: AutoSyncRunLog = {
        id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        at: nowIso,
        trigger,
        ok: false,
        total: 0,
        mb: 0,
        mn: 0,
        mt: 0,
        vietlott: 0,
        durationMs,
        error: err instanceof Error ? err.message : 'Lỗi kết nối nguồn xổ số.',
      };
      this.recentLogs = [log, ...this.recentLogs].slice(0, 12);
      return { ok: false, log };
    } finally {
      this.running = false;
      this.scheduleNext();
    }
  }

  getStatus(): AutoSyncSchedulerStatus {
    const { dateIso } = getVietnamDateParts();
    const win = getAdaptiveWindow();
    const draws = this.lastPayload?.results || [];

    const countToday = (region: 'MN' | 'MT' | 'MB' | 'VIETLOTT') =>
      draws.filter((d) => d.region === region && d.draw_date === dateIso).length;

    const mnToday = countToday('MN');
    const mtToday = countToday('MT');
    const mbToday = countToday('MB');
    const vlToday = countToday('VIETLOTT');

    const slots: DailySlotStatus[] = [
      {
        id: 'MN',
        label: 'XSKT Miền Nam',
        scheduleTimeVn: '16:15',
        cronWindowVn: '16:10 – 16:50 (mỗi 2 phút)',
        todayCompleted: mnToday > 0,
        todayCount: mnToday,
      },
      {
        id: 'MT',
        label: 'XSKT Miền Trung',
        scheduleTimeVn: '17:15',
        cronWindowVn: '17:10 – 17:50 (mỗi 2 phút)',
        todayCompleted: mtToday > 0,
        todayCount: mtToday,
      },
      {
        id: 'VIETLOTT',
        label: 'Vietlott (6/55, 6/45, 3D, Keno)',
        scheduleTimeVn: '18:00',
        cronWindowVn: '17:58 – 18:55 (mỗi 2 phút)',
        todayCompleted: vlToday > 0,
        todayCount: vlToday,
      },
      {
        id: 'MB',
        label: 'XSKT Miền Bắc',
        scheduleTimeVn: '18:15',
        cronWindowVn: '18:10 – 18:55 (mỗi 2 phút)',
        todayCompleted: mbToday > 0,
        todayCount: mbToday,
      },
    ];

    return {
      enabled: this.started,
      timezone: 'Asia/Ho_Chi_Minh (UTC+7)',
      todayDateVn: dateIso,
      inLiveWindow: win.inLiveWindow,
      currentWindowLabel: win.label,
      currentIntervalSeconds: Math.round(win.intervalMs / 1000),
      lastRunAt: this.lastRunAt,
      nextRunAt: this.nextRunAt,
      snapshotUpdatedAt: this.snapshotUpdatedAt,
      totalRuns: this.totalRuns,
      slots,
      recentLogs: this.recentLogs,
    };
  }
}

export const dailyAutoSyncScheduler = new DailyAutoSyncScheduler();
