import { WEEKDAY_SHORT } from '../../constants/lotterySchedule';
import { DrawResult, VietlottPrizes, XsktPrizes } from '../../types/lottery';
import { extractLoto2Digits } from '../lotteryFeed/lotteryFeedService';

export interface LotoFrequencyItem {
  number: string; // "00" - "99"
  count: number;
  percentage: number;
}

export interface LoGanItem {
  number: string;
  currentGap: number;
  maxGap: number;
  lastSeenDate: string;
  isNearMax: boolean;
}

export interface XsktAnalyticsReport {
  periodsAnalyzed: number;
  frequencies: LotoFrequencyItem[];
  topHot: LotoFrequencyItem[];
  topCold: LotoFrequencyItem[];
  loGanList: LoGanItem[];
  headDistribution: { digit: string; count: number }[];
  tailDistribution: { digit: string; count: number }[];
  specialSumDistribution: { sum: string; count: number }[];
  evenOddSplit: { label: string; count: number; percent: number }[];
  weekdayFrequency: { weekday: string; avgDistinct: number; topNumber: string; draws: number }[];
}

export interface VietlottAnalyticsReport {
  periodsAnalyzed: number;
  maxBall: number;
  ballFrequencies: { ball: string; count: number; lastGap: number }[];
  topHotBalls: { ball: string; count: number }[];
  topColdBalls: { ball: string; count: number }[];
  coOccurrencePairs: { pair: string; count: number }[];
  coOccurrenceTriplets: { triplet: string; count: number }[];
  evenOddPatterns: { pattern: string; count: number; percent: number }[];
  highLowPatterns: { pattern: string; count: number; percent: number }[];
  sumTrend: { period: string; date: string; sum: number }[];
}

export function computeXsktAnalytics(drawsDesc: DrawResult[]): XsktAnalyticsReport {
  const n = drawsDesc.length;
  const counts: Record<string, number> = {};
  for (let i = 0; i < 100; i++) counts[String(i).padStart(2, '0')] = 0;

  const headCounts = Array(10).fill(0);
  const tailCounts = Array(10).fill(0);
  const specialSumCounts = Array(10).fill(0);
  let evenCount = 0;
  let oddCount = 0;

  // Chuẩn bị theo chiều thời gian tăng dần để tính Gan cực đại chính xác
  const drawsAsc = [...drawsDesc].reverse();
  const seenIndexHistory: Record<string, number[]> = {};
  const lastSeenDateMap: Record<string, string> = {};
  for (let i = 0; i < 100; i++) seenIndexHistory[String(i).padStart(2, '0')] = [];

  // Thống kê theo Thứ trong tuần
  const weekdayMap: Record<number, { draws: number; numCounts: Record<string, number> }> = {};
  for (let wd = 0; wd <= 6; wd++) weekdayMap[wd] = { draws: 0, numCounts: {} };

  drawsAsc.forEach((draw, idx) => {
    const prizes = draw.prizes_json as XsktPrizes;
    const lotos = extractLoto2Digits(prizes);
    const uniqueInDraw = new Set<string>(lotos);
    const wd = new Date(`${draw.draw_date}T12:00:00+07:00`).getDay();
    weekdayMap[wd].draws += 1;

    for (const num of lotos) {
      counts[num] = (counts[num] || 0) + 1;
      headCounts[Number(num[0])] += 1;
      tailCounts[Number(num[1])] += 1;
      if (Number(num) % 2 === 0) evenCount += 1;
      else oddCount += 1;
      weekdayMap[wd].numCounts[num] = (weekdayMap[wd].numCounts[num] || 0) + 1;
    }

    uniqueInDraw.forEach((num) => {
      seenIndexHistory[num].push(idx);
      lastSeenDateMap[num] = draw.draw_date;
    });

    // Tổng 2 số cuối Giải Đặc Biệt (mod 10)
    const db = prizes.db?.[0];
    if (db && db.length >= 2) {
      const last2 = db.slice(-2);
      const sumMod = (Number(last2[0]) + Number(last2[1])) % 10;
      specialSumCounts[sumMod] += 1;
    }
  });

  const totalLotoHits = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  const frequencies: LotoFrequencyItem[] = Array.from({ length: 100 }, (_, i) => {
    const num = String(i).padStart(2, '0');
    return {
      number: num,
      count: counts[num],
      percentage: Number(((counts[num] / totalLotoHits) * 100).toFixed(2)),
    };
  });

  const sortedByCount = [...frequencies].sort((a, b) => b.count - a.count || a.number.localeCompare(b.number));
  const topHot = sortedByCount.slice(0, 10);
  const topCold = [...sortedByCount].reverse().slice(0, 10);

  // Tính Lô Gan (số kỳ chưa về hiện tại & gan cực đại trong biên độ)
  const loGanList: LoGanItem[] = Array.from({ length: 100 }, (_, i) => {
    const num = String(i).padStart(2, '0');
    const indices = seenIndexHistory[num];
    let currentGap = n;
    let maxGap = n;
    if (indices.length > 0) {
      currentGap = n - 1 - indices[indices.length - 1];
      maxGap = indices[0];
      for (let k = 1; k < indices.length; k++) {
        const gap = indices[k] - indices[k - 1] - 1;
        if (gap > maxGap) maxGap = gap;
      }
      if (currentGap > maxGap) maxGap = currentGap;
    }
    const isNearMax = maxGap >= 4 && currentGap >= Math.max(4, Math.floor(maxGap * 0.8));
    return {
      number: num,
      currentGap,
      maxGap,
      lastSeenDate: lastSeenDateMap[num] || 'Chưa về trong biên độ',
      isNearMax,
    };
  })
    .sort((a, b) => b.currentGap - a.currentGap || b.maxGap - a.maxGap)
    .slice(0, 20);

  const totalEO = evenCount + oddCount || 1;
  const weekdayFrequency = [1, 2, 3, 4, 5, 6, 0].map((wd) => {
    const info = weekdayMap[wd];
    const entries = Object.entries(info.numCounts).sort((a, b) => b[1] - a[1]);
    return {
      weekday: WEEKDAY_SHORT[wd],
      avgDistinct: info.draws > 0 ? Number((Object.keys(info.numCounts).length / Math.max(1, info.draws)).toFixed(1)) : 0,
      topNumber: entries[0]?.[0] || '--',
      draws: info.draws,
    };
  });

  return {
    periodsAnalyzed: n,
    frequencies,
    topHot,
    topCold,
    loGanList,
    headDistribution: headCounts.map((count, i) => ({ digit: `Đầu ${i}`, count })),
    tailDistribution: tailCounts.map((count, i) => ({ digit: `Đuôi ${i}`, count })),
    specialSumDistribution: specialSumCounts.map((count, i) => ({ sum: `Tổng ${i}`, count })),
    evenOddSplit: [
      { label: 'Chẵn', count: evenCount, percent: Number(((evenCount / totalEO) * 100).toFixed(1)) },
      { label: 'Lẻ', count: oddCount, percent: Number(((oddCount / totalEO) * 100).toFixed(1)) },
    ],
    weekdayFrequency,
  };
}

