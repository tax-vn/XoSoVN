// ============================================================================
// CLOUDFLARE WORKER — REAL VIETNAMESE LOTTERY SYNC (100% MINH NGỌC + XSKT + VIETLOTT)
// Zero Node.js fs dependencies — pure Web Fetch API compatible with Cloudflare Edge
// ============================================================================

export type LotteryRegion = 'MN' | 'MT' | 'MB' | 'VIETLOTT';
export type GameType =
  | 'XSKT_MN'
  | 'XSKT_MT'
  | 'XSKT_MB'
  | 'MEGA_645'
  | 'POWER_655'
  | 'MAX_3D'
  | 'MAX_3D_PLUS'
  | 'MAX_3D_PRO'
  | 'KENO';

export interface LotteryStation {
  id: string;
  code: string;
  name: string;
  region: LotteryRegion;
  draw_days: number[];
  draw_time: string;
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
  g8?: string[];
  symbols?: string[];
}

export interface VietlottPrizes {
  numbers: string[];
  specialBall?: string;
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

export interface DrawResult {
  id: string;
  station_code: string;
  station_name: string;
  region: LotteryRegion;
  game_type: GameType;
  draw_date: string;
  draw_period: string;
  status: 'LIVE' | 'COMPLETED' | 'UPCOMING';
  prizes_json: XsktPrizes | VietlottPrizes;
  jackpot1?: number;
  jackpot2?: number;
  published_at: string;
}

export interface RealLotterySyncPayload {
  ok: boolean;
  runtime: 'cloudflare-worker';
  syncedAt: string;
  cached: boolean;
  sources: string[];
  jackpots: {
    mega645: number;
    power655J1: number;
    power655J2: number;
  };
  stats: {
    total: number;
    mb: number;
    mn: number;
    mt: number;
    vietlott: number;
  };
  results: DrawResult[];
}

export interface WorkerSyncRunLog {
  id: string;
  at: string;
  trigger: 'STARTUP' | 'SCHEDULED' | 'MANUAL';
  ok: boolean;
  total: number;
  mb: number;
  mn: number;
  mt: number;
  vietlott: number;
  durationMs: number;
  error?: string;
}

// Hardcoded authoritative upstream URLs (SSRF-safe allowlist)
const MINH_NGOC_URLS = {
  MN: 'https://www.minhngoc.net.vn/ket-qua-xo-so/mien-nam.html',
  MT: 'https://www.minhngoc.net.vn/ket-qua-xo-so/mien-trung.html',
  MB: 'https://www.minhngoc.net.vn/ket-qua-xo-so/mien-bac.html',
  MEGA_645: 'https://www.minhngoc.net.vn/ket-qua-xo-so/dien-toan-vietlott/mega-6x45.html',
  POWER_655: 'https://www.minhngoc.net.vn/ket-qua-xo-so/dien-toan-vietlott/power-6x55.html',
} as const;

const MINH_NGOC_LIVE_URLS = {
  MN: 'https://www.minhngoc.net.vn/xo-so-truc-tiep/mien-nam.html',
  MT: 'https://www.minhngoc.net.vn/xo-so-truc-tiep/mien-trung.html',
  MB: 'https://www.minhngoc.net.vn/xo-so-truc-tiep/mien-bac.html',
} as const;

const REGIONAL_RSS_URLS = {
  MB: 'https://xskt.com.vn/rss-feed/mien-bac-xsmb.rss',
  MN: 'https://xskt.com.vn/rss-feed/mien-nam-xsmn.rss',
  MT: 'https://xskt.com.vn/rss-feed/mien-trung-xsmt.rss',
} as const;

const VIETLOTT_JSONL_URLS = {
  MEGA_645: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/power645.jsonl',
  POWER_655: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/power655.jsonl',
  MAX_3D: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/3d.jsonl',
  MAX_3D_PRO: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/3d_pro.jsonl',
  KENO: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/keno.jsonl',
} as const;

const MN_STATIONS: LotteryStation[] = [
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

const MT_STATIONS: LotteryStation[] = [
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

const MB_STATIONS: LotteryStation[] = [
  { id: 'mb-hn', code: 'HN', name: 'Hà Nội', region: 'MB', draw_days: [1, 4], draw_time: '18:15' },
  { id: 'mb-qn', code: 'QN', name: 'Quảng Ninh', region: 'MB', draw_days: [2], draw_time: '18:15' },
  { id: 'mb-bn', code: 'BN', name: 'Bắc Ninh', region: 'MB', draw_days: [3], draw_time: '18:15' },
  { id: 'mb-hp', code: 'HP', name: 'Hải Phòng', region: 'MB', draw_days: [5], draw_time: '18:15' },
  { id: 'mb-nd', code: 'ND', name: 'Nam Định', region: 'MB', draw_days: [6], draw_time: '18:15' },
  { id: 'mb-tb', code: 'TB', name: 'Thái Bình', region: 'MB', draw_days: [0], draw_time: '18:15' },
];

const ALL_XSKT_STATIONS: LotteryStation[] = [...MN_STATIONS, ...MT_STATIONS, ...MB_STATIONS];

const STATION_RSS_SLUGS: Record<string, string> = {
  HCM: 'ho-chi-minh-xshcm',
  DT: 'dong-thap-xsdt',
  CM: 'ca-mau-xscm',
  BT: 'ben-tre-xsbt',
  VT: 'vung-tau-xsvt',
  BL: 'bac-lieu-xsbl',
  DNI: 'dong-nai-xsdn',
  CT: 'can-tho-xsct',
  ST: 'soc-trang-xsst',
  TN: 'tay-ninh-xstn',
  AG: 'an-giang-xsag',
  BTH: 'binh-thuan-xsbth',
  VL: 'vinh-long-xsvl',
  BD: 'binh-duong-xsbd',
  TV: 'tra-vinh-xstv',
  LA: 'long-an-xsla',
  BP: 'binh-phuoc-xsbp',
  HG: 'hau-giang-xshg',
  TG: 'tien-giang-xstg',
  KG: 'kien-giang-xskg',
  DL: 'lam-dong-xsld',
  TTH: 'thua-thien-hue-xstth',
  PY: 'phu-yen-xspy',
  DLK: 'dak-lak-xsdlk',
  QNM: 'quang-nam-xsqnm',
  DNG: 'da-nang-xsdng',
  KH: 'khanh-hoa-xskh',
  BDI: 'binh-dinh-xsbdi',
  QT: 'quang-tri-xsqt',
  QB: 'quang-binh-xsqb',
  GL: 'gia-lai-xsgl',
  NT: 'ninh-thuan-xsnt',
  QNG: 'quang-ngai-xsqng',
  DNO: 'dak-nong-xsdno',
  KT: 'kon-tum-xskt',
};

const STATION_NAME_ALIASES: Record<string, string> = {
  'ho chi minh': 'HCM',
  'tp hcm': 'HCM',
  'tp ho chi minh': 'HCM',
  'sai gon': 'HCM',
  'lam dong': 'DL',
  'da lat': 'DL',
  'da lat lam dong': 'DL',
  'ba ria vung tau': 'VT',
  'vung tau': 'VT',
  'dac lac': 'DLK',
  'dak lak': 'DLK',
  daklac: 'DLK',
  'dac nong': 'DNO',
  'dak nong': 'DNO',
  'thua t hue': 'TTH',
  'thua thien hue': 'TTH',
  hue: 'TTH',
};

const FETCH_TIMEOUT_MS = 8500;

export function getVietnamNowParts(now = new Date()): {
  isoDate: string;
  hours: number;
  minutes: number;
  weekday: number;
} {
  const vnDate = new Date(now.getTime() + 7 * 3_600_000);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnDate.getUTCDate()).padStart(2, '0');
  return {
    isoDate: `${y}-${m}-${d}`,
    hours: vnDate.getUTCHours(),
    minutes: vnDate.getUTCMinutes(),
    weekday: vnDate.getUTCDay(),
  };
}

export function isVietnamLiveDrawWindow(now = new Date()): {
  inLive: boolean;
  label: string;
  ttlSeconds: number;
} {
  const { hours, minutes } = getVietnamNowParts(now);
  const mins = hours * 60 + minutes;
  if (mins >= 16 * 60 + 10 && mins <= 16 * 60 + 50) {
    return {
      inLive: true,
      label: 'Đang quay trực tiếp XSKT Miền Nam (cập nhật trực tiếp từng giải qua Cloudflare Worker)',
      ttlSeconds: 15,
    };
  }
  if (mins >= 17 * 60 + 10 && mins <= 17 * 60 + 50) {
    return {
      inLive: true,
      label: 'Đang quay trực tiếp XSKT Miền Trung (cập nhật trực tiếp từng giải qua Cloudflare Worker)',
      ttlSeconds: 15,
    };
  }
  if (mins >= 17 * 60 + 58 && mins <= 18 * 60 + 55) {
    return {
      inLive: true,
      label: 'Đang quay trực tiếp Vietlott & XSKT Miền Bắc (cập nhật trực tiếp từng giải qua Cloudflare Worker)',
      ttlSeconds: 15,
    };
  }
  return {
    inLive: false,
    label: 'Cloudflare Worker trực tuyến · Tự quét mỗi 2 phút khung giờ quay 16:00–18:59 VN',
    ttlSeconds: 180,
  };
}

function normalizeViName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveStationByName(rawName: string, region: 'MN' | 'MT'): LotteryStation | null {
  const norm = normalizeViName(rawName);
  const aliasCode = STATION_NAME_ALIASES[norm];
  const pool = region === 'MN' ? MN_STATIONS : MT_STATIONS;

  if (aliasCode) {
    const found = pool.find((s) => s.code === aliasCode);
    if (found) return found;
  }

  for (const st of pool) {
    const stNorm = normalizeViName(st.name);
    if (stNorm === norm || stNorm.includes(norm) || norm.includes(stNorm)) {
      return st;
    }
  }
  return null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractXmlTag(xml: string, tag: string): string {
  const open = `<${tag}>`;
  const close = `</${tag}>`;
  const start = xml.indexOf(open);
  if (start === -1) return '';
  const end = xml.indexOf(close, start + open.length);
  if (end === -1) return '';
  return decodeXmlEntities(xml.slice(start + open.length, end));
}

function parseDateFromRssItem(link: string, title: string): string | null {
  const linkMatch = link.match(/ngay-(\d{1,2})-(\d{1,2})-(\d{4})/i);
  if (linkMatch) {
    return `${linkMatch[3]}-${linkMatch[2].padStart(2, '0')}-${linkMatch[1].padStart(2, '0')}`;
  }
  const titleMatch = title.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (titleMatch) {
    const yyyy = titleMatch[3] || String(new Date().getUTCFullYear());
    return `${yyyy}-${titleMatch[2].padStart(2, '0')}-${titleMatch[1].padStart(2, '0')}`;
  }
  return null;
}

function extractNumbersList(raw: string): string[] {
  return raw
    .split(/[\s,\-]+/)
    .map((s) => s.replace(/\D/g, ''))
    .filter((s) => s.length >= 2 && s.length <= 6);
}

function parseXsktPrizeText(rawText: string, region: 'MB' | 'MN' | 'MT'): XsktPrizes | null {
  const prizes: XsktPrizes = {
    db: [],
    g1: [],
    g2: [],
    g3: [],
    g4: [],
    g5: [],
    g6: [],
    g7: [],
    ...(region !== 'MB' ? { g8: [] } : {}),
  };

  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/(7:\s*\d{3})\s*8:\s*(\d{2})/g, '$1\n8: $2');

  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const m = line.match(/^(ĐB|DB|Đặc\s*biệt|[1-8])\s*:\s*(.+)$/i);
    if (!m) continue;
    const keyRaw = m[1].toUpperCase();
    const nums = extractNumbersList(m[2]);
    if (nums.length === 0) continue;

    if (keyRaw === 'ĐB' || keyRaw === 'DB' || keyRaw.startsWith('ĐẶC')) {
      prizes.db = nums;
    } else if (keyRaw === '1') prizes.g1 = nums;
    else if (keyRaw === '2') prizes.g2 = nums;
    else if (keyRaw === '3') prizes.g3 = nums;
    else if (keyRaw === '4') prizes.g4 = nums;
    else if (keyRaw === '5') prizes.g5 = nums;
    else if (keyRaw === '6') prizes.g6 = nums;
    else if (keyRaw === '7') prizes.g7 = nums;
    else if (keyRaw === '8' && region !== 'MB') prizes.g8 = nums;
  }

  const totalNumbers =
    prizes.db.length +
    prizes.g1.length +
    prizes.g2.length +
    prizes.g3.length +
    prizes.g4.length +
    prizes.g5.length +
    prizes.g6.length +
    prizes.g7.length +
    (prizes.g8?.length || 0);

  return totalNumbers < 5 ? null : prizes;
}

function splitRssItems(xml: string): string[] {
  const items: string[] = [];
  let cursor = 0;
  while (items.length < 40) {
    const start = xml.indexOf('<item>', cursor);
    if (start === -1) break;
    const end = xml.indexOf('</item>', start);
    if (end === -1) break;
    items.push(xml.slice(start, end + 7));
    cursor = end + 7;
  }
  return items;
}

async function fetchTextSafe(
  url: string,
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XoSoVNLiveWorker/2.0)',
        Accept: 'text/html, application/rss+xml, application/xml, text/plain, */*',
        ...extraHeaders,
      },
    });
    if (!res.ok && res.status !== 206) {
      return { ok: false, status: res.status, text: '' };
    }
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch {
    return { ok: false, status: 0, text: '' };
  }
}

