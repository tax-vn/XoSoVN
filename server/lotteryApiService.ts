import {
  ALL_STATIONS,
  getStationsByWeekday,
  MB_STATIONS,
  MN_STATIONS,
  MT_STATIONS,
} from '../src/constants/lotterySchedule.ts';
import type {
  DrawResult,
  GameType,
  LotteryStation,
  VietlottPrizes,
  XsktPrizes,
} from '../src/types/lottery.ts';

// ============================================================================
// ALLOWLISTED UPSTREAM SOURCES (Hardcoded — zero user-controlled URLs)
// ============================================================================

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

const VIETLOTT_JACKPOT_URLS = {
  MEGA_645: 'https://www.minhngoc.net.vn/ket-qua-xo-so/dien-toan-vietlott/mega-6x45.html',
  POWER_655: 'https://www.minhngoc.net.vn/ket-qua-xo-so/dien-toan-vietlott/power-6x55.html',
} as const;

// Strict allowlist map for individual province RSS feeds
const STATION_RSS_SLUGS: Record<string, string> = {
  // Miền Nam (21 đài)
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
  // Miền Trung (14 đài)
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

const FETCH_TIMEOUT_MS = 8500;
const USER_AGENT = 'XoSoVNLiveSmart/1.0 (+https://xskt.com.vn)';

function normalizeViName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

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
  'daklac': 'DLK',
  'dac nong': 'DNO',
  'dak nong': 'DNO',
  'thua t hue': 'TTH',
  'thua thien hue': 'TTH',
  hue: 'TTH',
};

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
  // Prefer exact date in link: /ngay-23-12-2026
  const linkMatch = link.match(/ngay-(\d{1,2})-(\d{1,2})-(\d{4})/i);
  if (linkMatch) {
    const dd = linkMatch[1].padStart(2, '0');
    const mm = linkMatch[2].padStart(2, '0');
    const yyyy = linkMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  // Fallback: title "NGÀY 23/12"
  const titleMatch = title.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (titleMatch) {
    const dd = titleMatch[1].padStart(2, '0');
    const mm = titleMatch[2].padStart(2, '0');
    const now = new Date();
    const yyyy = titleMatch[3] || String(now.getUTCFullYear());
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

function extractNumbersList(raw: string): string[] {
  return raw
    .split(/[\s,\-]+/)
    .map((s) => s.replace(/\D/g, ''))
    .filter((s) => s.length >= 2 && s.length <= 6);
}

/**
 * Parse XSKT prize block (works for MB, MN, MT).
 * Handles xskt.com.vn quirk where MN/MT line 7 & 8 are concatenated as "7: 5948: 56".
 */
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

  // Normalize missing newlines before "8:" on MN/MT line 7 (e.g. "7: 5948: 56" -> "7: 594\n8: 56")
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
    } else if (keyRaw === '1') {
      prizes.g1 = nums;
    } else if (keyRaw === '2') {
      prizes.g2 = nums;
    } else if (keyRaw === '3') {
      prizes.g3 = nums;
    } else if (keyRaw === '4') {
      prizes.g4 = nums;
    } else if (keyRaw === '5') {
      prizes.g5 = nums;
    } else if (keyRaw === '6') {
      prizes.g6 = nums;
    } else if (keyRaw === '7') {
      prizes.g7 = nums;
    } else if (keyRaw === '8' && region !== 'MB') {
      prizes.g8 = nums;
    }
  }

  // Must have at least DB or G1 or G7/G8 to be valid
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

  if (totalNumbers < 5) return null;
  return prizes;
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

