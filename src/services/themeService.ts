import { getVietnamNow } from '../constants/lotterySchedule';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentPalette = 'crimson' | 'amber' | 'emerald' | 'sapphire';
export type LayoutDensity = 'comfortable' | 'compact';
export type SeasonalMode = 'auto' | 'noel' | 'newyear2027' | 'off';
export type ActiveSeasonalTheme = 'noel' | 'newyear2027' | 'off';

export interface AppearancePrefs {
  themeMode: ThemeMode;
  accent: AccentPalette;
  density: LayoutDensity;
  seasonalMode: SeasonalMode;
  showSeasonalBanner: boolean;
}

const PREFS_STORAGE_KEY = 'xosovn_appearance_prefs_v1';

const DEFAULT_PREFS: AppearancePrefs = {
  themeMode: 'light',
  accent: 'crimson',
  density: 'comfortable',
  seasonalMode: 'auto',
  showSeasonalBanner: true,
};

/**
 * Tự động phát hiện mùa lễ hội theo giờ Việt Nam (UTC+7):
 * - Noel (Giáng Sinh): 15/12 -> 26/12 hằng năm
 * - Chúc Mừng Năm Mới 2027:
 *     + Tết Dương lịch 2027: 27/12 -> 15/01
 *     + Tết Nguyên Đán Đinh Mùi 2027: 01/02 -> 18/02 (Mùng 1 Tết 2027 là 06/02/2027)
 * - Ngoài các khoảng trên: tự động tắt.
 */
export function detectAutoSeasonalTheme(nowVn = getVietnamNow()): ActiveSeasonalTheme {
  const month = nowVn.getMonth() + 1; // 1..12
  const day = nowVn.getDate(); // 1..31

  if (month === 12 && day >= 15 && day <= 26) {
    return 'noel';
  }
  if ((month === 12 && day >= 27) || (month === 1 && day <= 15)) {
    return 'newyear2027';
  }
  if (month === 2 && day >= 1 && day <= 18) {
    return 'newyear2027';
  }
  return 'off';
}

export function resolveActiveSeasonalTheme(
  mode: SeasonalMode,
  nowVn = getVietnamNow()
): ActiveSeasonalTheme {
  if (mode === 'auto') {
    return detectAutoSeasonalTheme(nowVn);
  }
  return mode;
}

export function getSeasonalAutoScheduleLabel(nowVn = getVietnamNow()): string {
  const active = detectAutoSeasonalTheme(nowVn);
  if (active === 'noel') {
    return 'Đang trong mùa Giáng Sinh (15/12 – 26/12)';
  }
  if (active === 'newyear2027') {
    return 'Đang trong mùa Năm Mới 2027 (27/12 – 15/01 & Tết Đinh Mùi)';
  }
  return 'Ngoài khung lịch lễ hội (tự bật vào Noel 15–26/12 & Năm Mới 2027)';
}

type Listener = () => void;

class ThemeService {
  private prefs: AppearancePrefs;
  private listeners = new Set<Listener>();
  private mediaQuery: MediaQueryList | null = null;

  constructor() {
    this.prefs = this.load();
    if (typeof window !== 'undefined') {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      this.mediaQuery.addEventListener?.('change', () => {
        if (this.prefs.themeMode === 'system') {
          this.applyToDom();
          this.emit();
        }
      });
      this.applyToDom();
    }
  }

  private load(): AppearancePrefs {
    if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw) as Partial<AppearancePrefs>;
      return {
        themeMode:
          parsed.themeMode === 'light' ||
          parsed.themeMode === 'dark' ||
          parsed.themeMode === 'system'
            ? parsed.themeMode
            : DEFAULT_PREFS.themeMode,
        accent:
          parsed.accent === 'crimson' ||
          parsed.accent === 'amber' ||
          parsed.accent === 'emerald' ||
          parsed.accent === 'sapphire'
            ? parsed.accent
            : DEFAULT_PREFS.accent,
        density:
          parsed.density === 'comfortable' || parsed.density === 'compact'
            ? parsed.density
            : DEFAULT_PREFS.density,
        seasonalMode:
          parsed.seasonalMode === 'auto' ||
          parsed.seasonalMode === 'noel' ||
          parsed.seasonalMode === 'newyear2027' ||
          parsed.seasonalMode === 'off'
            ? parsed.seasonalMode
            : DEFAULT_PREFS.seasonalMode,
        showSeasonalBanner:
          typeof parsed.showSeasonalBanner === 'boolean'
            ? parsed.showSeasonalBanner
            : DEFAULT_PREFS.showSeasonalBanner,
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  private save() {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignore storage quota errors
    }
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getPrefs(): AppearancePrefs {
    return this.prefs;
  }

  isDarkEffective(): boolean {
    if (this.prefs.themeMode === 'dark') return true;
    if (this.prefs.themeMode === 'light') return false;
    return Boolean(this.mediaQuery?.matches);
  }

  getActiveSeasonal(): ActiveSeasonalTheme {
    return resolveActiveSeasonalTheme(this.prefs.seasonalMode);
  }

  applyToDom() {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const isDark = this.isDarkEffective();
    html.classList.toggle('dark', isDark);
    html.setAttribute('data-accent', this.prefs.accent);
    html.setAttribute('data-density', this.prefs.density);
  }

  updatePrefs(patch: Partial<AppearancePrefs>) {
    this.prefs = { ...this.prefs, ...patch };
    if (patch.seasonalMode && patch.seasonalMode !== 'off') {
      this.prefs.showSeasonalBanner = true;
    }
    this.save();
    this.applyToDom();
    this.emit();
  }
}

export const themeService = new ThemeService();
