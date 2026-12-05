# Cloud Agent handover — Household Wealth OS

**Audience:** an AI coding agent (or human) picking this repo up on a **Linux** Cloud Agent VM.
**Read order:** [../AGENTS.md](../AGENTS.md) → this file → [CODEMAP.md](./CODEMAP.md) → the 1–3 files CODEMAP points to.
**Status:** living guidance — **adhered to** by agents and **kept current** in the same change whenever the environment or run/test steps move (see [../AGENTS.md](../AGENTS.md) preference 6).
**Last updated:** 2026-11-15

This repo is authored on **Windows** (`C:\Users\Alex\grok\Investments\app`). Cloud Agents run on **Linux**. This page is the bridge: what the environment does, how to run and test on Linux, and the gotchas that only show up off Alex's machine.

---

## TL;DR

- Node **20+** monorepo (npm workspaces): `core`, `engine`, `shared`, `web`, `api`.
- Dependencies install with plain `npm install`. The app is a Vite + React SPA.
- Dev server: `npm run dev -w @investment-tracker/web` → **http://localhost:5173**.
- No secrets are required for local dev or the UI. Everything runs local-first (see [ARCHITECTURE.md](./ARCHITECTURE.md)).

---

## `npm.cmd` (Windows habit) vs `npm` (everywhere)

Root `package.json` scripts call plain **`npm`**, which resolves correctly on Windows, macOS and Linux — `npm run check`, `npm run dev`, `npm run deploy` work as written on every platform. Alex's own shell habit (and older notes) is the Windows launcher **`npm.cmd`**, which does not exist on Linux, so the environment install drops a one-line shim on `PATH`:

```bash
# /usr/local/bin/npm.cmd
#!/usr/bin/env bash
exec npm "$@"
```

Both spellings therefore work on a Cloud Agent. Prefer `npm run …` in anything you write.

---

## Environment (repo-managed)

Configuration lives in the repository, so it follows branches and pull requests (highest precedence — a committed file overrides any dashboard config):

| File | Role |
|------|------|
| `.cursor/environment.json` | `install` script, a `web-dev` terminal running the dev server, and exposed port `5173`. Must validate against https://cursor.com/schemas/environment.schema.json — `ports` entries are `{ "name", "port" }` objects, not bare numbers; an invalid file stops **every** new agent on that branch from starting. |
| `scripts/cloud-agent-install.sh` | Idempotent: installs the `npm.cmd` shim (with a `~/.local/bin` fallback if `sudo` is unavailable), then runs `npm install`. |

Lifecycle split (keep it this way):

- **install** — `bash scripts/cloud-agent-install.sh`. Idempotent, must terminate. Dependency install + shim only. No servers, no tests.
- **terminals** — the Vite dev server, so its logs stay visible and it can be restarted.
- No **start** command is needed for day-to-day dev.

---

## Run & test on Linux (narrow gate first)

Follow the token-efficient loop in [../AGENTS.md](../AGENTS.md). Run **only what the diff touches**; do not default to the full `check`.

| Diff touches | Minimum verify |
|--------------|----------------|
| `packages/web` only | `npm run build -w @investment-tracker/web` (+ `npm run test -w @investment-tracker/web` when `features/sync` or a `lib/*.test.ts` neighbour changed) |
| `packages/engine` only | `npm run test -w @investment-tracker/engine` |
| `packages/core` only | `npm run test -w @investment-tracker/core` |
| `packages/api` only | `npm run test -w @investment-tracker/api` |
| engine + web | engine tests, then web build |
| core + web | core tests, then web build |
| deleted / added exports | `npm run lint:dead` (knip) — must print nothing |
| docs / config only | no build |

Full suite (only when warranted — cross-package, pre-release, or on request):

```bash
npm run check                        # typecheck all five packages, then every test suite
npm run lint:dead                    # knip: unused files, exports, dependencies
npm run build -w @investment-tracker/web
```

