import { GoogleGenAI } from '@google/genai';

// ==============================================================================
// KIẾN TRÚC AI 3 TẦNG TỰ ĐỘNG CHUYỂN MẠCH (3-TIER AI FALLBACK PIPELINE)
// Tầng 1 (0 VNĐ, không cần API key ngoài): Cloudflare Workers AI (env.AI.run)
// Tầng 2 (0 VNĐ, siêu nhanh, xoay vòng nhiều key): Groq OpenAI-compatible API
// Tầng 3 (Dự phòng cuối, tương thích ngược): Google Gemini API (@google/genai)
// Hỗ trợ trọn vẹn cả Text/JSON lẫn Vision/OCR!
// ==============================================================================

export interface CloudflareAiBinding {
  run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
}

export interface Env {
  // Tầng 1: Cloudflare Workers AI (Binding nội bộ)
  AI?: CloudflareAiBinding;
  CF_AI_TEXT_MODELS?: string; // Tùy chọn ghi đè chuỗi model Text (cách nhau dấu phẩy)
  CF_AI_VISION_MODELS?: string; // Tùy chọn ghi đè chuỗi model Vision (cách nhau dấu phẩy)

  // Tầng 2: Groq API (console.groq.com)
  GROQ_API_KEY?: string; // 1 key đơn
  GROQ_API_KEYS?: string; // Hoặc nhiều key dự phòng (cách nhau dấu phẩy)
  GROQ_TEXT_MODELS?: string; // Tùy chọn ghi đè model Text Groq
  GROQ_VISION_MODELS?: string; // Tùy chọn ghi đè model Vision Groq

  // Tầng 3: Google Gemini API
  GEMINI_API_KEY?: string; // 1 key đơn (giữ tương thích cũ)
  GEMINI_API_KEYS?: string; // Hoặc nhiều key dự phòng (cách nhau dấu phẩy)
  GEMINI_MODELS?: string; // Tùy chọn ghi đè model Gemini

  // CORS & Runtime
  ALLOWED_ORIGIN?: string; // Hỗ trợ CORS khi Frontend chạy trên GitHub Pages (hoặc '*')
  ALLOWED_ORIGINS?: string; // Tương thích ngược cấu hình nhiều domain
  AI_TIMEOUT_MS?: string; // Timeout mỗi request HTTP ngoài (mặc định 18000ms)
  ASSETS?: Fetcher;
}

export type AiProviderName = 'cloudflare-ai' | 'groq' | 'gemini';
export type AiTierNumber = 1 | 2 | 3;

export interface AiAttemptLog {
  tier: AiTierNumber;
  provider: AiProviderName;
  model: string;
  ok: boolean;
  reason?: string;
}

export interface AiPipelineTextRequest {
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
  jsonSchema?: Record<string, unknown>;
  temperature?: number;
  maxTokens?: number;
}

export interface AiPipelineVisionRequest {
  systemInstruction: string;
  prompt: string;
  imageBase64: string; // Base64 thuần (không kèm prefix data:...)
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  expectJson?: boolean;
  jsonSchema?: Record<string, unknown>;
  temperature?: number;
  maxTokens?: number;
}

export interface AiPipelineResult {
  text: string;
  parsedJson?: unknown;
  provider: AiProviderName;
  tier: AiTierNumber;
  model: string;
  attempts: AiAttemptLog[];
}

export interface AiCapabilitiesSummary {
  aiConfigured: boolean;
  tier1CloudflareAi: boolean;
  tier2Groq: boolean;
  tier3Gemini: boolean;
  groqKeyCount: number;
  geminiKeyCount: number;
  activeModels: {
    cfText: string[];
    cfVision: string[];
    groqText: string[];
    groqVision: string[];
    gemini: string[];
  };
}

const DEFAULT_CF_AI_TEXT_MODELS = [
  '@cf/qwen/qwen2.5-72b-instruct',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-3.1-8b-instruct',
];

const DEFAULT_CF_AI_VISION_MODELS = [
  '@cf/meta/llama-3.2-11b-vision-instruct',
  '@cf/llava-hf/llava-1.5-7b-hf',
];

const DEFAULT_GROQ_TEXT_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

const DEFAULT_GROQ_VISION_MODELS = [
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
];

const DEFAULT_GEMINI_MODELS = [
  'gemini-helium',
  'gemini-3.5-flash-lite',
];

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'MY_GROQ_API_KEY',
  'YOUR_API_KEY',
  'REPLACE_ME',
]);

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

