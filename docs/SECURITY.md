# Security — Household Wealth OS

**Audience:** Alex & Sam (private household app)  
**Related:** the roadmap (kept private)  
**Last updated:** 2026-11-19 (read-only AI access server; phone alerts; household key incident)

This is personal software security guidance, not a formal penetration-test report.

---

## Audit 2026-09-01 — verified posture

Checked against the live Cloudflare account (Access API, zone settings, Worker
settings) and by black-box probes of every hostname the Worker answers on.

### Who can get in

| Layer | State |
|-------|-------|
| Cloudflare Access app `Wealth OS` | Covers `finances.example.com` only (2026-09-02: the workers.dev hostname was removed — see below). One allow policy: exactly two emails. No bypass, service-token or "everyone" rules; no service tokens exist on the account. |
| Identity provider | One-time PIN to the two mailboxes. The mailboxes **are** the second factor — keep MFA on both (see actions below). |
| Session | **24h** (was 30 days), HttpOnly, `SameSite=Lax`, binding cookie on. Re-login is an emailed PIN once a day per device. Relax with `session_duration` on the Access app if that proves too frequent. |
| Worker `/api/*` | Fails closed without a valid Access JWT: RS256 only, `aud`, `iss`, `exp`, `nbf`, app-token type, then the household email allowlist again. Mutations also need a same-origin `Origin` header. JWKS refetches once on an unknown `kid` (Cloudflare key rotation) with a 60s floor so forged tokens cannot make it fetch per request. |
| Hostnames | `workers_dev` and version `preview_urls` are **off** — the custom domain is the single front door. Preview URLs could never be covered by Access. **Incident 2026-09-02:** with workers.dev off, the Access app still listed `wealth-os.alex-doe-af6.workers.dev`; Access sets its cookie by redirecting through every hostname on the app, so the first re-login after the change landed on Cloudflare's "There is nothing here yet" page for the dead hostname. Fixed by removing that destination from the app (`self_hosted_domains` and `destinations` now `finances.example.com` only; `aud` unchanged). Rule: an Access app must list only hostnames that actually serve the Worker. |
| Bots / indexing | Everything 302s to the Access login page for anyone else; `X-Robots-Tag: noindex` on every response we serve. |

### What the data looks like at rest and in transit

- D1 holds one AES-256-GCM envelope (random 96-bit IV per write, gzip inside).
  The key is a Worker secret (`HOUSEHOLD_DEK`) handed only to an
  authenticated household member over HTTPS with `Cache-Control: no-store`,
  imported as a non-extractable `CryptoKey` and never persisted.
- **Phone alerts (2026-11-15):** `push_subscriptions` holds each device's push
  endpoint (a capability URL at Apple / Google / Mozilla) and its public
  encryption keys; `push_settings` holds the move threshold; `move_alerts_fired`
  holds `day|symbol|direction|step` keys. Payloads are encrypted to the device
  (RFC 8291) so push services see ciphertext only, and carry ticker, % move and
  public price — never holdings, amounts or owners. The Worker only POSTs to an
  allowlist of push hosts. VAPID signing key: Worker secret `VAPID_PRIVATE_JWK`;
  the `sub` claim is the site URL, not an email.
- **Incident 2026-09 → 2026-11-15:** the `HOUSEHOLD_DEK` secret stopped passing
  the 64-hex check (most likely a trailing newline from a PowerShell-piped
  `wrangler secret put`), so `/api/household/key` answered 503 and no device
  could save — data stayed only in each browser. Restored from the local key
  file; the Worker now trims the secret. Set secrets with a `cmd` redirect
  (`cmd /c "npx wrangler secret put NAME < file"`), not a PowerShell pipe. During
  the diagnosis the key value was printed once into an agent session log;
  rotating it would need a re-encrypt path the app does not have yet.
- Price quotes, the **daily market tape** (`symbols` / `bars`), and **alert rules /
  fired alerts** (`alert_rules` / `alerts`) are the only plain (non-encrypted)
  household-adjacent rows in D1. The tape is **symbols only** — Yahoo OHLCV; held coins from the Crypto page appear as chart tickers such as `BTC-GBP`, never with a quantity or value; alert
  rows store symbols and thresholds only — no quantities, amounts, owners or
  account names (Alex, investment assistant roadmap §13). Quotes remain the only
  thing in the Workers Cache API. Nothing household-related is ever logged
  (`console.*` is not used) — invocation logs (10% sample) hold URLs and
  status codes only.
- The browser keeps the working copy of the household in `localStorage` on the
  device. That is the design (local-first); protect the device with a lock and
  do not use the app on a shared computer.
