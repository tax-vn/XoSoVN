import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Radio,
  Sparkles,
  Ticket,
  Trophy,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import { formatBillionVND, formatDateVN } from '../constants/lotterySchedule';
import { lotteryFeedService } from '../services/lotteryFeed/lotteryFeedService';
import { ticketBookService } from '../services/ticketBookService/ticketBookService';
import { XsktPrizes } from '../types/lottery';

interface TodaySummaryStripProps {
  onJumpToResultTab: (tab: 'MN' | 'MT' | 'MB' | 'VIETLOTT' | 'CHECKER') => void;
  onOpenLive: () => void;
  onOpenTickets: () => void;
  onOpenAnalytics: () => void;
}

interface NextDrawInfo {
  label: string;
  timeText: string;
  countdown: string;
  isLiveNow: boolean;
}

function getVietnamClockParts(nowMs: number) {
  const vn = new Date(nowMs + 7 * 3600 * 1000);
  return {
    hours: vn.getUTCHours(),
    minutes: vn.getUTCMinutes(),
    seconds: vn.getUTCSeconds(),
  };
}

function computeNextDraw(nowMs: number): NextDrawInfo {
  const { hours, minutes, seconds } = getVietnamClockParts(nowMs);
  const currentSec = hours * 3600 + minutes * 60 + seconds;

  const schedule = [
    { label: 'XSKT Miền Nam', startMin: 16 * 60 + 15, endMin: 16 * 60 + 40, timeText: '16:15' },
    { label: 'XSKT Miền Trung', startMin: 17 * 60 + 15, endMin: 17 * 60 + 40, timeText: '17:15' },
    { label: 'Vietlott Quay số', startMin: 18 * 60, endMin: 18 * 60 + 14, timeText: '18:00' },
    { label: 'XSKT Miền Bắc', startMin: 18 * 60 + 15, endMin: 18 * 60 + 35, timeText: '18:15' },
  ];

  for (const s of schedule) {
    const startSec = s.startMin * 60;
    const endSec = s.endMin * 60;
    if (currentSec >= startSec && currentSec <= endSec) {
      return {
        label: s.label,
        timeText: s.timeText,
        countdown: 'ĐANG QUAY',
        isLiveNow: true,
      };
    }
    if (currentSec < startSec) {
      const diff = startSec - currentSec;
      const hh = String(Math.floor(diff / 3600)).padStart(2, '0');
      const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
      const ss = String(diff % 60).padStart(2, '0');
      return {
        label: s.label,
        timeText: s.timeText,
        countdown: `${hh}:${mm}:${ss}`,
        isLiveNow: false,
      };
    }
  }

  // Next day XSMN 16:15
  const nextDaySec = 24 * 3600 - currentSec + (16 * 60 + 15) * 60;
  const hh = String(Math.floor(nextDaySec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((nextDaySec % 3600) / 60)).padStart(2, '0');
  const ss = String(nextDaySec % 60).padStart(2, '0');
  return {
    label: 'XSKT Miền Nam (Ngày mai)',
    timeText: '16:15',
    countdown: `${hh}:${mm}:${ss}`,
    isLiveNow: false,
  };
}

export const TodaySummaryStrip: React.FC<TodaySummaryStripProps> = ({
  onJumpToResultTab,
  onOpenLive,
  onOpenTickets,
  onOpenAnalytics,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    const unsub1 = lotteryFeedService.subscribe(() => setTick((t) => t + 1));
    const unsub2 = ticketBookService.subscribe(() => setTick((t) => t + 1));
    return () => {
      window.clearInterval(timer);
      unsub1();
      unsub2();
    };
  }, []);

  const nextDraw = useMemo(() => computeNextDraw(nowMs), [nowMs]);

  const latestSpecials = useMemo(() => {
    void tick;
    const mnDates = lotteryFeedService.getAvailableDates('MN');
    const mtDates = lotteryFeedService.getAvailableDates('MT');
    const mbDates = lotteryFeedService.getAvailableDates('MB');

    const mnDraw = mnDates[0]
      ? lotteryFeedService.getXsktByRegionAndDate('MN', mnDates[0])[0]
      : undefined;
    const mtDraw = mtDates[0]
      ? lotteryFeedService.getXsktByRegionAndDate('MT', mtDates[0])[0]
      : undefined;
    const mbDraw = mbDates[0]
      ? lotteryFeedService.getXsktByRegionAndDate('MB', mbDates[0])[0]
      : undefined;

    return [
      {
        region: 'MN' as const,
        tag: 'MN',
        station: mnDraw?.station_name || 'Miền Nam',
        date: mnDraw ? formatDateVN(mnDraw.draw_date).slice(0, 5) : '--/--',
        db: (mnDraw?.prizes_json as XsktPrizes | undefined)?.db?.[0] || '------',
      },
      {
        region: 'MT' as const,
        tag: 'MT',
        station: mtDraw?.station_name || 'Miền Trung',
        date: mtDraw ? formatDateVN(mtDraw.draw_date).slice(0, 5) : '--/--',
        db: (mtDraw?.prizes_json as XsktPrizes | undefined)?.db?.[0] || '------',
      },
      {
        region: 'MB' as const,
        tag: 'MB',
        station: mbDraw?.station_name || 'Miền Bắc',
        date: mbDraw ? formatDateVN(mbDraw.draw_date).slice(0, 5) : '--/--',
        db: (mbDraw?.prizes_json as XsktPrizes | undefined)?.db?.[0] || '-----',
      },
    ];
  }, [tick]);

  const jackpots = useMemo(() => {
    void tick;
    return lotteryFeedService.getLatestJackpots();
  }, [tick]);

  const ticketStats = useMemo(() => {
    void tick;
    const all = ticketBookService.getSavedTickets();
    return {
      total: all.length,
      waiting: all.filter((t) => t.check_status === 'WAITING').length,
      won: all.filter((t) => t.check_status === 'WON').length,
    };
  }, [tick]);

  return (
    <section
      aria-label="Tổng quan nhanh hôm nay"
      className="mb-4 sm:mb-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3"
    >
      {/* 1. Đếm ngược kỳ quay tiếp theo */}
      <button
        type="button"
        onClick={onOpenLive}
        className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 hover:border-red-300 dark:hover:border-red-800 transition-colors flex flex-col justify-between gap-2 cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {nextDraw.isLiveNow ? (
              <Radio className="w-3.5 h-3.5 text-red-600 animate-pulse" />
            ) : (
              <Clock className="w-3.5 h-3.5 text-brand" />
            )}
            Kỳ quay kế tiếp
          </span>
          <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {nextDraw.timeText}
          </span>
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
            {nextDraw.label}
          </p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              className={`font-mono text-xl font-extrabold tabular-nums tracking-tight ${
                nextDraw.isLiveNow
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {nextDraw.countdown}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand">
              Xem Live
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </button>

      {/* 2. Giải Đặc Biệt 3 miền gần nhất */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            Đặc Biệt 3 Miền
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">Chạm để xem</span>
        </div>
        <div className="space-y-1">
          {latestSpecials.map((item) => (
            <button
              key={item.region}
              type="button"
              onClick={() => onJumpToResultTab(item.region)}
              className="w-full flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5 -mx-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                <strong className="font-bold text-slate-900 dark:text-white mr-1">
                  {item.tag}
                </strong>
                {item.station}
              </span>
              <span className="font-mono text-xs font-extrabold text-brand tabular-nums shrink-0">
                {item.db}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Jackpot Vietlott hiện tại */}
      <button
        type="button"
        onClick={() => onJumpToResultTab('VIETLOTT')}
        className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 hover:border-amber-400 dark:hover:border-amber-700 transition-colors flex flex-col justify-between gap-2 cursor-pointer"
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Jackpot Vietlott
          </span>
          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            Chi tiết
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-400">Power 6/55 J1</span>
            <span className="font-mono text-base font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
              {formatBillionVND(jackpots.power655J1)}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-400">Mega 6/45</span>
            <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatBillionVND(jackpots.mega645)}
            </span>
          </div>
        </div>
      </button>

      {/* 4. Sổ lưu vé & Tác vụ nhanh */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Ticket className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Sổ vé của bạn
          </span>
          {ticketStats.won > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3 h-3" />
              {ticketStats.won} vé trúng
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-4 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Đang chờ: </span>
            <strong className="font-mono text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
              {ticketStats.waiting}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Tổng lưu: </span>
            <strong className="font-mono text-sm font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {ticketStats.total}
            </strong>
          </div>
        </div>
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onOpenTickets}
            className="flex-1 py-1.5 px-2 rounded-lg bg-brand-soft text-brand text-[11px] font-bold hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
          >
            Mở Sổ vé
          </button>
          <button
            type="button"
            onClick={() => onJumpToResultTab('CHECKER')}
            className="flex-1 py-1.5 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            Dò vé nhanh
          </button>
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="py-1.5 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            title="Mở Thống kê & AI"
          >
            AI
          </button>
        </div>
      </div>
    </section>
  );
};