function parseCsvList(raw: string | undefined, fallback: string[]): string[] {
  if (!raw || !raw.trim()) return fallback;
  const items = raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? Array.from(new Set(items)) : fallback;
}

function collectApiKeys(single: string | undefined, multi: string | undefined): string[] {
  const combined = [single || '', multi || '']
    .join(',')
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter((k) => k.length >= 8 && !PLACEHOLDER_KEYS.has(k.toUpperCase()));
  return Array.from(new Set(combined));
}

export function resolveAiTimeoutMs(env: Env): number {
  const parsed = Number(env.AI_TIMEOUT_MS);
  if (!Number.isFinite(parsed) || parsed <= 0) return 18_000;
  return Math.max(3_000, Math.min(60_000, Math.round(parsed)));
}

export function getAiPipelineCapabilities(env: Env): AiCapabilitiesSummary {
  const tier1CloudflareAi = Boolean(env.AI && typeof env.AI.run === 'function');
  const groqKeys = collectApiKeys(env.GROQ_API_KEY, env.GROQ_API_KEYS);
  const geminiKeys = collectApiKeys(env.GEMINI_API_KEY, env.GEMINI_API_KEYS);
  const tier2Groq = groqKeys.length > 0;
  const tier3Gemini = geminiKeys.length > 0;

  return {
    aiConfigured: tier1CloudflareAi || tier2Groq || tier3Gemini,
    tier1CloudflareAi,
    tier2Groq,
    tier3Gemini,
    groqKeyCount: groqKeys.length,
    geminiKeyCount: geminiKeys.length,
    activeModels: {
      cfText: parseCsvList(env.CF_AI_TEXT_MODELS, DEFAULT_CF_AI_TEXT_MODELS),
      cfVision: parseCsvList(env.CF_AI_VISION_MODELS, DEFAULT_CF_AI_VISION_MODELS),
      groqText: parseCsvList(env.GROQ_TEXT_MODELS, DEFAULT_GROQ_TEXT_MODELS),
      groqVision: parseCsvList(env.GROQ_VISION_MODELS, DEFAULT_GROQ_VISION_MODELS),
      gemini: parseCsvList(env.GEMINI_MODELS, DEFAULT_GEMINI_MODELS),
    },
  };
}

function sanitizeErrorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'unknown_error');
  // Tuyệt đối không lộ bất kỳ chuỗi khóa bí mật nào trong thông báo lỗi
  return raw
    .replace(/(AIza[0-9A-Za-z\-_]{10,}|gsk_[0-9A-Za-z\-_]{10,}|sk-[0-9A-Za-z\-_]{10,})/g, '[REDACTED]')
    .slice(0, 140);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} quá thời gian chờ (${timeoutMs}ms)`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; ok: boolean; data: Record<string, unknown>; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const rawText = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    return { status: res.status, ok: res.ok, data, rawText };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tách và phân tích JSON an toàn từ văn bản LLM (hỗ trợ cả JSON thuần lẫn bọc ```json ... ```).
 */
export function extractJsonFromAiText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Phản hồi AI trống');

  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue to fenced / substring extraction
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // Continue
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    return JSON.parse(trimmed.slice(firstBracket, lastBracket + 1));
  }

  throw new Error('Phản hồi AI không chứa JSON hợp lệ');
}

function extractCloudflareAiOutput(resp: unknown): string {
  if (typeof resp === 'string') return resp.trim();
  if (!resp || typeof resp !== 'object') return '';

  const obj = resp as Record<string, unknown>;
  if (typeof obj.response === 'string') return obj.response.trim();
  if (obj.response && typeof obj.response === 'object') {
    return JSON.stringify(obj.response);
  }
  if (typeof obj.description === 'string') return obj.description.trim();

  // OpenAI-compatible response shape returned by some newer Workers AI models
  const choices = obj.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const msg = first?.message as Record<string, unknown> | undefined;
    if (typeof msg?.content === 'string') return msg.content.trim();
  }
  return '';
}

function decodeBase64ToBytes(base64: string): number[] {
  const binary = atob(base64);
  const len = binary.length;
  const out = new Array<number>(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function finalizeTextOutput(
  rawText: string,
  expectJson: boolean | undefined
): { text: string; parsedJson?: unknown } {
  const clean = rawText.trim();
  if (!clean) throw new Error('Model trả về chuỗi rỗng');
  if (!expectJson) return { text: clean };
  const parsedJson = extractJsonFromAiText(clean);
  return { text: clean, parsedJson };
}

// ==============================================================================
// TẦNG 1: CLOUDFLARE WORKERS AI (env.AI.run) — 0 VNĐ, KHÔNG CẦN API KEY NGOÀI
// ==============================================================================

async function tryTier1CloudflareText(
  env: Env,
  req: AiPipelineTextRequest,
  timeoutMs: number,
  attempts: AiAttemptLog[]
): Promise<AiPipelineResult | null> {
  if (!env.AI || typeof env.AI.run !== 'function') return null;
  const models = parseCsvList(env.CF_AI_TEXT_MODELS, DEFAULT_CF_AI_TEXT_MODELS);

  const jsonGuardInstruction = req.expectJson
    ? `${req.systemInstruction}\n\nQUAN TRỌNG: Chỉ trả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm lời mở đầu, không bọc markdown).`
    : req.systemInstruction;

  for (const model of models) {
    try {
      const inputs: Record<string, unknown> = {
        messages: [
          { role: 'system', content: jsonGuardInstruction },
          { role: 'user', content: req.prompt },
        ],
        temperature: req.temperature ?? 0.35,
        max_tokens: req.maxTokens ?? 2048,
      };
      if (req.expectJson) {
        inputs.response_format = req.jsonSchema
          ? { type: 'json_schema', json_schema: req.jsonSchema }
          : { type: 'json_object' };
      }

      let rawResp: unknown;
      try {
        rawResp = await withTimeout(env.AI.run(model, inputs), timeoutMs, `WorkersAI(${model})`);
      } catch (firstErr) {
        const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr)).toLowerCase();
        const isHardFailure =
          msg.includes('quá thời gian chờ') ||
          msg.includes('timeout') ||
          msg.includes('quota') ||
          msg.includes('rate limit') ||
          msg.includes('429') ||
          msg.includes('not found');
        // Chỉ thử lại bỏ response_format nếu lỗi liên quan json_schema (tránh lặp vô ích khi timeout/hết hạn mức)
        if (req.expectJson && inputs.response_format && !isHardFailure) {
          delete inputs.response_format;
          rawResp = await withTimeout(env.AI.run(model, inputs), timeoutMs, `WorkersAI(${model})`);
        } else {
          throw firstErr;
        }
      }

      const rawText = extractCloudflareAiOutput(rawResp);
      const { text, parsedJson } = finalizeTextOutput(rawText, req.expectJson);
      attempts.push({ tier: 1, provider: 'cloudflare-ai', model, ok: true });
      return { text, parsedJson, provider: 'cloudflare-ai', tier: 1, model, attempts };
    } catch (err) {
      attempts.push({
        tier: 1,
        provider: 'cloudflare-ai',
        model,
        ok: false,
        reason: sanitizeErrorReason(err),
      });
    }
  }
  return null;
}

async function tryTier1CloudflareVision(
  env: Env,
  req: AiPipelineVisionRequest,
  timeoutMs: number,
  attempts: AiAttemptLog[]
): Promise<AiPipelineResult | null> {
  if (!env.AI || typeof env.AI.run !== 'function') return null;
  const models = parseCsvList(env.CF_AI_VISION_MODELS, DEFAULT_CF_AI_VISION_MODELS);
  const dataUri = `data:${req.mimeType};base64,${req.imageBase64}`;
  const fullPrompt = req.expectJson
    ? `${req.systemInstruction}\n\n${req.prompt}\n\nChỉ trả về DUY NHẤT một đối tượng JSON hợp lệ, không kèm văn bản giải thích.`
    : `${req.systemInstruction}\n\n${req.prompt}`;

  let cachedBytes: number[] | null = null;

  for (const model of models) {
    try {
      const isLlava = model.toLowerCase().includes('llava');
      let inputs: Record<string, unknown>;

      if (isLlava) {
        if (!cachedBytes) cachedBytes = decodeBase64ToBytes(req.imageBase64);
        inputs = {
          image: cachedBytes,
          prompt: fullPrompt,
          max_tokens: req.maxTokens ?? 1024,
        };
      } else {
        inputs = {
          messages: [
            { role: 'system', content: req.systemInstruction },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: req.expectJson
                    ? `${req.prompt}\n\nChỉ trả về DUY NHẤT JSON hợp lệ.`
                    : req.prompt,
                },
                {
                  type: 'image_url',
                  image_url: { url: dataUri },
                },
              ],
            },
          ],
          max_tokens: req.maxTokens ?? 1024,
          temperature: req.temperature ?? 0.2,
        };
      }

      const rawResp = await withTimeout(
        env.AI.run(model, inputs),
        timeoutMs,
        `WorkersAI-Vision(${model})`
      );
      const rawText = extractCloudflareAiOutput(rawResp);
      const { text, parsedJson } = finalizeTextOutput(rawText, req.expectJson);
      attempts.push({ tier: 1, provider: 'cloudflare-ai', model, ok: true });
      return { text, parsedJson, provider: 'cloudflare-ai', tier: 1, model, attempts };
    } catch (err) {
      attempts.push({
        tier: 1,
        provider: 'cloudflare-ai',
        model,
        ok: false,
        reason: sanitizeErrorReason(err),
      });
    }
  }
  return null;
}

// ==============================================================================
// TẦNG 2: GROQ API — 0 VNĐ, TỐC ĐỘ SIÊU NHANH, XOAY VÒNG ĐA KEY
// ==============================================================================

async function tryTier2GroqText(
  env: Env,
  req: AiPipelineTextRequest,
  timeoutMs: number,
  attempts: AiAttemptLog[]
): Promise<AiPipelineResult | null> {
  const keys = collectApiKeys(env.GROQ_API_KEY, env.GROQ_API_KEYS);
  if (keys.length === 0) return null;
  const models = parseCsvList(env.GROQ_TEXT_MODELS, DEFAULT_GROQ_TEXT_MODELS);

  const systemContent = req.expectJson
    ? `${req.systemInstruction}\n\nQUAN TRỌNG: Chỉ trả về DUY NHẤT một đối tượng JSON hợp lệ theo đúng cấu trúc yêu cầu.`
    : req.systemInstruction;

  for (const model of models) {
    for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
      const apiKey = keys[keyIdx];
      try {
        const body: Record<string, unknown> = {
          model,
          messages: [
            { role: 'system', content: systemContent },
            { role: 'user', content: req.prompt },
          ],
          temperature: req.temperature ?? 0.35,
          max_tokens: req.maxTokens ?? 2048,
        };
        if (req.expectJson) {
          body.response_format = { type: 'json_object' };
        }

        const res = await fetchJsonWithTimeout(
          GROQ_ENDPOINT,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(body),
          },
          timeoutMs
        );

        if (!res.ok) {
          const errObj = res.data?.error as Record<string, unknown> | undefined;
          const errMsg = typeof errObj?.message === 'string' ? errObj.message : `HTTP ${res.status}`;
          attempts.push({
            tier: 2,
            provider: 'groq',
            model,
            ok: false,
            reason: sanitizeErrorReason(`Key#${keyIdx + 1}: ${errMsg}`),
          });
          // Nếu lỗi key/rate-limit -> thử key tiếp theo; nếu lỗi 404 model không tồn tại -> sang model kế tiếp
          if (res.status === 404) break;
          continue;
        }

        const choices = res.data?.choices as { message?: { content?: string } }[] | undefined;
        const rawText = choices?.[0]?.message?.content || '';
        const { text, parsedJson } = finalizeTextOutput(rawText, req.expectJson);
        attempts.push({ tier: 2, provider: 'groq', model, ok: true });
        return { text, parsedJson, provider: 'groq', tier: 2, model, attempts };
      } catch (err) {
        attempts.push({
          tier: 2,
          provider: 'groq',
          model,
          ok: false,
          reason: sanitizeErrorReason(`Key#${keyIdx + 1}: ${sanitizeErrorReason(err)}`),
        });
      }
    }
  }
  return null;
}

