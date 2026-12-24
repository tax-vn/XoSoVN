import {
  calculateLotteryTax,
  formatDateISO,
  getVietnamNow,
  MB_PRIZE_VALUES,
  MB_STATIONS,
  MN_MT_PRIZE_VALUES,
  MN_STATIONS,
  MT_STATIONS,
} from '../../constants/lotterySchedule';
import {
  DrawResult,
  GameType,
  LotteryRegion,
  TicketCheckResult,
  VietlottPrizes,
  XsktPrizes,
} from '../../types/lottery';
import latestResultsBootstrap from '../../data/latestResultsBootstrap.json';
import { apiUrl, isWorkerApiConfigured } from '../../config/apiConfig';

/**
 * Repository Pattern Adapter cho nguồn dữ liệu kết quả Xổ số (lotteryFeedService).
 * 100% dữ liệu thật từ MinhNgoc.net.vn, XSKT.com.vn RSS và Vietlott Open Data —
 * tuyệt đối không dùng dữ liệu giả/ngẫu nhiên hiển thị cho người dùng.
 */

const STORAGE_KEY = 'xosovn_real_results_v3';
const LEGACY_STORAGE_KEY = 'xosovn_draw_results_v2';
const AUTO_SYNC_PREF_KEY = 'xosovn_auto_sync_enabled_v1';
const LOCAL_STORAGE_MAX_DRAWS = 350;

const STATION_NAME_BY_CODE = new Map<string, string>(
  [...MN_STATIONS, ...MT_STATIONS, ...MB_STATIONS].map((s) => [s.code, s.name])
);

const ARCHIVE_REGIONS: ('MN' | 'MT' | 'MB')[] = ['MN', 'MT', 'MB'];
const ARCHIVE_XSKT_GAMES: GameType[] = ['XSKT_MN', 'XSKT_MT', 'XSKT_MB'];
const ARCHIVE_VIETLOTT_GAMES: { gameType: GameType; code: string; name: string }[] = [
  { gameType: 'MEGA_645', code: 'MEGA645', name: 'Mega 6/45' },
  { gameType: 'POWER_655', code: 'POWER655', name: 'Power 6/55' },
  { gameType: 'MAX_3D', code: 'MAX3D', name: 'Max 3D' },
  { gameType: 'MAX_3D_PRO', code: 'MAX3DPRO', name: 'Max 3D Pro' },
  { gameType: 'KENO', code: 'KENO', name: 'Keno' },
];

interface CompactHistoryArchive {
  version: number;
  generatedAt: string;
  fromDate: string;
  toDate: string;
  sources?: string[];
  counts?: { total: number; mn: number; mt: number; mb: number; vietlott: number };
  xskt?: (string | number)[][];
  vietlott?: (string | number)[][];
}

function splitSpaceNums(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw.trim().split(' ').filter(Boolean);
}

function decodeCompactHistoryArchive(archive: CompactHistoryArchive): DrawResult[] {
  const decoded: DrawResult[] = [];

  if (Array.isArray(archive.xskt)) {
    for (const row of archive.xskt) {
      const regIdx = Number(row[0]);
      const region = ARCHIVE_REGIONS[regIdx];
      const gameType = ARCHIVE_XSKT_GAMES[regIdx];
      if (!region || !gameType) continue;
      const stationCode = String(row[1] || '');
      const drawDate = String(row[2] || '');
      if (!stationCode || !drawDate) continue;

      const prizes: XsktPrizes = {
        db: splitSpaceNums(row[3]),
        g1: splitSpaceNums(row[4]),
        g2: splitSpaceNums(row[5]),
        g3: splitSpaceNums(row[6]),
        g4: splitSpaceNums(row[7]),
        g5: splitSpaceNums(row[8]),
        g6: splitSpaceNums(row[9]),
        g7: splitSpaceNums(row[10]),
      };
      if (region !== 'MB') {
        prizes.g8 = splitSpaceNums(row[11]);
      } else {
        const syms = splitSpaceNums(row[12]);
        if (syms.length > 0) prizes.symbols = syms;
      }

      decoded.push({
        id: `hist_${region.toLowerCase()}_${stationCode}_${drawDate}`,
        station_code: stationCode,
        station_name: STATION_NAME_BY_CODE.get(stationCode) || stationCode,
        region,
        game_type: gameType,
        draw_date: drawDate,
        draw_period: drawDate,
        status: 'COMPLETED',
        prizes_json: prizes,
        published_at: `${drawDate}T${region === 'MN' ? '16:40' : region === 'MT' ? '17:40' : '18:35'}:00+07:00`,
      });
    }
  }

  if (Array.isArray(archive.vietlott)) {
    for (const row of archive.vietlott) {
      const gameIdx = Number(row[0]);
      const meta = ARCHIVE_VIETLOTT_GAMES[gameIdx];
      if (!meta) continue;
      const drawDate = String(row[1] || '');
      const drawPeriod = String(row[2] || '');
      const numbers = splitSpaceNums(row[3]);
      if (!drawDate || !drawPeriod || numbers.length === 0) continue;
      const specialBall = typeof row[4] === 'string' && row[4].trim() ? row[4].trim() : undefined;

      decoded.push({
        id: `hist_vl_${meta.code.toLowerCase()}_${drawPeriod.replace(/^#/, '')}`,
        station_code: meta.code,
        station_name: meta.name,
        region: 'VIETLOTT',
        game_type: meta.gameType,
        draw_date: drawDate,
        draw_period: drawPeriod,
        status: 'COMPLETED',
        prizes_json: specialBall ? { numbers, specialBall } : { numbers },
        published_at: `${drawDate}T18:30:00+07:00`,
      });
    }
  }

  return decoded;
}

