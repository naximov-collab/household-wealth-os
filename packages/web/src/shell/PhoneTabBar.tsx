/**
 * R1a phone tab bar — Today · Money · Wealth · Research · More.
 * md+ hidden; drawer stays behind More / hamburger for the long tail.
 */

import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { cn } from "@/shared/format";
import { NavCountBadge } from "@/shared/ui/CountPill";
import {
  IconChart,
  IconGrid,
  IconHome,
  IconSpark,
  IconWallet,
} from "@/shared/icons";

function pathMatches(pathname: string, prefixes: string[], exact?: string[]): boolean {
  if (exact?.some((p) => pathname === p)) return true;
  return prefixes.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export function moneyTabActive(pathname: string): boolean {
  return pathMatches(pathname, [
    "/cashflow",
    "/accounts",
    "/debts",
    "/sankey",
  ]);
}

export function wealthTabActive(pathname: string): boolean {
  if (researchTabActive(pathname)) return false;
  return pathMatches(pathname, [
    "/markets",
    "/assets",
    "/performance",
    "/transactions",
    "/capture",
    "/equity",
    "/private",
    "/crypto",
    "/property",
    "/home-energy",
  ]);
}

/** Ideas, Labs, holding pages, and the More tools pages (Alerts, Strategy, Risk). */
export function researchTabActive(pathname: string): boolean {
  return pathMatches(pathname, [
    "/markets/scout",
    "/tools",
    "/markets/labs",
    "/markets/alerts",
    "/markets/holding",
    "/settings/policy",
    "/risk",
  ]);
}

function useHideForKeyboard(): boolean {
  const [hide, setHide] = useState(false);
  useEffect(() => {
    const isField = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      return el.isContentEditable;
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isField(e.target)) setHide(true);
    };
    const onFocusOut = () => {
      // Defer so tabbing between fields does not flash the bar.
      window.setTimeout(() => {
        if (!isField(document.activeElement)) setHide(false);
      }, 0);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return hide;
}

const TAB_CLASS =
  "relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 pt-1 text-[11px] font-medium leading-none transition-colors";

export function PhoneTabBar({
  attentionCount,
  moreOpen,
  onMore,
}: {
  attentionCount: number;
  moreOpen: boolean;
  onMore: () => void;
}) {
  const { pathname } = useLocation();
  const hide = useHideForKeyboard();
  const today = pathname === "/";
  const money = moneyTabActive(pathname);
  const wealth = wealthTabActive(pathname);
  const research = researchTabActive(pathname);

  return (
    <nav
      aria-label="Primary"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-line-strong)] bg-[var(--color-surface)] pb-[env(safe-area-inset-bottom)] md:hidden",
        "transition-[transform,opacity] duration-200 ease-out motion-safe-only",
        hide
          ? "pointer-events-none translate-y-full opacity-0"
          : "translate-y-0 opacity-100",
      )}
    >
      <div className="flex h-14 items-stretch">
        <NavLink
          to="/"
          end
          className={cn(
            TAB_CLASS,
            today
              ? "text-[var(--color-ink)]"
              : "text-[var(--color-muted)]",
          )}
        >
          <span className="relative inline-flex">
            <IconHome
              size={20}
              className={today ? "text-[var(--color-accent)]" : undefined}
            />
            {attentionCount > 0 ? (
              <span className="absolute -top-1 -right-2.5">
                <NavCountBadge count={attentionCount} />
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5",
              today && "bg-[var(--color-accent)] font-bold text-[var(--color-on-strong)]",
            )}
          >
            Today
          </span>
        </NavLink>

        <NavLink
          to="/cashflow"
          className={cn(
            TAB_CLASS,
            money
              ? "text-[var(--color-ink)]"
              : "text-[var(--color-muted)]",
          )}
        >
          <IconWallet
            size={20}
            className={money ? "text-[var(--color-accent)]" : undefined}
          />
          <span
            className={cn(
              "rounded-full px-2 py-0.5",
              money && "bg-[var(--color-accent)] font-bold text-[var(--color-on-strong)]",
            )}
          >
            Money
          </span>
        </NavLink>

        <NavLink
          to="/markets"
          end
          className={cn(
            TAB_CLASS,
            wealth
              ? "text-[var(--color-ink)]"
              : "text-[var(--color-muted)]",
          )}
        >
          <IconChart
            size={20}
            className={wealth ? "text-[var(--color-accent)]" : undefined}
          />
          <span
            className={cn(
              "rounded-full px-2 py-0.5",
              wealth && "bg-[var(--color-accent)] font-bold text-[var(--color-on-strong)]",
            )}
          >
            Wealth
          </span>
        </NavLink>

        <NavLink
          to="/markets/scout"
          className={cn(
            TAB_CLASS,
            research
              ? "text-[var(--color-ink)]"
              : "text-[var(--color-muted)]",
          )}
        >
          <IconSpark
            size={20}
            className={research ? "text-[var(--color-accent)]" : undefined}
          />
          <span
            className={cn(
              "rounded-full px-2 py-0.5",
              research && "bg-[var(--color-accent)] font-bold text-[var(--color-on-strong)]",
            )}
          >
            Ideas
          </span>
        </NavLink>

        <button
          type="button"
          onClick={onMore}
          className={cn(
            TAB_CLASS,
            moreOpen
              ? "text-[var(--color-ink)]"
              : "text-[var(--color-muted)]",
          )}
          aria-expanded={moreOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={moreOpen ? "Close more menu" : "More pages"}
        >
          <IconGrid
            size={20}
            className={moreOpen ? "text-[var(--color-accent)]" : undefined}
          />
          <span
            className={cn(
              "rounded-full px-2 py-0.5",
              moreOpen && "bg-[var(--color-accent)] font-bold text-[var(--color-on-strong)]",
            )}
          >
            More
          </span>
        </button>
      </div>
    </nav>
  );
}

/** Bottom padding so page content clears the fixed tab bar on phones. */
export const PHONE_TAB_BAR_PAD =
  "pb-[calc(3.5rem+max(1.5rem,env(safe-area-inset-bottom)))] md:pb-8";