async function tryTier2GroqVision(
  env: Env,
  req: AiPipelineVisionRequest,
  timeoutMs: number,
  attempts: AiAttemptLog[]
): Promise<AiPipelineResult | null> {
  const keys = collectApiKeys(env.GROQ_API_KEY, env.GROQ_API_KEYS);
  if (keys.length === 0) return null;
  const models = parseCsvList(env.GROQ_VISION_MODELS, DEFAULT_GROQ_VISION_MODELS);
  const dataUri = `data:${req.mimeType};base64,${req.imageBase64}`;

  const promptText = req.expectJson
    ? `${req.prompt}\n\nQUAN TRỌNG: Chỉ trả về DUY NHẤT một đối tượng JSON hợp lệ, không bọc markdown.`
    : req.prompt;

  for (const model of models) {
    for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
      const apiKey = keys[keyIdx];
      try {
        const body: Record<string, unknown> = {
          model,
          messages: [
            { role: 'system', content: req.systemInstruction },
            {
              role: 'user',
              content: [
                { type: 'text', text: promptText },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
          temperature: req.temperature ?? 0.2,
          max_tokens: req.maxTokens ?? 1024,
        };

        const res = await fetchJsonWithTimeout(
          GROQ_ENDPOINT,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(body),
          },
          timeoutMs
        );

        if (!res.ok) {
          const errObj = res.data?.error as Record<string, unknown> | undefined;
          const errMsg = typeof errObj?.message === 'string' ? errObj.message : `HTTP ${res.status}`;
          attempts.push({
            tier: 2,
            provider: 'groq',
            model,
            ok: false,
            reason: sanitizeErrorReason(`Key#${keyIdx + 1}: ${errMsg}`),
          });
          if (res.status === 404) break;
          continue;
        }

        const choices = res.data?.choices as { message?: { content?: string } }[] | undefined;
        const rawText = choices?.[0]?.message?.content || '';
        const { text, parsedJson } = finalizeTextOutput(rawText, req.expectJson);
        attempts.push({ tier: 2, provider: 'groq', model, ok: true });
        return { text, parsedJson, provider: 'groq', tier: 2, model, attempts };
      } catch (err) {
        attempts.push({
          tier: 2,
          provider: 'groq',
          model,
          ok: false,
          reason: sanitizeErrorReason(`Key#${keyIdx + 1}: ${sanitizeErrorReason(err)}`),
        });
      }
    }
  }
  return null;
}

// ==============================================================================
// TẦNG 3: GOOGLE GEMINI API — DỰ PHÒNG CUỐI, XOAY VÒNG ĐA KEY, TƯƠNG THÍCH NGƯỢC
// ==============================================================================

async function tryTier3GeminiText(
  env: Env,
  req: AiPipelineTextRequest,
  timeoutMs: number,
  attempts: AiAttemptLog[]
): Promise<AiPipelineResult | null> {
  const keys = collectApiKeys(env.GEMINI_API_KEY, env.GEMINI_API_KEYS);
  if (keys.length === 0) return null;
  const models = parseCsvList(env.GEMINI_MODELS, DEFAULT_GEMINI_MODELS);

  for (const model of models) {
    for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
      const apiKey = keys[keyIdx];
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const interaction = await withTimeout(
          ai.interactions.create({
            model,
            input: req.prompt,
            system_instruction: req.systemInstruction,
            ...(req.expectJson && req.jsonSchema
              ? {
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: req.jsonSchema,
                  },
                }
              : req.expectJson
              ? {
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                  },
                }
              : {}),
            store: false,
          }),
          timeoutMs,
          `Gemini(${model})`
        );

        const rawText = interaction.output_text?.trim() || '';
        const { text, parsedJson } = finalizeTextOutput(rawText, req.expectJson);
        attempts.push({ tier: 3, provider: 'gemini', model, ok: true });
        return { text, parsedJson, provider: 'gemini', tier: 3, model, attempts };
      } catch (err) {
        attempts.push({
          tier: 3,
          provider: 'gemini',
          model,
          ok: false,
          reason: sanitizeErrorReason(`Key#${keyIdx + 1}: ${sanitizeErrorReason(err)}`),
        });
      }
    }
  }
  return null;
}

