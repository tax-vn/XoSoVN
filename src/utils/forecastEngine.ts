import {
  BacktestSummary,
  DrawResult,
  ForecastPick,
  ForecastStrategy,
  VietlottPrizes,
  XsktPrizes,
} from '../types/lottery';
import { extractLoto2Digits } from '../services/lotteryFeed/lotteryFeedService';

// ============================================================================
// ĐỘNG CƠ PHÂN TÍCH & DỰ BÁO SỐ THEO DỮ LIỆU LỊCH SỬ (DATA-DRIVEN FORECAST)
// 100% tính toán từ dữ liệu lịch sử — tuyệt đối không random vô căn cứ.
// ============================================================================

export const FORECAST_DISCLAIMER =
  'Số liệu thống kê tần suất, lô gan và phân tích xác suất được tổng hợp thuần túy từ lịch sử mở thưởng để tham khảo toán học; không đảm bảo kết quả kỳ quay kế tiếp và tuyệt đối không cổ súy lô đề hay cá cược trái phép.';

function normalizeScores(raw: Record<string, number>): Record<string, number> {
  const vals = Object.values(raw);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = Number((((v - min) / span) * 100).toFixed(1));
  }
  return out;
}

interface NumberFeatureScores {
  num: string;
  ewf: number; // Exponentially Weighted Frequency (0-100)
  cycle: number; // Cycle & Mean-Reversion / Gan Score (0-100)
  markov: number; // Markov Transition / Co-occurrence Score (0-100)
  composite: number;
  currentGap: number;
  avgCycle: number;
}

/**
 * Tính 3 trục điểm xác suất thống kê cho tập số (00-99 cho XSKT, hoặc 01-45 / 01-55 cho Vietlott)
 */
function scoreDomainNumbers(
  drawsAsc: DrawResult[],
  universe: string[],
  extractFn: (draw: DrawResult) => string[],
  strategy: ForecastStrategy
): NumberFeatureScores[] {
  const n = drawsAsc.length;
  const ewfRaw: Record<string, number> = {};
  const cycleRaw: Record<string, number> = {};
  const markovRaw: Record<string, number> = {};
  const gapMap: Record<string, number> = {};
  const avgCycleMap: Record<string, number> = {};

  universe.forEach((k) => {
    ewfRaw[k] = 0;
    cycleRaw[k] = 0;
    markovRaw[k] = 0;
  });

  const drawSets = drawsAsc.map((d) => Array.from(new Set(extractFn(d))));

  // 1. Exponentially Weighted Frequency (decay lambda = 0.045 ưu tiên kỳ gần nhất)
  const lambda = 0.045;
  drawSets.forEach((nums, idx) => {
    const age = n - 1 - idx;
    const weight = Math.exp(-lambda * age);
    for (const num of nums) {
      if (ewfRaw[num] !== undefined) {
        ewfRaw[num] += weight;
      }
    }
  });

  // 2. Cycle & Mean-Reversion (Gan Score)
  const occurrences: Record<string, number[]> = {};
  universe.forEach((k) => (occurrences[k] = []));
  drawSets.forEach((nums, idx) => {
    for (const num of nums) {
      if (occurrences[num]) occurrences[num].push(idx);
    }
  });

  universe.forEach((num) => {
    const idxs = occurrences[num];
    if (idxs.length === 0) {
      gapMap[num] = n;
      avgCycleMap[num] = n;
      cycleRaw[num] = 0.25;
      return;
    }
    const currentGap = n - 1 - idxs[idxs.length - 1];
    let sumGap = idxs[0];
    for (let i = 1; i < idxs.length; i++) {
      sumGap += idxs[i] - idxs[i - 1];
    }
    const avgCycle = sumGap / idxs.length;
    gapMap[num] = currentGap;
    avgCycleMap[num] = Number(avgCycle.toFixed(1));

    // Điểm hồi quy trung bình đạt đỉnh khi currentGap tiến sát hoặc vượt nhẹ (1.0x - 1.35x) chu kỳ trung bình
    const ratio = avgCycle > 0 ? currentGap / avgCycle : 0;
    const gaussianPeak = Math.exp(-Math.pow(ratio - 1.12, 2) / 0.45);
    cycleRaw[num] = gaussianPeak;
  });

  // 3. Markov Transition / Co-occurrence Matrix (tối ưu Int32Array O(1) để chạy mượt trên >20.000 kỳ từ 2010)
  const uSize = universe.length;
  const idxOf = new Map<string, number>();
  for (let i = 0; i < uSize; i++) idxOf.set(universe[i], i);

  const drawIdxSets: number[][] = drawSets.map((nums) => {
    const arr: number[] = [];
    for (const num of nums) {
      const idx = idxOf.get(num);
      if (idx !== undefined) arr.push(idx);
    }
    return arr;
  });

  const transMatrix = new Int32Array(uSize * uSize);
  const outTotals = new Int32Array(uSize);
  for (let t = 0; t < drawIdxSets.length - 1; t++) {
    const prev = drawIdxSets[t];
    const next = drawIdxSets[t + 1];
    const nextLen = next.length;
    for (let i = 0; i < prev.length; i++) {
      const aIdx = prev[i];
      const rowOffset = aIdx * uSize;
      outTotals[aIdx] += nextLen;
      for (let j = 0; j < nextLen; j++) {
        transMatrix[rowOffset + next[j]] += 1;
      }
    }
  }

  const latestIdx = drawIdxSets[drawIdxSets.length - 1] || [];
  for (let i = 0; i < latestIdx.length; i++) {
    const aIdx = latestIdx[i];
    const totalOut = outTotals[aIdx];
    if (totalOut <= 0) continue;
    const rowOffset = aIdx * uSize;
    for (let bIdx = 0; bIdx < uSize; bIdx++) {
      const cnt = transMatrix[rowOffset + bIdx];
      if (cnt > 0) {
        markovRaw[universe[bIdx]] += cnt / totalOut;
      }
    }
  }

  const ewfNorm = normalizeScores(ewfRaw);
  const cycleNorm = normalizeScores(cycleRaw);
  const markovNorm = normalizeScores(markovRaw);

  const weights =
    strategy === 'FREQUENCY'
      ? { ewf: 0.72, cycle: 0.14, markov: 0.14 }
      : strategy === 'CYCLE_GAN'
      ? { ewf: 0.18, cycle: 0.68, markov: 0.14 }
      : strategy === 'MARKOV'
      ? { ewf: 0.18, cycle: 0.14, markov: 0.68 }
      : { ewf: 0.38, cycle: 0.34, markov: 0.28 };

  return universe
    .map((num) => {
      const composite = Number(
        (
          ewfNorm[num] * weights.ewf +
          cycleNorm[num] * weights.cycle +
          markovNorm[num] * weights.markov
        ).toFixed(1)
      );
      return {
        num,
        ewf: ewfNorm[num],
        cycle: cycleNorm[num],
        markov: markovNorm[num],
        composite,
        currentGap: gapMap[num],
        avgCycle: avgCycleMap[num],
      };
    })
    .sort((a, b) => b.composite - a.composite);
}

