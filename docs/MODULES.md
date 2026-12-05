# Module boundaries & ownership

**Product:** Household Wealth OS  
**Source of truth for roadmap:** the roadmap (kept private)  
**Last updated:** 2026-08-04 (**v2.0 as-built**)

---

## Principles

1. **One domain, one logic home + one UI namespace.**  
2. Modules export **snapshots** to the shell; they do not import each other’s internals.  
3. **Manual ingest always works** without optional integrations.  
4. Every module ships a **demo generator** and at least **one chart** (or KPI panel).  
5. Tests live next to pure compute (`vitest` in `packages/core` and `packages/engine`).

---

## Module map (as-built)

| ID | Name | Package (actual) | UI routes | Owns data | Build |
|----|------|------------------|-----------|-----------|-------|
| M0 | Shell / Net Worth | `packages/core` + `web` | `/`, `/settings` | Aggregated snapshots, Demo/Live, local disk, backup | **Done** |
| M1 | Public Markets | `packages/engine` + web markets pages | `/markets`, `/portfolio`, `/capture`, `/transactions`, `/performance`, `/risk` | HL events, lots, PAD | **Done** |
| M2 | Equity Comp | `core/equityComp.ts` | `/equity` | Grants, vest schedules | **Done** |
| M3 | Private Markets | `core/privateMarkets.ts` | `/private` | Crowdcube-style holdings | **Done** |
| M4 | Crypto | `core/crypto.ts` | `/crypto` | Wallets/exchange positions | **Done** |
| M5 | Property | `core/property.ts` | `/property` | Properties, valuations | **Done** |
| M6 | Liabilities | `core/liabilities.ts` | `/debts` | Cards, loans, mortgages | **Done** |
| M7 | Cashflow | `core/cashflow.ts` | `/cashflow` | Income, bills, scenarios | **Done** |
| M7b | Banking (P6-lite) | `core/banking.ts`, `categoriseSpend.ts` | `/accounts` | Bank accounts, CSV txns, categories | **Done** |
| M8 | Tax | `core/tax.ts` | `/tax` | Overrides, tax year prefs, checklist | **Done v1** |
| M9 | Coach | `core/alerts.ts` | `/coach` | Briefings + household alerts | **Done v1** |
| M10 | Retirement | `core/retirement.ts` | `/plan/retirement` | Assumptions only | **Done** |
| M11 | Stress | `core/stress.ts` | `/plan/stress` | Scenario definitions | **Done** |
| M12 | Big Purchase | `core/bigPurchase.ts` | `/plan/purchase` | Purchase scenarios | **Done** |

**Package decision:** Domain logic is co-located in **`packages/core`**, not separate `packages/module-*`. Extract later only if a domain outgrows this.

---

## Shared contracts (`packages/core`)

Implemented (not merely conceptual):

- `NetWorthLine` / `NetWorthSnapshot` / `sumNetWorth` / `allocationByModule`
- `toNetWorthLines` helpers per domain (property, liabilities, equity, private, crypto, bank accounts, cash)
- Cashflow: `CashflowBook`, `projectCashPath`, `runSpendScenario`, regular vs scheduled items
- Big purchase: `compareBigPurchase`, presets
- Stress: `runStressTest`, `STRESS_PRESETS`
- Retirement: `projectRetirement`, `defaultRetirementAssumptions`
- Tax: `buildTaxForesightReport`, allowances, checklist
- Banking: `parseBankCsv`, `mapExternalCategory`, `categoriseAll` / keyword rules
- Alerts / coach: `buildHouseholdAlerts`, `buildCoachBriefing`
- Demo seeds: `buildDemoNetWorthSnapshot`, demo books per domain

Person tags: `alex` | `sam` | `joint`. Demo and Live use **separate storage keys**.

---

## Build order (historical — all complete through P8 local)

| Order | Module | Status |
|-------|--------|--------|
| 1 | M1 Markets | **Done** |
| 2 | M0 Shell + Demo | **Done** |
| 3 | M5 Property + M6 Liabilities | **Done** |
| 4 | M7 Cashflow + M12 Big Purchase | **Done** |
| 5 | M2 Equity + M3 Private | **Done** |
| 6 | M4 Crypto + M8 Tax | **Done** |
| 7a | Banking CSV (P6-lite) | **Done** |
| 7b | Open Banking TPP (P6-full) | **Deferred** |
| 8 | M11 Stress + M10 Retirement + M9 Coach + P8 polish | **Done** (local) |

---

## UI conventions

- Short entity labels in tables; full help in markdown (ellipsis kills long names).  
- Person chips: Alex / Sam / Joint / All.  
- Demo watermark when `dataMode === "demo"`.  
- Mobile: capture flows first; desktop: charts and scenarios first.  
- Capture = HL / notes for markets; **other domains have their own pages** (not only Capture).

---

## What must not leak across modules

| Forbidden | Why |
|-----------|-----|
| Markets importing Property types | Coupling; use `NetWorthLine` only |
| Coach receiving bank OAuth tokens | Security |
| Demo seed reading Live storage keys | Data bleed |
| Tax module writing trade lots | Single writer: Markets/Crypto own lots |

---

## Code mapping (v2.0)

| Path | Maps to |
|------|---------|
| `packages/engine` | M1 compute |
| `packages/core` | M0 contracts + M2–M12 + banking + categorise + alerts |
| `packages/web/src/pages/*` | All module UIs |
| `packages/web/src/lib/*Store.ts` | Live localStorage persistence per domain |
| `packages/web/src/lib/localDiskSync.ts` | Disk mirror for Live |
| `packages/web/src/lib/backup.ts` | AES-GCM encrypted backup |
| `packages/web/vite-plugin-local-store.ts` | Dev-only `/api/local-store` |
| `packages/api` | Prices + future auth/sync/OB proxy |
| `packages/core/tests/backtestExpenses.test.ts` | Monzo + Expense_Analysis backtest |

### Planning modules (M10–M12)

- **Do not own** primary holdings; they **read** net-worth + cashflow state.  
- Always label outputs **illustrative / educational**.  
- Demo seeds include sample retirement assumptions, a recession pack, and one big-purchase comparison.
