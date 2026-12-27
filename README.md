# CalibBench

**Zero-dependency prediction-market calibration scorer & adverse-selection Kelly backtester** (Node.js 22+ CLI + interactive public GitHub Pages dashboard).

Built directly from live quant & prediction-market practitioner pain points (`r/PredictionMarkets`, `r/algotrading`):
- **Model vs Market Calibration (`score`)**: Brier Score, **Brier Skill Score (BSS vs market price)**, Log-Loss gain, Expected Calibration Error (ECE), 10-bucket reliability diagram, and **Skill vs Luck decomposition** (Expected EV from edge vs Realized PnL).
- **Adverse-Selection Order-Type Backtester (`backtest` / `compare-orders`)**: Quantifies how resting limit orders save spread on entry but suffer severe adverse selection (filling when the market moves against you), compared head-to-head against market orders with fractional Kelly sizing & fee drag.
- **Zero-Key Live Public Data Feeds**: Direct connectors for **Polymarket Gamma API** (`gamma-api.polymarket.com`) and **Coinbase Spot** (`api.coinbase.com`).

## Live Public Dashboard
https://themoonlightlabs.github.io/calibbench/

## Quickstart (Zero Dependencies, Node 22+)
```bash
# Score built-in 30-contract empirical benchmark (or pass --input your-trades.json)
node src/cli.mjs score

# Compare Market Orders vs Adverse-Selection Resting Limit Orders (0.25x Kelly)
node src/cli.mjs compare-orders --kelly 0.25

# Fetch live active Polymarket markets (zero API key)
node src/cli.mjs fetch-polymarket --limit 10

# Fetch live BTC-USD spot price from Coinbase
node src/cli.mjs fetch-btc --pair BTC-USD

# Calculate rolling walk-forward Brier scores & calibration drift
node src/cli.mjs rolling-brier [--input forecasts.json] [--window 10] [--step 1]

# Run unit tests
node --test test/engine.test.mjs
```

## Input JSON Format (`--input forecasts.json`)
```json
[
  { "id": "m01", "question": "BTC > $50k", "modelProb": 0.72, "marketProb": 0.65, "outcome": 1 }
]
```

## License
MIT