- Static assets and `/api/*` both carry CSP (`script-src 'self'`, same-origin
  `connect-src`, `frame-ancestors 'none'`), HSTS (preload), `nosniff`,
  `no-referrer`, COOP/CORP. The SPA has no `innerHTML`/`eval` sinks and makes
  no third-party requests in production (CPI and benchmark history fall back
  to embedded data; live prices go through the Worker).
- Zone: Always Use HTTPS on, TLS 1.2 minimum with 1.3 on, Browser Integrity
  Check on. Repo is private; live data (`data/local-persist/*`, `.dev.vars`,
  `.env*`) is git-ignored; no committed secrets.
- Dependencies: `npm audit --omit=dev` is clean. SheetJS moved to 0.20.3 from
  the vendor CDN, closing the prototype-pollution and ReDoS advisories in the
  npm 0.18.x line (relevant because HL spreadsheets are parsed in the browser).

### Household actions the code cannot do (do these once)

1. **Replace the deploy API token.** The token agents deploy with
   (`winter-mouse-a882`) carries ~460 permission groups and never expires —
   enough to rewrite the Access policy itself. Create one with only
   *Workers Scripts: Edit*, *Workers Routes: Edit* (zone `example.com`),
   *D1: Edit*, *Account Settings: Read*, *Zone: Read*; put it in the Cursor
   Secrets panel as `CLOUDFLARE_API_TOKEN`; then roll the old one.
2. **Turn on 2FA for the Cloudflare account** (Profile → Authentication) and
   set *Enforce 2FA* on the account. The account is the root of trust for
   everything above.
3. **MFA on both mailboxes** (Proton and Gmail) — an emailed PIN is only as
   strong as the inbox. Optionally add Google as an Access identity provider
   for the Gmail address to get a hardware-key–backed login.
4. Optional, zone-wide (affects other `example.com` hostnames, so a household
   decision): enable **Bot Fight Mode**; enable **DNSSEC** at the registrar;
   turn off Cloudflare's managed `robots.txt`, which currently answers
   `Allow: /` in front of our `Disallow: /` (harmless — bots still hit the
   login wall, but it contradicts the intent).
5. Optional: an Access *Require* rule `Country = United Kingdom` blocks
   phished-PIN logins from abroad at the cost of locking you out while
   travelling.
6. Review Zero Trust → Logs → Access now and then: every login and denial is
   recorded there.

---

## Why this is high sensitivity

The app will hold:

- Investment holdings and cost basis  
- Property and mortgage details  
- Debt balances  
- Income and spending patterns  
- Eventually Open Banking tokens  

Compromise = full household financial picture.

---

## Threat model

| Threat | Example | Mitigation |
|--------|---------|------------|
| Device loss | Stolen phone with open session | Short session, idle lock, Access re-auth, remote revoke |
| Browser theft | Shared PC, leftover login | No long-lived secrets in `localStorage` for production Live; Access cookies |
| Phishing | Fake login page | Cloudflare Access / SSO; user education |
| Demo bleed | Screenshot of real NW in “demo” | Hard Demo/Live split; watermark; separate storage keys; tests |
| Cloud misconfig | Public R2 bucket | Private buckets; least privilege tokens; review checklist |
| Dependency supply chain | Malicious npm package | Lockfiles; minimal deps; review before add |
| Open Banking token leak | Tokens in client or logs | Tokens only on Worker; never log secrets |
| Insider / shoulder surf | Friend sees screen | Demo mode for show-and-tell |
| Backup theft | Exported JSON on USB | Passphrase-encrypted exports |

---

## Access control

| Control | Plan |
|---------|------|
| Who | Alex & Sam only |
| Edge auth | Cloudflare Access (email OTP or identity provider) |
| App | No public registration |
| Roles | Both full household access (v1); optional private notes later |
| Guest | **Not** on Live; use Demo deploy only |

---

## Data handling

### Live mode

- Production data behind Access.  
- Prefer server-side store (D1) once multi-device sync lands.  
- Until then: local device storage is a **single-device risk** — mitigate with encrypted export + careful device hygiene.  
- API keys (Yahoo already proxied; exchange/OB later) only in **Worker secrets**.

### Demo mode

- Separate storage namespace (`demo:*` keys / separate DB).  
- Synthetic seed only.  
- Persistent banner: **DEMO DATA — NOT YOUR FINANCES**.  
- Leaving Demo to Live requires confirmation (and Access if deployed). Settings asks before switching back to Live.  
- Demo deploy may be a separate Pages project with no Live bindings.

### Activity log

- On-device usage (pages, dwell, taps). Not in the encrypted household backup.  
- No amounts, search text, or account names. Optional local file `data/local-persist/activity-log.json` when the desktop server is running.

### Exports

- User-triggered.  
- Prefer **passphrase-encrypted** archive for full household dump.  
- Filenames for demo exports include `DEMO_`.

---

## Transport & storage

