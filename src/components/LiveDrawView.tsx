import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  Radio,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  formatBillionVND,
  formatDateISO,
  formatDateVN,
  getStationsByWeekday,
  getVietnamNow,
} from '../constants/lotterySchedule';
import {
  buildHeadTailTable,
  getLiveScheduleStatuses,
  lotteryFeedService,
  playDrawLockChime,
} from '../services/lotteryFeed/lotteryFeedService';
import { DrawResult, VietlottPrizes, XsktPrizes } from '../types/lottery';

type LiveTab = 'MN' | 'MT' | 'MB' | 'VIETLOTT';

const POLL_INTERVAL_SECONDS = 15;

interface PrizeTierSpec {
  key: keyof XsktPrizes;
  label: string;
  digits: number;
  slots: number;
  isSpecial?: boolean;
  cols?: string;
}

const MN_MT_TIERS: PrizeTierSpec[] = [
  { key: 'g8', label: 'Giải 8', digits: 2, slots: 1 },
  { key: 'g7', label: 'Giải 7', digits: 3, slots: 1 },
  { key: 'g6', label: 'Giải 6', digits: 4, slots: 3 },
  { key: 'g5', label: 'Giải 5', digits: 4, slots: 1 },
  { key: 'g4', label: 'Giải 4', digits: 5, slots: 7 },
  { key: 'g3', label: 'Giải 3', digits: 5, slots: 2 },
  { key: 'g2', label: 'Giải 2', digits: 5, slots: 1 },
  { key: 'g1', label: 'Giải 1', digits: 5, slots: 1 },
  { key: 'db', label: 'Đặc Biệt', digits: 6, slots: 1, isSpecial: true },
];

const MB_TIERS: (PrizeTierSpec & { cols: string })[] = [
  { key: 'db', label: 'Đặc Biệt', slots: 1, digits: 5, cols: 'grid-cols-1', isSpecial: true },
  { key: 'g1', label: 'Giải Nhất', slots: 1, digits: 5, cols: 'grid-cols-1' },
  { key: 'g2', label: 'Giải Nhì', slots: 2, digits: 5, cols: 'grid-cols-2' },
  { key: 'g3', label: 'Giải Ba', slots: 6, digits: 5, cols: 'grid-cols-3' },
  { key: 'g4', label: 'Giải Tư', slots: 4, digits: 4, cols: 'grid-cols-4' },
  { key: 'g5', label: 'Giải Năm', slots: 6, digits: 4, cols: 'grid-cols-3' },
  { key: 'g6', label: 'Giải Sáu', slots: 3, digits: 3, cols: 'grid-cols-3' },
  { key: 'g7', label: 'Giải Bảy', slots: 4, digits: 2, cols: 'grid-cols-4' },
];

// Thứ tự quay chính thức XSKT Miền Bắc: Giải Nhất -> Nhì -> Ba -> Tư -> Năm -> Sáu -> Bảy -> Đặc Biệt
const MB_DRAW_ORDER: PrizeTierSpec[] = [
  MB_TIERS[1],
  MB_TIERS[2],
  MB_TIERS[3],
  MB_TIERS[4],
  MB_TIERS[5],
  MB_TIERS[6],
  MB_TIERS[7],
  MB_TIERS[0],
];

function findActiveSpinningSlotKey(
  prizes: XsktPrizes | undefined,
  drawOrder: PrizeTierSpec[]
): string | null {
  for (const tier of drawOrder) {
    const arr = (prizes?.[tier.key] as string[] | undefined) || [];
    for (let i = 0; i < tier.slots; i++) {
      if (!arr[i]) {
        return `${tier.key}-${i}`;
      }
    }
  }
  return null;
}