async function tryTier3GeminiVision(
  env: Env,
  req: AiPipelineVisionRequest,
  timeoutMs: number,
  attempts: AiAttemptLog[]
): Promise<AiPipelineResult | null> {
  const keys = collectApiKeys(env.GEMINI_API_KEY, env.GEMINI_API_KEYS);
  if (keys.length === 0) return null;
  const models = parseCsvList(env.GEMINI_MODELS, DEFAULT_GEMINI_MODELS);

  for (const model of models) {
    for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
      const apiKey = keys[keyIdx];
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const interaction = await withTimeout(
          ai.interactions.create({
            model,
            input: [
              { type: 'text', text: req.prompt },
              {
                type: 'image',
                data: req.imageBase64,
                mime_type: req.mimeType,
              },
            ],
            system_instruction: req.systemInstruction,
            ...(req.expectJson && req.jsonSchema
              ? {
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                    schema: req.jsonSchema,
                  },
                }
              : req.expectJson
              ? {
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                  },
                }
              : {}),
            store: false,
          }),
          timeoutMs,
          `Gemini-Vision(${model})`
        );

        const rawText = interaction.output_text?.trim() || '';
        const { text, parsedJson } = finalizeTextOutput(rawText, req.expectJson);
        attempts.push({ tier: 3, provider: 'gemini', model, ok: true });
        return { text, parsedJson, provider: 'gemini', tier: 3, model, attempts };
      } catch (err) {
        attempts.push({
          tier: 3,
          provider: 'gemini',
          model,
          ok: false,
          reason: sanitizeErrorReason(`Key#${keyIdx + 1}: ${sanitizeErrorReason(err)}`),
        });
      }
    }
  }
  return null;
}

