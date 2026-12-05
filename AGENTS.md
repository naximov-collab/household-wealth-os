# Agent notes — Household Wealth OS

## Read order (save tokens)

1. **This file** (prefs + workflow)
2. **On a Cloud Agent (Linux VM): [`docs/CLOUD_AGENT_HANDOVER.md`](docs/CLOUD_AGENT_HANDOVER.md)** — authoritative Linux run/test guidance (environment, deploy, gotchas)
3. **`docs/CODEMAP.md`** — feature → exact paths
4. Only the **1–3 files** CODEMAP points to
5. Product docs (`ARCHITECTURE` / `BLUEPRINT`) only for design questions — **not** routine fixes

## User preferences (always apply)

0. **Finish in one pass** — After the **narrow gate** is green (and UI smoke, when the UI changed): commit, deploy to `https://finances.example.com`, and push to GitHub. Do all three without waiting for separate “commit”, “deploy”, or “push” instructions. Deploy means root `npm run deploy` (build the web bundle, then `wrangler deploy` from `packages/api`), then confirm the new version id is live and `/` still 302s to the Access login. That custom domain is the only production surface; `workers.dev` and preview URLs stay off. Skip the Cloudflare deploy only when the change cannot show up on the site (docs, tests, or agent notes alone). Still commit and push those.
1. **Commit without asking** — Stage + commit as soon as the gate is green. Do not wait for “commit”.
1a. **Push to GitHub in the same pass** — `git push` to `github/main` (the upstream). If the work is on a PR branch instead, push that branch, open or update the PR, then **merge every open PR** for this work (mark draft PRs ready first if needed). Do not leave mergeable PRs sitting open unless Alex explicitly says to keep them as draft/review-only. Prefer squash merge unless the PR already specifies otherwise.
2. **Browser-test UI when the UI changed** — Real browser or headless Playwright on the **affected routes**. Builds alone are not enough for UI claims. Prefer scoped checks over full-suite smoke.
3. **Changelog + site version (standing)** — Enrich `packages/web/src/features/settings/lib/changelog.ts` whenever Alex can see or feel a change, and keep it current. The website version **is** `CHANGELOG[0]` (sidebar `vN`, `/whats-new`, Settings) and is baked at build time — production only shows a new number after that build deploys. A version bump with thin or empty notes is not enough: write what the household gained. Periodically review recent user-facing work and fill any missing notes before go-live so What’s new does not lag the live site. Skip docs, tests, and refactors with no user effect. Start a **new version block at the top** (and bump root `package.json`) when shipping a named release: patch for fixes, minor for a feature batch. Notes must not mention files, functions, or commit hashes.
4. **Usage before UX guesses** — When asked to optimise the app from how Alex uses it, read `data/local-persist/activity-log.json` (desktop) and/or have him open `/settings/activity`. Prefer time-on-page and repeated taps over anecdotes. Do not log or repeat amounts, search text, or account names from the log.
5. **Memory writes** — Durable Wealth OS facts go in the agent memory store. Do not append them to the system32 `MEMORY.md` dump.
6. **Docs are living guidance (adhere + maintain)** — The `docs/` set (this file, [`docs/CLOUD_AGENT_HANDOVER.md`](docs/CLOUD_AGENT_HANDOVER.md), [`docs/CODEMAP.md`](docs/CODEMAP.md), and the rest) is the source of truth for **how to work in this repo** — follow it. When your change makes any of it wrong (behaviour, paths, commands, environment, run/test steps), update the relevant doc **in the same change** and bump its `Last updated` so the next agent inherits accurate guidance.

---

## Token-efficient dev → test → commit (order matters)

Do **not** run full monorepo check + full browser smoke + long re-reads on every change.

### Loop

```
CODEMAP → edit 1–3 files → NARROW GATE → (UI smoke if needed) → COMMIT → DEPLOY → PUSH
         ↑________________ fix only if red ________________|
```

Optional full suite **after** commit, only when warranted (below).

### 1. Locate (cheap)

