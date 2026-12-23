import React, { useState } from 'react';
import {
  AlertTriangle,
  Crown,
  FileSpreadsheet,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Ticket,
  TrendingUp,
} from 'lucide-react';
import { formatDateISO, formatDateVN, getVietnamNow } from '../constants/lotterySchedule';
import { GameType } from '../types/lottery';
import { exportToExcelXls } from '../utils/excelExport';

export type AiFocusMode =
  | 'COMPREHENSIVE'
  | 'ANOMALY_GAN'
  | 'DISTRIBUTION'
  | 'BACKTEST_REVIEW';

export interface AiStatsSnapshot {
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
}

interface DeepAnalysisReport {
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

interface ProAiDeepAnalysisPanelProps {
  isPro: boolean;
  onOpenPro: () => void;
  domain: GameType;
  domainLabel: string;
  stationName: string;
  stationCode?: string;
  periodsAnalyzed: number;
  statsSnapshot: AiStatsSnapshot;
  onSaveNumbersToBook: (payload: {
    gameType: GameType;
    stationCode?: string;
    numbers: string[];
  }) => void;
}

const FOCUS_OPTIONS: { id: AiFocusMode; title: string; desc: string }[] = [
  {
    id: 'COMPREHENSIVE',
    title: 'Toàn diện đa chỉ báo',
    desc: 'Tổng hợp tần suất nóng/lạnh, chu kỳ gan, cân bằng phân phối & cặp số',
  },
  {
    id: 'ANOMALY_GAN',
    title: 'Truy vết bất thường Gan',
    desc: 'Soi các số chạm/vượt chu kỳ gan trung bình và mức độ phân tán',
  },
  {
    id: 'DISTRIBUTION',
    title: 'Kiểm định Chẵn/Lẻ & Đầu–Đuôi',
    desc: 'Phát hiện nhóm đầu/đuôi hoặc tỷ lệ chẵn-lẻ đang lệch chuẩn lịch sử',
  },
  {
    id: 'BACKTEST_REVIEW',
    title: 'Đánh giá Backtest 30 kỳ',
    desc: 'Đọc vị hiệu suất thực tế của mô hình và kiểm chứng độ nhiễu ngẫu nhiên',
  },
];

export const ProAiDeepAnalysisPanel: React.FC<ProAiDeepAnalysisPanelProps> = ({
  isPro,
  onOpenPro,
  domain,
  domainLabel,
  stationName,
  stationCode,
  periodsAnalyzed,
  statsSnapshot,
  onSaveNumbersToBook,
}) => {
  const [focusMode, setFocusMode] = useState<AiFocusMode>('COMPREHENSIVE');
  const [candidateNumbers, setCandidateNumbers] = useState('');
  const [customQuestion, setCustomQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [report, setReport] = useState<DeepAnalysisReport | null>(null);

  const handleRunAiAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPro) {
      onOpenPro();
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const resp = await fetch('/api/ai/deep-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          domainLabel,
          stationName,
          periodsAnalyzed,
          focusMode,
          candidateNumbers: candidateNumbers.trim() || undefined,
          customQuestion: customQuestion.trim() || undefined,
          statsSnapshot,
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.ok || !data?.report) {
        throw new Error(
          data?.error || `Máy chủ phân tích AI phản hồi lỗi (HTTP ${resp.status}).`
        );
      }

      setReport(data.report as DeepAnalysisReport);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối máy chủ phân tích AI lúc này.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleExportAiReportExcel = () => {
    if (!report) return;
    const todayIso = formatDateISO(getVietnamNow());
    const headers = ['Hạng mục', 'Chỉ số / Bộ số', 'Nội dung phân tích AI'];
    const rows: (string | number)[][] = [
      ['Nhận định tổng quan', `${domainLabel} (${periodsAnalyzed} kỳ)`, report.executiveSummary],
      ['Phân tích trọng tâm', FOCUS_OPTIONS.find((f) => f.id === focusMode)?.title || '', report.customAnswer],
      ...report.statisticalHighlights.map((h) => [
        `Phát hiện: ${h.title}`,
        h.metric,
        h.observation,
      ]),
      ...report.anomalyAlerts.map((a, idx) => [`Cảnh báo lệch chuẩn #${idx + 1}`, 'Thống kê', a]),
      ...report.referenceCombinations.map((c) => [
        `Bộ số tham khảo (${c.strategyTag})`,
        c.numbers.join(' - '),
        c.rationale,
      ]),
      ['Kiểm chứng xác suất', 'Tham khảo toán học', report.riskAndProbabilityNote],
    ];

    exportToExcelXls(
      `bao_cao_ai_pro_${domain}_${todayIso}.xls`,
      'BaoCaoPhanTichAI',
      headers,
      rows,
      `BÁO CÁO AI PHÂN TÍCH CHUYÊN SÂU — ${domainLabel} (${formatDateVN(todayIso)})`
    );
  };

  // Trạng thái Gói Miễn phí -> Giới thiệu rõ cơ chế và nút mở khóa Gói Pro
  if (!isPro) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-6 sm:p-8 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-amber-700 uppercase tracking-wide">
              Độc quyền Gói Thành viên Pro
            </p>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              AI Phân tích Thống kê Chuyên sâu trên Dữ liệu Thật
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Chạy mô hình AI phân tích trực tiếp bảng tần suất, chu kỳ Lô Gan, độ lệch Đầu–Đuôi và kết quả Backtest 30 kỳ của <strong>{domainLabel}</strong> — hỗ trợ kiểm định dãy số bạn quan tâm và xuất báo cáo Excel (`.xls`).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left pt-2">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <p className="font-bold text-slate-900">Soi điểm lệch phân phối</p>
              <p className="text-slate-500 mt-1">
                Phát hiện tự động các chu kỳ gan sát cực đại, lệch Chẵn/Lẻ và nhóm Đầu–Đuôi nổi bật.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <p className="font-bold text-slate-900">Đánh giá bộ số cá nhân</p>
              <p className="text-slate-500 mt-1">
                Nhập dãy số bạn định chọn hoặc đặt câu hỏi để AI đối chiếu với lịch sử {periodsAnalyzed} kỳ.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <p className="font-bold text-slate-900">Xuất báo cáo AI (.xls)</p>
              <p className="text-slate-500 mt-1">
                Lưu toàn bộ nhận định toán học, cảnh báo xác suất và bộ số tham khảo về Excel.
              </p>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenPro}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-bold transition-colors"
            >
              <Crown className="w-4 h-4 text-amber-300" />
              Kích hoạt Gói Pro để mở khóa AI Phân tích
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Khung điều khiển AI Phân tích Chuyên sâu (Dành cho Thành viên Pro) */}
      <form
        onSubmit={handleRunAiAnalysis}
        className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-red-600" />
              AI Phân tích Dữ liệu Chuyên sâu · {domainLabel} ({stationName})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Dữ liệu đầu vào: <strong>{periodsAnalyzed} kỳ mở thưởng thực tế</strong> · Phân tích định lượng khách quan, chỉ mang tính tham khảo toán học.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
            <Crown className="w-3.5 h-3.5 text-amber-500" />
            Thành viên Pro
          </span>
        </div>

