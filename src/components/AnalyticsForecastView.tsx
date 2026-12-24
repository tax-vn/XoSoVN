import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  Crown,
  Download,
  FileSpreadsheet,
  Flame,
  History,
  Lock,
  Snowflake,
  Sparkles,
  Ticket,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatDateVN,
  MB_STATIONS,
  MN_STATIONS,
  MT_STATIONS,
} from '../constants/lotterySchedule';
import {
  computeVietlottAnalytics,
  computeXsktAnalytics,
} from '../services/analyticsEngine/analyticsService';
import {
  exportRowsToCsv,
  lotteryFeedService,
} from '../services/lotteryFeed/lotteryFeedService';
import { ForecastStrategy, GameType } from '../types/lottery';
import {
  generateVietlottForecast,
  generateXsktForecast,
  runHistoricalBacktest,
} from '../utils/forecastEngine';
import { exportToExcelXls } from '../utils/excelExport';
import { AdSlotBanner } from './common/AdSlotBanner';
import { AiStatsSnapshot, ProAiDeepAnalysisPanel } from './ProAiDeepAnalysisPanel';

interface AnalyticsForecastViewProps {
  isPro: boolean;
  onOpenPro: () => void;
  onSaveNumbersToBook: (payload: {
    gameType: GameType;
    stationCode?: string;
    numbers: string[];
  }) => void;
}

type DomainOption = 'XSKT_MB' | 'XSKT_MN' | 'XSKT_MT' | 'MEGA_645' | 'POWER_655' | 'KENO';

