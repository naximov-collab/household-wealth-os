# Start here (plain English)

This project is your **Household Wealth OS** source code. You do not need to know Git deeply — this page is enough for day-to-day use.

**Household handbook:** the household guide (kept private) — how to use the app day to day, with a full section on the **trading advisor** (Scout → watch → Review → Holding Decide → journal → policy). The same guide is in the product at **Guide** (`/guide`), linked from Settings, What’s new and Coach. Shared Drive copy: [open the handbook](https://docs.google.com/document/d/13t5fYOndQh-UnbfL_sNr0upyKDWpJ-nhTNaG0GGVGM0/edit?usp=sharing).

## What is in this folder?

| Path | Meaning |
|------|---------|
| `packages/core` | Net worth, property, debts, cashflow, banking, tax, planning math |
| `packages/engine` | HL Excel brain: cost basis, PAD lots, XIRR |
| `packages/web` | The website — `src/features/*` by domain, `shared/`, `app/` |
| `packages/api` | Optional Cloudflare price proxy (not needed for daily use) |
| `docs/CODEMAP.md` | **Where code lives** (for AI + quick navigation) |
| `docs/` | Blueprint, modules, architecture, expenses backtest |
| `data/samples/` | Example HL Excel for tests |
| `data/local-persist/` | Live data disk mirror (created when you use the app) |

## One-time setup

1. Install **Node.js LTS** from https://nodejs.org (includes `node` and `npm`).  
2. Open PowerShell and go to this folder:

```powershell
cd C:\Users\Alex\grok\Investments\app
```

3. Install dependencies, run tests, and open the UI:

```powershell
npm install
npm run check
npm run dev
```

Then open **http://localhost:5173** in your browser.

**Always use the same URL** (preferably `http://localhost:5173`).  
`127.0.0.1` or a phone LAN IP is a *different* browser storage bucket.

### Where your data lives (no Cloudflare required)

| Layer | What | Survives restart? |
|-------|------|-------------------|
| Browser **localStorage** | Per-origin cache | Yes (same browser + same URL) |
| **Shared disk file** | Source of truth while `npm run dev` runs | Yes — shared by all devices |
| **Encrypted backup** | Settings → download JSON | Yes — you keep the file + passphrase |

Shared file path (created automatically):

`C:\Users\Alex\grok\Investments\app\data\local-persist\live-store.json`

**Multi-device (desktop + iPhone via Wi‑Fi or Tailscale):**

1. On the PC: `npm run dev` (leave it running).  
2. Desktop: `http://localhost:5173`  
3. Phone: `http://<PC-LAN-or-Tailscale-IP>:5173` (same port).  
4. All clients **merge into the same file** and poll every few seconds.  
5. Settings → **Shared Live sync** shows Connected · multi-device.

You do **not** need Cloudflare for day-to-day local use.

### Import your portfolio (Alex and Sam)

1. Open **Capture** in the app (**Settings → Live** first).  
2. Choose the owner tag: **Alex** or **Sam**.  
3. Upload that person’s HL ISA+SIPP Excel export.  
4. Switch tag and upload the other person’s file — both books **merge**.  
5. Add cashflow, property, debts, equity, private, crypto on **their own pages** (not only Capture).  
6. Prices: **Refresh prices** on Markets when needed.

### Import bank spend (Monzo / CSV)

1. **Accounts → Add account** (e.g. “Monzo”).  
2. **Import statement CSV** (Monzo export works; keeps Monzo categories).  
3. Review **Spend by category**.  
4. **Push to cashflow** for monthly bank-auto averages.  
5. Full NatWest PDF history: use `Expenses/Expense_Analysis.xlsx` or CSV export first — PDFs are not imported yet.  
   See docs/EXPENSES_BACKTEST.md (kept private).

Optional multi-device sync later: deploy `packages/api` to Cloudflare and set `VITE_API_URL`.

If tests pass, the engine matches the known-good numbers from your Excel model.

## Git in 5 commands

See **docs/GIT_CHEATSHEET.md (kept private)**. Short version:

```powershell
git status
git add .
git commit -m "Describe what you changed"
git push
```

(`git push` needs a GitHub remote set up once — ask your agent or follow the cheatsheet.)

## Secrets (API keys)

1. Copy `.env.example` to `.env`  
2. Put your xAI key: `XAI_API_KEY=...` from https://console.x.ai  
3. Never email or commit `.env`

## What is built vs next

Phased plan and as-built status: **docs/BLUEPRINT.md (kept private)** (v2.0).

**Built:** Home net worth, Markets (HL + trading advisor: Scout / Review / Journal / Holding Decide), Property, Debts, Cashflow, Big Purchase, Equity, Private, Crypto, Tax, Stress, Retirement, Coach/alerts, Bank CSV, local disk + encrypted backup, Demo mode. See the household guide (kept private).

**Next (typical):** Expense_Analysis xlsx import, learn-from-category-overrides, cloud multi-device sync, optional Open Banking TPP.

## Agent / contributor checks

- After code changes: commit with a clear message (user preference: do not wait to be asked).  
- After **UI** changes: verify in the browser when possible (Playwright smoke: `node scripts/smoke-ui.mjs` with `npm run dev` running). See **[AGENTS.md](./AGENTS.md)**.
