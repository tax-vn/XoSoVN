import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'public', 'data');

const CONCURRENCY = 20;
const FETCH_TIMEOUT_MS = 14000;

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
  hcm: 'HCM',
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
  const nearStart = new Date(Math.min(Date.parse(`${endIso}T12:00:00Z`), startMs + 6 * 86_400_000))
    .toISOString()
    .slice(0, 10);
  if (!anchors.includes(nearStart)) anchors.push(nearStart);
  return anchors;
}

async function fetchText(url, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; XoSoVN-Archive/2.0)',
          Accept: 'text/html,application/json,text/plain,*/*',
        },
      });
      clearTimeout(timer);
      if (res.ok) return await res.text();
    } catch {
      clearTimeout(timer);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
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

      const stCode = getMbStationCode(drawDate);
      const key = `MB_${stCode}_${drawDate}`;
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
          ],
        });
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

async function fetchAllVietlottRows() {
  const sources = [
    {
      idx: 0,
      game: 'MEGA_645',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/power645.jsonl',
      limit: 5000,
    },
    {
      idx: 1,
      game: 'POWER_655',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/power655.jsonl',
      limit: 5000,
    },
    {
      idx: 2,
      game: 'MAX_3D',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/3d.jsonl',
      limit: 5000,
    },
    {
      idx: 3,
      game: 'MAX_3D_PRO',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/3d_pro.jsonl',
      limit: 5000,
    },
    {
      idx: 4,
      game: 'KENO',
      url: 'https://raw.githubusercontent.com/vietvudanh/vietlott-data/main/data/keno.jsonl',
      limit: 1200,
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
          // ignore malformed line
        }
      }
      rows.push(...parsed);
    })
  );

  rows.sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : a[2] < b[2] ? 1 : -1));
  return rows;
}

async function buildShard(shard, allVietlottRows) {
  const startedAt = Date.now();
  const outFile = path.join(DATA_DIR, shard.file);
  const anchors = generateWeeklyAnchors(shard.start, shard.end);
  console.log(
    `[Shard ${shard.id}] Crawling ${shard.start} → ${shard.end} (${anchors.length} weeks x 3 regions)...`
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
  await runPool(tasks, CONCURRENCY, async (task) => {
    const html = await fetchText(task.url);
    if (html) {
      parseMinhNgocPage(html, task.region, shard.start, shard.end, xsktMap);
    }
    completed++;
    if (completed % 150 === 0 || completed === tasks.length) {
      console.log(
        `[Shard ${shard.id}] ${completed}/${tasks.length} pages · XSKT collected: ${xsktMap.size}`
      );
    }
  });

  const xsktRows = Array.from(xsktMap.values())
    .map((v) => v.tuple)
    .sort((a, b) => {
      if (a[2] !== b[2]) return a[2] < b[2] ? 1 : -1;
      if (a[0] !== b[0]) return a[0] - b[0];
      return a[1].localeCompare(b[1]);
    });

  const vietlottRows = allVietlottRows.filter((r) => r[1] >= shard.start && r[1] <= shard.end);
  const mnCount = xsktRows.filter((r) => r[0] === 0).length;
  const mtCount = xsktRows.filter((r) => r[0] === 1).length;
  const mbCount = xsktRows.filter((r) => r[0] === 2).length;
  const allDates = [...xsktRows.map((r) => r[2]), ...vietlottRows.map((r) => r[1])].sort();

  const payload = {
    version: 2,
    shardId: shard.id,
    generatedAt: new Date().toISOString(),
    fromDate: allDates[0] || shard.start,
    toDate: allDates[allDates.length - 1] || shard.end,
    sources: [`MinhNgoc.net.vn (${shard.id})`, 'Vietlott Open Data'],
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

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${outFile}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmpFile, outFile);

  const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
  console.log(
    `[Shard ${shard.id}] DONE in ${((Date.now() - startedAt) / 1000).toFixed(1)}s · ` +
      `Total ${payload.counts.total} draws (${payload.fromDate} → ${payload.toDate}) · ` +
      `MN:${mnCount} MT:${mtCount} MB:${mbCount} VL:${vietlottRows.length} · ${sizeKb} KB`
  );
  return payload;
}

function writeManifest(shardDefs) {
  const shards = [];
  let total = 0;
  let mn = 0;
  let mt = 0;
  let mb = 0;
  let vietlott = 0;
  let minDate = '9999-12-31';
  let maxDate = '0000-01-01';

  for (const def of shardDefs) {
    const fp = path.join(DATA_DIR, def.file);
    if (!fs.existsSync(fp)) continue;
    const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
    const c = raw.counts || {
      total: (raw.xskt?.length || 0) + (raw.vietlott?.length || 0),
      mn: 0,
      mt: 0,
      mb: 0,
      vietlott: raw.vietlott?.length || 0,
    };
    const sizeKb = Math.round(fs.statSync(fp).size / 1024);
    shards.push({
      id: def.id,
      file: def.file,
      tier: def.tier,
      fromDate: raw.fromDate || def.start,
      toDate: raw.toDate || def.end,
      sizeKb,
      counts: c,
    });
    total += c.total || 0;
    mn += c.mn || 0;
    mt += c.mt || 0;
    mb += c.mb || 0;
    vietlott += c.vietlott || 0;
    if ((raw.fromDate || def.start) < minDate) minDate = raw.fromDate || def.start;
    if ((raw.toDate || def.end) > maxDate) maxDate = raw.toDate || def.end;
  }

  const manifest = {
    version: 2,
    generatedAt: new Date().toISOString(),
    fromDate: minDate === '9999-12-31' ? '2010-01-01' : minDate,
    toDate: maxDate === '0000-01-01' ? getVietnamTodayIso() : maxDate,
    counts: { total, mn, mt, mb, vietlott },
    shards,
  };

  const manifestFile = path.join(DATA_DIR, 'history-manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(
    `[Manifest] Updated history-manifest.json: ${total} total draws (${manifest.fromDate} → ${manifest.toDate}) across ${shards.length} shards.`
  );
}

async function main() {
  const endIso = getVietnamTodayIso();
  const shardDefs = [
    { id: '2025-now', file: 'history-2025-now.json', tier: 'primary', start: '2025-01-01', end: endIso },
    { id: '2020-2024', file: 'history-2020-2024.json', tier: 'deep', start: '2020-01-01', end: '2024-12-31' },
    { id: '2015-2019', file: 'history-2015-2019.json', tier: 'deep', start: '2015-01-01', end: '2019-12-31' },
    { id: '2010-2014', file: 'history-2010-2014.json', tier: 'deep', start: '2010-01-01', end: '2014-12-31' },
  ];

  const args = process.argv.slice(2);
  const shardArg = args.find((a) => a.startsWith('--shard='))?.split('=')[1];
  const force = args.includes('--force');

  const targets = shardArg
    ? shardDefs.filter((s) => s.id === shardArg)
    : shardDefs.filter((s) => force || !fs.existsSync(path.join(DATA_DIR, s.file)));

  if (targets.length === 0) {
    console.log('[Backfill] All shards already exist. Refreshing manifest...');
    writeManifest(shardDefs);
    return;
  }

  console.log('[Backfill] Fetching complete Vietlott Open Data (2017–now)...');
  const allVietlottRows = await fetchAllVietlottRows();
  console.log(`[Backfill] Loaded ${allVietlottRows.length} total real Vietlott draws.`);

  for (const shard of targets) {
    await buildShard(shard, allVietlottRows);
  }

  writeManifest(shardDefs);
}

main().catch((err) => {
  console.error('[Backfill 2010] Error:', err);
  process.exit(1);
});
