import type { GameType, LotteryStation } from '../types/lottery';

// ============================================================================
// LỊCH MỞ THƯỞNG CHUẨN 7 NGÀY/TUẦN TẠI VIỆT NAM
// 0 = Chủ Nhật, 1 = Thứ 2, 2 = Thứ 3, 3 = Thứ 4, 4 = Thứ 5, 5 = Thứ 6, 6 = Thứ 7
// ============================================================================

export const WEEKDAY_LABELS: Record<number, string> = {
  0: 'Chủ Nhật',
  1: 'Thứ 2',
  2: 'Thứ 3',
  3: 'Thứ 4',
  4: 'Thứ 5',
  5: 'Thứ 6',
  6: 'Thứ 7',
};

export const WEEKDAY_SHORT: Record<number, string> = {
  0: 'CN',
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
};

// 21 đài XSKT Miền Nam (16:15 hàng ngày)
export const MN_STATIONS: LotteryStation[] = [
  { id: 'mn-hcm', code: 'HCM', name: 'TP. Hồ Chí Minh', region: 'MN', draw_days: [1, 6], draw_time: '16:15' },
  { id: 'mn-dt', code: 'DT', name: 'Đồng Tháp', region: 'MN', draw_days: [1], draw_time: '16:15' },
  { id: 'mn-cm', code: 'CM', name: 'Cà Mau', region: 'MN', draw_days: [1], draw_time: '16:15' },
  { id: 'mn-bt', code: 'BT', name: 'Bến Tre', region: 'MN', draw_days: [2], draw_time: '16:15' },
  { id: 'mn-vt', code: 'VT', name: 'Vũng Tàu', region: 'MN', draw_days: [2], draw_time: '16:15' },
  { id: 'mn-bl', code: 'BL', name: 'Bạc Liêu', region: 'MN', draw_days: [2], draw_time: '16:15' },
  { id: 'mn-dn', code: 'DNI', name: 'Đồng Nai', region: 'MN', draw_days: [3], draw_time: '16:15' },
  { id: 'mn-ct', code: 'CT', name: 'Cần Thơ', region: 'MN', draw_days: [3], draw_time: '16:15' },
  { id: 'mn-st', code: 'ST', name: 'Sóc Trăng', region: 'MN', draw_days: [3], draw_time: '16:15' },
  { id: 'mn-tn', code: 'TN', name: 'Tây Ninh', region: 'MN', draw_days: [4], draw_time: '16:15' },
  { id: 'mn-ag', code: 'AG', name: 'An Giang', region: 'MN', draw_days: [4], draw_time: '16:15' },
  { id: 'mn-bth', code: 'BTH', name: 'Bình Thuận', region: 'MN', draw_days: [4], draw_time: '16:15' },
  { id: 'mn-vl', code: 'VL', name: 'Vĩnh Long', region: 'MN', draw_days: [5], draw_time: '16:15' },
  { id: 'mn-bd', code: 'BD', name: 'Bình Dương', region: 'MN', draw_days: [5], draw_time: '16:15' },
  { id: 'mn-tv', code: 'TV', name: 'Trà Vinh', region: 'MN', draw_days: [5], draw_time: '16:15' },
  { id: 'mn-la', code: 'LA', name: 'Long An', region: 'MN', draw_days: [6], draw_time: '16:15' },
  { id: 'mn-bp', code: 'BP', name: 'Bình Phước', region: 'MN', draw_days: [6], draw_time: '16:15' },
  { id: 'mn-hg', code: 'HG', name: 'Hậu Giang', region: 'MN', draw_days: [6], draw_time: '16:15' },
  { id: 'mn-tg', code: 'TG', name: 'Tiền Giang', region: 'MN', draw_days: [0], draw_time: '16:15' },
  { id: 'mn-kg', code: 'KG', name: 'Kiên Giang', region: 'MN', draw_days: [0], draw_time: '16:15' },
  { id: 'mn-dl', code: 'DL', name: 'Đà Lạt', region: 'MN', draw_days: [0], draw_time: '16:15' },
];