// ============================================================================
// 1. DỰ BÁO XSKT (LÔ TÔ 2 SỐ & GỢI Ý ĐUÔI VÉ SỐ)
// ============================================================================

export function generateXsktForecast(
  drawsDesc: DrawResult[],
  strategy: ForecastStrategy
): ForecastPick[] {
  if (drawsDesc.length < 5) return [];
  const drawsAsc = [...drawsDesc].reverse();
  const universe = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));

  const scored = scoreDomainNumbers(
    drawsAsc,
    universe,
    (d) => extractLoto2Digits(d.prizes_json as XsktPrizes),
    strategy
  );

  // Trả về 6 cặp số tiềm năng nhất kèm phân rã lý do chọn
  return scored.slice(0, 6).map((item, idx) => {
    const reasons: string[] = [];
    if (item.ewf >= 68) reasons.push('Tần suất ngắn hạn vượt trội');
    if (item.cycle >= 68)
      reasons.push(`Nhịp nghỉ ${item.currentGap} kỳ sát chu kỳ TB (${item.avgCycle} kỳ)`);
    if (item.markov >= 65) reasons.push('Tương quan chuyển tiếp cao từ kỳ trước');
    if (reasons.length === 0) reasons.push('Cân bằng ổn định trên cả 3 chỉ số thống kê');

    return {
      id: `xskt-pick-${idx}-${item.num}`,
      numbers: [item.num],
      compositeScore: item.composite,
      breakdown: {
        frequencyScore: item.ewf,
        cycleScore: item.cycle,
        correlationScore: item.markov,
      },
      rationale: reasons.join(' · '),
    };
  });
}

// ============================================================================
// 2. DỰ BÁO VIETLOTT (MEGA 6/45 & POWER 6/55) — MONTE CARLO 10.000 TỔ HỢP
// ============================================================================

function deterministicRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateVietlottForecast(
  drawsDesc: DrawResult[],
  maxBall: 45 | 55,
  strategy: ForecastStrategy
): {
  picks: ForecastPick[];
  simulationStats: {
    totalGenerated: number;
    passedBalancedFilter: number;
    sumRangeLabel: string;
  };
} {
  if (drawsDesc.length < 5) {
    return {
      picks: [],
      simulationStats: { totalGenerated: 0, passedBalancedFilter: 0, sumRangeLabel: '--' },
    };
  }

  const drawsAsc = [...drawsDesc].reverse();
  const universe = Array.from({ length: maxBall }, (_, i) => String(i + 1).padStart(2, '0'));

  const scored = scoreDomainNumbers(
    drawsAsc,
    universe,
    (d) => (d.prizes_json as VietlottPrizes).numbers || [],
    strategy
  );

  const scoreMap = new Map<string, NumberFeatureScores>();
  scored.forEach((s) => scoreMap.set(s.num, s));

  // Tính dải tổng 6 số phổ biến từ lịch sử (Mean ± 1.15 StdDev)
  const historicalSums = drawsAsc.map((d) =>
    ((d.prizes_json as VietlottPrizes).numbers || []).reduce((acc, b) => acc + parseInt(b, 10), 0)
  );
  const meanSum = historicalSums.reduce((a, b) => a + b, 0) / historicalSums.length;
  const variance =
    historicalSums.reduce((acc, s) => acc + Math.pow(s - meanSum, 2), 0) / historicalSums.length;
  const stdSum = Math.sqrt(variance) || 22;
  const minSum = Math.round(meanSum - 1.05 * stdSum);
  const maxSum = Math.round(meanSum + 1.05 * stdSum);

  // Tính ma trận đồng xuất hiện (co-occurrence) giữa 2 bóng trong cùng 1 kỳ
  const pairWeight: Record<string, number> = {};
  drawsAsc.forEach((d) => {
    const nums = [...((d.prizes_json as VietlottPrizes).numbers || [])].sort();
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        const key = `${nums[i]}-${nums[j]}`;
        pairWeight[key] = (pairWeight[key] || 0) + 1;
      }
    }
  });

  // Phân phối xác suất có trọng số để chạy Monte Carlo 10.000 tổ hợp
  const weights = universe.map((num) => Math.max(8, (scoreMap.get(num)?.composite || 10) + 15));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const cdf: number[] = [];
  let running = 0;
  for (const w of weights) {
    running += w / totalWeight;
    cdf.push(running);
  }

  const seed =
    drawsDesc.length * 1009 +
    maxBall * 97 +
    strategy.charCodeAt(0) * 31 +
    parseInt(drawsDesc[0]?.draw_period.replace(/\D/g, '') || '1', 10);
  const rng = deterministicRng(seed);

  const TOTAL_SIMS = 10_000;
  let passedCount = 0;
  const candidateMap = new Map<
    string,
    {
      balls: string[];
      totalScore: number;
      freqAvg: number;
      cycleAvg: number;
      corrAvg: number;
      balanceScore: number;
      evenCount: number;
      sum: number;
    }
  >();

  for (let sim = 0; sim < TOTAL_SIMS; sim++) {
    const chosen = new Set<string>();
    while (chosen.size < 6) {
      const r = rng();
      let idx = 0;
      while (idx < cdf.length - 1 && cdf[idx] < r) idx++;
      chosen.add(universe[idx]);
    }
    const balls = Array.from(chosen).sort();
    const nums = balls.map((b) => parseInt(b, 10));

    // Bộ lọc cân bằng phân phối chuẩn thực tế:
    // 1. Tỷ lệ Chẵn/Lẻ thuộc {2-4, 3-3, 4-2}
    const evenCount = nums.filter((v) => v % 2 === 0).length;
    if (evenCount < 2 || evenCount > 4) continue;

    // 2. Tổng 6 số nằm trong dải phổ biến [minSum, maxSum]
    const sum = nums.reduce((a, b) => a + b, 0);
    if (sum < minSum || sum > maxSum) continue;

    // 3. Không có quá 3 số liên tiếp (tránh chuỗi 4 số nối tiếp)
    let maxConsec = 1;
    let curConsec = 1;
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === nums[i - 1] + 1) {
        curConsec += 1;
        if (curConsec > maxConsec) maxConsec = curConsec;
      } else {
        curConsec = 1;
      }
    }
    if (maxConsec > 3) continue;

    passedCount += 1;
    const key = balls.join('-');
    if (candidateMap.has(key)) continue;

    let freqSum = 0;
    let cycleSum = 0;
    let markovSum = 0;
    for (const b of balls) {
      const sc = scoreMap.get(b)!;
      freqSum += sc.ewf;
      cycleSum += sc.cycle;
      markovSum += sc.markov;
    }

    let coScore = 0;
    for (let i = 0; i < 6; i++) {
      for (let j = i + 1; j < 6; j++) {
        coScore += pairWeight[`${balls[i]}-${balls[j]}`] || 0;
      }
    }

    const freqAvg = Number((freqSum / 6).toFixed(1));
    const cycleAvg = Number((cycleSum / 6).toFixed(1));
    const corrAvg = Number(Math.min(100, markovSum / 6 + coScore * 1.4).toFixed(1));
    const distFromMean = Math.abs(sum - meanSum) / (stdSum || 1);
    const balanceScore = Number(
      Math.max(55, 100 - distFromMean * 22 - (evenCount === 3 ? 0 : 7)).toFixed(1)
    );
    const totalScore = Number(
      (freqAvg * 0.3 + cycleAvg * 0.25 + corrAvg * 0.25 + balanceScore * 0.2).toFixed(1)
    );

    candidateMap.set(key, {
      balls,
      totalScore,
      freqAvg,
      cycleAvg,
      corrAvg,
      balanceScore,
      evenCount,
      sum,
    });
  }

  // Chọn 4 bộ số điểm cao nhất nhưng vẫn đảm bảo độ đa dạng (trùng nhau tối đa 3 bóng)
  const sortedCandidates = Array.from(candidateMap.values()).sort(
    (a, b) => b.totalScore - a.totalScore
  );
  const selected: typeof sortedCandidates = [];
  for (const cand of sortedCandidates) {
    const tooClose = selected.some(
      (prev) => prev.balls.filter((b) => cand.balls.includes(b)).length > 3
    );
    if (!tooClose) {
      selected.push(cand);
      if (selected.length >= 4) break;
    }
  }

  const picks: ForecastPick[] = selected.map((c, idx) => ({
    id: `vl-pick-${maxBall}-${idx}`,
    numbers: c.balls,
    compositeScore: c.totalScore,
    breakdown: {
      frequencyScore: c.freqAvg,
      cycleScore: c.cycleAvg,
      correlationScore: c.corrAvg,
      balanceScore: c.balanceScore,
    },
    rationale: `Phân bố ${c.evenCount} Chẵn / ${6 - c.evenCount} Lẻ · Tổng 6 số = ${c.sum} (trong dải chuẩn ${minSum}–${maxSum})`,
  }));

  return {
    picks,
    simulationStats: {
      totalGenerated: TOTAL_SIMS,
      passedBalancedFilter: passedCount,
      sumRangeLabel: `${minSum} – ${maxSum}`,
    },
  };
}