export interface LotteryFeedSyncStatus {
  mode: 'REAL_API' | 'FALLBACK';
  sourceChannel: 'LIVE_SERVER' | 'DAILY_SNAPSHOT' | 'LOCAL_SEED';
  runtime?: 'cloudflare-worker' | 'express' | null;
  syncing: boolean;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
  nextAutoSyncAt: string | null;
  realCount: number;
  sources: string[];
  error: string | null;
  historyLoaded?: boolean;
  historyFromDate?: string | null;
  historyToDate?: string | null;
  deepHistoryLoaded?: boolean;
  deepHistoryLoading?: boolean;
}

export interface ServerAutoSyncRunLog {
  id: string;
  at: string;
  trigger: 'STARTUP' | 'SCHEDULED' | 'MANUAL';
  ok: boolean;
  total: number;
  mb: number;
  mn: number;
  mt: number;
  vietlott: number;
  durationMs: number;
  error?: string;
}

export interface ServerDailySlotStatus {
  id: 'MN' | 'MT' | 'VIETLOTT' | 'MB';
  label: string;
  scheduleTimeVn: string;
  cronWindowVn: string;
  todayCompleted: boolean;
  todayCount: number;
}

export interface ServerAutoSyncStatus {
  enabled: boolean;
  runtime?: 'cloudflare-worker' | 'express';
  timezone: string;
  todayDateVn: string;
  inLiveWindow: boolean;
  currentWindowLabel: string;
  currentIntervalSeconds: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  snapshotUpdatedAt: string | null;
  totalRuns: number;
  slots: ServerDailySlotStatus[];
  recentLogs: ServerAutoSyncRunLog[];
}

interface RealSyncApiResponse {
  ok: boolean;
  runtime?: 'cloudflare-worker' | 'express';
  syncedAt: string;
  cached?: boolean;
  sources?: string[];
  jackpots?: {
    mega645: number;
    power655J1: number;
    power655J2: number;
  };
  results?: DrawResult[];
  error?: string;
}

function isVietnamLiveDrawWindow(nowVn = getVietnamNow()): boolean {
  const mins = nowVn.getHours() * 60 + nowVn.getMinutes();
  return (
    (mins >= 16 * 60 + 10 && mins <= 16 * 60 + 50) ||
    (mins >= 17 * 60 + 10 && mins <= 17 * 60 + 50) ||
    (mins >= 17 * 60 + 58 && mins <= 18 * 60 + 55)
  );
}

class LotteryFeedRepository {
  private results: DrawResult[] = [];
  private listeners: Set<() => void> = new Set();
  private realJackpots: { mega645: number; power655J1: number; power655J2: number } | null = null;
  private autoSyncTimer: number | null = null;
  private lastVisibilitySyncMs = 0;
  private syncStatus: LotteryFeedSyncStatus = {
    mode: 'FALLBACK',
    sourceChannel: 'LOCAL_SEED',
    syncing: false,
    autoSyncEnabled: true,
    lastSyncedAt: null,
    nextAutoSyncAt: null,
    realCount: 0,
    sources: [],
    error: null,
  };
  private loadedStations: Set<string> = new Set();