| Layer | Requirement |
|-------|-------------|
| Transit | HTTPS only |
| Rest (cloud) | Private D1/R2; field-level encryption for highly sensitive optional v2 |
| Rest (export) | User passphrase (AES-GCM via Web Crypto) |
| Secrets | `wrangler secret`; never commit; never `VITE_*` for private keys |

---

## Read-only AI access (local MCP server)

`scripts/wealth-mcp.mjs` lets Claude Code on Alex's PC read the household data
as the website shows it. Chosen over a remote MCP or a token API because it adds
no internet-facing endpoint and no new credential that opens the data remotely.

- **Transport:** stdio only (Claude Code starts it from
  `C:\Users\Alex\grok\Investments\.mcp.json`, outside the repo). No port.
- **Reads:** fixed `SELECT` statements (`scripts/lib/household-read.mjs`,
  `scripts/lib/market-read.mjs`) through this PC's signed-in wrangler. No tool
  takes SQL, a path or a key; a ticker argument must match a strict pattern before
  it is placed in a statement. Reference files come from a fixed list. Device push
  subscriptions are never read.
  No write tools exist. Decrypted data stays in memory (60 s cache); nothing
  plaintext is written to disk.
- **Key:** stored once by Alex with `scripts/wealth-mcp-setup.ps1` (hidden
  prompt, trimmed, 64-hex check, test-decrypt, pass/fail only) as a Windows
  DPAPI file `%APPDATA%\WealthOS\household-dek.dpapi`, readable only by his
  Windows account. Delete that file to switch access off; the website is unaffected.
- **Output:** sort codes, IBANs, card numbers and emails are masked. Audit log
  `%APPDATA%\WealthOS\ai-access.log` records time, tool and section name only.
- **Limits, stated plainly:** "read-only" covers the MCP tools. A Claude Code
  session on this PC also has a shell and wrangler and runs as Alex's Windows
  user, so it could open the key itself; that is a convention, not a wall.
  Anything a tool returns is sent to the model and kept in Claude Code's local
  transcript files in plain text. Summaries come first; raw sections only on request.
- **Not built:** phone / claude.ai access. That needs a remote MCP with OAuth on
  the Worker, serving decrypted data over the internet — a larger, weaker design.

## Open Banking (Phase 6)

- Use regulated TPP only.  
- Store refresh tokens encrypted at rest on Worker side.  
- Scope: read accounts/transactions (AIS), not payments unless later decided.  
- User can disconnect bank; tokens revoked.  
- Minimise transaction retention if user opts “balances only”.

---

## Application hygiene

- CSP headers on Pages/Worker responses where possible  
- Dependency updates for high-severity CVEs  
- No secrets in client bundles  
- Audit log: imports, mode switches, bank connect/disconnect  
- Idle timeout especially on mobile  

---

## Operational checklist (before “real money” reliance)

- [x] Cloudflare Access enabled for Live URL  
- [x] Demo and Live cannot read each other’s storage  
- [x] Demo markets / Capture / energy ROI use sample data only (no Live quotes, bills, or sync writes)  
- [x] Desktop Vite `/api/local-store` is same-network only (no `CORS *`, body cap)  
- [x] Watermark verified on all Demo routes  
- [x] No API secrets in frontend env  
- [x] D1 not publicly listable (Access + encrypted envelope)  
- [x] `/api/*` accepts hostname Access JWT (`Cf-Access-Jwt-Assertion`) or `ctx.access`; unsigned requests stay 403  
- [x] Worker also allowlists Alex & Sam emails (plus wrangler `dev@localhost`) after JWT / identity checks  
- [x] CSP + security headers on static assets and `/api/*`  
- [x] Authenticated market `/api/prices|fx|quote|history|tape` reach the browser as `Cache-Control: private`; the Worker keeps a `public` copy in its own Cache API (market data only, never household amounts)  
- [x] Access session 24h, binding cookie, `SameSite=Lax`; workers.dev + preview URLs off  
- [x] Unexpected Worker errors answer a bare JSON 500 with the security headers (no stack traces)  
- [ ] Encrypted backup tested restore  
- [ ] Session expiry tested on phone (now daily)  
- [ ] Deploy token replaced with a least-privilege one; Cloudflare account 2FA enforced  
- [ ] Open Banking: consent + revoke tested (when built)  

---

## Incident response (household-scale)

1. Revoke Cloudflare Access sessions.  
2. Rotate Worker secrets.  
3. Disconnect Open Banking consents at bank/TPP.  
4. Treat exports on lost devices as compromised; re-export after rotation.  
5. Rebuild Live from last known good encrypted backup if needed.

---

## Explicit non-goals

- SOC2 / enterprise compliance theatre  
- Public multi-tenant isolation (not a SaaS)  
- Storing full card numbers or banking passwords  
