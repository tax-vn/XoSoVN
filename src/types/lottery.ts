export type LotteryRegion = 'MB' | 'MT' | 'MN' | 'VIETLOTT';
export type GameType =
  | 'XSKT_MB'
  | 'XSKT_MT'
  | 'XSKT_MN'
  | 'MEGA_645'
  | 'POWER_655'
  | 'MAX_3D'
  | 'MAX_3D_PLUS'
  | 'MAX_3D_PRO'
  | 'KENO';

export type DrawStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED';
export type UserRole = 'ADMIN' | 'USER';
export type MembershipPlan = 'FREE' | 'PRO';
export type ProBillingCycle = 'NONE' | 'MONTHLY' | 'YEARLY';
export type PurchaseChannel = 'PAPER' | 'VIETLOTT_SMS';
export type SavedTicketCheckStatus = 'WAITING' | 'WON' | 'NOT_WON';

export const PRIMARY_ADMIN_EMAIL = 'thongbao.khaithue@gmail.com';
export const DEFAULT_USER_AI_QUOTA = 3;
export const ADMIN_UNLIMITED_AI_QUOTA = 99999;

// 1. Hồ sơ người dùng, phân quyền AI, gói Pro & cấu hình cảnh báo
export interface MemberProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  plan: MembershipPlan;
  pro_billing_cycle: ProBillingCycle;
  ai_enabled: boolean;
  ai_quota_limit: number;
  ai_quota_used: number;
  created_at: string;
  alert_settings: {
    draw_reminder: boolean;
    ticket_result_alert: boolean;
    jackpot_power_threshold_billion: number;
    jackpot_mega_threshold_billion: number;
  };
}

// 1b. Hạn mức AI do tài khoản chính cấp theo email
export interface AiQuotaGrant {
  id: string;
  email: string;
  ai_enabled: boolean;
  ai_quota_limit: number;
  grant_pro: boolean;
  note: string;
  granted_by: string;
  created_at: string;
  updated_at: string;
}

// 2. Danh mục nhà đài
export interface LotteryStation {
  id: string;
  code: string;
  name: string;
  region: LotteryRegion;
  draw_days: number[]; // 0 = CN, 1 = T2 ... 6 = T7
  draw_time: string; // HH:mm
}

export interface XsktPrizes {
  db: string[];
  g1: string[];
  g2: string[];
  g3: string[];
  g4: string[];
  g5: string[];
  g6: string[];
  g7: string[];
  g8?: string[]; // MN & MT only
  symbols?: string[]; // MB Special Prize symbol codes (Mã ký hiệu ĐB)
}

export interface VietlottPrizes {
  numbers: string[]; // 6 balls (Mega/Power) or 20 balls (Keno)
  specialBall?: string; // Power 6/55 extra ball
  max3d?: {
    db: string[];
    g1: string[];
    g2: string[];
    g3: string[];
  };
  kenoStats?: {
    bigCount: number;
    smallCount: number;
    bigSmallLabel: 'Lớn' | 'Nhỏ' | 'Hòa';
    evenCount: number;
    oddCount: number;
    evenOddLabel: 'Chẵn' | 'Lẻ' | 'Hòa';
  };
}

// 3. Kết quả mở thưởng chính thức
export interface DrawResult {
  id: string;
  station_code: string;
  station_name: string;
  region: LotteryRegion;
  game_type: GameType;
  draw_date: string; // YYYY-MM-DD
  draw_period: string; // e.g., "#01248" or "2026-12-23"
  status: DrawStatus;
  prizes_json: XsktPrizes | VietlottPrizes;
  jackpot1?: number;
  jackpot2?: number;
  published_at: string;
}

// 4. Sổ lưu tờ vé cá nhân (tự mua vé giấy bên ngoài / Vietlott SMS)
export interface SavedTicket {
  id: string;
  user_id: string;
  game_type: GameType;
  station_code: string;
  station_name: string;
  draw_date: string; // YYYY-MM-DD
  numbers_json: string[]; // VD: ["482968"] hoặc ["04","12","23","31","40","44"]
  qty: number;
  purchase_channel: PurchaseChannel;
  has_local_photo: boolean;
  note: string;
  check_status: SavedTicketCheckStatus;
  win_tier?: string;
  win_amount: number;
  tax_amount?: number;
  net_win_amount?: number;
  checked_draw_period?: string;
  created_at: string;
  updated_at: string;
}

// 5. Thông báo báo trúng & cảnh báo Jackpot
export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: 'DRAW' | 'PRIZE' | 'JACKPOT' | 'SYSTEM';
  read: boolean;
  created_at: string;
}

export interface TicketCheckResult {
  ticketNumber: string;
  matched: boolean;
  matches: {
    tier: string;
    matchedNumber: string;
    grossPrize: number;
    taxAmount: number;
    netPrize: number;
  }[];
  totalGross: number;
  totalTax: number;
  totalNet: number;
}

export type NumberViewMode = 'FULL' | 'LAST_2' | 'LAST_3';

export type ForecastStrategy = 'COMPOSITE' | 'FREQUENCY' | 'CYCLE_GAN' | 'MARKOV';

export interface ForecastPick {
  id: string;
  numbers: string[];
  compositeScore: number;
  breakdown: {
    frequencyScore: number;
    cycleScore: number;
    correlationScore: number;
    balanceScore?: number;
  };
  rationale: string;
}

export interface BacktestSummary {
  periodsTested: number;
  strategy: ForecastStrategy;
  hitCount: number;
  hitRatePercent: number;
  avgMatchesPerPeriod: number;
  details: {
    drawDate: string;
    predicted: string[];
    actualHits: string[];
    matchedCount: number;
  }[];
}
