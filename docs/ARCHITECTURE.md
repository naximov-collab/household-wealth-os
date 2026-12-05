# Architecture — Household Wealth OS

**Roadmap:** the roadmap (kept private) · **Modules:** [MODULES.md](./MODULES.md)  
**Last updated:** 2026-11-15 (**as-built**; phone alerts only for Scout "Trend broken" holdings)

---

## Principle

```text
Domain inputs (HL Excel / forms / bank CSV)
        ↓
  packages/core  (+ packages/engine for public markets)
        ↓
  NetWorthSnapshot · CashflowBook · BankingBook · tax inputs · scenario results
        ↓
  web shell (React pages, custom SVG charts, forms)
        ↓
  Persistence: localStorage bags (features/sync/bagStore.ts)
        ↓  features/sync/localDiskSync.ts
  Live: encrypted household blob in Cloudflare D1 via the Worker (/api/household)
  Dev:  data/local-persist/live-store.json via the Vite plugin (/api/local-store)
```

- **UI never owns cost-basis math** for markets — `packages/engine` does.  
- **Modules never call each other’s internals** — only shared contracts in `core`.  
- **Grok never invents trades** — only interprets structured JSON packs (coach v1 is rules-based).  
- **Demo and Live** use separate data namespaces.

---

## Stack (current)

| Layer | Choice |
|-------|--------|
| UI | Vite + React + Tailwind + React Router (`packages/web`) |
| Domain compute | Pure TypeScript (`packages/core`) |
| Markets engine | Pure TypeScript (`packages/engine`) |
| Charts | Custom SVG + `chartHover` (lightweight; no Recharts) |
| API | One Cloudflare Worker (`packages/api`, Hono): serves the built SPA, gates everything behind Cloudflare Access (RS256 JWT + email allowlist), stores the household blob in D1, proxies Yahoo quotes / FX / weekly history with Cache API TTLs |
| Hosting | **Production:** `https://finances.example.com` (Worker + D1, free tier). **Dev:** `npm run dev` + browser + disk mirror |
| Backup | Web Crypto AES-GCM + PBKDF2 (client-side) |
| AI | None in the product; coach is rules-based |

---

## Packages (as-built)

| Package | Role |
|---------|------|
| `packages/core` | Net worth, property, liabilities, cashflow, big purchase, equity, private, crypto, tax, stress, retirement, banking, categoriseSpend, alerts/coach, all demo seeds |
| `packages/engine` | HL parse, events, cost basis, lots/PAD, history merge, validate, performance/XIRR |
| `packages/web` | SPA: `src/features/<domain>/` (pages+lib+state+components), `shared/`, `shell/`, `app/`; persistence + multi-device sync under `features/sync/` |
| `packages/api` | Worker: static assets, Access gate, `/api/household*` (encrypted blob, optimistic lock), `/api/prices|quote|fx|history` (Yahoo proxy) |
| `packages/shared` | Shared tickers / constants |

**Not created:** separate `packages/module-*`. Logic stays in `core` until a domain needs isolation.

---

## Data flow

### Markets import (exists)

1. User uploads HL `.xlsx` (phone or desktop) on Capture.  
2. Client parses via engine.  
3. Events merge into per-person history (fingerprint dedupe).  
4. Positions + PAD lots recomputed.  
5. Prices from Worker (or skip if offline) mark market values.

### Net worth (exists)

1. Each domain exposes lines via `*ToNetWorthLines` helpers.  
2. Shell (`householdSnapshot`) sums assets − liabilities → Home hero + allocation.  
3. Live history optionally kept for sparklines where implemented.

### Cashflow scenario (exists)

1. User enters income/bills or imports bank CSV → averages.  
2. `projectCashPath` / `runSpendScenario` / `compareBigPurchase` project balances.  
3. Chart overlays baseline vs scenario; narrative string is “impact Y”.

### Banking P6-lite (exists)

1. User adds bank account on **Accounts**.  
2. Imports CSV (Monzo Name+Category preferred; generic Date/Description/Amount).  
3. `parseBankCsv` + `categoriseAll` (`force: false` keeps bank-native categories).  
4. Optional **Push to cashflow** for monthly bank-auto lines.  
5. Full Open Banking TPP: **not built** — see BLUEPRINT §8.8.

