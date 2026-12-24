import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Cloud,
  Crown,
  KeyRound,
  LogOut,
  Radio,
  Search,
  Ticket,
  Trophy,
} from 'lucide-react';
import { AppearancePopover } from './components/common/AppearancePopover';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { PWAInstallButton } from './components/common/PWAInstallButton';
import { QuickSearchAction, QuickSearchModal } from './components/common/QuickSearchModal';
import {
  SeasonalEffectsOverlay,
  SeasonalGreetingStrip,
} from './components/common/SeasonalEffectsOverlay';
import { ToastViewport } from './components/common/ToastViewport';
import { ResultsExternalJump, ResultsHub, ResultsSubTab } from './components/ResultsHub';
import { TodaySummaryStrip } from './components/TodaySummaryStrip';
import { formatBillionVND } from './constants/lotterySchedule';
import { lotteryFeedService } from './services/lotteryFeed/lotteryFeedService';
import { themeService } from './services/themeService';
import { showToast } from './services/toastService';
import { ticketBookService } from './services/ticketBookService/ticketBookService';
import { GameType } from './types/lottery';

// Code-split heavy secondary views for faster initial load and clean bundle chunks
const LiveDrawView = lazy(() =>
  import('./components/LiveDrawView').then((m) => ({ default: m.LiveDrawView }))
);
const AnalyticsForecastView = lazy(() =>
  import('./components/AnalyticsForecastView').then((m) => ({
    default: m.AnalyticsForecastView,
  }))
);
const SavedTicketsView = lazy(() =>
  import('./components/SavedTicketsView').then((m) => ({ default: m.SavedTicketsView }))
);
const MembershipSettingsView = lazy(() =>
  import('./components/MembershipSettingsView').then((m) => ({
    default: m.MembershipSettingsView,
  }))
);

type MainView = 'RESULTS' | 'LIVE' | 'ANALYTICS' | 'TICKET_BOOK' | 'PRO_ACCOUNT';

const VIEW_META: Record<MainView, { title: string; shortLabel: string }> = {
  RESULTS: { title: 'Kết quả XSKT 3 Miền & Vietlott', shortLabel: 'Kết quả' },
  LIVE: { title: 'Tường thuật Trực tiếp Quay thưởng', shortLabel: 'Trực tiếp' },
  ANALYTICS: { title: 'Thống kê Lịch sử & Phân tích AI', shortLabel: 'Thống kê' },
  TICKET_BOOK: { title: 'Sổ Lưu Vé & Tự Động Dò Thưởng', shortLabel: 'Sổ vé' },
  PRO_ACCOUNT: { title: 'Tài khoản, Gói Pro & Quản trị AI', shortLabel: 'Tài khoản' },
};

const ViewLoadingSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Đang tải dữ liệu">
    <div className="h-14 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="h-32 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
      <div className="h-32 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
      <div className="h-32 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
    </div>
    <div className="h-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
  </div>
);

