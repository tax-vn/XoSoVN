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

interface DomainNumberRules {
  min: number;
  max: number;
  pickCount: number;
  sortAsc: boolean;
}

function getDomainNumberRules(domain: string): DomainNumberRules {
  switch (domain) {
    case 'MEGA_645':
      return { min: 1, max: 45, pickCount: 6, sortAsc: true };
    case 'POWER_655':
      return { min: 1, max: 55, pickCount: 6, sortAsc: true };
    case 'KENO':
      return { min: 1, max: 80, pickCount: 6, sortAsc: true };
    default:
      // XSKT_MB, XSKT_MN, XSKT_MT: lô 2 chữ số 00-99
      return { min: 0, max: 99, pickCount: 3, sortAsc: false };
  }
}

function parseValidDomainToken(raw: unknown, rules: DomainNumberRules): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const parsed = Number.parseInt(digits.slice(-2), 10);
  if (!Number.isFinite(parsed) || parsed < rules.min || parsed > rules.max) return null;
  return String(parsed).padStart(2, '0');
}

function collectSnapshotCandidatePools(
  snapshot: DeepAnalysisRequestPayload['statsSnapshot'],
  rules: DomainNumberRules
): { hot: string[]; gan: string[]; cold: string[]; all: string[] } {
  const extract = (items: { label: string }[] | undefined): string[] => {
    if (!Array.isArray(items)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of items) {
      const token = parseValidDomainToken(item?.label, rules);
      if (token && !seen.has(token)) {
        seen.add(token);
        out.push(token);
      }
    }
    return out;
  };

  const hot = extract(snapshot.topHot);
  const gan = extract(snapshot.topGanOrGap);
  const cold = extract(snapshot.topCold);
  const all = Array.from(new Set([...hot, ...gan, ...cold]));
  return { hot, gan, cold, all };
}

function completeCombinationNumbers(
  rawNumbers: unknown,
  fallbackPool: string[],
  rules: DomainNumberRules,
  offsetSeed: number
): string[] {
  const picked: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(rawNumbers)) {
    for (const item of rawNumbers) {
      const token = parseValidDomainToken(item, rules);
      if (token && !seen.has(token)) {
        seen.add(token);
        picked.push(token);
        if (picked.length >= rules.pickCount) break;
      }
    }
  }

  // Bổ sung từ dữ liệu thống kê thật nếu model trả thiếu số hoặc số ngoài dải hợp lệ
  if (picked.length < rules.pickCount && fallbackPool.length > 0) {
    const start = offsetSeed % fallbackPool.length;
    for (let i = 0; i < fallbackPool.length && picked.length < rules.pickCount; i++) {
      const candidate = fallbackPool[(start + i) % fallbackPool.length];
      if (!seen.has(candidate)) {
        seen.add(candidate);
        picked.push(candidate);
      }
    }
  }

  // Dự phòng cuối cùng giữ dải cân bằng đều nếu snapshot đầu vào rất ngắn
  if (picked.length < rules.pickCount) {
    const span = rules.max - rules.min + 1;
    const step = Math.max(1, Math.floor(span / (rules.pickCount + 1)));
    for (let k = 0; k < span && picked.length < rules.pickCount; k++) {
      const val = rules.min + ((offsetSeed * 7 + k * step) % span);
      const token = String(val).padStart(2, '0');
      if (!seen.has(token)) {
        seen.add(token);
        picked.push(token);
      }
    }
  }

  return rules.sortAsc ? picked.sort((a, b) => Number(a) - Number(b)) : picked;
}

function normalizeCombinations(
  raw: unknown,
  payload: DeepAnalysisRequestPayload
): DeepAnalysisReport['referenceCombinations'] {
  const rules = getDomainNumberRules(payload.domain);
  const pools = collectSnapshotCandidatePools(payload.statsSnapshot, rules);

  const defaultStrategies: { tag: string; pool: string[]; rationale: string }[] = [
    {
      tag: 'Cân bằng Tần suất Nóng & Chẵn/Lẻ',
      pool: [...pools.hot, ...pools.all],
      rationale: 'Kết hợp nhóm số có tần suất xuất hiện dẫn đầu chuỗi lịch sử với phân bổ chẵn/lẻ hài hòa.',
    },
    {
      tag: 'Hồi quy Chu kỳ Gan (Mean Reversion)',
      pool: [...pools.gan, ...pools.cold, ...pools.all],
      rationale: 'Ưu tiên nhóm số có chu kỳ gan cao đang tiệm cận ngưỡng phân tán trung bình dài hạn.',
    },
    {
      tag: 'Đa dạng Đầu–Đuôi & Phân tầng Dải số',
      pool: [...pools.hot.slice(1), ...pools.gan.slice(1), ...pools.cold, ...pools.all],
      rationale: 'Phân trải đều các cụm đầu/đuôi nhằm hạn chế dồn cụm vào một dải số duy nhất.',
    },
  ];

  const validItems = Array.isArray(raw)
    ? raw
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 3)
    : [];

  const usedSignatures = new Set<string>();
  const pickDistinct = (rawNumbers: unknown, pool: string[], baseSeed: number): string[] => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = completeCombinationNumbers(
        attempt === 0 ? rawNumbers : [],
        pool,
        rules,
        baseSeed + attempt * 5
      );
      const sig = candidate.join('-');
      if (!usedSignatures.has(sig)) {
        usedSignatures.add(sig);
        return candidate;
      }
    }
    const last = completeCombinationNumbers(rawNumbers, pool, rules, baseSeed + 61);
    usedSignatures.add(last.join('-'));
    return last;
  };

  const results: DeepAnalysisReport['referenceCombinations'] = validItems.map((item, idx) => {
    const fallback = defaultStrategies[idx % defaultStrategies.length];
    return {
      strategyTag: String(item.strategyTag || fallback.tag).trim(),
      numbers: pickDistinct(item.numbers, fallback.pool, idx * 2),
      rationale: String(item.rationale || fallback.rationale).trim(),
    };
  });

  // Đảm bảo luôn đủ đúng 3 bộ số khác biệt theo 3 chiến lược toán học rõ ràng
  while (results.length < 3) {
    const idx = results.length;
    const fallback = defaultStrategies[idx];
    results.push({
      strategyTag: fallback.tag,
      numbers: pickDistinct([], fallback.pool, idx * 3 + 1),
      rationale: fallback.rationale,
    });
  }

  return results;
}

