---
name: calibbench
description: Zero-dep prediction-market calibration (Brier Skill Score, ECE, Log-Loss, Skill vs Luck) & adverse-selection Kelly backtester with live Polymarket Gamma API & Coinbase Spot feeds.
---

# CalibBench Skill

Use `CalibBench` to empirically score forecasting models against live market-implied probabilities, decompose Skill vs Luck, and backtest fractional-Kelly sizing under realistic resting-limit-order adverse selection.

## Commands (Zero Dependencies, Node.js 22+)
```bash
# Score model forecasts vs market prices (Brier, BSS, Log-Loss, ECE, Skill vs Luck)
node src/cli.mjs score --input forecasts.json --fee 0.02

# Compare Market Orders vs Adverse-Selection Resting Limit Orders
node src/cli.mjs compare-orders --input forecasts.json --kelly 0.25

# Fetch live Polymarket markets (zero key)
node src/cli.mjs fetch-polymarket --limit 10

# Fetch live Coinbase spot price
node src/cli.mjs fetch-btc --pair BTC-USD
```

## Public Dashboard & Repo
- Dashboard: https://themoonlightlabs.github.io/calibbench/
- Repo: https://github.com/TheMoonlightLabs/calibbench