export function computeVietlottAnalytics(
  drawsDesc: DrawResult[],
  maxBall: number
): VietlottAnalyticsReport {
  const drawsAsc = [...drawsDesc].reverse();
  const n = drawsAsc.length;
  const ballCounts: Record<string, number> = {};
  const lastSeenIdx: Record<string, number> = {};
  for (let i = 1; i <= maxBall; i++) {
    const k = String(i).padStart(2, '0');
    ballCounts[k] = 0;
    lastSeenIdx[k] = -1;
  }

  const pairCounts: Record<string, number> = {};
  const tripletCounts: Record<string, number> = {};
  const evenOddMap: Record<string, number> = {};
  const highLowMap: Record<string, number> = {};
  const midPoint = Math.floor(maxBall / 2);

  const sumTrend: { period: string; date: string; sum: number }[] = [];

  drawsAsc.forEach((draw, idx) => {
    const prizes = draw.prizes_json as VietlottPrizes;
    const nums = [...(prizes.numbers || [])].sort();
    let even = 0;
    let high = 0;
    let totalSum = 0;

    for (const b of nums) {
      ballCounts[b] = (ballCounts[b] || 0) + 1;
      lastSeenIdx[b] = idx;
      const val = parseInt(b, 10);
      if (val % 2 === 0) even += 1;
      if (val > midPoint) high += 1;
      totalSum += val;
    }

    const odd = nums.length - even;
    const low = nums.length - high;
    const eoKey = `${even} Chẵn - ${odd} Lẻ`;
    const hlKey = `${high} Cao - ${low} Thấp`;
    evenOddMap[eoKey] = (evenOddMap[eoKey] || 0) + 1;
    highLowMap[hlKey] = (highLowMap[hlKey] || 0) + 1;

    sumTrend.push({
      period: draw.draw_period,
      date: draw.draw_date.slice(5),
      sum: totalSum,
    });

    // Tính cặp số đi chung (cho Mega/Power dùng toàn bộ 6 bóng; Keno lấy top 10 bóng đầu để tối ưu tốc độ)
    const sampleForComb = nums.length > 10 ? nums.slice(0, 10) : nums;
    for (let i = 0; i < sampleForComb.length; i++) {
      for (let j = i + 1; j < sampleForComb.length; j++) {
        const pairKey = `${sampleForComb[i]} - ${sampleForComb[j]}`;
        pairCounts[pairKey] = (pairCounts[pairKey] || 0) + 1;

        for (let k = j + 1; k < sampleForComb.length; k++) {
          const triKey = `${sampleForComb[i]} - ${sampleForComb[j]} - ${sampleForComb[k]}`;
          tripletCounts[triKey] = (tripletCounts[triKey] || 0) + 1;
        }
      }
    }
  });

  const ballFrequencies = Array.from({ length: maxBall }, (_, i) => {
    const ball = String(i + 1).padStart(2, '0');
    return {
      ball,
      count: ballCounts[ball],
      lastGap: lastSeenIdx[ball] === -1 ? n : n - 1 - lastSeenIdx[ball],
    };
  });

  const sorted = [...ballFrequencies].sort((a, b) => b.count - a.count || a.ball.localeCompare(b.ball));

  const coOccurrencePairs = Object.entries(pairCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([pair, count]) => ({ pair, count }));

  const coOccurrenceTriplets = Object.entries(tripletCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([triplet, count]) => ({ triplet, count }));

  const denom = Math.max(1, n);
  const evenOddPatterns = Object.entries(evenOddMap)
    .sort((a, b) => b[1] - a[1])
    .map(([pattern, count]) => ({ pattern, count, percent: Number(((count / denom) * 100).toFixed(1)) }));

  const highLowPatterns = Object.entries(highLowMap)
    .sort((a, b) => b[1] - a[1])
    .map(([pattern, count]) => ({ pattern, count, percent: Number(((count / denom) * 100).toFixed(1)) }));

  return {
    periodsAnalyzed: n,
    maxBall,
    ballFrequencies,
    topHotBalls: sorted.slice(0, 10).map(({ ball, count }) => ({ ball, count })),
    topColdBalls: [...sorted].reverse().slice(0, 10).map(({ ball, count }) => ({ ball, count })),
    coOccurrencePairs,
    coOccurrenceTriplets,
    evenOddPatterns,
    highLowPatterns,
    sumTrend: sumTrend.slice(-24),
  };
}
