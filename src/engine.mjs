/**
 * CalibBench Core Engine (Zero-Dependency ES Module, Node 22+)
 *
 * Empirical prediction-market calibration & backtesting engine:
 *  - Brier Score & Brier Skill Score (BSS vs market-implied probability)
 *  - Log-Loss (cross-entropy) & Log-Loss Skill vs market
 *  - Expected Calibration Error (ECE) + 10-bucket reliability diagram
 *  - Skill vs Luck decomposition (Expected EV from edge vs Realized PnL)
 *  - Adverse-Selection Limit-Order vs Market-Order Backtester with fractional Kelly sizing
 */

const EPS = 1e-6;

export function clampProb(p) {
  if (typeof p !== "number" || !Number.isFinite(p)) {
    throw new RangeError(`Invalid probability: ${p}`);
  }
  return Math.min(1 - EPS, Math.max(EPS, p));
}

export function validateOutcome(y) {
  if (y !== 0 && y !== 1) {
    throw new RangeError(`Outcome must be 0 or 1, got ${y}`);
  }
  return y;
}

/**
 * Score a set of forecasts: [{ id, question?, modelProb, marketProb, outcome, stake? }]
 */
export function scoreForecasts(records, { bins = 10, feeRate = 0.02 } = {}) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("records must be a non-empty array");
  }
  if (!Number.isInteger(bins) || bins < 2 || bins > 50) {
    throw new RangeError("bins must be an integer between 2 and 50");
  }

  let modelBrierSum = 0;
  let marketBrierSum = 0;
  let modelLogLossSum = 0;
  let marketLogLossSum = 0;
  let expectedEdgePnl = 0;
  let realizedPnl = 0;
  let totalStaked = 0;
  let wins = 0;

  const buckets = Array.from({ length: bins }, (_, i) => ({
    binIndex: i,
    rangeStart: +(i / bins).toFixed(4),
    rangeEnd: +((i + 1) / bins).toFixed(4),
    count: 0,
    predSum: 0,
    outcomeSum: 0,
    marketSum: 0
  }));

  for (const r of records) {
    const p = clampProb(r.modelProb);
    const m = clampProb(r.marketProb);
    const y = validateOutcome(r.outcome);
    const stake = typeof r.stake === "number" && r.stake > 0 ? r.stake : 1.0;

    modelBrierSum += (p - y) ** 2;
    marketBrierSum += (m - y) ** 2;

    modelLogLossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
    marketLogLossSum += -(y * Math.log(m) + (1 - y) * Math.log(1 - m));

    // Direction: buy YES if modelProb > marketProb, else buy NO
    const buyYes = p >= m;
    const entryPrice = buyYes ? m : (1 - m);
    const modelWinProb = buyYes ? p : (1 - p);
    const actualWin = buyYes ? y === 1 : y === 0;
    if (actualWin) wins += 1;

    // Binary payout: pay entryPrice, receive 1.0 on win (minus fee on profit)
    const grossProfitIfWin = (1 - entryPrice) * (1 - feeRate);
    const evPerDollar = (modelWinProb * grossProfitIfWin - (1 - modelWinProb) * entryPrice) / entryPrice;
    const actualPerDollar = actualWin ? grossProfitIfWin / entryPrice : -1.0;

    expectedEdgePnl += stake * evPerDollar;
    realizedPnl += stake * actualPerDollar;
    totalStaked += stake;

    const idx = Math.min(bins - 1, Math.floor(p * bins));
    buckets[idx].count += 1;
    buckets[idx].predSum += p;
    buckets[idx].outcomeSum += y;
    buckets[idx].marketSum += m;
  }

  const n = records.length;
  const modelBrier = modelBrierSum / n;
  const marketBrier = marketBrierSum / n;
  const brierSkillScore = marketBrier > 0 ? 1 - modelBrier / marketBrier : 0;

  const modelLogLoss = modelLogLossSum / n;
  const marketLogLoss = marketLogLossSum / n;
  const logLossGain = marketLogLoss - modelLogLoss;

  let ece = 0;
  let mce = 0;
  const reliability = buckets.map((b) => {
    if (b.count === 0) {
      return {
        range: `${Math.round(b.rangeStart * 100)}-${Math.round(b.rangeEnd * 100)}%`,
        count: 0,
        avgPred: null,
        actualRate: null,
        avgMarket: null,
        gap: null
      };
    }
    const avgPred = b.predSum / b.count;
    const actualRate = b.outcomeSum / b.count;
    const avgMarket = b.marketSum / b.count;
    const gap = Math.abs(avgPred - actualRate);
    ece += (b.count / n) * gap;
    if (gap > mce) mce = gap;
    return {
      range: `${Math.round(b.rangeStart * 100)}-${Math.round(b.rangeEnd * 100)}%`,
      count: b.count,
      avgPred: +avgPred.toFixed(4),
      actualRate: +actualRate.toFixed(4),
      avgMarket: +avgMarket.toFixed(4),
      gap: +gap.toFixed(4)
    };
  });

  return {
    count: n,
    modelBrier: +modelBrier.toFixed(5),
    marketBrier: +marketBrier.toFixed(5),
    brierSkillScore: +brierSkillScore.toFixed(5),
    beatsMarketBrier: modelBrier < marketBrier,
    modelLogLoss: +modelLogLoss.toFixed(5),
    marketLogLoss: +marketLogLoss.toFixed(5),
    logLossGain: +logLossGain.toFixed(5),
    ece: +ece.toFixed(5),
    mce: +mce.toFixed(5),
    winRate: +(wins / n).toFixed(4),
    skillVsLuck: {
      totalStaked: +totalStaked.toFixed(2),
      expectedEdgePnl: +expectedEdgePnl.toFixed(4),
      realizedPnl: +realizedPnl.toFixed(4),
      luckComponent: +(realizedPnl - expectedEdgePnl).toFixed(4),
      feeRate
    },
    reliability
  };
}

