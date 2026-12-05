# Data sources — manual → automated

**Product:** Household Wealth OS  
**Roadmap:** the roadmap (kept private)  
**Last updated:** 2026-08-04 (**v2.0 as-built**)

---

## Doctrine

1. **Stage A always ships first** so value is not blocked on APIs.  
2. **Stage B (files)** is preferred over fragile scraping.  
3. **Stage C** uses open standards / regulated APIs only (UK Open Banking via TPP; exchange APIs).  
4. Users can **edit or override** any automated field.  
5. Every import is **auditable** (timestamp, source, row counts where possible).

```text
Stage A  Manual forms / notes          ← most domains: DONE
Stage B  File import (Excel, CSV)      ← HL Excel + bank CSV: DONE
Stage C  Read-only API / Open Banking  ← prices only; TPP NOT STARTED
Stage D  Scheduled sync + alerts       ← alerts local; cloud sync later
```

---

## Per-domain matrix (as-built)

| Domain | Stage A | Stage B | Stage C | Stage D | Build |
|--------|---------|---------|---------|---------|-------|
| **Public markets** | Override marks | **HL Excel done** | Broker API if ever | Price refresh (Yahoo path) | **Done** |
| **Equity comp** | **Grant forms done** | EquatePlus / HR CSV | Rare | Vest reminders (alerts) | **Done** |
| **Private (Crowdcube)** | **Holding + mark form done** | Platform export if any | — | Stale-mark flag | **Done** |
| **Crypto** | **Position form done** | Exchange CSV next | Exchange read-only API | Price sync | **Done A** |
| **Property** | **Manual valuations done** | — | Optional paid valuation API | Annual reval reminder | **Done** |
| **Liabilities** | **Balance/APR forms done** | Statement CSV (via banking) | Open Banking balances | Payment due alerts | **Done A** |
| **Income & spend** | **Income + bills done** | **Bank CSV + categorise done** | Open Banking transactions | Category rules + digests | **Done A+B** |
| **Bank cash / cards** | **Account form done** | CSV import done | Open Banking | — | **P6-lite done** |
| **Tax** | Overrides + checklist | — | Derived from modules | Tax-year checklist | **Done v1** |

---

## Public markets (current)

| Source | Format | Path |
|--------|--------|------|
| Hargreaves Lansdown | Excel (ISA/SIPP sheets) or website Portfolio Summary CSV | Client-side parse via `packages/engine` |
| Live prices | Yahoo (Worker proxy) | `packages/api` (optional) |
| Scout retirement brief | Desktop Yahoo 10y prices and dividends, plus SEC companyfacts annuals for US names | The hidden nightly task (22:20 UTC: 22:20 UK time in winter, 23:20 in summer) refreshes prices, reruns the 12-month check, then `scripts/scout-brief.mjs` writes one D1 column. The Worker only reads it. Dividends are measured here, not as a separate feed. |
| History store | Browser storage per person | Incremental merge + fingerprint dedupe |

**Future:** Interactive Investor, AJ Bell — adapters behind same event model. HL website CSV is supported.

---

## Banking & cashflow (P6-lite — built)

| Source | Format | Notes |
|--------|--------|-------|
| Monzo export | CSV | Prefer **Name** (merchant) + native **Category**; ignore bare Description=`Flex` |
| Generic bank CSV | Date, Description, Amount (or Money In/Out) | Keyword categoriser when no native category |
| `Expense_Analysis.xlsx` | Transactions sheet (938 rows) | Readable in tests; **native xlsx import in UI still open** |
| NatWest `Statement--*.pdf` | PDF | **Not** parsed by app; use Python extractor → CSV/xlsx first |

### Categorisation policy

1. On import: keep bank-native category when present (`force: false`).  
2. **Re-run rules** applies keyword engine only.  
3. Keywords include household merchants (mortgage, utilities, payroll, travel, …).  
4. **Push to cashflow** rolls monthly averages into bank-auto cashflow lines.

Evidence and metrics: the expenses backtest notes (kept private).

### Open Banking TPP (future — Stage C)

**Standard:** UK Open Banking via a **regulated Third Party Provider** (TrueLayer, Plaid UK, Yapily).

| Capability | Use |
|------------|-----|
| Account balances | Cash assets + liability balances |
| Transactions | Spend categorisation, income detection |
| Credit cards | Balance + recent spend |
| Consent refresh | Worker-managed; user re-auth when expired |

**Not in scope:** screen scraping, storing card PANs, payment initiation (PIS) unless explicitly added later.

**Legal/UX:** clear consent screens, revoke path, list of connected banks, data retention policy.

---

## Equity compensation (NatWest EquatePlus / Sharesave)

| Source | Notes |
|--------|--------|
| Manual | **Done:** grant date, maturity, option price, monthly save, qty, status |
| File | If EquatePlus export exists, map columns once in an adapter |
| Prices | Underlying listed share mark when ticker known |

---

## Private markets (Crowdcube: example holdings)

| Source | Notes |
|--------|--------|
| Manual | **Done:** cost, mark, date, platform, company, person |
| Policy | Stale if mark older than N months |
| File | Platform CSV/PDF only if user can export |

Expect **permanent Stage A/B** for most private names.

---

## Crypto

| Stage | Approach | Status |
|-------|----------|--------|
| A | Asset, qty, GBP cost, venue, person | **Done** |
| B | Exchange tax/CSV exports → lots | Next |
| C | API keys **only** in Worker secrets | Later |

---

## Property

| Field | Source |
|-------|--------|
| Purchase price / date | Manual (done) |
| Estimated value | Manual annual; optional paid API later |
| Rent / costs (BTL) | Manual or bank categorisation |
| Mortgage | Link to M6 liability id |

---

## Tax inputs (derived)

| Input | Module | Status |
|-------|--------|--------|
| Realised share gains / dividends | M1 | Partial feed |
| Crypto disposals | M4 | Sketch |
| Rental profit sketch | M5 + M7 | Sketch |
| Sharesave exercise notes | M2 | Manual notes |
| ISA subscription YTD | M1 + manual | Manual override |
| Employment / PAYE estimate | Manual (M8) | Form |

Outputs are **bands and checklists**, not filings.

---

## Local persistence (not a “data source” but critical)

| Layer | Location | Status |
|-------|----------|--------|
| localStorage | Browser, per origin | **Done** |
| Disk mirror | `app/data/local-persist/live-store.json` | **Done** (dev) |
| Encrypted backup | User-held AES-GCM file | **Done** |

---

## Demo data

- Generated in-process from fixed seed.  
- Never mixed with Live storage keys.  
- Covers all domains so demos look complete.

---

## Priority for automation investment (updated)

1. HL Excel quality — **done / ongoing**  
2. Price feeds — **ongoing**  
3. Bank CSV quality + categorise — **done (P6-lite)**; improve learn-from-overrides next  
4. Expense_Analysis xlsx / PDF bridge — **next**  
5. Open Banking TPP — **only if CSV friction remains**  
6. Crypto CSV/API  
7. Everything else stays manual longer  