        {/* 4 Chế độ phân tích trọng tâm */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {FOCUS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFocusMode(opt.id)}
              className={`text-left p-3 rounded-lg border transition-colors ${
                focusMode === opt.id
                  ? 'border-red-600 bg-red-50/60'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  focusMode === opt.id ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {opt.title}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{opt.desc}</p>
            </button>
          ))}
        </div>

        {/* Bộ số muốn kiểm định & Câu hỏi chuyên sâu tùy chọn */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Bộ số bạn muốn AI đối chiếu với lịch sử (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={120}
              value={candidateNumbers}
              onChange={(e) => setCandidateNumbers(e.target.value)}
              placeholder={
                domain.startsWith('XSKT')
                  ? 'VD: 68, 79, 24'
                  : 'VD: 04 12 19 27 34 42'
              }
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Câu hỏi chuyên sâu cho AI (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={300}
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="VD: Nhóm đầu số nào đang lệch chuẩn mạnh nhất trong 30 kỳ qua?"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-slate-500">
            AI đọc trực tiếp bảng tần suất, chu kỳ gan, cặp số đồng xuất hiện và Backtest hiện có trên màn hình.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                AI đang phân tích dữ liệu thật...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                Chạy AI Phân tích Chuyên sâu
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 font-medium flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Trạng thái đang tải báo cáo AI */}
      {loading && !report && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 animate-pulse">
          <div className="h-4 bg-slate-200 rounded w-1/3" />
          <div className="h-3 bg-slate-100 rounded w-full" />
          <div className="h-3 bg-slate-100 rounded w-5/6" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            <div className="h-24 bg-slate-100 rounded-lg" />
            <div className="h-24 bg-slate-100 rounded-lg" />
            <div className="h-24 bg-slate-100 rounded-lg" />
          </div>
        </div>
      )}

      {/* KẾT QUẢ BÁO CÁO PHÂN TÍCH CHUYÊN SÂU AI */}
      {report && (
        <div className="space-y-5">
          {/* 1. Tóm tắt điều hành + Xuất Excel báo cáo AI */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Báo cáo Phân tích Định lượng AI · {domainLabel}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  Lập lúc {new Date(report.generatedAt).toLocaleString('vi-VN')} · Dữ liệu {periodsAnalyzed} kỳ
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportAiReportExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                Xuất Báo cáo AI (.xls)
              </button>
            </div>

            <p className="text-sm text-slate-800 leading-relaxed">{report.executiveSummary}</p>

            {report.customAnswer && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-slate-900">
                  Phân tích theo yêu cầu &amp; trọng tâm đã chọn:
                </p>
                <p className="leading-relaxed">{report.customAnswer}</p>
              </div>
            )}
          </div>

          {/* 2. Phát hiện định lượng nổi bật & Điểm lệch chuẩn */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-red-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Phát hiện định lượng nổi bật
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {report.statisticalHighlights.map((item, idx) => (
                  <div key={idx} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{item.title}</span>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          item.significance === 'HIGH'
                            ? 'text-red-700'
                            : item.significance === 'MEDIUM'
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {item.metric}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.observation}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Cảnh báo lệch phân phối &amp; Chu kỳ
                </h3>
              </div>
              <ul className="divide-y divide-slate-100 text-xs text-slate-700">
                {report.anomalyAlerts.map((alert, i) => (
                  <li key={i} className="p-3.5 leading-relaxed flex items-start gap-2.5">
                    <span className="font-mono font-bold text-amber-700 shrink-0 tabular-nums">
                      0{i + 1}.
                    </span>
                    <span>{alert}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 3. Bộ số tham khảo toán học từ AI */}
          {report.referenceCombinations.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Bộ số tham khảo toán học trích xuất từ báo cáo AI
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {report.referenceCombinations.map((combo, idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <p className="text-xs font-bold text-red-700">{combo.strategyTag}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {combo.numbers.map((n, ni) => (
                          <span
                            key={ni}
                            className="w-9 h-9 rounded-full bg-red-600 text-white font-mono font-extrabold text-xs flex items-center justify-center tabular-nums"
                          >
                            {n}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{combo.rationale}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveNumbersToBook({
                          gameType: domain,
                          stationCode,
                          numbers: combo.numbers,
                        })
                      }
                      className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Ticket className="w-3.5 h-3.5 text-amber-300" />
                      Lưu vào Sổ vé
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Kiểm chứng xác suất & chống Ngụy biện Con bạc */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-2.5 text-xs text-emerald-950">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Kiểm chứng xác suất &amp; Cảnh báo Ngụy biện Con bạc:</p>
              <p className="leading-relaxed">{report.riskAndProbabilityNote}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