async function fetchTextSafe(url: string, extraHeaders?: Record<string, string>): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, text/plain, text/html, */*',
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

async function fetchRegionalXsktRss(region: 'MB' | 'MN' | 'MT'): Promise<DrawResult[]> {
  const url = REGIONAL_RSS_URLS[region];
  const res = await fetchTextSafe(url);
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

    if (region === 'MB') {
      const prizes = parseXsktPrizeText(description, 'MB');
      if (!prizes) continue;
      const wd = new Date(`${drawDate}T12:00:00+07:00`).getDay();
      const station = getStationsByWeekday('MB', wd)[0] || MB_STATIONS[0];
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
      // Split by [Station Name] sections
      const sectionRegex = /\[([^\]]+)\]([\s\S]*?)(?=\[[^\]]+\]|$)/g;
      let match: RegExpExecArray | null;
      while ((match = sectionRegex.exec(description)) !== null) {
        const rawStationName = match[1].trim();
        const blockText = match[2];
        const station = resolveStationByName(rawStationName, region);
        if (!station) continue;
        const prizes = parseXsktPrizeText(blockText, region);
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

export async function fetchSingleStationRss(stationCode: string): Promise<DrawResult[]> {
  const cleanCode = stationCode.toUpperCase().trim();
  const slug = STATION_RSS_SLUGS[cleanCode];
  if (!slug) return [];

  const station = ALL_STATIONS.find((s) => s.code === cleanCode);
  if (!station || (station.region !== 'MN' && station.region !== 'MT')) return [];

  const url = `https://xskt.com.vn/rss-feed/${slug}.rss`;
  const res = await fetchTextSafe(url);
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

// ============================================================================
// VIETLOTT REAL DATA PARSERS (JSONL TAIL VIA HTTP RANGE + LIVE JACKPOTS)
// ============================================================================

async function fetchJsonlTail<T>(url: string, tailBytes: number, maxRows: number): Promise<T[]> {
  const res = await fetchTextSafe(url, { Range: `bytes=-${tailBytes}` });
  if (!res.ok || !res.text) return [];

  const lines = res.text.split('\n');
  // If server returned 206 Partial Content, drop the first potentially truncated line
  const validLines = (res.status === 206 ? lines.slice(1) : lines)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{') && l.endsWith('}'));

  const sliced = validLines.slice(-maxRows);
  const parsed: T[] = [];
  for (const line of sliced) {
    try {
      parsed.push(JSON.parse(line) as T);
    } catch {
      // ignore malformed line
    }
  }
  return parsed;
}

async function fetchLiveVietlottJackpots(): Promise<{
  mega645: number[];
  power655J1: number[];
  power655J2: number[];
}> {
  const [megaRes, powerRes] = await Promise.all([
    fetchTextSafe(VIETLOTT_JACKPOT_URLS.MEGA_645),
    fetchTextSafe(VIETLOTT_JACKPOT_URLS.POWER_655),
  ]);

  const parseAmounts = (html: string): number[] => {
    const matches = html.match(/\b\d{1,3}(?:,\d{3}){3}\b/g) || [];
    const seen = new Set<number>();
    const out: number[] = [];
    for (const m of matches) {
      const val = Number(m.replace(/,/g, ''));
      if (Number.isFinite(val) && val >= 3_000_000_000 && val <= 600_000_000_000 && !seen.has(val)) {
        seen.add(val);
        out.push(val);
      }
    }
    return out;
  };

  const megaAmounts = megaRes.ok ? parseAmounts(megaRes.text) : [];
  const powerAmounts = powerRes.ok ? parseAmounts(powerRes.text) : [];

  // Minh Ngọc lists Power 6/55 J1 and J2 alternating per period (e.g. [87B, 5.6B, 83B, 5.2B, ...])
  const powerJ1: number[] = [];
  const powerJ2: number[] = [];
  for (let i = 0; i < powerAmounts.length; i += 2) {
    if (powerAmounts[i] !== undefined) powerJ1.push(powerAmounts[i]);
    if (powerAmounts[i + 1] !== undefined) powerJ2.push(powerAmounts[i + 1]);
  }

  return {
    mega645: megaAmounts,
    power655J1: powerJ1,
    power655J2: powerJ2,
  };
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
  const [megaRows, powerRows, max3dRows, max3dProRows, kenoRows, liveJackpots] = await Promise.all([
    fetchJsonlTail<RawVietlottBallRow>(VIETLOTT_JSONL_URLS.MEGA_645, 24_000, 65),
    fetchJsonlTail<RawVietlottBallRow>(VIETLOTT_JSONL_URLS.POWER_655, 24_000, 65),
    fetchJsonlTail<RawVietlott3DRow>(VIETLOTT_JSONL_URLS.MAX_3D, 36_000, 50),
    fetchJsonlTail<RawVietlott3DRow>(VIETLOTT_JSONL_URLS.MAX_3D_PRO, 36_000, 50),
    fetchJsonlTail<RawVietlottBallRow>(VIETLOTT_JSONL_URLS.KENO, 24_000, 35),
    fetchLiveVietlottJackpots(),
  ]);

  const draws: DrawResult[] = [];

  // Mega 6/45 (newest at end of array)
  const megaRev = [...megaRows].reverse();
  megaRev.forEach((row, idx) => {
    if (!row.date || !Array.isArray(row.result) || row.result.length < 6) return;
    const period = formatPeriod(row.id);
    const numbers = row.result.slice(0, 6).map(padBall);
    const jp1 = liveJackpots.mega645[idx] ?? liveJackpots.mega645[0] ?? 19_238_027_000;
    draws.push({
      id: `real_mega645_${row.id}`,
      station_code: 'MEGA645',
      station_name: 'Mega 6/45',
      region: 'VIETLOTT',
      game_type: 'MEGA_645',
      draw_date: row.date,
      draw_period: period,
      status: 'COMPLETED',
      prizes_json: { numbers },
      jackpot1: jp1,
      published_at: row.process_time || `${row.date}T18:30:00+07:00`,
    });
  });

  // Power 6/55
  const powerRev = [...powerRows].reverse();
  powerRev.forEach((row, idx) => {
    if (!row.date || !Array.isArray(row.result) || row.result.length < 7) return;
    const period = formatPeriod(row.id);
    const numbers = row.result.slice(0, 6).map(padBall);
    const specialBall = padBall(row.result[6]);
    const jp1 = liveJackpots.power655J1[idx] ?? liveJackpots.power655J1[0] ?? 87_475_042_650;
    const jp2 = liveJackpots.power655J2[idx] ?? liveJackpots.power655J2[0] ?? 5_681_839_350;
    draws.push({
      id: `real_power655_${row.id}`,
      station_code: 'POWER655',
      station_name: 'Power 6/55',
      region: 'VIETLOTT',
      game_type: 'POWER_655',
      draw_date: row.date,
      draw_period: period,
      status: 'COMPLETED',
      prizes_json: { numbers, specialBall },
      jackpot1: jp1,
      jackpot2: jp2,
      published_at: row.process_time || `${row.date}T18:30:00+07:00`,
    });
  });

  // Max 3D
  for (const row of [...max3dRows].reverse()) {
    if (!row.date || !row.result) continue;
    const max3d = extract3DPrizes(row.result);
    if (max3d.db.length === 0) continue;
    const period = formatPeriod(row.id);
    draws.push({
      id: `real_max3d_${row.id}`,
      station_code: 'MAX3D',
      station_name: 'Max 3D / 3D+',
      region: 'VIETLOTT',
      game_type: 'MAX_3D',
      draw_date: row.date,
      draw_period: period,
      status: 'COMPLETED',
      prizes_json: { numbers: max3d.db, max3d },
      published_at: `${row.date}T18:30:00+07:00`,
    });
  }

  // Max 3D Pro
  for (const row of [...max3dProRows].reverse()) {
    if (!row.date || !row.result) continue;
    const max3d = extract3DPrizes(row.result);
    if (max3d.db.length === 0) continue;
    const period = formatPeriod(row.id);
    draws.push({
      id: `real_max3dpro_${row.id}`,
      station_code: 'MAX3DPRO',
      station_name: 'Max 3D Pro',
      region: 'VIETLOTT',
      game_type: 'MAX_3D_PRO',
      draw_date: row.date,
      draw_period: period,
      status: 'COMPLETED',
      prizes_json: { numbers: max3d.db, max3d },
      published_at: `${row.date}T18:30:00+07:00`,
    });
  }

  // Keno
  for (const row of [...kenoRows].reverse()) {
    if (!row.date || !Array.isArray(row.result) || row.result.length < 20) continue;
    const numbers = row.result.slice(0, 20).map(padBall);
    const period = formatPeriod(row.id);
    draws.push({
      id: `real_keno_${row.id.replace(/[^a-zA-Z0-9]/g, '')}`,
      station_code: 'KENO',
      station_name: 'Vietlott Keno',
      region: 'VIETLOTT',
      game_type: 'KENO',
      draw_date: row.date,
      draw_period: period,
      status: 'COMPLETED',
      prizes_json: {
        numbers,
        kenoStats: computeKenoStats(numbers),
      },
      published_at: `${row.date}T18:00:00+07:00`,
    });
  }

  return {
    draws,
    jackpots: {
      mega645: liveJackpots.mega645[0] ?? 19_238_027_000,
      power655J1: liveJackpots.power655J1[0] ?? 87_475_042_650,
      power655J2: liveJackpots.power655J2[0] ?? 5_681_839_350,
    },
  };
}

// ============================================================================
// AGGREGATOR WITH SMART TTL CACHE & MANUAL REFRESH COOLDOWN
// ============================================================================

export interface RealLotterySyncPayload {
  ok: boolean;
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

let cachedSync: { payload: RealLotterySyncPayload; fetchedAtMs: number } | null = null;
let inFlightSync: Promise<RealLotterySyncPayload> | null = null;

function getCacheTtlMs(): number {
  // Shorter cache (45s) during Vietnam live draw hours (16:00 - 19:00 UTC+7), 3 min otherwise
  const vnHour = (new Date().getUTCHours() + 7) % 24;
  return vnHour >= 16 && vnHour <= 19 ? 45_000 : 180_000;
}

const FORCE_REFRESH_COOLDOWN_MS = 10_000;

export async function getRealLotterySync(forceRefresh = false): Promise<RealLotterySyncPayload> {
  const now = Date.now();
  const ttl = getCacheTtlMs();

  if (cachedSync) {
    const age = now - cachedSync.fetchedAtMs;
    if (!forceRefresh && age < ttl) {
      return { ...cachedSync.payload, cached: true };
    }
    if (forceRefresh && age < FORCE_REFRESH_COOLDOWN_MS) {
      return { ...cachedSync.payload, cached: true };
    }
  }

  if (inFlightSync) {
    return inFlightSync;
  }

  inFlightSync = (async (): Promise<RealLotterySyncPayload> => {
    try {
      const [mbDraws, mnDraws, mtDraws, vietlottBundle] = await Promise.all([
        fetchRegionalXsktRss('MB'),
        fetchRegionalXsktRss('MN'),
        fetchRegionalXsktRss('MT'),
        fetchVietlottRealDraws(),
      ]);

      const allDraws = [
        ...mnDraws,
        ...mtDraws,
        ...mbDraws,
        ...vietlottBundle.draws,
      ];

      const sources: string[] = [];
      if (mbDraws.length + mnDraws.length + mtDraws.length > 0) {
        sources.push('XSKT.com.vn RSS (3 Miền)');
      }
      if (vietlottBundle.draws.length > 0) {
        sources.push('Vietlott Open Data & Minh Ngọc Jackpot');
      }

      const payload: RealLotterySyncPayload = {
        ok: allDraws.length > 0,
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

      if (payload.ok) {
        cachedSync = { payload, fetchedAtMs: Date.now() };
      }
      return payload;
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

export function isAllowedStationCode(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(STATION_RSS_SLUGS, code.toUpperCase().trim());
}
