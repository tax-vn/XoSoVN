import { GoogleGenAI } from '@google/genai';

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

const DEEP_ANALYSIS_SCHEMA = {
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
          strategyTag: { type: 'string', description: 'Tên chiến lược toán học (VD: Cân bằng Tần suất, Hồi quy Chu kỳ, Tương quan Cặp số).' },
          numbers: {
            type: 'array',
            items: { type: 'string' },
            description: 'Bộ số tham khảo (2 số cho XSKT, hoặc 6 cặp số cho Mega/Power/Keno).',
          },
          rationale: { type: 'string', description: 'Giải thích ngắn dựa trên số liệu thực tế vừa phân tích.' },
        },
        required: ['strategyTag', 'numbers', 'rationale'],
      },
      description: 'Đúng 3 bộ số tham khảo toán học rút ra từ dữ liệu.',
    },
    riskAndProbabilityNote: {
      type: 'string',
      description: 'Nhắc nhở khoa học về tính độc lập xác suất giữa các kỳ quay (tránh Ngụy biện Con bạc / Gambler Fallacy), khẳng định chỉ tham khảo và không cổ súy lô đề.',
    },
    customAnswer: {
      type: 'string',
      description: 'Trả lời trực tiếp câu hỏi riêng hoặc nhận xét dãy số ứng viên người dùng gửi (nếu không có thì tóm lược góc nhìn theo chế độ trọng tâm đã chọn).',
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

const FOCUS_LABELS: Record<DeepAnalysisRequestPayload['focusMode'], string> = {
  COMPREHENSIVE: 'Phân tích toàn diện đa chỉ báo (Tần suất, Chu kỳ Gan, Phân phối, Tương quan)',
  ANOMALY_GAN: 'Truy vết bất thường chu kỳ Gan & điểm hồi quy thống kê',
  DISTRIBUTION: 'Kiểm định cân bằng Chẵn/Lẻ, Đầu/Đuôi, Cao/Thấp và độ lệch phân phối',
  BACKTEST_REVIEW: 'Đánh giá khách quan hiệu suất mô hình Backtest 30 kỳ & độ nhiễu ngẫu nhiên',
};

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'Chưa cấu hình khóa GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export async function runProAiDeepAnalysis(
  payload: DeepAnalysisRequestPayload
): Promise<DeepAnalysisReport> {
  const ai = getGeminiClient();
  const model = 'gemini-helium';

  const systemInstruction = `Bạn là Chuyên gia Khoa học Dữ liệu & Thống kê Xác suất của nền tảng XoSoVN Live & Smart (100% tiếng Việt).
Nhiệm vụ của bạn là phân tích định lượng chuyên sâu bảng thống kê kết quả xổ số lịch sử thực tế do hệ thống cung cấp.
Nguyên tắc bắt buộc:
1. Chỉ sử dụng đúng các con số, tần suất, chu kỳ gan, cặp số và kết quả Backtest có trong dữ liệu đầu vào; tuyệt đối không bịa đặt số liệu.
2. Trình bày súc tích, sắc bén, giàu thông tin toán học thống kê (độ lệch, phân vị, hồi quy về trung bình, kiểm định phân phối đều).
3. Đối với referenceCombinations:
   - Nếu là XSKT (XSKT_MB, XSKT_MN, XSKT_MT): mỗi bộ gợi ý đúng 3 số 2 chữ số (VD: ["68", "24", "79"]).
   - Nếu là MEGA_645: mỗi bộ đúng 6 số khác nhau từ 01 đến 45 (VD: ["04", "12", "19", "27", "34", "42"]).
   - Nếu là POWER_655: mỗi bộ đúng 6 số khác nhau từ 01 đến 55.
   - Nếu là KENO: mỗi bộ đúng 6 số khác nhau từ 01 đến 80.
4. Tuân thủ pháp luật Việt Nam: Luôn nhấn mạnh mỗi kỳ mở thưởng là biến cố ngẫu nhiên độc lập, phân tích chỉ mang tính tham khảo khoa học/giải trí, không đảm bảo trúng thưởng và tuyệt đối không cổ súy lô đề hay cá cược trái phép.`;

  const promptText = `Hãy thực hiện báo cáo phân tích thống kê chuyên sâu cho bộ dữ liệu thật sau:
- Loại hình: ${payload.domainLabel} (${payload.domain})
- Phạm vi nhà đài: ${payload.stationName}
- Số kỳ thực tế phân tích: ${payload.periodsAnalyzed} kỳ
- Chế độ trọng tâm: ${FOCUS_LABELS[payload.focusMode]}
${payload.candidateNumbers ? `- Bộ số người dùng muốn AI đánh giá đối chiếu: ${payload.candidateNumbers}` : ''}
${payload.customQuestion ? `- Câu hỏi chuyên sâu từ thành viên Pro: ${payload.customQuestion}` : ''}

Dữ liệu thống kê thực tế (JSON):
${JSON.stringify(payload.statsSnapshot, null, 2)}`;

  const interaction = await ai.interactions.create({
    model,
    input: promptText,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'medium',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: DEEP_ANALYSIS_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Mô hình AI không trả về nội dung phân tích. Vui lòng thử lại.');
  }

  let parsed: Omit<DeepAnalysisReport, 'generatedAt' | 'model'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Dữ liệu phản hồi từ AI không đúng định dạng JSON. Vui lòng thử lại.');
  }

  return {
    generatedAt: new Date().toISOString(),
    model,
    executiveSummary: String(parsed.executiveSummary || ''),
    statisticalHighlights: Array.isArray(parsed.statisticalHighlights)
      ? parsed.statisticalHighlights.slice(0, 6)
      : [],
    anomalyAlerts: Array.isArray(parsed.anomalyAlerts) ? parsed.anomalyAlerts.slice(0, 6) : [],
    referenceCombinations: Array.isArray(parsed.referenceCombinations)
      ? parsed.referenceCombinations.slice(0, 4)
      : [],
    riskAndProbabilityNote: String(parsed.riskAndProbabilityNote || ''),
    customAnswer: String(parsed.customAnswer || ''),
  };
}