export default function App() {
  const [activeView, setActiveView] = useState<MainView>('RESULTS');
  const [accountInitialTab, setAccountInitialTab] = useState<'ACCOUNT' | 'AI_ADMIN'>('ACCOUNT');
  const [storeTick, setStoreTick] = useState(0);
  const [themeTick, setThemeTick] = useState(0);
  const [showNotiDropdown, setShowNotiDropdown] = useState(false);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [resultsJump, setResultsJump] = useState<ResultsExternalJump | null>(null);

  const [ticketBookPrefill, setTicketBookPrefill] = useState<{
    gameType: GameType;
    stationCode?: string;
    numbers?: string[];
  } | null>(null);

  useEffect(() => {
    const unsub1 = ticketBookService.subscribe(() => setStoreTick((t) => t + 1));
    const unsub2 = lotteryFeedService.subscribe(() => setStoreTick((t) => t + 1));
    const unsub3 = themeService.subscribe(() => setThemeTick((t) => t + 1));
    return () => {
      unsub1();
      unsub2();
      unsub3();
    };
  }, []);

  // Global keyboard shortcut: Ctrl+K / Cmd+K opens Quick Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowQuickSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  void storeTick;
  void themeTick;

  const profile = ticketBookService.getProfile();
  const isPrimaryAdmin = ticketBookService.isPrimaryAdmin();
  const isPro = ticketBookService.isPro();
  const isCloudMode = ticketBookService.isCloudMode();
  const aiQuota = ticketBookService.getAiQuotaStatus();
  const notifications = ticketBookService.getNotifications();
  const unreadNotis = notifications.filter((n) => !n.read).length;
  const savedTicketsCount = ticketBookService.getSavedTickets().length;
  const jackpots = useMemo(() => lotteryFeedService.getLatestJackpots(), [storeTick]);

  const appearancePrefs = themeService.getPrefs();
  const activeSeasonal = themeService.getActiveSeasonal();

  const handleQuickGoogleLogin = async () => {
    setGoogleBusy(true);
    const res = await ticketBookService.signInWithGoogle();
    if (res.ok) {
      showToast('Đã đăng nhập và đồng bộ Firebase Cloud!', 'success');
    }
    setGoogleBusy(false);
  };

  const navigateToTicketBookWithPrefill = (payload: {
    gameType: GameType;
    stationCode?: string;
    numbers?: string[];
  }) => {
    setTicketBookPrefill(payload);
    setActiveView('TICKET_BOOK');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProPage = (subTab: 'ACCOUNT' | 'AI_ADMIN' = 'ACCOUNT') => {
    setAccountInitialTab(subTab);
    setActiveView('PRO_ACCOUNT');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpToResultTab = useCallback(
    (tab: ResultsSubTab, vietlottSub?: 'MEGA_645' | 'POWER_655' | 'MAX_3D' | 'KENO') => {
      setActiveView('RESULTS');
      setResultsJump({ tab, vietlottSub, nonce: Date.now() });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleQuickSearchExecute = useCallback(
    (action: QuickSearchAction) => {
      if (action.type === 'VIEW' && action.view) {
        if (action.view === 'PRO_ACCOUNT') setAccountInitialTab('ACCOUNT');
        setActiveView(action.view);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (action.type === 'RESULT_TAB' && action.resultTab) {
        jumpToResultTab(action.resultTab, action.vietlottSub);
        return;
      }
      if (action.type === 'TOGGLE_DARK') {
        const nextMode = themeService.isDarkEffective() ? 'light' : 'dark';
        themeService.updatePrefs({ themeMode: nextMode });
        showToast(
          nextMode === 'dark' ? 'Đã chuyển sang Giao diện Tối' : 'Đã chuyển sang Giao diện Sáng',
          'info'
        );
      }
    },
    [jumpToResultTab]
  );

  const navItems: {
    id: MainView;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'RESULTS', label: 'Kết quả & Dò vé', shortLabel: 'Kết quả', icon: Trophy },
    { id: 'LIVE', label: 'Quay trực tiếp', shortLabel: 'Trực tiếp', icon: Radio },
    { id: 'ANALYTICS', label: 'Thống kê & AI', shortLabel: 'Thống kê', icon: BarChart3 },
    { id: 'TICKET_BOOK', label: 'Sổ lưu vé', shortLabel: 'Sổ vé', icon: Ticket },
    { id: 'PRO_ACCOUNT', label: 'Tài khoản & Pro', shortLabel: 'Tài khoản', icon: Crown },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row transition-colors">
      {/* Hiệu ứng lễ hội Noel / Chúc Năm Mới 2027 (Canvas nhẹ mượt, không cản thao tác) */}
      <SeasonalEffectsOverlay activeTheme={activeSeasonal} />

      {/* Hệ thống thông báo nổi & trạng thái ngoại tuyến */}
      <ToastViewport />
      <OfflineIndicator />

      {/* Tìm kiếm nhanh toàn hệ thống (Ctrl+K) */}
      <QuickSearchModal
        open={showQuickSearch}
        onClose={() => setShowQuickSearch(false)}
        onExecute={handleQuickSearchExecute}
      />

      {/* DESKTOP SIDEBAR (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[256px] lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={() => setActiveView('RESULTS')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-brand text-amber-200 font-extrabold text-sm flex items-center justify-center shadow-xs">
              XS
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              XoSoVN <span className="text-brand">Live</span>
            </span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === 'PRO_ACCOUNT') setAccountInitialTab('ACCOUNT');
                  setActiveView(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-brand-soft text-brand'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active
                        ? 'text-brand'
                        : item.id === 'PRO_ACCOUNT'
                        ? 'text-amber-500'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'TICKET_BOOK' && savedTicketsCount > 0 && (
                  <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {savedTicketsCount}
                  </span>
                )}
              </button>
            );
          })}

          {isPrimaryAdmin && (
            <button
              onClick={() => openProPage('AI_ADMIN')}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeView === 'PRO_ACCOUNT' && accountInitialTab === 'AI_ADMIN'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span className="truncate">Quản trị AI (Admin)</span>
              </span>
            </button>
          )}
        </nav>

        {/* Jackpot trực tiếp + Cài PWA + Hạn mức AI + Tài khoản Cloud */}
        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Power 6/55 J1</span>
              <strong className="font-mono text-amber-700 dark:text-amber-400 tabular-nums">
                {formatBillionVND(jackpots.power655J1)}
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Mega 6/45</span>
              <strong className="font-mono text-brand tabular-nums">
                {formatBillionVND(jackpots.mega645)}
              </strong>
            </div>
          </div>

          <PWAInstallButton />

          <button
            type="button"
            onClick={() => openProPage(isPrimaryAdmin ? 'AI_ADMIN' : 'ACCOUNT')}
            className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400 text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 truncate">
              <Crown className={`w-3.5 h-3.5 shrink-0 ${isPro ? 'text-amber-500' : 'text-slate-400'}`} />
              <span className="truncate">{isPrimaryAdmin ? 'Admin Chính' : isPro ? 'Gói Pro' : 'Nâng cấp Pro'}</span>
            </span>
            <span className="text-[10px] font-mono font-bold text-brand tabular-nums shrink-0">
              {aiQuota.isPrimaryAdmin || aiQuota.isUnlimited
                ? 'AI ∞'
                : `AI ${aiQuota.remaining}/${aiQuota.limit}`}
            </span>
          </button>

          {isCloudMode ? (
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 p-2.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span>{isPrimaryAdmin ? 'Admin Firebase Cloud' : 'Firebase Cloud'}</span>
              </div>
              <p
                className="text-[11px] text-slate-600 dark:text-slate-400 truncate font-mono"
                title={profile.email}
              >
                {profile.email}
              </p>
              <button
                type="button"
                onClick={() => void ticketBookService.signOutGoogle()}
                className="w-full py-1.5 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Đăng xuất
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={googleBusy}
              onClick={() => void handleQuickGoogleLogin()}
              className="w-full py-2 px-2.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 text-xs font-bold flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 text-amber-300 dark:text-amber-600 shrink-0" />
              {googleBusy ? 'Đang đăng nhập...' : 'Đăng nhập Google'}
            </button>
          )}
        </div>
      </aside>

      {/* MAIN CONTENT COLUMN */}
      <div className="flex-1 lg:pl-[256px] flex flex-col min-w-0">
        {/* TOP HEADER (56px on mobile, 64px on desktop — crisp 3 zones) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setActiveView('RESULTS')}
              className="lg:hidden w-8 h-8 rounded-lg bg-brand text-amber-200 font-extrabold text-xs flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Về trang Kết quả"
            >
              XS
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {VIEW_META[activeView].title}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Nút Tìm kiếm nhanh & Tra cứu số (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setShowQuickSearch(true)}
              aria-label="Tìm kiếm nhanh (Ctrl+K)"
              title="Tìm nhanh số, nhà đài hoặc tính năng (Ctrl+K)"
              className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="hidden md:inline text-slate-500 dark:text-slate-400">
                Tra số / đài...
              </span>
              <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-700">
                Ctrl K
              </kbd>
            </button>

            {/* Bộ nút chỉnh Giao diện + Hiệu ứng Noel / Năm Mới 2027 */}
            <AppearancePopover />

            {/* Trung tâm Thông báo */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowNotiDropdown((v) => !v);
                  if (unreadNotis > 0) {
                    void ticketBookService.markAllNotificationsRead();
                  }
                }}
                aria-label="Thông báo"
                className="relative w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotis > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-brand text-white text-[10px] font-bold flex items-center justify-center font-mono">
                    {unreadNotis}
                  </span>
                )}
              </button>

              {showNotiDropdown && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    aria-hidden="true"
                    onClick={() => setShowNotiDropdown(false)}
                  />
                  <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-15 sm:top-auto sm:mt-2 sm:w-80 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                      <span>Thông báo ({notifications.length})</span>
                      <button
                        onClick={() => setShowNotiDropdown(false)}
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-medium cursor-pointer"
                      >
                        Đóng
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-400 text-center">
                          Chưa có thông báo mới.
                        </p>
                      ) : (
                        notifications.slice(0, 10).map((n) => (
                          <div
                            key={n.id}
                            className="p-3 text-xs space-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <p className="font-bold text-slate-900 dark:text-slate-100">{n.title}</p>
                            <p className="text-slate-600 dark:text-slate-400 leading-snug">
                              {n.message}
                            </p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {new Date(n.created_at).toLocaleString('vi-VN')}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* 1 Primary CTA */}
            <button
              onClick={() =>
                activeView === 'TICKET_BOOK'
                  ? openProPage(isPrimaryAdmin ? 'AI_ADMIN' : 'ACCOUNT')
                  : setActiveView('TICKET_BOOK')
              }
              className="h-9 px-3 sm:px-3.5 rounded-lg bg-brand text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {activeView === 'TICKET_BOOK' ? (
                <>
                  <Crown className="w-3.5 h-3.5 text-amber-200" />
                  <span className="hidden xs:inline">{isPrimaryAdmin ? 'Quản trị AI' : 'Gói Pro'}</span>
                </>
              ) : (
                <>
                  <Ticket className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lưu tờ vé</span>
                  <span className="sm:hidden">Lưu vé</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* VIEWPORT CHÍNH */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 lg:px-6 py-4 lg:py-6 pb-24 lg:pb-10">
          {/* Dải chào mừng lễ hội Noel / Chúc Năm Mới 2027 */}
          <SeasonalGreetingStrip
            activeTheme={activeSeasonal}
            seasonalMode={appearancePrefs.seasonalMode}
            visible={appearancePrefs.showSeasonalBanner}
            onChangeMode={(mode) => themeService.updatePrefs({ seasonalMode: mode })}
            onDismiss={() => themeService.updatePrefs({ showSeasonalBanner: false })}
          />

          {activeView === 'RESULTS' && (
            <>
              <TodaySummaryStrip
                onJumpToResultTab={(tab) => jumpToResultTab(tab)}
                onOpenLive={() => {
                  setActiveView('LIVE');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenTickets={() => {
                  setActiveView('TICKET_BOOK');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenAnalytics={() => {
                  setActiveView('ANALYTICS');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
              <ResultsHub
                isPro={isPro}
                onOpenPro={() => openProPage('ACCOUNT')}
                onSaveToTicketBook={(gameType, stationCode) =>
                  navigateToTicketBookWithPrefill({ gameType, stationCode })
                }
                externalJump={resultsJump}
              />
            </>
          )}

          <Suspense fallback={<ViewLoadingSkeleton />}>
            {activeView === 'LIVE' && <LiveDrawView />}

            {activeView === 'ANALYTICS' && (
              <AnalyticsForecastView
                isPro={isPro}
                onOpenPro={() => openProPage('ACCOUNT')}
                onSaveNumbersToBook={navigateToTicketBookWithPrefill}
              />
            )}

            {activeView === 'TICKET_BOOK' && (
              <SavedTicketsView
                profile={profile}
                prefillRequest={ticketBookPrefill}
                onClearPrefill={() => setTicketBookPrefill(null)}
                onOpenPro={() => openProPage('ACCOUNT')}
              />
            )}

            {activeView === 'PRO_ACCOUNT' && (
              <MembershipSettingsView
                profile={profile}
                isCloudMode={isCloudMode}
                isPrimaryAdmin={isPrimaryAdmin}
                initialSubTab={accountInitialTab}
              />
            )}
          </Suspense>
        </main>

        {/* FOOTER GỌN GÀNG */}
        <footer className="hidden lg:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <span>
              © 2026 XoSoVN Live &amp; Smart · Tổng hợp kết quả XSKT 3 miền &amp; Vietlott trực tuyến
            </span>
            <span className="tabular-nums">
              {isCloudMode ? 'Đồng bộ Firebase Cloud' : 'Lưu trữ cục bộ trên thiết bị'}
            </span>
          </div>
        </footer>
      </div>

      {/* MOBILE FIXED BOTTOM TAB BAR (64px ergonomic thumb navigation) */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (tab.id === 'PRO_ACCOUNT') setAccountInitialTab('ACCOUNT');
                  setActiveView(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
                  active ? 'text-brand' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-brand"
                  />
                )}
                <span className="relative">
                  <Icon className="w-5 h-5" />
                  {tab.id === 'TICKET_BOOK' && savedTicketsCount > 0 && (
                    <span className="absolute -top-1 -right-2 min-w-[14px] h-3.5 px-1 rounded-full bg-brand text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {savedTicketsCount > 9 ? '9+' : savedTicketsCount}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-semibold mt-1 tracking-tight whitespace-nowrap">
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
