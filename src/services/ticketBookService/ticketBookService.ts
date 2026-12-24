import { User as FirebaseAuthUser } from 'firebase/auth';
import {
  formatBillionVND,
  formatDateISO,
  formatDateVN,
  formatVND,
  getVietnamNow,
} from '../../constants/lotterySchedule';
import {
  ADMIN_UNLIMITED_AI_QUOTA,
  AiQuotaGrant,
  AppNotification,
  DEFAULT_USER_AI_QUOTA,
  DrawResult,
  GameType,
  MemberProfile,
  MembershipPlan,
  PRIMARY_ADMIN_EMAIL,
  ProBillingCycle,
  PurchaseChannel,
  SavedTicket,
} from '../../types/lottery';
import {
  checkSingleTicket,
  lotteryFeedService,
} from '../lotteryFeed/lotteryFeedService';
import {
  firestoreTicketAdapter,
  isPrimaryAdminEmail,
} from './firestoreTicketAdapter';

const LOCAL_STATE_KEY = 'xosovn_ticket_book_state_v2';
const LOCAL_PHOTOS_KEY = 'xosovn_ticket_photos_v1';

export const FREE_TICKET_LIMIT = 10;

interface LocalTicketBookState {
  profile: MemberProfile;
  tickets: SavedTicket[];
  notifications: AppNotification[];
}

function buildDefaultLocalState(): LocalTicketBookState {
  const todayIso = formatDateISO(getVietnamNow());
  return {
    profile: {
      id: 'local_guest',
      email: '',
      full_name: 'Khách (Lưu trên thiết bị)',
      role: 'USER',
      plan: 'FREE',
      pro_billing_cycle: 'NONE',
      ai_enabled: true,
      ai_quota_limit: DEFAULT_USER_AI_QUOTA,
      ai_quota_used: 0,
      created_at: new Date().toISOString(),
      alert_settings: {
        draw_reminder: true,
        ticket_result_alert: true,
        jackpot_power_threshold_billion: 80,
        jackpot_mega_threshold_billion: 25,
      },
    },
    tickets: [],
    notifications: [
      {
        id: 'noti_welcome_app',
        user_id: 'local_guest',
        title: 'Chào mừng đến với XoSoVN Live & Smart',
        message: `Lưu dãy số hoặc chụp ảnh tờ vé ngày ${formatDateVN(
          todayIso
        )} vào Sổ vé để hệ thống tự động đối chiếu khi có kết quả mở thưởng.`,
        category: 'SYSTEM',
        read: false,
        created_at: new Date().toISOString(),
      },
    ],
  };
}

function loadLocalState(): LocalTicketBookState {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY) || localStorage.getItem('xosovn_ticket_book_state_v1');
    if (!raw) return buildDefaultLocalState();
    const parsed = JSON.parse(raw) as LocalTicketBookState;
    if (!parsed || !parsed.profile || !Array.isArray(parsed.tickets)) {
      return buildDefaultLocalState();
    }
    return {
      ...parsed,
      profile: {
        ...buildDefaultLocalState().profile,
        ...parsed.profile,
        role: parsed.profile.role === 'ADMIN' ? 'ADMIN' : 'USER',
        ai_enabled: parsed.profile.ai_enabled ?? true,
        ai_quota_limit: Number(parsed.profile.ai_quota_limit ?? DEFAULT_USER_AI_QUOTA),
        ai_quota_used: Number(parsed.profile.ai_quota_used ?? 0),
      },
    };
  } catch {
    return buildDefaultLocalState();
  }
}