Expected baselines on a clean checkout:

- **engine** — ~120 tests pass (includes swing/clearance, A2 analytics/risk, A3a scout, A3c look-through, A3 events/fund_val, A4a review queue, and household alert copy).
- **web** — 231 tests pass; `oxlint` shows warnings only (no errors).
- **web build** — `tsc -b && vite build` succeeds (Vite may print chunk-size warnings; treat **tsc errors** as the real failures).
- **core** — ~182 pass, 9 skipped (cash-path and calendar fixtures pass an explicit `asOf` date so they do not drift with the calendar).
- **api** — tests pass (`npm run test -w @investment-tracker/api`): Access JWT/allowlist/CSRF, optimistic lock, quote cache, hardening, Scout universe seed.

### UI smoke

If UI behaviour/layout/forms/nav/toasts changed, verify in a real browser on the **affected routes** (reuse the dev server on `:5173` if it is already up). Broad flows: `node scripts/smoke-ui.mjs`. Ticker grouping: `node scripts/smoke-ticker-group.mjs`. Skip the browser for pure engine/core math, types, or docs.

---

## Known issues / non-obvious facts

- **Dev server hostnames:** `packages/web/vite.config.ts` allows `.ts.net` and `.local` only (`allowedHosts` must not be `true`). Localhost and IP addresses stay allowed by Vite. The on-disk household folder is on `server.fs.deny`, so it is only reachable through the local-store API.
- **`xlsx` comes from the SheetJS CDN, not the npm registry.** `packages/web` and `packages/engine` pin `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` because the npm line stops at 0.18.5 with open advisories. `npm install` needs outbound access to `cdn.sheetjs.com`; do not "upgrade" it back to a registry version.
- **`package-lock.json` drifts on install.** `npm install` may reconcile the lockfile `version` line to the current root version. It is cosmetic; leave it out of unrelated commits (`git checkout package-lock.json`).
- **Toolchain present:** Node `v22.x`, npm `10.x`. `engines.node` requires `>=20`.
- **Scout universe refresh:** `npm run universe:refresh` fetches Wikipedia / GitHub index lists and writes `packages/api/data/scout-universe-seed.json` (~1,200 names, one compact line). Needs egress. Do not re-enrich the full list from D1 inside the Worker (10 ms CPU). Demo Scout stays on the small in-app sample. The Scout UI **Recalculate on this device** button only reloads Demo seed or the IndexedDB snapshot and re-runs engine ranking in the browser — never trigger universe-refresh, EDGAR, or tape fan-out from that control (Cloudflare free-tier safe).
- **Scout tape scores (desktop, nightly):** `npm run scout:scores` (`scripts/scout-scores.mjs`) pulls Yahoo 1y daily bars on Alex's PC, writes RSI / drawdown / momentum / lastClose, a tape score `s` (sum of the real signal contributions, omitted when none passed), and — only when the inputs are real — two sparse session facts: a close in the top quarter of that session’s range on at least twice the prior-20 median volume while RSI is under 65 (`rangePosition` / `volumeVsMedian`, wire `p` / `x`), and a 10-session average range at most 60% of the prior-60 median (`tightRange`, wire `t`). Omit those keys when the bar is short, a high/low/volume is missing or filled from the close, volume is 0, or the last bar is not `sessionDay`. If the overlay has no `sessionDay`, publish neither fact. A new session drops carried facts from names that were not rescored. Upserts one D1 row (`scout_tape_scores`). `/api/universe` only serves that overlay — it parses the keys and does not compute them. Names missing from the overlay have `tapeReady: false` and `rsi: null` — do not fill RSI 50 / 15% drawdown / 0.5 momentum. `scoutFieldsFromBars` also returns unknown drawdown/momentum on short bars (same lie, desktop + enrich). Household-chart enrich does not pass `sessionDay`, so it does not invent these facts, and it does not replace published overlay RSI / drawdown / last close. The cash box says last night only when the tape session (or the list stamp, if there is no session day) is yesterday, and today only when the session day is today. An empty Scout set stays empty. A name with no measured lens fact is dropped from the shortlist. The Tape number is omitted when a published fact is not on the page; the name still ranks by the published number. Quality/growth carry `fundamentalsSource` (`frames` vs `seed`) only when that half was measured. `scripts/lib/frames-proxies.mjs` publishes null when the Frames inputs never arrived (do not leave the 0.5 start, and do not drop the row — a sector stamp must not fill the gap). A measured Frames growth figure is one period of revenue divided by assets (turnover); a computed 0.5 still counts. The engine scores only measured halves on every lens that reads quality or growth, and does not treat 0.5 as missing. The Scout UI IndexedDB key is `wealth-os-universe-v2` so older invented-tape snapshots are dropped. One-click Windows install: double-click `Install-Scout-Scores.cmd` (Task Scheduler daily at the time of install, currently 22:20 UTC, + logon catch-up). The installer must stay ASCII in `.ps1` strings (Windows PowerShell 5.1 misreads UTF-8 em-dashes as quotes). Wrangler 4 has no `--yes` on `d1 migrations apply` — the installer sets `CI=true`. D1 SQL statements cap ~100 KB; publish compact-rounds numbers as short keys (`r`/`d`/`m`/`c` lastClose, plus `p`/`x`/`t` only on passes, plus `f`/`b`/`q` when a fresh US Form 4 open-market buy passes) and drops `lastDay` (`--publish-only` re-upserts the local overlay). The same job adds that buy to `s`. Omit `f`/`b`/`q` when the file date is missing, more than 21 days before the overlay `asOf`, the buyer or purchase count is under 1, the symbol is not a US universe ticker, or `asOf` is missing or older than 7 days. The desktop job reads every universe Form 4 in that window (the search is already limited to 80 pages) and does not stop after a few hundred; a failed read is not published over the stored row. `--if-stale` still refreshes filings when the tape session is already covered. A first-time 13F name was checked on real consecutive-quarter diffs and was not shipped (29 fires, under the 30-fire rule). `npm run scout:filing-backtest` repeats that check and is not the nightly job. Smoke without Cloudflare: `node scripts/scout-scores.mjs --limit=3 --skip-publish`. Do not fan-out Yahoo from the Worker. Apply `packages/api/migrations/0005_scout_tape_scores.sql` with `npx wrangler d1 migrations apply wealth-os --remote` (the installer does this). After a successful tape publish the same hidden job runs `scripts/scout-brief-backtest.mjs --all`, then starts `scripts/scout-brief.mjs` quietly. A `--limit` smoke skips the backtest so it cannot replace the gates file. A failed check still starts the brief. That script writes the `brief` column on the same row (`migrations/0006_scout_brief.sql`) and the Worker only reads it.
- **Crypto in the weekly scan (0.7.7):** coins on the Crypto page count as holdings for the weekly candle read, the trend-broken push, the Ideas weekly list and the holding page. One rule names each coin's series: `cryptoChartSymbol` in `features/crypto/lib/cryptoPrices.ts` (`BTC` → `BTC-GBP`, `ETH` → `ETH-GBP`, else `<COIN>-USD`). `shell/HeldSymbolSync.tsx` sends those as `held` to D1 `symbols` on Live open (held names first, so the 120-name cap cannot cut a holding), and still waits for the HL book first so an early list cannot mark shares as sold. `scripts/scout-candle.mjs` reads that held list from D1 and fetches bars for held names the universe cache lacks (coins, and HL shares outside the universe, which now get the weekly read and alert too). The scan only sees a coin after the site has been opened once on Live and the next nightly run has published, so the trend-broken alert for a coin arrives at nightly cadence like the rest. The lenses, the retirement brief and the tape scores stay equity-only.
- **EDGAR Frames (US fundamentals):** `npm run edgar:frames` pulls SEC Frames for revenue / income / cash flow / assets and writes `packages/api/data/fundamentals-us.json`. Needs egress and a polite `User-Agent` with contact email. Never run Frames inside the Worker.
- **EDGAR 13F (smart money):** `npm run edgar:13f` pulls latest Berkshire / ARK / Baillie Gifford 13F-HR info tables into `packages/api/data/smart-money.json`. Same UA / egress rules; never in the Worker.
- **EDGAR Form 4 (insider buys):** `npm run edgar:insiders` scans open-market Form 4 purchases into `packages/api/data/insiders-us.json`. Open-market code-P buys are sparse; never in the Worker.