// 14 đài XSKT Miền Trung (17:15 hàng ngày)
export const MT_STATIONS: LotteryStation[] = [
  { id: 'mt-tth', code: 'TTH', name: 'Thừa Thiên Huế', region: 'MT', draw_days: [0, 1], draw_time: '17:15' },
  { id: 'mt-py', code: 'PY', name: 'Phú Yên', region: 'MT', draw_days: [1], draw_time: '17:15' },
  { id: 'mt-dlk', code: 'DLK', name: 'Đắk Lắk', region: 'MT', draw_days: [2], draw_time: '17:15' },
  { id: 'mt-qnm', code: 'QNM', name: 'Quảng Nam', region: 'MT', draw_days: [2], draw_time: '17:15' },
  { id: 'mt-dng', code: 'DNG', name: 'Đà Nẵng', region: 'MT', draw_days: [3, 6], draw_time: '17:15' },
  { id: 'mt-kh', code: 'KH', name: 'Khánh Hòa', region: 'MT', draw_days: [0, 3], draw_time: '17:15' },
  { id: 'mt-bdi', code: 'BDI', name: 'Bình Định', region: 'MT', draw_days: [4], draw_time: '17:15' },
  { id: 'mt-qt', code: 'QT', name: 'Quảng Trị', region: 'MT', draw_days: [4], draw_time: '17:15' },
  { id: 'mt-qb', code: 'QB', name: 'Quảng Bình', region: 'MT', draw_days: [4], draw_time: '17:15' },
  { id: 'mt-gl', code: 'GL', name: 'Gia Lai', region: 'MT', draw_days: [5], draw_time: '17:15' },
  { id: 'mt-nt', code: 'NT', name: 'Ninh Thuận', region: 'MT', draw_days: [5], draw_time: '17:15' },
  { id: 'mt-qng', code: 'QNG', name: 'Quảng Ngãi', region: 'MT', draw_days: [6], draw_time: '17:15' },
  { id: 'mt-dno', code: 'DNO', name: 'Đắk Nông', region: 'MT', draw_days: [6], draw_time: '17:15' },
  { id: 'mt-kt', code: 'KT', name: 'Kon Tum', region: 'MT', draw_days: [0], draw_time: '17:15' },
];

// 6 đài XSKT Miền Bắc luân phiên (18:15 hàng ngày)
export const MB_STATIONS: LotteryStation[] = [
  { id: 'mb-hn', code: 'HN', name: 'Hà Nội', region: 'MB', draw_days: [1, 4], draw_time: '18:15' },
  { id: 'mb-qn', code: 'QN', name: 'Quảng Ninh', region: 'MB', draw_days: [2], draw_time: '18:15' },
  { id: 'mb-bn', code: 'BN', name: 'Bắc Ninh', region: 'MB', draw_days: [3], draw_time: '18:15' },
  { id: 'mb-hp', code: 'HP', name: 'Hải Phòng', region: 'MB', draw_days: [5], draw_time: '18:15' },
  { id: 'mb-nd', code: 'ND', name: 'Nam Định', region: 'MB', draw_days: [6], draw_time: '18:15' },
  { id: 'mb-tb', code: 'TB', name: 'Thái Bình', region: 'MB', draw_days: [0], draw_time: '18:15' },
];

export const VIETLOTT_STATIONS: LotteryStation[] = [
  { id: 'vl-mega', code: 'MEGA645', name: 'Mega 6/45', region: 'VIETLOTT', draw_days: [0, 3, 5], draw_time: '18:00' },
  { id: 'vl-power', code: 'POWER655', name: 'Power 6/55', region: 'VIETLOTT', draw_days: [2, 4, 6], draw_time: '18:00' },
  { id: 'vl-max3d', code: 'MAX3D', name: 'Max 3D / 3D+', region: 'VIETLOTT', draw_days: [1, 3, 5], draw_time: '18:00' },
  { id: 'vl-max3dpro', code: 'MAX3DPRO', name: 'Max 3D Pro', region: 'VIETLOTT', draw_days: [2, 4, 6], draw_time: '18:00' },
  { id: 'vl-keno', code: 'KENO', name: 'Keno (8-10 phút/kỳ)', region: 'VIETLOTT', draw_days: [0, 1, 2, 3, 4, 5, 6], draw_time: '06:00' },
];

