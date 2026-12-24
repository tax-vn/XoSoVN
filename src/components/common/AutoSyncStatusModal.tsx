import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  RefreshCw,
  Server,
  X,
  AlertCircle,
  Cloud,
} from 'lucide-react';
import { formatDateISO, formatDateVN, getVietnamNow } from '../../constants/lotterySchedule';
import {
  lotteryFeedService,
  ServerAutoSyncStatus,
} from '../../services/lotteryFeed/lotteryFeedService';
import { showToast } from '../../services/toastService';

interface AutoSyncStatusModalProps {
  open: boolean;
  onClose: () => void;
}

export const AutoSyncStatusModal: React.FC<AutoSyncStatusModalProps> = ({ open, onClose }) => {
  const [serverStatus, setServerStatus] = useState<ServerAutoSyncStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [triggerBusy, setTriggerBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const unsub = lotteryFeedService.subscribe(() => setTick((t) => t + 1));
    return unsub;
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    void lotteryFeedService.fetchServerAutoSyncStatus().then((st) => {
      if (active) {
        setServerStatus(st);
        setLoading(false);
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  void tick;
  const clientStatus = lotteryFeedService.getSyncStatus();
  const todayIso = serverStatus?.todayDateVn || formatDateISO(getVietnamNow());

  // Fallback slot status computed directly from loaded results when on static GitHub Pages
  const allResults = lotteryFeedService.getAllResults();
  const countLocalToday = (region: 'MN' | 'MT' | 'MB' | 'VIETLOTT') =>
    allResults.filter((d) => d.region === region && d.draw_date === todayIso).length;

  const slots = serverStatus?.slots || [
    {
      id: 'MN' as const,
      label: 'XSKT Miền Nam',
      scheduleTimeVn: '16:15',
      cronWindowVn: '16:10 – 16:50 & 16:45 tự động',
      todayCompleted: countLocalToday('MN') > 0,
      todayCount: countLocalToday('MN'),
    },
    {
      id: 'MT' as const,
      label: 'XSKT Miền Trung',
      scheduleTimeVn: '17:15',
      cronWindowVn: '17:10 – 17:50 & 17:45 tự động',
      todayCompleted: countLocalToday('MT') > 0,
      todayCount: countLocalToday('MT'),
    },
    {
      id: 'VIETLOTT' as const,
      label: 'Vietlott (6/55, 6/45, 3D, Keno)',
      scheduleTimeVn: '18:00',
      cronWindowVn: '17:58 – 18:55 & 18:45 tự động',
      todayCompleted: countLocalToday('VIETLOTT') > 0,
      todayCount: countLocalToday('VIETLOTT'),
    },
    {
      id: 'MB' as const,
      label: 'XSKT Miền Bắc',
      scheduleTimeVn: '18:15',
      cronWindowVn: '18:10 – 18:55 & 18:45 tự động',
      todayCompleted: countLocalToday('MB') > 0,
      todayCount: countLocalToday('MB'),
    },
  ];

  const handleRunNow = async () => {
    setTriggerBusy(true);
    const res = await lotteryFeedService.triggerServerAutoSyncNow();
    if (res.scheduler) {
      setServerStatus(res.scheduler);
    }
    if (res.ok) {
      showToast('Đã đồng bộ xong kết quả xổ số mới nhất!', 'success');
    } else {
      showToast(res.error || 'Chưa thể đồng bộ lúc này, vui lòng thử lại sau.', 'warning');
    }
    setTriggerBusy(false);
  };

  const formatTimeShort = (iso: string | null) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        day: '2-digit',
        month: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Lịch tự động lấy kết quả xổ số hàng ngày"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Hệ thống tự động lấy KQ hàng ngày
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Múi giờ Việt Nam (UTC+7) · Ngày {formatDateVN(todayIso)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Tổng quan trạng thái kết nối & công tắc tự động */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                {serverStatus ? (
                  <Server className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                )}
                <span>
                  {serverStatus?.runtime === 'cloudflare-worker' ||
                  clientStatus.runtime === 'cloudflare-worker'
                    ? 'Cloudflare Worker (Trực tiếp từng phút)'
                    : serverStatus
                    ? 'Máy chủ tự động + GitHub Actions'
                    : 'Bản tự động cập nhật hàng ngày'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {serverStatus
                  ? serverStatus.currentWindowLabel
                  : 'Hệ thống tự động thu thập 3 lần/ngày (16:45, 17:45, 18:45 VN) và đồng bộ khi bạn mở ứng dụng.'}
              </p>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                Lần cập nhật gần nhất: {formatTimeShort(serverStatus?.lastRunAt || clientStatus.lastSyncedAt)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 flex flex-col justify-between gap-2.5">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <span className="block text-xs font-bold text-slate-900 dark:text-white">
                    Tự động làm mới trên trình duyệt
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Cập nhật mỗi 30 giây trong giờ quay trực tiếp và 15 phút ngoài giờ quay.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={clientStatus.autoSyncEnabled}
                  onChange={(e) => {
                    lotteryFeedService.setAutoSyncEnabled(e.target.checked);
                    showToast(
                      e.target.checked
                        ? 'Đã bật tự động cập nhật kết quả.'
                        : 'Đã tạm dừng tự động làm mới trên trình duyệt.',
                      'info'
                    );
                  }}
                  className="mt-0.5 w-4 h-4 rounded accent-red-600 shrink-0"
                />
              </label>

              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span>
                  Lượt kế tiếp:{' '}
                  {formatTimeShort(serverStatus?.nextRunAt || clientStatus.nextAutoSyncAt)}
                </span>
                <button
                  type="button"
                  disabled={triggerBusy || clientStatus.syncing}
                  onClick={() => void handleRunNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-bold hover:opacity-95 disabled:opacity-60 transition-opacity whitespace-nowrap cursor-pointer font-sans"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${triggerBusy || clientStatus.syncing ? 'animate-spin' : ''}`}
                  />
                  {triggerBusy ? 'Đang lấy...' : 'Chạy lấy KQ ngay'}
                </button>
              </div>
            </div>
          </div>

          {/* 4 khung giờ mở thưởng tự động trong ngày */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Lịch thu thập tự động hàng ngày (4 khung giờ Việt Nam)
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {slots.map((slot) => (
                <div
                  key={slot.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {slot.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Giờ quay {slot.scheduleTimeVn} · Quét tự động: {slot.cronWindowVn}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {slot.todayCompleted ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đã lấy ({slot.todayCount})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        Chờ kỳ hôm nay
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Nhật ký các lần chạy tự động gần nhất trên máy chủ */}
          {serverStatus && serverStatus.recentLogs.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Nhật ký đồng bộ tự động gần nhất
              </h3>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[460px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                      <th className="py-2 px-3">Thời gian</th>
                      <th className="py-2 px-3">Chế độ</th>
                      <th className="py-2 px-3 text-right">MN / MT / MB / VL</th>
                      <th className="py-2 px-3 text-right">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {serverStatus.recentLogs.slice(0, 6).map((log) => (
                      <tr key={log.id} className="bg-white dark:bg-slate-900">
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatTimeShort(log.at)}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {log.trigger === 'SCHEDULED'
                            ? 'Lịch tự động'
                            : log.trigger === 'STARTUP'
                            ? 'Khởi động'
                            : 'Thủ công'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {log.mn} / {log.mt} / {log.mb} / {log.vietlott}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {log.ok ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              OK ({log.durationMs}ms)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Thử lại sau
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {loading && !serverStatus && (
            <p className="text-xs text-slate-400 text-center">Đang tải trạng thái lịch đồng bộ...</p>
          )}
        </div>
      </div>
    </div>
  );
};
