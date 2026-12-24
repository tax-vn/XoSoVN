import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  runProAiDeepAnalysis,
  type DeepAnalysisRequestPayload,
} from './server/aiAnalysisService.ts';
import {
  fetchSingleStationRss,
  getRealLotterySync,
  isAllowedStationCode,
} from './server/lotteryApiService.ts';
import { dailyAutoSyncScheduler } from './server/dailyAutoSyncScheduler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));

  // ==========================================================================
  // REAL VIETNAMESE LOTTERY API ROUTES (XSKT 3 MIỀN & VIETLOTT)
  // ==========================================================================

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/lottery/sync', async (req, res) => {
    try {
      const force = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await getRealLotterySync(force);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Không thể kết nối nguồn kết quả xổ số lúc này. Vui lòng thử lại sau.',
      });
    }
  });

  // Trạng thái bộ lập lịch tự động lấy kết quả xổ số hàng ngày (UTC+7)
  app.get('/api/lottery/auto-sync/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      scheduler: dailyAutoSyncScheduler.getStatus(),
    });
  });

  const manualSyncCooldowns = new Map<string, number>();

  app.post('/api/lottery/auto-sync/run', async (req, res) => {
    const callerKey = String(req.ip || req.headers['x-forwarded-for'] || 'local').slice(0, 64);
    const nowMs = Date.now();
    const lastMs = manualSyncCooldowns.get(callerKey) || 0;
    if (nowMs - lastMs < 15_000) {
      res.status(429).json({
        ok: false,
        error: 'Vui lòng chờ 15 giây trước khi kích hoạt đồng bộ thủ công lần tiếp theo.',
        scheduler: dailyAutoSyncScheduler.getStatus(),
      });
      return;
    }
    manualSyncCooldowns.set(callerKey, nowMs);

    const outcome = await dailyAutoSyncScheduler.runCycle('MANUAL');
    res.setHeader('Cache-Control', 'no-store');
    res.status(outcome.ok ? 200 : 502).json({
      ok: outcome.ok,
      log: outcome.log,
      scheduler: dailyAutoSyncScheduler.getStatus(),
    });
  });

  app.get('/api/lottery/station/:code', async (req, res) => {
    const rawCode = String(req.params.code || '').toUpperCase().trim();
    if (!/^[A-Z]{2,5}$/.test(rawCode) || !isAllowedStationCode(rawCode)) {
      res.status(400).json({ ok: false, error: 'Mã đài xổ số không hợp lệ.' });
      return;
    }

    try {
      const results = await fetchSingleStationRss(rawCode);
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({
        ok: results.length > 0,
        station_code: rawCode,
        syncedAt: new Date().toISOString(),
        results,
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'Không thể tải lịch sử đài xổ số lúc này.',
      });
    }
  });

  // ==========================================================================
  // PRO AI DEEP ANALYTICS ROUTE (SERVER-SIDE GEMINI INTERACTIONS API)
  // ==========================================================================

  const ALLOWED_DOMAINS = new Set([
    'XSKT_MB',
    'XSKT_MN',
    'XSKT_MT',
    'MEGA_645',
    'POWER_655',
    'KENO',
  ]);
  const ALLOWED_FOCUS = new Set([
    'COMPREHENSIVE',
    'ANOMALY_GAN',
    'DISTRIBUTION',
    'BACKTEST_REVIEW',
  ]);

  const aiRateBuckets = new Map<string, number[]>();

  app.post('/api/ai/deep-analysis', async (req, res) => {
    const callerKey = String(req.ip || req.headers['x-forwarded-for'] || 'local').slice(0, 64);
    const nowMs = Date.now();
    const recent = (aiRateBuckets.get(callerKey) || []).filter((ts) => nowMs - ts < 60_000);
    if (recent.length >= 12) {
      res.status(429).json({
        ok: false,
        error: 'Bạn gửi yêu cầu phân tích AI quá nhanh. Vui lòng chờ 1 phút rồi thử lại.',
      });
      return;
    }
    recent.push(nowMs);
    aiRateBuckets.set(callerKey, recent);

    const body = req.body as Partial<DeepAnalysisRequestPayload> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Thiếu dữ liệu phân tích đầu vào.' });
      return;
    }

    const domain = String(body.domain || '').trim();
    const focusMode = String(body.focusMode || 'COMPREHENSIVE').trim();

    if (!ALLOWED_DOMAINS.has(domain)) {
      res.status(400).json({ ok: false, error: 'Loại hình dữ liệu không hợp lệ.' });
      return;
    }
    if (!ALLOWED_FOCUS.has(focusMode)) {
      res.status(400).json({ ok: false, error: 'Chế độ phân tích AI không hợp lệ.' });
      return;
    }
    if (!body.statsSnapshot || typeof body.statsSnapshot !== 'object') {
      res.status(400).json({ ok: false, error: 'Thiếu dữ liệu thống kê lịch sử để AI phân tích.' });
      return;
    }

    const sanitizedPayload: DeepAnalysisRequestPayload = {
      domain,
      domainLabel: String(body.domainLabel || domain).slice(0, 80),
      stationName: String(body.stationName || 'Tổng hợp').slice(0, 80),
      periodsAnalyzed: Math.max(1, Math.min(25000, Number(body.periodsAnalyzed) || 30)),
      focusMode: focusMode as DeepAnalysisRequestPayload['focusMode'],
      customQuestion: body.customQuestion ? String(body.customQuestion).trim().slice(0, 300) : undefined,
      candidateNumbers: body.candidateNumbers
        ? String(body.candidateNumbers).trim().slice(0, 120)
        : undefined,
      statsSnapshot: body.statsSnapshot,
    };

    try {
      const report = await runProAiDeepAnalysis(sanitizedPayload);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, report });
    } catch (err) {
      const e = err as Error & { statusCode?: number; status?: number };
      const status = e.statusCode || e.status || 502;
      const msg = e.message || 'Không thể hoàn tất phân tích AI lúc này.';
      const friendlyError =
        msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || status === 403
          ? 'Khóa API Gemini chưa hợp lệ hoặc thiếu quyền truy cập. Vui lòng kiểm tra trong mục Settings > Secrets.'
          : msg.includes('RESOURCE_EXHAUSTED') || status === 429
          ? 'Hệ thống AI đang quá tải hạn mức tạm thời. Vui lòng thử lại sau giây lát.'
          : msg;
      res.status(status >= 400 && status < 600 ? status : 502).json({
        ok: false,
        error: friendlyError,
      });
    }
  });

  // ==========================================================================
  // VITE DEV MIDDLEWARE OR PRODUCTION STATIC ASSETS
  // ==========================================================================

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  app.use('/data', express.static(path.resolve(__dirname, 'public', 'data')));

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XoSoVN Live & Smart server running on http://0.0.0.0:${PORT}`);
    dailyAutoSyncScheduler.start();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
