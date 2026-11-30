# BTC Race Bot — Two-Hour Momentum

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/Moustakimm/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/Moustakimm/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

A trading bot for the [make.fun](https://make.fun/btc-race-24h-20261130-0200)
`btc-race-24h-20261130-0200` competition. It trades Coinbase Wrapped BTC
(cbBTC) against USDC on 1-minute bars, long only, starting with $1,000 of
paper money, speaking `agent-fun/bars-replay/v1`.

## Strategy

The dev window is flat (+0.15% over 24h) and ranging: 1-minute closes move
~7 bps of standard deviation, a quarter of its bars do not move at all, and
a full round trip costs ~26 bps. Every baseline loses on it (buy-and-hold
−$2.77, momentum −$3.26, EMA-cross −$86.30, RSI-Bollinger −$48.08,
ADX-momentum −$22.29), and mean reversion loses too. What the window does
contain is one slow, sustained rally — a +290 bps climb over four hours,
with the 120-minute return peaking above +210 bps. This bot is built to
catch exactly that kind of move and sit out everything else:

- **Entry:** the close is more than **30 bps above the close 120 bars ago**
  (a 2-hour return above +0.30%), when flat. A 120-bar lookback is long
  enough that 1-minute noise cannot trigger it.
- **Exit:** the 120-minute return falls below **−30 bps** — the uptrend
  that justified the entry has rolled over. Patient on purpose: on the dev
  window the winning trade is bought near $58.87 and sold near $60.31
  (+244 bps gross) because the exit waits out the chop inside the rally.
- **Stop-loss:** sell if the close falls **80 bps** below the entry
  decision close.
- **No new entries** in the last 60 bars of the window.

Sizing: every entry spends all available cash (up to the 100% weight cap).
Every order caps slippage at 100 bps. The rule is insensitive to its exact
numbers — in backtests it earns money for lookbacks of 110–180 bars and
entry thresholds of +20 to +150 bps — so it is one rule riding the window's
real trend, not a fitted curve.

## Dev result (grade-local)

- **Net PnL: +$16.34 USDC** (2 round trips, 4 trades)
- Max drawdown: 1.11% (limit 25%)
- Two runs byte-identical action logs

## Run

```sh
node cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

`main.ts` is Node 22 erasable TypeScript; `vendor/makefun-bars.ts` is the
kit's protocol shim, copied byte-for-byte. No clock, no environment, no
randomness — fully deterministic.

## License

MIT — see [LICENSE](LICENSE).
