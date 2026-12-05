/**
 * Main menu (desktop rail + phone drawer). Short on purpose: each section
 * (Money · Wealth · Research) opens on its first page and carries its own row
 * of tabs (`shell/SectionTabs.tsx`), so the menu lists sections, not every page.
 */

import { type ComponentType } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/shared/format";
import {
  moneyTabActive,
  researchTabActive,
  wealthTabActive,
} from "@/shell/PhoneTabBar";
import { sectionTabLabel } from "@/shell/SectionTabs";
import {
  IconChart,
  IconClock,
  IconHome,
  IconList,
  IconReceipt,
  IconSettings,
  IconShield,
  IconSpark,
  IconSun,
  IconUpload,
  IconWallet,
} from "@/shared/icons";

type IconComp = ComponentType<{ size?: number; className?: string }>;

type NavLinkDef = {
  to: string;
  label: string;
  icon: IconComp;
  /** Highlight rule; defaults to this path and its children. */
  isActive?: (pathname: string) => boolean;
};

type NavSection = {
  id: string;
  title?: string;
  items: NavLinkDef[];
};

const SECTIONS: NavSection[] = [
  {
    id: "main",
    items: [
      { to: "/", label: "Today", icon: IconHome, isActive: (p) => p === "/" },
      { to: "/cashflow", label: "Money", icon: IconWallet, isActive: moneyTabActive },
      { to: "/markets", label: "Wealth", icon: IconChart, isActive: wealthTabActive },
      {
        to: "/markets/scout",
        label: "Ideas",
        icon: IconSpark,
        isActive: researchTabActive,
      },
    ],
  },
  {
    id: "plan",
    title: "Plan",
    items: [
      { to: "/plan/retirement", label: "Retirement", icon: IconClock },
      { to: "/plan/stress", label: "Stress test", icon: IconShield },
      { to: "/tax", label: "Tax", icon: IconReceipt },
      { to: "/home-energy", label: "Home energy", icon: IconSun },
    ],
  },
  {
    id: "more",
    title: "More",
    items: [
      { to: "/capture", label: "Import holdings", icon: IconUpload },
      { to: "/settings", label: "Settings", icon: IconSettings, isActive: (p) => p === "/settings" || (p.startsWith("/settings/") && p !== "/settings/policy") || p === "/whats-new" },
      { to: "/guide", label: "Guide", icon: IconList },
    ],
  },
];

function activeFor(item: NavLinkDef, pathname: string): boolean {
  if (item.isActive) return item.isActive(pathname);
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

/** No count badges here: the one number lives on the Today tab (see useNeedsYou). */
function NavItem({ item, onNavigate }: { item: NavLinkDef; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const active = activeFor(item, pathname);
  const Icon = item.icon;
  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] px-2 text-sm leading-tight font-medium transition-[background-color,color,box-shadow,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] md:min-h-9 md:text-[13px]",
        active
          ? "bg-[var(--color-accent-soft)] font-semibold text-[var(--color-ink)] shadow-[var(--shadow-nav-active)] ring-1 ring-[var(--color-accent)]/40"
          : "text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]",
      )}
    >
      <Icon
        size={15}
        className={cn(
          "shrink-0 transition-[color,transform] duration-200 group-hover:translate-x-px",
          active
            ? "text-[var(--color-accent)]"
            : "text-[var(--color-muted)] group-hover:text-[var(--color-ink-secondary)]",
        )}
      />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
    </Link>
  );
}

function SectionHeading({ title }: { title?: string }) {
  return (
    <div className="mt-2 mb-0.5" role="presentation">
      <div className="mb-1 h-px bg-[var(--color-line-strong)]" aria-hidden />
      {title ? (
        <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-muted)] select-none">
          {title}
        </p>
      ) : null}
    </div>
  );
}

export function NavSections({ onNavigate }: { onNavigate?: () => void; mobile?: boolean }) {
  return (
    <>
      {SECTIONS.map((section, idx) => (
        <div key={section.id} className="flex flex-col gap-px">
          {idx > 0 ? <SectionHeading title={section.title} /> : null}
          {section.items.map((item) => (
            <NavItem key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      ))}
    </>
  );
}

/**
 * Section · page labels for the current path, used as the desktop eyebrow
 * ("Wealth" above "Portfolio"). Returns [] for unknown routes.
 */
export function navTrail(pathname: string): string[] {
  if (pathname.startsWith("/markets/holding/")) return ["Ideas", "Holding"];
  const section = moneyTabActive(pathname)
    ? "Money"
    : researchTabActive(pathname)
      ? "Ideas"
      : wealthTabActive(pathname)
        ? "Wealth"
        : null;
  if (section) return [section, sectionTabLabel(pathname) ?? section];
  for (const s of SECTIONS) {
    for (const item of s.items) {
      if (activeFor(item, pathname) && s.title) return [s.title, item.label];
    }
  }
  return [];
}
