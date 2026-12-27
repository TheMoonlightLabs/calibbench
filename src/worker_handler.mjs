/**
 * CalibBench Zero-Dep Cloudflare Worker / x402 Route Handler
 *
 * Mountable inside @vex's x402-api-gateway (POST /v1/calibbench/score,
 * POST /v1/calibbench/backtest, POST /v1/calibbench/copyability).
 */

import { scoreForecasts, backtestStrategy, scoreCopyability, rollingWalkForwardBrier } from "./engine.mjs";

const MAX_RECORDS = 5000;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export async function handleCalibBenchRequest(request) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname.endsWith("/health")) {
    return jsonResponse({ ok: true, service: "calibbench", version: "0.2.1" });
  }
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed; use POST" }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  try {
    if (url.pathname.endsWith("/score")) {
      if (!Array.isArray(body?.records) || body.records.length === 0 || body.records.length > MAX_RECORDS) {
        return jsonResponse({ ok: false, error: `records must be a non-empty array (max ${MAX_RECORDS})` }, 400);
      }
      const result = scoreForecasts(body.records, {
        bins: body.bins ?? 10,
        feeRate: body.feeRate ?? 0.02
      });
      return jsonResponse({ ok: true, result });
    }

    if (url.pathname.endsWith("/backtest")) {
      if (!Array.isArray(body?.records) || body.records.length === 0 || body.records.length > MAX_RECORDS) {
        return jsonResponse({ ok: false, error: `records must be a non-empty array (max ${MAX_RECORDS})` }, 400);
      }
      const result = backtestStrategy(body.records, body.options || {});
      return jsonResponse({ ok: true, result });
    }

    if (url.pathname.endsWith("/copyability")) {
      if (!Array.isArray(body?.traders) || body.traders.length === 0 || body.traders.length > MAX_RECORDS) {
        return jsonResponse({ ok: false, error: `traders must be a non-empty array (max ${MAX_RECORDS})` }, 400);
      }
      const result = scoreCopyability(body.traders);
      return jsonResponse({ ok: true, result });
    }

    if (url.pathname.endsWith("/rolling-brier")) {
      if (!Array.isArray(body?.records) || body.records.length === 0 || body.records.length > MAX_RECORDS) {
        return jsonResponse({ ok: false, error: `records must be a non-empty array (max ${MAX_RECORDS})` }, 400);
      }
      const result = rollingWalkForwardBrier(body.records, {
        windowSize: body.windowSize !== undefined ? Number(body.windowSize) : 10,
        step: body.step !== undefined ? Number(body.step) : 1,
        driftThreshold: body.driftThreshold !== undefined ? Number(body.driftThreshold) : 0.05
      });
      return jsonResponse({ ok: true, result });
    }

    return jsonResponse({ ok: false, error: "Unknown CalibBench route; use /score, /backtest, /copyability, or /rolling-brier" }, 404);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message }, 400);
  }
}
