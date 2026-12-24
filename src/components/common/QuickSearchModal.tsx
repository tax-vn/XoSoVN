import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Trophy,
  Radio,
  BarChart3,
  Ticket,
  Crown,
  Moon,
  Sun,
  Hash,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import { ALL_STATIONS, formatDateVN } from '../../constants/lotterySchedule';
import { lotteryFeedService } from '../../services/lotteryFeed/lotteryFeedService';
import { themeService } from '../../services/themeService';
import { DrawResult, VietlottPrizes, XsktPrizes } from '../../types/lottery';

export interface QuickSearchAction {
  type: 'VIEW' | 'RESULT_TAB' | 'TOGGLE_DARK';
  view?: 'RESULTS' | 'LIVE' | 'ANALYTICS' | 'TICKET_BOOK' | 'PRO_ACCOUNT';
  resultTab?: 'MN' | 'MT' | 'MB' | 'VIETLOTT' | 'CHECKER' | 'ARCHIVE';
  vietlottSub?: 'MEGA_645' | 'POWER_655' | 'MAX_3D' | 'KENO';
}

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  onExecute: (action: QuickSearchAction) => void;
}

interface NumberHit {
  draw: DrawResult;
  tierLabel: string;
  matchedValue: string;
  isExactSpecial: boolean;
}