  constructor() {
    this.init();
    if (typeof window !== 'undefined') {
      const savedPref = localStorage.getItem(AUTO_SYNC_PREF_KEY);
      if (savedPref === 'false') {
        this.syncStatus.autoSyncEnabled = false;
      }

      void this.loadHistoricalArchive();
      void this.syncRealResults(false).finally(() => {
        this.scheduleNextClientAutoSync();
      });

      // Tự động kiểm tra lại khi người dùng quay lại tab hoặc có mạng trở lại
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.syncStatus.autoSyncEnabled) {
          const now = Date.now();
          if (now - this.lastVisibilitySyncMs > 120_000) {
            this.lastVisibilitySyncMs = now;
            void this.syncRealResults(false);
          }
        }
      });

      window.addEventListener('online', () => {
        if (this.syncStatus.autoSyncEnabled) {
          void this.syncRealResults(false);
        }
      });
    }
  }

  private scheduleNextClientAutoSync() {
    if (typeof window === 'undefined') return;
    if (this.autoSyncTimer !== null) {
      window.clearTimeout(this.autoSyncTimer);
      this.autoSyncTimer = null;
    }
    if (!this.syncStatus.autoSyncEnabled) {
      this.syncStatus = { ...this.syncStatus, nextAutoSyncAt: null };
      this.notify();
      return;
    }

    const hasLiveBackend =
      this.syncStatus.sourceChannel === 'LIVE_SERVER' || isWorkerApiConfigured();
    const intervalMs = isVietnamLiveDrawWindow()
      ? hasLiveBackend
        ? 30_000
        : 60_000
      : 15 * 60_000;
    this.syncStatus = {
      ...this.syncStatus,
      nextAutoSyncAt: new Date(Date.now() + intervalMs).toISOString(),
    };
    this.notify();

    this.autoSyncTimer = window.setTimeout(() => {
      void this.syncRealResults(false).finally(() => {
        this.scheduleNextClientAutoSync();
      });
    }, intervalMs);
  }

  setAutoSyncEnabled(enabled: boolean) {
    this.syncStatus = { ...this.syncStatus, autoSyncEnabled: enabled };
    try {
      localStorage.setItem(AUTO_SYNC_PREF_KEY, String(enabled));
    } catch {
      // ignore storage errors
    }
    this.scheduleNextClientAutoSync();
  }

  private init() {
    const bootstrap = latestResultsBootstrap as unknown as RealSyncApiResponse;
    const bootstrapDraws = Array.isArray(bootstrap?.results) ? bootstrap.results : [];
    const bootstrapSyncedAt = bootstrap?.syncedAt || null;

    if (bootstrap?.jackpots) {
      this.realJackpots = bootstrap.jackpots;
    }

    try {
      // Xóa cache bản cũ có thể chứa dữ liệu giả từ trước
      localStorage.removeItem(LEGACY_STORAGE_KEY);

      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          syncedAt?: string | null;
          results?: DrawResult[];
          jackpots?: { mega645: number; power655J1: number; power655J2: number } | null;
          sources?: string[];
        };
        if (Array.isArray(parsed?.results) && parsed.results.length > 0) {
          const cachedIsNewer =
            parsed.syncedAt &&
            (!bootstrapSyncedAt || parsed.syncedAt >= bootstrapSyncedAt);
          if (cachedIsNewer) {
            this.results = parsed.results;
            if (parsed.jackpots) this.realJackpots = parsed.jackpots;
            this.syncStatus = {
              ...this.syncStatus,
              mode: 'REAL_API',
              sourceChannel: 'DAILY_SNAPSHOT',
              lastSyncedAt: parsed.syncedAt || bootstrapSyncedAt,
              realCount: parsed.results.length,
              sources: parsed.sources || bootstrap.sources || ['MinhNgoc.net.vn (3 Miền & Vietlott)'],
            };
            return;
          }
        }
      }
    } catch {
      // ignore storage errors
    }

    this.results = bootstrapDraws;
    this.syncStatus = {
      ...this.syncStatus,
      mode: bootstrapDraws.length > 0 ? 'REAL_API' : 'FALLBACK',
      sourceChannel: bootstrapDraws.length > 0 ? 'DAILY_SNAPSHOT' : 'LOCAL_SEED',
      lastSyncedAt: bootstrapSyncedAt,
      realCount: bootstrapDraws.length,
      sources: bootstrap.sources || ['MinhNgoc.net.vn (3 Miền & Vietlott)'],
    };
    this.persist();
  }

  private persist() {
    try {
      // Chỉ lưu 350 kỳ gần nhất vào localStorage để không bao giờ vượt giới hạn 5MB;
      // toàn bộ kho lịch sử từ 01/01/2025 được nạp nhanh từ tệp nén /data/history-2025-now.json
      const recentSubset = [...this.results]
        .sort((a, b) => (a.draw_date < b.draw_date ? 1 : a.draw_date > b.draw_date ? -1 : 0))
        .slice(0, LOCAL_STORAGE_MAX_DRAWS);
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          syncedAt: this.syncStatus.lastSyncedAt,
          sources: this.syncStatus.sources,
          jackpots: this.realJackpots,
          results: recentSubset,
        })
      );
    } catch {
      // localStorage quota fallback: keep in memory
    }
  }

  private historyLoadingPromise: Promise<void> | null = null;
  private deepHistoryLoadingPromise: Promise<void> | null = null;

  private async fetchArchiveFile(fileName: string): Promise<CompactHistoryArchive | null> {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    const candidates = [`${base}data/${fileName}`, `./data/${fileName}`];
    for (const url of candidates) {
      try {
        const resp = await fetch(url, { cache: 'default' });
        if (!resp.ok) continue;
        const json = (await resp.json()) as CompactHistoryArchive;
        if (json && (Array.isArray(json.xskt) || Array.isArray(json.vietlott))) {
          return json;
        }
      } catch {
        // try next candidate path
      }
    }
    return null;
  }

  private appendArchiveDraws(archives: CompactHistoryArchive[]): number {
    const existingKeys = new Set<string>(
      this.results.map((r) =>
        r.region === 'VIETLOTT'
          ? `${r.station_code}_${r.game_type}_${r.draw_date}_${r.draw_period}`
          : `${r.region}_${r.station_code}_${r.draw_date}`
      )
    );

    const additions: DrawResult[] = [];
    for (const archive of archives) {
      const decoded = decodeCompactHistoryArchive(archive);
      for (const d of decoded) {
        const key =
          d.region === 'VIETLOTT'
            ? `${d.station_code}_${d.game_type}_${d.draw_date}_${d.draw_period}`
            : `${d.region}_${d.station_code}_${d.draw_date}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          additions.push(d);
        }
      }
    }

    if (additions.length > 0) {
      this.results = [...this.results, ...additions];
    }
    return additions.length;
  }

  async loadHistoricalArchive(): Promise<void> {
    if (this.syncStatus.historyLoaded) return;
    if (this.historyLoadingPromise) return this.historyLoadingPromise;

    this.historyLoadingPromise = (async () => {
      try {
        const archive = await this.fetchArchiveFile('history-2025-now.json');
        if (!archive) return;

        this.appendArchiveDraws([archive]);

        this.syncStatus = {
          ...this.syncStatus,
          mode: 'REAL_API',
          realCount: this.results.length,
          historyLoaded: true,
          historyFromDate: this.syncStatus.deepHistoryLoaded
            ? this.syncStatus.historyFromDate || '2010-01-01'
            : archive.fromDate || '2025-01-01',
          historyToDate: archive.toDate || null,
        };
        this.notify();
      } catch {
        // ignore archive fetch failure on offline first load
      }
    })();

    return this.historyLoadingPromise;
  }

  async ensureDeepHistoryLoaded(): Promise<void> {
    if (this.syncStatus.deepHistoryLoaded) return;
    if (this.deepHistoryLoadingPromise) return this.deepHistoryLoadingPromise;

    this.deepHistoryLoadingPromise = (async () => {
      try {
        this.syncStatus = { ...this.syncStatus, deepHistoryLoading: true };
        this.notify();

        await this.loadHistoricalArchive();

        const shardFiles = [
          'history-2020-2024.json',
          'history-2015-2019.json',
          'history-2010-2014.json',
        ];
        const fetched = await Promise.all(shardFiles.map((f) => this.fetchArchiveFile(f)));
        const validArchives = fetched.filter((a): a is CompactHistoryArchive => a !== null);

        if (validArchives.length > 0) {
          this.appendArchiveDraws(validArchives);
          const earliest = validArchives
            .map((a) => a.fromDate)
            .filter(Boolean)
            .sort()[0];

          this.syncStatus = {
            ...this.syncStatus,
            mode: 'REAL_API',
            realCount: this.results.length,
            historyLoaded: true,
            deepHistoryLoaded: true,
            deepHistoryLoading: false,
            historyFromDate: earliest || '2010-01-01',
          };
          this.notify();
        } else {
          this.syncStatus = { ...this.syncStatus, deepHistoryLoading: false };
          this.notify();
        }
      } catch {
        this.syncStatus = { ...this.syncStatus, deepHistoryLoading: false };
        this.notify();
      } finally {
        if (!this.syncStatus.deepHistoryLoaded) {
          this.deepHistoryLoadingPromise = null;
        }
      }
    })();

    return this.deepHistoryLoadingPromise;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  getSyncStatus(): LotteryFeedSyncStatus {
    return this.syncStatus;
  }

  private mergeRealDraws(realDraws: DrawResult[]) {
    if (realDraws.length === 0) return;

    // Thay thế chính xác theo từng kỳ/đài để cập nhật số mới mà vẫn giữ trọn kho lịch sử từ 01/01/2025
    const incomingXsktKeys = new Set<string>();
    const incomingExactKeys = new Set<string>();

    for (const d of realDraws) {
      incomingExactKeys.add(`${d.station_code}_${d.game_type}_${d.draw_date}_${d.draw_period}`);
      if (d.region !== 'VIETLOTT') {
        incomingXsktKeys.add(`${d.region}_${d.station_code}_${d.draw_date}`);
      }
    }

    const retained = this.results.filter((existing) => {
      const exactKey = `${existing.station_code}_${existing.game_type}_${existing.draw_date}_${existing.draw_period}`;
      if (incomingExactKeys.has(exactKey)) return false;
      if (
        existing.region !== 'VIETLOTT' &&
        incomingXsktKeys.has(`${existing.region}_${existing.station_code}_${existing.draw_date}`)
      ) {
        return false;
      }
      return true;
    });

    this.results = [...realDraws, ...retained];
    this.persist();
  }

  private async tryFetchPayload(
    url: string
  ): Promise<RealSyncApiResponse | null> {
    try {
      const resp = await fetch(url, { cache: 'no-store' });
      if (!resp.ok) return null;
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json') && !url.includes('.json')) {
        return null;
      }
      const data = (await resp.json()) as RealSyncApiResponse;
      if (data && data.ok && Array.isArray(data.results) && data.results.length > 0) {
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }

  async syncRealResults(forceRefresh = false): Promise<{ ok: boolean; count: number; error?: string }> {
    this.syncStatus = { ...this.syncStatus, syncing: true, error: null };
    this.notify();

    try {
      // 1. Ưu tiên cổng API thời gian thực (Cloudflare Worker hoặc máy chủ Express)
      const liveUrl = apiUrl(forceRefresh ? '/api/lottery/sync?refresh=1' : '/api/lottery/sync');
      let data = await this.tryFetchPayload(liveUrl);
      let channel: 'LIVE_SERVER' | 'DAILY_SNAPSHOT' = 'LIVE_SERVER';
      let detectedRuntime: 'cloudflare-worker' | 'express' | null =
        data?.runtime === 'cloudflare-worker'
          ? 'cloudflare-worker'
          : data
          ? isWorkerApiConfigured()
            ? 'cloudflare-worker'
            : 'express'
          : null;

      // 2. Dự phòng tự động cho bản tĩnh (GitHub Pages): đọc bản snapshot tự động đồng bộ 3 lần/ngày
      if (!data) {
        const snapshotUrl = `./data/latest-results.json?t=${Date.now()}`;
        data = await this.tryFetchPayload(snapshotUrl);
        channel = 'DAILY_SNAPSHOT';
        detectedRuntime = null;
      }

      if (!data || !Array.isArray(data.results) || data.results.length === 0) {
        throw new Error('Chưa nhận được kết quả từ cổng dữ liệu tự động.');
      }

      if (data.jackpots) {
        this.realJackpots = data.jackpots;
      }
      this.mergeRealDraws(data.results);

      this.syncStatus = {
        ...this.syncStatus,
        mode: 'REAL_API',
        sourceChannel: channel,
        runtime: detectedRuntime,
        syncing: false,
        lastSyncedAt: data.syncedAt || new Date().toISOString(),
        realCount: this.results.length,
        sources: data.sources || ['MinhNgoc.net.vn (3 Miền & Vietlott)', 'Vietlott Open Data'],
        error: null,
      };
      this.notify();
      return { ok: true, count: data.results.length };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Không thể kết nối cổng API kết quả thật.';
      this.syncStatus = {
        ...this.syncStatus,
        syncing: false,
        error: message,
      };
      this.notify();
      return { ok: false, count: 0, error: message };
    }
  }

  async fetchServerAutoSyncStatus(): Promise<ServerAutoSyncStatus | null> {
    try {
      const resp = await fetch(apiUrl('/api/lottery/auto-sync/status'), { cache: 'no-store' });
      if (!resp.ok) return null;
      const data = (await resp.json()) as { ok: boolean; scheduler?: ServerAutoSyncStatus };
      return data.ok && data.scheduler ? data.scheduler : null;
    } catch {
      return null;
    }
  }

  async triggerServerAutoSyncNow(): Promise<{
    ok: boolean;
    scheduler: ServerAutoSyncStatus | null;
    error?: string;
  }> {
    try {
      const resp = await fetch(apiUrl('/api/lottery/auto-sync/run'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await resp.json()) as {
        ok: boolean;
        scheduler?: ServerAutoSyncStatus;
        error?: string;
      };
      if (resp.ok && data.ok) {
        await this.syncRealResults(false);
        return { ok: true, scheduler: data.scheduler || null };
      }
      return {
        ok: false,
        scheduler: data.scheduler || null,
        error: data.error || 'Không thể chạy đồng bộ máy chủ lúc này.',
      };
    } catch {
      // Static mode fallback: reload snapshot
      const res = await this.syncRealResults(true);
      return { ok: res.ok, scheduler: null, error: res.error };
    }
  }

  async syncStationHistory(stationCode: string): Promise<void> {
    const clean = stationCode.toUpperCase().trim();
    if (!clean || this.loadedStations.has(clean)) return;
    this.loadedStations.add(clean);

    try {
      const resp = await fetch(apiUrl(`/api/lottery/station/${encodeURIComponent(clean)}`));
      if (!resp.ok) return;
      const data = (await resp.json()) as { ok: boolean; results?: DrawResult[] };
      if (data.ok && Array.isArray(data.results) && data.results.length > 0) {
        for (const draw of data.results) {
          this.upsertDrawResult(draw);
        }
      }
    } catch {
      // keep existing data on transient failure
    }
  }

  getAllResults(): DrawResult[] {
    return this.results;
  }

  upsertDrawResult(result: DrawResult) {
    const idx = this.results.findIndex(
      (r) =>
        r.station_code === result.station_code &&
        r.game_type === result.game_type &&
        r.draw_date === result.draw_date &&
        r.draw_period === result.draw_period
    );
    if (idx >= 0) {
      this.results[idx] = result;
    } else {
      this.results.push(result);
    }
    this.persist();
    this.notify();
  }

  getAvailableDates(region: LotteryRegion, gameType?: GameType): string[] {
    const set = new Set<string>();
    for (const r of this.results) {
      if (r.region === region && (!gameType || r.game_type === gameType)) {
        set.add(r.draw_date);
      }
    }
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }

  getXsktByRegionAndDate(region: 'MN' | 'MT' | 'MB', dateIso: string): DrawResult[] {
    return this.results.filter((r) => r.region === region && r.draw_date === dateIso);
  }

  getVietlottLatest(gameType: GameType, limit = 15): DrawResult[] {
    return this.results
      .filter((r) => r.game_type === gameType)
      .sort((a, b) => {
        if (a.draw_date !== b.draw_date) return a.draw_date < b.draw_date ? 1 : -1;
        return a.draw_period < b.draw_period ? 1 : -1;
      })
      .slice(0, limit);
  }

  getByStationHistory(stationCode: string, limit = 65): DrawResult[] {
    const list = this.results
      .filter((r) => {
        if (r.station_code !== stationCode) return false;
        if (r.region !== 'VIETLOTT') {
          const p = r.prizes_json as XsktPrizes;
          return (p.db?.length || 0) + (p.g8?.length || 0) + (p.g7?.length || 0) > 0;
        }
        return true;
      })
      .sort((a, b) => (a.draw_date < b.draw_date ? 1 : -1));
    return limit > 0 ? list.slice(0, limit) : list;
  }

  getByGameHistory(gameType: GameType, limit = 65): DrawResult[] {
    const list = this.results
      .filter((r) => {
        if (r.game_type !== gameType) return false;
        if (r.region !== 'VIETLOTT') {
          const p = r.prizes_json as XsktPrizes;
          return (p.db?.length || 0) + (p.g8?.length || 0) + (p.g7?.length || 0) > 0;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.draw_date !== b.draw_date) return a.draw_date < b.draw_date ? 1 : -1;
        return a.draw_period < b.draw_period ? 1 : -1;
      });
    return limit > 0 ? list.slice(0, limit) : list;
  }

  queryArchive(filters: {
    region?: LotteryRegion | 'ALL';
    stationCode?: string;
    dateFrom?: string;
    dateTo?: string;
    weekday?: number | 'ALL';
    periodQuery?: string;
  }): DrawResult[] {
    return this.results
      .filter((r) => {
        if (filters.region && filters.region !== 'ALL' && r.region !== filters.region) return false;
        if (filters.stationCode && filters.stationCode !== 'ALL' && r.station_code !== filters.stationCode) return false;
        if (filters.dateFrom && r.draw_date < filters.dateFrom) return false;
        if (filters.dateTo && r.draw_date > filters.dateTo) return false;
        if (filters.weekday !== undefined && filters.weekday !== 'ALL') {
          const wd = new Date(`${r.draw_date}T12:00:00+07:00`).getDay();
          if (wd !== filters.weekday) return false;
        }
        if (filters.periodQuery && filters.periodQuery.trim()) {
          const q = filters.periodQuery.trim().toLowerCase();
          if (
            !r.draw_period.toLowerCase().includes(q) &&
            !r.station_name.toLowerCase().includes(q) &&
            !r.draw_date.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (a.draw_date !== b.draw_date) return a.draw_date < b.draw_date ? 1 : -1;
        return a.published_at < b.published_at ? 1 : -1;
      });
  }

  getLatestJackpots(): { mega645: number; power655J1: number; power655J2: number } {
    const mega = this.getVietlottLatest('MEGA_645', 1)[0];
    const power = this.getVietlottLatest('POWER_655', 1)[0];
    return {
      mega645: this.realJackpots?.mega645 ?? mega?.jackpot1 ?? 36_400_000_000,
      power655J1: this.realJackpots?.power655J1 ?? power?.jackpot1 ?? 118_700_000_000,
      power655J2: this.realJackpots?.power655J2 ?? power?.jackpot2 ?? 6_250_000_000,
    };
  }
}

export const lotteryFeedService = new LotteryFeedRepository();

// ============================================================================
// HÀM TRÍCH XUẤT LÔ TÔ 2 SỐ & ĐẦU-ĐUÔI (0-9)
// ============================================================================

export function extractAllXsktNumbers(prizes: XsktPrizes): string[] {
  return [
    ...(prizes.db || []),
    ...(prizes.g1 || []),
    ...(prizes.g2 || []),
    ...(prizes.g3 || []),
    ...(prizes.g4 || []),
    ...(prizes.g5 || []),
    ...(prizes.g6 || []),
    ...(prizes.g7 || []),
    ...(prizes.g8 || []),
  ].filter(Boolean);
}

export function extractLoto2Digits(prizes: XsktPrizes): string[] {
  return extractAllXsktNumbers(prizes)
    .filter((n) => n.length >= 2)
    .map((n) => n.slice(-2));
}

export function buildHeadTailTable(prizes: XsktPrizes): {
  byHead: Record<string, string[]>;
  byTail: Record<string, string[]>;
} {
  const byHead: Record<string, string[]> = {};
  const byTail: Record<string, string[]> = {};
  for (let i = 0; i <= 9; i++) {
    byHead[String(i)] = [];
    byTail[String(i)] = [];
  }
  const loto = extractLoto2Digits(prizes);
  for (const num of loto) {
    const h = num[0];
    const t = num[1];
    if (byHead[h]) byHead[h].push(num);
    if (byTail[t]) byTail[t].push(num);
  }
  for (let i = 0; i <= 9; i++) {
    byHead[String(i)].sort();
    byTail[String(i)].sort();
  }
  return { byHead, byTail };
}

// ============================================================================
// CÔNG CỤ DÒ VÉ SỐ THÔNG MINH (XSKT 3 MIỀN + VIETLOTT MEGA/POWER/KENO)
// ============================================================================

export function checkSingleTicket(
  draw: DrawResult,
  rawInput: string
): TicketCheckResult {
  const clean = rawInput.trim();
  const matches: TicketCheckResult['matches'] = [];

  if (draw.game_type === 'XSKT_MN' || draw.game_type === 'XSKT_MT') {
    const ticket = clean.replace(/\D/g, '');
    const prizes = draw.prizes_json as XsktPrizes;

    const checkTier = (tierKey: keyof XsktPrizes, valueKey: string) => {
      const list = (prizes[tierKey] as string[] | undefined) || [];
      const cfg = MN_MT_PRIZE_VALUES[valueKey];
      for (const p of list) {
        if (ticket.length >= p.length && ticket.endsWith(p)) {
          const { tax, net } = calculateLotteryTax(cfg.amount);
          matches.push({
            tier: cfg.label,
            matchedNumber: p,
            grossPrize: cfg.amount,
            taxAmount: tax,
            netPrize: net,
          });
        }
      }
    };

    // Đặc biệt
    const dbNum = prizes.db[0] || '';
    if (ticket.length === 6 && dbNum.length === 6) {
      if (ticket === dbNum) {
        const { tax, net } = calculateLotteryTax(MN_MT_PRIZE_VALUES.db.amount);
        matches.push({
          tier: MN_MT_PRIZE_VALUES.db.label,
          matchedNumber: dbNum,
          grossPrize: MN_MT_PRIZE_VALUES.db.amount,
          taxAmount: tax,
          netPrize: net,
        });
      } else if (ticket.slice(1) === dbNum.slice(1)) {
        // Giải phụ ĐB: sai chữ số hàng trăm ngàn, đúng 5 số cuối ĐB
        const { tax, net } = calculateLotteryTax(MN_MT_PRIZE_VALUES.phu_db.amount);
        matches.push({
          tier: MN_MT_PRIZE_VALUES.phu_db.label,
          matchedNumber: dbNum,
          grossPrize: MN_MT_PRIZE_VALUES.phu_db.amount,
          taxAmount: tax,
          netPrize: net,
        });
      } else {
        // Giải khuyến khích: đúng chữ số đầu tiên và chỉ sai 1 chữ số trong 5 số còn lại
        let diff = 0;
        for (let i = 1; i < 6; i++) {
          if (ticket[i] !== dbNum[i]) diff++;
        }
        if (ticket[0] === dbNum[0] && diff === 1) {
          const { tax, net } = calculateLotteryTax(MN_MT_PRIZE_VALUES.khuyen_khich.amount);
          matches.push({
            tier: MN_MT_PRIZE_VALUES.khuyen_khich.label,
            matchedNumber: dbNum,
            grossPrize: MN_MT_PRIZE_VALUES.khuyen_khich.amount,
            taxAmount: tax,
            netPrize: net,
          });
        }
      }
    }

    checkTier('g1', 'g1');
    checkTier('g2', 'g2');
    checkTier('g3', 'g3');
    checkTier('g4', 'g4');
    checkTier('g5', 'g5');
    checkTier('g6', 'g6');
    checkTier('g7', 'g7');
    checkTier('g8', 'g8');
  } else if (draw.game_type === 'XSKT_MB') {
    const ticket = clean.replace(/\D/g, '');
    const prizes = draw.prizes_json as XsktPrizes;

    const checkMbTier = (tierKey: keyof XsktPrizes, valueKey: string) => {
      const list = (prizes[tierKey] as string[] | undefined) || [];
      const cfg = MB_PRIZE_VALUES[valueKey];
      for (const p of list) {
        if (ticket.length >= p.length && ticket.endsWith(p)) {
          const { tax, net } = calculateLotteryTax(cfg.amount);
          matches.push({
            tier: cfg.label,
            matchedNumber: p,
            grossPrize: cfg.amount,
            taxAmount: tax,
            netPrize: net,
          });
        }
      }
    };

    const dbNum = prizes.db[0] || '';
    if (ticket.length >= 5 && ticket.endsWith(dbNum)) {
      const { tax, net } = calculateLotteryTax(MB_PRIZE_VALUES.db.amount);
      matches.push({
        tier: MB_PRIZE_VALUES.db.label,
        matchedNumber: dbNum,
        grossPrize: MB_PRIZE_VALUES.db.amount,
        taxAmount: tax,
        netPrize: net,
      });
    } else if (ticket.length >= 2 && dbNum.length >= 2 && ticket.endsWith(dbNum.slice(-2))) {
      const { tax, net } = calculateLotteryTax(MB_PRIZE_VALUES.khuyen_khich.amount);
      matches.push({
        tier: MB_PRIZE_VALUES.khuyen_khich.label,
        matchedNumber: dbNum.slice(-2),
        grossPrize: MB_PRIZE_VALUES.khuyen_khich.amount,
        taxAmount: tax,
        netPrize: net,
      });
    }

    checkMbTier('g1', 'g1');
    checkMbTier('g2', 'g2');
    checkMbTier('g3', 'g3');
    checkMbTier('g4', 'g4');
    checkMbTier('g5', 'g5');
    checkMbTier('g6', 'g6');
    checkMbTier('g7', 'g7');
  } else if (draw.game_type === 'MEGA_645' || draw.game_type === 'POWER_655') {
    const prizes = draw.prizes_json as VietlottPrizes;
    const userBalls = clean
      .split(/[\s,\-;]+/)
      .map((s) => s.replace(/\D/g, ''))
      .filter(Boolean)
      .map((s) => s.padStart(2, '0'));
    const uniqueUser = Array.from(new Set(userBalls));
    const matchedMain = uniqueUser.filter((b) => prizes.numbers.includes(b));
    const hasSpecial = prizes.specialBall ? uniqueUser.includes(prizes.specialBall) : false;

    let tier = '';
    let gross = 0;

    if (draw.game_type === 'MEGA_645') {
      if (matchedMain.length >= 6) {
        tier = 'Jackpot Mega 6/45 (Trùng 6 số)';
        gross = draw.jackpot1 || 12_000_000_000;
      } else if (matchedMain.length === 5) {
        tier = 'Giải Nhất (Trùng 5 số)';
        gross = 10_000_000;
      } else if (matchedMain.length === 4) {
        tier = 'Giải Nhì (Trùng 4 số)';
        gross = 300_000;
      } else if (matchedMain.length === 3) {
        tier = 'Giải Ba (Trùng 3 số)';
        gross = 30_000;
      }
    } else {
      if (matchedMain.length >= 6) {
        tier = 'Jackpot 1 Power 6/55 (Trùng 6 số)';
        gross = draw.jackpot1 || 30_000_000_000;
      } else if (matchedMain.length === 5 && hasSpecial) {
        tier = 'Jackpot 2 Power 6/55 (Trùng 5 số + Bóng ĐB)';
        gross = draw.jackpot2 || 3_000_000_000;
      } else if (matchedMain.length === 5) {
        tier = 'Giải Nhất (Trùng 5 số)';
        gross = 40_000_000;
      } else if (matchedMain.length === 4) {
        tier = 'Giải Nhì (Trùng 4 số)';
        gross = 500_000;
      } else if (matchedMain.length === 3) {
        tier = 'Giải Ba (Trùng 3 số)';
        gross = 50_000;
      }
    }

    if (gross > 0) {
      const { tax, net } = calculateLotteryTax(gross);
      matches.push({
        tier,
        matchedNumber: [...matchedMain, ...(hasSpecial && prizes.specialBall ? [`+${prizes.specialBall}`] : [])].join(' - '),
        grossPrize: gross,
        taxAmount: tax,
        netPrize: net,
      });
    }
  } else if (draw.game_type === 'KENO') {
    const prizes = draw.prizes_json as VietlottPrizes;
    const userBalls = clean
      .split(/[\s,\-;]+/)
      .map((s) => s.replace(/\D/g, ''))
      .filter(Boolean)
      .map((s) => s.padStart(2, '0'));
    const uniqueUser = Array.from(new Set(userBalls));
    const matched = uniqueUser.filter((b) => prizes.numbers.includes(b));
    if (matched.length >= 3) {
      const kenoPayouts: Record<number, number> = {
        3: 20_000,
        4: 80_000,
        5: 440_000,
        6: 2_500_000,
        7: 15_000_000,
        8: 100_000_000,
        9: 500_000_000,
        10: 2_000_000_000,
      };
      const gross = kenoPayouts[Math.min(matched.length, 10)] || 20_000;
      const { tax, net } = calculateLotteryTax(gross);
      matches.push({
        tier: `Keno trùng ${matched.length}/${uniqueUser.length} số`,
        matchedNumber: matched.join(' - '),
        grossPrize: gross,
        taxAmount: tax,
        netPrize: net,
      });
    }
  } else if (draw.game_type === 'MAX_3D' || draw.game_type === 'MAX_3D_PLUS' || draw.game_type === 'MAX_3D_PRO') {
    const prizes = draw.prizes_json as VietlottPrizes;
    const tri = clean.replace(/\D/g, '').slice(0, 3);
    if (prizes.max3d && tri.length === 3) {
      if (prizes.max3d.db.includes(tri)) {
        matches.push({ tier: 'Giải Đặc Biệt Max 3D', matchedNumber: tri, grossPrize: 1_000_000, taxAmount: 0, netPrize: 1_000_000 });
      } else if (prizes.max3d.g1.includes(tri)) {
        matches.push({ tier: 'Giải Nhất Max 3D', matchedNumber: tri, grossPrize: 350_000, taxAmount: 0, netPrize: 350_000 });
      } else if (prizes.max3d.g2.includes(tri)) {
        matches.push({ tier: 'Giải Nhì Max 3D', matchedNumber: tri, grossPrize: 210_000, taxAmount: 0, netPrize: 210_000 });
      } else if (prizes.max3d.g3.includes(tri)) {
        matches.push({ tier: 'Giải Ba Max 3D', matchedNumber: tri, grossPrize: 100_000, taxAmount: 0, netPrize: 100_000 });
      }
    }
  }

  const totalGross = matches.reduce((s, m) => s + m.grossPrize, 0);
  const totalTax = matches.reduce((s, m) => s + m.taxAmount, 0);
  const totalNet = matches.reduce((s, m) => s + m.netPrize, 0);

  return {
    ticketNumber: clean,
    matched: matches.length > 0,
    matches,
    totalGross,
    totalTax,
    totalNet,
  };
}

// ============================================================================
// XUẤT CSV BẢNG DỮ LIỆU LỊCH SỬ / THỐNG KÊ
// ============================================================================

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================================
// TRẠNG THÁI LỊCH QUAY THỜI GIAN THỰC (MÚI GIỜ UTC+7) & KHÓA GIỜ BÁN VÉ
// ============================================================================

export interface RegionLiveStatus {
  id: 'MN' | 'MT' | 'MB' | 'VIETLOTT';
  label: string;
  drawTime: string;
  state: 'LIVE' | 'UPCOMING' | 'COMPLETED';
  countdownText: string;
  cutoffRemainingSeconds: number;
  isTicketSalesOpen: boolean;
}

export function getLiveScheduleStatuses(nowVn = getVietnamNow()): RegionLiveStatus[] {
  const secOfDay = nowVn.getHours() * 3600 + nowVn.getMinutes() * 60 + nowVn.getSeconds();

  const evaluate = (
    id: 'MN' | 'MT' | 'MB' | 'VIETLOTT',
    label: string,
    drawHour: number,
    drawMin: number,
    durationMin: number,
    cutoffMinBefore: number
  ): RegionLiveStatus => {
    const startSec = drawHour * 3600 + drawMin * 60;
    const endSec = startSec + durationMin * 60;
    const cutoffSec = startSec - cutoffMinBefore * 60;

    const formatHms = (s: number) => {
      const clamped = Math.max(0, s);
      const h = Math.floor(clamped / 3600);
      const m = Math.floor((clamped % 3600) / 60);
      const sec = clamped % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    };

    if (secOfDay >= startSec && secOfDay <= endSec) {
      return {
        id,
        label,
        drawTime: `${String(drawHour).padStart(2, '0')}:${String(drawMin).padStart(2, '0')}`,
        state: 'LIVE',
        countdownText: 'ĐANG QUAY TRỰC TIẾP',
        cutoffRemainingSeconds: 0,
        isTicketSalesOpen: false,
      };
    }

    if (secOfDay < startSec) {
      const rem = startSec - secOfDay;
      const cutoffRem = Math.max(0, cutoffSec - secOfDay);
      return {
        id,
        label,
        drawTime: `${String(drawHour).padStart(2, '0')}:${String(drawMin).padStart(2, '0')}`,
        state: 'UPCOMING',
        countdownText: `Còn ${formatHms(rem)}`,
        cutoffRemainingSeconds: cutoffRem,
        isTicketSalesOpen: secOfDay < cutoffSec,
      };
    }

    return {
      id,
      label,
      drawTime: `${String(drawHour).padStart(2, '0')}:${String(drawMin).padStart(2, '0')}`,
      state: 'COMPLETED',
      countdownText: 'Đã có kết quả',
      cutoffRemainingSeconds: 0,
      isTicketSalesOpen: false,
    };
  };

  return [
    evaluate('MN', 'XSKT Miền Nam', 16, 15, 25, 20),
    evaluate('MT', 'XSKT Miền Trung', 17, 15, 25, 20),
    evaluate('VIETLOTT', 'Vietlott 6/45 & 6/55', 18, 0, 20, 15),
    evaluate('MB', 'XSKT Miền Bắc', 18, 15, 20, 15),
  ];
}

export function isDrawDateSalesOpen(drawDateIso: string, region: LotteryRegion, nowVn = getVietnamNow()): {
  open: boolean;
  remainingLabel: string;
} {
  const todayIso = formatDateISO(nowVn);
  if (drawDateIso > todayIso) {
    return { open: true, remainingLabel: 'Đang mở bán kỳ kế tiếp' };
  }
  if (drawDateIso < todayIso) {
    return { open: false, remainingLabel: 'Đã quá kỳ mở thưởng' };
  }
  const statuses = getLiveScheduleStatuses(nowVn);
  const match = statuses.find((s) => s.id === region);
  if (!match) return { open: true, remainingLabel: 'Đang mở bán' };
  if (match.isTicketSalesOpen) {
    const m = Math.floor(match.cutoffRemainingSeconds / 60);
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const ss = match.cutoffRemainingSeconds % 60;
    return {
      open: true,
      remainingLabel: `Khóa sổ sau ${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`,
    };
  }
  return {
    open: false,
    remainingLabel: 'Đã khóa sổ kỳ hôm nay (chuyển sang mua kỳ kế tiếp)',
  };
}

// ============================================================================
// ÂM THANH THÔNG BÁO KHÓA SỐ (WEB AUDIO API — KHÔNG PHỤ THUỘC FILE NGOÀI)
// ============================================================================

export function playDrawLockChime(isSpecial = false) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSpecial ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isSpecial ? 880 : 620, ctx.currentTime);
    if (isSpecial) {
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (isSpecial ? 0.42 : 0.18));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (isSpecial ? 0.45 : 0.2));
  } catch {
    // ignore audio autoplay restrictions
  }
}
