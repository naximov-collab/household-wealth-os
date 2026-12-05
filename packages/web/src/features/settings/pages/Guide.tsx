/**
 * Household-facing guide — day-to-day Wealth OS + trading advisor loop.
 * Source of truth for prose also lives in docs/HOUSEHOLD_GUIDE.md.
 */

import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  InfoTip,
  PageHeader,
  SectionTitle,
} from "@/shared/ui";
import {
  HOUSEHOLD_GUIDE_DRIVE_URL,
  HOUSEHOLD_GUIDE_TITLE,
} from "@/features/settings/lib/householdGuide";

const linkClass =
  "font-semibold text-[var(--color-accent)] underline-offset-2 hover:underline";

function GuideLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={linkClass}>
      {children}
    </Link>
  );
}

export function GuidePage() {
  const driveUrl = HOUSEHOLD_GUIDE_DRIVE_URL.trim();

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader
        title={HOUSEHOLD_GUIDE_TITLE}
        subtitle="How we use Wealth OS day to day — with a clear path through the trading advisor."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="accent">Alex &amp; Sam</Chip>
            <Disclaimer variant="chip" />
          </div>
        }
      />

      {driveUrl ? (
        <p className="text-sm text-[var(--color-muted)]">
          Prefer a shareable copy?{" "}
          <a
            href={driveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            Open the Drive handbook
          </a>
          .
        </p>
      ) : null}

      <Card className="space-y-3">
        <CardHeader title="What this tool is for" meta="Net worth · markets · money · plan" />
        <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
          One place for household net worth, markets, cashflow, tax and planning —
          plus a disciplined markets assistant for the ISA and SIPP books. It helps
          you keep Live numbers honest, decide whether to act (with costs and
          your rules in view), scout calmly, and write decisions down before you
          trade.
        </p>
        <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
          It does not place orders or replace regulated advice.
          You still trade at Hargreaves Lansdown <InfoTip term="hlTrade" />.
        </p>
        <Disclaimer detail="You decide every action." />
      </Card>

      <section className="space-y-3">
        <SectionTitle title="Demo vs Live" hint="Never mix the two" />
        <Card className="space-y-3">
          <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
            <strong>Live</strong> <InfoTip term="liveMode" /> is real household
            data — imports and Strategy edits belong here.{" "}
            <strong>Demo</strong> <InfoTip term="demoMode" /> is a safe sample so
            you can practise Ideas, a holding page and Performance without
            touching real numbers.
          </p>
          <p className="text-sm leading-relaxed text-[var(--color-muted)]">
            Switch under{" "}
            <GuideLink to="/settings">Settings → Data mode</GuideLink>. Use the same
            site URL on every device; a different host is a different storage bucket.
          </p>
        </Card>
      </section>

      <section className="space-y-3">
        <SectionTitle title="Day-to-day" hint="A calm weekly rhythm" />
        <Card>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
            <li>
              <GuideLink to="/">Home</GuideLink> — net worth and{" "}
              <strong>Needs you</strong> <InfoTip term="needsYou" />.
            </li>
            <li>
              <GuideLink to="/markets">Investments</GuideLink> /{" "}
              <GuideLink to="/capture">Capture</GuideLink> — what you hold, prices and HL imports.
            </li>
            <li>
              <GuideLink to="/markets/scout">Ideas</GuideLink> <InfoTip term="scout" /> — the
              Market scan and this week&apos;s actions.
            </li>
            <li>
              Holding (from Investments or Ideas) — one answer, chart / price history{" "}
              <InfoTip term="tape" />, for and against <InfoTip term="steelman" />.
            </li>
            <li>
              <GuideLink to="/tools">More tools</GuideLink> — Risk, Strategy (deploy, conviction
              names, 30-day clock) and Alerts.
            </li>
            <li>Money pages — bank import, categories, cashflow, tax as needed.</li>
            <li>
              <GuideLink to="/settings">Settings</GuideLink> — encrypted backup when
              something important changed.
            </li>
          </ol>
        </Card>
      </section>

      <section className="space-y-3" id="trading-advisor">
        <SectionTitle
          title="Trading advisor"
          hint="Strategy → Ideas → Holding → HL → import"
        />
        <Card className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
            Stay in one loop. The advisor does not pick trades for you — it keeps
            your rules, costs, and the tested evidence in view so <em>you</em>{" "}
            decide calmly.
          </p>
          <pre className="overflow-x-auto rounded-lg bg-[var(--color-wash)] p-3 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
{`Strategy (calm rules)
    ↓
Ideas → Market scan candidates · This week
    ↓
Holding → one answer · for and against
    ↓
Trade at HL → import → Performance looks back`}
          </pre>

          <div className="space-y-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Plain words for the jargon
            </p>
            <ul className="space-y-2 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              <li>
                <strong>Price history</strong> <InfoTip term="tape" /> — daily price history
                for charts and rule checks.
              </li>
              <li>
                <strong>For and against</strong> <InfoTip term="steelman" /> — strongest
                opposing case before you decide.
              </li>
              <li>
                <strong>Ideas</strong> <InfoTip term="scout" /> — research desk for
                study candidates, not a buy page.
              </li>
              <li>
                <strong>Needs you</strong> <InfoTip term="needsYou" /> — short list of
                household items that deserve a look first.
              </li>
              <li>
                <strong>30-day rule</strong> <InfoTip term="pad" /> — days since
                each purchase, counting down to 30 days.
              </li>
              <li>
                <strong>Conviction</strong> — 0 to 100: how similar past cases on the Market
                scan did after costs, against all past top-ranked cases.
              </li>
              <li>
                <strong>HL trade</strong> <InfoTip term="hlTrade" /> — you place it at
                Hargreaves Lansdown; the app never does.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              1. Policy first
            </p>
            <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              Under{" "}
              <GuideLink to="/settings/policy">Investment policy</GuideLink>, set
              monthly deploy, conviction names (only these may use a swing slice), and
              the 30-day clock on each purchase. Core holdings stay long-term hold
              unless you opted a name into conviction swings. Change policy when the
              household agrees on rules, not mid-chart.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">2. Ideas: the Market scan</p>
            <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              Every night about 500 large shares across the US, UK and Europe are ranked on how
              much they rose over the last year. <GuideLink to="/markets/scout">Ideas</GuideLink>{" "}
              lists the top of that ranking you do not own, each with a conviction score out of 100
              and what similar past cases did, and says where each of your holdings stands. They are
              candidates to check, not advice. <GuideLink to="/markets/labs">Labs</GuideLink> shows
              how the list is doing live.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">3. This week</p>
            <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              Under the scan, and on Home, <strong>This week</strong> lists at most a few things to
              do: your own rules (buy back after a sale, the 30-day clock, the monthly tail) and any
              signal proven to work after costs. Mark each Done or Next week. &quot;All clear&quot;
              is a real answer.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">4. A holding</p>
            <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              A holding page gives one answer for the week, where the share stands in the Market
              scan, and the case for and against <InfoTip term="steelman" /> under Why. For a share
              you do not own it shows where it ranks. Lots and the price ticker are folded at the
              bottom; fix a wrong ticker there.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">5. Alerts</p>
            <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              <GuideLink to="/markets/alerts">Alerts</GuideLink> (under More tools) sends a phone
              notification when a share joins the Market scan list, when a holding falls to the
              bottom 30% for momentum, and when one of your own price rules fires. Add or remove
              price rules on the same page.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-[var(--color-ink)]">6. Trade at HL, then import</p>
            <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              Trade at Hargreaves Lansdown <InfoTip term="hlTrade" />, then Capture the HL export.
              Each purchase shows a 30-day clock <InfoTip term="pad" /> on the holding, and
              Performance looks back at how your own buys and sells did against the market.
            </p>
          </div>
        </Card>
      </section>

      <section className="space-y-3">
        <SectionTitle title="What good looks like" />
        <Card>
          <ul className="space-y-2 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
            <li>Monthly deploy happens without drama; wrappers fill in order.</li>
            <li>
              Swings are rare, sized to the opted-in slice, graded by share count after
              costs.
            </li>
            <li>Few trades: the list changes slowly, and most weeks are all clear.</li>
            <li>
              For and against is opened when a decision feels tempting — especially on
              conviction swings.
            </li>
            <li>Live stays accurate after each HL import; Demo is for demos.</li>
          </ul>
        </Card>
      </section>

      <Disclaimer detail="Wealth OS frames choices with your data and rules. You trade at HL." />
    </div>
  );
}