function normalizeVietnamese(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  open,
  onClose,
  onExecute,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const trimmed = query.trim();
  const numericOnly = trimmed.replace(/\s+/g, '');
  const isNumberSearch = /^\d{2,6}$/.test(numericOnly);

  const numberMatches = useMemo<NumberHit[]>(() => {
    if (!open || !isNumberSearch) return [];
    const results = lotteryFeedService.getAllResults().slice(0, 140);
    const hits: NumberHit[] = [];

    for (const draw of results) {
      if (draw.region === 'VIETLOTT') {
        const vp = draw.prizes_json as VietlottPrizes;
        if (numericOnly.length === 2 && vp.numbers?.includes(numericOnly)) {
          hits.push({
            draw,
            tierLabel: draw.station_name,
            matchedValue: vp.numbers.slice(0, 6).join(' '),
            isExactSpecial: false,
          });
        } else if (numericOnly.length === 3 && vp.max3d) {
          if (vp.max3d.db.includes(numericOnly)) {
            hits.push({
              draw,
              tierLabel: 'Max 3D ĐB',
              matchedValue: numericOnly,
              isExactSpecial: true,
            });
          }
        }
        continue;
      }

      const xp = draw.prizes_json as XsktPrizes;
      const tierEntries: [string, string[] | undefined, boolean][] = [
        ['Đặc Biệt', xp.db, true],
        ['Giải Nhất', xp.g1, false],
        ['Giải Nhì', xp.g2, false],
        ['Giải Ba', xp.g3, false],
        ['Giải Tư', xp.g4, false],
        ['Giải Năm', xp.g5, false],
        ['Giải Sáu', xp.g6, false],
        ['Giải Bảy', xp.g7, false],
        ['Giải Tám', xp.g8, false],
      ];

      for (const [label, arr, isDb] of tierEntries) {
        if (!arr) continue;
        for (const val of arr) {
          if (val.endsWith(numericOnly)) {
            hits.push({
              draw,
              tierLabel: label,
              matchedValue: val,
              isExactSpecial: isDb,
            });
            break;
          }
        }
        if (hits.length >= 16) break;
      }
      if (hits.length >= 16) break;
    }

    return hits;
  }, [open, isNumberSearch, numericOnly]);

  const stationMatches = useMemo(() => {
    if (!open || !trimmed || isNumberSearch) return [];
    const q = normalizeVietnamese(trimmed);
    return ALL_STATIONS.filter(
      (st) =>
        normalizeVietnamese(st.name).includes(q) ||
        normalizeVietnamese(st.code).includes(q)
    ).slice(0, 6);
  }, [open, trimmed, isNumberSearch]);

  const quickCommands = useMemo(() => {
    const isDark = themeService.isDarkEffective();
    const base: {
      id: string;
      label: string;
      sub: string;
      icon: React.ComponentType<{ className?: string }>;
      action: QuickSearchAction;
    }[] = [
      {
        id: 'mn',
        label: 'Kết quả XSKT Miền Nam',
        sub: 'Quay thưởng 16:15 hàng ngày',
        icon: Trophy,
        action: { type: 'RESULT_TAB', resultTab: 'MN' },
      },
      {
        id: 'mt',
        label: 'Kết quả XSKT Miền Trung',
        sub: 'Quay thưởng 17:15 hàng ngày',
        icon: Trophy,
        action: { type: 'RESULT_TAB', resultTab: 'MT' },
      },
      {
        id: 'mb',
        label: 'Kết quả XSKT Miền Bắc',
        sub: 'Quay thưởng 18:15 hàng ngày',
        icon: Trophy,
        action: { type: 'RESULT_TAB', resultTab: 'MB' },
      },
      {
        id: 'power',
        label: 'Vietlott Power 6/55 & Mega 6/45',
        sub: 'Xem Jackpot 1, Jackpot 2, Max 3D, Keno',
        icon: Trophy,
        action: { type: 'RESULT_TAB', resultTab: 'VIETLOTT', vietlottSub: 'POWER_655' },
      },
      {
        id: 'checker',
        label: 'Dò vé số tự động & tính thuế TNCN',
        sub: 'Nhập nhiều tờ vé để đối chiếu ngay',
        icon: Search,
        action: { type: 'RESULT_TAB', resultTab: 'CHECKER' },
      },
      {
        id: 'live',
        label: 'Tường thuật Trực tiếp Quay thưởng',
        sub: 'Theo dõi lồng cầu thời gian thực',
        icon: Radio,
        action: { type: 'VIEW', view: 'LIVE' },
      },
      {
        id: 'analytics',
        label: 'Thống kê Lô gan & Phân tích AI chuyên sâu',
        sub: 'Biểu đồ tần suất, chu kỳ và cố vấn AI',
        icon: BarChart3,
        action: { type: 'VIEW', view: 'ANALYTICS' },
      },
      {
        id: 'tickets',
        label: 'Sổ lưu tờ vé cá nhân',
        sub: 'Quản lý vé giấy / Vietlott SMS tự dò thưởng',
        icon: Ticket,
        action: { type: 'VIEW', view: 'TICKET_BOOK' },
      },
      {
        id: 'account',
        label: 'Tài khoản, Gói Pro & Cảnh báo Jackpot',
        sub: 'Cấu hình cảnh báo, đồng bộ Cloud',
        icon: Crown,
        action: { type: 'VIEW', view: 'PRO_ACCOUNT' },
      },
      {
        id: 'theme',
        label: isDark ? 'Chuyển sang Giao diện Sáng' : 'Chuyển sang Giao diện Tối',
        sub: 'Đổi nhanh chế độ hiển thị Light / Dark',
        icon: isDark ? Sun : Moon,
        action: { type: 'TOGGLE_DARK' },
      },
    ];

    if (!trimmed) return base.slice(0, 7);
    if (isNumberSearch) return [];
    const q = normalizeVietnamese(trimmed);
    return base.filter(
      (cmd) =>
        normalizeVietnamese(cmd.label).includes(q) ||
        normalizeVietnamese(cmd.sub).includes(q)
    );
  }, [trimmed, isNumberSearch]);

  if (!open) return null;

  const run = (action: QuickSearchAction) => {
    onExecute(action);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-xs px-3 pt-14 sm:pt-20 pb-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh toàn hệ thống"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ô nhập tìm kiếm */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-brand shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập số cần tra cứu (VD: 68, 482968), tên đài (TP.HCM, Hà Nội) hoặc tính năng..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Xóa từ khóa"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
            ESC
          </kbd>
        </div>

        {/* Kết quả */}
        <div className="overflow-y-auto p-2.5 space-y-3">
          {/* 1. Tra cứu số trực tiếp */}
          {isNumberSearch && (
            <div>
              <div className="px-2 py-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-brand" />
                  Tra cứu số "{numericOnly}" trong kỳ mở thưởng gần nhất
                </span>
                <span className="font-mono tabular-nums">{numberMatches.length} kết quả</span>
              </div>

              {numberMatches.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Không thấy số <strong className="font-mono text-slate-800 dark:text-slate-200">{numericOnly}</strong> xuất hiện ở các kỳ quay gần nhất.
                </div>
              ) : (
                <div className="mt-1 space-y-1">
                  {numberMatches.map((hit, idx) => (
                    <button
                      key={`${hit.draw.id}-${idx}`}
                      type="button"
                      onClick={() =>
                        run({
                          type: 'RESULT_TAB',
                          resultTab:
                            hit.draw.region === 'VIETLOTT'
                              ? 'VIETLOTT'
                              : hit.draw.region,
                        })
                      }
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {hit.draw.station_name} ·{' '}
                          <span className={hit.isExactSpecial ? 'text-brand' : 'text-slate-600 dark:text-slate-300'}>
                            {hit.tierLabel}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Ngày {formatDateVN(hit.draw.draw_date)}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-brand tabular-nums shrink-0">
                        {hit.matchedValue}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => run({ type: 'RESULT_TAB', resultTab: 'CHECKER' })}
                className="mt-2 w-full flex items-center justify-between px-3 py-2 rounded-lg bg-brand-soft text-brand text-xs font-bold cursor-pointer"
              >
                <span>Mở công cụ Dò vé số &amp; tính thuế TNCN cho số {numericOnly}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 2. Kết quả nhà đài */}
          {stationMatches.length > 0 && (
            <div>
              <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Nhà đài XSKT &amp; Vietlott
              </p>
              <div className="space-y-0.5">
                {stationMatches.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      run({
                        type: 'RESULT_TAB',
                        resultTab: st.region === 'VIETLOTT' ? 'VIETLOTT' : st.region,
                      })
                    }
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-brand shrink-0" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {st.name}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {st.region} · {st.draw_time}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 3. Điều hướng & Lệnh nhanh */}
          {quickCommands.length > 0 && (
            <div>
              <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {trimmed ? 'Tính năng phù hợp' : 'Truy cập nhanh'}
              </p>
              <div className="space-y-0.5">
                {quickCommands.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => run(cmd.action)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {cmd.label}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {cmd.sub}
                          </span>
                        </span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!isNumberSearch && stationMatches.length === 0 && quickCommands.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Không tìm thấy kết quả cho "{trimmed}". Hãy thử nhập 2–6 chữ số (VD: 68) hoặc tên tỉnh thành.
            </div>
          )}
        </div>

        {/* Gợi ý phím tắt */}
        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Mẹo: Gõ 2–6 chữ số để tra nhanh lịch sử xuất hiện</span>
          <span className="hidden sm:inline font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
};
