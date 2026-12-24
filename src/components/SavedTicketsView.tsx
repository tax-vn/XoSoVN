import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Crown,
  FileSpreadsheet,
  Image as ImageIcon,
  Info,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  ALL_STATIONS,
  formatDateISO,
  formatDateVN,
  formatVND,
  getGameLabel,
  getStationsByWeekday,
  getVietnamNow,
  MB_STATIONS,
  MN_STATIONS,
  MT_STATIONS,
} from '../constants/lotterySchedule';
import { lotteryFeedService } from '../services/lotteryFeed/lotteryFeedService';
import {
  FREE_TICKET_LIMIT,
  ticketBookService,
} from '../services/ticketBookService/ticketBookService';
import {
  GameType,
  MemberProfile,
  PurchaseChannel,
  SavedTicket,
  SavedTicketCheckStatus,
  VietlottPrizes,
  XsktPrizes,
} from '../types/lottery';
import { compressTicketPhoto, exportToExcelXls } from '../utils/excelExport';
import { AdSlotBanner } from './common/AdSlotBanner';

interface SavedTicketsViewProps {
  profile: MemberProfile;
  prefillRequest?: {
    gameType: GameType;
    stationCode?: string;
    numbers?: string[];
  } | null;
  onClearPrefill?: () => void;
  onOpenPro: () => void;
}

type StatusFilter = 'ALL' | SavedTicketCheckStatus;

