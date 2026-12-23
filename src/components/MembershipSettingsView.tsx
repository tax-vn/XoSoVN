import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  Cloud,
  Crown,
  LogOut,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { formatBillionVND } from '../constants/lotterySchedule';
import { lotteryFeedService } from '../services/lotteryFeed/lotteryFeedService';
import { ticketBookService } from '../services/ticketBookService/ticketBookService';
import { MemberProfile, ProBillingCycle } from '../types/lottery';

interface MembershipSettingsViewProps {
  profile: MemberProfile;
  isCloudMode: boolean;
}

export const MembershipSettingsView: React.FC<MembershipSettingsViewProps> = ({
  profile,
  isCloudMode,
}) => {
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

  useEffect(() => {
    setFullName(profile.full_name);
    setDrawReminder(profile.alert_settings.draw_reminder);
    setTicketAlert(profile.alert_settings.ticket_result_alert);
    setPowerThreshold(profile.alert_settings.jackpot_power_threshold_billion);
    setMegaThreshold(profile.alert_settings.jackpot_mega_threshold_billion);
  }, [profile]);

  const jackpots = lotteryFeedService.getLatestJackpots();
  const isPro = profile.plan === 'PRO';

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    const res = await ticketBookService.signInWithGoogle();
    if (!res.ok && res.error) setAuthError(res.error);
    setAuthBusy(false);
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
  };

  const handleSwitchPlan = async (targetPlan: 'FREE' | 'PRO') => {
    setPlanMessage('');
    const cycle: ProBillingCycle = targetPlan === 'PRO' ? billingCycle : 'NONE';
    await ticketBookService.setMembershipPlan(targetPlan, cycle);
    setPlanMessage(
      targetPlan === 'PRO'
        ? 'Đã kích hoạt Gói Thành viên Pro! Bạn đã mở khóa AI Phân tích Chuyên sâu (trong mục Thống kê & Phân tích), Xuất Excel (.xls), Backtest 30 kỳ, Cảnh báo Jackpot tùy chỉnh và ẩn toàn bộ quảng cáo.'
        : 'Đã chuyển về Gói Miễn phí (hiển thị banner AdSense để duy trì dịch vụ).'
    );
  };

  const comparisonRows: { feature: string; free: string; pro: string }[] = [
    {
      feature: 'Tra cứu kết quả XSKT 3 miền & Vietlott thật',
      free: 'Đầy đủ hàng ngày',
      pro: 'Đầy đủ + Ưu tiên đồng bộ',
    },
    {
      feature: 'Tường thuật trực tiếp quay thưởng (Live)',
      free: 'Đầy đủ 3 miền & Vietlott',
      pro: 'Đầy đủ 3 miền & Vietlott',
    },
    {
      feature: 'Sổ lưu vé giấy & tự động dò thưởng',
      free: 'Tối đa 10 tờ vé',
      pro: 'Không giới hạn số tờ vé',
    },
    {
      feature: 'AI Phân tích Thống kê Chuyên sâu',
      free: 'Chưa mở khóa',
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
      feature: 'Quảng cáo Google AdSense / AdMob',
      free: 'Hiển thị banner tài trợ',
      pro: 'Ẩn 100% quảng cáo',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Cam kết mô hình hoạt động hợp pháp */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>Mô hình tiện ích dữ liệu hợp pháp 100%</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            <strong>XoSoVN Live &amp; Smart</strong> là ứng dụng cung cấp thông tin kết quả xổ số chính thống, công cụ thống kê dữ liệu tham khảo và sổ lưu vé cá nhân. Nguồn doanh thu đến hoàn toàn từ quảng cáo Google AdSense/AdMob và gói phần mềm thành viên Pro — <strong>tuyệt đối không bán vé số online, không thu hộ tiền mua vé và không chi trả thưởng</strong>.
          </p>
        </div>

        {/* Trạng thái đồng bộ Cloud */}
        <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-2">
          {isCloudMode ? (
            <div className="flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="text-xs min-w-0">
                <p className="font-bold text-emerald-900">Đã đồng bộ Firebase Cloud</p>
                <p className="text-[11px] text-emerald-700 font-mono truncate max-w-[190px]">
                  {profile.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void ticketBookService.signOutGoogle()}
                className="p-1.5 rounded-md border border-emerald-200 bg-white text-slate-600 hover:text-red-600 hover:border-red-200"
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
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Cloud className="w-4 h-4 text-amber-300" />
              {authBusy ? 'Đang kết nối...' : 'Đăng nhập Google để đồng bộ Sổ vé'}
            </button>
          )}
          {authError && <p className="text-[11px] text-red-600">{authError}</p>}
        </div>
      </div>

      {/* 2. So sánh Gói Miễn phí vs Gói Thành viên Pro */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-600" />
              Gói Thành viên Phần mềm Pro (Công cụ Thống kê &amp; Lưu vé)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn chu kỳ phù hợp để mở khóa Xuất Excel, Backtest 30 kỳ, Cảnh báo Jackpot tùy chỉnh và trải nghiệm không quảng cáo.
            </p>
          </div>

          <div className="flex items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setBillingCycle('MONTHLY')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                billingCycle === 'MONTHLY'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo tháng
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('YEARLY')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                billingCycle === 'YEARLY'
                  ? 'bg-white text-red-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo năm (-35%)
            </button>
          </div>
        </div>

        {planMessage && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{planMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card Miễn phí */}
          <div
            className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-5 ${
              !isPro ? 'border-slate-900' : 'border-slate-200'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Cho người tra cứu hàng ngày</p>
                  <h3 className="text-lg font-extrabold text-slate-900">Gói Miễn phí</h3>
                </div>
                {!isPro && (
                  <span className="text-xs font-bold text-emerald-700">Đang sử dụng</span>
                )}
              </div>
              <p className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
                0đ <span className="text-xs font-normal text-slate-500 font-sans">/ mãi mãi</span>
              </p>
              <ul className="space-y-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-slate-500 shrink-0" />
                  Đầy đủ kết quả XSKT 3 miền &amp; Vietlott cập nhật thật
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-slate-500 shrink-0" />
                  Lưu tối đa 10 tờ vé trong sổ &amp; tự động dò thưởng
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-slate-500 shrink-0" />
                  Thống kê tần suất, đầu–đuôi &amp; lô gan cơ bản (có banner AdSense)
                </li>
              </ul>
            </div>

            <button
              type="button"
              disabled={!isPro}
              onClick={() => void handleSwitchPlan('FREE')}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              {!isPro ? 'Bạn đang ở Gói Miễn phí' : 'Chuyển về Gói Miễn phí'}
            </button>
          </div>

          {/* Card Gói Pro */}
          <div
            className={`bg-white rounded-xl border-2 p-5 flex flex-col justify-between gap-5 ${
              isPro ? 'border-amber-500 bg-amber-50/20' : 'border-red-600'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-red-700">
                    Cho người phân tích dữ liệu chuyên sâu
                  </p>
                  <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-amber-500" />
                    Gói Thành viên Pro
                  </h3>
                </div>
                {isPro && (
                  <span className="text-xs font-bold text-amber-700">Đang kích hoạt</span>
                )}
              </div>
              <p className="text-2xl font-extrabold font-mono text-red-700 tabular-nums">
                {billingCycle === 'YEARLY' ? '149.000đ' : '19.000đ'}{' '}
                <span className="text-xs font-normal text-slate-500 font-sans">
                  / {billingCycle === 'YEARLY' ? 'năm (~12.400đ/tháng)' : 'tháng'}
                </span>
              </p>
              <ul className="space-y-2 text-xs text-slate-700 pt-2 border-t border-slate-100">
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <strong>AI Phân tích Chuyên sâu</strong> trực tiếp trên dữ liệu thật &amp; kiểm định bộ số cá nhân
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <strong>Ẩn 100% quảng cáo</strong> trên toàn bộ trang kết quả &amp; sổ vé
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <strong>Xuất báo cáo Excel (.xls)</strong> cho Báo cáo AI, Thống kê, Kho lịch sử &amp; Sổ vé
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <strong>Phân tích 4 mô hình &amp; Backtest 30 kỳ</strong> + Lưu vé không giới hạn
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  <strong>Cảnh báo Jackpot tùy chỉnh</strong> ngưỡng riêng cho Power 6/55 &amp; Mega 6/45
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => void handleSwitchPlan('PRO')}
              className="w-full py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors"
            >
              {isPro
                ? `Cập nhật chu kỳ Pro (${billingCycle === 'YEARLY' ? 'Năm' : 'Tháng'})`
                : 'Kích hoạt dùng thử Gói Pro ngay'}
            </button>
          </div>
        </div>

        {/* Bảng so sánh chi tiết cụ thể giới hạn */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                  <th className="py-2.5 px-4">Tính năng &amp; Giới hạn cụ thể</th>
                  <th className="py-2.5 px-4">Gói Miễn phí</th>
                  <th className="py-2.5 px-4 text-red-700">Gói Thành viên Pro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisonRows.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-800">{row.feature}</td>
                    <td className="py-2.5 px-4 text-slate-600">{row.free}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{row.pro}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. Cài đặt Cảnh báo Jackpot & Nhắc giờ quay thưởng */}
      <form
        onSubmit={handleSaveAlerts}
        className="bg-white rounded-xl border border-slate-200 p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BellRing className="w-5 h-5 text-red-600" />
              Cài đặt Cảnh báo Jackpot &amp; Tự động báo trúng
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hệ thống đối chiếu giá trị Jackpot thực tế mới nhất và gửi thông báo ngay khi vượt mốc bạn chọn.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-slate-600">
              Power J1 hiện tại:{' '}
              <strong className="text-amber-700">{formatBillionVND(jackpots.power655J1)}</strong>
            </span>
            <span className="text-slate-600">
              Mega hiện tại:{' '}
              <strong className="text-red-700">{formatBillionVND(jackpots.mega645)}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên hiển thị của bạn
              </label>
              <input
                type="text"
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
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
                <strong className="text-slate-900 block">Tự động báo trúng vé trong Sổ lưu vé</strong>
                <span className="text-slate-500">
                  Gửi thông báo kèm số tiền thực nhận sau thuế TNCN ngay khi tờ vé bạn lưu khớp kết quả.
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
                <strong className="text-slate-900 block">Nhắc giờ quay thưởng hàng ngày</strong>
                <span className="text-slate-500">
                  Thông báo trước khung giờ mở thưởng Miền Nam (16:15), Miền Trung (17:15), Vietlott (18:00) và Miền Bắc (18:15).
                </span>
              </span>
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-semibold text-slate-700">
                  Ngưỡng cảnh báo Power 6/55 Jackpot 1
                </label>
                <span className="font-mono font-bold text-amber-700 tabular-nums">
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
                <label className="font-semibold text-slate-700">
                  Ngưỡng cảnh báo Mega 6/45 Jackpot
                </label>
                <span className="font-mono font-bold text-red-700 tabular-nums">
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-emerald-700 font-medium">{saveMessage}</div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Lưu cài đặt cảnh báo
          </button>
        </div>
      </form>
    </div>
  );
};
