import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Play,
  Radio,
  RotateCcw,
  Square,
  Tv,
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
import { XsktPrizes } from '../types/lottery';

type SimMode = 'MN_3_STATIONS' | 'MB_27_PRIZES' | 'POWER_655';

interface MnSimCell {
  stationCode: string;
  tier: keyof XsktPrizes;
  slotIndex: number;
  digits: number;
  target: string;
}

function randDigits(len: number): string {
  const max = Math.pow(10, len);
  return String(Math.floor(Math.random() * max)).padStart(len, '0');
}

export const LiveDrawView: React.FC = () => {
  const [vnNow, setVnNow] = useState(getVietnamNow());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [simMode, setSimMode] = useState<SimMode>('MN_3_STATIONS');
  const [isRunning, setIsRunning] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [showPipStream, setShowPipStream] = useState(true);
  const [pipExpanded, setPipExpanded] = useState(false);

  // Rolling random display ticker
  const [rollingTick, setRollingTick] = useState(0);

  // Trạng thái giả lập MN 3 đài song song
  const todayStations = useMemo(() => {
    const wd = vnNow.getDay();
    return getStationsByWeekday('MN', wd).slice(0, 3);
  }, [vnNow]);

  const [mnLiveBoard, setMnLiveBoard] = useState<Record<string, XsktPrizes>>({});
  const [mnActiveKey, setMnActiveKey] = useState<string | null>(null);
  const [mnJustLocked, setMnJustLocked] = useState<string | null>(null);

  // Trạng thái giả lập MB 27 giải
  const [mbLiveBoard, setMbLiveBoard] = useState<XsktPrizes>({
    db: [],
    g1: [],
    g2: [],
    g3: [],
    g4: [],
    g5: [],
    g6: [],
    g7: [],
    symbols: ['4AD1', '7AD4', '9AD8', '11AD2', '14AD5', '15AD9'],
  });
  const [mbActiveSlot, setMbActiveSlot] = useState<string | null>(null);

  // Trạng thái giả lập Power 6/55
  const [powerBalls, setPowerBalls] = useState<string[]>([]);
  const [powerSpecial, setPowerSpecial] = useState<string | null>(null);
  const [powerRollingIndex, setPowerRollingIndex] = useState<number>(-1);

  const timerRef = useRef<number | null>(null);

  // Cập nhật đồng hồ UTC+7 mỗi giây
  useEffect(() => {
    const id = window.setInterval(() => setVnNow(getVietnamNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Hiệu ứng nhảy số rolling 110ms khi đang quay
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => setRollingTick((t) => t + 1), 110);
    return () => window.clearInterval(id);
  }, [isRunning]);

  const stopSimulator = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
    setMnActiveKey(null);
    setMbActiveSlot(null);
    setPowerRollingIndex(-1);
  };

  useEffect(() => () => stopSimulator(), []);

  const scheduleStatuses = useMemo(() => getLiveScheduleStatuses(vnNow), [vnNow]);
  const jackpots = useMemo(() => lotteryFeedService.getLatestJackpots(), []);

  // Bắt đầu mô phỏng quay thưởng Live đúng trình tự nhà đài Việt Nam
  const startLiveSimulation = () => {
    stopSimulator();
    setIsCompleted(false);
    setIsRunning(true);

    if (simMode === 'MN_3_STATIONS') {
      const emptyBoard: Record<string, XsktPrizes> = {};
      todayStations.forEach((st) => {
        emptyBoard[st.code] = {
          g8: [''],
          g7: [''],
          g6: ['', '', ''],
          g5: [''],
          g4: ['', '', '', '', '', '', ''],
          g3: ['', ''],
          g2: [''],
          g1: [''],
          db: [''],
        };
      });
      setMnLiveBoard(emptyBoard);

      // Trình tự thực tế Miền Nam: Giải 8 -> Giải 7 -> ... -> Giải Nhất -> Giải Đặc Biệt
      const tierOrder: { key: keyof XsktPrizes; slots: number; digits: number }[] = [
        { key: 'g8', slots: 1, digits: 2 },
        { key: 'g7', slots: 1, digits: 3 },
        { key: 'g6', slots: 3, digits: 4 },
        { key: 'g5', slots: 1, digits: 4 },
        { key: 'g4', slots: 7, digits: 5 },
        { key: 'g3', slots: 2, digits: 5 },
        { key: 'g2', slots: 1, digits: 5 },
        { key: 'g1', slots: 1, digits: 5 },
        { key: 'db', slots: 1, digits: 6 },
      ];

      const queue: MnSimCell[] = [];
      for (const tier of tierOrder) {
        for (let slot = 0; slot < tier.slots; slot++) {
          for (const st of todayStations) {
            queue.push({
              stationCode: st.code,
              tier: tier.key,
              slotIndex: slot,
              digits: tier.digits,
              target: randDigits(tier.digits),
            });
          }
        }
      }

      let step = 0;
      const runNext = () => {
        if (step >= queue.length) {
          setMnActiveKey(null);
          setIsRunning(false);
          setIsCompleted(true);
          return;
        }
        const cell = queue[step];
        const cellKey = `${cell.stationCode}-${cell.tier}-${cell.slotIndex}`;
        setMnActiveKey(cellKey);

        const delayMs = cell.tier === 'db' ? 900 : 260;
        timerRef.current = window.setTimeout(() => {
          setMnLiveBoard((prev) => {
            const copy = { ...prev };
            const stBoard = { ...copy[cell.stationCode] };
            const arr = [...((stBoard[cell.tier] as string[]) || [])];
            arr[cell.slotIndex] = cell.target;
            (stBoard as Record<string, unknown>)[cell.tier] = arr;
            copy[cell.stationCode] = stBoard;
            return copy;
          });
          setMnJustLocked(cellKey);
          if (soundEnabled) playDrawLockChime(cell.tier === 'db');
          step += 1;
          runNext();
        }, delayMs);
      };
      runNext();
    } else if (simMode === 'MB_27_PRIZES') {
      // Trình tự thực tế Miền Bắc: Giải Nhất -> Nhì -> Ba -> Tư -> Năm -> Sáu -> Bảy -> Đặc Biệt
      const emptyMb: XsktPrizes = {
        db: [''],
        g1: [''],
        g2: ['', ''],
        g3: ['', '', '', '', '', ''],
        g4: ['', '', '', ''],
        g5: ['', '', '', '', '', ''],
        g6: ['', '', ''],
        g7: ['', '', '', ''],
        symbols: ['3BD1', '6BD4', '8BD7', '10BD2', '12BD6', '15BD9'],
      };
      setMbLiveBoard(emptyMb);

      const order: { key: keyof XsktPrizes; slots: number; digits: number }[] = [
        { key: 'g1', slots: 1, digits: 5 },
        { key: 'g2', slots: 2, digits: 5 },
        { key: 'g3', slots: 6, digits: 5 },
        { key: 'g4', slots: 4, digits: 4 },
        { key: 'g5', slots: 6, digits: 4 },
        { key: 'g6', slots: 3, digits: 3 },
        { key: 'g7', slots: 4, digits: 2 },
        { key: 'db', slots: 1, digits: 5 },
      ];

      const queue: { key: keyof XsktPrizes; slot: number; target: string }[] = [];
      for (const item of order) {
        for (let i = 0; i < item.slots; i++) {
          queue.push({ key: item.key, slot: i, target: randDigits(item.digits) });
        }
      }

      let step = 0;
      const runNext = () => {
        if (step >= queue.length) {
          setMbActiveSlot(null);
          setIsRunning(false);
          setIsCompleted(true);
          return;
        }
        const cur = queue[step];
        setMbActiveSlot(`${cur.key}-${cur.slot}`);
        const delayMs = cur.key === 'db' ? 1100 : 280;
        timerRef.current = window.setTimeout(() => {
          setMbLiveBoard((prev) => {
            const next = { ...prev };
            const arr = [...((next[cur.key] as string[]) || [])];
            arr[cur.slot] = cur.target;
            (next as Record<string, unknown>)[cur.key] = arr;
            return next;
          });
          if (soundEnabled) playDrawLockChime(cur.key === 'db');
          step += 1;
          runNext();
        }, delayMs);
      };
      runNext();
    } else {
      // Vietlott Power 6/55: quay từng quả bóng 1 -> 6 + bóng Đặc biệt thứ 7
      setPowerBalls([]);
      setPowerSpecial(null);
      const chosen = new Set<number>();
      while (chosen.size < 7) {
        chosen.add(Math.floor(Math.random() * 55) + 1);
      }
      const list = Array.from(chosen).map((n) => String(n).padStart(2, '0'));
      const mainSix = list.slice(0, 6);
      const special = list[6];

      let step = 0;
      const runNextBall = () => {
        if (step >= 7) {
          setPowerRollingIndex(-1);
          setIsRunning(false);
          setIsCompleted(true);
          return;
        }
        setPowerRollingIndex(step);
        timerRef.current = window.setTimeout(() => {
          if (step < 6) {
            setPowerBalls((prev) => [...prev, mainSix[step]]);
            if (soundEnabled) playDrawLockChime(false);
          } else {
            setPowerSpecial(special);
            if (soundEnabled) playDrawLockChime(true);
          }
          step += 1;
          runNextBall();
        }, 1050);
      };
      runNextBall();
    }
  };

  // Bảng Đầu-Đuôi tự động cập nhật Live theo từng giải vừa khóa
  const liveHeadTail = useMemo(() => {
    if (simMode === 'MB_27_PRIZES') {
      return buildHeadTailTable(mbLiveBoard);
    }
    const firstStation = todayStations[0]?.code;
    const board = firstStation ? mnLiveBoard[firstStation] : undefined;
    if (!board) {
      return buildHeadTailTable({ db: [], g1: [], g2: [], g3: [], g4: [], g5: [], g6: [], g7: [], g8: [] });
    }
    return buildHeadTailTable(board);
  }, [simMode, mbLiveBoard, mnLiveBoard, todayStations]);

  const vnTimeString = `${String(vnNow.getHours()).padStart(2, '0')}:${String(
    vnNow.getMinutes()
  ).padStart(2, '0')}:${String(vnNow.getSeconds()).padStart(2, '0')}`;

  return (
    <div className="space-y-4 sm:space-y-5 relative">
      {/* Thanh đồng hồ đếm ngược UTC+7 (Live Schedule Bar) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-brand" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Lịch mở thưởng trực tuyến hôm nay ({formatDateVN(formatDateISO(vnNow))})
            </h2>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            Giờ Việt Nam (UTC+7): <strong className="text-slate-900 dark:text-white">{vnTimeString}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mt-3">
          {scheduleStatuses.map((st) => (
            <div
              key={st.id}
              className={`rounded-lg border p-3 ${
                st.state === 'LIVE'
                  ? 'border-red-300 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/30'
                  : st.state === 'UPCOMING'
                  ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/25'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">{st.label}</span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">{st.drawTime}</span>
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
            </div>
          ))}
        </div>
      </div>

      {/* Thanh điều khiển Tường thuật & Giả lập Quay thưởng Live */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'MN_3_STATIONS', label: 'XSKT Miền Nam (3 đài)' },
              { id: 'MB_27_PRIZES', label: 'XSKT Miền Bắc (27 giải)' },
              { id: 'POWER_655', label: 'Vietlott Power 6/55' },
            ] as { id: SimMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => {
                stopSimulator();
                setSimMode(m.id);
                setIsCompleted(false);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                simMode === m.id
                  ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-brand" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
            {soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
          </button>

          <button
            onClick={() => setShowPipStream((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Tv className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            {showPipStream ? 'Ẩn PiP' : 'Mở PiP'}
          </button>

          {!isRunning ? (
            <button
              onClick={startLiveSimulation}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:opacity-95 text-white text-xs font-bold transition-opacity whitespace-nowrap shrink-0"
            >
              {isCompleted ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {isCompleted ? 'Chạy lại phiên Live' : 'Chạy thử quay Live'}
            </button>
          ) : (
            <button
              onClick={stopSimulator}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              Dừng giả lập
            </button>
          )}
        </div>
      </div>

      {/* Màn hình tường thuật trực tiếp (Real-time Draw Board) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isRunning && <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />}
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {simMode === 'MN_3_STATIONS'
                  ? 'Trường quay trực tiếp XSKT Miền Nam (Giải 8 → Đặc Biệt)'
                  : simMode === 'MB_27_PRIZES'
                  ? 'Trường quay trực tiếp XSKT Miền Bắc (Giải Nhất → Bảy → Đặc Biệt)'
                  : 'Trường quay trực tiếp Vietlott Power 6/55'}
              </h3>
            </div>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {isRunning ? 'Đang quay thưởng...' : isCompleted ? 'Đã hoàn tất mở thưởng' : 'Sẵn sàng mô phỏng'}
            </span>
          </div>

          {/* 1. MN 3 ĐÀI SONG SONG */}
          {simMode === 'MN_3_STATIONS' && (
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse min-w-[460px]">
                <thead>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <th className="py-2.5 px-3 w-20 text-left border-r border-slate-200 dark:border-slate-700">Giải</th>
                    {todayStations.map((st) => (
                      <th key={st.code} className="py-2.5 px-3 border-r last:border-r-0 border-slate-200 dark:border-slate-700">
                        {st.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(
                    [
                      { key: 'g8', label: 'Giải 8', digits: 2, slots: 1 },
                      { key: 'g7', label: 'Giải 7', digits: 3, slots: 1 },
                      { key: 'g6', label: 'Giải 6', digits: 4, slots: 3 },
                      { key: 'g5', label: 'Giải 5', digits: 4, slots: 1 },
                      { key: 'g4', label: 'Giải 4', digits: 5, slots: 7 },
                      { key: 'g3', label: 'Giải 3', digits: 5, slots: 2 },
                      { key: 'g2', label: 'Giải 2', digits: 5, slots: 1 },
                      { key: 'g1', label: 'Giải 1', digits: 5, slots: 1 },
                      { key: 'db', label: 'Đặc Biệt', digits: 6, slots: 1, isSpecial: true },
                    ] as { key: keyof XsktPrizes; label: string; digits: number; slots: number; isSpecial?: boolean }[]
                  ).map((row) => (
                    <tr key={row.key} className={row.isSpecial ? 'bg-amber-50/50 dark:bg-amber-950/25' : ''}>
                      <td
                        className={`py-2 px-3 text-left text-xs font-semibold border-r border-slate-200 dark:border-slate-800 ${
                          row.isSpecial ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {row.label}
                      </td>
                      {todayStations.map((st) => {
                        const arr =
                          ((mnLiveBoard[st.code]?.[row.key] as string[]) ||
                            Array(row.slots).fill(''));
                        return (
                          <td key={st.code} className="py-2 px-2 border-r last:border-r-0 border-slate-200 dark:border-slate-800">
                            <div className="flex flex-col items-center gap-1">
                              {arr.map((val, idx) => {
                                const cellKey = `${st.code}-${row.key}-${idx}`;
                                const isRolling = mnActiveKey === cellKey;
                                const justLocked = mnJustLocked === cellKey;
                                return (
                                  <span
                                    key={idx}
                                    className={`font-mono tabular-nums px-1.5 rounded ${
                                      row.isSpecial
                                        ? 'text-xl font-extrabold text-red-700 dark:text-red-400'
                                        : 'text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100'
                                    } ${isRolling ? 'text-amber-600 dark:text-amber-300 animate-digit-roll bg-amber-50 dark:bg-amber-950/60' : ''} ${
                                      justLocked ? 'animate-lock-flash' : ''
                                    }`}
                                  >
                                    {isRolling
                                      ? String((rollingTick * 7919 + idx * 131) % Math.pow(10, row.digits)).padStart(
                                          row.digits,
                                          '0'
                                        )
                                      : val || '•'.repeat(row.digits)}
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

          {/* 2. MB 27 GIẢI */}
          {simMode === 'MB_27_PRIZES' && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(
                [
                  { key: 'db', label: 'Đặc Biệt', slots: 1, digits: 5, cols: 'grid-cols-1', isSpecial: true },
                  { key: 'g1', label: 'Giải Nhất', slots: 1, digits: 5, cols: 'grid-cols-1' },
                  { key: 'g2', label: 'Giải Nhì', slots: 2, digits: 5, cols: 'grid-cols-2' },
                  { key: 'g3', label: 'Giải Ba', slots: 6, digits: 5, cols: 'grid-cols-3' },
                  { key: 'g4', label: 'Giải Tư', slots: 4, digits: 4, cols: 'grid-cols-4' },
                  { key: 'g5', label: 'Giải Năm', slots: 6, digits: 4, cols: 'grid-cols-3' },
                  { key: 'g6', label: 'Giải Sáu', slots: 3, digits: 3, cols: 'grid-cols-3' },
                  { key: 'g7', label: 'Giải Bảy', slots: 4, digits: 2, cols: 'grid-cols-4' },
                ] as {
                  key: keyof XsktPrizes;
                  label: string;
                  slots: number;
                  digits: number;
                  cols: string;
                  isSpecial?: boolean;
                }[]
              ).map((r) => {
                const arr = (mbLiveBoard[r.key] as string[]) || [];
                const slots = Array.from({ length: r.slots }, (_, i) => arr[i] || '');
                return (
                  <div key={r.key} className={`flex items-center ${r.isSpecial ? 'bg-amber-50/50 dark:bg-amber-950/25' : ''}`}>
                    <div
                      className={`w-24 sm:w-28 shrink-0 px-3 py-2.5 text-xs font-semibold border-r border-slate-200 dark:border-slate-800 ${
                        r.isSpecial ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {r.label}
                    </div>
                    <div className={`flex-1 grid ${r.cols} gap-2 px-3 py-2.5 text-center`}>
                      {slots.map((val, idx) => {
                        const isRolling = mbActiveSlot === `${r.key}-${idx}`;
                        return (
                          <span
                            key={idx}
                            className={`font-mono tabular-nums ${
                              r.isSpecial
                                ? 'text-xl font-extrabold text-red-700 dark:text-red-400'
                                : 'text-base font-bold text-slate-900 dark:text-slate-100'
                            } ${isRolling ? 'text-amber-600 dark:text-amber-300 animate-digit-roll' : ''}`}
                          >
                            {isRolling
                              ? String((rollingTick * 6131 + idx * 97) % Math.pow(10, r.digits)).padStart(
                                  r.digits,
                                  '0'
                                )
                              : val || '•'.repeat(r.digits)}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. VIETLOTT POWER 6/55 */}
          {simMode === 'POWER_655' && (
            <div className="p-5 sm:p-8 text-center space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60">
                  <p className="text-xs text-red-700 dark:text-red-400 font-semibold">Jackpot 1 ước tính</p>
                  <p className="text-xl font-extrabold text-red-700 dark:text-red-400 font-mono tabular-nums mt-0.5">
                    {formatBillionVND(jackpots.power655J1)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                  <p className="text-xs text-amber-800 dark:text-amber-300 font-semibold">Jackpot 2 ước tính</p>
                  <p className="text-xl font-extrabold text-amber-800 dark:text-amber-300 font-mono tabular-nums mt-0.5">
                    {formatBillionVND(jackpots.power655J2)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                {Array.from({ length: 6 }, (_, i) => {
                  const locked = powerBalls[i];
                  const rolling = powerRollingIndex === i;
                  return (
                    <div
                      key={i}
                      className={`w-12 h-12 sm:w-16 sm:h-16 rounded-full flex items-center justify-center font-mono font-extrabold text-lg sm:text-xl tabular-nums transition-transform ${
                        locked
                          ? 'bg-brand text-white shadow-md animate-lock-flash'
                          : rolling
                          ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border-2 border-amber-500 animate-digit-roll'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {locked || (rolling ? String(((rollingTick * 17 + i * 7) % 55) + 1).padStart(2, '0') : '?')}
                    </div>
                  );
                })}
                <span className="text-slate-300 dark:text-slate-600 font-bold text-2xl px-1">|</span>
                <div
                  className={`w-12 h-12 sm:w-16 sm:h-16 rounded-full flex items-center justify-center font-mono font-extrabold text-lg sm:text-xl tabular-nums ${
                    powerSpecial
                      ? 'bg-amber-500 text-slate-950 ring-4 ring-amber-200 dark:ring-amber-700/60 animate-lock-flash'
                      : powerRollingIndex === 6
                      ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border-2 border-amber-500 animate-digit-roll'
                      : 'bg-amber-50 dark:bg-amber-950/30 text-amber-400 border border-amber-200 dark:border-amber-800/60'
                  }`}
                >
                  {powerSpecial ||
                    (powerRollingIndex === 6
                      ? String(((rollingTick * 29) % 55) + 1).padStart(2, '0')
                      : 'ĐB')}
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bấm nút <strong>"Chạy thử quay Live"</strong> phía trên để xem hiệu ứng lồng cầu mở lần lượt 6 bóng chính và 1 bóng Đặc biệt.
              </p>
            </div>
          )}
        </div>

        {/* Cột phải: Thống kê Đầu-Đuôi Live + Khung Livestream Video/Audio PiP */}
        <div className="lg:col-span-4 space-y-4">
          {simMode !== 'POWER_655' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Bảng Đầu Lô tô (Cập nhật Live)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {simMode === 'MN_3_STATIONS' ? todayStations[0]?.name : 'Miền Bắc'}
                </span>
              </div>
              <table className="w-full text-xs">
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {Array.from({ length: 10 }, (_, d) => {
                    const vals = liveHeadTail.byHead[String(d)];
                    return (
                      <tr key={d}>
                        <td className="py-1.5 px-3 w-14 font-mono font-bold text-red-700 dark:text-red-400 bg-slate-50/70 dark:bg-slate-800/40 border-r border-slate-100 dark:border-slate-800">
                          Đầu {d}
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
          )}

          {/* Khung Livestream Video/Audio nhà đài (Picture-in-Picture thu gọn) */}
          {showPipStream && (
            <div
              className={`bg-slate-900 text-white rounded-xl border border-slate-700 overflow-hidden shadow-lg ${
                pipExpanded ? 'fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 w-[calc(100vw-2rem)] max-w-[400px]' : ''
              }`}
            >
              <div className="px-3.5 py-2 bg-slate-950 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  <span className="font-semibold">
                    Luồng Livestream Trường quay (HLS / YouTube)
                  </span>
                </div>
                <button
                  onClick={() => setPipExpanded((e) => !e)}
                  className="p-1 text-slate-400 hover:text-white"
                  title={pipExpanded ? 'Thu gọn về cột' : 'Ghim nổi Picture-in-Picture'}
                >
                  {pipExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="aspect-video bg-gradient-to-br from-slate-800 via-slate-900 to-red-950/60 flex flex-col items-center justify-center p-4 text-center">
                <Tv className="w-8 h-8 text-amber-400 mb-2" />
                <p className="text-xs font-bold text-white">
                  Kênh tiếp sóng trực tiếp Hội đồng Giám sát XSKT &amp; Vietlott
                </p>
                <p className="text-[11px] text-slate-300 mt-1 max-w-xs">
                  Khung nhúng hỗ trợ URL YouTube Live / HLS (.m3u8) của từng nhà đài vào giờ mở thưởng 16:15 · 17:15 · 18:00 · 18:15.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
