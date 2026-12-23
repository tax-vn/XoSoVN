import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Cloud,
  Crown,
  LogOut,
  Radio,
  Ticket,
  Trophy,
} from 'lucide-react';
import { AnalyticsForecastView } from './components/AnalyticsForecastView';
import { LiveDrawView } from './components/LiveDrawView';
import { MembershipSettingsView } from './components/MembershipSettingsView';
import { ResultsHub } from './components/ResultsHub';
import { SavedTicketsView } from './components/SavedTicketsView';
import { formatBillionVND } from './constants/lotterySchedule';
import { lotteryFeedService } from './services/lotteryFeed/lotteryFeedService';
import { ticketBookService } from './services/ticketBookService/ticketBookService';
import { GameType } from './types/lottery';

type MainView = 'RESULTS' | 'LIVE' | 'ANALYTICS' | 'TICKET_BOOK' | 'PRO_ACCOUNT';

const VIEW_META: Record<MainView, { title: string; shortLabel: string }> = {
  RESULTS: { title: 'Kết quả XSKT 3 Miền & Vietlott', shortLabel: 'Kết quả' },
  LIVE: { title: 'Tường thuật Trực tiếp Quay thưởng', shortLabel: 'Trực tiếp' },
  ANALYTICS: { title: 'Thống kê Lịch sử & Phân tích Tham khảo', shortLabel: 'Thống kê' },
  TICKET_BOOK: { title: 'Sổ Lưu Vé Cá Nhân & Tự Động Dò Thưởng', shortLabel: 'Sổ lưu vé' },
  PRO_ACCOUNT: { title: 'Gói Thành Viên Pro & Cảnh Báo Jackpot', shortLabel: 'Gói Pro' },
};

