import {
  runThreeTierTextAi,
  runThreeTierVisionAi,
  type AiAttemptLog,
  type AiProviderName,
  type AiTierNumber,
  type Env,
} from './aiPipeline';

export interface DeepAnalysisRequestPayload {
  domain: string;
  domainLabel: string;
  stationName: string;
  periodsAnalyzed: number;
  focusMode: 'COMPREHENSIVE' | 'ANOMALY_GAN' | 'DISTRIBUTION' | 'BACKTEST_REVIEW';
  customQuestion?: string;
  candidateNumbers?: string;
  statsSnapshot: {
    topHot: { label: string; count: number }[];
    topCold: { label: string; count: number }[];
    topGanOrGap?: { label: string; currentGap: number; maxGap?: number }[];
    evenOddSummary?: string;
    headTailOrHighLowSummary?: string;
    coOccurrencePairs?: { pair: string; count: number }[];
    recentDrawsSample?: { date: string; summary: string }[];
    backtestSummary?: {
      periodsTested: number;
      hitRatePercent: number;
      avgMatchesPerPeriod: number;
    } | null;
  };
}

export interface DeepAnalysisReport {
  generatedAt: string;
  model: string;
  provider?: AiProviderName;
  tier?: AiTierNumber;
  executiveSummary: string;
  statisticalHighlights: {
    title: string;
    metric: string;
    observation: string;
    significance: 'HIGH' | 'MEDIUM' | 'LOW';
  }[];
  anomalyAlerts: string[];
  referenceCombinations: {
    strategyTag: string;
    numbers: string[];
    rationale: string;
  }[];
  riskAndProbabilityNote: string;
  customAnswer: string;
}

export interface VisionOcrRequestPayload {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  prompt?: string;
  expectJson?: boolean;
}

export interface VisionOcrReport {
  generatedAt: string;
  provider: AiProviderName;
  tier: AiTierNumber;
  model: string;
  rawText: string;
  extracted?: Record<string, unknown> | null;
  attempts: AiAttemptLog[];
}

export const ALLOWED_DOMAINS = new Set([
  'XSKT_MB',
  'XSKT_MN',
  'XSKT_MT',
  'MEGA_645',
  'POWER_655',
  'KENO',
]);

export const ALLOWED_FOCUS = new Set([
  'COMPREHENSIVE',
  'ANOMALY_GAN',
  'DISTRIBUTION',
  'BACKTEST_REVIEW',
]);

const DEEP_ANALYSIS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    executiveSummary: {
      type: 'string',
      description: 'Tóm tắt nhận định thống kê chuyên sâu trong 2-4 câu dựa trên mẫu dữ liệu thật được cung cấp.',
    },
    statisticalHighlights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Tiêu đề phát hiện thống kê ngắn gọn.' },
          metric: { type: 'string', description: 'Chỉ số định lượng cụ thể trích từ dữ liệu.' },
          observation: { type: 'string', description: 'Phân tích ý nghĩa thống kê khách quan.' },
          significance: {
            type: 'string',
            enum: ['HIGH', 'MEDIUM', 'LOW'],
            description: 'Mức độ đáng chú ý về mặt phân phối dữ liệu.',
          },
        },
        required: ['title', 'metric', 'observation', 'significance'],
      },
      description: '3 đến 4 phát hiện định lượng quan trọng nhất từ dữ liệu.',
    },
    anomalyAlerts: {
      type: 'array',
      items: { type: 'string' },
      description: '2 đến 4 điểm lệch phân phối hoặc chu kỳ gan đáng chú ý.',
    },
    referenceCombinations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          strategyTag: { type: 'string', description: 'Tên chiến lược toán học.' },
          numbers: {
            type: 'array',
            items: { type: 'string' },
            description: 'Bộ số tham khảo (3 số 2 chữ số cho XSKT, hoặc 6 cặp số cho Mega/Power/Keno).',
          },
          rationale: { type: 'string', description: 'Giải thích ngắn dựa trên số liệu thực tế vừa phân tích.' },
        },
        required: ['strategyTag', 'numbers', 'rationale'],
      },
      description: 'Đúng 3 bộ số tham khảo toán học rút ra từ dữ liệu.',
    },
    riskAndProbabilityNote: {
      type: 'string',
      description: 'Nhắc nhở khoa học về tính độc lập xác suất giữa các kỳ quay.',
    },
    customAnswer: {
      type: 'string',
      description: 'Trả lời trực tiếp câu hỏi riêng hoặc nhận xét dãy số ứng viên người dùng gửi.',
    },
  },
  required: [
    'executiveSummary',
    'statisticalHighlights',
    'anomalyAlerts',
    'referenceCombinations',
    'riskAndProbabilityNote',
    'customAnswer',
  ],
};