### Persistence and sync (exists)

```text
User edits
  → React context → domain store (features/<domain>/lib/*Store.ts)
  → one localStorage bag per domain: { ...body, version, updatedAt, deletedIds }
      (all built with listBag / defineBag in features/sync/bagStore.ts)
  → localDiskSync: debounced push of every shared bag (features/sync/syncKeys.ts)
      Live  → PUT /api/household  (browser gzips + AES-GCM encrypts with the household key
                                   fetched from /api/household/key; If-Match optimistic lock)
            One request per save: merge onto the copy this device last read or saved
            and PUT at once; a 409 (another device saved) downloads, merges, retries.
            ~1.5 s after open, householdCloud.warmCloudStore fetches the key + copy
            in the background so the first save is not key + download + upload.
            Self-written sections (valuation snapshots, crypto history) wait 6 s and
            ride along with the next save instead of chaining a second upload.
      Dev   → PUT /api/local-store (Vite plugin → data/local-persist/live-store.json)
Other device
  → polls /api/household/meta (45 s, visible tab only); pulls when updatedAt moved
  → bagMerge.ts unions list bags by id, honours tombstones, newer scalar wins
  → notifyRemoteSync(keys) → contexts rehydrate via useBagReload / bag.onChange
Settings → AES-GCM encrypted download / restore (client-side, password based)
```

Demo mode is a separate namespace and never writes a Live bag.

### Phone alerts (exists)

```text
Cron */5 7-20,22-23 UTC weekdays (one trigger; cronJobFor picks the job)
  07–20 on the hour → runScoutBrokenCheck: Scout weekly scan (scout_tape_scores.candle)
          × held symbols → kind "broken" not yet in scout_broken_notified
          → alerts row (trend-broken) + Web Push; recovered / sold names re-arm
  22–23 → tape refresh → overnight rules → alerts rows (listed, not pushed)
Web Push: Worker encrypts (RFC 8291) + signs (VAPID) → Apple / Google push service → sw.js → tap opens /markets/holding/:symbol or /markets/alerts
```

Symbols are labelled held / watch / closed / benchmark by the client sync (`PUT /api/symbols`, exact labels; unlisted held / watch drop to closed). Tape refreshes never relabel a row.

### Open Banking (Phase 6 full — future)

1. User consents via regulated TPP (hosted link).  
2. Tokens stored only on Worker.  
3. Balances/transactions pulled → liabilities + cashflow stores.  
4. User can edit categories and disconnect.

---

## Security architecture (short)

- Edge: Cloudflare Access in front of every route; only the two household emails pass. `workers.dev` and preview URLs are off.
- Worker re-verifies the Access JWT (RS256, `aud`/`iss`/`exp`, JWKS with rotation) and the email allowlist on every `/api/*` call.
- Household blob is encrypted in the browser (AES-GCM) with the household key the Worker hands to authenticated users (`HOUSEHOLD_DEK` secret); D1 only ever holds ciphertext.
- Demo isolation + watermark; encrypted client backup.
- Detail: [SECURITY.md](./SECURITY.md).

---

## Testing

| Area | Approach |
|------|----------|
| Engine | Vitest + golden positions from reference model |
| Core modules | Vitest per domain (`netWorth`, `cashflow`, `banking`, `stress`, …) |
| Web | Vitest on `lib/*.test.ts` (sync merge, bag stores, chart geometry, crypto history); Playwright smoke scripts in `scripts/` |
| API | Vitest with mocked D1 + Cache API (`packages/api/src/*.test.ts`) |
| Expenses backtest | `backtestExpenses.test.ts` vs `Investments/Expenses` (skips if files missing) |
| Dead code | `npm run lint:dead` (knip) |
| Demo isolation | Separate storage keys |

Golden file (markets): `packages/engine/tests/golden/positions.json`.  
Backtest notes: the expenses backtest notes (kept private).

---

## Outdated notes

- Earlier drafts mentioned Next.js for `packages/web`. **UI is Vite + React.**  
- Earlier blueprints listed future `packages/module-*`. **Actual layout is monorepo `core` + `engine` + `web`.**  
- “Open Banking required for spend automation” is **false** after P6-lite (CSV path).
- Earlier versions of this page called the Worker an “optional price proxy”. **It is the production host, auth gate and household store.**
