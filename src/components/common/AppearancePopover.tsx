import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Monitor,
  Moon,
  Palette,
  Snowflake,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  AccentPalette,
  AppearancePrefs,
  getSeasonalAutoScheduleLabel,
  LayoutDensity,
  SeasonalMode,
  ThemeMode,
  themeService,
} from '../../services/themeService';

const ACCENT_OPTIONS: { id: AccentPalette; label: string; swatch: string }[] = [
  { id: 'crimson', label: 'Đỏ Tài Lộc', swatch: '#dc2626' },
  { id: 'amber', label: 'Vàng Hoàng Gia', swatch: '#d97706' },
  { id: 'emerald', label: 'Ngọc Lục Bảo', swatch: '#059669' },
  { id: 'sapphire', label: 'Xanh Đại Dương', swatch: '#2563eb' },
];

export const AppearancePopover: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => themeService.getPrefs());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return themeService.subscribe(() => setPrefs({ ...themeService.getPrefs() }));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const activeSeasonal = themeService.getActiveSeasonal();

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Tùy chỉnh giao diện và hiệu ứng lễ hội"
        title="Giao diện & Hiệu ứng Noel / Năm Mới 2027"
        className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
      >
        <Palette className="w-4 h-4 text-brand shrink-0" />
        <span className="hidden sm:inline">Giao diện</span>
        {activeSeasonal !== 'off' && (
          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
            {activeSeasonal === 'newyear2027' ? '2027' : 'Noel'}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-14 sm:top-auto sm:mt-2 sm:w-80 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Tùy chỉnh Giao diện &amp; Lễ hội
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Đóng bảng tùy chỉnh"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-4 text-xs">
            {/* 1. Chế độ Sáng / Tối / Hệ thống */}
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-700 dark:text-slate-300">Chế độ nền</p>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(
                  [
                    { id: 'light', label: 'Sáng', icon: Sun },
                    { id: 'dark', label: 'Tối', icon: Moon },
                    { id: 'system', label: 'Tự động', icon: Monitor },
                  ] as { id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }[]
                ).map((item) => {
                  const Icon = item.icon;
                  const active = prefs.themeMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => themeService.updatePrefs({ themeMode: item.id })}
                      className={`py-1.5 px-2 rounded-md font-semibold flex items-center justify-center gap-1 transition-colors ${
                        active
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Tông màu chủ đạo */}
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-700 dark:text-slate-300">Màu điểm nhấn</p>
              <div className="grid grid-cols-2 gap-1.5">
                {ACCENT_OPTIONS.map((opt) => {
                  const active = prefs.accent === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => themeService.updatePrefs({ accent: opt.id })}
                      className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? 'border-slate-900 dark:border-slate-200 bg-slate-50 dark:bg-slate-800 font-bold text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: opt.swatch }}
                        />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Mật độ hiển thị */}
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-700 dark:text-slate-300">Mật độ bố cục</p>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(
                  [
                    { id: 'comfortable', label: 'Tiêu chuẩn' },
                    { id: 'compact', label: 'Gọn gàng' },
                  ] as { id: LayoutDensity; label: string }[]
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => themeService.updatePrefs({ density: d.id })}
                    className={`py-1.5 rounded-md font-semibold transition-colors ${
                      prefs.density === d.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Hiệu ứng Lễ hội: Tự động / Noel / Năm Mới 2027 / Tắt */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Hiệu ứng Noel &amp; Năm Mới 2027
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'auto', label: 'Tự động theo lịch', icon: Sparkles },
                    { id: 'newyear2027', label: 'Năm Mới 2027', icon: Sparkles },
                    { id: 'noel', label: 'Giáng Sinh Noel', icon: Snowflake },
                    { id: 'off', label: 'Tắt hiệu ứng', icon: X },
                  ] as { id: SeasonalMode; label: string; icon: React.ComponentType<{ className?: string }> }[]
                ).map((s) => {
                  const Icon = s.icon;
                  const active = prefs.seasonalMode === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => themeService.updatePrefs({ seasonalMode: s.id })}
                      className={`px-2.5 py-2 rounded-lg border text-left flex items-center gap-1.5 font-semibold transition-colors ${
                        active
                          ? 'border-red-600 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{s.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {getSeasonalAutoScheduleLabel()}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
