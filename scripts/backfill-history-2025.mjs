import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_FILE = path.resolve(__dirname, '..', 'public', 'data', 'history-2025-now.json');

const START_DATE = '2025-01-01';
const CONCURRENCY = 8;
const FETCH_TIMEOUT_MS = 12000;

const MN_STATIONS = [
  { code: 'HCM', name: 'TP. Hồ Chí Minh' },
  { code: 'DT', name: 'Đồng Tháp' },
  { code: 'CM', name: 'Cà Mau' },
  { code: 'BT', name: 'Bến Tre' },
  { code: 'VT', name: 'Vũng Tàu' },
  { code: 'BL', name: 'Bạc Liêu' },
  { code: 'DNI', name: 'Đồng Nai' },
  { code: 'CT', name: 'Cần Thơ' },
  { code: 'ST', name: 'Sóc Trăng' },
  { code: 'TN', name: 'Tây Ninh' },
  { code: 'AG', name: 'An Giang' },
  { code: 'BTH', name: 'Bình Thuận' },
  { code: 'VL', name: 'Vĩnh Long' },
  { code: 'BD', name: 'Bình Dương' },
  { code: 'TV', name: 'Trà Vinh' },
  { code: 'LA', name: 'Long An' },
  { code: 'BP', name: 'Bình Phước' },
  { code: 'HG', name: 'Hậu Giang' },
  { code: 'TG', name: 'Tiền Giang' },
  { code: 'KG', name: 'Kiên Giang' },
  { code: 'DL', name: 'Đà Lạt' },
];

const MT_STATIONS = [
  { code: 'TTH', name: 'Thừa Thiên Huế' },
  { code: 'PY', name: 'Phú Yên' },
  { code: 'DLK', name: 'Đắk Lắk' },
  { code: 'QNM', name: 'Quảng Nam' },
  { code: 'DNG', name: 'Đà Nẵng' },
  { code: 'KH', name: 'Khánh Hòa' },
  { code: 'BDI', name: 'Bình Định' },
  { code: 'QT', name: 'Quảng Trị' },
  { code: 'QB', name: 'Quảng Bình' },
  { code: 'GL', name: 'Gia Lai' },
  { code: 'NT', name: 'Ninh Thuận' },
  { code: 'QNG', name: 'Quảng Ngãi' },
  { code: 'DNO', name: 'Đắk Nông' },
  { code: 'KT', name: 'Kon Tum' },
];

const MB_STATIONS = [
  { code: 'HN', name: 'Hà Nội', days: [1, 4] },
  { code: 'QN', name: 'Quảng Ninh', days: [2] },
  { code: 'BN', name: 'Bắc Ninh', days: [3] },
  { code: 'HP', name: 'Hải Phòng', days: [5] },
  { code: 'ND', name: 'Nam Định', days: [6] },
  { code: 'TB', name: 'Thái Bình', days: [0] },
];

