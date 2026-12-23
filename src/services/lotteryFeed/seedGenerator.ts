import {
  formatDateISO,
  getStationsByWeekday,
  getVietnamNow,
} from '../../constants/lotterySchedule';
import {
  DrawResult,
  VietlottPrizes,
  XsktPrizes,
} from '../../types/lottery';

// Mulberry32 deterministic PRNG để dữ liệu 65+ kỳ ổn định và tái lập chính xác
function createRng(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function padDigits(n: number, len: number): string {
  return String(n).padStart(len, '0');
}

function randomDigits(rng: () => number, len: number): string {
  const max = Math.pow(10, len);
  return padDigits(Math.floor(rng() * max), len);
}

function pickUniqueBalls(rng: () => number, count: number, maxNum: number): string[] {
  const set = new Set<number>();
  while (set.size < count) {
    set.add(Math.floor(rng() * maxNum) + 1);
  }
  return Array.from(set)
    .sort((a, b) => a - b)
    .map((n) => padDigits(n, 2));
}

function generateMnMtPrizes(rng: () => number): XsktPrizes {
  return {
    g8: [randomDigits(rng, 2)],
    g7: [randomDigits(rng, 3)],
    g6: [randomDigits(rng, 4), randomDigits(rng, 4), randomDigits(rng, 4)],
    g5: [randomDigits(rng, 4)],
    g4: Array.from({ length: 7 }, () => randomDigits(rng, 5)),
    g3: [randomDigits(rng, 5), randomDigits(rng, 5)],
    g2: [randomDigits(rng, 5)],
    g1: [randomDigits(rng, 5)],
    db: [randomDigits(rng, 6)],
  };
}

function generateMbPrizes(rng: () => number): XsktPrizes {
  const letters = ['A', 'B', 'C', 'D', 'E', 'G', 'H', 'K', 'M', 'P'];
  const prefix = letters[Math.floor(rng() * letters.length)];
  const symbolBase = Math.floor(rng() * 14) + 1;
  const symbols = [
    `${symbolBase}${prefix}1`,
    `${symbolBase + 2}${prefix}4`,
    `${symbolBase + 5}${prefix}8`,
    `${symbolBase + 7}${prefix}9`,
    `${symbolBase + 9}${prefix}2`,
    `${symbolBase + 11}${prefix}6`,
  ];

  return {
    db: [randomDigits(rng, 5)],
    g1: [randomDigits(rng, 5)],
    g2: [randomDigits(rng, 5), randomDigits(rng, 5)],
    g3: Array.from({ length: 6 }, () => randomDigits(rng, 5)),
    g4: Array.from({ length: 4 }, () => randomDigits(rng, 4)),
    g5: Array.from({ length: 6 }, () => randomDigits(rng, 4)),
    g6: Array.from({ length: 3 }, () => randomDigits(rng, 3)),
    g7: Array.from({ length: 4 }, () => randomDigits(rng, 2)),
    symbols,
  };
}

export function generateSeedDrawResults(): DrawResult[] {
  const rng = createRng(20261223);
  const results: DrawResult[] = [];
  const vnNow = getVietnamNow();

  // Sinh 65 ngày liên tiếp cho XSKT 3 miền (từ hôm qua lùi về 65 ngày, cộng thêm hôm nay)
  const totalDays = 65;

  let megaPeriod = 1280;
  let powerPeriod = 1140;
  let max3dPeriod = 840;
  let max3dProPeriod = 510;

  let megaJackpot = 18_500_000_000;
  let powerJackpot1 = 42_000_000_000;
  let powerJackpot2 = 3_450_000_000;

  // Đi từ quá khứ -> hiện tại để Jackpot tích lũy tự nhiên
  for (let offset = totalDays; offset >= 0; offset--) {
    const d = new Date(vnNow.getTime() - offset * 86_400_000);
    const iso = formatDateISO(d);
    const weekday = d.getDay();

    // 1. XSKT Miền Nam (3 hoặc 4 đài theo đúng Thứ trong tuần)
    const mnStations = getStationsByWeekday('MN', weekday);
    for (const st of mnStations) {
      results.push({
        id: `res-mn-${st.code}-${iso}`,
        station_code: st.code,
        station_name: st.name,
        region: 'MN',
        game_type: 'XSKT_MN',
        draw_date: iso,
        draw_period: iso,
        status: 'COMPLETED',
        prizes_json: generateMnMtPrizes(rng),
        published_at: `${iso}T16:35:00+07:00`,
      });
    }

    // 2. XSKT Miền Trung (2 hoặc 3 đài theo đúng Thứ)
    const mtStations = getStationsByWeekday('MT', weekday);
    for (const st of mtStations) {
      results.push({
        id: `res-mt-${st.code}-${iso}`,
        station_code: st.code,
        station_name: st.name,
        region: 'MT',
        game_type: 'XSKT_MT',
        draw_date: iso,
        draw_period: iso,
        status: 'COMPLETED',
        prizes_json: generateMnMtPrizes(rng),
        published_at: `${iso}T17:35:00+07:00`,
      });
    }

    // 3. XSKT Miền Bắc (1 đài luân phiên theo Thứ)
    const mbStations = getStationsByWeekday('MB', weekday);
    for (const st of mbStations) {
      results.push({
        id: `res-mb-${st.code}-${iso}`,
        station_code: st.code,
        station_name: st.name,
        region: 'MB',
        game_type: 'XSKT_MB',
        draw_date: iso,
        draw_period: iso,
        status: 'COMPLETED',
        prizes_json: generateMbPrizes(rng),
        published_at: `${iso}T18:32:00+07:00`,
      });
    }
  }

  // 4. Vietlott Mega 6/45 (65 kỳ lịch sử đúng lịch T4, T6, CN)
  const megaDates: string[] = [];
  for (let offset = 165; offset >= 0 && megaDates.length < 65; offset--) {
    const d = new Date(vnNow.getTime() - offset * 86_400_000);
    if ([0, 3, 5].includes(d.getDay())) {
      megaDates.push(formatDateISO(d));
    }
  }
  for (const iso of megaDates) {
    megaPeriod += 1;
    megaJackpot += Math.floor(rng() * 3_500_000_000) + 1_800_000_000;
    if (megaJackpot > 88_000_000_000) megaJackpot = 12_000_000_000;
    const nums = pickUniqueBalls(rng, 6, 45);
    const prizes: VietlottPrizes = { numbers: nums };
    results.push({
      id: `res-mega-${megaPeriod}`,
      station_code: 'MEGA645',
      station_name: 'Mega 6/45',
      region: 'VIETLOTT',
      game_type: 'MEGA_645',
      draw_date: iso,
      draw_period: `#${padDigits(megaPeriod, 5)}`,
      status: 'COMPLETED',
      prizes_json: prizes,
      jackpot1: megaJackpot,
      published_at: `${iso}T18:20:00+07:00`,
    });
  }

  // 5. Vietlott Power 6/55 (65 kỳ lịch sử đúng lịch T3, T5, T7)
  const powerDates: string[] = [];
  for (let offset = 165; offset >= 0 && powerDates.length < 65; offset--) {
    const d = new Date(vnNow.getTime() - offset * 86_400_000);
    if ([2, 4, 6].includes(d.getDay())) {
      powerDates.push(formatDateISO(d));
    }
  }
  for (const iso of powerDates) {
    powerPeriod += 1;
    powerJackpot1 += Math.floor(rng() * 5_500_000_000) + 2_600_000_000;
    powerJackpot2 += Math.floor(rng() * 650_000_000) + 320_000_000;
    if (powerJackpot1 > 168_000_000_000) powerJackpot1 = 30_000_000_000;
    if (powerJackpot2 > 14_000_000_000) powerJackpot2 = 3_000_000_000;

    const allSeven = pickUniqueBalls(rng, 7, 55);
    const specialIdx = Math.floor(rng() * allSeven.length);
    const specialBall = allSeven[specialIdx];
    const mainBalls = allSeven.filter((_, i) => i !== specialIdx);
    const prizes: VietlottPrizes = { numbers: mainBalls, specialBall };
    results.push({
      id: `res-power-${powerPeriod}`,
      station_code: 'POWER655',
      station_name: 'Power 6/55',
      region: 'VIETLOTT',
      game_type: 'POWER_655',
      draw_date: iso,
      draw_period: `#${padDigits(powerPeriod, 5)}`,
      status: 'COMPLETED',
      prizes_json: prizes,
      jackpot1: powerJackpot1,
      jackpot2: powerJackpot2,
      published_at: `${iso}T18:20:00+07:00`,
    });
  }

  // 6. Vietlott Max 3D / 3D+ (30 kỳ gần nhất) & Max 3D Pro (30 kỳ gần nhất)
  for (let offset = 75; offset >= 0; offset--) {
    const d = new Date(vnNow.getTime() - offset * 86_400_000);
    const iso = formatDateISO(d);
    const wd = d.getDay();
    if ([1, 3, 5].includes(wd)) {
      max3dPeriod += 1;
      results.push({
        id: `res-max3d-${max3dPeriod}`,
        station_code: 'MAX3D',
        station_name: 'Max 3D / 3D+',
        region: 'VIETLOTT',
        game_type: 'MAX_3D',
        draw_date: iso,
        draw_period: `#${padDigits(max3dPeriod, 5)}`,
        status: 'COMPLETED',
        prizes_json: {
          numbers: [],
          max3d: {
            db: [randomDigits(rng, 3), randomDigits(rng, 3)],
            g1: Array.from({ length: 4 }, () => randomDigits(rng, 3)),
            g2: Array.from({ length: 6 }, () => randomDigits(rng, 3)),
            g3: Array.from({ length: 8 }, () => randomDigits(rng, 3)),
          },
        },
        published_at: `${iso}T18:20:00+07:00`,
      });
    } else if ([2, 4, 6].includes(wd)) {
      max3dProPeriod += 1;
      results.push({
        id: `res-max3dpro-${max3dProPeriod}`,
        station_code: 'MAX3DPRO',
        station_name: 'Max 3D Pro',
        region: 'VIETLOTT',
        game_type: 'MAX_3D_PRO',
        draw_date: iso,
        draw_period: `#${padDigits(max3dProPeriod, 5)}`,
        status: 'COMPLETED',
        prizes_json: {
          numbers: [],
          max3d: {
            db: [randomDigits(rng, 3), randomDigits(rng, 3)],
            g1: Array.from({ length: 4 }, () => randomDigits(rng, 3)),
            g2: Array.from({ length: 6 }, () => randomDigits(rng, 3)),
            g3: Array.from({ length: 8 }, () => randomDigits(rng, 3)),
          },
        },
        published_at: `${iso}T18:20:00+07:00`,
      });
    }
  }

  // 7. Vietlott Keno (65 kỳ gần nhất, mỗi 8 phút)
  const todayIso = formatDateISO(vnNow);
  let kenoPeriod = 294500;
  for (let i = 65; i >= 1; i--) {
    kenoPeriod += 1;
    const drawBalls = pickUniqueBalls(rng, 20, 80);
    const bigCount = drawBalls.filter((b) => parseInt(b, 10) >= 41).length;
    const smallCount = 20 - bigCount;
    const evenCount = drawBalls.filter((b) => parseInt(b, 10) % 2 === 0).length;
    const oddCount = 20 - evenCount;

    const kenoTime = new Date(vnNow.getTime() - i * 8 * 60_000);
    const hh = String(kenoTime.getHours()).padStart(2, '0');
    const mm = String(kenoTime.getMinutes()).padStart(2, '0');

    results.push({
      id: `res-keno-${kenoPeriod}`,
      station_code: 'KENO',
      station_name: 'Keno',
      region: 'VIETLOTT',
      game_type: 'KENO',
      draw_date: formatDateISO(kenoTime) || todayIso,
      draw_period: `#${padDigits(kenoPeriod, 7)}`,
      status: 'COMPLETED',
      prizes_json: {
        numbers: drawBalls,
        kenoStats: {
          bigCount,
          smallCount,
          bigSmallLabel: bigCount >= 13 ? 'Lớn' : smallCount >= 13 ? 'Nhỏ' : 'Hòa',
          evenCount,
          oddCount,
          evenOddLabel: evenCount >= 13 ? 'Chẵn' : oddCount >= 13 ? 'Lẻ' : 'Hòa',
        },
      },
      published_at: `${formatDateISO(kenoTime)}T${hh}:${mm}:00+07:00`,
    });
  }

  return results;
}
