# Personal account dealing (PAD) — product mapping

**Last updated:** 2026-09-03

You are a bank employee subject to PAD rules. This app **helps you track** constraints; it does **not** replace your employer’s pre-clearance systems.

## Alex’s employer rule (confirmed 2026-09-03)

- **Pre-clearance is the only requirement.** Each clearance is valid for **2 days**; the trade must execute inside that window or clearance is requested again.
- **No minimum holding period.** The 30-day lot clock below is **not** an employer rule.
- **No other limits** (no banned sectors, issuers, size caps or frequency caps beyond pre-clearance).
- Accounts in scope: HL ISA and SIPP for both people; no GIA or other brokers.

Because the app was first built around a 30-day hold, read today’s **“PAD” badges on Portfolio and Insights as “bought within the last 30 days”**, not as a restriction — that copy correction shipped in **v0.5.20** (quick win 3a). The investment assistant roadmap (kept private) (stage A1, quick win 3b) turns the clock into an optional personal setting (default off) and adds a **clearance tracker** with the 48-hour window on Home and Review.

## Rules encoded in the product

| Rule | App behaviour |
|------|----------------|
| No futures / options / CFDs / leveraged derivatives | Instrument allow-list; quarantine on import; Coach forbidden from suggesting them |
| Focus on shares (and other permitted cash instruments) | Default: equities, ADRs/CDIs, investment trusts, vanilla equity funds/ETFs (configurable) |
| Pre-clearance before every trade (2-day validity) | Planned: clearance tracker — requested → granted → 48-hour countdown → matched to the HL trade on import; every Review idea shows clearance state |
| 30-day lot clock (optional personal setting; not an employer rule) | FIFO lots with acquisition date; countdown UI; sell intent warnings — to become default-off |
| Long-term retirement orientation | Metrics and Coach language bias multi-year process, not day trading |

## Confirm with your bank manual

- Exact allowed product list: cash equities, ADRs/CDIs, investment trusts, vanilla funds/ETFs (no derivatives or leveraged products)
- Any banned sectors / issuers: none stated
- Reporting / pre-clearance process: pre-clearance per trade, valid 2 days
- Contact for compliance questions: *(fill in)*

## Optional 30-day clock mechanics

- Each **buy** opens or adds to a **lot** with `acquiredOn = trade date`.  
- Splits adjust lot quantities; cost basis for P&L still uses average-cost pools.  
- A holding is flagged until the oldest remaining lot is ≥ 30 calendar days old (default: **calendar days**).  
- App warning ≠ permission to sell; the flag is informational for this household.

## Disclaimer

Compliance with PAD remains **your** responsibility.
