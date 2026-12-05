/**
 * One sub-navigation pattern for every section (Money · Wealth · Ideas):
 * a single row of pills under the page title that scrolls sideways on a phone
 * and keeps the current page in view. Same tabs as the phone tab bar's sections.
 */

import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/shared/format";

type SectionTab = {
  to: string;
  label: string;
  /** Active only on this exact path (otherwise also on its children). */
  end?: boolean;
  /** Other paths that count as this tab — Net worth covers the areas it opens. */
  also?: string[];
  hint: string;
};

type SectionId = "money" | "wealth" | "research" | "tax";

/** Pages that sit behind "More tools", with the Ideas row lit. */
const MORE_TOOLS_PATHS = ["/markets/alerts", "/settings/policy", "/risk"] as const;

/** Wealth: Investments (holdings inside), Performance, Crypto, Net worth. Ideas: Ideas, Labs, More tools. */
const SECTION_TABS: Record<SectionId, readonly SectionTab[]> = {
  money: [
    { to: "/cashflow", end: true, label: "Calendar", hint: "Past months and the forecast by year, month and day" },
    { to: "/cashflow/history", end: true, label: "Categories", hint: "Search statements and see where the money went" },
    { to: "/cashflow/forecast", label: "Plan", hint: "Regular income, bills, planned events and a big purchase" },
    { to: "/accounts", end: true, label: "Accounts", hint: "Bank accounts, statement upload and spend" },
    { to: "/debts", end: true, label: "Debts", hint: "Mortgages, cards and other liabilities" },
  ],
  wealth: [
    { to: "/markets", end: true, label: "Investments", also: ["/portfolio"], hint: "What you own and what it is worth" },
    { to: "/performance", end: true, label: "Performance", hint: "How it has done against the market" },
    { to: "/crypto", end: true, label: "Crypto", hint: "Coins, their value and what each weekly chart says" },
    {
      to: "/assets",
      end: true,
      label: "Net worth",
      also: ["/property", "/equity", "/private"],
      hint: "Every area — property, ShareSave, private holdings, crypto — and the largest lines",
    },
  ],
  research: [
    { to: "/markets/scout", end: true, label: "Ideas", hint: "What to do this week" },
    { to: "/markets/labs", end: true, label: "Labs", hint: "Ways of picking shares, tested live" },
    { to: "/tools", end: true, label: "More tools", also: [...MORE_TOOLS_PATHS], hint: "Risk, strategy and alerts" },
  ],
  tax: [
    { to: "/tax", end: true, label: "Tracker", hint: "Income, expenses and the tax to set aside" },
    { to: "/tax/allowances", end: true, label: "Allowances", hint: "ISA, CGT and dividend headroom before 5 April" },
  ],
};

function tabActive(t: SectionTab, pathname: string): boolean {
  const hit = (p: string, exact?: boolean) =>
    pathname === p || (!exact && pathname.startsWith(`${p}/`));
  return hit(t.to, t.end) || (t.also ?? []).some((p) => hit(p));
}

/** The tab label for a path ("Portfolio"), for the desktop eyebrow. */
export function sectionTabLabel(pathname: string): string | null {
  for (const tabs of Object.values(SECTION_TABS)) {
    const t = tabs.find((x) => tabActive(x, pathname));
    if (t) return t.label;
  }
  return null;
}

export function SectionTabs({ section: asked }: { section: SectionId }) {
  const { pathname } = useLocation();
  const rowRef = useRef<HTMLDivElement>(null);
  // A tool page shows the Ideas row with "More tools" lit, wherever it lives.
  const section: SectionId =
    pathname === "/tools" || MORE_TOOLS_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
      ? "research"
      : asked;
  const tabs = SECTION_TABS[section];

  // Long rows scroll sideways on a phone; bring the current page into view.
  useEffect(() => {
    const row = rowRef.current;
    const active = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !active) return;
    const left = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
    row.scrollLeft = Math.max(0, left);
  }, [section, pathname]);

  return (
    <nav aria-label="Section pages" className="-mx-4 mb-4 md:mx-0">
      <div
        ref={rowRef}
        className="flex gap-2 overflow-x-auto px-4 pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => {
          const active = tabActive(t, pathname);
          return (
            <Link
              key={t.to}
              to={t.to}
              title={t.hint}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35 focus-visible:ring-offset-2 md:min-h-9 md:px-4",
                active
                  ? "bg-[var(--color-ink)] text-[var(--color-on-strong)] shadow-[var(--shadow-sm)]"
                  : "border border-[var(--color-line-strong)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
