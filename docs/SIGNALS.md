# Signal registry (phased)

Full catalogue lives in the original planner notes. Only signals with an assigned phase are built. Planned assistant signals (price tape, rules, behaviour, scouting, review, coach) are catalogued in INVESTMENT_ASSISTANT_ROADMAP.md (kept private) §6 and move into this table as they ship.

## Phase legend

| Phase | Theme |
|-------|--------|
| P1 | Ledger, P&L, holdings, prices |
| P2 | XIRR/TWR, benchmark, contribution, fees, drawdown, concentration, 30-day lot clock, wrappers |
| P3 | Thesis, journal, behavioural |
| P4 | Grok coach scores |
| P5 | Opportunity score / heatmap |
| P6 | Advanced risk / research |

## Active / planned (starter list)

| ID | Name | Family | Phase | Status |
|----|------|--------|-------|--------|
| pos_held_qty | Shares held | performance | P1 | engine |
| pos_held_cost | Open cost basis | performance | P1 | engine |
| pos_realized_pnl | Realised P&L | performance | P1 | engine |
| pad_min_hold | 30-day lot clock on each purchase — the in-app PAD surface, not a sell lock ([PAD_RULES.md](./PAD_RULES.md)) | decision | P2 | engine + Portfolio / Holding lots; default 30 days |
| perf_xirr | Portfolio XIRR | performance | P2 | planned |
| perf_twr | Time-weighted return | performance | P2 | planned |
| risk_drawdown | Current / max drawdown | risk | P2 | planned |
| risk_concentration | Top position / top-5 | risk | P2 | planned |
| thesis_status | Thesis intact/weakening/broken | decision | P3 | planned |
| coach_briefing | Grok daily briefing | decision | P4 | planned |
| opp_score | Opportunity 0–100 | opportunity | P5 | planned |

| fund_val | Forward P/E, PEG, growth, FCF margin vs own history | opportunity | A3 | engine + Holding Facts (true FCF only; thin bands hidden); Scout fit tilt from curated scores when Yahoo history is thin |
| cal_earnings | Earnings / ex-dividend within N days | decision | A3 | Review queue + session alerts; Yahoo calendar |
| scout_event | Spin-off, IPO pricing, index inclusion, guidance | opportunity | A3 | Scout Events lens + Review calendar kinds (curated JSON; Demo Scout names covered; not Finnhub live) |
| watch_ready | Watch conditions met — time to study (Review “checks passed”) | opportunity | A3 | Scout + Review; kinds include momentum, fall from year high, price zone, fund_val, wait-for-earnings |
| reentry_ready | Re-entry conditions met on a closed name | opportunity | A1 | Import seeds `WatchItem.exitRef`; Review `reentry-ready` |
| swing_breakeven | Break-even buy-back for an open swing | decision | A1 | Holding Decide / decision helper scorecard from journal fill price |

Add rows when implementing; keep UI tied to this table.
