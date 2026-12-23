import { User as FirebaseAuthUser } from 'firebase/auth';
import {
  formatBillionVND,
  formatDateISO,
  formatDateVN,
  formatVND,
  getVietnamNow,
} from '../../constants/lotterySchedule';
import {
  AppNotification,
  DrawResult,
  GameType,
  MemberProfile,
  MembershipPlan,
  ProBillingCycle,
  PurchaseChannel,
  SavedTicket,
} from '../../types/lottery';
import {
  checkSingleTicket,
  lotteryFeedService,
} from '../lotteryFeed/lotteryFeedService';
import { firestoreTicketAdapter } from './firestoreTicketAdapter';

const LOCAL_STATE_KEY = 'xosovn_ticket_book_state_v1';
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
      full_name: 'Khách (Lưu trên trình duyệt)',
      plan: 'FREE',
      pro_billing_cycle: 'NONE',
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
        id: 'noti_welcome_legal',
        user_id: 'local_guest',
        title: 'Chào mừng đến với Sổ lưu vé XoSoVN',
        message: `Nhập dãy số hoặc chụp ảnh tờ vé giấy (mua bên ngoài / Vietlott SMS) để ứng dụng tự động dò thưởng mỗi khi có kết quả mở thưởng ngày ${formatDateVN(
          todayIso
        )}.`,
        category: 'SYSTEM',
        read: false,
        created_at: new Date().toISOString(),
      },
    ],
  };
}

function loadLocalState(): LocalTicketBookState {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) return buildDefaultLocalState();
    const parsed = JSON.parse(raw) as LocalTicketBookState;
    if (!parsed || !parsed.profile || !Array.isArray(parsed.tickets)) {
      return buildDefaultLocalState();
    }
    return parsed;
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
    // Nếu bộ nhớ trình duyệt đầy, bỏ bớt ảnh cũ nhất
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

    // Tự động đối chiếu sổ vé & kiểm tra mốc Jackpot mỗi khi nguồn dữ liệu thật đồng bộ xong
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

  // ---- AUTH & PROFILE ----

  isCloudMode(): boolean {
    return this.fbUser !== null;
  }

  getProfile(): MemberProfile {
    if (this.fbUser && this.cloudProfile) {
      return this.cloudProfile;
    }
    if (this.fbUser) {
      return {
        id: this.fbUser.uid,
        email: this.fbUser.email || '',
        full_name: this.fbUser.displayName || 'Thành viên XoSoVN',
        plan: 'FREE',
        pro_billing_cycle: 'NONE',
        created_at: new Date().toISOString(),
        alert_settings: this.localState.profile.alert_settings,
      };
    }
    return this.localState.profile;
  }

  isPro(): boolean {
    return this.getProfile().plan === 'PRO';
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

  // ---- PHOTO LOCAL STORAGE (NEVER SENT TO FIRESTORE) ----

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

    if (profile.plan !== 'PRO' && existing.length >= FREE_TICKET_LIMIT) {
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
      // Chờ ngắn hoặc kiểm tra ngay sau khi tạo nếu ngày quay đã có kết quả thật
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

  // ---- AUTO-CHECK ENGINE AGAINST REAL OFFICIAL RESULTS ----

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

          const updated: SavedTicket = {
            ...t,
            check_status: 'WON',
            win_tier: tiersLabel,
            win_amount: totalGross,
            tax_amount: totalTax,
            net_win_amount: totalNet,
            checked_draw_period: draw.draw_period,
            updated_at: nowIso,
          };
          updatedTickets.push(updated);

          if (profile.alert_settings.ticket_result_alert) {
            newNotifications.push({
              user_id: profile.id,
              title: `Chúc mừng! Tờ vé ${t.station_name} trúng thưởng`,
              message: `Vé số ${t.numbers_json.join(' ')} (${t.qty} tờ · ngày ${formatDateVN(
                t.draw_date
              )}) khớp ${tiersLabel}. Ước tính thực nhận sau thuế: ${formatVND(
                totalNet
              )}. Hãy mang tờ vé gốc đến Công ty XSKT / Điểm bán Vietlott để nhận thưởng.`,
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
      // Tránh lặp thông báo trùng tiêu đề trong local
      const exists = this.localState.notifications.some(
        (item) => item.title === n.title && item.created_at.slice(0, 10) === new Date().toISOString().slice(0, 10)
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
          'Toàn bộ quảng cáo đã được ẩn. Bạn đã mở khóa Xuất Excel (.xls), Phân tích & Backtest 30 kỳ chuyên sâu, Cảnh báo Jackpot tùy chỉnh và Sổ lưu vé không giới hạn.',
        category: 'SYSTEM',
      });
    }
  }
}

export const ticketBookService = new TicketBookService();