export const AnalyticsForecastView: React.FC<AnalyticsForecastViewProps> = ({
  isPro,
  onOpenPro,
  onSaveNumbersToBook,
}) => {
  const [subMode, setSubMode] = useState<'ANALYTICS' | 'FORECAST' | 'AI_PRO'>('ANALYTICS');
  const [domain, setDomain] = useState<DomainOption>('XSKT_MB');
  const [stationFilter, setStationFilter] = useState<string>('ALL');
  const [periodLimit, setPeriodLimit] = useState<number>(100);
  const [strategy, setStrategy] = useState<ForecastStrategy>('COMPOSITE');
  const [feedTick, setFeedTick] = useState(0);

  useEffect(() => {
    void lotteryFeedService.ensureDeepHistoryLoaded();
    return lotteryFeedService.subscribe(() => setFeedTick((t) => t + 1));
  }, []);

  const syncStatus = lotteryFeedService.getSyncStatus();
  const isXskt = domain.startsWith('XSKT');

  useEffect(() => {
    if (isXskt && stationFilter !== 'ALL' && domain !== 'XSKT_MB') {
      void lotteryFeedService.syncStationHistory(stationFilter);
    }
  }, [isXskt, stationFilter, domain]);

  const stationOptions = useMemo(() => {
    if (domain === 'XSKT_MN') return MN_STATIONS;
    if (domain === 'XSKT_MT') return MT_STATIONS;
    if (domain === 'XSKT_MB') return MB_STATIONS;
    return [];
  }, [domain]);

  const rawDraws = useMemo(() => {
    if (isXskt && stationFilter !== 'ALL') {
      return lotteryFeedService.getByStationHistory(stationFilter, periodLimit);
    }
    return lotteryFeedService.getByGameHistory(domain, periodLimit);
  }, [domain, isXskt, stationFilter, periodLimit, feedTick]);

  const xsktReport = useMemo(
    () => (isXskt ? computeXsktAnalytics(rawDraws) : null),
    [isXskt, rawDraws]
  );

  const vietlottReport = useMemo(() => {
    if (isXskt) return null;
    const maxBall = domain === 'MEGA_645' ? 45 : domain === 'POWER_655' ? 55 : 80;
    return computeVietlottAnalytics(rawDraws, maxBall);
  }, [isXskt, domain, rawDraws]);

  // Dự báo số
  const xsktForecastPicks = useMemo(
    () => (isXskt ? generateXsktForecast(rawDraws, strategy) : []),
    [isXskt, rawDraws, strategy]
  );

  const vietlottForecast = useMemo(() => {
    if (domain !== 'MEGA_645' && domain !== 'POWER_655') return null;
    return generateVietlottForecast(rawDraws, domain === 'MEGA_645' ? 45 : 55, strategy);
  }, [domain, rawDraws, strategy]);

  // Kiểm thử quá khứ 30 kỳ gần nhất (Backtest)
  const backtestSummary = useMemo(() => {
    if (domain === 'KENO') return null;
    const mode: 'XSKT' | 'MEGA_645' | 'POWER_655' =
      domain === 'MEGA_645' ? 'MEGA_645' : domain === 'POWER_655' ? 'POWER_655' : 'XSKT';
    return runHistoricalBacktest(rawDraws, mode, strategy, 30);
  }, [domain, rawDraws, strategy]);

  const domainLabel = useMemo(() => {
    const map: Record<DomainOption, string> = {
      XSKT_MB: 'XSKT Miền Bắc',
      XSKT_MN: 'XSKT Miền Nam',
      XSKT_MT: 'XSKT Miền Trung',
      MEGA_645: 'Vietlott Mega 6/45',
      POWER_655: 'Vietlott Power 6/55',
      KENO: 'Vietlott Keno',
    };
    return map[domain];
  }, [domain]);

  const activeStationName = useMemo(() => {
    if (!isXskt || stationFilter === 'ALL') return 'Tổng hợp toàn miền';
    return stationOptions.find((s) => s.code === stationFilter)?.name || stationFilter;
  }, [isXskt, stationFilter, stationOptions]);

  // Ảnh chụp thống kê thực tế gửi cho máy chủ AI phân tích chuyên sâu
  const aiStatsSnapshot: AiStatsSnapshot = useMemo(() => {
    if (isXskt && xsktReport) {
      return {
        topHot: xsktReport.topHot.slice(0, 10).map((f) => ({ label: f.number, count: f.count })),
        topCold: xsktReport.topCold.slice(0, 10).map((f) => ({ label: f.number, count: f.count })),
        topGanOrGap: xsktReport.loGanList.slice(0, 10).map((g) => ({
          label: g.number,
          currentGap: g.currentGap,
          maxGap: g.maxGap,
        })),
        evenOddSummary: `Chẵn ${xsktReport.evenOddSplit[0].percent}% / Lẻ ${xsktReport.evenOddSplit[1].percent}%`,
        headTailOrHighLowSummary: `Đầu nổi bật: ${xsktReport.headDistribution
          .map((h, i) => `Đầu ${i}(${h.count})`)
          .join(', ')}`,
        recentDrawsSample: rawDraws.slice(0, 5).map((d) => ({
          date: d.draw_date,
          summary: `${d.station_name} ĐB: ${
            'db' in d.prizes_json ? d.prizes_json.db?.[0] || '' : ''
          }`,
        })),
        backtestSummary: backtestSummary
          ? {
              periodsTested: backtestSummary.periodsTested,
              hitRatePercent: backtestSummary.hitRatePercent,
              avgMatchesPerPeriod: backtestSummary.avgMatchesPerPeriod,
            }
          : null,
      };
    }
    if (vietlottReport) {
      return {
        topHot: vietlottReport.topHotBalls
          .slice(0, 10)
          .map((b) => ({ label: b.ball, count: b.count })),
        topCold: [...vietlottReport.ballFrequencies]
          .sort((a, b) => a.count - b.count)
          .slice(0, 10)
          .map((b) => ({ label: b.ball, count: b.count })),
        topGanOrGap: [...vietlottReport.ballFrequencies]
          .sort((a, b) => b.lastGap - a.lastGap)
          .slice(0, 10)
          .map((b) => ({ label: b.ball, currentGap: b.lastGap })),
        evenOddSummary: vietlottReport.evenOddPatterns
          .slice(0, 3)
          .map((p) => `${p.pattern}: ${p.percent}%`)
          .join(' · '),
        headTailOrHighLowSummary: vietlottReport.highLowPatterns
          .slice(0, 3)
          .map((p) => `${p.pattern}: ${p.percent}%`)
          .join(' · '),
        coOccurrencePairs: vietlottReport.coOccurrencePairs.slice(0, 8),
        recentDrawsSample: rawDraws.slice(0, 5).map((d) => ({
          date: d.draw_date,
          summary:
            'numbers' in d.prizes_json
              ? `${d.draw_period}: ${d.prizes_json.numbers.slice(0, 8).join('-')}`
              : d.draw_period,
        })),
        backtestSummary: backtestSummary
          ? {
              periodsTested: backtestSummary.periodsTested,
              hitRatePercent: backtestSummary.hitRatePercent,
              avgMatchesPerPeriod: backtestSummary.avgMatchesPerPeriod,
            }
          : null,
      };
    }
    return { topHot: [], topCold: [] };
  }, [isXskt, xsktReport, vietlottReport, rawDraws, backtestSummary]);

  const periodSlug = periodLimit === 0 ? 'tu_2010' : `${periodLimit}ky`;

  const handleExportAnalyticsCsv = () => {
    if (isXskt && xsktReport) {
      exportRowsToCsv(
        `thong_ke_xskt_${domain}_${periodSlug}.csv`,
        ['Số lô tô', 'Số lần xuất hiện', 'Tỷ lệ (%)'],
        xsktReport.frequencies.map((f) => [f.number, f.count, f.percentage])
      );
    } else if (vietlottReport) {
      exportRowsToCsv(
        `thong_ke_vietlott_${domain}_${periodSlug}.csv`,
        ['Số bóng', 'Số lần xuất hiện', 'Số kỳ chưa về'],
        vietlottReport.ballFrequencies.map((b) => [b.ball, b.count, b.lastGap])
      );
    }
  };

  const handleExportAnalyticsExcel = () => {
    if (!isPro) {
      onOpenPro();
      return;
    }
    if (isXskt && xsktReport) {
      exportToExcelXls(
        `bao_cao_thong_ke_${domain}_${periodSlug}.xls`,
        'ThongKeXSKT',
        ['Số 2 chữ số', 'Số lần xuất hiện', 'Tỷ lệ (%)', 'Kỳ chưa về (Gan)', 'Gan cực đại'],
        xsktReport.frequencies.map((f) => {
          const gan = xsktReport.loGanList.find((g) => g.number === f.number);
          return [f.number, f.count, f.percentage, gan?.currentGap ?? 0, gan?.maxGap ?? 0];
        }),
        `BÁO CÁO THỐNG KÊ TẦN SUẤT & LÔ GAN ${domain} (${xsktReport.periodsAnalyzed} KỲ)`
      );
    } else if (vietlottReport) {
      exportToExcelXls(
        `bao_cao_thong_ke_${domain}_${periodSlug}.xls`,
        'ThongKeVietlott',
        ['Số bóng', 'Số lần xuất hiện', 'Số kỳ chưa về'],
        vietlottReport.ballFrequencies.map((b) => [b.ball, b.count, b.lastGap]),
        `BÁO CÁO THỐNG KÊ TẦN SUẤT ${domain} (${vietlottReport.periodsAnalyzed} KỲ)`
      );
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Thanh chọn phân hệ: Thống kê chuyên sâu vs Phân tích xác suất vs AI Pro */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar max-w-full">
            <button
              onClick={() => setSubMode('ANALYTICS')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'ANALYTICS'
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Thống kê chuyên sâu
            </button>
            <button
              onClick={() => setSubMode('FORECAST')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'FORECAST'
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BrainCircuit className="w-4 h-4" />
              Xác suất &amp; Backtest
            </button>
            <button
              onClick={() => setSubMode('AI_PRO')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'AI_PRO'
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              AI Phân tích Chuyên sâu
              <Crown className="w-3.5 h-3.5 text-amber-500" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportAnalyticsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất CSV
            </button>
            <button
              onClick={handleExportAnalyticsExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
              Xuất Excel (.xls)
              {!isPro && <Crown className="w-3.5 h-3.5 text-amber-400 dark:text-amber-600" />}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Loại hình dữ liệu
            </label>
            <select
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value as DomainOption);
                setStationFilter('ALL');
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            >
              <option value="XSKT_MB">XSKT Miền Bắc (00–99)</option>
              <option value="XSKT_MN">XSKT Miền Nam (00–99)</option>
              <option value="XSKT_MT">XSKT Miền Trung (00–99)</option>
              <option value="MEGA_645">Vietlott Mega 6/45</option>
              <option value="POWER_655">Vietlott Power 6/55</option>
              <option value="KENO">Vietlott Keno (01–80)</option>
            </select>
          </div>

          {isXskt && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Nhà đài cụ thể
              </label>
              <select
                value={stationFilter}
                onChange={(e) => setStationFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Tổng hợp toàn miền</option>
                {stationOptions.map((st) => (
                  <option key={st.code} value={st.code}>
                    Đài {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={isXskt ? '' : 'sm:col-span-2 lg:col-span-2'}>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Biên độ thống kê
            </label>
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar">
              {(
                [
                  { val: 30, label: '30 kỳ' },
                  { val: 100, label: '100 kỳ' },
                  { val: 365, label: '365 kỳ' },
                  { val: 1000, label: '1.000 kỳ' },
                  { val: 0, label: 'Từ 2010' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setPeriodLimit(opt.val)}
                  className={`flex-1 min-w-fit py-1.5 px-2 text-xs font-semibold rounded-md transition-colors tabular-nums whitespace-nowrap cursor-pointer ${
                    periodLimit === opt.val
                      ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-end">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>
                Mẫu thực tế:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {rawDraws.length.toLocaleString('vi-VN')} kỳ
                </strong>
              </span>
              {syncStatus.deepHistoryLoading ? (
                <span className="block text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                  Đang nạp kho lịch sử 2010–2024...
                </span>
              ) : (
                rawDraws.length > 0 && (
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {formatDateVN(rawDraws[rawDraws.length - 1].draw_date)} –{' '}
                    {formatDateVN(rawDraws[0].draw_date)}
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ====================================================================
          PHẦN A: THỐNG KÊ CHUYÊN SÂU (ANALYTICS DASHBOARD)
         ==================================================================== */}
      {subMode === 'ANALYTICS' && isXskt && xsktReport && (
        <div className="space-y-4 sm:space-y-5">
          {/* Top 10 Số nóng & Top 10 Số lạnh */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-red-600 dark:text-red-400" />
                  Top 10 số xuất hiện nhiều nhất (Số nóng)
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {xsktReport.periodsAnalyzed} kỳ
                </span>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={xsktReport.topHot} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.25} />
                    <XAxis dataKey="number" tick={{ fontSize: 12, fontFamily: 'JetBrains Mono', fill: '#94A3B8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC', borderRadius: 8, fontSize: 12 }}
                      itemStyle={{ color: '#F8FAFC' }}
                      formatter={(val) => [`${val ?? 0} lần`, 'Tần suất']}
                      labelFormatter={(lbl) => `Lô tô ${lbl}`}
                    />
                    <Bar dataKey="count" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Snowflake className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  Top 10 số xuất hiện ít nhất (Số lạnh)
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {xsktReport.periodsAnalyzed} kỳ
                </span>
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={xsktReport.topCold} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.25} />
                    <XAxis dataKey="number" tick={{ fontSize: 12, fontFamily: 'JetBrains Mono', fill: '#94A3B8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC', borderRadius: 8, fontSize: 12 }}
                      itemStyle={{ color: '#F8FAFC' }}
                      formatter={(val) => [`${val ?? 0} lần`, 'Tần suất']}
                      labelFormatter={(lbl) => `Lô tô ${lbl}`}
                    />
                    <Bar dataKey="count" fill="#0284C7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Heatmap Tần suất 00 - 99 */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Bản đồ nhiệt tần suất Lô tô 2 số (00 – 99)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Màu đỏ đậm thể hiện tần suất xuất hiện cao trong {xsktReport.periodsAnalyzed} kỳ phân tích.
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Ít</span>
                <span className="w-4 h-3 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
                <span className="w-4 h-3 rounded bg-amber-100 dark:bg-amber-950/70" />
                <span className="w-4 h-3 rounded bg-red-200 dark:bg-red-900/70" />
                <span className="w-4 h-3 rounded bg-red-600" />
                <span>Nhiều</span>
              </div>
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {(() => {
                const maxC = Math.max(...xsktReport.frequencies.map((f) => f.count), 1);
                return xsktReport.frequencies.map((f) => {
                  const ratio = f.count / maxC;
                  const cls =
                    ratio >= 0.8
                      ? 'bg-red-600 text-white border-red-700'
                      : ratio >= 0.6
                      ? 'bg-red-100 dark:bg-red-950/70 text-red-900 dark:text-red-200 border-red-200 dark:border-red-800/80'
                      : ratio >= 0.4
                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-200 border-amber-200 dark:border-amber-800/70'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
                  return (
                    <div
                      key={f.number}
                      className={`rounded-lg border p-2 text-center ${cls}`}
                      title={`Số ${f.number}: ${f.count} lần (${f.percentage}%)`}
                    >
                      <div className="font-mono font-bold text-sm tabular-nums">{f.number}</div>
                      <div className="text-[10px] opacity-85 font-mono tabular-nums">{f.count} lần</div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>

          {/* Bảng Thống kê Lô Gan + Biểu đồ Đầu-Đuôi / Tổng ĐB / Thứ */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Bảng Lô Gan (Chu kỳ chưa về lâu nhất)
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">Top 15 số</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                      <th className="py-2 px-3">Số</th>
                      <th className="py-2 px-3 text-right">Kỳ chưa về</th>
                      <th className="py-2 px-3 text-right">Gan cực đại</th>
                      <th className="py-2 px-3">Lần về gần nhất</th>
                      <th className="py-2 px-3">Cảnh báo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {xsktReport.loGanList.slice(0, 15).map((item) => (
                      <tr key={item.number} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono font-bold text-sm text-red-700 dark:text-red-400 tabular-nums">
                          {item.number}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {item.currentGap} kỳ
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                          {item.maxGap} kỳ
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                          {item.lastSeenDate.includes('-')
                            ? formatDateVN(item.lastSeenDate)
                            : item.lastSeenDate}
                        </td>
                        <td className="py-2 px-3">
                          {item.isNearMax ? (
                            <span className="text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Sát gan cực đại
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">Bình thường</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4 sm:space-y-5">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                  Phân bố Đầu – Đuôi Lô tô (0–9) &amp; Tỷ lệ Chẵn/Lẻ
                </h3>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={xsktReport.headDistribution.map((h, i) => ({
                        digit: String(i),
                        dau: h.count,
                        duoi: xsktReport.tailDistribution[i].count,
                      }))}
                      margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.25} />
                      <XAxis dataKey="digit" tick={{ fontSize: 11, fontFamily: 'JetBrains Mono', fill: '#94A3B8' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC', borderRadius: 8, fontSize: 12 }}
                        itemStyle={{ color: '#F8FAFC' }}
                      />
                      <Bar dataKey="dau" name="Đầu" fill="#DC2626" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="duoi" name="Đuôi" fill="#D97706" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>
                    Tỷ lệ Chẵn:{' '}
                    <strong className="text-slate-900 dark:text-white">{xsktReport.evenOddSplit[0].percent}%</strong>
                  </span>
                  <span>
                    Tỷ lệ Lẻ:{' '}
                    <strong className="text-slate-900 dark:text-white">{xsktReport.evenOddSplit[1].percent}%</strong>
                  </span>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                  Tổng 2 số cuối Giải Đặc Biệt &amp; Số nổi bật theo Thứ
                </h3>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 mb-3">
                  {xsktReport.specialSumDistribution.map((s, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-1.5 text-center"
                    >
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">T.{i}</div>
                      <div className="font-mono font-bold text-xs text-red-700 dark:text-red-400 tabular-nums">
                        {s.count}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                  {xsktReport.weekdayFrequency.map((w) => (
                    <div
                      key={w.weekday}
                      className="rounded-lg border border-slate-200 dark:border-amber-800/50 py-1.5 bg-amber-50/40 dark:bg-amber-950/30"
                    >
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{w.weekday}</div>
                      <div className="font-mono font-bold text-sm text-amber-800 dark:text-amber-300 tabular-nums">
                        {w.topNumber}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHẦN A2: THỐNG KÊ VIETLOTT */}
      {subMode === 'ANALYTICS' && !isXskt && vietlottReport && (
        <div className="space-y-4 sm:space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-red-600 dark:text-red-400" />
                Top 10 bóng về nhiều nhất ({vietlottReport.periodsAnalyzed} kỳ)
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={vietlottReport.topHotBalls} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.25} />
                    <XAxis dataKey="ball" tick={{ fontSize: 12, fontFamily: 'JetBrains Mono', fill: '#94A3B8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC', borderRadius: 8, fontSize: 12 }}
                      itemStyle={{ color: '#F8FAFC' }}
                      formatter={(v) => [`${v ?? 0} lần`, 'Số lần ra']}
                    />
                    <Bar dataKey="count" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Biểu đồ Tổng điểm bộ số qua các kỳ gần nhất
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={vietlottReport.sumTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.25} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', color: '#F8FAFC', borderRadius: 8, fontSize: 12 }}
                      itemStyle={{ color: '#F8FAFC' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="sum"
                      name="Tổng điểm"
                      stroke="#D97706"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                Cặp số hay đi cùng nhau (Co-occurrence Pairs)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {vietlottReport.coOccurrencePairs.slice(0, 8).map((p) => (
                  <div key={p.pair} className="py-2 flex items-center justify-between">
                    <span className="font-mono font-bold text-red-700 dark:text-red-400 tabular-nums">{p.pair}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">{p.count} kỳ cùng về</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                Bộ 3 số đồng xuất hiện nhiều nhất
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {vietlottReport.coOccurrenceTriplets.map((t) => (
                  <div key={t.triplet} className="py-2 flex items-center justify-between">
                    <span className="font-mono font-bold text-amber-800 dark:text-amber-300 tabular-nums">{t.triplet}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">{t.count} kỳ</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Phân bố Chẵn / Lẻ</h3>
                <div className="space-y-1.5 text-xs">
                  {vietlottReport.evenOddPatterns.slice(0, 5).map((p) => (
                    <div key={p.pattern} className="flex items-center justify-between tabular-nums">
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{p.pattern}</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {p.count} kỳ ({p.percent}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Phân bố Cao / Thấp</h3>
                <div className="space-y-1.5 text-xs">
                  {vietlottReport.highLowPatterns.slice(0, 5).map((p) => (
                    <div key={p.pattern} className="flex items-center justify-between tabular-nums">
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{p.pattern}</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {p.count} kỳ ({p.percent}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          PHẦN B: ĐỘNG CƠ PHÂN TÍCH & DỰ BÁO SỐ + BACKTEST 30 KỲ
         ==================================================================== */}
      {subMode === 'FORECAST' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Thanh chọn chiến lược chấm điểm xác suất */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Chiến lược phân tích thống kê lịch sử (Composite Scoring)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kết hợp Tần suất trọng số thời gian, Hồi quy chu kỳ Gan, Chuyển tiếp Markov và Bộ lọc Monte Carlo 10.000 tổ hợp.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: 'COMPOSITE',
                    title: 'Tổng hợp 4 mô hình',
                    desc: 'Cân bằng Tần suất + Chu kỳ + Markov + Phân phối',
                    proOnly: false,
                  },
                  {
                    id: 'FREQUENCY',
                    title: 'Tần suất trọng số (EWF)',
                    desc: 'Ưu tiên xu hướng ra nhiều ở các kỳ gần nhất',
                    proOnly: false,
                  },
                  {
                    id: 'CYCLE_GAN',
                    title: 'Chu kỳ & Hồi quy Gan',
                    desc: 'Chấm điểm số tiến sát hoặc vượt nhẹ chu kỳ TB',
                    proOnly: true,
                  },
                  {
                    id: 'MARKOV',
                    title: 'Tương quan Markov',
                    desc: 'Tính xác suất kéo theo từ bộ số kỳ liền trước',
                    proOnly: true,
                  },
                ] as { id: ForecastStrategy; title: string; desc: string; proOnly: boolean }[]
              ).map((st) => {
                const locked = st.proOnly && !isPro;
                return (
                  <button
                    key={st.id}
                    onClick={() => {
                      if (locked) {
                        onOpenPro();
                        return;
                      }
                      setStrategy(st.id);
                    }}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      strategy === st.id
                        ? 'border-brand bg-brand-soft'
                        : locked
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-amber-300 dark:hover:border-amber-700'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs font-bold ${strategy === st.id ? 'text-brand' : 'text-slate-900 dark:text-white'}`}>
                        {st.title}
                      </p>
                      {locked && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{st.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {domain === 'KENO' ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-600 dark:text-slate-300">
              Động cơ phân tích 4 mô hình hiện tối ưu cho <strong>XSKT 3 miền</strong>, <strong>Mega 6/45</strong> và <strong>Power 6/55</strong>. Vui lòng chọn một trong các loại hình trên để xem bộ số phân tích và kiểm thử Backtest 30 kỳ.
            </div>
          ) : (
            <>
              {vietlottForecast && (
                <div className="bg-slate-900 dark:bg-slate-800 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs border border-slate-800 dark:border-slate-700">
                  <div>
                    <span className="font-bold text-amber-400">Monte Carlo Balanced Filter:</span>{' '}
                    Đã sinh <strong>{vietlottForecast.simulationStats.totalGenerated.toLocaleString('vi-VN')}</strong> tổ hợp có trọng số → Giữ lại{' '}
                    <strong>{vietlottForecast.simulationStats.passedBalancedFilter.toLocaleString('vi-VN')}</strong> bộ số đạt chuẩn Chẵn/Lẻ (2-4, 3-3, 4-2), không quá 3 số liên tiếp.
                  </div>
                  <span className="font-mono text-amber-300 tabular-nums">
                    Dải tổng chuẩn: {vietlottForecast.simulationStats.sumRangeLabel}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(isXskt ? xsktForecastPicks : vietlottForecast?.picks || []).map((pick) => (
                  <div
                    key={pick.id}
                    className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {pick.numbers.map((num, idx) => (
                            <span
                              key={idx}
                              className="w-10 h-10 rounded-full bg-brand text-white font-mono font-extrabold text-sm flex items-center justify-center tabular-nums shadow-xs"
                            >
                              {num}
                            </span>
                          ))}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Điểm thống kê</p>
                          <p className="text-xl font-extrabold text-brand font-mono tabular-nums">
                            {pick.compositeScore}
                            <span className="text-xs text-slate-400 dark:text-slate-500 font-normal">/100</span>
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-3">{pick.rationale}</p>

                      {/* Biểu đồ phân rã lý do chọn */}
                      <div className="mt-3 space-y-2 text-[11px]">
                        {[
                          { label: 'Tần suất trọng số (EWF)', val: pick.breakdown.frequencyScore, color: 'bg-red-600' },
                          { label: 'Hồi quy chu kỳ / Gan', val: pick.breakdown.cycleScore, color: 'bg-amber-500' },
                          { label: 'Tương quan Markov / Cặp số', val: pick.breakdown.correlationScore, color: 'bg-slate-800 dark:bg-sky-500' },
                          ...(pick.breakdown.balanceScore !== undefined
                            ? [{ label: 'Cân bằng phân phối Monte Carlo', val: pick.breakdown.balanceScore, color: 'bg-emerald-600' }]
                            : []),
                        ].map((bar) => (
                          <div key={bar.label}>
                            <div className="flex justify-between text-slate-600 dark:text-slate-300 mb-0.5">
                              <span>{bar.label}</span>
                              <span className="font-mono font-semibold tabular-nums">{bar.val}</span>
                            </div>
                            <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${bar.color}`}
                                style={{ width: `${Math.min(100, Math.max(5, bar.val))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      onClick={() =>
                        onSaveNumbersToBook({
                          gameType: domain,
                          stationCode: stationFilter !== 'ALL' ? stationFilter : undefined,
                          numbers: pick.numbers,
                        })
                      }
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Ticket className="w-4 h-4 text-amber-300 dark:text-amber-600" />
                      Lưu bộ số vào Sổ vé
                    </button>
                  </div>
                ))}
              </div>

              {/* Kiểm thử quá khứ (Backtest 30 kỳ gần nhất — Tính năng Pro) */}
              {backtestSummary && (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <History className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                        Kiểm thử ngược lịch sử (Backtest {backtestSummary.periodsTested} kỳ gần nhất)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Chạy mô hình chỉ bằng dữ liệu trước mỗi kỳ quay để đo tỷ lệ trùng khớp khách quan.
                      </p>
                    </div>
                    <div className="flex items-center gap-5 text-xs tabular-nums">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Kỳ có trùng khớp</span>
                        <strong className="text-base font-mono text-emerald-700 dark:text-emerald-400">
                          {backtestSummary.hitCount}/{backtestSummary.periodsTested} ({backtestSummary.hitRatePercent}%)
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Trung bình số khớp/kỳ</span>
                        <strong className="text-base font-mono text-slate-900 dark:text-white">
                          {backtestSummary.avgMatchesPerPeriod} số
                        </strong>
                      </div>
                    </div>
                  </div>

                  {isPro ? (
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold">
                          <tr>
                            <th className="py-2 px-4">Ngày quay</th>
                            <th className="py-2 px-4">Top bộ số mô hình phân tích</th>
                            <th className="py-2 px-4">Số trùng thực tế</th>
                            <th className="py-2 px-4 text-right">Kết quả</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {backtestSummary.details.slice(0, 15).map((d, i) => (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-2 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatDateVN(d.drawDate)}
                              </td>
                              <td className="py-2 px-4 font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                                {d.predicted.join(', ')}
                              </td>
                              <td className="py-2 px-4 font-mono font-bold text-red-700 dark:text-red-400 tabular-nums">
                                {d.actualHits.length > 0 ? d.actualHits.join(', ') : '—'}
                              </td>
                              <td className="py-2 px-4 text-right font-semibold">
                                {d.matchedCount > 0 ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">Khớp {d.matchedCount}</span>
                                ) : (
                                  <span className="text-slate-400 dark:text-slate-500">0 khớp</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 text-center space-y-2.5 bg-slate-50/50 dark:bg-slate-800/30">
                      <Lock className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto" />
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Bảng chi tiết Backtest 30 kỳ &amp; mô hình Markov/Gan thuộc Gói Thành viên Pro
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                        Mở khóa Gói Pro để xem chi tiết từng kỳ kiểm thử ngược, xuất Excel (.xls) và tắt toàn bộ quảng cáo.
                      </p>
                      <button
                        type="button"
                        onClick={onOpenPro}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:opacity-95 text-white text-xs font-bold transition-opacity"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        Mở khóa Gói Thành viên Pro
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ====================================================================
          PHẦN C: AI PHÂN TÍCH CHUYÊN SÂU (ĐỘC QUYỀN GÓI PRO)
         ==================================================================== */}
      {subMode === 'AI_PRO' && (
        <ProAiDeepAnalysisPanel
          isPro={isPro}
          onOpenPro={onOpenPro}
          domain={domain}
          domainLabel={domainLabel}
          stationName={activeStationName}
          stationCode={stationFilter !== 'ALL' ? stationFilter : undefined}
          periodsAnalyzed={rawDraws.length}
          statsSnapshot={aiStatsSnapshot}
          onSaveNumbersToBook={onSaveNumbersToBook}
        />
      )}

      <AdSlotBanner isPro={isPro} onOpenPro={onOpenPro} slotId="xosovn-analytics" variant="infeed" />
    </div>
  );
};
