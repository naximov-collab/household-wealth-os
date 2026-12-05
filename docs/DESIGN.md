# Design system — Household Wealth OS

**Status:** Active — "Ledger" theme (2026-09)  
**Last updated:** 2026-11-16 (dark mode, colour meaning, plain names — v0.7.5)
**Reference language:** Modern fintech dashboards — deep-ink navigation rail, airy cool-grey canvas, white cards on hairlines, one teal accent, tabular money.  
**Stack:** Vite + React + Tailwind 4 tokens + in-house primitives (`packages/web/src/shared/ui`).

---

## Principles

1. **Rail dark, canvas light** — the navigation rail (sidebar, phone header, drawer) is deep ink; the canvas is a light cool grey and content cards are white. Nothing else is dark.
2. **Hierarchy by type** — page titles are large and bold; section labels are uppercase; money is heavier than the chrome.
3. **Soft geometry** — 8–16px radii; pills for filters and active nav.
4. **Money is the hero** — tabular numbers; large figures; soft green/red deltas.
5. **Depth is quiet but present** — cards use a clear border and a soft shadow on a lightly tinted canvas; active nav is a teal wash with a teal icon. Category spend adds a bold proportional colour bar.
6. **Accessible** — AA contrast; colour never the only status cue.
7. **Mobile first-class** — dense drawer (~36px rows); 44px chrome targets (hamburger/close); safe areas; stacked metrics.

---

## Tokens (CSS `@theme` in `index.css`)

| Role | Token | Value |
|------|--------|--------|
| Canvas | `--color-canvas` | `#F3F4F7` (light cool grey) |
| Rail | `--color-sidebar` | `#0B1220` (deep ink; `.nav-dark` scope re-points every token inside the rail) |
| Surface | `--color-surface` | `#FFFFFF` |
| Surface muted | `--color-surface-muted` | `#F2F4F7` |
| Ink | `--color-ink` | `#0B1220` |
| Secondary ink | `--color-ink-secondary` | `#3B4757` |
| Muted | `--color-muted` | `#6B7686` |
| Line | `--color-line` / `-strong` | `0.07` / `0.12` alpha |
| Brand | `--color-brand` | `#0F766E` (logo tile; never re-themed) |
| Accent (focus, selected) | `--color-accent` | `#0F766E` light · `#5EEAD4` inside the rail |
| Positive / negative / warn / info | `--color-*` + `-soft` | `#067647` / `#D92D20` / `#B7560B` / `#175CD3` with calm soft tints |
| Washes | `--color-wash-*` | opt-in emphasis fills for cards (`MetricCard tone=`); default cards are white |
| Card radius | `--radius-card` | `16px` |
| Card shadow | `--shadow-card` | hairline + low diffuse shadow |

**CTAs:** Primary buttons use **ink** fill (not teal). Teal is brand wordmark, focus rings, and soft selected states.

**Legacy:** `--color-rail*` aliases map to the light sidebar so older classes still resolve.

---

## Typography

| Role | Spec |
|------|------|
| Font | Inter / system-ui |
| Page title | 26–34px bold, tight tracking (`--text-page` / `--text-page-lg`) |
| Section | 15px semibold ink (sentence case) |
| Overline / label | 11px medium muted |
| Body | 14px secondary ink |
| Metric | 20px quiet / 26px default / 32–36px lead (`--text-metric-quiet` / `--text-metric` / `--text-metric-lead`) |
| Hero (page-level) | 36–48px bold tabular (`--text-hero` / `--text-hero-lg`) |
| Table | 13px body, 11–12px headers |

---

## Components (`@/shared/ui`)

