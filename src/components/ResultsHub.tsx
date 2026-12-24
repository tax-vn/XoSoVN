import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  FileSearch,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Ticket,
  XCircle,
} from 'lucide-react';
import {
  ALL_STATIONS,
  formatBillionVND,
  formatDateVN,
  formatVND,
  getGameLabel,
  WEEKDAY_LABELS,
} from '../constants/lotterySchedule';
import {
  buildHeadTailTable,
  checkSingleTicket,
  exportRowsToCsv,
  lotteryFeedService,
} from '../services/lotteryFeed/lotteryFeedService';
import {
  DrawResult,
  GameType,
  LotteryRegion,
  NumberViewMode,
  TicketCheckResult,
  VietlottPrizes,
  XsktPrizes,
} from '../types/lottery';
import { exportToExcelXls } from '../utils/excelExport';
import { AdSlotBanner } from './common/AdSlotBanner';
import { AutoSyncStatusModal } from './common/AutoSyncStatusModal';
import { showToast } from '../services/toastService';

export type ResultsSubTab = 'MN' | 'MT' | 'MB' | 'VIETLOTT' | 'CHECKER' | 'ARCHIVE';

export interface ResultsExternalJump {
  tab: ResultsSubTab;
  vietlottSub?: 'MEGA_645' | 'POWER_655' | 'MAX_3D' | 'KENO';
  nonce: number;
}

interface ResultsHubProps {
  isPro: boolean;
  onOpenPro: () => void;
  onSaveToTicketBook?: (gameType: GameType, stationCode?: string) => void;
  externalJump?: ResultsExternalJump | null;
}

type SubTab = ResultsSubTab;

function formatNumberDisplay(num: string, mode: NumberViewMode): { prefix: string; highlight: string } {
  if (!num) return { prefix: '', highlight: '' };
  if (mode === 'LAST_2') {
    const s = num.slice(-2);
    return { prefix: '', highlight: s };
  }
  if (mode === 'LAST_3') {
    const s = num.length >= 3 ? num.slice(-3) : num;
    return { prefix: s.slice(0, Math.max(0, s.length - 2)), highlight: s.slice(-2) };
  }
  if (num.length <= 2) return { prefix: '', highlight: num };
  return { prefix: num.slice(0, -2), highlight: num.slice(-2) };
}

const NumberCell: React.FC<{
  value: string;
  mode: NumberViewMode;
  isSpecial?: boolean;
  isSmall?: boolean;
}> = ({ value, mode, isSpecial = false, isSmall = false }) => {
  const { prefix, highlight } = formatNumberDisplay(value, mode);
  return (
    <span
      className={`font-mono tabular-nums inline-block ${
        isSpecial
          ? 'text-xl sm:text-2xl font-extrabold text-red-700 dark:text-red-400 tracking-wider'
          : isSmall
          ? 'text-sm font-semibold text-slate-800 dark:text-slate-200'
          : 'text-base sm:text-[17px] font-bold text-slate-900 dark:text-slate-100 tracking-wide'
      }`}
    >
      <span>{prefix}</span>
      <span className={isSpecial ? 'text-red-700 dark:text-red-400' : 'text-red-600 dark:text-red-400'}>
        {highlight}
      </span>
    </span>
  );
};

