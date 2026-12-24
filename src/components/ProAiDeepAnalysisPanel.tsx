import React, { useState } from 'react';
import {
  AlertTriangle,
  Crown,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Ticket,
  TrendingUp,
} from 'lucide-react';
import { formatDateISO, formatDateVN, getVietnamNow } from '../constants/lotterySchedule';
import { ticketBookService } from '../services/ticketBookService/ticketBookService';
import { GameType, PRIMARY_ADMIN_EMAIL } from '../types/lottery';
import { exportToExcelXls } from '../utils/excelExport';
import { apiUrl, isWorkerApiConfigured } from '../config/apiConfig';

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

  const quotaStatus = ticketBookService.getAiQuotaStatus();
  const canAccessAiPanel = isPro || quotaStatus.isPrimaryAdmin || quotaStatus.limit > 0;

  const handleRunAiAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessAiPanel) {
      onOpenPro();
      return;
    }

    const latestQuota = ticketBookService.getAiQuotaStatus();
    if (!latestQuota.canRun) {
      setErrorMsg(
        latestQuota.reason ||
          `Đã hết hạn mức AI. Vui lòng liên hệ tài khoản chính (${PRIMARY_ADMIN_EMAIL}) để được cấp thêm.`
      );
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const authHeader = await ticketBookService.getIdTokenHeader();
      const resp = await fetch(apiUrl('/api/ai/deep-analysis'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeader,
        },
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
        if (resp.status === 404 && !isWorkerApiConfigured()) {
          throw new Error(
            'Chưa kết nối Cloudflare Worker cho bản GitHub Pages. Quản trị viên cần triển khai Worker trong thư mục cloudflare-worker và cấu hình biến VITE_API_BASE_URL trên GitHub.'
          );
        }
        throw new Error(
          data?.error || `Máy chủ phân tích AI phản hồi lỗi (HTTP ${resp.status}).`
        );
      }

      // Ghi nhận tiêu thụ 1 lượt AI (tài khoản chính không giới hạn)
      await ticketBookService.consumeAiQuota();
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
      [
        'Phân tích trọng tâm',
        FOCUS_OPTIONS.find((f) => f.id === focusMode)?.title || '',
        report.customAnswer,
      ],
      ...report.statisticalHighlights.map((h) => [
        `Phát hiện: ${h.title}`,
        h.metric,
        h.observation,
      ]),
      ...report.anomalyAlerts.map((a, idx) => [`Cảnh báo lệch chuẩn #${idx + 1}`, 'Thống kê', a]),
      ...report.referenceCombinations.map((c) => [
        `Bộ số nổi bật (${c.strategyTag})`,
        c.numbers.join(' - '),
        c.rationale,
      ]),
      ['Lưu ý thống kê', 'Xác suất', report.riskAndProbabilityNote],
    ];

    exportToExcelXls(
      `bao_cao_ai_pro_${domain}_${todayIso}.xls`,
      'BaoCaoPhanTichAI',
      headers,
      rows,
      `BÁO CÁO AI PHÂN TÍCH CHUYÊN SÂU — ${domainLabel} (${formatDateVN(todayIso)})`
    );
  };

  if (!canAccessAiPanel) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-6 sm:p-8 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
              Tính năng Gói Thành viên Pro &amp; Tài khoản được cấp hạn mức
            </p>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              AI Phân tích Thống kê Chuyên sâu trên Dữ liệu Thật
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Chạy mô hình AI phân tích trực tiếp bảng tần suất, chu kỳ Lô Gan, độ lệch Đầu–Đuôi và kết quả Backtest 30 kỳ của <strong>{domainLabel}</strong>.
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenPro}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand text-white text-xs sm:text-sm font-bold transition-colors"
            >
              <Crown className="w-4 h-4 text-amber-300" />
              Mở khóa Gói Pro / Xem Hạn mức AI
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Khung điều khiển AI Phân tích Chuyên sâu */}
      <form
        onSubmit={handleRunAiAnalysis}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand shrink-0" />
              AI Phân tích Chuyên sâu · {domainLabel} ({stationName})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Dữ liệu đầu vào: <strong className="text-slate-800 dark:text-slate-200">{periodsAnalyzed} kỳ mở thưởng thực tế</strong>
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-semibold">
              <KeyRound className="w-3.5 h-3.5 text-brand" />
              {quotaStatus.isPrimaryAdmin ? (
                <span className="text-emerald-700 dark:text-emerald-400">
                  Admin Chính · Không giới hạn
                </span>
              ) : quotaStatus.isUnlimited ? (
                <span className="text-emerald-700 dark:text-emerald-400">Không giới hạn lượt</span>
              ) : (
                <span>
                  Hạn mức AI: <strong>{quotaStatus.remaining}</strong>/{quotaStatus.limit} lượt
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Cảnh báo nếu hết hạn mức hoặc bị khóa AI */}
        {!quotaStatus.canRun && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>{quotaStatus.reason}</span>
            <button
              type="button"
              onClick={onOpenPro}
              className="font-bold underline text-amber-800 dark:text-amber-300 whitespace-nowrap"
            >
              Xem quyền AI
            </button>
          </div>
        )}

        {/* 4 Chế độ phân tích trọng tâm */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {FOCUS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFocusMode(opt.id)}
              className={`text-left p-3 rounded-lg border transition-colors ${
                focusMode === opt.id
                  ? 'border-brand bg-brand-soft'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  focusMode === opt.id
                    ? 'text-brand'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {opt.title}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {opt.desc}
              </p>
            </button>
          ))}
        </div>

        {/* Bộ số muốn kiểm định & Câu hỏi chuyên sâu tùy chọn */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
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
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Câu hỏi chuyên sâu cho AI (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={300}
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="VD: Nhóm đầu số nào đang lệch chuẩn mạnh nhất trong 30 kỳ qua?"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            AI tổng hợp trực tiếp bảng tần suất, chu kỳ gan, cặp số đồng xuất hiện và Backtest hiện có.
          </p>
          <button
            type="submit"
            disabled={loading || !quotaStatus.canRun}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand disabled:opacity-50 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                AI đang phân tích dữ liệu...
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
          <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 font-medium flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Trạng thái đang tải báo cáo AI */}
      {loading && !report && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3 animate-pulse">
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
          <div className="h-3 bg-slate-100 dark:bg-slate-800/70 rounded w-full" />
          <div className="h-3 bg-slate-100 dark:bg-slate-800/70 rounded w-5/6" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
            <div className="h-24 bg-slate-100 dark:bg-slate-800/70 rounded-lg" />
            <div className="h-24 bg-slate-100 dark:bg-slate-800/70 rounded-lg" />
            <div className="h-24 bg-slate-100 dark:bg-slate-800/70 rounded-lg" />
          </div>
        </div>
      )}

      {/* KẾT QUẢ BÁO CÁO PHÂN TÍCH CHUYÊN SÂU AI */}
      {report && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Báo cáo Phân tích Định lượng AI · {domainLabel}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  Lập lúc {new Date(report.generatedAt).toLocaleString('vi-VN')} · Dữ liệu {periodsAnalyzed} kỳ
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportAiReportExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                Xuất Báo cáo AI (.xls)
              </button>
            </div>

            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {report.executiveSummary}
            </p>

            {report.customAnswer && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">
                  Phân tích theo yêu cầu &amp; trọng tâm đã chọn:
                </p>
                <p className="leading-relaxed">{report.customAnswer}</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-brand" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Phát hiện định lượng nổi bật
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.statisticalHighlights.map((item, idx) => (
                  <div key={idx} className="p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          item.significance === 'HIGH'
                            ? 'text-red-700 dark:text-red-400'
                            : item.significance === 'MEDIUM'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {item.metric}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.observation}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Điểm lệch phân phối &amp; Chu kỳ
                </h3>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs text-slate-700 dark:text-slate-300">
                {report.anomalyAlerts.map((alert, i) => (
                  <li key={i} className="p-3.5 leading-relaxed flex items-start gap-2.5">
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-400 shrink-0 tabular-nums">
                      0{i + 1}.
                    </span>
                    <span>{alert}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {report.referenceCombinations.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Bộ số nổi bật trích xuất từ báo cáo AI
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {report.referenceCombinations.map((combo, idx) => (
                  <div
                    key={idx}
                    className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <p className="text-xs font-bold text-brand">{combo.strategyTag}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {combo.numbers.map((n, ni) => (
                          <span
                            key={ni}
                            className="w-9 h-9 rounded-full bg-brand text-white font-mono font-extrabold text-xs flex items-center justify-center tabular-nums"
                          >
                            {n}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {combo.rationale}
                      </p>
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
                      className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-opacity"
                    >
                      <Ticket className="w-3.5 h-3.5 text-amber-300 dark:text-amber-600" />
                      Lưu vào Sổ vé
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.riskAndProbabilityNote && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-start gap-2.5 text-xs text-emerald-950 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{report.riskAndProbabilityNote}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
