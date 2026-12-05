# Wealth OS API (Cloudflare Worker + D1)

One Worker serves the Vite SPA and a thin API. Household data is an **opaque AES-GCM blob** — this Worker never parses ledgers. The browser gzip-compresses before encrypt so the live book fits D1 Free’s 2 MB row limit.

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | Liveness (Access required) |
| GET | `/api/household` | Encrypted household envelope |
| PUT | `/api/household` | Store encrypted envelope (`If-Match` = previous `updatedAt`, or `*` when empty) |
| GET | `/api/household/key` | DEK after Access JWT |
| GET | `/api/prices?symbols=TSLA,ASML` | Batch Yahoo quotes + FX |
| GET | `/api/fx` | USD/GBP and EUR/GBP |
| GET | `/api/quote?symbol=TSLA` | Single quote |
| GET | `/api/history?symbol=BTC-GBP&range=5y&interval=1wk` | Closes as `[t, close]` — crypto uses `1wk`/`1mo`; Markets uses `1d` (ranges `1y`·`2y`·`5y`) |
| GET | `/api/tape?symbols=VWRL.L,VUAG.L&since=2024-01-01` | Synced daily OHLCV from D1 (`[day,o,h,l,c,v]`); cold miss fills a few symbols from Yahoo |
| GET | `/api/events?symbols=&withinDays=` | Upcoming earnings for up to 20 held/watched symbols (Yahoo calendar; 6-hour cache). |

`/api/*` requires a valid Cloudflare Access session. Hostname Access puts the JWT on `Cf-Access-Jwt-Assertion`; the Worker verifies it (AUD + team JWKS). `ctx.access` is only set in `wrangler dev`.

`/api/portfolio` is gone (plaintext snapshot).

## Free-tier posture (keep it this way)

Workers Free: 100k requests/day, 10 ms CPU per invocation, 50 subrequests per request. D1 Free: 5M row reads/day, 100k writes/day, 2 MB per row.

- **Static assets never invoke the Worker.** `assets.run_worker_first` is limited to `/api/*`, so page loads, JS chunks and images are free and unmetered. Do **not** enable `cache.enabled` (Workers Caching): it bills every asset request at the Worker rate and would serve `public` API responses from the edge before the Access check runs.
- **Sync is metadata-first.** Clients poll `GET /api/household/meta` (columns only, ~45 s while the tab is visible) and only download the ciphertext when `updatedAt` moved and another device wrote it. `PUT /api/household` checks `If-Match` against the same columns query — it never reads or parses the stored ciphertext (a 1.8 MB `JSON.parse` would eat the CPU budget).
- **Quotes are cached twice.** Per-isolate memory (2 min) plus the Cache API keyed on URL only. The Cache API drops `private`/`no-store` responses, so the stored copy is written as `public, max-age=120` while the browser always receives `private, max-age=120`; reads happen inside the handler, after Access. `/api/prices` accepts ≤ 40 symbols, tries one spark request first and caps the per-symbol fallback fan-out so a cold miss stays under the 50-subrequest limit. `/api/history` is one Yahoo subrequest (~30 KB for 5y × 1wk, returned as a few KB of pairs) cached for six hours; the browser only asks once a week per coin and stores the weeks in the household bag. Daily equity history uses a larger Yahoo body cap (512 KB) and is cached the same way.
- **Daily tape in D1.** Tables `symbols` and `bars` hold public Yahoo OHLCV only (no quantities or amounts). A weekday cron (`*/5 22-23 * * 1-5` UTC) refreshes the stalest 3 symbols per run; `/api/tape` serves the household series and can fill a cold miss for up to 3 symbols. Migrations live in `packages/api/migrations/` — apply with `npx wrangler d1 migrations apply wealth-os --remote` (and `--local` for dev).
- **Scout universe is bundled JSON plus one D1 overlay row.** `/api/universe` reads `packages/api/data/scout-universe-seed.json` (~1,200 index names) and merges RSI / drawdown / momentum from `scout_tape_scores` when the desktop job has published. Do not walk D1 bars or Yahoo for the full list (10 ms CPU). Refresh constituents with `npm run universe:refresh`; refresh scores on the home PC with `npm run scout:scores` or `Install-Scout-Scores.cmd`. The browser keeps the snapshot in IndexedDB for a day and revalidates after an hour. US growth/quality prefer `packages/api/data/fundamentals-us.json` from `npm run edgar:frames` (SEC Frames; repo script only). Scout smart-money also loads `packages/api/data/smart-money.json` from `npm run edgar:13f` (Berkshire / ARK / Baillie Gifford 13F-HR; repo script only).
- **Bodies are bounded.** Yahoo bodies are capped (256 KB chart / 512 KB spark and daily history) and `PUT` requires `Content-Length` ≤ 1.8 MB before the body is read.
- Observability logs sample 10% of requests (`head_sampling_rate`), well inside the free 200k events/day.

## Local web

`npm run dev` at the monorepo root still uses Vite + disk file. The Worker is not required.

## Deploy

```powershell
cd packages\api
npx wrangler d1 create wealth-os
# paste database_id into wrangler.jsonc
npx wrangler d1 migrations apply wealth-os --remote
# HOUSEHOLD_DEK is a 32-byte hex secret — never commit it
npm.cmd run deploy
```

Production URL: `https://finances.example.com` (Access-protected) — the only hostname. `workers_dev` and version preview URLs are disabled in `wrangler.jsonc` so there is a single front door for Access to cover; the Access app lists `finances.example.com` only (a dead hostname on the app breaks login — see the Access app hygiene note in [docs/CLOUD_AGENT_HANDOVER.md](../../docs/CLOUD_AGENT_HANDOVER.md)). Security posture and the household to-do list: [docs/SECURITY.md](../../docs/SECURITY.md).
