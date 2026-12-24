import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Crown,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { ticketBookService } from '../services/ticketBookService/ticketBookService';
import {
  ADMIN_UNLIMITED_AI_QUOTA,
  AiQuotaGrant,
  MemberProfile,
  PRIMARY_ADMIN_EMAIL,
} from '../types/lottery';

interface AiAdminPanelProps {
  profile: MemberProfile;
  isCloudMode: boolean;
  isPrimaryAdmin: boolean;
}

export const AiAdminPanel: React.FC<AiAdminPanelProps> = ({
  profile,
  isCloudMode,
  isPrimaryAdmin,
}) => {
  const [users, setUsers] = useState<MemberProfile[]>([]);
  const [grants, setGrants] = useState<AiQuotaGrant[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Form cấp hạn mức theo email
  const [grantEmail, setGrantEmail] = useState('');
  const [grantQuota, setGrantQuota] = useState<number>(30);
  const [grantEnabled, setGrantEnabled] = useState(true);
  const [grantPro, setGrantPro] = useState(true);
  const [grantNote, setGrantNote] = useState('');

  // Chỉnh nhanh hạn mức từng user
  const [draftLimits, setDraftLimits] = useState<Record<string, number>>({});

  const loadAdminData = useCallback(async () => {
    if (!isPrimaryAdmin) return;
    setLoading(true);
    const [uList, gList] = await Promise.all([
      ticketBookService.adminFetchAllUsers(),
      ticketBookService.adminFetchAllGrants(),
    ]);
    setUsers(uList);
    setGrants(gList);
    const nextDrafts: Record<string, number> = {};
    uList.forEach((u) => {
      nextDrafts[u.id] = u.ai_quota_limit;
    });
    setDraftLimits(nextDrafts);
    setLoading(false);
  }, [isPrimaryAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.full_name.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  const totalAiUsed = useMemo(
    () => users.reduce((sum, u) => sum + (u.ai_quota_used || 0), 0),
    [users]
  );
  const activeAiUsers = useMemo(
    () => users.filter((u) => u.ai_enabled && u.ai_quota_limit > 0).length,
    [users]
  );

  const handleSignIn = async () => {
    setAuthBusy(true);
    await ticketBookService.signInWithGoogle();
    setAuthBusy(false);
  };

  const handleSaveUserQuota = async (
    u: MemberProfile,
    overrides?: {
      ai_enabled?: boolean;
      ai_quota_limit?: number;
      ai_quota_used?: number;
      plan?: 'FREE' | 'PRO';
    }
  ) => {
    setBusyId(u.id);
    setFeedback(null);
    const targetLimit =
      overrides?.ai_quota_limit !== undefined
        ? overrides.ai_quota_limit
        : Number(draftLimits[u.id] ?? u.ai_quota_limit);
    const res = await ticketBookService.adminUpdateUserAiQuota(u.id, {
      ai_enabled: overrides?.ai_enabled !== undefined ? overrides.ai_enabled : u.ai_enabled,
      ai_quota_limit: Math.max(0, Math.min(100000, Math.floor(targetLimit))),
      ai_quota_used: overrides?.ai_quota_used,
      plan: overrides?.plan,
    });
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Đã cập nhật quyền & hạn mức AI cho ${u.email}.` });
      await loadAdminData();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Không thể cập nhật hạn mức AI.' });
    }
    setBusyId(null);
  };

  const handleSubmitEmailGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('grant_form');
    setFeedback(null);
    const res = await ticketBookService.adminUpsertEmailGrant({
      email: grantEmail,
      ai_enabled: grantEnabled,
      ai_quota_limit: grantQuota,
      grant_pro: grantPro,
      note: grantNote,
    });
    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: `Đã cấp ${
          grantQuota >= 90000 ? 'không giới hạn' : `${grantQuota} lượt`
        } AI cho email ${grantEmail.trim().toLowerCase()}.`,
      });
      setGrantEmail('');
      setGrantNote('');
      await loadAdminData();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Không thể lưu hạn mức cấp phát.' });
    }
    setBusyId(null);
  };

  const handleDeleteGrant = async (grant: AiQuotaGrant) => {
    setBusyId(grant.id);
    setFeedback(null);
    const res = await ticketBookService.adminDeleteEmailGrant(grant.id);
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Đã xóa bản ghi cấp hạn mức của ${grant.email}.` });
      await loadAdminData();
    } else {
      setFeedback({ type: 'err', text: res.error || 'Không thể xóa bản ghi.' });
    }
    setBusyId(null);
  };

  // Trạng thái chưa đăng nhập đúng tài khoản chính thongbao.khaithue@gmail.com
  if (!isPrimaryAdmin) {
    const quota = ticketBookService.getAiQuotaStatus();
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-brand shrink-0" />
              Phân quyền Quản lý &amp; Hạn mức AI
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              Tài khoản chính <strong className="font-mono text-slate-900 dark:text-slate-100">{PRIMARY_ADMIN_EMAIL}</strong> nắm quyền quản trị AI và cấp phát hạn mức lượt phân tích AI cho các thành viên.
            </p>
          </div>

          {!isCloudMode && (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleSignIn()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold transition-opacity whitespace-nowrap shrink-0"
            >
              <Cloud className="w-4 h-4" />
              {authBusy ? 'Đang đăng nhập...' : 'Đăng nhập tài khoản chính'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400 block">Tài khoản hiện tại</span>
            <strong className="text-slate-900 dark:text-slate-100 font-mono block truncate mt-1">
              {profile.email || 'Chưa đăng nhập Google'}
            </strong>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400 block">Trạng thái quyền AI</span>
            <strong
              className={`block mt-1 ${
                quota.enabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {quota.enabled ? 'Đang được phép sử dụng' : 'Đang tạm khóa'}
            </strong>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400 block">Hạn mức AI của bạn</span>
            <strong className="text-slate-900 dark:text-slate-100 font-mono tabular-nums block mt-1">
              {quota.isUnlimited
                ? 'Không giới hạn'
                : `Còn ${quota.remaining} / ${quota.limit} lượt (đã dùng ${quota.used})`}
            </strong>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Banner xác nhận Tài khoản chính */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>Trung tâm Quản trị AI · Tài khoản Chính</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Đang đăng nhập với quyền Quản trị viên tối cao{' '}
            <strong className="font-mono text-slate-900 dark:text-slate-100">{profile.email}</strong> — toàn quyền cấp hạn mức AI, mở/khóa quyền AI và nâng cấp Pro cho người dùng.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAdminData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Tải lại danh sách
        </button>
      </div>

      {/* 4 KPI tổng quan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tổng tài khoản</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {users.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Đang mở quyền AI</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {activeAiUsers}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tổng lượt AI đã chạy</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
            {totalAiUsed}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Hạn mức cấp theo email</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-brand mt-1">
            {grants.length}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Form cấp hạn mức AI nhanh theo địa chỉ Email */}
      <form
        onSubmit={handleSubmitEmailGrant}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
      >
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand" />
            Cấp hạn mức sử dụng AI theo Email
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Áp dụng ngay cho tài khoản đã đăng nhập hoặc tự động kích hoạt ngay khi người đó đăng nhập Google lần đầu.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Email người nhận
            </label>
            <input
              type="email"
              required
              value={grantEmail}
              onChange={(e) => setGrantEmail(e.target.value)}
              placeholder="vd: thanhvien@gmail.com"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Hạn mức lượt AI
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={100000}
                value={grantQuota}
                onChange={(e) => setGrantQuota(Math.max(0, Math.min(100000, Number(e.target.value) || 0)))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={() => setGrantQuota(ADMIN_UNLIMITED_AI_QUOTA)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 hover:bg-slate-100 dark:hover:bg-slate-700"
                title="Đặt không giới hạn"
              >
                Vô hạn
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Ghi chú cấp phát (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={200}
              value={grantNote}
              onChange={(e) => setGrantNote(e.target.value)}
              placeholder="VD: Gói Pro tháng 12, khách hàng VIP..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
              <input
                type="checkbox"
                checked={grantEnabled}
                onChange={(e) => setGrantEnabled(e.target.checked)}
                className="rounded accent-red-600"
              />
              Cho phép sử dụng AI
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
              <input
                type="checkbox"
                checked={grantPro}
                onChange={(e) => setGrantPro(e.target.checked)}
                className="rounded accent-red-600"
              />
              Tự động mở khóa Gói Pro
            </label>
            <div className="flex items-center gap-1">
              {[10, 30, 100, 500].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGrantQuota(preset)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  +{preset}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busyId === 'grant_form'}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            {busyId === 'grant_form' ? 'Đang cấp phát...' : 'Cấp hạn mức AI'}
          </button>
        </div>
      </form>

      {/* Danh sách người dùng đã đăng nhập hệ thống */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-brand" />
            Danh sách tài khoản thành viên ({filteredUsers.length})
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo email hoặc tên..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {loading ? 'Đang tải danh sách tài khoản...' : 'Chưa có tài khoản phù hợp.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredUsers.map((u) => {
              const isSelfAdmin = u.email.toLowerCase() === PRIMARY_ADMIN_EMAIL;
              const isUnlimited = u.ai_quota_limit >= 90000;
              const usedPercent = isUnlimited
                ? 5
                : u.ai_quota_limit > 0
                ? Math.min(100, Math.round((u.ai_quota_used / u.ai_quota_limit) * 100))
                : 100;
              const draftVal = draftLimits[u.id] ?? u.ai_quota_limit;

              return (
                <div
                  key={u.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {u.full_name}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        · {isSelfAdmin ? 'Tài khoản chính' : u.plan === 'PRO' ? 'Thành viên Pro' : 'Gói Miễn phí'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate">
                      {u.email}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>
                        Đã dùng:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">{u.ai_quota_used}</strong> /{' '}
                        {isUnlimited ? '∞' : u.ai_quota_limit} lượt
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          u.ai_enabled
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-red-600 dark:text-red-400 font-semibold'
                        }
                      >
                        {u.ai_enabled ? 'AI đang mở' : 'AI đang khóa'}
                      </span>
                    </div>
                    {!isUnlimited && (
                      <div className="w-48 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${usedPercent}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {!isSelfAdmin && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={draftVal}
                        onChange={(e) =>
                          setDraftLimits((prev) => ({
                            ...prev,
                            [u.id]: Math.max(0, Math.min(100000, Number(e.target.value) || 0)),
                          }))
                        }
                        aria-label={`Hạn mức AI cho ${u.email}`}
                        className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2 py-1.5 text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleSaveUserQuota(u)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-bold hover:opacity-90 disabled:opacity-50"
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() =>
                          void handleSaveUserQuota(u, {
                            ai_quota_limit: Math.min(100000, u.ai_quota_limit + 20),
                            ai_enabled: true,
                          })
                        }
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Cộng thêm 20 lượt AI"
                      >
                        +20
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleSaveUserQuota(u, { ai_quota_used: 0 })}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Đặt lại số lượt đã dùng về 0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() =>
                          void handleSaveUserQuota(u, {
                            plan: u.plan === 'PRO' ? 'FREE' : 'PRO',
                          })
                        }
                        className={`p-1.5 rounded-lg border text-xs ${
                          u.plan === 'PRO'
                            ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                        title={u.plan === 'PRO' ? 'Chuyển về Free' : 'Cấp Gói Pro'}
                      >
                        <Crown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() =>
                          void handleSaveUserQuota(u, { ai_enabled: !u.ai_enabled })
                        }
                        className={`p-1.5 rounded-lg border ${
                          u.ai_enabled
                            ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                            : 'border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                        title={u.ai_enabled ? 'Khóa quyền AI' : 'Mở lại quyền AI'}
                      >
                        {u.ai_enabled ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Danh sách hạn mức đã cấp theo Email */}
      {grants.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Danh sách hạn mức AI đã cấp trước theo Email ({grants.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {grants.map((g) => (
              <div
                key={g.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate">
                    {g.email}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Hạn mức:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {g.ai_quota_limit >= 90000 ? 'Không giới hạn' : `${g.ai_quota_limit} lượt`}
                    </strong>{' '}
                    · {g.ai_enabled ? 'Đang mở' : 'Đang khóa'}
                    {g.grant_pro ? ' · Kèm Gói Pro' : ''}
                    {g.note ? ` · ${g.note}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === g.id}
                  onClick={() => void handleDeleteGrant(g)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-200 dark:hover:border-red-800"
                  title="Xóa bản ghi cấp phát"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