function decodeHtmlText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&agrave;/gi, 'à')
    .replace(/&aacute;/gi, 'á')
    .replace(/&acirc;/gi, 'â')
    .replace(/&atilde;/gi, 'ã')
    .replace(/&egrave;/gi, 'è')
    .replace(/&eacute;/gi, 'é')
    .replace(/&ecirc;/gi, 'ê')
    .replace(/&igrave;/gi, 'ì')
    .replace(/&iacute;/gi, 'í')
    .replace(/&ograve;/gi, 'ò')
    .replace(/&oacute;/gi, 'ó')
    .replace(/&ocirc;/gi, 'ô')
    .replace(/&otilde;/gi, 'õ')
    .replace(/&ugrave;/gi, 'ù')
    .replace(/&uacute;/gi, 'ú')
    .replace(/&yacute;/gi, 'ý')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

const LIVE_SPINNING_MARKER_RE = /runLoto|loading\.gif|loto\.gif|get_value_load_first_loading/i;

function extractDivNumbers(cellHtml: string): string[] {
  const divs = [...cellHtml.matchAll(/<div[^>]*>([\s\S]*?)<\/div>/gi)];
  const rawList =
    divs.length > 0
      ? divs.map((m) => {
          const inner = m[1];
          // Bỏ qua các ô đang quay (runLoto) hoặc đang chờ (loading.gif) trên trang Minh Ngọc Live
          if (LIVE_SPINNING_MARKER_RE.test(inner)) return '';
          return decodeHtmlText(inner).replace(/\D/g, '');
        })
      : LIVE_SPINNING_MARKER_RE.test(cellHtml)
      ? []
      : decodeHtmlText(cellHtml)
          .split(/[\s,\-]+/)
          .map((s) => s.replace(/\D/g, ''));
  return rawList.filter((n) => n.length >= 2 && n.length <= 6);
}