export const ALL_STATIONS: LotteryStation[] = [
  ...MN_STATIONS,
  ...MT_STATIONS,
  ...MB_STATIONS,
  ...VIETLOTT_STATIONS,
];

export function getStationsByWeekday(region: 'MN' | 'MT' | 'MB', weekday: number): LotteryStation[] {
  const source = region === 'MN' ? MN_STATIONS : region === 'MT' ? MT_STATIONS : MB_STATIONS;
  return source.filter((s) => s.draw_days.includes(weekday));
}

export function getStationByCode(code: string): LotteryStation | undefined {
  return ALL_STATIONS.find((s) => s.code === code);
}

// Cơ cấu giải thưởng XSKT Miền Nam & Miền Trung (vé 10.000đ - 6 chữ số)
export const MN_MT_PRIZE_VALUES: Record<string, { label: string; amount: number; digits: number }> = {
  db: { label: 'Giải Đặc Biệt', amount: 2_000_000_000, digits: 6 },
  phu_db: { label: 'Giải Phụ Đặc Biệt', amount: 50_000_000, digits: 5 },
  khuyen_khich: { label: 'Giải Khuyến Khích', amount: 6_000_000, digits: 6 },
  g1: { label: 'Giải Nhất', amount: 30_000_000, digits: 5 },
  g2: { label: 'Giải Nhì', amount: 15_000_000, digits: 5 },
  g3: { label: 'Giải Ba', amount: 10_000_000, digits: 5 },
  g4: { label: 'Giải Tư', amount: 3_000_000, digits: 5 },
  g5: { label: 'Giải Năm', amount: 1_000_000, digits: 4 },
  g6: { label: 'Giải Sáu', amount: 400_000, digits: 4 },
  g7: { label: 'Giải Bảy', amount: 200_000, digits: 3 },
  g8: { label: 'Giải Tám', amount: 100_000, digits: 2 },
};

// Cơ cấu giải thưởng XSKT Miền Bắc (vé 10.000đ - 5 chữ số)
export const MB_PRIZE_VALUES: Record<string, { label: string; amount: number; digits: number }> = {
  db: { label: 'Giải Đặc Biệt', amount: 500_000_000, digits: 5 },
  phu_db: { label: 'Giải Phụ ĐB (khác ký hiệu)', amount: 25_000_000, digits: 5 },
  g1: { label: 'Giải Nhất', amount: 10_000_000, digits: 5 },
  g2: { label: 'Giải Nhì', amount: 5_000_000, digits: 5 },
  g3: { label: 'Giải Ba', amount: 1_000_000, digits: 5 },
  g4: { label: 'Giải Tư', amount: 400_000, digits: 4 },
  g5: { label: 'Giải Năm', amount: 200_000, digits: 4 },
  g6: { label: 'Giải Sáu', amount: 100_000, digits: 3 },
  g7: { label: 'Giải Bảy', amount: 40_000, digits: 2 },
  khuyen_khich: { label: 'Giải Khuyến Khích (2 số cuối ĐB)', amount: 40_000, digits: 2 },
};

// Bảng giá chơi Bao Vietlott (VNĐ / kỳ)
export const VIETLOTT_BAO_PRICING: Record<
  'MEGA_645' | 'POWER_655',
  Record<string, { label: string; ballCount: number; combinations: number; price: number }>
