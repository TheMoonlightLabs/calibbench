import test from "node:test";
import assert from "node:assert/strict";
import { scoreForecasts, backtestStrategy, clampProb } from "../src/engine.mjs";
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
