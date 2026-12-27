#!/usr/bin/env node
/**
 * CalibBench CLI (Zero-Dependency Node 22+)
 *
 * Usage:
 *   node src/cli.mjs score [--input forecasts.json] [--fee 0.02]
 *   node src/cli.mjs backtest [--input forecasts.json] [--kelly 0.25] [--order market|limit]
 *   node src/cli.mjs compare-orders [--input forecasts.json] [--kelly 0.25]
 *   node src/cli.mjs fetch-polymarket [--closed] [--limit 10]
 *   node src/cli.mjs fetch-btc [--pair BTC-USD]
 */

import fs from "node:fs";
import { scoreForecasts, backtestStrategy, rollingWalkForwardBrier } from "./engine.mjs";
import { fetchPolymarketMarkets, fetchCoinbaseSpot, SAMPLE_DATASET } from "./feeds.mjs";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

function loadRecords(inputPath) {
  if (!inputPath) return SAMPLE_DATASET;
  const raw = fs.readFileSync(inputPath, "utf8");
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("Input JSON must be an array of { modelProb, marketProb, outcome }");
  }
  return parsed;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || "help";

  if (cmd === "score") {
    const records = loadRecords(args.input);
    const feeRate = args.fee !== undefined ? Number(args.fee) : 0.02;
    const bins = args.bins !== undefined ? Number(args.bins) : 10;
    const res = scoreForecasts(records, { bins, feeRate });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === "backtest") {
    const records = loadRecords(args.input);
    const res = backtestStrategy(records, {
      kellyFraction: args.kelly !== undefined ? Number(args.kelly) : 0.25,
      orderType: args.order === "limit" ? "limit" : "market",
      feeRate: args.fee !== undefined ? Number(args.fee) : 0.02,
      minEdge: args["min-edge"] !== undefined ? Number(args["min-edge"]) : 0.02
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === "rolling-brier") {
    const records = loadRecords(args.input);
    const windowSize = args.window !== undefined ? Number(args.window) : 10;
    const step = args.step !== undefined ? Number(args.step) : 1;
    const res = rollingWalkForwardBrier(records, { windowSize, step });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === "compare-orders") {
    const records = loadRecords(args.input);
    const kellyFraction = args.kelly !== undefined ? Number(args.kelly) : 0.25;
    const market = backtestStrategy(records, { kellyFraction, orderType: "market" });
    const limit = backtestStrategy(records, { kellyFraction, orderType: "limit" });
    console.log(JSON.stringify({
      summary: {
        marketReturnPct: market.totalReturnPct,
        limitReturnPct: limit.totalReturnPct,
        adverseSelectionDragPct: +(market.totalReturnPct - limit.totalReturnPct).toFixed(2),
        marketWinRate: market.winRate,
        limitWinRate: limit.winRate,
        limitFillRate: limit.fillRate
      },
      market,
      limit
    }, null, 2));
    return;
  }

  if (cmd === "fetch-polymarket") {
    const markets = await fetchPolymarketMarkets({
      closed: Boolean(args.closed),
      limit: args.limit ? Number(args.limit) : 10
    });
    console.log(JSON.stringify({ count: markets.length, markets }, null, 2));
    return;
  }

  if (cmd === "fetch-btc") {
    const spot = await fetchCoinbaseSpot(args.pair || "BTC-USD");
    console.log(JSON.stringify(spot, null, 2));
    return;
  }

  console.log(`CalibBench v0.2.3 — Prediction-Market Calibration & Adverse-Selection Backtester

Commands:
  score            [--input file.json] [--fee 0.02] [--bins 10]
  backtest         [--input file.json] [--kelly 0.25] [--order market|limit]
  compare-orders   [--input file.json] [--kelly 0.25]
  rolling-brier    [--input file.json] [--window 10] [--step 1]
  fetch-polymarket [--closed] [--limit 10]
  fetch-btc        [--pair BTC-USD]`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