| Primitive | Use |
|-----------|-----|
| `Button` | primary (ink), secondary, ghost, danger |
| `Card` / `CardHeader` | White elevated panels; default padding `px-3.5 py-3` (`sm:px-4 sm:py-3.5`). List-row cards (Portfolio, Transactions) use `px-3.5 py-2.5`. |
| `MetricCard` / `MetricStrip` | Icon tile + label + money + delta. `weight="hero"` is the page answer; `weight="quiet"` recedes. Section gap `--space-section`, card gap `--space-card-gap`. |
| `StatDelta` | Soft +/− chips |
| `PageHeader` / `PageTitle` | Title + actions |
| `FilterBar` | Horizontal pills |
| `Chip` | Status / neutral badges |
| `Money` | GBP formatting + tone |
| `ProgressBar` | Thin track fills |
| `AvatarMark` | Letter tile for entities |
| `IconTile` | Soft coloured icon square |
| `EmptyHint` / `EmptyState` | Calm empty copy (optional icon) |
| `SectionTitle` | Accent-mark section heading + optional hint |
| `CompareSplit` | Dual-series bar (income vs spend, assets vs debts) |
| `Skeleton` | Loading placeholders |

Forms: `Field`, `inputClass` from `@/shared/FormFields` (14px text on md+; under 768px every field is 16px from the iPhone block at the end of `index.css`, which stops iOS focus-zoom without `maximum-scale` — pinch-zoom stays on).

Charts: custom SVG + `chartHover` — not Recharts.