/**
 * Fractional Kelly & Adverse-Selection Limit-vs-Market Backtester.
 *
 * Models the empirical Polymarket adverse-selection finding (r/algotrading):
 * resting limit bids save spread on entry, but fill at much higher rates when
 * the position is about to lose (adverseFillLossRate vs adverseFillWinRate).
 */
export function backtestStrategy(records, {
  initialBankroll = 1000,
  kellyFraction = 0.25,
  minEdge = 0.02,
  feeRate = 0.02,
  orderType = "market", // "market" | "limit"
  limitSpreadDiscount = 0.015,
  adverseFillWinRate = 0.50,
  adverseFillLossRate = 0.96,
  maxBetFraction = 0.10,
  orderLatencyMs = 800,
  latencySlippagePerSec = 0.004
} = {}) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("records must be a non-empty array");
  }

  let bankroll = initialBankroll;
  let peak = initialBankroll;
  let maxDrawdown = 0;
  let tradesTaken = 0;
  let tradesSkipped = 0;
  let tradesFilled = 0;
  let wins = 0;
  const equityCurve = [initialBankroll];
  const returns = [];

  // Deterministic pseudo-fill accumulator so backtests are 100% reproducible
  let winFillAcc = 0;
  let lossFillAcc = 0;

  for (const r of records) {
    const p = clampProb(r.modelProb);
    const m = clampProb(r.marketProb);
    const y = validateOutcome(r.outcome);

    const buyYes = p >= m;
    const rawPrice = buyYes ? m : (1 - m);
    const latencySlip = Math.max(0, (orderLatencyMs / 1000) * latencySlippagePerSec);
    const entryPrice = orderType === "limit"
      ? Math.max(0.01, rawPrice - limitSpreadDiscount)
      : Math.min(0.99, rawPrice + latencySlip);
    const winProb = buyYes ? p : (1 - p);
    const edge = winProb - entryPrice;

    if (edge < minEdge) {
      tradesSkipped += 1;
      continue;
    }

    tradesTaken += 1;
    const actualWin = buyYes ? y === 1 : y === 0;

    // Deterministic adverse-selection fill model for resting limit orders
    if (orderType === "limit") {
      if (actualWin) {
        winFillAcc += adverseFillWinRate;
        if (winFillAcc < 1) {
          equityCurve.push(+bankroll.toFixed(2));
          continue;
        }
        winFillAcc -= 1;
      } else {
        lossFillAcc += adverseFillLossRate;
        if (lossFillAcc < 1) {
          equityCurve.push(+bankroll.toFixed(2));
          continue;
        }
        lossFillAcc -= 1;
      }
    }

    tradesFilled += 1;
    const netOdds = ((1 - entryPrice) * (1 - feeRate)) / entryPrice;
    const fullKelly = Math.max(0, (winProb * netOdds - (1 - winProb)) / netOdds);
    const betFrac = Math.min(maxBetFraction, fullKelly * kellyFraction);
    const stake = bankroll * betFrac;

    const pnl = actualWin ? stake * netOdds : -stake;
    if (actualWin) wins += 1;

    const prev = bankroll;
    bankroll = Math.max(0, bankroll + pnl);
    if (prev > 0) returns.push(pnl / prev);
    if (bankroll > peak) peak = bankroll;
    const dd = peak > 0 ? (peak - bankroll) / peak : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    equityCurve.push(+bankroll.toFixed(2));
  }

  const meanRet = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const variance = returns.length > 1
    ? returns.reduce((a, r) => a + (r - meanRet) ** 2, 0) / (returns.length - 1)
    : 0;
  const sharpe = variance > 0 ? (meanRet / Math.sqrt(variance)) * Math.sqrt(returns.length) : 0;

  return {
    orderType,
    kellyFraction,
    initialBankroll,
    finalBankroll: +bankroll.toFixed(2),
    totalReturnPct: +(((bankroll - initialBankroll) / initialBankroll) * 100).toFixed(2),
    maxDrawdownPct: +(maxDrawdown * 100).toFixed(2),
    sharpeRatio: +sharpe.toFixed(3),
    tradesTaken,
    tradesFilled,
    tradesSkipped,
    fillRate: tradesTaken ? +(tradesFilled / tradesTaken).toFixed(4) : 0,
    winRate: tradesFilled ? +(wins / tradesFilled).toFixed(4) : 0,
    orderLatencyMs,
    equityCurve
  };
}

