# Scanner lab

**Last updated:** 2026-11-30

## What it is for

A backtest can be fitted to the past: every variant tried and kept because it
looked good makes the result more flattering, and the share universe is today's
index members (survivorship). The lab answers the only question that matters:
**does a way of picking shares work on prices nobody had seen when the list was
made?**

Each *scenario* is a candidate way of picking about 10 shares, written down
with its reasoning before it runs live. Every night the lab:

1. records each scenario's list in a **frozen record** (append-only; each line
   carries the hash of the line before, so an edit, deletion or insertion is
   detected by `verify`);
2. **rescores** every scenario's live record on the prices since, with the same
   replay and costs as the backtests (decision at one close traded at the next,
   Alex's HL costs at a £5,000 ticket, against the average share and each
   share's own index fund).

The **placebo** (10 random shares a quarter) is the control: a scenario that
cannot beat it has no skill, however good its backtest looks.

## The agreed rule (set 30 Nov 2026, before any live data)

- Under 2 whole quarters live: **too early**, mostly noise.
- 2–7 quarters: **first read** only.
- After **8 whole quarters**: a scenario that beat the market after costs with a
  t of 2 or more is **proven live**; ahead but less steady is **not proven**;
  behind is **didn't work** and gets demoted.
- Live results outrank backtests. A backtest is the prior the live record is
  judged against, nothing more.

## Where things are

| What | Where |
|---|---|
| Scenarios (reasoning, rules, version, logic) | `scripts/lab/scenarios.mjs` |
| Replay, features, scoring of entries | `scripts/lab/replay.mjs` |
| Command line, store, verdicts | `scripts/scanner-lab.mjs` |
| Ranking engine shared with the site | `packages/engine/src/marketRank.ts` |
| Universe loader, quarterly stats | `scripts/scout-scanner-backtest.mjs` |
| Store (desktop only) | `data/local-persist/scanner-lab/`: `log.jsonl`, `notes.jsonl`, `backtests.json`, `scorecard.json` |
| Mirror copy | `../backups/scanner-lab/` (outside the repo) |
| Nightly run | `scripts/scout-scores.mjs` follow-ups, after the scanner backtest |
| Website | Labs page (`/markets/labs`), fed by `site.json` through the nightly scan |
| Agent access (read-only) | MCP tool `wealth_scanner_lab` (`scripts/wealth-mcp.mjs`) |
| Tests | `packages/api/src/scannerLab.test.ts`, `packages/api/src/scannerBacktest.test.ts` |

## Commands

```
node scripts/scanner-lab.mjs report [id]        # plain-English summary; --json for data
node scripts/scanner-lab.mjs note <id|lab> "text" --by=alex
node scripts/scanner-lab.mjs verify             # is the frozen record intact?
node scripts/scanner-lab.mjs backtest           # refresh every scenario's backtest
node scripts/scanner-lab.mjs nightly            # what the nightly job runs
```

## Adding or changing a scenario

1. Add an object to `SCENARIOS` with a new `id`, `version: 1`, `added` date, a
   plain-English `hypothesis` (why it should work) and `rules` (exactly what it
   does), and a `decide(ctx)` returning up to 10 symbols. Reuse `bufferedStep`
   for a list that joins from the top and leaves below momentum rank 30.
2. **Never change what a logged version does.** Bump `version` instead: the live
   record starts a new chapter (`id@v2`) rather than blending old and new rules,
   and the old chapter keeps its score.
3. Write a note saying why the scenario was added or changed:
   `node scripts/scanner-lab.mjs note <id> "why"`.
4. The next nightly run backtests the new chapter and starts its live record.
5. Run `npm run test -w @investment-tracker/api`.

## Known limits

- Backtests: today's universe (survivorship) flatters momentum most; the 2024+
  holdout was looked at while the big-winner traits were chosen.
- The store lives on the desktop that runs the nightly job (mirrored to
  `../backups/scanner-lab/`); if that machine stops, nights go unlogged and the
  lists simply carry over.
- Returns are in each share's own currency against its own market's index fund.

## Coin lab (Bitcoin and Ether)

A separate, smaller lab for the two coins Alex holds: `scripts/coin-lab.mjs`,
run nightly by `scout-scores.mjs` right after the share lab.

- **Rules (frozen 1 Dec 2026, engine `coinTrend.ts`):** 200-day average (out
  when a day closes below it, back in above) and 20-week average (the same on
  the Sunday weekly close), each on BTC-GBP and ETH-GBP: four chapters,
  `BTC-GBP:sma200:v1` and so on. Both were chosen after looking at the
  backtest, so only the live record is a clean test.
- **Counted in coins:** a rule must end with more coins than simply holding,
  after an assumed 0.75% each way. Quarters are compared in log terms and
  reported as ahead / level / behind (a rule that stays in all quarter is level).
- **Prices:** Yahoo daily bars from 2014 (BTC) and 2017 (ETH), finished days
  only (today's bar is still trading), cached in `scanner-lab/coin-bars/`.
- **Record:** `scanner-lab/coin-log.jsonl`, append-only and hash-chained like
  the share log, one line per coin and rule per finished day, written only on
  fresh prices. Each decision fills at the first open after it was logged; no
  backfill. `node scripts/coin-lab.mjs verify` checks it.
- **Site:** `coin-site.json`, published by `scout-candle.mjs` as `cl`, expanded
  by the Worker to `scan.coinLab`; the Crypto cards quote the 200-day rule and
  Labs shows all four with backtest and live record.
- A new rule is a new chapter; never edit a frozen one.