// ==============================================================================
// ĐIỂM VÀO CHÍNH CỦA PIPELINE 3 TẦNG (TEXT/JSON & VISION/OCR)
// ==============================================================================

export async function runThreeTierTextAi(
  env: Env,
  req: AiPipelineTextRequest
): Promise<AiPipelineResult> {
  const caps = getAiPipelineCapabilities(env);
  if (!caps.aiConfigured) {
    const err = new Error(
      'Chưa có tầng AI nào khả dụng trên Cloudflare Worker. Hãy bật Binding [ai] (Tầng 1 miễn phí) hoặc cấu hình GROQ_API_KEY (Tầng 2) / GEMINI_API_KEY (Tầng 3).'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const timeoutMs = resolveAiTimeoutMs(env);
  const attempts: AiAttemptLog[] = [];

  // Tầng 1: Cloudflare Workers AI
  const t1 = await tryTier1CloudflareText(env, req, timeoutMs, attempts);
  if (t1) return t1;

  // Tầng 2: Groq API
  const t2 = await tryTier2GroqText(env, req, timeoutMs, attempts);
  if (t2) return t2;

  // Tầng 3: Google Gemini API
  const t3 = await tryTier3GeminiText(env, req, timeoutMs, attempts);
  if (t3) return t3;

  const summary = attempts
    .map((a) => `T${a.tier}(${a.provider}:${a.model}): ${a.reason || 'failed'}`)
    .slice(-4)
    .join(' | ');
  const err = new Error(
    `Cả 3 tầng AI tạm thời không phản hồi. Chi tiết: ${summary || 'Không có tầng khả dụng'}`
  ) as Error & { statusCode?: number };
  err.statusCode = 502;
  throw err;
}

export async function runThreeTierVisionAi(
  env: Env,
  req: AiPipelineVisionRequest
): Promise<AiPipelineResult> {
  const caps = getAiPipelineCapabilities(env);
  if (!caps.aiConfigured) {
    const err = new Error(
      'Chưa có tầng AI Vision/OCR nào khả dụng trên Cloudflare Worker. Hãy bật Binding [ai] (Tầng 1 miễn phí) hoặc cấu hình GROQ_API_KEY (Tầng 2) / GEMINI_API_KEY (Tầng 3).'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const timeoutMs = resolveAiTimeoutMs(env);
  const attempts: AiAttemptLog[] = [];

  // Tầng 1: Cloudflare Workers AI Vision
  const t1 = await tryTier1CloudflareVision(env, req, timeoutMs, attempts);
  if (t1) return t1;

  // Tầng 2: Groq Vision API
  const t2 = await tryTier2GroqVision(env, req, timeoutMs, attempts);
  if (t2) return t2;

  // Tầng 3: Google Gemini Vision API
  const t3 = await tryTier3GeminiVision(env, req, timeoutMs, attempts);
  if (t3) return t3;

  const summary = attempts
    .map((a) => `T${a.tier}(${a.provider}:${a.model}): ${a.reason || 'failed'}`)
    .slice(-4)
    .join(' | ');
  const err = new Error(
    `Cả 3 tầng AI Vision/OCR tạm thời không phản hồi. Chi tiết: ${summary || 'Không có tầng khả dụng'}`
  ) as Error & { statusCode?: number };
  err.statusCode = 502;
  throw err;
}