/**
 * Profitability x Copyability Wallet Scorer (addresses the 85k-wallet Polymarket
 * leaderboard HFT-noise gap: high PnL from sub-second arb is uncopyable).
 *
 * Input: [{ wallet, roiPct, avgHoldSec, tradesCount, brierSkillScore, maxDrawdownPct }]
 */
export function scoreCopyability(traders) {
  if (!Array.isArray(traders) || traders.length === 0) {
    throw new Error("traders must be a non-empty array");
  }
  return traders
    .map((t) => {
      const holdSec = Math.max(0, Number(t.avgHoldSec) || 0);
      // Sub-60s HFT bots have near-zero copyability; >= 3600s (1h+) approaches 1.0
      const holdFactor = Math.min(1, Math.log10(1 + holdSec) / Math.log10(3601));
      const sampleFactor = Math.min(1, Math.sqrt((Number(t.tradesCount) || 0) / 50));
      const ddPenalty = Math.max(0.1, 1 - (Number(t.maxDrawdownPct) || 0) / 100);
      const bssBoost = Math.max(0, 1 + (Number(t.brierSkillScore) || 0) * 2);
      const roi = Number(t.roiPct) || 0;
      const copyability = +(holdFactor * sampleFactor * ddPenalty).toFixed(4);
      const copyableScore = +(Math.max(0, roi) * copyability * bssBoost).toFixed(2);
      return {
        wallet: String(t.wallet),
        roiPct: roi,
        avgHoldSec: holdSec,
        copyability,
        copyableScore,
        verdict: copyability >= 0.6 && roi > 0 ? "copyable" : holdSec < 60 ? "hft_uncopyable" : "noisy"
      };
    })
    .sort((a, b) => b.copyableScore - a.copyableScore);
}

/**
 * Walk-Forward Rolling Brier Window & Calibration Drift Analyzer.
 *
 * Computes sequential rolling windows of predictions to detect:
 * 1. Rolling model Brier, market Brier, and Brier Skill Score (BSS).
 * 2. Calibration drift trend (ECE expansion or BSS decay over time).
 * 3. Regime shifts between well-calibrated and degraded forecasting regimes.
 */
export function rollingWalkForwardBrier(records, {
  windowSize = 10,
  step = 1,
  driftThreshold = 0.05
} = {}) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("records must be a non-empty array");
  }
  const n = records.length;
  if (!Number.isInteger(windowSize) || windowSize < 2 || windowSize > n) {
    throw new RangeError(`windowSize must be an integer between 2 and ${n}`);
  }
  if (!Number.isInteger(step) || step < 1) {
    throw new RangeError("step must be a positive integer");
  }

  const windows = [];
  for (let start = 0; start + windowSize <= n; start += step) {
    const end = start + windowSize;
    const slice = records.slice(start, end);
    let modelBrierSum = 0;
    let marketBrierSum = 0;

    for (const r of slice) {
      const p = clampProb(r.modelProb);
      const m = clampProb(r.marketProb ?? 0.5);
      const y = validateOutcome(r.outcome);
      modelBrierSum += (p - y) ** 2;
      marketBrierSum += (m - y) ** 2;
    }

    const modelBrier = +(modelBrierSum / windowSize).toFixed(5);
    const marketBrier = +(marketBrierSum / windowSize).toFixed(5);
    const bss = marketBrier > 0 ? +((1 - modelBrier / marketBrier)).toFixed(5) : 0;

    windows.push({
      windowIndex: windows.length,
      startIndex: start,
      endIndex: end - 1,
      windowSize,
      modelBrier,
      marketBrier,
      brierSkillScore: bss,
      beatsMarket: modelBrier < marketBrier
    });
  }

  if (windows.length === 0) {
    throw new Error("No windows produced. Check windowSize and records length.");
  }

  const initialBss = windows[0].brierSkillScore;
  const latestBss = windows[windows.length - 1].brierSkillScore;
  const bssDelta = +(latestBss - initialBss).toFixed(5);

  let driftStatus = "stable";
  if (bssDelta < -driftThreshold) {
    driftStatus = "decaying";
  } else if (bssDelta > driftThreshold) {
    driftStatus = "improving";
  }

  const avgBss = +(windows.reduce((sum, w) => sum + w.brierSkillScore, 0) / windows.length).toFixed(5);
  const minBss = Math.min(...windows.map((w) => w.brierSkillScore));
  const maxBss = Math.max(...windows.map((w) => w.brierSkillScore));

  return {
    totalRecords: n,
    windowCount: windows.length,
    windowSize,
    step,
    driftStatus,
    driftDelta: bssDelta,
    summary: {
      initialBss,
      latestBss,
      avgBss,
      minBss: +minBss.toFixed(5),
      maxBss: +maxBss.toFixed(5)
    },
    windows
  };
}

