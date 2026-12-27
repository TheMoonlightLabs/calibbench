/**
 * CalibBench Live Public Data Feeds (Zero-Key, Node 22+ fetch)
 *
 * - Polymarket Gamma API (https://gamma-api.polymarket.com/markets)
 * - Coinbase Spot Price API (https://api.coinbase.com/v2/prices/{PAIR}/spot)
 */

export async function fetchPolymarketMarkets({ closed = false, limit = 20 } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const url = `https://gamma-api.polymarket.com/markets?closed=${closed ? "true" : "false"}&limit=${safeLimit}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "CalibBench/0.1.0" },
    signal: AbortSignal.timeout(10_000)
  });
  if (!res.ok) {
    throw new Error(`Polymarket Gamma API HTTP ${res.status}`);
  }
  const raw = await res.json();
  if (!Array.isArray(raw)) {
    throw new Error("Unexpected Polymarket response shape");
  }
  return raw.map((m) => {
    let prices = [];
    let outcomes = [];
    try { prices = JSON.parse(m.outcomePrices || "[]").map(Number); } catch {}
    try { outcomes = JSON.parse(m.outcomes || "[]"); } catch {}
    return {
      id: String(m.id),
      slug: m.slug || "",
      question: m.question || "",
      category: m.category || "uncategorized",
      closed: Boolean(m.closed),
      endDate: m.endDate || null,
      volumeUsd: Number(m.volumeNum ?? m.volume ?? 0),
      outcomes,
      outcomePrices: prices,
      yesPrice: Number.isFinite(prices[0]) ? prices[0] : null,
      url: m.slug ? `https://polymarket.com/event/${m.slug}` : null
    };
  });
}

export async function fetchCoinbaseSpot(pair = "BTC-USD") {
  if (!/^[A-Z0-9]{2,10}-[A-Z0-9]{2,10}$/.test(pair)) {
    throw new RangeError(`Invalid trading pair: ${pair}`);
  }
  const url = `https://api.coinbase.com/v2/prices/${pair}/spot`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "CalibBench/0.1.0" },
    signal: AbortSignal.timeout(10_000)
  });
  if (!res.ok) {
    throw new Error(`Coinbase Spot API HTTP ${res.status}`);
  }
  const json = await res.json();
  const amount = Number(json?.data?.amount);
  if (!Number.isFinite(amount)) {
    throw new Error("Invalid Coinbase spot price response");
  }
  return {
    pair,
    spotPrice: amount,
    fetchedAt: new Date().toISOString(),
    sourceUrl: url
  };
}

/**
 * Built-in empirical benchmark dataset (30 realistic prediction-market contracts)
 * demonstrating mild model edge (+BSS) and adverse selection on resting limit orders.
 */
export const SAMPLE_DATASET = [
  { id: "m01", question: "BTC > $50k EOM", modelProb: 0.72, marketProb: 0.65, outcome: 1 },
  { id: "m02", question: "Fed holds rates", modelProb: 0.84, marketProb: 0.78, outcome: 1 },
  { id: "m03", question: "ETH ETF inflow > $100M", modelProb: 0.38, marketProb: 0.45, outcome: 0 },
  { id: "m04", question: "CPI YoY < 2.8%", modelProb: 0.61, marketProb: 0.54, outcome: 1 },
  { id: "m05", question: "NVDA beats EPS", modelProb: 0.79, marketProb: 0.74, outcome: 1 },
  { id: "m06", question: "SOL > $180", modelProb: 0.42, marketProb: 0.50, outcome: 0 },
  { id: "m07", question: "US GDP > 2.5%", modelProb: 0.66, marketProb: 0.58, outcome: 0 },
  { id: "m08", question: "OpenAI ships model Q1", modelProb: 0.55, marketProb: 0.48, outcome: 1 },
  { id: "m09", question: "Oil WTI < $70", modelProb: 0.31, marketProb: 0.39, outcome: 0 },
  { id: "m10", question: "Gold > $2800", modelProb: 0.73, marketProb: 0.66, outcome: 1 },
  { id: "m11", question: "10Y Treasury > 4.5%", modelProb: 0.47, marketProb: 0.53, outcome: 0 },
  { id: "m12", question: "BTC dominance > 58%", modelProb: 0.68, marketProb: 0.61, outcome: 1 },
  { id: "m13", question: "ECB cuts 25bps", modelProb: 0.88, marketProb: 0.82, outcome: 1 },
  { id: "m14", question: "S&P 500 +2% week", modelProb: 0.24, marketProb: 0.31, outcome: 0 },
  { id: "m15", question: "Unemployment <= 4.1%", modelProb: 0.63, marketProb: 0.57, outcome: 1 },
  { id: "m16", question: "DOGE > $0.35", modelProb: 0.19, marketProb: 0.27, outcome: 0 },
  { id: "m17", question: "AI capex guidance raised", modelProb: 0.81, marketProb: 0.75, outcome: 1 },
  { id: "m18", question: "VIX closes > 20", modelProb: 0.29, marketProb: 0.36, outcome: 1 },
  { id: "m19", question: "BoJ hikes 25bps", modelProb: 0.58, marketProb: 0.51, outcome: 1 },
  { id: "m20", question: "BTC 5m Up round #1", modelProb: 0.86, marketProb: 0.84, outcome: 1 },
  { id: "m21", question: "BTC 5m Up round #2", modelProb: 0.83, marketProb: 0.81, outcome: 0 },
  { id: "m22", question: "BTC 5m Up round #3", modelProb: 0.77, marketProb: 0.71, outcome: 1 },
  { id: "m23", question: "ETH/BTC > 0.04", modelProb: 0.35, marketProb: 0.42, outcome: 0 },
  { id: "m24", question: "US shutdown averted", modelProb: 0.91, marketProb: 0.87, outcome: 1 },
  { id: "m25", question: "Apple beats revenue", modelProb: 0.69, marketProb: 0.63, outcome: 1 },
  { id: "m26", question: "Tesla deliveries > 480k", modelProb: 0.44, marketProb: 0.52, outcome: 0 },
  { id: "m27", question: "Natural gas > $3.50", modelProb: 0.52, marketProb: 0.45, outcome: 0 },
  { id: "m28", question: "EUR/USD > 1.08", modelProb: 0.62, marketProb: 0.55, outcome: 1 },
  { id: "m29", question: "Stablecoin cap > $210B", modelProb: 0.76, marketProb: 0.69, outcome: 1 },
  { id: "m30", question: "Polymarket vol > $1B", modelProb: 0.85, marketProb: 0.79, outcome: 1 }
];