function extractMinhNgocCellNums(tableHtml: string, className: string): string[] {
  const regex = new RegExp(
    `<td[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/td>`,
    'i'
  );
  const m = tableHtml.match(regex);
  return m ? extractDivNumbers(m[1]) : [];
}

function dmyToIso(dmy: string): string | null {
  const m = dmy.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function getMbStationByWeekday(weekday: number): LotteryStation {
  return MB_STATIONS.find((s) => s.draw_days.includes(weekday)) || MB_STATIONS[0];
}

function countXsktPrizeNums(prizes: XsktPrizes): number {
  return (
    (prizes.g8?.length || 0) +
    prizes.g7.length +
    prizes.g6.length +
    prizes.g5.length +
    prizes.g4.length +
    prizes.g3.length +
    prizes.g2.length +
    prizes.g1.length +
    prizes.db.length
  );
}

async function fetchMinhNgocXsktFromUrl(
  region: 'MN' | 'MT' | 'MB',
  url: string
): Promise<DrawResult[]> {
  const res = await fetchTextSafe(url);
  if (!res.ok || !res.text) return [];

  const bodyIdx = res.text.indexOf('<body');
  const body = bodyIdx >= 0 ? res.text.slice(bodyIdx) : res.text;
  const boxes = body.split(/class=["']box_kqxs/i).slice(1);
  const draws: DrawResult[] = [];
  const gameType: GameType = region === 'MB' ? 'XSKT_MB' : region === 'MN' ? 'XSKT_MN' : 'XSKT_MT';

  for (const box of boxes) {
    const dateMatch = box.match(/(\d{2}\/\d{2}\/\d{4})/);
    const drawDate = dateMatch ? dmyToIso(dateMatch[1]) : null;
    if (!drawDate) continue;

    if (region === 'MB') {
      const prizes: XsktPrizes = {
        db: extractMinhNgocCellNums(box, 'giaidb'),
        g1: extractMinhNgocCellNums(box, 'giai1'),
        g2: extractMinhNgocCellNums(box, 'giai2'),
        g3: extractMinhNgocCellNums(box, 'giai3'),
        g4: extractMinhNgocCellNums(box, 'giai4'),
        g5: extractMinhNgocCellNums(box, 'giai5'),
        g6: extractMinhNgocCellNums(box, 'giai6'),
        g7: extractMinhNgocCellNums(box, 'giai7'),
      };

      const totalCount = countXsktPrizeNums(prizes);
      const isActivelySpinning = /runLoto/i.test(box);
      if (totalCount < 1 && !isActivelySpinning) continue;

      const symMatch =
        box.match(/class=["']loaive_content["'][^>]*>([\s\S]*?)<\/div>/i) ||
        box.match(/id=["']loaive_\d+["'][^>]*>([\s\S]*?)<\/span>/i);
      if (symMatch) {
        const syms = decodeHtmlText(symMatch[1])
          .split(/[\s,\-]+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2 && s.length <= 8);
        if (syms.length > 0) prizes.symbols = syms;
      }

      const wd = new Date(`${drawDate}T12:00:00+07:00`).getDay();
      const station = getMbStationByWeekday(wd);
      draws.push({
        id: `mn_mb_${station.code}_${drawDate}`,
        station_code: station.code,
        station_name: station.name,
        region: 'MB',
        game_type: 'XSKT_MB',
        draw_date: drawDate,
        draw_period: drawDate,
        status: prizes.db.length > 0 && totalCount >= 27 ? 'COMPLETED' : 'LIVE',
        prizes_json: prizes,
        published_at: `${drawDate}T18:35:00+07:00`,
      });
    } else {
      const stationTables = box.split(/class=["']rightcl["']/i).slice(1);
      for (const stTable of stationTables) {
        const tinhMatch = stTable.match(/<td[^>]*class=["']tinh["'][^>]*>([\s\S]*?)<\/td>/i);
        if (!tinhMatch) continue;
        const rawStationName = decodeHtmlText(tinhMatch[1]);
        const station = resolveStationByName(rawStationName, region);
        if (!station) continue;

        const prizes: XsktPrizes = {
          g8: extractMinhNgocCellNums(stTable, 'giai8'),
          g7: extractMinhNgocCellNums(stTable, 'giai7'),
          g6: extractMinhNgocCellNums(stTable, 'giai6'),
          g5: extractMinhNgocCellNums(stTable, 'giai5'),
          g4: extractMinhNgocCellNums(stTable, 'giai4'),
          g3: extractMinhNgocCellNums(stTable, 'giai3'),
          g2: extractMinhNgocCellNums(stTable, 'giai2'),
          g1: extractMinhNgocCellNums(stTable, 'giai1'),
          db: extractMinhNgocCellNums(stTable, 'giaidb'),
        };

        const totalCount = countXsktPrizeNums(prizes);
        const isActivelySpinning = /runLoto/i.test(stTable);
        if (totalCount < 1 && !isActivelySpinning) continue;

        draws.push({
          id: `mn_${region.toLowerCase()}_${station.code}_${drawDate}`,
          station_code: station.code,
          station_name: station.name,
          region,
          game_type: gameType,
          draw_date: drawDate,
          draw_period: drawDate,
          status: prizes.db.length > 0 && totalCount >= 18 ? 'COMPLETED' : 'LIVE',
          prizes_json: prizes,
          published_at: `${drawDate}T${region === 'MN' ? '16:40' : '17:40'}:00+07:00`,
        });
      }
    }
  }

  return draws;
}

async function fetchMinhNgocXskt(region: 'MN' | 'MT' | 'MB'): Promise<DrawResult[]> {
  const [liveDraws, archiveDraws] = await Promise.all([
    fetchMinhNgocXsktFromUrl(region, MINH_NGOC_LIVE_URLS[region]),
    fetchMinhNgocXsktFromUrl(region, MINH_NGOC_URLS[region]),
  ]);

  const byKey = new Map<string, DrawResult>();
  for (const d of [...liveDraws, ...archiveDraws]) {
    const key = `${d.region}_${d.station_code}_${d.draw_date}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, d);
    } else {
      const existingCount = countXsktPrizeNums(existing.prizes_json as XsktPrizes);
      const nextCount = countXsktPrizeNums(d.prizes_json as XsktPrizes);
      if (nextCount > existingCount) {
        byKey.set(key, d);
      }
    }
  }

  return Array.from(byKey.values());
}

function parseMinhNgocVietlottHtml(
  html: string,
  gameType: 'MEGA_645' | 'POWER_655'
): { draws: DrawResult[]; jackpot1s: number[]; jackpot2s: number[] } {
  const draws: DrawResult[] = [];
  const jackpot1s: number[] = [];
  const jackpot2s: number[] = [];

  const blocks = html.split(/class=["']box-result-detail["']/i).slice(1);
  for (const block of blocks) {
    const periodMatch = block.match(/#(\d{4,6})/);
    const dateMatch = block.match(/(\d{2}\/\d{2}\/\d{4})/);
    if (!periodMatch || !dateMatch) continue;

    const drawDate = dmyToIso(dateMatch[1]);
    if (!drawDate) continue;
    const rawId = periodMatch[1];
    const period = `#${rawId}`;

    const balls = [
      ...block.matchAll(/class=["']finnish\d+\s+bool["'][^>]*>\s*(\d{1,2})\s*<\/div>/gi),
    ].map((m) => m[1].padStart(2, '0'));

    const amountMatches = block.match(/\b\d{1,3}(?:,\d{3}){3}\b/g) || [];
    const bigAmounts = amountMatches
      .map((s) => Number(s.replace(/,/g, '')))
      .filter((v) => Number.isFinite(v) && v >= 3_000_000_000 && v <= 600_000_000_000);

    if (gameType === 'MEGA_645' && balls.length >= 6) {
      const jp1 = bigAmounts[0];
      if (jp1) jackpot1s.push(jp1);
      draws.push({
        id: `mn_mega645_${rawId}`,
        station_code: 'MEGA645',
        station_name: 'Mega 6/45',
        region: 'VIETLOTT',
        game_type: 'MEGA_645',
        draw_date: drawDate,
        draw_period: period,
        status: 'COMPLETED',
        prizes_json: { numbers: balls.slice(0, 6) },
        ...(jp1 ? { jackpot1: jp1 } : {}),
        published_at: `${drawDate}T18:30:00+07:00`,
      });
    } else if (gameType === 'POWER_655' && balls.length >= 7) {
      const jp1 = bigAmounts[0];
      const jp2 = bigAmounts[1];
      if (jp1) jackpot1s.push(jp1);
      if (jp2) jackpot2s.push(jp2);
      draws.push({
        id: `mn_power655_${rawId}`,
        station_code: 'POWER655',
        station_name: 'Power 6/55',
        region: 'VIETLOTT',
        game_type: 'POWER_655',
        draw_date: drawDate,
        draw_period: period,
        status: 'COMPLETED',
        prizes_json: { numbers: balls.slice(0, 6), specialBall: balls[6] },
        ...(jp1 ? { jackpot1: jp1 } : {}),
        ...(jp2 ? { jackpot2: jp2 } : {}),
        published_at: `${drawDate}T18:30:00+07:00`,
      });
    }
  }

  return { draws, jackpot1s, jackpot2s };
}

async function fetchRegionalXsktRss(region: 'MB' | 'MN' | 'MT'): Promise<DrawResult[]> {
  const res = await fetchTextSafe(REGIONAL_RSS_URLS[region]);
  if (!res.ok || !res.text.includes('<item>')) return [];

  const items = splitRssItems(res.text);
  const draws: DrawResult[] = [];
  const gameType: GameType = region === 'MB' ? 'XSKT_MB' : region === 'MN' ? 'XSKT_MN' : 'XSKT_MT';

  for (const itemXml of items) {
    const title = extractXmlTag(itemXml, 'title');
    const description = extractXmlTag(itemXml, 'description');
    const link = extractXmlTag(itemXml, 'link');
    const drawDate = parseDateFromRssItem(link, title);
    if (!drawDate || !description) continue;
    const drawMs = Date.parse(`${drawDate}T12:00:00+07:00`);
    if (Number.isFinite(drawMs) && Math.abs(Date.now() - drawMs) > 60 * 86_400_000) continue;

    if (region === 'MB') {
      const prizes = parseXsktPrizeText(description, 'MB');
      if (!prizes) continue;
      const wd = new Date(`${drawDate}T12:00:00+07:00`).getDay();
      const station = getMbStationByWeekday(wd);
      draws.push({
        id: `real_mb_${station.code}_${drawDate}`,
        station_code: station.code,
        station_name: station.name,
        region: 'MB',
        game_type: 'XSKT_MB',
        draw_date: drawDate,
        draw_period: drawDate,
        status: prizes.db.length > 0 ? 'COMPLETED' : 'LIVE',
        prizes_json: prizes,
        published_at: `${drawDate}T18:35:00+07:00`,
      });
    } else {
      const sectionRegex = /\[([^\]]+)\]([\s\S]*?)(?=\[[^\]]+\]|$)/g;
      let match: RegExpExecArray | null;
      while ((match = sectionRegex.exec(description)) !== null) {
        const station = resolveStationByName(match[1].trim(), region);
        if (!station) continue;
        const prizes = parseXsktPrizeText(match[2], region);
        if (!prizes) continue;

        draws.push({
          id: `real_${region.toLowerCase()}_${station.code}_${drawDate}`,
          station_code: station.code,
          station_name: station.name,
          region,
          game_type: gameType,
          draw_date: drawDate,
          draw_period: drawDate,
          status: prizes.db.length > 0 ? 'COMPLETED' : 'LIVE',
          prizes_json: prizes,
          published_at: `${drawDate}T${region === 'MN' ? '16:40' : '17:40'}:00+07:00`,
        });
      }
    }
  }

  return draws;
}

export function isAllowedStationCode(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(STATION_RSS_SLUGS, code.toUpperCase().trim());
}

export async function fetchSingleStationRss(stationCode: string): Promise<DrawResult[]> {
  const cleanCode = stationCode.toUpperCase().trim();
  const slug = STATION_RSS_SLUGS[cleanCode];
  if (!slug) return [];

  const station = ALL_XSKT_STATIONS.find((s) => s.code === cleanCode);
  if (!station || (station.region !== 'MN' && station.region !== 'MT')) return [];

  const res = await fetchTextSafe(`https://xskt.com.vn/rss-feed/${slug}.rss`);
  if (!res.ok || !res.text.includes('<item>')) return [];

  const items = splitRssItems(res.text);
  const draws: DrawResult[] = [];
  const gameType: GameType = station.region === 'MN' ? 'XSKT_MN' : 'XSKT_MT';

  for (const itemXml of items) {
    const title = extractXmlTag(itemXml, 'title');
    const description = extractXmlTag(itemXml, 'description');
    const link = extractXmlTag(itemXml, 'link');
    const drawDate = parseDateFromRssItem(link, title);
    if (!drawDate || !description) continue;

    const prizes = parseXsktPrizeText(description, station.region);
    if (!prizes) continue;

    draws.push({
      id: `real_${station.region.toLowerCase()}_${station.code}_${drawDate}`,
      station_code: station.code,
      station_name: station.name,
      region: station.region,
      game_type: gameType,
      draw_date: drawDate,
      draw_period: drawDate,
      status: prizes.db.length > 0 ? 'COMPLETED' : 'LIVE',
      prizes_json: prizes,
      published_at: `${drawDate}T${station.region === 'MN' ? '16:40' : '17:40'}:00+07:00`,
    });
  }

  return draws;
}

interface RawVietlottBallRow {
  date: string;
  id: string;
  result: number[];
  process_time?: string;
}

interface RawVietlott3DRow {
  date: string;
  id: string;
  result: Record<string, string[]>;
}

async function fetchJsonlTail<T>(url: string, tailBytes: number, maxRows: number): Promise<T[]> {
  const res = await fetchTextSafe(url, { Range: `bytes=-${tailBytes}` });
  if (!res.ok || !res.text) return [];

  const lines = res.text.split('\n');
  const validLines = (res.status === 206 ? lines.slice(1) : lines)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{') && l.endsWith('}'));

  const parsed: T[] = [];
  for (const line of validLines.slice(-maxRows)) {
    try {
      parsed.push(JSON.parse(line) as T);
    } catch {
      // ignore malformed JSONL row
    }
  }
  return parsed;
}

function formatPeriod(rawId: string): string {
  const clean = String(rawId || '').trim();
  return clean.startsWith('#') ? clean : `#${clean}`;
}

function padBall(n: number | string): string {
  return String(n).replace(/\D/g, '').padStart(2, '0');
}

function computeKenoStats(nums: string[]): NonNullable<VietlottPrizes['kenoStats']> {
  let bigCount = 0;
  let smallCount = 0;
  let evenCount = 0;
  let oddCount = 0;
  for (const s of nums) {
    const v = Number(s);
    if (v >= 41) bigCount++;
    else smallCount++;
    if (v % 2 === 0) evenCount++;
    else oddCount++;
  }
  return {
    bigCount,
    smallCount,
    bigSmallLabel: bigCount >= 13 ? 'Lớn' : smallCount >= 13 ? 'Nhỏ' : 'Hòa',
    evenCount,
    oddCount,
    evenOddLabel: evenCount >= 13 ? 'Chẵn' : oddCount >= 13 ? 'Lẻ' : 'Hòa',
  };
}

function extract3DPrizes(resObj: Record<string, string[]>): NonNullable<VietlottPrizes['max3d']> {
  const findKey = (substr: string): string[] => {
    const entry = Object.entries(resObj || {}).find(([k]) =>
      normalizeViName(k).includes(substr)
    );
    return Array.isArray(entry?.[1]) ? entry[1].map((v) => String(v).padStart(3, '0')) : [];
  };
  return {
    db: findKey('dac biet'),
    g1: findKey('nhat'),
    g2: findKey('nhi'),
    g3: findKey('ba'),
  };
}

async function fetchVietlottRealDraws(): Promise<{
  draws: DrawResult[];
  jackpots: { mega645: number; power655J1: number; power655J2: number };
}> {
  const [megaRows, powerRows, max3dRows, max3dProRows, kenoRows, megaHtml, powerHtml] =
    await Promise.all([
      fetchJsonlTail<RawVietlottBallRow>(VIETLOTT_JSONL_URLS.MEGA_645, 24_000, 65),
      fetchJsonlTail<RawVietlottBallRow>(VIETLOTT_JSONL_URLS.POWER_655, 24_000, 65),
      fetchJsonlTail<RawVietlott3DRow>(VIETLOTT_JSONL_URLS.MAX_3D, 36_000, 50),
      fetchJsonlTail<RawVietlott3DRow>(VIETLOTT_JSONL_URLS.MAX_3D_PRO, 36_000, 50),
      fetchJsonlTail<RawVietlottBallRow>(VIETLOTT_JSONL_URLS.KENO, 24_000, 35),
      fetchTextSafe(MINH_NGOC_URLS.MEGA_645),
      fetchTextSafe(MINH_NGOC_URLS.POWER_655),
    ]);

  const megaParsed = megaHtml.ok
    ? parseMinhNgocVietlottHtml(megaHtml.text, 'MEGA_645')
    : { draws: [], jackpot1s: [], jackpot2s: [] };
  const powerParsed = powerHtml.ok
    ? parseMinhNgocVietlottHtml(powerHtml.text, 'POWER_655')
    : { draws: [], jackpot1s: [], jackpot2s: [] };

  const draws: DrawResult[] = [];
  const seenKeys = new Set<string>();
  const pushUnique = (draw: DrawResult) => {
    const key = `${draw.game_type}_${draw.draw_period}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    draws.push(draw);
  };

  for (const d of megaParsed.draws) pushUnique(d);
  for (const d of powerParsed.draws) pushUnique(d);

  [...megaRows].reverse().forEach((row, idx) => {
    if (!row.date || !Array.isArray(row.result) || row.result.length < 6) return;
    pushUnique({
      id: `real_mega645_${row.id}`,
      station_code: 'MEGA645',
      station_name: 'Mega 6/45',
      region: 'VIETLOTT',
      game_type: 'MEGA_645',
      draw_date: row.date,
      draw_period: formatPeriod(row.id),
      status: 'COMPLETED',
      prizes_json: { numbers: row.result.slice(0, 6).map(padBall) },
      jackpot1: megaParsed.jackpot1s[idx] ?? megaParsed.jackpot1s[0] ?? 19_238_027_000,
      published_at: row.process_time || `${row.date}T18:30:00+07:00`,
    });
  });

  [...powerRows].reverse().forEach((row, idx) => {
    if (!row.date || !Array.isArray(row.result) || row.result.length < 7) return;
    pushUnique({
      id: `real_power655_${row.id}`,
      station_code: 'POWER655',
      station_name: 'Power 6/55',
      region: 'VIETLOTT',
      game_type: 'POWER_655',
      draw_date: row.date,
      draw_period: formatPeriod(row.id),
      status: 'COMPLETED',
      prizes_json: {
        numbers: row.result.slice(0, 6).map(padBall),
        specialBall: padBall(row.result[6]),
      },
      jackpot1: powerParsed.jackpot1s[idx] ?? powerParsed.jackpot1s[0] ?? 87_475_042_650,
      jackpot2: powerParsed.jackpot2s[idx] ?? powerParsed.jackpot2s[0] ?? 5_681_839_350,
      published_at: row.process_time || `${row.date}T18:30:00+07:00`,
    });
  });

  for (const row of [...max3dRows].reverse()) {
    if (!row.date || !row.result) continue;
    const max3d = extract3DPrizes(row.result);
    if (max3d.db.length === 0) continue;
    pushUnique({
      id: `real_max3d_${row.id}`,
      station_code: 'MAX3D',
      station_name: 'Max 3D / 3D+',
      region: 'VIETLOTT',
      game_type: 'MAX_3D',
      draw_date: row.date,
      draw_period: formatPeriod(row.id),
      status: 'COMPLETED',
      prizes_json: { numbers: max3d.db, max3d },
      published_at: `${row.date}T18:30:00+07:00`,
    });
  }

  for (const row of [...max3dProRows].reverse()) {
    if (!row.date || !row.result) continue;
    const max3d = extract3DPrizes(row.result);
    if (max3d.db.length === 0) continue;
    pushUnique({
      id: `real_max3dpro_${row.id}`,
      station_code: 'MAX3DPRO',
      station_name: 'Max 3D Pro',
      region: 'VIETLOTT',
      game_type: 'MAX_3D_PRO',
      draw_date: row.date,
      draw_period: formatPeriod(row.id),
      status: 'COMPLETED',
      prizes_json: { numbers: max3d.db, max3d },
      published_at: `${row.date}T18:30:00+07:00`,
    });
  }

  for (const row of [...kenoRows].reverse()) {
    if (!row.date || !Array.isArray(row.result) || row.result.length < 20) continue;
    const numbers = row.result.slice(0, 20).map(padBall);
    pushUnique({
      id: `real_keno_${row.id.replace(/[^a-zA-Z0-9]/g, '')}`,
      station_code: 'KENO',
      station_name: 'Vietlott Keno',
      region: 'VIETLOTT',
      game_type: 'KENO',
      draw_date: row.date,
      draw_period: formatPeriod(row.id),
      status: 'COMPLETED',
      prizes_json: { numbers, kenoStats: computeKenoStats(numbers) },
      published_at: `${row.date}T18:00:00+07:00`,
    });
  }

  return {
    draws,
    jackpots: {
      mega645: megaParsed.jackpot1s[0] ?? 19_238_027_000,
      power655J1: powerParsed.jackpot1s[0] ?? 87_475_042_650,
      power655J2: powerParsed.jackpot2s[0] ?? 5_681_839_350,
    },
  };
}

export async function fetchRealLotteryPayload(): Promise<RealLotterySyncPayload> {
  const [mnMinhNgoc, mtMinhNgoc, mbMinhNgoc, mbRss, mnRss, mtRss, vietlottBundle] =
    await Promise.all([
      fetchMinhNgocXskt('MN'),
      fetchMinhNgocXskt('MT'),
      fetchMinhNgocXskt('MB'),
      fetchRegionalXsktRss('MB'),
      fetchRegionalXsktRss('MN'),
      fetchRegionalXsktRss('MT'),
      fetchVietlottRealDraws(),
    ]);

  const mergeXsktRegion = (primary: DrawResult[], fallback: DrawResult[]): DrawResult[] => {
    const seen = new Set<string>();
    const out: DrawResult[] = [];
    for (const d of [...primary, ...fallback]) {
      const key = `${d.region}_${d.station_code}_${d.draw_date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }
    return out.sort((a, b) => (a.draw_date < b.draw_date ? 1 : -1));
  };

  const mnDraws = mergeXsktRegion(mnMinhNgoc, mnRss);
  const mtDraws = mergeXsktRegion(mtMinhNgoc, mtRss);
  const mbDraws = mergeXsktRegion(mbMinhNgoc, mbRss);
  const allDraws = [...mnDraws, ...mtDraws, ...mbDraws, ...vietlottBundle.draws];

  const sources: string[] = [];
  if (mnMinhNgoc.length + mtMinhNgoc.length + mbMinhNgoc.length > 0) {
    sources.push('MinhNgoc.net.vn (3 Miền & Vietlott)');
  }
  if (mbRss.length + mnRss.length + mtRss.length > 0) {
    sources.push('XSKT.com.vn RSS');
  }
  if (vietlottBundle.draws.length > 0) {
    sources.push('Vietlott Open Data');
  }

  return {
    ok: allDraws.length > 0,
    runtime: 'cloudflare-worker',
    syncedAt: new Date().toISOString(),
    cached: false,
    sources,
    jackpots: vietlottBundle.jackpots,
    stats: {
      total: allDraws.length,
      mb: mbDraws.length,
      mn: mnDraws.length,
      mt: mtDraws.length,
      vietlott: vietlottBundle.draws.length,
    },
    results: allDraws,
  };
}

export function buildWorkerAutoSyncStatus(
  latestPayload: RealLotterySyncPayload | null,
  lastRunAt: string | null,
  totalRuns: number,
  recentLogs: WorkerSyncRunLog[]
) {
  const now = new Date();
  const { isoDate: todayDateVn } = getVietnamNowParts(now);
  const liveWindow = isVietnamLiveDrawWindow(now);
  const results = latestPayload?.results || [];

  const countToday = (region: LotteryRegion) =>
    results.filter((r) => r.region === region && r.draw_date === todayDateVn).length;

  const nextRunMs = now.getTime() + (liveWindow.inLive ? 30_000 : 120_000);

  return {
    enabled: true,
    runtime: 'cloudflare-worker' as const,
    timezone: 'Asia/Ho_Chi_Minh (UTC+7)',
    todayDateVn,
    inLiveWindow: liveWindow.inLive,
    currentWindowLabel: liveWindow.label,
    currentIntervalSeconds: liveWindow.ttlSeconds,
    lastRunAt: lastRunAt || latestPayload?.syncedAt || null,
    nextRunAt: new Date(nextRunMs).toISOString(),
    snapshotUpdatedAt: latestPayload?.syncedAt || null,
    totalRuns,
    slots: [
      {
        id: 'MN' as const,
        label: 'XSKT Miền Nam',
        scheduleTimeVn: '16:15',
        cronWindowVn: '16:10 – 16:50 · Trực tiếp từng phút (Worker)',
        todayCompleted: countToday('MN') > 0,
        todayCount: countToday('MN'),
      },
      {
        id: 'MT' as const,
        label: 'XSKT Miền Trung',
        scheduleTimeVn: '17:15',
        cronWindowVn: '17:10 – 17:50 · Trực tiếp từng phút (Worker)',
        todayCompleted: countToday('MT') > 0,
        todayCount: countToday('MT'),
      },
      {
        id: 'VIETLOTT' as const,
        label: 'Vietlott (6/55, 6/45, 3D, Keno)',
        scheduleTimeVn: '18:00',
        cronWindowVn: '17:58 – 18:55 · Trực tiếp từng phút (Worker)',
        todayCompleted: countToday('VIETLOTT') > 0,
        todayCount: countToday('VIETLOTT'),
      },
      {
        id: 'MB' as const,
        label: 'XSKT Miền Bắc',
        scheduleTimeVn: '18:15',
        cronWindowVn: '18:10 – 18:55 · Trực tiếp từng phút (Worker)',
        todayCompleted: countToday('MB') > 0,
        todayCount: countToday('MB'),
      },
    ],
    recentLogs: recentLogs.slice(0, 10),
  };
}