- Open CODEMAP row → read only those files (prefer `offset`/`limit` / grep, not whole 800-line pages).
- Do not list entire `src/` or re-open BLUEPRINT for bugfixes.

### 2. Edit

- Co-locate under `features/<domain>/`. Imports: `@/…`.
- Avoid drive-by refactors outside the task.

### 3. Narrow gate (fail-fast — run only what the diff touched)

| Diff touches | Minimum verify (stop if red) |
|--------------|------------------------------|
| `packages/web` only | `npm run build -w @investment-tracker/web` (+ `npm run test -w @investment-tracker/web` when `features/sync` or a file with a `.test.ts` neighbour changed) |
| `packages/engine` only | `npm run test -w @investment-tracker/engine` |
| `packages/core` only | `npm run test -w @investment-tracker/core` |
| `packages/api` only | `npm run test -w @investment-tracker/api` |
| engine + web | engine tests, then web build |
| core + web | core tests, then web build |
| exports added / removed | `npm run lint:dead` (knip) — must print nothing |
| docs / AGENTS only | no build (unless scripts referenced) |

**Do not** default to `npm run check` (typecheck of all five packages + every test suite).

Notes:

- `npm run …` works on Windows, macOS and Linux. `npm.cmd run …` (Alex's PowerShell habit) also works everywhere — Linux VMs carry a shim.
- Vite may print chunk-size warnings; treat **tsc errors** as real failures.
- Prefer one workspace command over root `check` when only one package changed.

### 4. UI smoke (only if UI behaviour/layout/forms/nav/toasts changed)

1. Reuse dev server if **:5173** already up — **do not** restart.
2. Smoke **only changed routes** (short Playwright snippet or targeted script).
3. Full `node scripts/smoke-ui.mjs` only for broad nav/settings/crypto/private flows or when unsure.
4. Ticker grouping: `node scripts/smoke-ticker-group.mjs` when that feature moved.

Skip browser for pure engine/core math, pure types, or docs-only.

### 5. Commit, deploy, push (early)

As soon as the **narrow gate** (+ UI smoke if required) is green, do these in order. Do not stop after the commit.

```bat
git add <relevant paths>
git commit -m "…"
npm run deploy
git push
```

Confirm the deploy’s version id and that `https://finances.example.com/` still 302s to Access. Skip `npm run deploy` only for docs, tests, or agent notes that do not change the site. Still push.

Do **not** hold the commit for a full monorepo suite or extra exploration.

### 6. Full suite (optional — after commit or on demand)

Run only when:

- Change spans **multiple packages** with shared contracts, or
- User asked `/check-work` / “full test” / pre-release, or
- Narrow gate is green but risk is high (import/sync/persistence).

```bat
npm run check
npm run lint:dead
npm run build -w @investment-tracker/web
```

---

## Layout (LLM-efficient)

```
packages/web/src/
  app/           entry + routes
  shell/         chrome (nav)
  shared/        reusable UI/utils
  features/<domain>/   page + lib + state + components
packages/core/src/     one file per domain math
packages/engine/src/   performance* split by concern
```

- Web imports: **`@/…`** → `packages/web/src/…`
- Target **&lt; ~400 lines** per file; extract helpers beside the page
- Persistence: every Live bag is a `listBag` / `defineBag` from `features/sync/bagStore.ts` (load, save with tombstones, clear, `onChange`). Never hand-roll `localStorage` JSON in a feature; contexts rehydrate with `useBagReload`.
- Dates: “today” is `currentDate()` / `currentMonth()` from core (local calendar). Do not write `new Date().toISOString().slice(0, 10)` — it lags a day after 11 pm in BST.
- No dead code: `npm run lint:dead` stays clean; delete rather than keep “for later”.

## Dev server

```bat
cd C:\Users\Alex\grok\Investments\app
npm run dev
```

Open **http://localhost:5173**. Shared Live disk while dev runs.

## Product docs

Human onboarding: `START_HERE.md`. Code map: **`docs/CODEMAP.md`**. User-facing version list: `packages/web/src/features/settings/lib/changelog.ts` (shown at `/whats-new`).
