import {
  ALLOWED_DOMAINS,
  ALLOWED_FOCUS,
  runWorkerProAiAnalysis,
  runWorkerVisionOcr,
  type DeepAnalysisRequestPayload,
} from './aiHandler';
import {
  getAiPipelineCapabilities,
  resolveAiTimeoutMs,
  type Env,
} from './aiPipeline';
import {
  buildWorkerAutoSyncStatus,
  fetchRealLotteryPayload,
  fetchSingleStationRss,
  isAllowedStationCode,
  isVietnamLiveDrawWindow,
  type RealLotterySyncPayload,
  type WorkerSyncRunLog,
} from './lotterySync';

export type { Env };

const DEFAULT_ALLOWED_ORIGINS = [
  'https://xoso.dulieu.top',
  'https://xosovn-live-worker.ngotran-tuvan.workers.dev',
  'https://tax-vn.github.io',
  'http://localhost:3000',
  'http://localhost:5173',
];

const EDGE_SYNC_CACHE_KEY = 'https://xosovn-edge-cache.internal/api/lottery/sync';
const MAX_AI_BODY_BYTES = 100_000;
const MAX_VISION_BODY_BYTES = 6_000_000;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// In-isolate state for rate limiting & sync status reporting
const aiRateBuckets = new Map<string, number[]>();
const manualSyncCooldowns = new Map<string, number>();
let lastKnownPayload: RealLotterySyncPayload | null = null;
let lastRunAt: string | null = null;
let totalRuns = 0;
const recentLogs: WorkerSyncRunLog[] = [];

function parseAllowedOrigins(env: Env): { allowAll: boolean; list: Set<string> } {
  const combinedRaw = [env.ALLOWED_ORIGIN || '', env.ALLOWED_ORIGINS || ''].join(',');
  const tokens = combinedRaw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (tokens.includes('*')) {
    return { allowAll: true, list: new Set(DEFAULT_ALLOWED_ORIGINS) };
  }
  const merged = tokens.length > 0 ? [...DEFAULT_ALLOWED_ORIGINS, ...tokens] : DEFAULT_ALLOWED_ORIGINS;
  return { allowAll: false, list: new Set(merged) };
}

function isOriginAllowed(origin: string | null, requestUrl: URL, env: Env): boolean {
  if (!origin) return true; // Same-origin or direct server/curl check
  const clean = origin.trim().replace(/\/+$/, '');
  if (clean === requestUrl.origin) return true; // Always allow same-origin custom domain
  const { allowAll, list } = parseAllowedOrigins(env);
  if (allowAll) return true;
  if (list.has(clean)) return true;
  // Allow AI Studio Cloud Run preview origins safely
  if (/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(clean)) return true;
  return false;
}

function buildCorsHeaders(request: Request, env: Env): HeadersInit {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  const { allowAll } = parseAllowedOrigins(env);
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
  if (origin && isOriginAllowed(origin, url, env)) {
    headers['Access-Control-Allow-Origin'] = allowAll ? '*' : origin;
  } else if (!origin && allowAll) {
    headers['Access-Control-Allow-Origin'] = '*';
  }
  return headers;
}

function jsonResponse(
  body: unknown,
  status: number,
  request: Request,
  env: Env,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  ).slice(0, 64);
}