export default function App() {
  const [activeView, setActiveView] = useState<MainView>('RESULTS');
  const [storeTick, setStoreTick] = useState(0);
  const [showNotiDropdown, setShowNotiDropdown] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const [ticketBookPrefill, setTicketBookPrefill] = useState<{
    gameType: GameType;
    stationCode?: string;
    numbers?: string[];
  } | null>(null);

  useEffect(() => {
    const unsub1 = ticketBookService.subscribe(() => setStoreTick((t) => t + 1));
    const unsub2 = lotteryFeedService.subscribe(() => setStoreTick((t) => t + 1));
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  void storeTick;
  const profile = ticketBookService.getProfile();
  const isPro = profile.plan === 'PRO';
  const isCloudMode = ticketBookService.isCloudMode();
  const notifications = ticketBookService.getNotifications();
  const unreadNotis = notifications.filter((n) => !n.read).length;
  const savedTicketsCount = ticketBookService.getSavedTickets().length;
  const jackpots = useMemo(() => lotteryFeedService.getLatestJackpots(), [storeTick]);

  const handleQuickGoogleLogin = async () => {
    setGoogleBusy(true);
    await ticketBookService.signInWithGoogle();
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

  const openProPage = () => {
    setActiveView('PRO_ACCOUNT');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: {
    id: MainView;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'RESULTS', label: 'Kết quả & Dò vé', shortLabel: 'Kết quả', icon: Trophy },
    { id: 'LIVE', label: 'Quay trực tiếp', shortLabel: 'Trực tiếp', icon: Radio },
    { id: 'ANALYTICS', label: 'Thống kê & Phân tích', shortLabel: 'Thống kê', icon: BarChart3 },
    { id: 'TICKET_BOOK', label: 'Sổ lưu vé', shortLabel: 'Sổ vé', icon: Ticket },
    { id: 'PRO_ACCOUNT', label: 'Gói Pro & Cảnh báo', shortLabel: 'Gói Pro', icon: Crown },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* DESKTOP SIDEBAR (252px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <button
            onClick={() => setActiveView('RESULTS')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-red-600 text-amber-300 font-extrabold text-sm flex items-center justify-center shadow-xs">
              XS
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900">
              XoSoVN <span className="text-red-600">Live</span>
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
                  setActiveView(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-red-50 text-red-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active
                        ? 'text-red-600'
                        : item.id === 'PRO_ACCOUNT'
                        ? 'text-amber-500'
                        : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'TICKET_BOOK' && savedTicketsCount > 0 && (
                  <span className="text-[11px] font-mono font-bold text-slate-500 tabular-nums">
                    {savedTicketsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Jackpot trực tiếp + Trạng thái Gói Pro & Firebase Cloud */}
        <div className="p-3.5 border-t border-slate-200 space-y-3 bg-slate-50/70">
          <div className="rounded-lg bg-white border border-amber-200 p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Power 6/55 J1</span>
              <strong className="font-mono text-amber-700 tabular-nums">
                {formatBillionVND(jackpots.power655J1)}
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Mega 6/45</span>
              <strong className="font-mono text-red-700 tabular-nums">
                {formatBillionVND(jackpots.mega645)}
              </strong>
            </div>
          </div>

          <button
            type="button"
            onClick={openProPage}
            className={`w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-between transition-colors ${
              isPro
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-amber-50/60 hover:border-amber-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Crown className={`w-3.5 h-3.5 ${isPro ? 'text-amber-600' : 'text-slate-400'}`} />
              {isPro ? 'Thành viên Pro' : 'Nâng cấp Gói Pro'}
            </span>
            <span className="text-[10px] font-semibold text-amber-700">
              {isPro ? 'Không QC' : '19k/tháng'}
            </span>
          </button>

          {isCloudMode ? (
            <div className="rounded-lg bg-white border border-emerald-200 p-2.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span>Đồng bộ Firebase Cloud</span>
              </div>
              <p className="text-[11px] text-slate-600 truncate font-mono" title={profile.email}>
                {profile.email}
              </p>
              <button
                type="button"
                onClick={() => void ticketBookService.signOutGoogle()}
                className="w-full py-1.5 px-2.5 rounded-md border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition-colors"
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
              className="w-full py-2 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Cloud className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              {googleBusy ? 'Đang đăng nhập...' : 'Đăng nhập Google'}
            </button>
          )}
        </div>
      </aside>

      {/* MAIN CONTENT COLUMN */}
      <div className="flex-1 lg:pl-[252px] flex flex-col min-w-0">
        {/* TOP HEADER (Clean 3-zone contract: Title — Alerts — Primary CTA) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setActiveView('RESULTS')}
              className="lg:hidden w-8 h-8 rounded-lg bg-red-600 text-amber-300 font-extrabold text-xs flex items-center justify-center shrink-0"
            >
              XS
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {VIEW_META[activeView].title}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Trung tâm Thông báo (Báo trúng vé & Cảnh báo Jackpot) */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowNotiDropdown((v) => !v);
                  if (unreadNotis > 0) {
                    void ticketBookService.markAllNotificationsRead();
                  }
                }}
                aria-label="Thông báo"
                className="relative w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
              >
                <Bell className="w-4 h-4" />
                {unreadNotis > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center font-mono">
                    {unreadNotis}
                  </span>
                )}
              </button>

              {showNotiDropdown && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-lg z-50 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>Thông báo trúng thưởng &amp; Jackpot ({notifications.length})</span>
                    <button
                      onClick={() => setShowNotiDropdown(false)}
                      className="text-slate-400 hover:text-slate-700 font-medium"
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400 text-center">Chưa có thông báo mới.</p>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div key={n.id} className="p-3 text-xs space-y-0.5 hover:bg-slate-50">
                          <p className="font-bold text-slate-900">{n.title}</p>
                          <p className="text-slate-600 leading-snug">{n.message}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {new Date(n.created_at).toLocaleString('vi-VN')}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 1 Primary CTA: Lưu tờ vé mới hoặc Gói Pro */}
            <button
              onClick={() =>
                setActiveView(activeView === 'TICKET_BOOK' ? 'PRO_ACCOUNT' : 'TICKET_BOOK')
              }
              className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              {activeView === 'TICKET_BOOK' ? (
                <>
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  {isPro ? 'Gói Pro' : 'Nâng cấp Pro'}
                </>
              ) : (
                <>
                  <Ticket className="w-3.5 h-3.5" />
                  Lưu tờ vé
                </>
              )}
            </button>
          </div>
        </header>

        {/* VIEWPORT CHÍNH */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-5 pb-24 lg:pb-10">
          {activeView === 'RESULTS' && (
            <ResultsHub
              isPro={isPro}
              onOpenPro={openProPage}
              onSaveToTicketBook={(gameType, stationCode) =>
                navigateToTicketBookWithPrefill({ gameType, stationCode })
              }
            />
          )}

          {activeView === 'LIVE' && <LiveDrawView />}

          {activeView === 'ANALYTICS' && (
            <AnalyticsForecastView
              isPro={isPro}
              onOpenPro={openProPage}
              onSaveNumbersToBook={navigateToTicketBookWithPrefill}
            />
          )}

          {activeView === 'TICKET_BOOK' && (
            <SavedTicketsView
              profile={profile}
              prefillRequest={ticketBookPrefill}
              onClearPrefill={() => setTicketBookPrefill(null)}
              onOpenPro={openProPage}
            />
          )}

          {activeView === 'PRO_ACCOUNT' && (
            <MembershipSettingsView profile={profile} isCloudMode={isCloudMode} />
          )}
        </main>

        {/* FOOTER MINH BẠCH PHÁP LÝ */}
        <footer className="hidden lg:block border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <span>
              XoSoVN Live &amp; Smart · Tổng hợp kết quả XSKT 3 miền &amp; Vietlott, thống kê tham khảo và sổ lưu vé cá nhân (
              {isCloudMode ? 'Đồng bộ Firebase Cloud' : 'Lưu cục bộ trên thiết bị'}).
            </span>
            <span className="tabular-nums">
              Không bán vé số online · Không cổ súy lô đề · Chỉ mang tính tham khảo
            </span>
          </div>
        </footer>
      </div>

      {/* MOBILE FIXED BOTTOM TAB BAR */}
      <nav
        aria-label="Điều hướng di động"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveView(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  active ? 'text-red-600' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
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