> = {
  MEGA_645: {
    STANDARD: { label: 'Cơ bản (6 số)', ballCount: 6, combinations: 1, price: 10_000 },
    BAO_5: { label: 'Bao 5 (40 bộ số)', ballCount: 5, combinations: 40, price: 400_000 },
    BAO_7: { label: 'Bao 7 (7 bộ số)', ballCount: 7, combinations: 7, price: 70_000 },
    BAO_8: { label: 'Bao 8 (28 bộ số)', ballCount: 8, combinations: 28, price: 280_000 },
    BAO_9: { label: 'Bao 9 (84 bộ số)', ballCount: 9, combinations: 84, price: 840_000 },
    BAO_10: { label: 'Bao 10 (210 bộ số)', ballCount: 10, combinations: 210, price: 2_100_000 },
  },
  POWER_655: {
    STANDARD: { label: 'Cơ bản (6 số)', ballCount: 6, combinations: 1, price: 10_000 },
    BAO_5: { label: 'Bao 5 (50 bộ số)', ballCount: 5, combinations: 50, price: 500_000 },
    BAO_7: { label: 'Bao 7 (7 bộ số)', ballCount: 7, combinations: 7, price: 70_000 },
    BAO_8: { label: 'Bao 8 (28 bộ số)', ballCount: 8, combinations: 28, price: 280_000 },
    BAO_9: { label: 'Bao 9 (84 bộ số)', ballCount: 9, combinations: 84, price: 840_000 },
    BAO_10: { label: 'Bao 10 (210 bộ số)', ballCount: 10, combinations: 210, price: 2_100_000 },
  },
};

export const VIETNAMESE_BANKS = [
  { code: 'VCB', name: 'Vietcombank — NH TMCP Ngoại thương VN', bin: '970436' },
  { code: 'TCB', name: 'Techcombank — NH TMCP Kỹ thương VN', bin: '970407' },
  { code: 'MB', name: 'MB Bank — NH TMCP Quân đội', bin: '970422' },
  { code: 'ACB', name: 'ACB — NH TMCP Á Châu', bin: '970416' },
  { code: 'BIDV', name: 'BIDV — NH TMCP Đầu tư và Phát triển VN', bin: '970418' },
  { code: 'VTB', name: 'VietinBank — NH TMCP Công thương VN', bin: '970415' },
  { code: 'VPB', name: 'VPBank — NH TMCP Việt Nam Thịnh Vượng', bin: '970432' },
  { code: 'TPB', name: 'TPBank — NH TMCP Tiên Phong', bin: '970423' },
];

// Quy định thuế TNCN trúng thưởng xổ số tại Việt Nam: 10% phần vượt 10.000.000đ/vé
export function calculateLotteryTax(grossAmount: number): { tax: number; net: number } {
  if (grossAmount <= 10_000_000) {
    return { tax: 0, net: grossAmount };
  }
  const tax = Math.round((grossAmount - 10_000_000) * 0.1);
  return { tax, net: grossAmount - tax };
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + 'đ';
}

export function formatBillionVND(amount: number): string {
  const billion = amount / 1_000_000_000;
  return `${billion.toFixed(1).replace('.', ',')} Tỷ đ`;
}

export function getVietnamNow(): Date {
  // Chuyển sang UTC+7 chuẩn Việt Nam
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  return new Date(utcMs + 7 * 3_600_000);
}

export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateVN(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getGameLabel(gameType: GameType): string {
  switch (gameType) {
    case 'XSKT_MN':
      return 'XSKT Miền Nam';
    case 'XSKT_MT':
      return 'XSKT Miền Trung';
    case 'XSKT_MB':
      return 'XSKT Miền Bắc';
    case 'MEGA_645':
      return 'Vietlott Mega 6/45';
    case 'POWER_655':
      return 'Vietlott Power 6/55';
    case 'MAX_3D':
      return 'Vietlott Max 3D';
    case 'MAX_3D_PLUS':
      return 'Vietlott Max 3D+';
    case 'MAX_3D_PRO':
      return 'Vietlott Max 3D Pro';
    case 'KENO':
      return 'Vietlott Keno';
  }
}
