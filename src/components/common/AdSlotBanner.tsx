import React from 'react';
import { Crown, ExternalLink } from 'lucide-react';

interface AdSlotBannerProps {
  isPro: boolean;
  onOpenPro: () => void;
  slotId: string;
  variant?: 'leaderboard' | 'infeed';
}

/**
 * Vị trí hiển thị quảng cáo hợp pháp (Google AdSense / AdMob).
 * - Tự động ẩn hoàn toàn đối với tài khoản Gói Thành viên Pro.
 * - Tuân thủ bố cục rõ ràng, có nhãn "Quảng cáo" minh bạch, không làm gián đoạn trải nghiệm tra cứu.
 */
export const AdSlotBanner: React.FC<AdSlotBannerProps> = ({
  isPro,
  onOpenPro,
  slotId,
  variant = 'leaderboard',
}) => {
  if (isPro) return null;

  return (
    <aside
      aria-label="Vị trí quảng cáo tài trợ"
      data-ad-slot={slotId}
      className={`rounded-xl border border-dashed border-slate-300 bg-slate-100/70 px-4 ${
        variant === 'leaderboard' ? 'py-3' : 'py-3.5'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wider shrink-0">
          Quảng cáo
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800 truncate">
            Vị trí hiển thị Google AdSense / AdMob (Slot: <span className="font-mono">{slotId}</span>)
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            Nguồn thu duy trì máy chủ đồng bộ kết quả XSKT 3 miền &amp; Vietlott miễn phí 24/7 — hoàn toàn không liên quan đến mua bán vé số.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenPro}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Crown className="w-3.5 h-3.5 text-amber-600" />
          Ẩn quảng cáo với Gói Pro
        </button>
        <span className="hidden md:inline-flex items-center text-[11px] text-slate-400">
          <ExternalLink className="w-3.5 h-3.5" />
        </span>
      </div>
    </aside>
  );
};
