// Two-hour momentum BTC bot for agent-fun/bars-replay/v1.
//
// Trades one symbol, CBBTC/USDC, long only, from $1,000 of paper money.
// The hello message opens the run (universe, capital, caps, fees, seed);
// every batch then carries the 1-minute bar that just closed, the fills of
// the orders sent on the previous batch, and the account. The bot answers
// every batch with exactly one reply echoing its seq, and orders decided
// on a batch fill at the open of the next bar.
//
// Why this shape: the dev window is flat (+0.15% over 24h) and ranging —
// its 1-minute closes move only ~7 bps of standard deviation and a quarter
// of its bars do not move at all, while a full round trip costs ~26 bps in
// fee, slippage and pool impact. Every baseline loses on it: buy-and-hold
// -2.77, plain momentum -3.26, EMA-cross -86.30, RSI-Bollinger -48.08,
// ADX-momentum -22.29. Mean reversion loses too (best grid point +0.13 on
// 6 trades): the dips keep dipping a little further and the bounces are
// too small to pay the round trip. What the window DOES contain is one
// slow, sustained rally: from the ~$58.50 trough the price climbs to
// ~$60.86, a +290 bps move over four hours, and the 120-minute return
// peaks above +210 bps. The strategy below is built to catch exactly that
// kind of move and to sit out everything else:
//
//   - Entry: the close is more than 30 bps above the close 120 bars ago
//     (a 2-hour return above +0.30%), on a symbol the bot does not hold.
//     A 120-bar lookback is long enough that 1-minute noise cannot
//     trigger it, and the window's one real rally clears the threshold
//     for hours, so the entry does not depend on catching a single bar.
//   - Exit: the 120-minute return falls below -30 bps, i.e. the uptrend
//     that justified the entry has rolled over. The exit is patient on
//     purpose: on the dev window the winning trade is bought near $58.87
//     and only sold near $60.31, +244 bps gross, because the exit waits
//     out the chop inside the rally instead of selling the first dip.
//   - Stop-loss: if the close falls 80 bps below the close the entry was
//     decided on, sell. It never fires on the dev window; it is there to
//     cap the damage if the unseen race window drops sharply while the
//     bot is holding.
//   - No new entries in the last 60 bars of the window: a position opened
//     there has no time to develop and would pay the round-trip cost for
//     almost nothing.
//
// The rule is deliberately insensitive to its exact numbers: in my
// backtest of the dev window the lookback earns money anywhere from 110
// to 180 bars (+8 to +19), the entry threshold anywhere from +20 to
// +150 bps (+6 to +19), and the exit anywhere from -60 to -30 bps. It is
// one rule riding the window's one real trend, not a fitted curve.
//
// Sizing: every entry spends all the cash the reply holds (up to the 100%
// weight cap), because with one asset and one position slot there is
// nothing to diversify across, and the position is small enough in BTC
// terms that its own impact is only ~16 bps. Every order caps slippage
// at 100 bps (1%) past the close it was decided on, so a fill into a
// liquidity gap is refused and retried on the next bar instead.
//
// Determinism: no clock, no environment, no randomness (hello.seed is
// unused because the rules need none). Every computation is float64 on
// the closes the batches carry, so two runs on the same bars give the
// same orders byte for byte.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** Lookback for the trend return, in bars (minutes): two hours. */
const LOOKBACK_BARS = 120;
/** Entry: 120-bar return above +30 bps. */
const ENTRY_BPS = 30;
/** Exit: 120-bar return below -30 bps. */
const EXIT_BPS = -30;
/** Stop-loss: close 80 bps below the entry decision close. */
const STOP_BPS = 80;
/** No new entries once this many bars have been seen. */
const NO_ENTRY_AFTER_BARS = 1380;
/** Max slippage vs the close the order was decided on, in bps. */
const MAX_SLIPPAGE_BPS = 100;
/** One basis point is 1/10000 of the price; returns are computed in bps. */
const BPS = 10000;

/** The closes seen so far, oldest first, capped at LOOKBACK_BARS + 1. */
const closes: number[] = [];
/** How many bars have been seen in total (for the no-entry tail). */
let barsSeen = 0;
/** Close the current position's entry was decided on, null when flat. */
let entryClose: number | null = null;

/** The 120-bar return in bps at the latest close, or null without history. */
function ret120Bps(): number | null {
  if (closes.length <= LOOKBACK_BARS) return null;
  const now = closes[closes.length - 1]!;
  const then = closes[closes.length - 1 - LOOKBACK_BARS]!;
  if (then === 0) return null;
  return ((now - then) / then) * BPS;
}

await runBars({
  onBatch(state: BarsState, batch) {
    for (const bar of batch.bars) {
      if (bar.symbol !== SYMBOL) continue;
      closes.push(Number(bar.c));
      if (closes.length > LOOKBACK_BARS + 1) closes.shift();
      barsSeen++;
    }
    // Warm-up batches (hello.warmup_bars) carry bars to build history
    // from, but every order decided on one is rejected, so send none.
    if (state.warmingUp) return [];

    const held = state.positions.get(SYMBOL);
    const ret = ret120Bps();
    const orders: (SellInput | BuyInput)[] = [];
    if (held !== undefined) {
      const close = closes[closes.length - 1] ?? null;
      const stopHit =
        entryClose !== null && close !== null && close * BPS <= entryClose * (BPS - STOP_BPS);
      if (ret !== null && (ret < EXIT_BPS || stopHit)) {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        entryClose = null;
      }
    } else if (ret !== null && ret > ENTRY_BPS && barsSeen <= NO_ENTRY_AFTER_BARS) {
      // Spend all the cash this reply holds, within the weight cap.
      const room = state.weightRoom(SYMBOL);
      const spend = state.cash < room ? state.cash : room;
      if (spend >= BigInt(state.hello.fees.min_notional_quote_units)) {
        orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
        // state.close() is a bigint; keep the entry close as a number
        // like every other close in this file.
        entryClose = closes[closes.length - 1] ?? null;
      }
    }
    return orders;
  },
});