function recordSyncLog(
  trigger: 'STARTUP' | 'SCHEDULED' | 'MANUAL',
  payload: RealLotterySyncPayload | null,
  durationMs: number,
  error?: string
): WorkerSyncRunLog {
  const log: WorkerSyncRunLog = {
    id: `wlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    trigger,
    ok: Boolean(payload?.ok),
    total: payload?.stats.total || 0,
    mb: payload?.stats.mb || 0,
    mn: payload?.stats.mn || 0,
    mt: payload?.stats.mt || 0,
    vietlott: payload?.stats.vietlott || 0,
    durationMs,
    ...(error ? { error } : {}),
  };
  totalRuns += 1;
  lastRunAt = log.at;
  recentLogs.unshift(log);
  if (recentLogs.length > 20) recentLogs.length = 20;
  return log;
}

async function fetchAndCacheLotterySync(
  trigger: 'STARTUP' | 'SCHEDULED' | 'MANUAL',
  ctx?: ExecutionContext
): Promise<{ payload: RealLotterySyncPayload; log: WorkerSyncRunLog }> {
  const started = Date.now();
  const payload = await fetchRealLotteryPayload();
  const durationMs = Date.now() - started;

  if (payload.ok) {
    lastKnownPayload = payload;
    const { ttlSeconds } = isVietnamLiveDrawWindow();
    const cache = caches.default;
    const cacheResp = new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': `public, max-age=${ttlSeconds}`,
      },
    });
    const putPromise = cache.put(new Request(EDGE_SYNC_CACHE_KEY), cacheResp);
    if (ctx) ctx.waitUntil(putPromise);
    else await putPromise;
  }

  const log = recordSyncLog(
    trigger,
    payload,
    durationMs,
    payload.ok ? undefined : 'Không nhận được dữ liệu từ nguồn kết quả.'
  );
  return { payload, log };
}

async function getEdgeCachedPayload(): Promise<RealLotterySyncPayload | null> {
  try {
    const matched = await caches.default.match(new Request(EDGE_SYNC_CACHE_KEY));
    if (!matched) return null;
    const parsed = (await matched.json()) as RealLotterySyncPayload;
    if (parsed && parsed.ok && Array.isArray(parsed.results) && parsed.results.length > 0) {
      lastKnownPayload = parsed;
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const origin = request.headers.get('Origin');

    // Non-API routes -> serve the built React SPA static assets on xoso.dulieu.top
    if (!pathname.startsWith('/api/')) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return jsonResponse(
        {
          ok: true,
          runtime: 'cloudflare-worker',
          message: 'XoSoVN Live Worker API is running.',
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // Handle CORS preflight cleanly
    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed(origin, url, env)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(request, env),
      });
    }

    // Strict Origin check on state-changing/AI POST endpoints
    if (request.method === 'POST' && origin && !isOriginAllowed(origin, url, env)) {
      return jsonResponse(
        { ok: false, error: 'Nguồn truy cập không nằm trong danh sách được phép.' },
        403,
        request,
        env
      );
    }

    // 1. Health Check (báo cáo trạng thái sẵn sàng AI 3 tầng, không lộ khóa bí mật)
    if (request.method === 'GET' && pathname === '/api/health') {
      const liveWin = isVietnamLiveDrawWindow();
      const aiCaps = getAiPipelineCapabilities(env);
      return jsonResponse(
        {
          ok: true,
          runtime: 'cloudflare-worker',
          aiConfigured: aiCaps.aiConfigured,
          aiTiers: {
            tier1CloudflareAi: aiCaps.tier1CloudflareAi,
            tier2Groq: aiCaps.tier2Groq,
            tier3Gemini: aiCaps.tier3Gemini,
            groqKeyCount: aiCaps.groqKeyCount,
            geminiKeyCount: aiCaps.geminiKeyCount,
          },
          aiTimeoutMs: resolveAiTimeoutMs(env),
          inLiveWindow: liveWin.inLive,
          cacheTtlSeconds: liveWin.ttlSeconds,
          timestamp: new Date().toISOString(),
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 2. Real-time Lottery Sync (Edge Cached: 30s during live draws, 180s off-peak)
    if (request.method === 'GET' && pathname === '/api/lottery/sync') {
      const force = url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
      const clientIp = getClientIp(request);

      if (!force) {
        const cached = await getEdgeCachedPayload();
        if (cached) {
          return jsonResponse(
            { ...cached, cached: true },
            200,
            request,
            env,
            { 'Cache-Control': 'no-store' }
          );
        }
      } else {
        const nowMs = Date.now();
        const lastForceMs = manualSyncCooldowns.get(clientIp) || 0;
        if (nowMs - lastForceMs < 10_000) {
          const cached = await getEdgeCachedPayload();
          if (cached) {
            return jsonResponse(
              { ...cached, cached: true },
              200,
              request,
              env,
              { 'Cache-Control': 'no-store' }
            );
          }
        }
        manualSyncCooldowns.set(clientIp, nowMs);
      }

      try {
        const { payload } = await fetchAndCacheLotterySync(force ? 'MANUAL' : 'SCHEDULED', ctx);
        return jsonResponse(
          payload,
          payload.ok ? 200 : 502,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      } catch {
        return jsonResponse(
          {
            ok: false,
            error: 'Không thể kết nối nguồn kết quả xổ số lúc này. Vui lòng thử lại sau.',
          },
          502,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

    // 3. Single Station History RSS (allowlisted station codes only)
    const stationMatch = pathname.match(/^\/api\/lottery\/station\/([A-Za-z]{2,5})$/);
    if (request.method === 'GET' && stationMatch) {
      const rawCode = stationMatch[1].toUpperCase().trim();
      if (!isAllowedStationCode(rawCode)) {
        return jsonResponse({ ok: false, error: 'Mã đài xổ số không hợp lệ.' }, 400, request, env);
      }
      try {
        const results = await fetchSingleStationRss(rawCode);
        return jsonResponse(
          {
            ok: results.length > 0,
            station_code: rawCode,
            syncedAt: new Date().toISOString(),
            results,
          },
          200,
          request,
          env,
          { 'Cache-Control': 'public, max-age=120' }
        );
      } catch {
        return jsonResponse(
          { ok: false, error: 'Không thể tải lịch sử đài xổ số lúc này.' },
          502,
          request,
          env
        );
      }
    }

    // 4. Auto-Sync Status for AutoSyncStatusModal
    if (request.method === 'GET' && pathname === '/api/lottery/auto-sync/status') {
      const payload = lastKnownPayload || (await getEdgeCachedPayload());
      return jsonResponse(
        {
          ok: true,
          scheduler: buildWorkerAutoSyncStatus(payload, lastRunAt, totalRuns, recentLogs),
        },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 5. Manual Auto-Sync Trigger (Rate-limited: 1 req / 15s per IP)
    if (request.method === 'POST' && pathname === '/api/lottery/auto-sync/run') {
      const clientIp = getClientIp(request);
      const nowMs = Date.now();
      const lastMs = manualSyncCooldowns.get(clientIp) || 0;
      if (nowMs - lastMs < 15_000) {
        const payload = lastKnownPayload || (await getEdgeCachedPayload());
        return jsonResponse(
          {
            ok: false,
            error: 'Vui lòng chờ 15 giây trước khi kích hoạt đồng bộ thủ công lần tiếp theo.',
            scheduler: buildWorkerAutoSyncStatus(payload, lastRunAt, totalRuns, recentLogs),
          },
          429,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }
      manualSyncCooldowns.set(clientIp, nowMs);

      const { payload, log } = await fetchAndCacheLotterySync('MANUAL', ctx);
      return jsonResponse(
        {
          ok: payload.ok,
          log,
          scheduler: buildWorkerAutoSyncStatus(payload, lastRunAt, totalRuns, recentLogs),
        },
        payload.ok ? 200 : 502,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 6. Pro AI Deep Analysis (Server-side Gemini via Cloudflare Worker Secret)
    if (request.method === 'POST' && pathname === '/api/ai/deep-analysis') {
      const clientIp = getClientIp(request);
      const nowMs = Date.now();
      const recent = (aiRateBuckets.get(clientIp) || []).filter((ts) => nowMs - ts < 60_000);
      if (recent.length >= 12) {
        return jsonResponse(
          {
            ok: false,
            error: 'Bạn gửi yêu cầu phân tích AI quá nhanh. Vui lòng chờ 1 phút rồi thử lại.',
          },
          429,
          request,
          env
        );
      }
      recent.push(nowMs);
      aiRateBuckets.set(clientIp, recent);

      const contentLength = Number(request.headers.get('Content-Length') || 0);
      if (contentLength > MAX_AI_BODY_BYTES) {
        return jsonResponse(
          { ok: false, error: 'Dữ liệu gửi lên vượt quá giới hạn cho phép.' },
          413,
          request,
          env
        );
      }

      let rawBodyText = '';
      try {
        rawBodyText = await request.text();
        if (rawBodyText.length > MAX_AI_BODY_BYTES) {
          return jsonResponse(
            { ok: false, error: 'Dữ liệu gửi lên vượt quá giới hạn cho phép.' },
            413,
            request,
            env
          );
        }
      } catch {
        return jsonResponse({ ok: false, error: 'Không thể đọc dữ liệu yêu cầu.' }, 400, request, env);
      }

      let body: Partial<DeepAnalysisRequestPayload> | null = null;
      try {
        body = JSON.parse(rawBodyText) as Partial<DeepAnalysisRequestPayload>;
      } catch {
        return jsonResponse({ ok: false, error: 'Định dạng JSON không hợp lệ.' }, 400, request, env);
      }

      if (!body || typeof body !== 'object') {
        return jsonResponse({ ok: false, error: 'Thiếu dữ liệu phân tích đầu vào.' }, 400, request, env);
      }

      const domain = String(body.domain || '').trim();
      const focusMode = String(body.focusMode || 'COMPREHENSIVE').trim();

      if (!ALLOWED_DOMAINS.has(domain)) {
        return jsonResponse({ ok: false, error: 'Loại hình dữ liệu không hợp lệ.' }, 400, request, env);
      }
      if (!ALLOWED_FOCUS.has(focusMode)) {
        return jsonResponse({ ok: false, error: 'Chế độ phân tích AI không hợp lệ.' }, 400, request, env);
      }
      if (!body.statsSnapshot || typeof body.statsSnapshot !== 'object') {
        return jsonResponse(
          { ok: false, error: 'Thiếu dữ liệu thống kê lịch sử để AI phân tích.' },
          400,
          request,
          env
        );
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
        const { report, attempts } = await runWorkerProAiAnalysis(env, sanitizedPayload);
        return jsonResponse(
          {
            ok: true,
            report,
            meta: {
              tier: report.tier,
              provider: report.provider,
              model: report.model,
              attemptsCount: attempts.length,
            },
          },
          200,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      } catch (err) {
        const e = err as Error & { statusCode?: number; status?: number };
        const status = e.statusCode || e.status || 502;
        const msg = e.message || 'Không thể hoàn tất phân tích AI lúc này.';
        const friendlyError =
          msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || status === 403
            ? 'Khóa API AI dự phòng trên Cloudflare Worker chưa hợp lệ hoặc thiếu quyền truy cập.'
            : msg.includes('RESOURCE_EXHAUSTED') || status === 429
            ? 'Hệ thống AI đang quá tải hạn mức tạm thời. Vui lòng thử lại sau giây lát.'
            : msg;
        return jsonResponse(
          { ok: false, error: friendlyError },
          status >= 400 && status < 600 ? status : 502,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

    // 7. Vision / OCR 3-Tier Fallback Pipeline (Cloudflare Workers AI Vision -> Groq Vision -> Gemini Vision)
    if (request.method === 'POST' && pathname === '/api/ai/vision-ocr') {
      const clientIp = getClientIp(request);
      const nowMs = Date.now();
      const recent = (aiRateBuckets.get(clientIp) || []).filter((ts) => nowMs - ts < 60_000);
      if (recent.length >= 12) {
        return jsonResponse(
          {
            ok: false,
            error: 'Bạn gửi yêu cầu đọc ảnh AI quá nhanh. Vui lòng chờ 1 phút rồi thử lại.',
          },
          429,
          request,
          env
        );
      }
      recent.push(nowMs);
      aiRateBuckets.set(clientIp, recent);

      const contentLength = Number(request.headers.get('Content-Length') || 0);
      if (contentLength > MAX_VISION_BODY_BYTES) {
        return jsonResponse(
          { ok: false, error: 'Ảnh tải lên vượt quá giới hạn 4MB.' },
          413,
          request,
          env
        );
      }

      let rawBodyText = '';
      try {
        rawBodyText = await request.text();
        if (rawBodyText.length > MAX_VISION_BODY_BYTES) {
          return jsonResponse(
            { ok: false, error: 'Ảnh tải lên vượt quá giới hạn 4MB.' },
            413,
            request,
            env
          );
        }
      } catch {
        return jsonResponse({ ok: false, error: 'Không thể đọc dữ liệu ảnh gửi lên.' }, 400, request, env);
      }

      let body: {
        imageBase64?: string;
        imageDataUrl?: string;
        mimeType?: string;
        prompt?: string;
        expectJson?: boolean;
      } | null = null;
      try {
        body = JSON.parse(rawBodyText);
      } catch {
        return jsonResponse({ ok: false, error: 'Định dạng JSON không hợp lệ.' }, 400, request, env);
      }

      const rawImg = String(body?.imageBase64 || body?.imageDataUrl || '').trim();
      if (!rawImg) {
        return jsonResponse({ ok: false, error: 'Thiếu dữ liệu ảnh (imageBase64).' }, 400, request, env);
      }

      let mimeType = String(body?.mimeType || 'image/jpeg').toLowerCase().trim();
      let cleanBase64 = rawImg;
      const dataUrlMatch = rawImg.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1].toLowerCase();
        cleanBase64 = dataUrlMatch[2];
      }
      cleanBase64 = cleanBase64.replace(/\s+/g, '');

      if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return jsonResponse(
          { ok: false, error: 'Chỉ hỗ trợ định dạng ảnh JPEG, PNG hoặc WEBP.' },
          400,
          request,
          env
        );
      }
      if (!/^[A-Za-z0-9+/]+=*$/.test(cleanBase64) || cleanBase64.length < 32) {
        return jsonResponse({ ok: false, error: 'Chuỗi ảnh Base64 không hợp lệ.' }, 400, request, env);
      }

      try {
        const result = await runWorkerVisionOcr(env, {
          imageBase64: cleanBase64,
          mimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
          prompt: body?.prompt ? String(body.prompt).trim().slice(0, 500) : undefined,
          expectJson: body?.expectJson !== false,
        });
        return jsonResponse({ ok: true, result }, 200, request, env, { 'Cache-Control': 'no-store' });
      } catch (err) {
        const e = err as Error & { statusCode?: number; status?: number };
        const status = e.statusCode || e.status || 502;
        return jsonResponse(
          { ok: false, error: e.message || 'Không thể nhận diện hình ảnh lúc này.' },
          status >= 400 && status < 600 ? status : 502,
          request,
          env,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

    return jsonResponse({ ok: false, error: 'Không tìm thấy endpoint yêu cầu.' }, 404, request, env);
  },

  // Cloudflare Cron Trigger: Tự động làm nóng Edge Cache mỗi 2 phút trong giờ quay thưởng (16:00–18:59 VN)
  async scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      fetchAndCacheLotterySync('SCHEDULED', ctx).catch(() => {
        // Ignore transient upstream errors; next cron tick retries in 2 minutes
      })
    );
  },
};