export const ResultsHub: React.FC<ResultsHubProps> = ({
  isPro,
  onOpenPro,
  onSaveToTicketBook,
  externalJump,
}) => {
  const [activeTab, setActiveTab] = useState<SubTab>('MN');
  const [viewMode, setViewMode] = useState<NumberViewMode>('FULL');
  const [vietlottSub, setVietlottSub] = useState<'MEGA_645' | 'POWER_655' | 'MAX_3D' | 'KENO'>('POWER_655');
  const [feedTick, setFeedTick] = useState(0);
  const [showAutoSyncModal, setShowAutoSyncModal] = useState(false);

  useEffect(() => {
    if (!externalJump) return;
    setActiveTab(externalJump.tab);
    if (externalJump.vietlottSub) {
      setVietlottSub(externalJump.vietlottSub);
    }
  }, [externalJump]);

  useEffect(() => {
    return lotteryFeedService.subscribe(() => setFeedTick((t) => t + 1));
  }, []);

  useEffect(() => {
    if (activeTab === 'ARCHIVE') {
      void lotteryFeedService.ensureDeepHistoryLoaded();
    }
  }, [activeTab]);

  const copyOrShareText = async (title: string, text: string, shareMode: 'COPY' | 'SHARE') => {
    if (shareMode === 'SHARE' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return;
      } catch {
        // Fallback to clipboard if user cancels or share unavailable
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Đã sao chép kết quả chuẩn Zalo/SMS!', 'success');
    } catch {
      showToast('Không thể truy cập bộ nhớ tạm trên trình duyệt này.', 'warning');
    }
  };

  const formatXsktShareText = (draws: DrawResult[], regionLabel: string) => {
    if (draws.length === 0) return '';
    const dateStr = formatDateVN(draws[0].draw_date);
    const lines = [`KẾT QUẢ ${regionLabel.toUpperCase()} (${dateStr})`];
    for (const d of draws) {
      const p = d.prizes_json as XsktPrizes;
      const g8Str = p.g8?.[0] ? ` | G8: ${p.g8[0]}` : '';
      lines.push(`• ${d.station_name}: ĐB ${p.db?.[0] || '---'} | G1: ${p.g1?.[0] || '---'}${g8Str}`);
    }
    lines.push('— XoSoVN Live & Smart');
    return lines.join('\n');
  };

  const formatVietlottShareText = (draw: DrawResult) => {
    const vp = draw.prizes_json as VietlottPrizes;
    const dateStr = formatDateVN(draw.draw_date);
    const body = vp.max3d
      ? `ĐB: ${vp.max3d.db.join(' - ')}`
      : `${vp.numbers.join(' - ')}${vp.specialBall ? ` | Bóng ĐB: ${vp.specialBall}` : ''}`;
    const jp = draw.jackpot1 ? `\nJackpot 1: ${formatBillionVND(draw.jackpot1)}` : '';
    return `KẾT QUẢ ${draw.station_name.toUpperCase()} (${draw.draw_period} - ${dateStr})\nBộ số: ${body}${jp}\n— XoSoVN Live & Smart`;
  };

  const syncStatus = lotteryFeedService.getSyncStatus();

  const mnDates = useMemo(() => lotteryFeedService.getAvailableDates('MN'), [feedTick]);
  const mtDates = useMemo(() => lotteryFeedService.getAvailableDates('MT'), [feedTick]);
  const mbDates = useMemo(() => lotteryFeedService.getAvailableDates('MB'), [feedTick]);

  const [selectedMnDate, setSelectedMnDate] = useState(mnDates[0] || '');
  const [selectedMtDate, setSelectedMtDate] = useState(mtDates[0] || '');
  const [selectedMbDate, setSelectedMbDate] = useState(mbDates[0] || '');

  useEffect(() => {
    if (mnDates[0] && (!selectedMnDate || !mnDates.includes(selectedMnDate))) {
      setSelectedMnDate(mnDates[0]);
    }
  }, [mnDates, selectedMnDate]);

  useEffect(() => {
    if (mtDates[0] && (!selectedMtDate || !mtDates.includes(selectedMtDate))) {
      setSelectedMtDate(mtDates[0]);
    }
  }, [mtDates, selectedMtDate]);

  useEffect(() => {
    if (mbDates[0] && (!selectedMbDate || !mbDates.includes(selectedMbDate))) {
      setSelectedMbDate(mbDates[0]);
    }
  }, [mbDates, selectedMbDate]);

  // Dò vé thông minh
  const [checkerDate, setCheckerDate] = useState(mnDates[0] || '');
  const [checkerGame, setCheckerGame] = useState<GameType>('XSKT_MN');
  const [checkerStation, setCheckerStation] = useState('HCM');
  const [checkerInput, setCheckerInput] = useState('');
  const [checkerResults, setCheckerResults] = useState<TicketCheckResult[] | null>(null);
  const [checkerError, setCheckerError] = useState('');

  // Kho lưu trữ Archive Explorer
  const [archRegion, setArchRegion] = useState<LotteryRegion | 'ALL'>('ALL');
  const [archStation, setArchStation] = useState<string>('ALL');
  const [archWeekday, setArchWeekday] = useState<number | 'ALL'>('ALL');
  const [archDateFrom, setArchDateFrom] = useState(
    mnDates[Math.min(14, Math.max(0, mnDates.length - 1))] || ''
  );
  const [archDateTo, setArchDateTo] = useState(mnDates[0] || '');
  const [archPeriodQuery, setArchPeriodQuery] = useState('');
  const [archVisibleCount, setArchVisibleCount] = useState(50);

  useEffect(() => {
    setArchVisibleCount(50);
  }, [archRegion, archStation, archWeekday, archDateFrom, archDateTo, archPeriodQuery]);

  const mnDraws = useMemo(
    () => lotteryFeedService.getXsktByRegionAndDate('MN', selectedMnDate),
    [selectedMnDate, feedTick]
  );
  const mtDraws = useMemo(
    () => lotteryFeedService.getXsktByRegionAndDate('MT', selectedMtDate),
    [selectedMtDate, feedTick]
  );
  const mbDraws = useMemo(
    () => lotteryFeedService.getXsktByRegionAndDate('MB', selectedMbDate),
    [selectedMbDate, feedTick]
  );
  const vietlottDraws = useMemo(
    () => lotteryFeedService.getVietlottLatest(vietlottSub, 10),
    [vietlottSub, feedTick]
  );

  // Danh sách đài phù hợp với ngày & loại vé trong công cụ Dò vé
  const checkerAvailableDraws = useMemo(() => {
    const all = lotteryFeedService.getAllResults();
    if (checkerGame.startsWith('XSKT')) {
      return all.filter((r) => r.game_type === checkerGame && r.draw_date === checkerDate);
    }
    return lotteryFeedService.getVietlottLatest(checkerGame, 12);
  }, [checkerGame, checkerDate, feedTick]);

  const activeCheckerDraw = useMemo(() => {
    if (checkerAvailableDraws.length === 0) return undefined;
    return (
      checkerAvailableDraws.find(
        (d) => d.station_code === checkerStation || d.id === checkerStation
      ) || checkerAvailableDraws[0]
    );
  }, [checkerAvailableDraws, checkerStation]);

  const handleRunTicketCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckerError('');
    if (!activeCheckerDraw) {
      setCheckerError('Không có kết quả mở thưởng cho ngày/đài bạn đã chọn.');
      return;
    }
    const lines = checkerInput
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setCheckerError('Vui lòng nhập ít nhất 1 dãy số vé cần dò.');
      return;
    }
    const evaluated = lines.map((line) => checkSingleTicket(activeCheckerDraw, line));
    setCheckerResults(evaluated);
  };

  const totalStoredDraws = useMemo(
    () => lotteryFeedService.getAllResults().length,
    [feedTick]
  );

  const archiveMatches = useMemo(
    () =>
      lotteryFeedService.queryArchive({
        region: archRegion,
        stationCode: archStation,
        weekday: archWeekday,
        dateFrom: archDateFrom,
        dateTo: archDateTo,
        periodQuery: archPeriodQuery,
      }),
    [archRegion, archStation, archWeekday, archDateFrom, archDateTo, archPeriodQuery, feedTick]
  );

  const archiveRows = useMemo(
    () => archiveMatches.slice(0, archVisibleCount),
    [archiveMatches, archVisibleCount]
  );

  const buildArchiveExportData = () => {
    const headers = ['Ngày mở thưởng', 'Thứ', 'Khu vực', 'Đài / Sản phẩm', 'Mã kỳ', 'Giải ĐB / Bộ số chính', 'Jackpot 1'];
    const rows = archiveMatches.map((r) => {
      const wd = WEEKDAY_LABELS[new Date(`${r.draw_date}T12:00:00+07:00`).getDay()];
      let mainVal = '';
      if (r.region === 'VIETLOTT') {
        const vp = r.prizes_json as VietlottPrizes;
        mainVal = vp.max3d
          ? `ĐB: ${vp.max3d.db.join(' - ')}`
          : `${vp.numbers.join(' ')}${vp.specialBall ? ` | ${vp.specialBall}` : ''}`;
      } else {
        mainVal = (r.prizes_json as XsktPrizes).db?.[0] || '';
      }
      return [
        formatDateVN(r.draw_date),
        wd,
        r.region,
        r.station_name,
        r.draw_period,
        mainVal,
        r.jackpot1 ? formatVND(r.jackpot1) : '-',
      ];
    });
    return { headers, rows };
  };

  const handleExportArchiveCsv = () => {
    const { headers, rows } = buildArchiveExportData();
    exportRowsToCsv(`xosovn_lich_su_${archDateFrom}_${archDateTo}.csv`, headers, rows);
    showToast('Đã xuất tệp CSV kho lưu trữ kết quả.', 'success');
  };

  const handleExportArchiveExcel = () => {
    if (!isPro) {
      onOpenPro();
      return;
    }
    const { headers, rows } = buildArchiveExportData();
    exportToExcelXls(
      `xosovn_lich_su_${archDateFrom}_${archDateTo}.xls`,
      'KhoLuuTruKQXS',
      headers,
      rows,
      'KHO LƯU TRỮ KẾT QUẢ XSKT 3 MIỀN & VIETLOTT'
    );
    showToast('Đã xuất bảng tính Excel thành công.', 'success');
  };

  const renderMultiStationTable = (draws: DrawResult[], regionLabel: string) => {
    if (draws.length === 0) {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-500 dark:text-slate-400">
          Chưa có dữ liệu mở thưởng cho ngày này.
        </div>
      );
    }
    const tiers: { key: keyof XsktPrizes; label: string; isSpecial?: boolean }[] = [
      { key: 'g8', label: 'Giải 8' },
      { key: 'g7', label: 'Giải 7' },
      { key: 'g6', label: 'Giải 6' },
      { key: 'g5', label: 'Giải 5' },
      { key: 'g4', label: 'Giải 4' },
      { key: 'g3', label: 'Giải 3' },
      { key: 'g2', label: 'Giải 2' },
      { key: 'g1', label: 'Giải 1' },
      { key: 'db', label: 'Đặc Biệt', isSpecial: true },
    ];

    const sampleDate = draws[0].draw_date;
    const weekdayLabel = WEEKDAY_LABELS[new Date(`${sampleDate}T12:00:00+07:00`).getDay()];

    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-3.5 sm:px-4 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70 dark:bg-slate-800/60">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Kết quả {regionLabel} — {weekdayLabel}, ngày {formatDateVN(sampleDate)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {draws.length} đài mở thưởng · Giờ quay {regionLabel.includes('Nam') ? '16:15' : '17:15'} hàng ngày
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void copyOrShareText(
                    `Kết quả ${regionLabel}`,
                    formatXsktShareText(draws, regionLabel),
                    'COPY'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Sao chép nhanh kết quả định dạng Zalo/SMS"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sao chép KQ</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyOrShareText(
                    `Kết quả ${regionLabel}`,
                    formatXsktShareText(draws, regionLabel),
                    'SHARE'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Chia sẻ kết quả"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
              {onSaveToTicketBook && (
                <button
                  onClick={() =>
                    onSaveToTicketBook(
                      draws[0].game_type,
                      draws[0].station_code
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Ticket className="w-3.5 h-3.5" />
                  Lưu tờ vé {regionLabel}
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-center border-collapse min-w-[500px]">
              <thead>
                <tr className="bg-slate-100/95 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <th className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 py-2.5 px-3 w-20 sm:w-24 border-r border-slate-200 dark:border-slate-700 text-left">
                    Giải
                  </th>
                  {draws.map((d) => (
                    <th key={d.id} className="py-2.5 px-3 border-r last:border-r-0 border-slate-200 dark:border-slate-700">
                      <span className="text-slate-900 dark:text-white text-sm">{d.station_name}</span>
                      <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                        Mã đài: {d.station_code}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {tiers.map((tier) => (
                  <tr
                    key={tier.key}
                    className={
                      tier.isSpecial
                        ? 'bg-amber-50/50 dark:bg-amber-950/25'
                        : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td
                      className={`sticky left-0 z-10 py-2.5 px-3 border-r border-slate-200 dark:border-slate-800 text-left text-xs font-semibold ${
                        tier.isSpecial
                          ? 'bg-amber-50 dark:bg-slate-900 text-red-700 dark:text-red-400'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tier.label}
                    </td>
                    {draws.map((d) => {
                      const list = ((d.prizes_json as XsktPrizes)[tier.key] as string[]) || [];
                      return (
                        <td
                          key={d.id}
                          className="py-2.5 px-2 border-r last:border-r-0 border-slate-200 dark:border-slate-800 align-middle"
                        >
                          <div className="flex flex-col items-center gap-1">
                            {list.map((num, idx) => (
                              <NumberCell
                                key={idx}
                                value={num}
                                mode={viewMode}
                                isSpecial={tier.isSpecial}
                              />
                            ))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bảng Đầu - Đuôi Lô tô 0-9 tự động sinh cho từng đài */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {draws.map((d) => {
            const { byHead } = buildHeadTailTable(d.prizes_json as XsktPrizes);
            return (
              <div key={`ht-${d.id}`} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Đầu Lô tô — {d.station_name}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">0–9</span>
                </div>
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {Array.from({ length: 10 }, (_, digit) => {
                      const vals = byHead[String(digit)];
                      return (
                        <tr key={digit}>
                          <td className="py-1.5 px-3 w-12 font-mono font-bold text-red-700 dark:text-red-400 bg-slate-50/60 dark:bg-slate-800/40 border-r border-slate-100 dark:border-slate-800">
                            Đầu {digit}
                          </td>
                          <td className="py-1.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {vals.length > 0 ? vals.join(', ') : <span className="text-slate-300 dark:text-slate-600">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderMbTable = (draws: DrawResult[]) => {
    const draw = draws[0];
    if (!draw) {
      return (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-500 dark:text-slate-400">
          Chưa có kết quả XSKT Miền Bắc ngày này.
        </div>
      );
    }
    const prizes = draw.prizes_json as XsktPrizes;
    const { byHead, byTail } = buildHeadTailTable(prizes);
    const weekdayLabel = WEEKDAY_LABELS[new Date(`${draw.draw_date}T12:00:00+07:00`).getDay()];

    const rows: { label: string; nums: string[]; cols: string; isSpecial?: boolean }[] = [
      { label: 'Đặc Biệt', nums: prizes.db, cols: 'grid-cols-1', isSpecial: true },
      { label: 'Giải Nhất', nums: prizes.g1, cols: 'grid-cols-1' },
      { label: 'Giải Nhì', nums: prizes.g2, cols: 'grid-cols-2' },
      { label: 'Giải Ba', nums: prizes.g3, cols: 'grid-cols-3' },
      { label: 'Giải Tư', nums: prizes.g4, cols: 'grid-cols-2 sm:grid-cols-4' },
      { label: 'Giải Năm', nums: prizes.g5, cols: 'grid-cols-3' },
      { label: 'Giải Sáu', nums: prizes.g6, cols: 'grid-cols-3' },
      { label: 'Giải Bảy', nums: prizes.g7, cols: 'grid-cols-4' },
    ];

    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-3.5 sm:px-4 py-3 sm:py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                XSKT Miền Bắc ({draw.station_name}) — {weekdayLabel}, ngày {formatDateVN(draw.draw_date)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                27 giải thưởng · Mã ký hiệu ĐB:{' '}
                <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                  {(prizes.symbols || []).join(' · ')}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void copyOrShareText(
                    'Kết quả XSKT Miền Bắc',
                    formatXsktShareText([draw], 'XSKT Miền Bắc'),
                    'COPY'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Sao chép nhanh kết quả XSMB"
              >
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sao chép KQ</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyOrShareText(
                    'Kết quả XSKT Miền Bắc',
                    formatXsktShareText([draw], 'XSKT Miền Bắc'),
                    'SHARE'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Chia sẻ kết quả XSMB"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
              {onSaveToTicketBook && (
                <button
                  onClick={() => onSaveToTicketBook('XSKT_MB', draw.station_code)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Ticket className="w-3.5 h-3.5" />
                  Lưu tờ vé Miền Bắc
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {rows.map((r) => (
              <div
                key={r.label}
                className={`flex items-center ${r.isSpecial ? 'bg-amber-50/50 dark:bg-amber-950/25' : ''}`}
              >
                <div
                  className={`w-24 sm:w-32 shrink-0 px-3 sm:px-4 py-3 text-xs font-semibold border-r border-slate-200 dark:border-slate-800 ${
                    r.isSpecial ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {r.label}
                </div>
                <div className={`flex-1 grid ${r.cols} gap-y-2 gap-x-2 sm:gap-x-3 px-2.5 sm:px-4 py-3 text-center`}>
                  {r.nums.map((n, idx) => (
                    <NumberCell key={idx} value={n} mode={viewMode} isSpecial={r.isSpecial} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bảng Đầu & Đuôi Lô tô Miền Bắc */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-900 dark:text-white">
              Bảng Đầu Lô tô (0–9) — XSMB {formatDateVN(draw.draw_date)}
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {Array.from({ length: 10 }, (_, d) => (
                  <tr key={d}>
                    <td className="py-2 px-3.5 w-16 font-mono font-bold text-red-700 dark:text-red-400 bg-slate-50/60 dark:bg-slate-800/40 border-r border-slate-100 dark:border-slate-800">
                      Đầu {d}
                    </td>
                    <td className="py-2 px-3.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {byHead[String(d)].length > 0 ? byHead[String(d)].join(', ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-900 dark:text-white">
              Bảng Đuôi Lô tô (0–9) — XSMB {formatDateVN(draw.draw_date)}
            </div>
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {Array.from({ length: 10 }, (_, d) => (
                  <tr key={d}>
                    <td className="py-2 px-3.5 w-16 font-mono font-bold text-amber-800 dark:text-amber-300 bg-slate-50/60 dark:bg-slate-800/40 border-r border-slate-100 dark:border-slate-800">
                      Đuôi {d}
                    </td>
                    <td className="py-2 px-3.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {byTail[String(d)].length > 0 ? byTail[String(d)].join(', ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Thanh điều hướng sản phẩm & chế độ xem số (2 hàng rõ ràng, không bao giờ bị che tab) */}
      <div className="flex flex-col gap-2.5 bg-white dark:bg-slate-900 p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800">
        {/* Hàng 1: 6 tab chức năng đầy đủ, thoáng rộng */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-2.5 border-b border-slate-100 dark:border-slate-800">
          {(
            [
              { id: 'MN', label: 'Miền Nam' },
              { id: 'MT', label: 'Miền Trung' },
              { id: 'MB', label: 'Miền Bắc' },
              { id: 'VIETLOTT', label: 'Vietlott' },
              { id: 'CHECKER', label: 'Dò vé thông minh' },
              { id: 'ARCHIVE', label: 'Kho lưu trữ' },
            ] as { id: SubTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === t.id
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Hàng 2: Chọn ngày, chế độ hiển thị số & nút đồng bộ */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(activeTab === 'MN' || activeTab === 'MT' || activeTab === 'MB') && (
              <>
                <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  <select
                    value={
                      activeTab === 'MN'
                        ? selectedMnDate
                        : activeTab === 'MT'
                        ? selectedMtDate
                        : selectedMbDate
                    }
                    onChange={(e) => {
                      if (activeTab === 'MN') setSelectedMnDate(e.target.value);
                      else if (activeTab === 'MT') setSelectedMtDate(e.target.value);
                      else setSelectedMbDate(e.target.value);
                    }}
                    aria-label="Chọn ngày mở thưởng"
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  >
                    {(activeTab === 'MN' ? mnDates : activeTab === 'MT' ? mtDates : mbDates)
                      .slice(0, 30)
                      .map((iso) => {
                        const wd = WEEKDAY_LABELS[new Date(`${iso}T12:00:00+07:00`).getDay()];
                        return (
                          <option key={iso} value={iso}>
                            {formatDateVN(iso)} ({wd})
                          </option>
                        );
                      })}
                  </select>
                </div>

                <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
                  {(
                    [
                      { id: 'FULL', label: 'Đầy đủ' },
                      { id: 'LAST_2', label: '2 số cuối' },
                      { id: 'LAST_3', label: '3 số cuối' },
                    ] as { id: NumberViewMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setViewMode(m.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        viewMode === m.id
                          ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <button
              type="button"
              onClick={() => setShowAutoSyncModal(true)}
              title="Xem lịch tự động lấy kết quả xổ số hàng ngày"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarClock
                className={`w-3.5 h-3.5 ${
                  syncStatus.autoSyncEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400'
                }`}
              />
              <span className="hidden sm:inline">Tự động hàng ngày</span>
              <span className="sm:hidden">Tự động</span>
            </button>

            <button
              type="button"
              disabled={syncStatus.syncing}
              onClick={async () => {
                await lotteryFeedService.syncRealResults(true);
                showToast('Đã đồng bộ kết quả xổ số mới nhất!', 'success');
              }}
              title={
                syncStatus.lastSyncedAt
                  ? `Nguồn: ${syncStatus.sources.join(' · ')} · Cập nhật lúc ${new Date(syncStatus.lastSyncedAt).toLocaleTimeString('vi-VN')}`
                  : 'Tải kết quả mở thưởng mới nhất'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-brand ${syncStatus.syncing ? 'animate-spin' : ''}`} />
              {syncStatus.syncing ? 'Đang đồng bộ...' : 'Cập nhật KQ thật'}
            </button>
          </div>
        </div>
      </div>

      <AutoSyncStatusModal
        open={showAutoSyncModal}
        onClose={() => setShowAutoSyncModal(false)}
      />

      {/* TAB 1, 2, 3: XSKT 3 MIỀN */}
      {activeTab === 'MN' && renderMultiStationTable(mnDraws, 'XSKT Miền Nam')}
      {activeTab === 'MT' && renderMultiStationTable(mtDraws, 'XSKT Miền Trung')}
      {activeTab === 'MB' && renderMbTable(mbDraws)}

      {/* TAB 4: VIETLOTT */}
      {activeTab === 'VIETLOTT' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  { id: 'POWER_655', label: 'Power 6/55' },
                  { id: 'MEGA_645', label: 'Mega 6/45' },
                  { id: 'MAX_3D', label: 'Max 3D / 3D+' },
                  { id: 'KENO', label: 'Keno (8-10 phút)' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  onClick={() => setVietlottSub(g.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    vietlottSub === g.id
                      ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            {onSaveToTicketBook && (
              <button
                onClick={() => onSaveToTicketBook(vietlottSub)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Ticket className="w-3.5 h-3.5" />
                Lưu vé {getGameLabel(vietlottSub)}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4">
            {vietlottDraws.map((draw) => {
              const vp = draw.prizes_json as VietlottPrizes;
              const wd = WEEKDAY_LABELS[new Date(`${draw.draw_date}T12:00:00+07:00`).getDay()];
              return (
                <div
                  key={draw.id}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        {draw.station_name} · Kỳ quay {draw.draw_period}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {wd}, ngày {formatDateVN(draw.draw_date)} · Công bố {draw.published_at.slice(11, 16)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {draw.jackpot1 && (
                        <div className="text-right">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {draw.game_type === 'POWER_655' ? 'Jackpot 1 tích lũy' : 'Giá trị Jackpot'}
                          </p>
                          <p className="text-lg font-extrabold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                            {formatBillionVND(draw.jackpot1)}
                          </p>
                          {draw.jackpot2 && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                              Jackpot 2: {formatBillionVND(draw.jackpot2)}
                            </p>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void copyOrShareText(
                            `Kết quả ${draw.station_name}`,
                            formatVietlottShareText(draw),
                            'COPY'
                          )
                        }
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors shrink-0 cursor-pointer"
                        title="Sao chép kết quả kỳ quay này"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Mega 6/45 & Power 6/55 */}
                  {(draw.game_type === 'MEGA_645' || draw.game_type === 'POWER_655') && (
                    <div className="pt-4 flex flex-wrap items-center gap-2 sm:gap-2.5">
                      {vp.numbers.map((b, i) => (
                        <span
                          key={i}
                          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-brand text-white font-mono font-bold text-sm sm:text-base flex items-center justify-center tabular-nums shadow-xs"
                        >
                          {b}
                        </span>
                      ))}
                      {vp.specialBall && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600 font-bold px-1">|</span>
                          <span
                            title="Bóng đặc biệt (Jackpot 2)"
                            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-amber-500 text-slate-950 font-mono font-extrabold text-sm sm:text-base flex items-center justify-center tabular-nums ring-2 ring-amber-200 dark:ring-amber-700/60"
                          >
                            {vp.specialBall}
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Max 3D */}
                  {vp.max3d && (
                    <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-center">
                      <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                        <p className="text-xs font-semibold text-red-700 dark:text-red-400">Giải Đặc Biệt</p>
                        <p className="mt-1.5 text-lg font-extrabold font-mono text-red-700 dark:text-red-400 tabular-nums">
                          {vp.max3d.db.join(' · ')}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Giải Nhất (4 số)</p>
                        <p className="mt-1.5 text-sm font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                          {vp.max3d.g1.join(' · ')}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Giải Nhì (6 số)</p>
                        <p className="mt-1.5 text-sm font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                          {vp.max3d.g2.join(' · ')}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Giải Ba (8 số)</p>
                        <p className="mt-1.5 text-sm font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                          {vp.max3d.g3.join(' · ')}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Keno 20 bóng + Lớn/Nhỏ & Chẵn/Lẻ */}
                  {draw.game_type === 'KENO' && (
                    <div className="pt-4 space-y-3">
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                        {vp.numbers.map((b, i) => (
                          <span
                            key={i}
                            className="h-9 rounded-lg bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-slate-700 text-white font-mono font-bold text-sm flex items-center justify-center tabular-nums"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                      {vp.kenoStats && (
                        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-slate-600 dark:text-slate-400 pt-1">
                          <span>
                            Lớn/Nhỏ:{' '}
                            <strong className="text-red-700 dark:text-red-400">{vp.kenoStats.bigSmallLabel}</strong> (
                            {vp.kenoStats.bigCount} Lớn / {vp.kenoStats.smallCount} Nhỏ)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Chẵn/Lẻ:{' '}
                            <strong className="text-amber-700 dark:text-amber-400">{vp.kenoStats.evenOddLabel}</strong> (
                            {vp.kenoStats.evenCount} Chẵn / {vp.kenoStats.oddCount} Lẻ)
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: CÔNG CỤ DÒ VÉ SỐ THÔNG MINH */}
      {activeTab === 'CHECKER' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          <form
            onSubmit={handleRunTicketCheck}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSearch className="w-5 h-5 text-brand" />
                Dò vé số tự động &amp; tính thuế TNCN
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Hỗ trợ dò cùng lúc nhiều vé (mỗi vé một dòng). Tự động tính thuế TNCN 10% phần vượt 10 triệu đồng.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Loại hình</label>
                <select
                  value={checkerGame}
                  onChange={(e) => {
                    const g = e.target.value as GameType;
                    setCheckerGame(g);
                    setCheckerResults(null);
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                >
                  <option value="XSKT_MN">XSKT Miền Nam</option>
                  <option value="XSKT_MT">XSKT Miền Trung</option>
                  <option value="XSKT_MB">XSKT Miền Bắc</option>
                  <option value="MEGA_645">Vietlott Mega 6/45</option>
                  <option value="POWER_655">Vietlott Power 6/55</option>
                  <option value="MAX_3D">Vietlott Max 3D</option>
                  <option value="KENO">Vietlott Keno</option>
                </select>
              </div>

              {checkerGame.startsWith('XSKT') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Ngày mở thưởng</label>
                  <select
                    value={checkerDate}
                    onChange={(e) => setCheckerDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {mnDates.slice(0, 30).map((iso) => (
                      <option key={iso} value={iso}>
                        {formatDateVN(iso)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {checkerGame.startsWith('XSKT') ? 'Chọn nhà đài' : 'Chọn kỳ quay'}
              </label>
              <select
                value={activeCheckerDraw?.id || ''}
                onChange={(e) => {
                  const chosen = checkerAvailableDraws.find((d) => d.id === e.target.value);
                  if (chosen) setCheckerStation(chosen.id);
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {checkerAvailableDraws.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.station_name} — {d.draw_period} ({formatDateVN(d.draw_date)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nhập dãy số vé (nhiều vé mỗi dòng 1 vé)
                </label>
                {activeCheckerDraw && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeCheckerDraw.region === 'VIETLOTT') {
                        const vp = activeCheckerDraw.prizes_json as VietlottPrizes;
                        if (vp.max3d) setCheckerInput(vp.max3d.db[0]);
                        else setCheckerInput(vp.numbers.slice(0, 6).join(' '));
                      } else {
                        const xp = activeCheckerDraw.prizes_json as XsktPrizes;
                        const db = xp.db[0] || '';
                        const g8 = xp.g8?.[0] || xp.g7[0] || '68';
                        setCheckerInput(`${db}\n1234${g8}\n999999`);
                      }
                    }}
                    className="text-[11px] font-semibold text-brand hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Điền thử vé trúng mẫu
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                value={checkerInput}
                onChange={(e) => setCheckerInput(e.target.value)}
                placeholder={
                  checkerGame.startsWith('XSKT')
                    ? 'VD:\n482968\n109279'
                    : 'VD: 04 12 23 31 40 44'
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500/20"
              />
            </div>

            {checkerError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{checkerError}</p>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-brand hover:opacity-95 text-white font-semibold text-sm transition-opacity"
            >
              Dò kết quả ngay
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
              Kết quả đối chiếu chi tiết
            </h3>
            {!checkerResults ? (
              <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-sm">
                Nhập dãy số vé bên trái (hoặc bấm "Điền thử vé trúng mẫu") để hệ thống đối chiếu toàn bộ hạng giải và tính thuế TNCN.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-2">
                {checkerResults.map((res, idx) => (
                  <div key={idx} className="py-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {res.matched ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                        )}
                        <span className="font-mono font-bold text-base text-slate-900 dark:text-white tabular-nums">
                          {res.ticketNumber}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          res.matched ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {res.matched ? `TRÚNG ${res.matches.length} HẠNG GIẢI` : 'Chưa trúng thưởng'}
                      </span>
                    </div>

                    {res.matched && (
                      <div className="mt-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3.5 space-y-2 text-xs">
                        {res.matches.map((m, mi) => (
                          <div key={mi} className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {m.tier} (Khớp <span className="font-mono text-red-700 dark:text-red-400">{m.matchedNumber}</span>)
                            </span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                              {formatVND(m.grossPrize)}
                            </span>
                          </div>
                        ))}
                        <div className="border-t border-emerald-200 dark:border-emerald-800/60 pt-2 mt-2 grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Tổng trước thuế</span>
                            <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                              {formatVND(res.totalGross)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Thuế TNCN (10% &gt; 10tr)</span>
                            <span className="font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                              -{formatVND(res.totalTax)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500 dark:text-slate-400 block">Thực nhận</span>
                            <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {formatVND(res.totalNet)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: KHO LƯU TRỮ LỊCH SỬ (ARCHIVE EXPLORER) */}
      {activeTab === 'ARCHIVE' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
                  Kho lưu trữ kết quả lịch sử ({totalStoredDraws.toLocaleString('vi-VN')} kỳ từ{' '}
                  {formatDateVN(syncStatus.historyFromDate || '2010-01-01')})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {syncStatus.deepHistoryLoading
                    ? 'Đang nạp đầy đủ bộ dữ liệu lịch sử 2010–2024 (hơn 44.600 kỳ)...'
                    : 'Lọc theo khoảng ngày từ 01/01/2010 đến nay, thứ trong tuần, nhà đài hoặc mã kỳ Vietlott và xuất CSV/Excel.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={handleExportArchiveCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Xuất CSV ({archiveMatches.length.toLocaleString('vi-VN')})
                </button>
                <button
                  onClick={handleExportArchiveExcel}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                  Xuất Excel (.xls)
                  {!isPro && <Crown className="w-3.5 h-3.5 text-amber-400 dark:text-amber-600" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <select
                value={archRegion}
                onChange={(e) => {
                  setArchRegion(e.target.value as LotteryRegion | 'ALL');
                  setArchStation('ALL');
                }}
                aria-label="Lọc khu vực"
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Tất cả khu vực</option>
                <option value="MN">Miền Nam</option>
                <option value="MT">Miền Trung</option>
                <option value="MB">Miền Bắc</option>
                <option value="VIETLOTT">Vietlott</option>
              </select>

              <select
                value={archStation}
                onChange={(e) => setArchStation(e.target.value)}
                aria-label="Lọc nhà đài"
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Tất cả nhà đài</option>
                {ALL_STATIONS.filter((s) => archRegion === 'ALL' || s.region === archRegion).map(
                  (s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  )
                )}
              </select>

              <select
                value={archWeekday}
                onChange={(e) =>
                  setArchWeekday(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                aria-label="Lọc thứ trong tuần"
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">Mọi thứ trong tuần</option>
                {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
                  <option key={wd} value={wd}>
                    {WEEKDAY_LABELS[wd]}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={archDateFrom}
                onChange={(e) => setArchDateFrom(e.target.value)}
                aria-label="Từ ngày"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 px-2.5 py-2 text-xs font-mono"
              />
              <input
                type="date"
                value={archDateTo}
                onChange={(e) => setArchDateTo(e.target.value)}
                aria-label="Đến ngày"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 px-2.5 py-2 text-xs font-mono"
              />

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={archPeriodQuery}
                  onChange={(e) => setArchPeriodQuery(e.target.value)}
                  placeholder="Mã kỳ (#012...) / đài"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 pl-8 pr-2.5 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[600px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                  <th className="py-2.5 px-4">Ngày quay</th>
                  <th className="py-2.5 px-4">Thứ</th>
                  <th className="py-2.5 px-4">Nhà đài / Sản phẩm</th>
                  <th className="py-2.5 px-4">Mã kỳ</th>
                  <th className="py-2.5 px-4">Giải Đặc Biệt / Bộ số</th>
                  <th className="py-2.5 px-4 text-right">Jackpot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {archiveRows.map((r) => {
                  const wd = WEEKDAY_LABELS[new Date(`${r.draw_date}T12:00:00+07:00`).getDay()];
                  let mainStr = '';
                  if (r.region === 'VIETLOTT') {
                    const vp = r.prizes_json as VietlottPrizes;
                    mainStr = vp.max3d
                      ? `ĐB: ${vp.max3d.db.join(' - ')}`
                      : vp.numbers.slice(0, 8).join(' - ') +
                        (vp.numbers.length > 8 ? ' ...' : '') +
                        (vp.specialBall ? ` | ĐB ${vp.specialBall}` : '');
                  } else {
                    mainStr = (r.prizes_json as XsktPrizes).db?.[0] || '';
                  }
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatDateVN(r.draw_date)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{wd}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {r.station_name}
                        <span className="text-slate-400 dark:text-slate-500 font-normal ml-1.5">· {r.region}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {r.draw_period}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-red-700 dark:text-red-400 tabular-nums">
                        {mainStr}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                        {r.jackpot1 ? formatBillionVND(r.jackpot1) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              Đang hiển thị{' '}
              <strong className="text-slate-900 dark:text-white">
                {archiveRows.length.toLocaleString('vi-VN')}
              </strong>{' '}
              / {archiveMatches.length.toLocaleString('vi-VN')} kỳ khớp bộ lọc
            </span>
            {archiveRows.length < archiveMatches.length && (
              <button
                type="button"
                onClick={() => setArchVisibleCount((c) => c + 50)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Xem thêm 50 kỳ
              </button>
            )}
          </div>
        </div>
      )}

      {/* Vị trí hiển thị quảng cáo (Tự động ẩn với Gói Pro) */}
      <AdSlotBanner isPro={isPro} onOpenPro={onOpenPro} slotId="xosovn-results-main" />
    </div>
  );
};