Motion (`@/shared/motion`, CSS in `index.css`) — inspired by [Beautiful UI](https://beautiful-ui-five.vercel.app/), CSS-only (no Worker cost):
- `PageEnter` soft page rise, `FadeIn` / `Stagger` sections
- Phone drawer spring slide, filter-pill press, toast rise-in
- Loaders: dots · orbit · drive (pixel grid) + `PageLoader`
- Card hover lift, progress bar grow, shimmer skeletons
- All gated by `prefers-reduced-motion`

---

## Shell

- **Desktop:** 236px deep-ink rail, translucent active pill with teal icon, uppercase section overlines, Live/Demo footer panel. A `Wealth · Markets` eyebrow sits above each page title.
- **Mobile:** Deep-ink sticky header + full-height ink drawer (same IA, dense ~36px rows so the full tree fits). Hamburger and primary chrome stay 44px. **Phone tab bar (R1a):** five tabs (Today · Money · Wealth · Research · More), 56px + safe-area, hides while a text field is focused; More and the hamburger open the long-tail drawer.
- **Demo:** One slim amber line above the rail header; never mixes with Live storage.

---

## Module → icon colour

| Module | Soft tile |
|--------|-----------|
| Markets | blue / info-soft |
| Property | amber / warn-soft |
| Cashflow | teal / accent-soft |
| Debts | rose / negative-soft |
| Crypto | violet |
| Equity | indigo |
| Tax | slate |
| Plan | emerald / positive-soft |

---

## Mobile checklist

- Breakpoints: md = sidebar; metrics 1 → 2 → 4 cols
- Touch: drawer rows ~36px (dense); every other tap target ≥ 44px on phones (inline text links get it from padding in the `index.css` iPhone block; `InfoTip` is 44px); table horizontal scroll + list rows where needed
- Text: nothing under 12px on a phone (`text-[9–11px]` lift to 12px under 768px; chart ticks 11px via `CHART_TYPE`)
- Inputs: 16px under 768px — no iOS focus-zoom; never add `maximum-scale` to the viewport
- Home Screen app: status bar is `black-translucent`, so the phone header and drawer pad `env(safe-area-inset-top)` in rail ink; icon is `public/apple-touch-icon.png` (180px, full-bleed — iOS rounds it)
- Density: a phone page leads with its answer. Secondary sections go in `PhoneFold` (`@/shared/PhoneFold` — renders normally on md+, one tappable row on phones); long lists cap at ~3 with Show more; one chip per card, not a row of jargon chips

---

## Dark mode

Shipped in v0.7.5. Follows the device setting (`prefers-color-scheme: dark`, block at the end of `index.css`): the same tokens with dark values; the rail stays as it is. Rules: never hard-code `text-white` or `bg-white` on a token background — text on ink / accent / red fills uses `--color-on-strong` (white in light, ink in dark); chart grids use the neutral greys in `chartTokens.ts`.

## Colour meaning

Green and red mean money or prices going up or down, nothing else. Amber means worth a look. Status (ready, past 30 days, loaded) is neutral or the teal accent. Negative numbers use a true minus (`withMinus` in `shared/format.ts`, already inside `gbp`, `pct` and `Money`).

---

## Writing (copy standard)

Voice: a calm, plain-English colleague talking to the household — not a bank, not a dev console.

| Element | Rule | Example |
|---------|------|---------|
| Page title | Noun, sentence case, ≤ 3 words | `Bank accounts`, `Stress test` |
| Page subtitle | One sentence, what the page answers, ends with a full stop. No product-status notes. | `How much room the household has if markets, rates, or income turn.` |
| Card title | Sentence case noun phrase, no trailing punctuation | `Asset allocation` |
| Card meta | Short qualifier, no full stop, `·` between parts | `By module · debt mix` |
| Metric label | What the number is, in words a non-expert knows; put the definition in an `InfoTip`, not the label | `Cash runway` + tip |
| Button | Verb + object, sentence case, ≤ 3 words; never `OK`, `Submit`, `Yes` | `Add account`, `Save changes`, `Delete debt` |
| Destructive | Name the thing and the consequence in the confirm | `Delete Monzo Flex? Its 3 instalments go too.` |
| Empty state | What is missing + the one action that fills it | `No debts yet. Add a mortgage, card, or loan to see payoff.` |
| Toast | Past tense, what changed, ≤ 8 words | `Account saved`, `3 transactions re-tagged` |
| Error | What went wrong + what to do, no codes | `Could not reach the price feed. Showing last saved prices.` |
| Alert / Review row | What happened + why we told you + what to do. Never a standalone jargon chip (`Drawdown`, `Ready to look`) without that trio. | `AXON is 36% below its year high.` / `You asked to be told.` / `Open the chart and decide.` |

Vocabulary (v0.7.3+, use these in all copy; code names, routes and storage keys keep the old words):

| Say | Not |
|-----|-----|
| Ideas | Scout |
| For and against | Steelman |
| Price history / prices | Tape |
| Match | Fit |
| Decisions / log a decision | Journal |
| 30-day rule | PAD |
| Investments (the Wealth tab) | Markets |

Rules:

- **The 30-day rule in the app** (was “PAD in the app”). The 30-day purchase clock is the in-app PAD surface. Do not nag to request work clearance.
- **Say it once.** The Demo banner already says the data is synthetic; pages do not repeat "Demo … read-only" in their subtitle. A card's meta does not restate its title. A label does not repeat the section heading.
- **Explain, don't abbreviate.** First use of XIRR, TWR, APR, LTV, PAD, SIPP, ISA, BTL, BNPL, CPI, runway, 4% rule gets an `InfoTip term="…"` from `@/shared/glossary`. Expand `HL` to `Hargreaves Lansdown` in copy.
- **No product internals.** No "module scaffold", "phase 6", "blueprint", "localStorage", "engine", "roadmap", file names, or function names in the UI.
- **One disclaimer wording.** `Educational, not advice.` as a neutral `Chip` or footer line — never inside a subtitle sentence.
- **Numbers.** `£` with thousands separators; `/mo`, `/yr` as suffixes; `%` closed up; en dash `–` for ranges; `−` for negatives comes from `Money`.
- **Mode words.** `Live` and `Demo` are proper nouns for the two modes. "Switch to Live" (not "go live", "real mode").
- **People.** First names (`Alex`, `Sam`) and `Joint`/`Household`; never "user".
- **Tense.** Present for state (`3 alerts need a look`), past for confirmations (`Saved`).

---

## Quality bar

Screens must feel intentional at **1440px** and **iPhone (390px)** width; tabular numbers; no neon retail chrome; no heavy UI kits.
