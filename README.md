# Household Wealth OS

Uses xAI Grok as one of its AI providers. **223 releases and 1,100 tests.** Built by Ivan with Grok Build / Grok Bot agents, Cursor and Claude.

**Status: in daily use since mid-August 2026** for a household's money, at a private, access-controlled address. Release 0.17.7 shipped on 4 December 2026.

Household Wealth OS is one place for a two-person UK household's whole financial picture:
- net worth;
- ISA, SIPP and general investment accounts, with exact UK cost basis;
- property and rental lets;
- debts and mortgages;
- bank cashflow;
- tax-year reports;
- planning.

Ivan built it because spreadsheets and bank apps each held one slice and nothing reconciled. It is a production web app on Cloudflare, behind single sign-on, with an AI layer that reads documents and explains numbers. A strict rule keeps code, not the model, in charge of every figure.

<p align="center">
  <img src="docs/screenshots/home-desktop.png" width="70%" alt="Home: household net worth (demo data)" />
  <img src="docs/screenshots/home-phone.png" width="22%" alt="Phone layout (demo data)" />
</p>
<p align="center">
  <img src="docs/screenshots/markets-desktop.png" width="46%" alt="Markets (demo data)" />
  <img src="docs/screenshots/sankey-desktop.png" width="46%" alt="Household money-flow Sankey (demo data)" />
</p>

*All screenshots use the built-in synthetic demo dataset. No real finances are shown.*

## What it does
- **Markets.**
  - Imports broker trade exports (Hargreaves Lansdown) and bank CSVs.
  - Rebuilds UK Section 104 pools, same-day and 30-day matching, corporate actions and takeovers.
  - Calculates realised and unrealised gains, XIRR and live prices.
- **Home and net worth:** assets minus debts across every module, for each person and for the household.
- **Property and lets:** equity, LTV, rental income and costs.
- **Cashflow, banking and Sankey:** categorised bank activity and a household money-flow diagram.
- **Tax:**
  - UK tax-year packs.
  - Receipts and statements read by AI, then checked line by line against the ledger (see below).
- **Plan:** stress tests, retirement path, big-purchase scenarios and a coach briefing.
- **Demo mode:** a full synthetic dataset, so the app can be shown without real data. That is what these screenshots use.

## Architecture

```mermaid
flowchart LR
  U[Browser / phone PWA] -->|Cloudflare Access SSO| W[Cloudflare Worker<br/>Hono API]
  W --> D1[(D1 SQLite<br/>household book)]
  W --> AI[Workers AI<br/>document reading]
  W --> CR[Coach relay<br/>pluggable LLM provider]
  CR -.-> XAI[xAI Grok]
  CR -.-> OTH[Workers AI / OpenAI /<br/>Gemini / Groq / Mistral / OpenRouter]
  subgraph Monorepo
    CORE[core<br/>domain types] --> ENG[engine<br/>pure calculations]
    ENG --> WEB[web<br/>React + Vite]
    ENG --> API[api<br/>Worker]
    SH[shared] --> WEB & API
  end
  MCP[wealth-mcp<br/>read-only MCP server] --> D1
```

- **`packages/engine`:** pure, deterministic finance maths. It has no I/O and is covered by golden-file tests built from a synthetic broker export (`data/samples/Demo.xlsx`).
- **`packages/core` / `shared`:** domain types and validation.
- **`packages/web`:** React + TypeScript + Vite PWA. It is feature-sliced (`markets`, `tax`, `sankey`, `property` and others).
- **`packages/api`:** a Hono app on a Cloudflare Worker with D1. Cloudflare Access JWTs are verified on every request. It also handles web-push notifications.
- **Stack:** TypeScript, React, Vite, Hono, Cloudflare Workers, D1, Workers AI, Vitest, npm workspaces.

## Where AI and Grok come in (verified in the code)
- **AI coach with a choice of provider** (`packages/api/src/coach.ts`, `aiProviderStore.ts`).
  - The coach explains the household's position from structured JSON packs.
  - Providers are swappable:
    - Workers AI (the default);
    - **xAI Grok (`api.x.ai`)**;
    - OpenAI, Gemini, Groq, Mistral, OpenRouter, or a custom endpoint.
  - Design rule from `docs/ARCHITECTURE.md`: *the model never invents trades; it only interprets structured JSON packs.*
- **Document reading for tax** (`packages/api/src/taxRead.ts`). A vision model on Workers AI reads receipts and statements into line items. *The model proposes; the code checks every line*: each item must reconcile against the ledger before it counts.
- **Agent access:** `scripts/wealth-mcp.mjs` is a read-only MCP server, so AI agents can query the household book without write access.

## How it was built and how it is run
Ivan directs the work and AI coding agents write most of the code. The repo shows this openly:
- **356 commits** between 3 August and 4 December 2026, on 42 separate days.
  - Commits by month: Aug 137, Sep 124, Oct 9, Nov 73, Dec 13.
  - Commits are by Ivan, plus Cursor agents. About 85 are co-authored by Claude and about 120 by Cursor agents.
- **`AGENTS.md`** sets the agent workflow: read `docs/CODEMAP.md` → change the smallest area → run the narrow test gate → commit → deploy → push. Every release must carry a changelog entry.
- **223 releases** in the in-app changelog, from 0.1.0 (7 August 2026) to 0.17.7 (4 December 2026). Each records what changed and why, and users see it in Settings.
- **Tests: 1,106 Vitest tests, 1,097 passing and 9 skipped.**
  - engine 257
  - core 213 (+9 skipped)
  - api 260
  - web 367
  - `npm run typecheck` is clean.
- **Deploys** are manual, with `npm run deploy` (Wrangler) after the test gate. A rollback tag exists for a bad release (`rollback/v0.6.2`).
- **Security:** Cloudflare Access in front of everything, JWT audience checks in the Worker, secrets only in Worker secrets, and no data in the repo. See `docs/SECURITY.md`.

## Running it locally
```bash
npm install
npm test            # all workspaces
npm run dev         # web on http://localhost:5173, then pick "Demo" data
```

## Privacy
This is a cleaned showcase copy of a private repo:
- names, emails, account numbers, holdings, balances, salaries and the production domain are replaced;
- the demo and test data are synthetic;
- the real app and its data stay private.

*Personal analytics software, not regulated financial advice.*