---

## Data, Demo/Live, and secrets on a throwaway VM

- **Local-first.** No Cloudflare, database, or network service is required to run or demo the app. Details: [ARCHITECTURE.md](./ARCHITECTURE.md) (local persistence) and [DATA_SOURCES.md](./DATA_SOURCES.md).
- **Disk mirror** while the dev server runs (Linux path): `data/local-persist/live-store.json`. On Alex's machine this is under `C:\Users\Alex\grok\Investments\app\data\local-persist\`.
- **Demo vs Live** are separate storage namespaces (Settings → Data mode). A Cloud Agent VM is disposable, so **Live** is safe to use for testing writes; Demo carries populated synthetic data behind a persistent watermark. Never mix the two and never log or repeat real amounts/account names — see [SECURITY.md](./SECURITY.md).
- **Coach in Vite:** `POST /api/coach` is stubbed with a clear JSON error (Worker not running locally). Production relays through the Worker; the web client maps NetworkError / failed fetch to a Settings-oriented message.
- **Scout steelman news in Vite:** the local-store plugin also serves `GET /api/news?symbol=` (Yahoo RSS) so steelman headlines work without wrangler. Production uses the Worker route (Yahoo first, Google News fallback; soft empty on failure — no raw 5xx to the UI).
- **Secrets:** none are needed for dev or the UI. Deploy-time and Worker secrets are listed under *Deploying to Cloudflare* below. Never commit `.env` or keys; never expose private keys via `VITE_*`.