const RollingPrizeDigits: React.FC<{
  digits: number;
  tick: number;
  seed: number;
  isSpecial?: boolean;
}> = ({ digits, tick, seed, isSpecial }) => {
  const renderedDigits = Array.from({ length: digits }, (_, idx) => {
    const val = Math.abs((tick * 7 + seed * 13 + idx * 19 + ((tick + idx) % 3) * 5)) % 10;
    return val;
  });

  return (
    <span
      title="Đang quay số trực tiếp"
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono tabular-nums select-none ${
        isSpecial
          ? 'border-red-400/90 dark:border-red-500/80 bg-red-50/90 dark:bg-red-950/60 text-red-600 dark:text-red-300 text-base sm:text-lg font-extrabold'
          : 'border-amber-400/80 dark:border-amber-500/70 bg-amber-50/90 dark:bg-amber-950/55 text-amber-700 dark:text-amber-300 text-sm sm:text-base font-extrabold'
      }`}
    >
      <Loader2
        className={`w-3 h-3 animate-spin shrink-0 ${
          isSpecial ? 'text-red-500 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
        }`}
      />
      <span className="inline-flex items-center tracking-wider">
        {renderedDigits.map((d, idx) => (
          <span key={idx} className="inline-block w-[1.05ch] text-center">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
};

const WaitingPrizePlaceholder: React.FC<{ digits: number; isSpecial?: boolean }> = ({
  digits,
  isSpecial,
}) => (
  <span
    title="Đang chờ đến lượt quay"
    className={`inline-flex items-center justify-center font-mono tracking-[0.2em] animate-pulse select-none ${
      isSpecial
        ? 'text-red-400/70 dark:text-red-500/60 text-sm'
        : 'text-slate-400 dark:text-slate-500 text-xs'
    }`}
  >
    {'•'.repeat(digits)}
  </span>
);

function getInitialLiveTab(): LiveTab {
  const statuses = getLiveScheduleStatuses(getVietnamNow());
  const active = statuses.find((s) => s.state === 'LIVE');
  if (active) return active.id;
  return 'MN';
}

function collectPrizeSignatureMap(draws: DrawResult[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const d of draws) {
    if (d.region === 'VIETLOTT') {
      const vp = d.prizes_json as VietlottPrizes;
      (vp.numbers || []).forEach((n, idx) => {
        map[`${d.game_type}-${d.draw_date}-n-${idx}`] = n;
      });
      if (vp.specialBall) {
        map[`${d.game_type}-${d.draw_date}-sp`] = vp.specialBall;
      }
    } else {
      const xp = d.prizes_json as XsktPrizes;
      (['g8', 'g7', 'g6', 'g5', 'g4', 'g3', 'g2', 'g1', 'db'] as (keyof XsktPrizes)[]).forEach(
        (tier) => {
          const arr = (xp[tier] as string[] | undefined) || [];
          arr.forEach((val, idx) => {
            if (val) {
              map[`${d.station_code}-${d.draw_date}-${tier}-${idx}`] = val;
            }
          });
        }
      );
    }
  }
  return map;
}

export const LiveDrawView: React.FC = () => {
  const [vnNow, setVnNow] = useState(getVietnamNow());
  const [activeTab, setActiveTab] = useState<LiveTab>(getInitialLiveTab);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [feedTick, setFeedTick] = useState(0);
  const [manualSyncing, setManualSyncing] = useState(false);
  const [pollCountdown, setPollCountdown] = useState(POLL_INTERVAL_SECONDS);
  const [headTailStationIdx, setHeadTailStationIdx] = useState(0);
  const [flashKeys, setFlashKeys] = useState<Set<string>>(new Set());
  const [spinTick, setSpinTick] = useState(0);

  const prevSignatureRef = useRef<Record<string, string> | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Đăng ký nhận dữ liệu mới từ lotteryFeedService
  useEffect(() => {
    const unsub = lotteryFeedService.subscribe(() => setFeedTick((t) => t + 1));
    return unsub;
  }, []);

  // Cập nhật đồng hồ UTC+7 mỗi giây
  useEffect(() => {
    const id = window.setInterval(() => setVnNow(getVietnamNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const scheduleStatuses = useMemo(() => getLiveScheduleStatuses(vnNow), [vnNow]);
  const anyRegionLive = useMemo(
    () => scheduleStatuses.some((s) => s.state === 'LIVE'),
    [scheduleStatuses]
  );
  const activeRegionStatus = useMemo(
    () => scheduleStatuses.find((s) => s.id === activeTab) || scheduleStatuses[0],
    [scheduleStatuses, activeTab]
  );

  const handleManualRefresh = useCallback(async () => {
    setManualSyncing(true);
    try {
      await lotteryFeedService.syncRealResults(true);
      setPollCountdown(POLL_INTERVAL_SECONDS);
    } finally {
      setManualSyncing(false);
    }
  }, []);

  // Reset đài đang xem Bảng Đầu Lô tô khi chuyển miền
  useEffect(() => {
    setHeadTailStationIdx(0);
  }, [activeTab]);

  void feedTick;
  const syncStatus = lotteryFeedService.getSyncStatus();
  const todayIso = formatDateISO(vnNow);
  const todayWeekday = vnNow.getDay();
  const jackpots = lotteryFeedService.getLatestJackpots();

  // Lấy dữ liệu thật cho miền MN / MT đang chọn
  const regionalBundle = useMemo(() => {
    if (activeTab !== 'MN' && activeTab !== 'MT') {
      return {
        displayDate: todayIso,
        isToday: false,
        isLiveInProgress: false,
        stations: [] as { code: string; name: string; draw?: DrawResult }[],
      };
    }

    const todayDraws = lotteryFeedService.getXsktByRegionAndDate(activeTab, todayIso);
    const todayScheduled = getStationsByWeekday(activeTab, todayWeekday);
    const regionIsLiveNow = activeRegionStatus.state === 'LIVE';

    if (todayDraws.length > 0) {
      const drawByCode = new Map(todayDraws.map((d) => [d.station_code, d]));
      const orderedStations: { code: string; name: string; draw?: DrawResult }[] = [];
      const seen = new Set<string>();

      for (const st of todayScheduled) {
        seen.add(st.code);
        orderedStations.push({ code: st.code, name: st.name, draw: drawByCode.get(st.code) });
      }
      for (const d of todayDraws) {
        if (!seen.has(d.station_code)) {
          orderedStations.push({ code: d.station_code, name: d.station_name, draw: d });
        }
      }

      const anyIncomplete = orderedStations.some(
        (s) => !s.draw || s.draw.status === 'LIVE' || (s.draw.prizes_json as XsktPrizes).db.length === 0
      );

      return {
        displayDate: todayIso,
        isToday: true,
        isLiveInProgress: regionIsLiveNow || anyIncomplete,
        stations: orderedStations,
      };
    }

    // Nếu đang trong giờ quay của chính miền này nhưng chưa về giải đầu tiên -> hiện khung trực tiếp hôm nay
    if (regionIsLiveNow) {
      return {
        displayDate: todayIso,
        isToday: true,
        isLiveInProgress: true,
        stations: todayScheduled.map((st) => ({
          code: st.code,
          name: st.name,
          draw: undefined as DrawResult | undefined,
        })),
      };
    }

    // Ngoài giờ quay và chưa có kết quả hôm nay -> hiển thị kỳ gần nhất có dữ liệu thật
    const dates = lotteryFeedService.getAvailableDates(activeTab);
    const latestDate = dates[0] || todayIso;
    const latestDraws = lotteryFeedService.getXsktByRegionAndDate(activeTab, latestDate);
    return {
      displayDate: latestDate,
      isToday: latestDate === todayIso,
      isLiveInProgress: false,
      stations: latestDraws.map((d) => ({
        code: d.station_code,
        name: d.station_name,
        draw: d,
      })),
    };
  }, [activeTab, todayIso, todayWeekday, activeRegionStatus.state, feedTick]);

  // Lấy dữ liệu thật cho Miền Bắc
  const mbBundle = useMemo(() => {
    const todayMb = lotteryFeedService.getXsktByRegionAndDate('MB', todayIso)[0];
    const mbScheduled = getStationsByWeekday('MB', todayWeekday)[0];
    const mbIsLiveNow = scheduleStatuses.find((s) => s.id === 'MB')?.state === 'LIVE';

    if (todayMb) {
      const prizes = todayMb.prizes_json as XsktPrizes;
      const incomplete = todayMb.status === 'LIVE' || prizes.db.length === 0;
      return {
        displayDate: todayIso,
        isToday: true,
        isLiveInProgress: mbIsLiveNow || incomplete,
        stationName: todayMb.station_name,
        draw: todayMb,
      };
    }

    if (mbIsLiveNow) {
      return {
        displayDate: todayIso,
        isToday: true,
        isLiveInProgress: true,
        stationName: mbScheduled?.name || 'Miền Bắc',
        draw: undefined as DrawResult | undefined,
      };
    }

    const dates = lotteryFeedService.getAvailableDates('MB');
    const latestDate = dates[0] || todayIso;
    const latestMb = lotteryFeedService.getXsktByRegionAndDate('MB', latestDate)[0];
    return {
      displayDate: latestDate,
      isToday: latestDate === todayIso,
      isLiveInProgress: false,
      stationName: latestMb?.station_name || mbScheduled?.name || 'Miền Bắc',
      draw: latestMb,
    };
  }, [todayIso, todayWeekday, scheduleStatuses, feedTick]);

  // Lấy dữ liệu thật cho Vietlott Power 6/55 & Mega 6/45
  const vietlottPowerLatest = useMemo(
    () => lotteryFeedService.getVietlottLatest('POWER_655', 1)[0],
    [feedTick]
  );
  const vietlottMegaLatest = useMemo(
    () => lotteryFeedService.getVietlottLatest('MEGA_645', 1)[0],
    [feedTick]
  );

  // Kiểm tra Vietlott hôm nay có đang quay (Power: T3/T5/T7, Mega: T4/T6/CN lúc 18:00)
  const isVietlottLiveWindow =
    scheduleStatuses.find((s) => s.id === 'VIETLOTT')?.state === 'LIVE';
  const isPowerSpinningNow =
    isVietlottLiveWindow &&
    [2, 4, 6].includes(todayWeekday) &&
    vietlottPowerLatest?.draw_date !== todayIso;
  const isMegaSpinningNow =
    isVietlottLiveWindow &&
    [0, 3, 5].includes(todayWeekday) &&
    vietlottMegaLatest?.draw_date !== todayIso;

  const isCurrentBoardSpinning =
    ((activeTab === 'MN' || activeTab === 'MT') && regionalBundle.isLiveInProgress) ||
    (activeTab === 'MB' && mbBundle.isLiveInProgress) ||
    (activeTab === 'VIETLOTT' && (isPowerSpinningNow || isMegaSpinningNow));

  const shouldAutoPoll = anyRegionLive || isCurrentBoardSpinning;

  // Đồng bộ ngay khi mở trang Quay trực tiếp hoặc khi bước vào khung quay
  useEffect(() => {
    void lotteryFeedService.syncRealResults(shouldAutoPoll);
  }, [shouldAutoPoll]);

  // Tự động kéo kết quả thật mỗi 15 giây trong khung giờ đang quay thưởng
  useEffect(() => {
    if (!shouldAutoPoll) {
      setPollCountdown(POLL_INTERVAL_SECONDS);
      return;
    }

    const countdownId = window.setInterval(() => {
      setPollCountdown((prev) => {
        if (prev <= 1) {
          void lotteryFeedService.syncRealResults(true);
          return POLL_INTERVAL_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(countdownId);
  }, [shouldAutoPoll]);

  // Hiệu ứng nhảy số liên tục (~75ms/nhịp) chỉ chạy khi có giải đang quay lồng cầu
  useEffect(() => {
    if (!isCurrentBoardSpinning) return;
    const id = window.setInterval(() => {
      setSpinTick((t) => (t + 1) % 100000);
    }, 75);
    return () => window.clearInterval(id);
  }, [isCurrentBoardSpinning]);

  // Xác định chính xác ô giải ĐANG QUAY hiện tại của từng đài (MN/MT: G8->ĐB, MB: G1->G7->ĐB)
  const activeSlotByStation = useMemo(() => {
    const map = new Map<string, string | null>();
    if ((activeTab === 'MN' || activeTab === 'MT') && regionalBundle.isLiveInProgress) {
      for (const st of regionalBundle.stations) {
        const prizes = st.draw?.prizes_json as XsktPrizes | undefined;
        map.set(st.code, findActiveSpinningSlotKey(prizes, MN_MT_TIERS));
      }
    }
    return map;
  }, [activeTab, regionalBundle]);

  const activeMbSlotKey = useMemo(() => {
    if (activeTab !== 'MB' || !mbBundle.isLiveInProgress) return null;
    const prizes = mbBundle.draw?.prizes_json as XsktPrizes | undefined;
    return findActiveSpinningSlotKey(prizes, MB_DRAW_ORDER);
  }, [activeTab, mbBundle]);

  // Phát hiện số mới vừa khóa trong phiên Live để nháy sáng + phát âm thanh
  useEffect(() => {
    const relevantDraws: DrawResult[] = [];
    if (activeTab === 'MN' || activeTab === 'MT') {
      regionalBundle.stations.forEach((s) => {
        if (s.draw) relevantDraws.push(s.draw);
      });
    } else if (activeTab === 'MB' && mbBundle.draw) {
      relevantDraws.push(mbBundle.draw);
    } else if (activeTab === 'VIETLOTT') {
      if (vietlottPowerLatest) relevantDraws.push(vietlottPowerLatest);
      if (vietlottMegaLatest) relevantDraws.push(vietlottMegaLatest);
    }

    const currentSig = collectPrizeSignatureMap(relevantDraws);
    if (prevSignatureRef.current !== null) {
      const newlyLocked: string[] = [];
      let hasSpecial = false;
      for (const [k, v] of Object.entries(currentSig)) {
        if (prevSignatureRef.current[k] !== v) {
          newlyLocked.push(k);
          if (k.includes('-db-') || k.endsWith('-sp')) hasSpecial = true;
        }
      }
      if (newlyLocked.length > 0) {
        setFlashKeys(new Set(newlyLocked));
        if (soundEnabledRef.current) {
          playDrawLockChime(hasSpecial);
        }
        const clearId = window.setTimeout(() => setFlashKeys(new Set()), 2200);
        prevSignatureRef.current = currentSig;
        return () => window.clearTimeout(clearId);
      }
    }
    prevSignatureRef.current = currentSig;
  }, [activeTab, regionalBundle, mbBundle, vietlottPowerLatest, vietlottMegaLatest]);

  // Bảng Đầu Lô tô cập nhật trực tiếp theo từng giải vừa mở
  const activeHeadTailStation = useMemo(() => {
    if (activeTab === 'MB') {
      return {
        name: mbBundle.stationName,
        prizes: (mbBundle.draw?.prizes_json as XsktPrizes | undefined) || {
          db: [],
          g1: [],
          g2: [],
          g3: [],
          g4: [],
          g5: [],
          g6: [],
          g7: [],
        },
      };
    }
    if (activeTab === 'MN' || activeTab === 'MT') {
      const safeIdx = Math.min(headTailStationIdx, Math.max(0, regionalBundle.stations.length - 1));
      const st = regionalBundle.stations[safeIdx];
      return {
        name: st?.name || (activeTab === 'MN' ? 'Miền Nam' : 'Miền Trung'),
        prizes: (st?.draw?.prizes_json as XsktPrizes | undefined) || {
          db: [],
          g1: [],
          g2: [],
          g3: [],
          g4: [],
          g5: [],
          g6: [],
          g7: [],
          g8: [],
        },
      };
    }
    return null;
  }, [activeTab, mbBundle, regionalBundle.stations, headTailStationIdx]);

  const liveHeadTail = useMemo(() => {
    if (!activeHeadTailStation) return null;
    return buildHeadTailTable(activeHeadTailStation.prizes);
  }, [activeHeadTailStation]);

  const vnTimeString = `${String(vnNow.getHours()).padStart(2, '0')}:${String(
    vnNow.getMinutes()
  ).padStart(2, '0')}:${String(vnNow.getSeconds()).padStart(2, '0')}`;

  const lastSyncedLabel = syncStatus.lastSyncedAt
    ? new Date(syncStatus.lastSyncedAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  return (
    <div className="space-y-4 sm:space-y-5 relative">
      {/* Thanh đồng hồ & Lịch mở thưởng trực tuyến UTC+7 (bấm thẻ để chuyển nhanh miền) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Radio className={`w-4 h-4 text-brand ${shouldAutoPoll ? 'animate-pulse' : ''}`} />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Lịch mở thưởng trực tuyến hôm nay ({formatDateVN(todayIso)})
            </h2>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            Giờ Việt Nam (UTC+7):{' '}
            <strong className="text-slate-900 dark:text-white">{vnTimeString}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mt-3">
          {scheduleStatuses.map((st) => {
            const isSelected = activeTab === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setActiveTab(st.id)}
                className={`text-left rounded-lg border p-3 transition-all cursor-pointer ${
                  st.state === 'LIVE'
                    ? 'border-red-400 dark:border-red-700 bg-red-50/70 dark:bg-red-950/35'
                    : st.state === 'UPCOMING'
                    ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/25'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50'
                } ${isSelected ? 'ring-2 ring-red-500/40 shadow-xs' : 'hover:opacity-90'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {st.label}
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {st.drawTime}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                  {st.state === 'LIVE' && (
                    <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse shrink-0" />
                  )}
                  <span
                    className={
                      st.state === 'LIVE'
                        ? 'text-red-700 dark:text-red-400'
                        : st.state === 'UPCOMING'
                        ? 'text-amber-800 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }
                  >
                    {st.state === 'LIVE'
                      ? 'ĐANG QUAY (LIVE)'
                      : st.state === 'UPCOMING'
                      ? `SẮP QUAY · ${st.countdownText}`
                      : 'ĐÃ CÓ KẾT QUẢ'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thanh chọn trường quay & điều khiển cập nhật trực tiếp */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'MN', label: 'XSKT Miền Nam' },
              { id: 'MT', label: 'XSKT Miền Trung' },
              { id: 'MB', label: 'XSKT Miền Bắc' },
              { id: 'VIETLOTT', label: 'Vietlott 6/55 & 6/45' },
            ] as { id: LiveTab; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setActiveTab(m.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === m.id
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-brand" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
            {soundEnabled ? 'Âm báo: Bật' : 'Âm báo: Tắt'}
          </button>

          <button
            type="button"
            disabled={manualSyncing || syncStatus.syncing}
            onClick={() => void handleManualRefresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${manualSyncing || syncStatus.syncing ? 'animate-spin' : ''}`}
            />
            {manualSyncing || syncStatus.syncing
              ? 'Đang lấy số...'
              : shouldAutoPoll
              ? `Cập nhật ngay (${pollCountdown}s)`
              : 'Cập nhật ngay'}
          </button>
        </div>
      </div>

      {/* Bảng kết quả trực tiếp (100% Dữ liệu thật từ Minh Ngọc Live & Cloudflare Worker) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div
          className={`${
            activeTab === 'VIETLOTT' ? 'lg:col-span-12' : 'lg:col-span-8'
          } bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden`}
        >
          {/* Header bảng trường quay */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {isCurrentBoardSpinning ? (
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {activeTab === 'MN'
                    ? `Trực tiếp XSKT Miền Nam — ${formatDateVN(regionalBundle.displayDate)}`
                    : activeTab === 'MT'
                    ? `Trực tiếp XSKT Miền Trung — ${formatDateVN(regionalBundle.displayDate)}`
                    : activeTab === 'MB'
                    ? `Trực tiếp XSKT Miền Bắc (${mbBundle.stationName}) — ${formatDateVN(mbBundle.displayDate)}`
                    : 'Trực tiếp Vietlott Power 6/55 & Mega 6/45'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Nguồn Minh Ngọc Trực tiếp · Đồng bộ lúc {lastSyncedLabel}
                  {shouldAutoPoll ? ` · Tự động cập nhật mỗi ${POLL_INTERVAL_SECONDS}s` : ''}
                </p>
              </div>
            </div>

            <span className="text-xs font-semibold tabular-nums">
              {isCurrentBoardSpinning ? (
                <span className="text-red-700 dark:text-red-400">Đang trực tiếp từng giải</span>
              ) : activeTab !== 'VIETLOTT' &&
                ((activeTab === 'MB' && !mbBundle.isToday) ||
                  ((activeTab === 'MN' || activeTab === 'MT') && !regionalBundle.isToday)) ? (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                  <Clock className="w-3.5 h-3.5" />
                  Kỳ gần nhất · Hôm nay mở lúc {activeRegionStatus.drawTime}
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-400">Đã mở thưởng đủ giải</span>
              )}
            </span>
          </div>

          {/* Thanh chú thích nhanh khi đang quay số trực tiếp */}
          {isCurrentBoardSpinning && activeTab !== 'VIETLOTT' && (
            <div className="px-4 py-2 border-b border-amber-200/70 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                <Loader2 className="w-3 h-3 animate-spin" />
                Số đang nhảy: Đang quay lồng cầu
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span className="font-mono tracking-widest">•••</span>
                Chờ đến lượt quay
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                Số đứng yên: Đã chốt chính thức
              </span>
            </div>
          )}

          {/* 1. BẢNG TRỰC TIẾP XSKT MIỀN NAM & MIỀN TRUNG */}
          {(activeTab === 'MN' || activeTab === 'MT') && (
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse min-w-[440px]">
                <thead>
                  <tr className="bg-slate-100/95 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <th className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 py-2.5 px-3 w-20 text-left border-r border-slate-200 dark:border-slate-700">
                      Giải
                    </th>
                    {regionalBundle.stations.map((st) => {
                      const stSpinning = activeSlotByStation.get(st.code) !== null && regionalBundle.isLiveInProgress;
                      return (
                        <th
                          key={st.code}
                          className="py-2.5 px-3 border-r last:border-r-0 border-slate-200 dark:border-slate-700"
                        >
                          <div className="flex flex-col items-center gap-0.5">
                            <span>{st.name}</span>
                            {stSpinning && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-ping" />
                                Đang quay
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {MN_MT_TIERS.map((row, rowIdx) => (
                    <tr
                      key={row.key}
                      className={row.isSpecial ? 'bg-amber-50/50 dark:bg-amber-950/25' : ''}
                    >
                      <td
                        className={`sticky left-0 z-10 py-2 px-3 text-left text-xs font-semibold border-r border-slate-200 dark:border-slate-800 ${
                          row.isSpecial
                            ? 'bg-amber-50 dark:bg-slate-900 text-red-700 dark:text-red-400'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {row.label}
                      </td>
                      {regionalBundle.stations.map((st, stIdx) => {
                        const prizes = st.draw?.prizes_json as XsktPrizes | undefined;
                        const actualArr = (prizes?.[row.key] as string[] | undefined) || [];
                        const slots = Array.from(
                          { length: Math.max(row.slots, actualArr.length) },
                          (_, i) => actualArr[i] || ''
                        );
                        const stationActiveSlot = activeSlotByStation.get(st.code);
                        return (
                          <td
                            key={st.code}
                            className="py-2 px-2 border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                          >
                            <div className="flex flex-col items-center gap-1">
                              {slots.map((val, idx) => {
                                const sigKey = `${st.code}-${regionalBundle.displayDate}-${row.key}-${idx}`;
                                const justLocked = flashKeys.has(sigKey);
                                const slotKey = `${row.key}-${idx}`;
                                const isActiveSpinning =
                                  !val &&
                                  regionalBundle.isLiveInProgress &&
                                  stationActiveSlot === slotKey;
                                const isWaitingTurn =
                                  !val && regionalBundle.isLiveInProgress && !isActiveSpinning;

                                if (isActiveSpinning) {
                                  return (
                                    <RollingPrizeDigits
                                      key={idx}
                                      digits={row.digits}
                                      tick={spinTick}
                                      seed={stIdx * 31 + rowIdx * 7 + idx + 1}
                                      isSpecial={row.isSpecial}
                                    />
                                  );
                                }

                                if (isWaitingTurn) {
                                  return (
                                    <WaitingPrizePlaceholder
                                      key={idx}
                                      digits={row.digits}
                                      isSpecial={row.isSpecial}
                                    />
                                  );
                                }

                                return (
                                  <span
                                    key={idx}
                                    className={`font-mono tabular-nums px-1.5 rounded ${
                                      row.isSpecial
                                        ? 'text-lg sm:text-xl font-extrabold text-red-700 dark:text-red-400'
                                        : 'text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100'
                                    } ${justLocked ? 'animate-lock-flash bg-amber-100/80 dark:bg-amber-900/50' : ''}`}
                                  >
                                    {val || '—'}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 2. BẢNG TRỰC TIẾP XSKT MIỀN BẮC (27 GIẢI + KÝ HIỆU ĐẶC BIỆT) */}
          {activeTab === 'MB' && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {((mbBundle.draw?.prizes_json as XsktPrizes | undefined)?.symbols?.length || 0) > 0 && (
                <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">
                    Ký hiệu trúng Đặc Biệt:
                  </span>
                  <span className="font-mono font-bold text-red-700 dark:text-red-400 tracking-wide">
                    {((mbBundle.draw?.prizes_json as XsktPrizes).symbols || []).join(' · ')}
                  </span>
                </div>
              )}

              {MB_TIERS.map((r, rIdx) => {
                const prizes = mbBundle.draw?.prizes_json as XsktPrizes | undefined;
                const arr = (prizes?.[r.key] as string[] | undefined) || [];
                const slots = Array.from(
                  { length: Math.max(r.slots, arr.length) },
                  (_, i) => arr[i] || ''
                );
                return (
                  <div
                    key={r.key}
                    className={`flex items-center ${
                      r.isSpecial ? 'bg-amber-50/50 dark:bg-amber-950/25' : ''
                    }`}
                  >
                    <div
                      className={`w-24 sm:w-28 shrink-0 px-3 py-2.5 text-xs font-semibold border-r border-slate-200 dark:border-slate-800 ${
                        r.isSpecial
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {r.label}
                    </div>
                    <div className={`flex-1 grid ${r.cols} gap-2 px-3 py-2.5 text-center place-items-center`}>
                      {slots.map((val, idx) => {
                        const sigKey = `${mbBundle.draw?.station_code || 'MB'}-${mbBundle.displayDate}-${r.key}-${idx}`;
                        const justLocked = flashKeys.has(sigKey);
                        const slotKey = `${r.key}-${idx}`;
                        const isActiveSpinning =
                          !val && mbBundle.isLiveInProgress && activeMbSlotKey === slotKey;
                        const isWaitingTurn =
                          !val && mbBundle.isLiveInProgress && !isActiveSpinning;

                        if (isActiveSpinning) {
                          return (
                            <RollingPrizeDigits
                              key={idx}
                              digits={r.digits}
                              tick={spinTick}
                              seed={rIdx * 17 + idx * 5 + 3}
                              isSpecial={r.isSpecial}
                            />
                          );
                        }

                        if (isWaitingTurn) {
                          return (
                            <WaitingPrizePlaceholder
                              key={idx}
                              digits={r.digits}
                              isSpecial={r.isSpecial}
                            />
                          );
                        }

                        return (
                          <span
                            key={idx}
                            className={`font-mono tabular-nums rounded px-1 ${
                              r.isSpecial
                                ? 'text-xl font-extrabold text-red-700 dark:text-red-400'
                                : 'text-base font-bold text-slate-900 dark:text-slate-100'
                            } ${justLocked ? 'animate-lock-flash bg-amber-100/80 dark:bg-amber-900/50' : ''}`}
                          >
                            {val || '—'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. BẢNG TRỰC TIẾP VIETLOTT POWER 6/55 & MEGA 6/45 */}
          {activeTab === 'VIETLOTT' && (
            <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Power 6/55 */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 bg-slate-50/40 dark:bg-slate-950/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-red-700 dark:text-red-400">
                      Vietlott Power 6/55
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {isPowerSpinningNow
                        ? `Đang quay thưởng kỳ hôm nay · Ngày ${formatDateVN(todayIso)}`
                        : `Kỳ ${vietlottPowerLatest?.draw_period || '—'} · Ngày ${
                            vietlottPowerLatest ? formatDateVN(vietlottPowerLatest.draw_date) : '—'
                          }`}
                    </p>
                  </div>
                  {isPowerSpinningNow ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 dark:text-red-400">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Đang quay số...
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Quay T3 · T5 · T7 (18:00)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60">
                    <p className="text-[11px] text-red-700 dark:text-red-400 font-semibold">
                      Jackpot 1
                    </p>
                    <p className="text-base sm:text-lg font-extrabold text-red-700 dark:text-red-400 font-mono tabular-nums mt-0.5">
                      {formatBillionVND(jackpots.power655J1)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                    <p className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                      Jackpot 2
                    </p>
                    <p className="text-base sm:text-lg font-extrabold text-amber-800 dark:text-amber-300 font-mono tabular-nums mt-0.5">
                      {formatBillionVND(jackpots.power655J2)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {isPowerSpinningNow ? (
                    <>
                      {Array.from({ length: 6 }, (_, idx) => {
                        const ball = String(((spinTick * 7 + idx * 11 + 3) % 55) + 1).padStart(2, '0');
                        return (
                          <span
                            key={idx}
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-amber-50 dark:bg-amber-950/70 border-2 border-amber-400 dark:border-amber-500 text-amber-700 dark:text-amber-300 font-mono font-extrabold text-base sm:text-lg flex items-center justify-center tabular-nums shadow-xs"
                          >
                            {ball}
                          </span>
                        );
                      })}
                      <span className="text-slate-300 dark:text-slate-600 font-bold text-xl px-0.5">
                        |
                      </span>
                      <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-red-50 dark:bg-red-950/70 border-2 border-red-400 dark:border-red-500 text-red-600 dark:text-red-300 font-mono font-extrabold text-base sm:text-lg flex items-center justify-center tabular-nums">
                        {String(((spinTick * 13 + 29) % 55) + 1).padStart(2, '0')}
                      </span>
                    </>
                  ) : (
                    <>
                      {((vietlottPowerLatest?.prizes_json as VietlottPrizes | undefined)?.numbers || []).map(
                        (num, idx) => (
                          <span
                            key={idx}
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-brand text-white font-mono font-extrabold text-base sm:text-lg flex items-center justify-center tabular-nums shadow-xs"
                          >
                            {num}
                          </span>
                        )
                      )}
                      {(vietlottPowerLatest?.prizes_json as VietlottPrizes | undefined)?.specialBall && (
                        <>
                          <span className="text-slate-300 dark:text-slate-600 font-bold text-xl px-0.5">
                            |
                          </span>
                          <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-amber-500 text-slate-950 ring-4 ring-amber-200 dark:ring-amber-700/60 font-mono font-extrabold text-base sm:text-lg flex items-center justify-center tabular-nums">
                            {(vietlottPowerLatest?.prizes_json as VietlottPrizes).specialBall}
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Mega 6/45 */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 bg-slate-50/40 dark:bg-slate-950/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-brand">Vietlott Mega 6/45</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {isMegaSpinningNow
                        ? `Đang quay thưởng kỳ hôm nay · Ngày ${formatDateVN(todayIso)}`
                        : `Kỳ ${vietlottMegaLatest?.draw_period || '—'} · Ngày ${
                            vietlottMegaLatest ? formatDateVN(vietlottMegaLatest.draw_date) : '—'
                          }`}
                    </p>
                  </div>
                  {isMegaSpinningNow ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 dark:text-red-400">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Đang quay số...
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Quay T4 · T6 · CN (18:00)
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60">
                  <p className="text-[11px] text-red-700 dark:text-red-400 font-semibold">
                    Jackpot ước tính
                  </p>
                  <p className="text-base sm:text-lg font-extrabold text-red-700 dark:text-red-400 font-mono tabular-nums mt-0.5">
                    {formatBillionVND(jackpots.mega645)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {isMegaSpinningNow
                    ? Array.from({ length: 6 }, (_, idx) => {
                        const ball = String(((spinTick * 9 + idx * 7 + 5) % 45) + 1).padStart(2, '0');
                        return (
                          <span
                            key={idx}
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-amber-50 dark:bg-amber-950/70 border-2 border-amber-400 dark:border-amber-500 text-amber-700 dark:text-amber-300 font-mono font-extrabold text-base sm:text-lg flex items-center justify-center tabular-nums shadow-xs"
                          >
                            {ball}
                          </span>
                        );
                      })
                    : ((vietlottMegaLatest?.prizes_json as VietlottPrizes | undefined)?.numbers || []).map(
                        (num, idx) => (
                          <span
                            key={idx}
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-brand text-white font-mono font-extrabold text-base sm:text-lg flex items-center justify-center tabular-nums shadow-xs"
                          >
                            {num}
                          </span>
                        )
                      )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Cột phải: Bảng Đầu Lô tô (Cập nhật trực tiếp theo từng giải vừa ra) */}
        {activeTab !== 'VIETLOTT' && liveHeadTail && activeHeadTailStation && (
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Bảng Đầu Lô tô (Cập nhật Live)
                  </span>
                  <span className="text-[11px] font-semibold text-brand">
                    {activeHeadTailStation.name}
                  </span>
                </div>

                {(activeTab === 'MN' || activeTab === 'MT') && regionalBundle.stations.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {regionalBundle.stations.map((st, idx) => (
                      <button
                        key={st.code}
                        type="button"
                        onClick={() => setHeadTailStationIdx(idx)}
                        className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                          idx === headTailStationIdx
                            ? 'bg-brand text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {st.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <table className="w-full text-xs">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {Array.from({ length: 10 }, (_, d) => {
                    const vals = liveHeadTail.byHead[String(d)];
                    return (
                      <tr key={d}>
                        <td className="py-1.5 px-3 w-16 font-mono font-bold text-red-700 dark:text-red-400 bg-slate-50/70 dark:bg-slate-800/40 border-r border-slate-100 dark:border-slate-800">
                          Đầu {d}
                        </td>
                        <td className="py-1.5 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {vals.length > 0 ? (
                            vals.join(', ')
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