function loadLocalPhotos(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_PHOTOS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function saveLocalPhotos(map: Record<string, string>) {
  try {
    localStorage.setItem(LOCAL_PHOTOS_KEY, JSON.stringify(map));
  } catch {
    const keys = Object.keys(map);
    if (keys.length > 1) {
      delete map[keys[0]];
      try {
        localStorage.setItem(LOCAL_PHOTOS_KEY, JSON.stringify(map));
      } catch {
        // Ignore storage quota overflow gracefully
      }
    }
  }
}

type Listener = () => void;

class TicketBookService {
  private localState: LocalTicketBookState;
  private photosMap: Record<string, string>;
  private listeners = new Set<Listener>();

  // Cloud state
  private fbUser: FirebaseAuthUser | null = null;
  private cloudProfile: MemberProfile | null = null;
  private cloudTickets: SavedTicket[] = [];
  private cloudNotifications: AppNotification[] = [];

  private alertedJackpotKeys = new Set<string>();
  private autoCheckRunning = false;

  constructor() {
    this.localState = loadLocalState();
    this.photosMap = loadLocalPhotos();

    firestoreTicketAdapter.start({
      onAuthState: (_ready, fbUser) => {
        this.fbUser = fbUser;
        this.emit();
      },
      onProfile: (profile) => {
        this.cloudProfile = profile;
        this.emit();
        if (profile) {
          this.evaluateJackpotAlerts();
        }
      },
      onSavedTickets: (tickets) => {
        this.cloudTickets = tickets;
        this.emit();
        void this.runAutoCheckAllSavedTickets(true);
      },
      onNotifications: (notis) => {
        this.cloudNotifications = notis;
        this.emit();
      },
    });

    lotteryFeedService.subscribe(() => {
      void this.runAutoCheckAllSavedTickets(true);
      this.evaluateJackpotAlerts();
    });
  }

  private persistLocal() {
    try {
      localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(this.localState));
    } catch {
      // Ignore quota errors
    }
    this.emit();
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // ---- AUTH, PROFILE & AI PERMISSIONS ----

  isCloudMode(): boolean {
    return this.fbUser !== null;
  }

  isPrimaryAdmin(): boolean {
    return Boolean(this.fbUser && isPrimaryAdminEmail(this.fbUser.email));
  }

  getProfile(): MemberProfile {
    if (this.fbUser && this.cloudProfile) {
      return this.cloudProfile;
    }
    if (this.fbUser) {
      const admin = isPrimaryAdminEmail(this.fbUser.email);
      return {
        id: this.fbUser.uid,
        email: this.fbUser.email || '',
        full_name: this.fbUser.displayName || 'Thành viên XoSoVN',
        role: admin ? 'ADMIN' : 'USER',
        plan: admin ? 'PRO' : 'FREE',
        pro_billing_cycle: admin ? 'YEARLY' : 'NONE',
        ai_enabled: true,
        ai_quota_limit: admin ? ADMIN_UNLIMITED_AI_QUOTA : DEFAULT_USER_AI_QUOTA,
        ai_quota_used: 0,
        created_at: new Date().toISOString(),
        alert_settings: this.localState.profile.alert_settings,
      };
    }
    return this.localState.profile;
  }

  isPro(): boolean {
    const p = this.getProfile();
    return p.plan === 'PRO' || this.isPrimaryAdmin();
  }

  getAiQuotaStatus(): {
    isPrimaryAdmin: boolean;
    enabled: boolean;
    limit: number;
    used: number;
    remaining: number;
    isUnlimited: boolean;
    canRun: boolean;
    reason?: string;
  } {
    const profile = this.getProfile();
    const admin = this.isPrimaryAdmin();

    if (admin) {
      return {
        isPrimaryAdmin: true,
        enabled: true,
        limit: ADMIN_UNLIMITED_AI_QUOTA,
        used: profile.ai_quota_used,
        remaining: ADMIN_UNLIMITED_AI_QUOTA,
        isUnlimited: true,
        canRun: true,
      };
    }

    const isUnlimited = profile.ai_quota_limit >= 90000;
    const remaining = Math.max(0, profile.ai_quota_limit - profile.ai_quota_used);

    if (!profile.ai_enabled) {
      return {
        isPrimaryAdmin: false,
        enabled: false,
        limit: profile.ai_quota_limit,
        used: profile.ai_quota_used,
        remaining: 0,
        isUnlimited: false,
        canRun: false,
        reason: `Quyền sử dụng AI của tài khoản hiện đang tạm khóa. Liên hệ tài khoản chính (${PRIMARY_ADMIN_EMAIL}) để mở lại.`,
      };
    }

    if (!isUnlimited && remaining <= 0) {
      return {
        isPrimaryAdmin: false,
        enabled: true,
        limit: profile.ai_quota_limit,
        used: profile.ai_quota_used,
        remaining: 0,
        isUnlimited: false,
        canRun: false,
        reason: `Bạn đã dùng hết ${profile.ai_quota_limit}/${profile.ai_quota_limit} lượt AI được cấp. Liên hệ tài khoản chính (${PRIMARY_ADMIN_EMAIL}) để được cấp thêm hạn mức.`,
      };
    }

    return {
      isPrimaryAdmin: false,
      enabled: true,
      limit: profile.ai_quota_limit,
      used: profile.ai_quota_used,
      remaining,
      isUnlimited,
      canRun: true,
    };
  }

  async consumeAiQuota(): Promise<void> {
    if (this.isPrimaryAdmin()) return;
    const profile = this.getProfile();
    const nextUsed = profile.ai_quota_used + 1;

    if (this.fbUser) {
      await firestoreTicketAdapter.persistConsumeAiQuota(profile.id, nextUsed);
    } else {
      this.localState.profile.ai_quota_used = nextUsed;
      this.persistLocal();
    }
  }

  async getIdTokenHeader(): Promise<Record<string, string>> {
    if (!this.fbUser) return {};
    try {
      const token = await this.fbUser.getIdToken();
      return { Authorization: `Bearer ${token}` };
    } catch {
      return {};
    }
  }

  // ---- PRIMARY ADMIN APIs ----

  async adminFetchAllUsers(): Promise<MemberProfile[]> {
    if (!this.isPrimaryAdmin()) return [];
    return firestoreTicketAdapter.adminFetchAllUsers();
  }

  async adminFetchAllGrants(): Promise<AiQuotaGrant[]> {
    if (!this.isPrimaryAdmin()) return [];
    return firestoreTicketAdapter.adminFetchAllGrants();
  }

  async adminUpdateUserAiQuota(
    targetUserId: string,
    payload: {
      ai_enabled: boolean;
      ai_quota_limit: number;
      ai_quota_used?: number;
      plan?: MembershipPlan;
      pro_billing_cycle?: ProBillingCycle;
    }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.isPrimaryAdmin()) {
      return { ok: false, error: 'Chỉ tài khoản chính mới có quyền cấp hạn mức AI.' };
    }
    try {
      await firestoreTicketAdapter.adminUpdateUserAiQuota(targetUserId, payload);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể cập nhật hạn mức AI.',
      };
    }
  }

  async adminUpsertEmailGrant(params: {
    email: string;
    ai_enabled: boolean;
    ai_quota_limit: number;
    grant_pro: boolean;
    note: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!this.isPrimaryAdmin()) {
      return { ok: false, error: 'Chỉ tài khoản chính mới có quyền cấp hạn mức theo email.' };
    }
    const cleanEmail = params.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Địa chỉ email không hợp lệ.' };
    }
    try {
      await firestoreTicketAdapter.adminUpsertEmailGrant({
        ...params,
        email: cleanEmail,
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể lưu hạn mức cấp phát.',
      };
    }
  }

  async adminDeleteEmailGrant(grantId: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.isPrimaryAdmin()) {
      return { ok: false, error: 'Chỉ tài khoản chính mới có quyền thu hồi hạn mức.' };
    }
    try {
      await firestoreTicketAdapter.adminDeleteEmailGrant(grantId);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Không thể xóa bản ghi hạn mức.',
      };
    }
  }

  async signInWithGoogle(): Promise<{ ok: boolean; error?: string }> {
    try {
      await firestoreTicketAdapter.signInWithGoogle();
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể đăng nhập Google.';
      if (msg.includes('popup-closed-by-user')) {
        return { ok: false, error: 'Bạn đã đóng cửa sổ đăng nhập Google.' };
      }
      return { ok: false, error: `Lỗi đăng nhập Google: ${msg}` };
    }
  }

  async signOutGoogle(): Promise<void> {
    if (this.fbUser) {
      await firestoreTicketAdapter.signOutGoogle();
    }
    this.emit();
  }

  // ---- PHOTO LOCAL STORAGE ----

  getTicketPhoto(ticketId: string): string | null {
    return this.photosMap[ticketId] || null;
  }

  private savePhotoLocally(ticketId: string, dataUrl: string) {
    this.photosMap[ticketId] = dataUrl;
    saveLocalPhotos(this.photosMap);
  }

  private deletePhotoLocally(ticketId: string) {
    if (this.photosMap[ticketId]) {
      delete this.photosMap[ticketId];
      saveLocalPhotos(this.photosMap);
    }
  }

  // ---- SAVED TICKETS CRUD ----

  getSavedTickets(): SavedTicket[] {
    if (this.fbUser) return this.cloudTickets;
    return this.localState.tickets;
  }

  getNotifications(): AppNotification[] {
    if (this.fbUser) return this.cloudNotifications;
    return this.localState.notifications;
  }

  async addSavedTicket(params: {
    gameType: GameType;
    stationCode: string;
    stationName: string;
    drawDate: string;
    numbers: string[];
    qty: number;
    purchaseChannel: PurchaseChannel;
    note?: string;
    photoDataUrl?: string | null;
  }): Promise<{ ok: boolean; ticket?: SavedTicket; error?: string }> {
    const profile = this.getProfile();
    const existing = this.getSavedTickets();

    if (!this.isPro() && existing.length >= FREE_TICKET_LIMIT) {
      return {
        ok: false,
        error: `Gói Miễn phí hỗ trợ tối đa ${FREE_TICKET_LIMIT} tờ vé trong sổ. Hãy xóa bớt vé cũ hoặc kích hoạt Gói Pro để lưu không giới hạn.`,
      };
    }

    const cleanedNumbers = params.numbers.map((s) => s.trim()).filter(Boolean);
    if (cleanedNumbers.length === 0) {
      return { ok: false, error: 'Vui lòng nhập dãy số hợp lệ trên tờ vé.' };
    }

    const nowIso = new Date().toISOString();
    const tid = `tk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const hasPhoto = Boolean(params.photoDataUrl);

    if (params.photoDataUrl) {
      this.savePhotoLocally(tid, params.photoDataUrl);
    }

    const newTicket: SavedTicket = {
      id: tid,
      user_id: profile.id,
      game_type: params.gameType,
      station_code: params.stationCode,
      station_name: params.stationName,
      draw_date: params.drawDate,
      numbers_json: cleanedNumbers,
      qty: Math.max(1, Math.min(100, Math.floor(params.qty || 1))),
      purchase_channel: params.purchaseChannel,
      has_local_photo: hasPhoto,
      note: (params.note || '').trim().slice(0, 200),
      check_status: 'WAITING',
      win_amount: 0,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (this.fbUser) {
      await firestoreTicketAdapter.persistSavedTicket(newTicket);
      setTimeout(() => {
        void this.runAutoCheckAllSavedTickets(true);
      }, 600);
    } else {
      this.localState.tickets.unshift(newTicket);
      this.persistLocal();
      await this.runAutoCheckAllSavedTickets(true);
    }

    return { ok: true, ticket: newTicket };
  }

  async deleteSavedTicket(ticketId: string): Promise<void> {
    this.deletePhotoLocally(ticketId);
    if (this.fbUser) {
      await firestoreTicketAdapter.deleteSavedTicket(ticketId);
    } else {
      this.localState.tickets = this.localState.tickets.filter((t) => t.id !== ticketId);
      this.persistLocal();
    }
  }

  // ---- AUTO-CHECK ENGINE ----

  private findMatchingDraw(ticket: SavedTicket, allDraws: DrawResult[]): DrawResult | undefined {
    if (ticket.game_type.startsWith('XSKT')) {
      return allDraws.find(
        (d) =>
          d.game_type === ticket.game_type &&
          d.draw_date === ticket.draw_date &&
          (ticket.game_type === 'XSKT_MB' || d.station_code === ticket.station_code)
      );
    }
    return allDraws.find(
      (d) => d.game_type === ticket.game_type && d.draw_date === ticket.draw_date
    );
  }

  async runAutoCheckAllSavedTickets(silent = false): Promise<{
    checkedCount: number;
    wonCount: number;
    waitingCount: number;
  }> {
    if (this.autoCheckRunning) {
      return { checkedCount: 0, wonCount: 0, waitingCount: 0 };
    }
    this.autoCheckRunning = true;

    try {
      const profile = this.getProfile();
      const tickets = this.getSavedTickets();
      const allDraws = lotteryFeedService.getAllResults();

      let checkedCount = 0;
      let wonCount = 0;
      let waitingCount = 0;

      const updatedTickets: SavedTicket[] = [];
      const newNotifications: Omit<AppNotification, 'id' | 'read' | 'created_at'>[] = [];

      for (const t of tickets) {
        if (t.check_status !== 'WAITING') continue;

        const draw = this.findMatchingDraw(t, allDraws);
        if (!draw) {
          waitingCount += 1;
          continue;
        }

        const rawNumberStr = t.numbers_json.join(' ');
        const evalRes = checkSingleTicket(draw, rawNumberStr);
        checkedCount += 1;

        const nowIso = new Date().toISOString();
        if (evalRes.matched) {
          wonCount += 1;
          const totalGross = evalRes.totalGross * t.qty;
          const totalTax = evalRes.totalTax * t.qty;
          const totalNet = evalRes.totalNet * t.qty;
          const tiersLabel = evalRes.matches.map((m) => m.tier).join(' + ');

          updatedTickets.push({
            ...t,
            check_status: 'WON',
            win_tier: tiersLabel,
            win_amount: totalGross,
            tax_amount: totalTax,
            net_win_amount: totalNet,
            checked_draw_period: draw.draw_period,
            updated_at: nowIso,
          });

          if (profile.alert_settings.ticket_result_alert) {
            newNotifications.push({
              user_id: profile.id,
              title: `Chúc mừng! Tờ vé ${t.station_name} trúng thưởng`,
              message: `Vé số ${t.numbers_json.join(' ')} (${t.qty} tờ · ngày ${formatDateVN(
                t.draw_date
              )}) khớp ${tiersLabel}. Ước tính thực nhận sau thuế: ${formatVND(totalNet)}.`,
              category: 'PRIZE',
            });
          }
        } else {
          updatedTickets.push({
            ...t,
            check_status: 'NOT_WON',
            win_amount: 0,
            tax_amount: 0,
            net_win_amount: 0,
            checked_draw_period: draw.draw_period,
            updated_at: nowIso,
          });
        }
      }

      if (updatedTickets.length > 0) {
        if (this.fbUser) {
          await firestoreTicketAdapter.persistTicketCheckUpdates({
            updatedTickets,
            notifications: newNotifications,
          });
        } else {
          const map = new Map(updatedTickets.map((u) => [u.id, u]));
          this.localState.tickets = this.localState.tickets.map((t) => map.get(t.id) || t);
          for (const n of newNotifications) {
            this.localState.notifications.unshift({
              id: `noti_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              ...n,
              read: false,
              created_at: new Date().toISOString(),
            });
          }
          this.persistLocal();
        }
      } else if (!silent) {
        this.emit();
      }

      return { checkedCount, wonCount, waitingCount };
    } finally {
      this.autoCheckRunning = false;
    }
  }

  // ---- JACKPOT THRESHOLD ALERTS ----

  evaluateJackpotAlerts() {
    const profile = this.getProfile();
    const jackpots = lotteryFeedService.getLatestJackpots();
    const todayKey = formatDateISO(getVietnamNow());

    const powerThresholdVnd = profile.alert_settings.jackpot_power_threshold_billion * 1_000_000_000;
    const megaThresholdVnd = profile.alert_settings.jackpot_mega_threshold_billion * 1_000_000_000;

    const powerAlertKey = `POWER_${todayKey}_${profile.alert_settings.jackpot_power_threshold_billion}`;
    if (
      jackpots.power655J1 >= powerThresholdVnd &&
      !this.alertedJackpotKeys.has(powerAlertKey)
    ) {
      this.alertedJackpotKeys.add(powerAlertKey);
      void this.pushNotification({
        title: `Cảnh báo Jackpot 1 Power 6/55 vượt ${profile.alert_settings.jackpot_power_threshold_billion} tỷ!`,
        message: `Giá trị Jackpot 1 hiện đạt ${formatBillionVND(
          jackpots.power655J1
        )} (Jackpot 2: ${formatBillionVND(jackpots.power655J2)}).`,
        category: 'JACKPOT',
      });
    }

    const megaAlertKey = `MEGA_${todayKey}_${profile.alert_settings.jackpot_mega_threshold_billion}`;
    if (jackpots.mega645 >= megaThresholdVnd && !this.alertedJackpotKeys.has(megaAlertKey)) {
      this.alertedJackpotKeys.add(megaAlertKey);
      void this.pushNotification({
        title: `Cảnh báo Jackpot Mega 6/45 vượt ${profile.alert_settings.jackpot_mega_threshold_billion} tỷ!`,
        message: `Giá trị Jackpot Mega 6/45 kỳ mới nhất hiện đạt ${formatBillionVND(
          jackpots.mega645
        )}.`,
        category: 'JACKPOT',
      });
    }
  }

  private async pushNotification(n: Omit<AppNotification, 'id' | 'user_id' | 'read' | 'created_at'>) {
    const profile = this.getProfile();
    if (this.fbUser) {
      await firestoreTicketAdapter.persistNotification({
        user_id: profile.id,
        ...n,
      });
    } else {
      const exists = this.localState.notifications.some(
        (item) =>
          item.title === n.title &&
          item.created_at.slice(0, 10) === new Date().toISOString().slice(0, 10)
      );
      if (exists) return;
      this.localState.notifications.unshift({
        id: `noti_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        user_id: profile.id,
        ...n,
        read: false,
        created_at: new Date().toISOString(),
      });
      this.persistLocal();
    }
  }

  async markAllNotificationsRead(): Promise<void> {
    if (this.fbUser) {
      await firestoreTicketAdapter.persistMarkNotificationsRead(this.cloudNotifications);
    } else {
      this.localState.notifications = this.localState.notifications.map((n) => ({
        ...n,
        read: true,
      }));
      this.persistLocal();
    }
  }

  // ---- ALERT SETTINGS & PRO MEMBERSHIP ----

  async updateAlertSettings(
    fullName: string,
    settings: MemberProfile['alert_settings']
  ): Promise<void> {
    const profile = this.getProfile();
    if (this.fbUser) {
      await firestoreTicketAdapter.persistAlertSettings(profile.id, fullName, settings);
    } else {
      this.localState.profile.full_name = fullName.trim() || this.localState.profile.full_name;
      this.localState.profile.alert_settings = { ...settings };
      this.persistLocal();
    }
    this.evaluateJackpotAlerts();
  }

  async setMembershipPlan(plan: MembershipPlan, cycle: ProBillingCycle): Promise<void> {
    const profile = this.getProfile();
    if (this.fbUser) {
      await firestoreTicketAdapter.persistMembershipPlan(profile.id, plan, cycle);
    } else {
      this.localState.profile.plan = plan;
      this.localState.profile.pro_billing_cycle = cycle;
      this.persistLocal();
    }

    if (plan === 'PRO') {
      await this.pushNotification({
        title: 'Đã kích hoạt Gói Thành viên Pro',
        message:
          'Toàn bộ quảng cáo đã được ẩn. Bạn đã mở khóa AI Phân tích Chuyên sâu, Xuất Excel (.xls), Backtest 30 kỳ và Sổ lưu vé không giới hạn.',
        category: 'SYSTEM',
      });
    }
  }
}

export const ticketBookService = new TicketBookService();