const VISION_OCR_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      description: 'Loại tài liệu nhận diện được (VD: XSKT_MN, XSKT_MT, XSKT_MB, VIETLOTT, OTHER).',
    },
    stationName: {
      type: 'string',
      description: 'Tên nhà đài / tỉnh phát hành hoặc sản phẩm Vietlott (nếu có).',
    },
    drawDate: {
      type: 'string',
      description: 'Ngày mở thưởng theo định dạng YYYY-MM-DD (nếu đọc được).',
    },
    ticketNumbers: {
      type: 'array',
      items: { type: 'string' },
      description: 'Danh sách các dãy số vé số / bộ số đọc được từ hình ảnh.',
    },
    rawExtractedText: {
      type: 'string',
      description: 'Toàn bộ văn bản quan trọng đọc được từ hình ảnh.',
    },
    confidenceNote: {
      type: 'string',
      description: 'Nhận xét độ rõ nét của ảnh và các ký tự cần kiểm tra lại.',
    },
  },
  required: ['documentType', 'ticketNumbers', 'rawExtractedText'],
};

const FOCUS_LABELS: Record<DeepAnalysisRequestPayload['focusMode'], string> = {
  COMPREHENSIVE: 'Phân tích toàn diện đa chỉ báo (Tần suất, Chu kỳ Gan, Phân phối, Tương quan)',
  ANOMALY_GAN: 'Truy vết bất thường chu kỳ Gan & điểm hồi quy thống kê',
  DISTRIBUTION: 'Kiểm định cân bằng Chẵn/Lẻ, Đầu/Đuôi, Cao/Thấp và độ lệch phân phối',
  BACKTEST_REVIEW: 'Đánh giá khách quan hiệu suất mô hình Backtest 30 kỳ & độ nhiễu ngẫu nhiên',
};

function normalizeSignificance(val: unknown): 'HIGH' | 'MEDIUM' | 'LOW' {
  const upper = String(val || '').toUpperCase().trim();
  if (upper === 'HIGH' || upper === 'MEDIUM' || upper === 'LOW') return upper;
  return 'MEDIUM';
}

function normalizeHighlights(raw: unknown): DeepAnalysisReport['statisticalHighlights'] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 6)
    .map((item) => ({
      title: String(item.title || 'Chỉ số thống kê'),
      metric: String(item.metric || '—'),
      observation: String(item.observation || ''),
      significance: normalizeSignificance(item.significance),
    }));
}

function normalizeCombinations(raw: unknown): DeepAnalysisReport['referenceCombinations'] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 4)
    .map((item) => ({
      strategyTag: String(item.strategyTag || 'Tổ hợp thống kê'),
      numbers: Array.isArray(item.numbers)
        ? item.numbers.map((n) => String(n).trim()).filter(Boolean).slice(0, 8)
        : [],
      rationale: String(item.rationale || ''),
    }));
}