---

## Deploying to Cloudflare (Worker + D1)

`packages/api` is one Cloudflare Worker (`wealth-os`) that serves the built SPA **and** the `/api/*` endpoints, bound to D1 database `wealth-os` and custom domain `finances.example.com`. Config: `packages/api/wrangler.jsonc`. Details: [../packages/api/README.md](../packages/api/README.md).

**Enable deploys** by setting these as environment **secrets** (wrangler reads them automatically — no code change needed):

| Secret | Needed for | Notes |
|--------|-----------|-------|
| `CLOUDFLARE_API_TOKEN` | Auth for any deploy | Scopes: Workers Scripts:Edit, D1:Edit, Account Settings:Read, plus Workers Routes:Edit + Zone:Read for the `example.com` zone (custom domain). |
| `CLOUDFLARE_ACCOUNT_ID` | Disambiguation | Only required if the token can reach more than one account. |
| `HOUSEHOLD_DEK` | Functional `/api/household*` | 32-byte hex Worker runtime secret; set with `npx wrangler secret put HOUSEHOLD_DEK`. Not required to publish, but the encrypted-envelope endpoints won't work until it exists. |
| `VAPID_PRIVATE_JWK` | Phone alerts (`/api/push/*`, Scout trend-broken cron) | EC P-256 private JWK (`kty`,`crv`,`x`,`y`,`d`) that signs Web Push; generate with WebCrypto, keep the file git-ignored (`.vapid-private.jwk`), set with `cmd /c "npx wrangler secret put VAPID_PRIVATE_JWK < .vapid-private.jwk"`. Replacing it invalidates every phone subscription (each device must turn alerts on again). Without it `/api/push/key` is 503 and no notification is sent. |

