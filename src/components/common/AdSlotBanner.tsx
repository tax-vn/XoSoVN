import React from 'react';
import { Crown } from 'lucide-react';

interface AdSlotBannerProps {
  isPro: boolean;
  onOpenPro: () => void;
  slotId: string;
  variant?: 'leaderboard' | 'infeed';
}

export const AdSlotBanner: React.FC<AdSlotBannerProps> = ({
  isPro,
  onOpenPro,
  slotId,
  variant = 'leaderboard',
}) => {
  if (isPro) return null;

  return (
    <aside
      aria-label="Không gian tài trợ"
      data-ad-slot={slotId}
      className={`rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-900/60 px-3.5 sm:px-4 ${
        variant === 'leaderboard' ? 'py-2.5' : 'py-3'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-bold tracking-wide shrink-0">
          Tài trợ
        </span>
        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
          Nâng cấp Gói Thành viên Pro để ẩn quảng cáo và mở khóa bộ công cụ AI chuyên sâu.
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenPro}
        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors whitespace-nowrap shrink-0"
      >
        <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
        Mở Gói Pro
      </button>
    </aside>
  );
};