export async function runWorkerProAiAnalysis(
  env: Env,
  payload: DeepAnalysisRequestPayload
): Promise<{ report: DeepAnalysisReport; attempts: AiAttemptLog[] }> {
  const systemInstruction = `Bạn là Chuyên gia Khoa học Dữ liệu & Thống kê Xác suất của nền tảng XoSoVN Live & Smart (100% tiếng Việt).
Nhiệm vụ của bạn là phân tích định lượng chuyên sâu bảng thống kê kết quả xổ số lịch sử thực tế do hệ thống cung cấp.
Nguyên tắc bắt buộc:
1. Chỉ sử dụng đúng các con số, tần suất, chu kỳ gan, cặp số và kết quả Backtest có trong dữ liệu đầu vào; tuyệt đối không bịa đặt số liệu.
2. Trình bày súc tích, sắc bén, giàu thông tin toán học thống kê (độ lệch, phân vị, hồi quy về trung bình, kiểm định phân phối đều).
3. Đối với referenceCombinations:
   - Nếu là XSKT (XSKT_MB, XSKT_MN, XSKT_MT): mỗi bộ gợi ý đúng 3 số 2 chữ số (VD: ["68", "24", "79"]).
   - Nếu là MEGA_645: mỗi bộ đúng 6 số khác nhau từ 01 đến 45.
   - Nếu là POWER_655: mỗi bộ đúng 6 số khác nhau từ 01 đến 55.
   - Nếu là KENO: mỗi bộ đúng 6 số khác nhau từ 01 đến 80.
4. Nhấn mạnh tính độc lập xác suất giữa các kỳ mở thưởng, mang tính tham khảo thống kê khoa học.
5. Trả về đúng JSON có các khóa: executiveSummary (string), statisticalHighlights (array of {title, metric, observation, significance: HIGH|MEDIUM|LOW}), anomalyAlerts (string[]), referenceCombinations (array of {strategyTag, numbers: string[], rationale}), riskAndProbabilityNote (string), customAnswer (string).`;

  const promptText = `Hãy thực hiện báo cáo phân tích thống kê chuyên sâu cho bộ dữ liệu thật sau:
- Loại hình: ${payload.domainLabel} (${payload.domain})
- Phạm vi nhà đài: ${payload.stationName}
- Số kỳ thực tế phân tích: ${payload.periodsAnalyzed} kỳ
- Chế độ trọng tâm: ${FOCUS_LABELS[payload.focusMode]}
${payload.candidateNumbers ? `- Bộ số người dùng muốn AI đánh giá đối chiếu: ${payload.candidateNumbers}` : ''}
${payload.customQuestion ? `- Câu hỏi chuyên sâu từ thành viên Pro: ${payload.customQuestion}` : ''}

Dữ liệu thống kê thực tế (JSON):
${JSON.stringify(payload.statsSnapshot, null, 2)}`;

  const pipelineRes = await runThreeTierTextAi(env, {
    systemInstruction,
    prompt: promptText,
    expectJson: true,
    jsonSchema: DEEP_ANALYSIS_SCHEMA,
    temperature: 0.3,
    maxTokens: 2048,
  });

  const parsed = (
    pipelineRes.parsedJson && typeof pipelineRes.parsedJson === 'object'
      ? pipelineRes.parsedJson
      : {}
  ) as Record<string, unknown>;

  const report: DeepAnalysisReport = {
    generatedAt: new Date().toISOString(),
    model: pipelineRes.model,
    provider: pipelineRes.provider,
    tier: pipelineRes.tier,
    executiveSummary: String(
      parsed.executiveSummary ||
        'Đã hoàn tất tổng hợp thống kê đa chỉ báo trên tập dữ liệu lịch sử thực tế.'
    ),
    statisticalHighlights: normalizeHighlights(parsed.statisticalHighlights),
    anomalyAlerts: Array.isArray(parsed.anomalyAlerts)
      ? parsed.anomalyAlerts.map((a) => String(a)).filter(Boolean).slice(0, 6)
      : [],
    referenceCombinations: normalizeCombinations(parsed.referenceCombinations),
    riskAndProbabilityNote: String(
      parsed.riskAndProbabilityNote ||
        'Mỗi kỳ mở thưởng là một biến cố xác suất độc lập; kết quả phân tích chỉ phục vụ tham khảo thống kê.'
    ),
    customAnswer: String(parsed.customAnswer || ''),
  };

  return { report, attempts: pipelineRes.attempts };
}

export async function runWorkerVisionOcr(
  env: Env,
  payload: VisionOcrRequestPayload
): Promise<VisionOcrReport> {
  const expectJson = payload.expectJson !== false;
  const systemInstruction = `Bạn là hệ thống OCR & Thị giác máy tính chuyên đọc chính xác chữ số trên tờ vé số Việt Nam (XSKT 3 miền, Vietlott) và bảng kết quả xổ số.
Nguyên tắc:
1. Chỉ trích xuất đúng các chữ số, tên đài, ngày mở thưởng nhìn thấy rõ trên ảnh — tuyệt đối không suy đoán hay bịa thêm số.
2. Nếu là JSON, trả về đúng các khóa: documentType, stationName, drawDate, ticketNumbers (mảng chuỗi các dãy số), rawExtractedText, confidenceNote.`;

  const prompt =
    payload.prompt?.trim() ||
    'Hãy đọc và trích xuất chính xác toàn bộ dãy số vé số, tên nhà đài và ngày mở thưởng (nếu có) trong hình ảnh này.';

  const pipelineRes = await runThreeTierVisionAi(env, {
    systemInstruction,
    prompt,
    imageBase64: payload.imageBase64,
    mimeType: payload.mimeType,
    expectJson,
    jsonSchema: expectJson ? VISION_OCR_SCHEMA : undefined,
    temperature: 0.15,
    maxTokens: 1024,
  });

  const extracted =
    pipelineRes.parsedJson && typeof pipelineRes.parsedJson === 'object'
      ? (pipelineRes.parsedJson as Record<string, unknown>)
      : null;

  return {
    generatedAt: new Date().toISOString(),
    provider: pipelineRes.provider,
    tier: pipelineRes.tier,
    model: pipelineRes.model,
    rawText: pipelineRes.text,
    extracted,
    attempts: pipelineRes.attempts,
  };
}