// ============================================================================
// 3. KIỂM THỬ QUÁ KHỨ (BACKTEST 30 KỲ GẦN NHẤT)
// ============================================================================

export function runHistoricalBacktest(
  drawsDesc: DrawResult[],
  mode: 'XSKT' | 'MEGA_645' | 'POWER_655',
  strategy: ForecastStrategy,
  testPeriods = 30
): BacktestSummary {
  const drawsAsc = [...drawsDesc].reverse();
  const minWarmup = 15;
  const availableTests = Math.min(testPeriods, Math.max(0, drawsAsc.length - minWarmup));
  const details: BacktestSummary['details'] = [];

  const universe =
    mode === 'XSKT'
      ? Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'))
      : Array.from({ length: mode === 'MEGA_645' ? 45 : 55 }, (_, i) => String(i + 1).padStart(2, '0'));

  const extractFn =
    mode === 'XSKT'
      ? (d: DrawResult) => extractLoto2Digits(d.prizes_json as XsktPrizes)
      : (d: DrawResult) => (d.prizes_json as VietlottPrizes).numbers || [];

  const topK = mode === 'XSKT' ? 5 : 6;
  let hitCount = 0;
  let totalMatches = 0;

  const MAX_BACKTEST_WINDOW = 600;
  for (let i = drawsAsc.length - availableTests; i < drawsAsc.length; i++) {
    const trainStart = Math.max(0, i - MAX_BACKTEST_WINDOW);
    const trainSlice = drawsAsc.slice(trainStart, i);
    const targetDraw = drawsAsc[i];
    const scored = scoreDomainNumbers(trainSlice, universe, extractFn, strategy);
    const predicted = scored.slice(0, topK).map((s) => s.num);
    const actualSet = new Set(extractFn(targetDraw));
    const actualHits = predicted.filter((p) => actualSet.has(p));

    if (actualHits.length > 0) hitCount += 1;
    totalMatches += actualHits.length;

    details.push({
      drawDate: targetDraw.draw_date,
      predicted,
      actualHits,
      matchedCount: actualHits.length,
    });
  }

  return {
    periodsTested: availableTests,
    strategy,
    hitCount,
    hitRatePercent: availableTests > 0 ? Number(((hitCount / availableTests) * 100).toFixed(1)) : 0,
    avgMatchesPerPeriod:
      availableTests > 0 ? Number((totalMatches / availableTests).toFixed(2)) : 0,
    details: details.reverse(),
  };
}