export const SavedTicketsView: React.FC<SavedTicketsViewProps> = ({
  profile,
  prefillRequest,
  onClearPrefill,
  onOpenPro,
}) => {
  const [tick, setTick] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Form state
  const todayIso = useMemo(() => formatDateISO(getVietnamNow()), []);
  const [purchaseChannel, setPurchaseChannel] = useState<PurchaseChannel>('PAPER');
  const [gameType, setGameType] = useState<GameType>('XSKT_MN');
  const [drawDate, setDrawDate] = useState<string>(todayIso);
  const [stationCode, setStationCode] = useState<string>('HCM');
  const [numberInput, setNumberInput] = useState<string>('');
  const [selectedBalls, setSelectedBalls] = useState<string[]>([]);
  const [qty, setQty] = useState<number>(1);
  const [note, setNote] = useState<string>('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [checkingNow, setCheckingNow] = useState(false);
  const [checkBanner, setCheckBanner] = useState('');
  const [detailTicket, setDetailTicket] = useState<SavedTicket | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const u1 = ticketBookService.subscribe(() => setTick((t) => t + 1));
    const u2 = lotteryFeedService.subscribe(() => setTick((t) => t + 1));
    return () => {
      u1();
      u2();
    };
  }, []);

  // Nhận prefill từ trang Kết quả hoặc Thống kê tham khảo
  useEffect(() => {
    if (!prefillRequest) return;
    setGameType(prefillRequest.gameType);
    if (prefillRequest.gameType === 'MEGA_645' || prefillRequest.gameType === 'POWER_655') {
      setPurchaseChannel('VIETLOTT_SMS');
      if (prefillRequest.numbers && prefillRequest.numbers.length > 0) {
        setSelectedBalls(prefillRequest.numbers.slice(0, 6));
        setNumberInput(prefillRequest.numbers.join(' '));
      }
    } else {
      setPurchaseChannel('PAPER');
      if (prefillRequest.stationCode) {
        setStationCode(prefillRequest.stationCode);
      }
      if (prefillRequest.numbers && prefillRequest.numbers.length > 0) {
        setNumberInput(prefillRequest.numbers[0]);
      }
    }
    onClearPrefill?.();
  }, [prefillRequest, onClearPrefill]);

  const isXskt = gameType.startsWith('XSKT');
  const isBallPickerGame = gameType === 'MEGA_645' || gameType === 'POWER_655';
  const maxBall = gameType === 'MEGA_645' ? 45 : 55;
  const isPro = profile.plan === 'PRO';

  const stationOptions = useMemo(() => {
    if (!isXskt) return [];
    const region = gameType === 'XSKT_MN' ? 'MN' : gameType === 'XSKT_MT' ? 'MT' : 'MB';
    const weekday = new Date(`${drawDate}T12:00:00+07:00`).getDay();
    const todayForRegion = getStationsByWeekday(region, weekday);
    const fullRegion = region === 'MN' ? MN_STATIONS : region === 'MT' ? MT_STATIONS : MB_STATIONS;
    const todayCodes = new Set(todayForRegion.map((s) => s.code));
    return [...todayForRegion, ...fullRegion.filter((s) => !todayCodes.has(s.code))];
  }, [isXskt, gameType, drawDate]);

  useEffect(() => {
    if (isXskt && stationOptions.length > 0) {
      if (!stationOptions.some((s) => s.code === stationCode)) {
        setStationCode(stationOptions[0].code);
      }
    }
  }, [isXskt, stationOptions, stationCode]);

  void tick;
  const savedTickets = ticketBookService.getSavedTickets();

  const stats = useMemo(() => {
    const total = savedTickets.length;
    const waiting = savedTickets.filter((t) => t.check_status === 'WAITING').length;
    const won = savedTickets.filter((t) => t.check_status === 'WON').length;
    const totalNetWon = savedTickets.reduce((sum, t) => sum + (t.net_win_amount || 0), 0);
    return { total, waiting, won, totalNetWon };
  }, [savedTickets]);

  const filteredTickets = useMemo(() => {
    if (statusFilter === 'ALL') return savedTickets;
    return savedTickets.filter((t) => t.check_status === statusFilter);
  }, [savedTickets, statusFilter]);

  const handleToggleBall = (ball: string) => {
    setFormError('');
    setSelectedBalls((prev) => {
      if (prev.includes(ball)) {
        const next = prev.filter((b) => b !== ball);
        setNumberInput(next.join(' '));
        return next;
      }
      if (prev.length >= 6) return prev;
      const next = [...prev, ball].sort((a, b) => Number(a) - Number(b));
      setNumberInput(next.join(' '));
      return next;
    });
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setPhotoBusy(true);
    try {
      const compressed = await compressTicketPhoto(file);
      setPhotoPreview(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể xử lý ảnh tờ vé.');
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFillSampleMatchingRealResult = () => {
    setFormError('');
    const all = lotteryFeedService.getAllResults();
    const matchDraw = all.find((d) => d.game_type === gameType);
    if (!matchDraw) return;

    setDrawDate(matchDraw.draw_date);
    if (matchDraw.region === 'VIETLOTT') {
      const vp = matchDraw.prizes_json as VietlottPrizes;
      if (vp.max3d) {
        setNumberInput(vp.max3d.db[0] || '123');
      } else {
        const six = vp.numbers.slice(0, 6);
        setSelectedBalls(six);
        setNumberInput(six.join(' '));
      }
      setNote(`Vé thử nghiệm đối chiếu kỳ ${matchDraw.draw_period}`);
    } else {
      const xp = matchDraw.prizes_json as XsktPrizes;
      setStationCode(matchDraw.station_code);
      const sampleNum = xp.g6?.[0]
        ? `12${xp.g6[0]}`.slice(-6)
        : xp.g7?.[0]
        ? `888${xp.g7[0]}`.slice(-5)
        : xp.db[0] || '482968';
      setNumberInput(sampleNum);
      setNote(`Vé giấy đối chiếu thử KQ thật ${matchDraw.station_name}`);
    }
  };

  const handleAddTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    let parsedNumbers: string[] = [];
    if (isBallPickerGame) {
      const rawTokens =
        selectedBalls.length === 6
          ? selectedBalls
          : numberInput
              .split(/[\s,.-]+/)
              .map((s) => s.trim())
              .filter(Boolean)
              .map((s) => s.padStart(2, '0'));

      const validUnique = Array.from(
        new Set(rawTokens.filter((s) => /^\d{2}$/.test(s) && Number(s) >= 1 && Number(s) <= maxBall))
      ).sort((a, b) => Number(a) - Number(b));

      if (validUnique.length !== 6) {
        setFormError(`Vui lòng chọn hoặc nhập đủ 6 cặp số hợp lệ từ 01 đến ${maxBall}.`);
        return;
      }
      parsedNumbers = validUnique;
    } else if (isXskt) {
      const cleaned = numberInput.replace(/\D/g, '');
      const expectedMin = gameType === 'XSKT_MB' ? 5 : 6;
      if (cleaned.length < expectedMin || cleaned.length > 6) {
        setFormError(
          gameType === 'XSKT_MB'
            ? 'Tờ vé XSKT Miền Bắc cần đủ 5 chữ số (VD: 48296).'
            : 'Tờ vé XSKT Miền Nam / Trung cần đủ 6 chữ số (VD: 482968).'
        );
        return;
      }
      parsedNumbers = [cleaned];
    } else {
      const tokens = numberInput
        .split(/[\s,.-]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (tokens.length === 0) {
        setFormError('Vui lòng nhập dãy số trên tờ vé Vietlott.');
        return;
      }
      parsedNumbers = tokens;
    }

    const stObj = ALL_STATIONS.find((s) => s.code === stationCode);
    const resolvedStationCode = isXskt ? stationCode : gameType;
    const resolvedStationName = isXskt
      ? stObj?.name || stationCode
      : getGameLabel(gameType);

    const res = await ticketBookService.addSavedTicket({
      gameType,
      stationCode: resolvedStationCode,
      stationName: resolvedStationName,
      drawDate,
      numbers: parsedNumbers,
      qty,
      purchaseChannel,
      note,
      photoDataUrl: photoPreview,
    });

    if (!res.ok) {
      setFormError(res.error || 'Không thể lưu tờ vé.');
      return;
    }

    setFormSuccess(
      'Đã lưu tờ vé vào Sổ cá nhân! Hệ thống sẽ tự động đối chiếu ngay khi có kết quả mở thưởng.'
    );
    setNumberInput('');
    setSelectedBalls([]);
    setNote('');
    setPhotoPreview(null);
    setQty(1);
  };

  const handleManualCheckAll = async () => {
    setCheckingNow(true);
    setCheckBanner('');
    await lotteryFeedService.syncRealResults(false);
    const res = await ticketBookService.runAutoCheckAllSavedTickets(false);
    setCheckingNow(false);

    if (res.checkedCount === 0) {
      setCheckBanner(
        res.waitingCount > 0
          ? `Hiện còn ${res.waitingCount} tờ vé chưa tới giờ mở thưởng hoặc chưa có kết quả chính thức.`
          : 'Tất cả các tờ vé có kết quả trong sổ đã được đối chiếu đầy đủ.'
      );
    } else {
      setCheckBanner(
        `Đã đối chiếu xong ${res.checkedCount} tờ vé: phát hiện ${res.wonCount} tờ TRÚNG THƯỞNG!`
      );
    }
  };

  const handleExportTicketsExcel = () => {
    if (!isPro) {
      onOpenPro();
      return;
    }
    const headers = [
      'Ngày mở thưởng',
      'Loại hình',
      'Nhà đài / Sản phẩm',
      'Dãy số trên vé',
      'SL tờ',
      'Nguồn mua',
      'Trạng thái',
      'Hạng giải khớp',
      'Trước thuế (VNĐ)',
      'Thuế TNCN (VNĐ)',
      'Thực nhận ước tính (VNĐ)',
      'Ghi chú',
    ];
    const rows = savedTickets.map((t) => [
      formatDateVN(t.draw_date),
      getGameLabel(t.game_type),
      t.station_name,
      t.numbers_json.join(' - '),
      t.qty,
      t.purchase_channel === 'VIETLOTT_SMS' ? 'Vietlott SMS' : 'Vé giấy bên ngoài',
      t.check_status === 'WON'
        ? 'TRÚNG THƯỞNG'
        : t.check_status === 'NOT_WON'
        ? 'Chưa trúng'
        : 'Đang chờ quay',
      t.win_tier || '-',
      t.win_amount || 0,
      t.tax_amount || 0,
      t.net_win_amount || 0,
      t.note || '',
    ]);
    exportToExcelXls(
      `so_luu_ve_xosovn_${todayIso}.xls`,
      'SoLuuVeCaNhan',
      headers,
      rows,
      `SỔ LƯU VÉ CÁ NHÂN & KẾT QUẢ DÒ THƯỞNG (${formatDateVN(todayIso)})`
    );
  };

  const detailPhoto = detailTicket ? ticketBookService.getTicketPhoto(detailTicket.id) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Tóm tắt Sổ lưu vé cá nhân (Single-elevation flat metrics bar) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 flex-1">
            <div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tổng vé đang lưu</p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {stats.total}
                {!isPro && (
                  <span className="text-xs font-normal text-slate-400 dark:text-slate-500">/{FREE_TICKET_LIMIT}</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Đang chờ mở thưởng</p>
              <p className="text-xl font-extrabold text-amber-700 dark:text-amber-400 font-mono tabular-nums mt-0.5">
                {stats.waiting}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tờ vé trúng thưởng</p>
              <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                {stats.won}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ước tính thực nhận</p>
              <p className="text-lg font-extrabold text-brand font-mono tabular-nums mt-0.5 truncate">
                {formatVND(stats.totalNetWon)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportTicketsExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Xuất Excel (.xls)
              {!isPro && <Crown className="w-3.5 h-3.5 text-amber-500" />}
            </button>

            <button
              type="button"
              disabled={checkingNow}
              onClick={() => void handleManualCheckAll()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:opacity-95 disabled:opacity-60 text-white text-xs font-bold transition-opacity whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingNow ? 'animate-spin' : ''}`} />
              {checkingNow ? 'Đang đối chiếu...' : 'Đối chiếu KQ thật ngay'}
            </button>
          </div>
        </div>

        {checkBanner && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Info className="w-4 h-4 text-brand shrink-0" />
            <span>{checkBanner}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* CỘT TRÁI: FORM NHẬP SỐ & CHỤP ẢNH TỜ VÉ */}
        <form
          onSubmit={handleAddTicket}
          className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-brand" />
              Lưu tờ vé mới vào sổ
            </h2>
            <button
              type="button"
              onClick={handleFillSampleMatchingRealResult}
              className="text-[11px] font-semibold text-brand hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              Điền thử vé khớp KQ thật
            </button>
          </div>

          {/* Kênh mua gốc */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Nguồn tờ vé
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'PAPER', label: 'Vé giấy bên ngoài' },
                  { id: 'VIETLOTT_SMS', label: 'Vietlott SMS' },
                ] as { id: PurchaseChannel; label: string }[]
              ).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setPurchaseChannel(ch.id)}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                    purchaseChannel === ch.id
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </div>

          {/* Loại hình & Ngày quay */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Loại hình xổ số
              </label>
              <select
                value={gameType}
                onChange={(e) => {
                  const next = e.target.value as GameType;
                  setGameType(next);
                  setSelectedBalls([]);
                  setNumberInput('');
                  if (next.startsWith('XSKT')) setPurchaseChannel('PAPER');
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="XSKT_MN">XSKT Miền Nam (6 số)</option>
                <option value="XSKT_MT">XSKT Miền Trung (6 số)</option>
                <option value="XSKT_MB">XSKT Miền Bắc (5 số)</option>
                <option value="POWER_655">Vietlott Power 6/55</option>
                <option value="MEGA_645">Vietlott Mega 6/45</option>
                <option value="MAX_3D">Vietlott Max 3D</option>
                <option value="KENO">Vietlott Keno</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Ngày mở thưởng
              </label>
              <input
                type="date"
                value={drawDate}
                onChange={(e) => setDrawDate(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Chọn nhà đài nếu là XSKT */}
          {isXskt && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nhà đài in trên tờ vé
              </label>
              <select
                value={stationCode}
                onChange={(e) => setStationCode(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {stationOptions.map((st) => (
                  <option key={st.code} value={st.code}>
                    Đài {st.name} ({st.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Nhập dãy số hoặc chọn bóng Vietlott */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {isBallPickerGame
                ? `Nhập hoặc chọn 6 cặp số (01–${maxBall})`
                : isXskt
                ? `Dãy số in trên tờ vé (${gameType === 'XSKT_MB' ? '5' : '6'} chữ số)`
                : 'Dãy số trên vé Vietlott'}
            </label>
            <input
              type="text"
              value={numberInput}
              onChange={(e) => {
                setNumberInput(e.target.value);
                if (isBallPickerGame) {
                  const tokens = e.target.value
                    .split(/[\s,.-]+/)
                    .map((s) => s.trim().padStart(2, '0'))
                    .filter((s) => /^\d{2}$/.test(s) && Number(s) >= 1 && Number(s) <= maxBall);
                  setSelectedBalls(Array.from(new Set(tokens)).slice(0, 6));
                }
              }}
              placeholder={
                isBallPickerGame
                  ? 'VD: 04 12 23 31 40 44'
                  : gameType === 'XSKT_MB'
                  ? 'VD: 48296'
                  : gameType === 'MAX_3D'
                  ? 'VD: 368'
                  : 'VD: 482968'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm font-mono font-bold tracking-wider tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />

            {isBallPickerGame && (
              <div className="mt-2.5 grid grid-cols-9 gap-1 p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-40 overflow-y-auto">
                {Array.from({ length: maxBall }, (_, i) => {
                  const b = String(i + 1).padStart(2, '0');
                  const active = selectedBalls.includes(b);
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => handleToggleBall(b)}
                      className={`h-7 rounded-md font-mono text-[11px] font-bold tabular-nums transition-colors ${
                        active
                          ? 'bg-brand text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Số lượng tờ & Ghi chú */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Số tờ</label>
              <input
                type="number"
                min={1}
                max={100}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-mono font-bold tabular-nums"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Ghi chú (tùy chọn)
              </label>
              <input
                type="text"
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Mua tại đại lý Q.3, vé giữ trong ví..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Chụp ảnh / Tải ảnh tờ vé giấy */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Chụp ảnh / Đính kèm ảnh tờ vé giấy (tùy chọn)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePickPhoto}
              className="hidden"
            />
            {photoPreview ? (
              <div className="relative rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950">
                <img
                  src={photoPreview}
                  alt="Ảnh tờ vé đã chụp"
                  className="w-full h-36 object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhotoPreview(null)}
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-red-600"
                  title="Xóa ảnh tờ vé"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 px-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-center gap-2 transition-colors"
              >
                <Camera className="w-4 h-4 text-brand" />
                {photoBusy ? 'Đang nén ảnh...' : 'Mở Camera chụp tờ vé / Chọn ảnh từ máy'}
              </button>
            )}
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
              Ảnh được nén gọn và lưu trực tiếp trên thiết bị để bạn đối chiếu nhanh tờ vé giấy gốc.
            </p>
          </div>

          {formError && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300 font-medium">
              {formError}
            </div>
          )}

          {formSuccess && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 font-medium">
              {formSuccess}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-lg bg-brand hover:opacity-95 text-white font-bold text-sm transition-opacity"
          >
            Lưu tờ vé vào Sổ theo dõi
          </button>
        </form>

        {/* CỘT PHẢI: DANH SÁCH VÉ ĐÃ LƯU & TRẠNG THÁI DÒ TỰ ĐỘNG */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Ticket className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Danh sách vé trong sổ ({filteredTickets.length})
                </h2>
              </div>

              <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto no-scrollbar max-w-full">
                {(
                  [
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'WAITING', label: 'Chờ quay' },
                    { id: 'WON', label: 'Trúng thưởng' },
                    { id: 'NOT_WON', label: 'Chưa trúng' },
                  ] as { id: StatusFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      statusFilter === tab.id
                        ? 'bg-white dark:bg-slate-900 text-brand shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTickets.length === 0 ? (
              <div className="p-10 text-center space-y-2.5">
                <Ticket className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {statusFilter === 'ALL'
                    ? 'Chưa có tờ vé nào trong sổ lưu của bạn'
                    : 'Không có tờ vé nào thuộc trạng thái này'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Nhập dãy số trên tờ vé giấy (hoặc bấm "Điền thử vé khớp KQ thật" ở khung bên trái) để trải nghiệm tính năng tự động đối chiếu và báo trúng thưởng.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTickets.map((t) => {
                  const hasPhoto = Boolean(ticketBookService.getTicketPhoto(t.id));
                  return (
                    <div
                      key={t.id}
                      className="p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-bold text-slate-900 dark:text-white">{t.station_name}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">{formatDateVN(t.draw_date)}</span>
                          <span>·</span>
                          <span>
                            {t.purchase_channel === 'VIETLOTT_SMS' ? 'Vietlott SMS' : 'Vé giấy'}
                          </span>
                          <span>·</span>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{t.qty} tờ</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {t.numbers_json.length > 1 ? (
                            t.numbers_json.map((ball, i) => (
                              <span
                                key={i}
                                className="w-8 h-8 rounded-full bg-brand text-white font-mono font-bold text-xs flex items-center justify-center tabular-nums"
                              >
                                {ball}
                              </span>
                            ))
                          ) : (
                            <span className="font-mono text-lg font-extrabold tracking-widest text-slate-900 dark:text-white tabular-nums">
                              {t.numbers_json[0]}
                            </span>
                          )}
                        </div>

                        {t.note && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{t.note}</p>}

                        {t.check_status === 'WON' && (
                          <div className="pt-1 text-xs text-emerald-800 dark:text-emerald-300 font-semibold flex flex-wrap items-center gap-2">
                            <Trophy className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{t.win_tier}</span>
                            <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              Thực nhận: {formatVND(t.net_win_amount || t.win_amount)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold">
                          {t.check_status === 'WON' ? (
                            <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-4 h-4" />
                              TRÚNG THƯỞNG
                            </span>
                          ) : t.check_status === 'NOT_WON' ? (
                            <span className="text-slate-400 dark:text-slate-500 inline-flex items-center gap-1">
                              <XCircle className="w-4 h-4" />
                              Chưa trúng
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                              <Clock className="w-4 h-4" />
                              Chờ kết quả
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailTicket(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {hasPhoto && <ImageIcon className="w-3.5 h-3.5 text-brand" />}
                            Chi tiết
                          </button>
                          <button
                            type="button"
                            onClick={() => void ticketBookService.deleteSavedTicket(t.id)}
                            aria-label="Xóa tờ vé"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <AdSlotBanner isPro={isPro} onOpenPro={onOpenPro} slotId="xosovn-ticket-book" variant="infeed" />
        </div>
      </div>

      {/* MODAL CHI TIẾT TỜ VÉ & HƯỚNG DẪN LĨNH THƯỞNG CHÍNH THỨC */}
      {detailTicket && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailTicket(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Chi tiết tờ vé — {detailTicket.station_name}
              </h3>
              <button
                type="button"
                onClick={() => setDetailTicket(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Loại hình</span>
                  <strong className="text-slate-900 dark:text-white">{getGameLabel(detailTicket.game_type)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Ngày mở thưởng</span>
                  <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatDateVN(detailTicket.draw_date)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Dãy số đã lưu</span>
                  <strong className="font-mono text-base text-red-700 dark:text-red-400 tabular-nums">
                    {detailTicket.numbers_json.join(' ')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Số lượng / Nguồn mua</span>
                  <strong className="text-slate-900 dark:text-white">
                    {detailTicket.qty} tờ ·{' '}
                    {detailTicket.purchase_channel === 'VIETLOTT_SMS' ? 'Vietlott SMS' : 'Vé giấy'}
                  </strong>
                </div>
              </div>

              {detailPhoto && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Ảnh tờ vé giấy đã chụp</p>
                  <img
                    src={detailPhoto}
                    alt="Ảnh chụp tờ vé"
                    className="w-full max-h-64 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950"
                  />
                </div>
              )}

              {detailTicket.check_status === 'WON' ? (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 p-4 space-y-2.5 text-xs">
                  <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Khớp giải thưởng: {detailTicket.win_tier}
                  </p>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-200 dark:border-emerald-800/60 tabular-nums">
                    <div>
                      <span className="text-slate-600 dark:text-slate-400 block">Trước thuế</span>
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {formatVND(detailTicket.win_amount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-600 dark:text-slate-400 block">Thuế TNCN (10%)</span>
                      <strong className="font-mono text-amber-800 dark:text-amber-300">
                        -{formatVND(detailTicket.tax_amount || 0)}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-600 dark:text-slate-400 block">Thực nhận</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {formatVND(detailTicket.net_win_amount || detailTicket.win_amount)}
                      </strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed pt-1 border-t border-emerald-200 dark:border-emerald-800/60">
                    <strong>Hướng dẫn nhận thưởng chính thức:</strong> Hãy bảo quản nguyên vẹn tờ vé gốc (không rách rời, chắp vá, tẩy xóa) và mang kèm CCCD đến Công ty XSKT tỉnh/thành phố phát hành (thời hạn 30 ngày) hoặc điểm bán hàng/chi nhánh Vietlott (thời hạn 60 ngày).
                  </p>
                </div>
              ) : (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-600 dark:text-slate-300">
                  {detailTicket.check_status === 'WAITING'
                    ? 'Tờ vé đang chờ kết quả mở thưởng chính thức từ nhà đài. Hệ thống sẽ tự động đối chiếu khi có dữ liệu.'
                    : 'Tờ vé này chưa trùng khớp hạng giải nào trong kỳ mở thưởng tương ứng.'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
