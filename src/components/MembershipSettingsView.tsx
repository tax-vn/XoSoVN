import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  Cloud,
  Crown,
  KeyRound,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { formatBillionVND } from '../constants/lotterySchedule';
import { lotteryFeedService } from '../services/lotteryFeed/lotteryFeedService';
import { showToast } from '../services/toastService';
import { ticketBookService } from '../services/ticketBookService/ticketBookService';
import { MemberProfile, ProBillingCycle } from '../types/lottery';
import { AiAdminPanel } from './AiAdminPanel';
import { PWAInstallButton } from './common/PWAInstallButton';

interface MembershipSettingsViewProps {
  profile: MemberProfile;
  isCloudMode: boolean;
  isPrimaryAdmin: boolean;
  initialSubTab?: 'ACCOUNT' | 'AI_ADMIN';
}

export const MembershipSettingsView: React.FC<MembershipSettingsViewProps> = ({
  profile,
  isCloudMode,
  isPrimaryAdmin,
  initialSubTab = 'ACCOUNT',
}) => {
  const [subTab, setSubTab] = useState<'ACCOUNT' | 'AI_ADMIN'>(initialSubTab);
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>(
    profile.pro_billing_cycle === 'MONTHLY' ? 'MONTHLY' : 'YEARLY'
  );
  const [fullName, setFullName] = useState(profile.full_name);
  const [drawReminder, setDrawReminder] = useState(profile.alert_settings.draw_reminder);
  const [ticketAlert, setTicketAlert] = useState(profile.alert_settings.ticket_result_alert);
  const [powerThreshold, setPowerThreshold] = useState(
    profile.alert_settings.jackpot_power_threshold_billion
  );
  const [megaThreshold, setMegaThreshold] = useState(
    profile.alert_settings.jackpot_mega_threshold_billion
  );

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [planMessage, setPlanMessage] = useState('');
  const [browserNotiPermission, setBrowserNotiPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setFullName(profile.full_name);
    setDrawReminder(profile.alert_settings.draw_reminder);
    setTicketAlert(profile.alert_settings.ticket_result_alert);
    setPowerThreshold(profile.alert_settings.jackpot_power_threshold_billion);
    setMegaThreshold(profile.alert_settings.jackpot_mega_threshold_billion);
  }, [profile]);

  const jackpots = lotteryFeedService.getLatestJackpots();
  const isPro = profile.plan === 'PRO' || isPrimaryAdmin;
  const aiQuota = ticketBookService.getAiQuotaStatus();

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    const res = await ticketBookService.signInWithGoogle();
    if (!res.ok && res.error) setAuthError(res.error);
    setAuthBusy(false);
  };

  const handleEnableBrowserNoti = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Trình duyệt hiện tại không hỗ trợ thông báo đẩy.', 'warning');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotiPermission(perm);
      if (perm === 'granted') {
        new Notification('XoSoVN Live & Smart', {
          body: `Đã bật thông báo! Power 6/55 hiện tại: ${formatBillionVND(jackpots.power655J1)}.`,
          icon: './pwa-192x192.png',
        });
        showToast('Đã bật thông báo trình duyệt thành công!', 'success');
      } else {
        showToast('Bạn chưa cấp quyền thông báo cho trình duyệt.', 'info');
      }
    } catch {
      showToast('Không thể kích hoạt thông báo trong khung xem trước này.', 'warning');
    }
  };

  const handleSaveAlerts = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage('');
    await ticketBookService.updateAlertSettings(fullName, {
      draw_reminder: drawReminder,
      ticket_result_alert: ticketAlert,
      jackpot_power_threshold_billion: powerThreshold,
      jackpot_mega_threshold_billion: megaThreshold,
    });
    setSaveMessage('Đã lưu cấu hình cảnh báo Jackpot và thông báo tự động!');
    showToast('Đã lưu cài đặt cảnh báo thành công!', 'success');
  };

  const handleSwitchPlan = async (targetPlan: 'FREE' | 'PRO') => {
    setPlanMessage('');
    const cycle: ProBillingCycle = targetPlan === 'PRO' ? billingCycle : 'NONE';
    await ticketBookService.setMembershipPlan(targetPlan, cycle);
    const msg =
      targetPlan === 'PRO'
        ? 'Đã kích hoạt Gói Thành viên Pro! Bạn đã mở khóa AI Phân tích Chuyên sâu, Xuất Excel (.xls), Backtest 30 kỳ và ẩn quảng cáo.'
        : 'Đã chuyển về Gói Miễn phí.';
    setPlanMessage(msg);
    showToast(
      targetPlan === 'PRO' ? 'Đã kích hoạt Gói Thành viên Pro!' : 'Đã chuyển về Gói Miễn phí.',
      'success'
    );
  };

  const comparisonRows: { feature: string; free: string; pro: string }[] = [
    {
      feature: 'Tra cứu kết quả XSKT 3 miền & Vietlott trực tuyến',
      free: 'Đầy đủ hàng ngày',
      pro: 'Đầy đủ + Ưu tiên đồng bộ',
    },
    {
      feature: 'Tường thuật trực tiếp quay thưởng (Live)',
      free: 'Đầy đủ 3 miền & Vietlott',
      pro: 'Đầy đủ 3 miền & Vietlott',
    },
    {
      feature: 'Sổ lưu vé & tự động dò thưởng',
      free: 'Tối đa 10 tờ vé',
      pro: 'Không giới hạn số tờ vé',
    },
    {
      feature: 'AI Phân tích Thống kê Chuyên sâu',
      free: 'Theo hạn mức cấp phát',
      pro: 'Báo cáo định lượng AI + Kiểm định bộ số + Xuất Excel',
    },
    {
      feature: 'Thống kê tần suất, lô gan & Backtest',
      free: 'Thống kê cơ bản',
      pro: 'Full 4 mô hình + Backtest 30 kỳ',
    },
    {
      feature: 'Xuất báo cáo dữ liệu',
      free: 'Xuất CSV cơ bản',
      pro: 'Xuất Excel (.xls) đầy đủ cột',
    },
    {
      feature: 'Cảnh báo mốc Jackpot Power / Mega',
      free: 'Mốc mặc định hệ thống',
      pro: 'Tùy chỉnh mốc theo tỷ đồng',
    },
    {
      feature: 'Trải nghiệm không quảng cáo',
      free: 'Có banner tài trợ',
      pro: 'Ẩn 100% quảng cáo',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Thanh chuyển nhanh: Tài khoản & Gói Pro vs Quản trị quyền AI */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('ACCOUNT')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'ACCOUNT'
                ? 'bg-white dark:bg-slate-700 text-brand shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            Tài khoản &amp; Gói Pro
          </button>
          <button
            type="button"
            onClick={() => setSubTab('AI_ADMIN')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'AI_ADMIN'
                ? 'bg-white dark:bg-slate-700 text-brand shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {isPrimaryAdmin ? 'Quản trị AI (Admin)' : 'Quyền & Hạn mức AI'}
          </button>
        </div>

        {/* Trạng thái tài khoản Google Cloud */}
        <div className="flex items-center justify-between sm:justify-end gap-2">
          {isCloudMode ? (
            <div className="flex items-center gap-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-1.5 w-full sm:w-auto justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="text-xs min-w-0">
                  <p className="font-bold text-emerald-900 dark:text-emerald-200 truncate">
                    {isPrimaryAdmin ? 'Tài khoản Chính (Admin)' : 'Đã đồng bộ Cloud'}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono truncate max-w-[180px]">
                    {profile.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void ticketBookService.signOutGoogle()}
                className="p-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-red-600"
                title="Đăng xuất Google"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 text-xs font-bold transition-opacity whitespace-nowrap"
            >
              <Cloud className="w-4 h-4 text-amber-300 dark:text-amber-600" />
              {authBusy ? 'Đang kết nối...' : 'Đăng nhập Google'}
            </button>
          )}
        </div>
      </div>

      {authError && (
        <p className="text-xs text-red-600 dark:text-red-400 font-medium">{authError}</p>
      )}

      {/* TAB QUẢN TRỊ PHÂN QUYỀN & HẠN MỨC AI */}
      {subTab === 'AI_ADMIN' && (
        <AiAdminPanel
          profile={profile}
          isCloudMode={isCloudMode}
          isPrimaryAdmin={isPrimaryAdmin}
        />
      )}

      {/* TAB TÀI KHOẢN, GÓI PRO & CẢNH BÁO */}
      {subTab === 'ACCOUNT' && (
        <div className="space-y-5">
          {/* Tóm tắt quyền AI & Tài khoản hiện tại */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <ShieldCheck className="w-5 h-5 text-brand shrink-0" />
                <span>Hồ sơ thành viên &amp; Hạn mức AI</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {profile.full_name} · Gói hiện tại:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {isPro ? 'Thành viên Pro' : 'Miễn phí'}
                </strong>{' '}
                · Hạn mức AI:{' '}
                <strong className="font-mono text-brand">
                  {aiQuota.isPrimaryAdmin || aiQuota.isUnlimited
                    ? 'Không giới hạn'
                    : `${aiQuota.remaining}/${aiQuota.limit} lượt còn lại`}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="lg:hidden">
                <PWAInstallButton compact />
              </div>
              <button
                type="button"
                onClick={() => setSubTab('AI_ADMIN')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-brand" />
                {isPrimaryAdmin ? 'Mở bảng cấp hạn mức AI' : 'Xem chi tiết quyền AI'}
              </button>
            </div>
          </div>

          {/* So sánh Gói Miễn phí vs Gói Thành viên Pro */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Crown className="w-5 h-5 text-amber-500" />
                  Gói Thành viên Pro
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Mở khóa AI Phân tích Chuyên sâu, Xuất Excel (.xls), Backtest 30 kỳ và Cảnh báo Jackpot tùy chỉnh.
                </p>
              </div>

              <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBillingCycle('MONTHLY')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    billingCycle === 'MONTHLY'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Theo tháng
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('YEARLY')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    billingCycle === 'YEARLY'
                      ? 'bg-white dark:bg-slate-700 text-brand shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Theo năm (-35%)
                </button>
              </div>
            </div>

            {planMessage && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs font-medium text-amber-950 dark:text-amber-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{planMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Card Miễn phí */}
              <div
                className={`bg-white dark:bg-slate-900 rounded-xl border p-5 flex flex-col justify-between gap-5 ${
                  !isPro
                    ? 'border-slate-900 dark:border-slate-300'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Cho người tra cứu hàng ngày
                      </p>
                      <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                        Gói Miễn phí
                      </h3>
                    </div>
                    {!isPro && (
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        Đang sử dụng
                      </span>
                    )}
                  </div>
                  <p className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
                    0đ{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400 font-sans">
                      / mãi mãi
                    </span>
                  </p>
                  <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-slate-500 shrink-0" />
                      Đầy đủ kết quả XSKT 3 miền &amp; Vietlott cập nhật trực tuyến
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-slate-500 shrink-0" />
                      Lưu tối đa 10 tờ vé trong sổ &amp; tự động dò thưởng
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-slate-500 shrink-0" />
                      Thống kê tần suất, đầu–đuôi &amp; lô gan cơ bản
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!isPro || isPrimaryAdmin}
                  onClick={() => void handleSwitchPlan('FREE')}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
                >
                  {isPrimaryAdmin
                    ? 'Tài khoản chính luôn ở quyền Pro'
                    : !isPro
                    ? 'Bạn đang ở Gói Miễn phí'
                    : 'Chuyển về Gói Miễn phí'}
                </button>
              </div>

              {/* Card Gói Pro */}
              <div
                className={`bg-white dark:bg-slate-900 rounded-xl border-2 p-5 flex flex-col justify-between gap-5 ${
                  isPro
                    ? 'border-amber-500 bg-amber-50/20 dark:bg-amber-950/15'
                    : 'border-brand'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-brand">
                        Cho người phân tích dữ liệu chuyên sâu
                      </p>
                      <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Crown className="w-4 h-4 text-amber-500" />
                        Gói Thành viên Pro
                      </h3>
                    </div>
                    {isPro && (
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                        Đang kích hoạt
                      </span>
                    )}
                  </div>
                  <p className="text-2xl font-extrabold font-mono text-brand tabular-nums">
                    {billingCycle === 'YEARLY' ? '149.000đ' : '19.000đ'}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400 font-sans">
                      / {billingCycle === 'YEARLY' ? 'năm (~12.400đ/tháng)' : 'tháng'}
                    </span>
                  </p>
                  <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <strong>AI Phân tích Chuyên sâu</strong> trực tiếp trên dữ liệu thật &amp; kiểm định bộ số
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <strong>Ẩn 100% quảng cáo</strong> trên toàn bộ ứng dụng
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <strong>Xuất báo cáo Excel (.xls)</strong> cho AI, Thống kê, Kho lịch sử &amp; Sổ vé
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <strong>Phân tích 4 mô hình &amp; Backtest 30 kỳ</strong> + Lưu vé không giới hạn
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <strong>Cảnh báo Jackpot tùy chỉnh</strong> ngưỡng riêng cho Power 6/55 &amp; Mega 6/45
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSwitchPlan('PRO')}
                  className="w-full py-2.5 px-4 rounded-lg bg-brand text-white text-xs font-bold transition-colors"
                >
                  {isPro
                    ? `Cập nhật chu kỳ Pro (${billingCycle === 'YEARLY' ? 'Năm' : 'Tháng'})`
                    : 'Kích hoạt Gói Pro ngay'}
                </button>
              </div>
            </div>

            {/* Bảng so sánh chi tiết */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[520px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                      <th className="py-2.5 px-4">Tính năng &amp; Giới hạn</th>
                      <th className="py-2.5 px-4">Gói Miễn phí</th>
                      <th className="py-2.5 px-4 text-brand">Gói Thành viên Pro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {comparisonRows.map((row) => (
                      <tr key={row.feature} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-200">
                          {row.feature}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{row.free}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                          {row.pro}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Cài đặt Cảnh báo Jackpot & Nhắc giờ quay thưởng */}
          <form
            onSubmit={handleSaveAlerts}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-brand" />
                  Cài đặt Cảnh báo Jackpot &amp; Báo trúng tự động
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tự động gửi thông báo khi giá trị Jackpot vượt mốc bạn thiết lập.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">
                  Power J1:{' '}
                  <strong className="text-amber-700 dark:text-amber-400">
                    {formatBillionVND(jackpots.power655J1)}
                  </strong>
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  Mega:{' '}
                  <strong className="text-brand">{formatBillionVND(jackpots.mega645)}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tên hiển thị của bạn
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-semibold"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ticketAlert}
                    onChange={(e) => setTicketAlert(e.target.checked)}
                    className="mt-0.5 rounded accent-red-600"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100 block">
                      Tự động báo trúng vé trong Sổ lưu vé
                    </strong>
                    <span className="text-slate-500 dark:text-slate-400">
                      Gửi thông báo kèm số tiền thực nhận sau thuế TNCN ngay khi tờ vé khớp kết quả.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={drawReminder}
                    onChange={(e) => setDrawReminder(e.target.checked)}
                    className="mt-0.5 rounded accent-red-600"
                  />
                  <span>
                    <strong className="text-slate-900 dark:text-slate-100 block">
                      Nhắc giờ quay thưởng hàng ngày
                    </strong>
                    <span className="text-slate-500 dark:text-slate-400">
                      Thông báo trước giờ quay Miền Nam (16:15), Miền Trung (17:15), Vietlott (18:00) và Miền Bắc (18:15).
                    </span>
                  </span>
                </label>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      Ngưỡng cảnh báo Power 6/55 Jackpot 1
                    </label>
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      Từ {powerThreshold} tỷ đồng
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={300}
                    step={5}
                    value={powerThreshold}
                    onChange={(e) => setPowerThreshold(Number(e.target.value))}
                    className="w-full accent-red-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>30 tỷ</span>
                    <span>150 tỷ</span>
                    <span>300 tỷ</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      Ngưỡng cảnh báo Mega 6/45 Jackpot
                    </label>
                    <span className="font-mono font-bold text-brand tabular-nums">
                      Từ {megaThreshold} tỷ đồng
                    </span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={150}
                    step={2}
                    value={megaThreshold}
                    onChange={(e) => setMegaThreshold(Number(e.target.value))}
                    className="w-full accent-red-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>12 tỷ</span>
                    <span>80 tỷ</span>
                    <span>150 tỷ</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2.5">
                {browserNotiPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={() => void handleEnableBrowserNoti()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5 text-brand" />
                    {browserNotiPermission === 'granted'
                      ? 'Gửi thông báo thử'
                      : 'Bật thông báo thiết bị'}
                  </button>
                )}
                {saveMessage && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    {saveMessage}
                  </span>
                )}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold transition-opacity whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu cài đặt cảnh báo
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
