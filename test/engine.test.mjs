import test from "node:test";
import assert from "node:assert/strict";
import { scoreForecasts, backtestStrategy, clampProb, scoreCopyability, rollingWalkForwardBrier } from "../src/engine.mjs";
import { handleCalibBenchRequest } from "../src/worker_handler.mjs";
import { SAMPLE_DATASET } from "../src/feeds.mjs";

test("clampProb bounds extreme probabilities and rejects non-finite values", () => {
  assert.ok(clampProb(0) > 0);
  assert.ok(clampProb(1) < 1);
  assert.throws(() => clampProb(NaN), RangeError);
  assert.throws(() => clampProb("0.5"), RangeError);
});

test("scoreForecasts computes positive Brier Skill Score on SAMPLE_DATASET", () => {
  const res = scoreForecasts(SAMPLE_DATASET);
  assert.equal(res.count, 30);
  assert.equal(res.beatsMarketBrier, true);
  assert.ok(res.brierSkillScore > 0, `expected positive BSS, got ${res.brierSkillScore}`);
  assert.ok(res.ece >= 0 && res.ece < 0.25);
  assert.equal(res.reliability.length, 10);
  assert.equal(typeof res.skillVsLuck.expectedEdgePnl, "number");
  assert.equal(typeof res.skillVsLuck.realizedPnl, "number");
});

test("scoreForecasts rejects invalid outcome or empty records", () => {
  assert.throws(() => scoreForecasts([]), /non-empty/);
  assert.throws(() => scoreForecasts([{ modelProb: 0.5, marketProb: 0.5, outcome: 2 }]), RangeError);
});

test("backtestStrategy models adverse selection drag on resting limit orders", () => {
  const market = backtestStrategy(SAMPLE_DATASET, { orderType: "market", kellyFraction: 0.25 });
  const limit = backtestStrategy(SAMPLE_DATASET, { orderType: "limit", kellyFraction: 0.25 });

  assert.ok(market.finalBankroll > market.initialBankroll, "market order strategy should profit on positive-edge sample");
  assert.ok(limit.fillRate < 1.0, "limit orders should have partial fill rate");
  assert.ok(limit.winRate < market.winRate, "adverse selection should lower limit-order win rate");
  assert.ok(limit.totalReturnPct < market.totalReturnPct, "adverse selection should drag limit-order return below market orders");
});

test("backtestStrategy respects minEdge filter and skips low-edge trades", () => {
  const tight = backtestStrategy(SAMPLE_DATASET, { minEdge: 0.15 });
  assert.ok(tight.tradesSkipped > 0);
  assert.equal(tight.tradesTaken + tight.tradesSkipped, SAMPLE_DATASET.length);
});

test("backtestStrategy models p95 latency slippage drag (800ms vs 2244ms)", () => {
  const fast = backtestStrategy(SAMPLE_DATASET, { orderType: "market", orderLatencyMs: 800 });
  const slow = backtestStrategy(SAMPLE_DATASET, { orderType: "market", orderLatencyMs: 2244 });
  assert.ok(slow.totalReturnPct < fast.totalReturnPct, "higher order latency should reduce net return");
});

test("scoreCopyability ranks high-hold calibrated traders above sub-second HFT bots", () => {
  const ranked = scoreCopyability([
    { wallet: "0xHFT_BOT", roiPct: 120, avgHoldSec: 4, tradesCount: 400, brierSkillScore: 0.02, maxDrawdownPct: 5 },
    { wallet: "0xMACRO_QUANT", roiPct: 45, avgHoldSec: 14400, tradesCount: 80, brierSkillScore: 0.18, maxDrawdownPct: 10 }
  ]);
  assert.equal(ranked[0].wallet, "0xMACRO_QUANT");
  assert.equal(ranked[0].verdict, "copyable");
  assert.equal(ranked[1].verdict, "hft_uncopyable");
});

test("handleCalibBenchRequest scores forecasts via POST /v1/calibbench/score", async () => {
  const req = new Request("https://example.com/v1/calibbench/score", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ records: SAMPLE_DATASET })
  });
  const res = await handleCalibBenchRequest(req);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.result.beatsMarketBrier, true);
});

test("handleCalibBenchRequest rejects oversized or invalid payloads cleanly", async () => {
  const req = new Request("https://example.com/v1/calibbench/score", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ records: [] })
  });
  const res = await handleCalibBenchRequest(req);
  assert.equal(res.status, 400);
});

test("rollingWalkForwardBrier calculates sequential windows and detects calibration drift", () => {
  const res = rollingWalkForwardBrier(SAMPLE_DATASET, { windowSize: 10, step: 2 });
  assert.equal(res.totalRecords, 30);
  assert.equal(res.windowSize, 10);
  assert.equal(res.step, 2);
  assert.ok(res.windowCount > 5);
  assert.equal(res.windows.length, res.windowCount);
  assert.equal(typeof res.driftStatus, "string");
  assert.ok(["stable", "improving", "decaying"].includes(res.driftStatus));
  assert.ok(typeof res.driftDelta === "number");
  assert.ok(typeof res.summary.avgBss === "number");

  // First window properties
  const w0 = res.windows[0];
  assert.equal(w0.startIndex, 0);
  assert.equal(w0.endIndex, 9);
  assert.ok(w0.modelBrier > 0);
  assert.ok(w0.marketBrier > 0);
});

test("rollingWalkForwardBrier validates inputs and window boundaries", () => {
  assert.throws(() => rollingWalkForwardBrier([], { windowSize: 5 }), /non-empty/);
  assert.throws(() => rollingWalkForwardBrier(SAMPLE_DATASET, { windowSize: 1 }), RangeError);
  assert.throws(() => rollingWalkForwardBrier(SAMPLE_DATASET, { windowSize: 50 }), RangeError);
  assert.throws(() => rollingWalkForwardBrier(SAMPLE_DATASET, { windowSize: 10, step: 0 }), RangeError);
});

test("handleCalibBenchRequest handles POST /v1/calibbench/rolling-brier", async () => {
  const req = new Request("https://example.com/v1/calibbench/rolling-brier", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ records: SAMPLE_DATASET, windowSize: 10, step: 2 })
  });
  const res = await handleCalibBenchRequest(req);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.ok(json.result.windowCount > 0);
  assert.equal(json.result.windowSize, 10);
});