Deploy needs the web bundle first (the Worker's `assets.directory` is `../web/dist`), and egress must reach `api.cloudflare.com` (Cloud Agent egress is allow-all by default).

```bash
# 1. Verify auth + config without publishing (safe; no creds needed for dry-run)
npx wrangler whoami                       # confirms the token/account
npm run build -w @investment-tracker/web  # produce packages/web/dist
cd packages/api && npx wrangler deploy --dry-run --outdir /tmp/wr-dryrun

# 2. First-time / schema changes — apply wrangler D1 migrations (household + market tape)
npx wrangler d1 migrations apply wealth-os --remote

# 3. Publish to production (finances.example.com) — a real production mutation
npm run deploy                # from repo root: build:web + wrangler deploy
```

**A real `wrangler deploy` publishes to the live household site — do not run it unless explicitly asked.** Verifying deploy capability (`whoami` + `--dry-run`) is safe and does not mutate production. Applying a migration to the remote database also counts as a production change.

When Alex says **"deploy"**, **"push to Cloudflare"** or **"publish"**, he means exactly this: the latest version of the site live at `https://finances.example.com`. Always build the web bundle first, deploy from `packages/api`, then check `npx wrangler deployments list` shows the new version at 100% and `curl -sI https://finances.example.com/` still returns a 302 to the Access login. The Worker also runs a weekday evening cron (`*/5 22-23 * * 1-5` UTC) that refreshes the stalest few tape symbols in D1.

**Access app hygiene.** The Access application `Wealth OS` must list **only** hostnames that actually serve the Worker. Access sets its cookie by redirecting through every hostname on the app (`/cdn-cgi/access/authorized`); a hostname with nothing behind it (for example the workers.dev name after `workers_dev: false`) breaks the login for everyone with Cloudflare's "There is nothing here yet" page. Check with `GET /accounts/{account}/access/apps` — `self_hosted_domains` and `destinations` should both be just `finances.example.com`.

## Git / PR workflow for Cloud Agents

- Work on a feature branch; commit early once the narrow gate (plus UI smoke if the UI changed) is green — do not wait to be asked. Keep commits small and message-clear. Human-facing loop: GIT_CHEATSHEET.md (kept private).
- Do not force-push, amend, or switch branches unless asked. Do not commit temporary debug code, live dumps, or `.env`.
- Keep the **changelog + site version** current whenever Alex can see or feel a change: `packages/web/src/features/settings/lib/changelog.ts` (shown at `/whats-new`). Skip pure docs/tests/refactors. See [../AGENTS.md](../AGENTS.md) for the full standing preference.

---

## Doc map

| Doc | What it covers |
|-----|----------------|
| [../AGENTS.md](../AGENTS.md) | Agent preferences + the dev→test→commit loop (**start here**) |
| [CODEMAP.md](./CODEMAP.md) | Feature → exact file paths (read before editing) |
| the roadmap (kept private) | Product roadmap / phased plan (design questions only) |
| INVESTMENT_ASSISTANT_ROADMAP.md (kept private) | Markets as a trading / research assistant — stages A0–A6; QW3a/1/2 + A1a shipped (v0.5.23); next A1b; phone activity-log reading (§9.0) and phone-first screen specs (§9.8) |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Stack, packages, data flow, persistence |
| [MODULES.md](./MODULES.md) | Per-domain module breakdown |
| [DATA_SOURCES.md](./DATA_SOURCES.md) | Manual → file → API import doctrine per domain |
| [DESIGN.md](./DESIGN.md) | UI/UX conventions |
| [SECURITY.md](./SECURITY.md) | Threat model, Demo/Live isolation, secrets handling |
| [PAD_RULES.md](./PAD_RULES.md) | Purchase-and-disposal (lot) rules for markets |
| [SIGNALS.md](./SIGNALS.md) | Markets insight signals |
| the expenses backtest notes (kept private) | Bank-CSV categorisation backtest notes |
| GIT_CHEATSHEET.md (kept private) | Plain-English git loop |