const STATION_ALIASES = {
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

const LIVE_SPINNING_RE = /runLoto|loading\.gif|loto\.gif|get_value_load_first_loading/i;

function normalizeText(s) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveStationCode(rawName, region) {
  const norm = normalizeText(rawName);
  if (STATION_ALIASES[norm]) return STATION_ALIASES[norm];
  const pool = region === 'MN' ? MN_STATIONS : MT_STATIONS;
  for (const st of pool) {
    const stNorm = normalizeText(st.name);
    if (norm === stNorm || norm.includes(stNorm) || stNorm.includes(norm)) {
      return st.code;
    }
  }
  return null;
}

function getMbStationCode(drawDate) {
  const wd = new Date(`${drawDate}T12:00:00+07:00`).getDay();
  return (MB_STATIONS.find((s) => s.days.includes(wd)) || MB_STATIONS[0]).code;
}

function decodeHtmlText(raw) {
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

function extractDivNumbers(cellHtml) {
  const divs = [...cellHtml.matchAll(/<div[^>]*>([\s\S]*?)<\/div>/gi)];
  const rawList =
    divs.length > 0
      ? divs.map((m) => (LIVE_SPINNING_RE.test(m[1]) ? '' : decodeHtmlText(m[1]).replace(/\D/g, '')))
      : LIVE_SPINNING_RE.test(cellHtml)
      ? []
      : decodeHtmlText(cellHtml)
          .split(/[\s,\-]+/)
          .map((s) => s.replace(/\D/g, ''));
  return rawList.filter((n) => n.length >= 2 && n.length <= 6);
}

function extractCellNums(tableHtml, className) {
  const regex = new RegExp(
    `<td[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/td>`,
    'i'
  );
  const m = tableHtml.match(regex);
  return m ? extractDivNumbers(m[1]) : [];
}

function dmyToIso(dmy) {
  const m = dmy.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function isoToDmyDash(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

function getVietnamTodayIso() {
  const vnMs = Date.now() + 7 * 3600 * 1000;
  const d = new Date(vnMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function generateWeeklyAnchors(startIso, endIso) {
  const anchors = [];
  const startMs = Date.parse(`${startIso}T12:00:00Z`);
  let curMs = Date.parse(`${endIso}T12:00:00Z`);
  while (curMs >= startMs) {
    anchors.push(new Date(curMs).toISOString().slice(0, 10));
    curMs -= 7 * 86_400_000;
  }
  if (anchors[anchors.length - 1] !== startIso) {
    // Include one anchor near startIso + 6 days so 2025-01-01 is guaranteed inside a 7-day window
    const nearStart = new Date(Math.min(Date.parse(`${endIso}T12:00:00Z`), startMs + 6 * 86_400_000))
      .toISOString()
      .slice(0, 10);
    if (!anchors.includes(nearStart)) anchors.push(nearStart);
  }
  return anchors;
}

async function fetchText(url, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; XoSoVN-Archive/1.0)',
          Accept: 'text/html,application/json,text/plain,*/*',
        },
      });
      clearTimeout(timer);
      if (res.ok) return await res.text();
    } catch {
      clearTimeout(timer);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  return '';
}

function parseMinhNgocPage(html, region, startIso, endIso, resultsMap) {
  const bodyIdx = html.indexOf('<body');
  const body = bodyIdx >= 0 ? html.slice(bodyIdx) : html;
  const boxes = body.split(/class=["']box_kqxs/i).slice(1);
  const regIdx = region === 'MN' ? 0 : region === 'MT' ? 1 : 2;

  for (const box of boxes) {
    const dateMatch = box.match(/(\d{2}\/\d{2}\/\d{4})/);
    const drawDate = dateMatch ? dmyToIso(dateMatch[1]) : null;
    if (!drawDate || drawDate < startIso || drawDate > endIso) continue;

    if (region === 'MB') {
      const db = extractCellNums(box, 'giaidb');
      const g1 = extractCellNums(box, 'giai1');
      const g2 = extractCellNums(box, 'giai2');
      const g3 = extractCellNums(box, 'giai3');
      const g4 = extractCellNums(box, 'giai4');
      const g5 = extractCellNums(box, 'giai5');
      const g6 = extractCellNums(box, 'giai6');
      const g7 = extractCellNums(box, 'giai7');
      const total =
        db.length + g1.length + g2.length + g3.length + g4.length + g5.length + g6.length + g7.length;
      if (total < 10) continue;

      let syms = '';
      const symMatch =
        box.match(/class=["']loaive_content["'][^>]*>([\s\S]*?)<\/div>/i) ||
        box.match(/id=["']loaive_\d+["'][^>]*>([\s\S]*?)<\/span>/i);
      if (symMatch) {
        syms = decodeHtmlText(symMatch[1])
          .split(/[\s,\-]+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2 && s.length <= 8)
          .join(' ');
      }

      const stCode = getMbStationCode(drawDate);
      const key = `MB_${stCode}_${drawDate}`;
      const existing = resultsMap.get(key);
      if (!existing || total > existing._count) {
        const tuple = [
          regIdx,
          stCode,
          drawDate,
          db.join(' '),
          g1.join(' '),
          g2.join(' '),
          g3.join(' '),
          g4.join(' '),
          g5.join(' '),
          g6.join(' '),
          g7.join(' '),
        ];
        if (syms) tuple.push('', syms);
        resultsMap.set(key, { _count: total, tuple });
      }
    } else {
      const stationTables = box.split(/class=["']rightcl["']/i).slice(1);
      for (const stTable of stationTables) {
        const tinhMatch = stTable.match(/<td[^>]*class=["']tinh["'][^>]*>([\s\S]*?)<\/td>/i);
        if (!tinhMatch) continue;
        const stCode = resolveStationCode(decodeHtmlText(tinhMatch[1]), region);
        if (!stCode) continue;

        const g8 = extractCellNums(stTable, 'giai8');
        const g7 = extractCellNums(stTable, 'giai7');
        const g6 = extractCellNums(stTable, 'giai6');
        const g5 = extractCellNums(stTable, 'giai5');
        const g4 = extractCellNums(stTable, 'giai4');
        const g3 = extractCellNums(stTable, 'giai3');
        const g2 = extractCellNums(stTable, 'giai2');
        const g1 = extractCellNums(stTable, 'giai1');
        const db = extractCellNums(stTable, 'giaidb');
        const total =
          g8.length +
          g7.length +
          g6.length +
          g5.length +
          g4.length +
          g3.length +
          g2.length +
          g1.length +
          db.length;
        if (total < 10) continue;

        const key = `${region}_${stCode}_${drawDate}`;
        const existing = resultsMap.get(key);
        if (!existing || total > existing._count) {
          resultsMap.set(key, {
            _count: total,
            tuple: [
              regIdx,
              stCode,
              drawDate,
              db.join(' '),
              g1.join(' '),
              g2.join(' '),
              g3.join(' '),
              g4.join(' '),
              g5.join(' '),
              g6.join(' '),
              g7.join(' '),
              g8.join(' '),
            ],
          });
        }
      }
    }
  }
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  async function next() {
    while (index < items.length) {
      const i = index++;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
}

async function fetchVietlottArchive(startIso, endIso) {
  const sources = [
    {
      idx: 0,
      game: 'MEGA_645',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/power645.jsonl',
      limit: 500,
    },
    {
      idx: 1,
      game: 'POWER_655',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/power655.jsonl',
      limit: 500,
    },
    {
      idx: 2,
      game: 'MAX_3D',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/3d.jsonl',
      limit: 400,
    },
    {
      idx: 3,
      game: 'MAX_3D_PRO',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/3d_pro.jsonl',
      limit: 400,
    },
    {
      idx: 4,
      game: 'KENO',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/keno.jsonl',
      limit: 300,
    },
  ];

  const rows = [];
  const seen = new Set();

  await Promise.all(
    sources.map(async (src) => {
      const text = await fetchText(src.url);
      if (!text) return;
      const lines = text.trim().split('\n');
      const parsed = [];
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line) continue;
        try {
          const obj = JSON.parse(line);
          if (!obj?.date || !obj?.id) continue;
          const drawDate = String(obj.date).slice(0, 10);
          if (drawDate < startIso || drawDate > endIso) continue;
          const period = `#${String(obj.id).replace(/^#/, '')}`;
          const key = `${src.game}_${drawDate}_${period}`;
          if (seen.has(key)) continue;
          seen.add(key);

          let nums = [];
          let special = '';
          if (src.game === 'MEGA_645' && Array.isArray(obj.result) && obj.result.length >= 6) {
            nums = obj.result.slice(0, 6).map((n) => String(n).padStart(2, '0'));
          } else if (
            src.game === 'POWER_655' &&
            Array.isArray(obj.result) &&
            obj.result.length >= 7
          ) {
            nums = obj.result.slice(0, 6).map((n) => String(n).padStart(2, '0'));
            special = String(obj.result[6]).padStart(2, '0');
          } else if (src.game === 'KENO' && Array.isArray(obj.result) && obj.result.length >= 20) {
            nums = obj.result.slice(0, 20).map((n) => String(n).padStart(2, '0'));
          } else if (
            (src.game === 'MAX_3D' || src.game === 'MAX_3D_PRO') &&
            obj.result &&
            typeof obj.result === 'object'
          ) {
            const sp = Array.isArray(obj.result['Giải Đặc biệt'])
              ? obj.result['Giải Đặc biệt']
              : [];
            const first = Array.isArray(obj.result['Giải Nhất']) ? obj.result['Giải Nhất'] : [];
            nums = [...sp, ...first].map((v) => String(v));
          }

          if (nums.length === 0) continue;
          const tuple = special
            ? [src.idx, drawDate, period, nums.join(' '), special]
            : [src.idx, drawDate, period, nums.join(' ')];
          parsed.push(tuple);
          if (parsed.length >= src.limit) break;
        } catch {
          // skip malformed line
        }
      }
      rows.push(...parsed);
    })
  );

  rows.sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : a[2] < b[2] ? 1 : -1));
  return rows;
}

async function main() {
  const startedAt = Date.now();
  const endIso = getVietnamTodayIso();
  const anchors = generateWeeklyAnchors(START_DATE, endIso);
  console.log(
    `[XoSoVN Backfill] Loading real results from ${START_DATE} to ${endIso} (${anchors.length} weekly pages x 3 regions + Vietlott)...`
  );

  const xsktMap = new Map();
  const tasks = [];
  const regionSlugs = [
    { region: 'MB', slug: 'mien-bac' },
    { region: 'MN', slug: 'mien-nam' },
    { region: 'MT', slug: 'mien-trung' },
  ];
  for (const { region, slug } of regionSlugs) {
    for (const anchor of anchors) {
      tasks.push({
        region,
        url: `https://www.minhngoc.net.vn/ket-qua-xo-so/${slug}/${isoToDmyDash(anchor)}.html`,
      });
    }
  }

  let completed = 0;
  const vietlottPromise = fetchVietlottArchive(START_DATE, endIso);

  await runPool(tasks, CONCURRENCY, async (task) => {
    const html = await fetchText(task.url);
    if (html) {
      parseMinhNgocPage(html, task.region, START_DATE, endIso, xsktMap);
    }
    completed++;
    if (completed % 60 === 0 || completed === tasks.length) {
      console.log(
        `[XoSoVN Backfill] Progress ${completed}/${tasks.length} pages · XSKT draws collected: ${xsktMap.size}`
      );
    }
  });

  const vietlottRows = await vietlottPromise;

  const xsktRows = Array.from(xsktMap.values())
    .map((v) => v.tuple)
    .sort((a, b) => {
      if (a[2] !== b[2]) return a[2] < b[2] ? 1 : -1;
      if (a[0] !== b[0]) return a[0] - b[0];
      return a[1].localeCompare(b[1]);
    });

  const mnCount = xsktRows.filter((r) => r[0] === 0).length;
  const mtCount = xsktRows.filter((r) => r[0] === 1).length;
  const mbCount = xsktRows.filter((r) => r[0] === 2).length;
  const allDates = [...xsktRows.map((r) => r[2]), ...vietlottRows.map((r) => r[1])].sort();

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    fromDate: allDates[0] || START_DATE,
    toDate: allDates[allDates.length - 1] || endIso,
    sources: ['MinhNgoc.net.vn (Kho lưu trữ 3 Miền từ 01/01/2025)', 'Vietlott Open Data (2025–nay)'],
    counts: {
      total: xsktRows.length + vietlottRows.length,
      mn: mnCount,
      mt: mtCount,
      mb: mbCount,
      vietlott: vietlottRows.length,
    },
    xskt: xsktRows,
    vietlott: vietlottRows,
  };

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  const tmpFile = `${OUTPUT_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmpFile, OUTPUT_FILE);

  const sizeKb = Math.round(fs.statSync(OUTPUT_FILE).size / 1024);
  console.log(
    `[XoSoVN Backfill] DONE in ${((Date.now() - startedAt) / 1000).toFixed(1)}s · ` +
      `Total ${payload.counts.total} real draws (${payload.fromDate} → ${payload.toDate}) · ` +
      `MN: ${mnCount}, MT: ${mtCount}, MB: ${mbCount}, Vietlott: ${vietlottRows.length} · ` +
      `File: public/data/history-2025-now.json (${sizeKb} KB)`
  );
}

main().catch((err) => {
  console.error('[XoSoVN Backfill] Error:', err);
  process.exit(1);
});