export async function runWorkerProAiAnalysis(
  env: Env,
  payload: DeepAnalysisRequestPayload
): Promise<{ report: DeepAnalysisReport; attempts: AiAttemptLog[] }> {
  const rules = getDomainNumberRules(payload.domain);
  const rangeDesc = `${String(rules.min).padStart(2, '0')} đến ${String(rules.max).padStart(2, '0')}`;

  const systemInstruction = `Bạn là Chuyên gia Khoa học Dữ liệu & Thống kê Xác suất của nền tảng XoSoVN Live & Smart.
NGÔN NGỮ BẮT BUỘC: 100% tiếng Việt tự nhiên, chuyên nghiệp — TUYỆT ĐỐI KHÔNG chèn từ/cụm từ tiếng Anh mở đầu câu (như "With", "Based on", "Overall").
Nhiệm vụ của bạn là phân tích định lượng chuyên sâu bảng thống kê kết quả xổ số lịch sử thực tế do hệ thống cung cấp.
Nguyên tắc bắt buộc:
1. Chỉ sử dụng đúng các con số, tần suất, chu kỳ gan, cặp số và kết quả Backtest có trong dữ liệu đầu vào; tuyệt đối không bịa đặt số liệu.
2. Trình bày súc tích, sắc bén, giàu thông tin toán học thống kê (độ lệch chuẩn, phân vị, hồi quy về trung bình, cân bằng chẵn/lẻ, đầu/đuôi).
3. Trường statisticalHighlights phải có 3–4 mục; trường "metric" PHẢI ghi con số định lượng cụ thể trích từ dữ liệu (VD: "195 lần", "Gan 22 kỳ", "50.2% Chẵn"), không ghi nhãn chung chung.
4. Trường referenceCombinations PHẢI có ĐÚNG 3 bộ số theo 3 chiến lược toán học khác nhau (1: Cân bằng Tần suất Nóng–Lạnh, 2: Hồi quy Chu kỳ Gan, 3: Phân tầng Đầu–Đuôi chống dồn cụm):
   - Mỗi bộ chứa ĐÚNG ${rules.pickCount} số 2 chữ số KHÁC NHAU trong dải từ ${rangeDesc} (định dạng 2 chữ số như "04", "12").
   - Giải thích rationale bám sát các con số thực tế đã phân tích.
5. Nhấn mạnh tính độc lập xác suất giữa các kỳ mở thưởng, mang tính tham khảo thống kê khoa học.
6. Trả về đúng JSON có các khóa: executiveSummary (string), statisticalHighlights (array of {title, metric, observation, significance: HIGH|MEDIUM|LOW}), anomalyAlerts (string[], 2–4 mục), referenceCombinations (array đúng 3 phần tử {strategyTag, numbers: string[], rationale}), riskAndProbabilityNote (string), customAnswer (string).`;

  const promptText = `Hãy thực hiện báo cáo phân tích thống kê chuyên sâu 100% bằng tiếng Việt cho bộ dữ liệu thật sau:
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
    temperature: 0.22,
    maxTokens: 2200,
  });

  const parsed = (
    pipelineRes.parsedJson && typeof pipelineRes.parsedJson === 'object'
      ? pipelineRes.parsedJson
      : {}
  ) as Record<string, unknown>;

  const highlights = normalizeHighlights(parsed.statisticalHighlights);
  const alerts = Array.isArray(parsed.anomalyAlerts)
    ? parsed.anomalyAlerts.map((a) => String(a).trim()).filter(Boolean).slice(0, 6)
    : [];

  const report: DeepAnalysisReport = {
    generatedAt: new Date().toISOString(),
    model: pipelineRes.model,
    provider: pipelineRes.provider,
    tier: pipelineRes.tier,
    executiveSummary: String(
      parsed.executiveSummary ||
        `Đã hoàn tất tổng hợp thống kê đa chỉ báo trên ${payload.periodsAnalyzed} kỳ mở thưởng thực tế của ${payload.domainLabel}.`
    ).trim(),
    statisticalHighlights: highlights,
    anomalyAlerts:
      alerts.length > 0
        ? alerts
        : ['Phân phối tần suất trong giai đoạn khảo sát dao động quanh ngưỡng kỳ vọng thống kê chuẩn.'],
    referenceCombinations: normalizeCombinations(parsed.referenceCombinations, payload),
    riskAndProbabilityNote: String(
      parsed.riskAndProbabilityNote ||
        'Mỗi kỳ mở thưởng là một biến cố xác suất độc lập; kết quả phân tích chỉ phục vụ tham khảo thống kê.'
    ).trim(),
    customAnswer: String(parsed.customAnswer || '').trim(),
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
