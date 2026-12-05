import { Suspense, useEffect, useId, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { UnsavedBanner } from "@/shell/UnsavedBanner";
import { ActivityTracker } from "@/features/settings/lib/activityTracker";
import { APP_VERSION } from "@/features/settings/lib/changelog";
import { useNeedsYou } from "@/features/home/lib/useNeedsYou";
import { useAppBadge } from "@/shell/useAppBadge";
import { ServerAlertSync } from "@/shell/ServerAlertSync";
import { HeldSymbolSync } from "@/shell/HeldSymbolSync";
import { cn } from "@/shared/format";
import { PageEnter, PageLoader } from "@/shared/motion";
import { DemoBanner } from "@/shell/DemoBanner";
import { NavSections, navTrail } from "@/shell/nav";
import {
  HeaderLiveBadge,
  LiveSyncRow,
  MobileSyncDock,
} from "@/shell/SyncMark";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCsvImportPresentation } from "@/features/banking/lib/useCsvImportPresentation";
import type { CsvImportPresentation } from "@/features/banking/lib/useCsvImportPresentation";
import {
  useSyncPresentation,
  type SyncPresentation,
} from "@/features/sync/useSyncPresentation";
import { IconGrid } from "@/shared/icons";
import {
  PhoneTabBar,
  PHONE_TAB_BAR_PAD,
} from "@/shell/PhoneTabBar";

function BrandBlock({
  titleId,
  compact,
}: {
  titleId?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("px-2", compact ? "" : "mb-2")}>
      <div className="flex items-center gap-2">
        <span
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-brand)] text-white shadow-[0_0_0_3px_rgba(94,234,212,0.28)]"
          aria-hidden
        >
          <IconGrid size={15} className="text-white" />
        </span>
        <div className="min-w-0">
          <p
            id={titleId}
            className="text-[10px] font-bold tracking-[0.14em] text-[var(--color-accent)] uppercase leading-none"
          >
            Household
          </p>
          <p className="mt-0.5 truncate text-[15px] font-bold leading-tight tracking-tight text-[var(--color-ink)]">
            Wealth OS
          </p>
        </div>
      </div>
    </div>
  );
}

function ModeFooter({
  isDemo,
  sync,
  csvImport,
  compact,
}: {
  isDemo: boolean;
  sync: SyncPresentation;
  csvImport: CsvImportPresentation;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "shrink-0",
        compact
          ? "border-t border-[var(--color-line-strong)] px-3 py-1.5"
          : "mt-auto rounded-[var(--radius-sm)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 shadow-[var(--shadow-sm)]",
      )}
    >
      <LiveSyncRow isDemo={isDemo} sync={sync} csvImport={csvImport} />
      <NavLink
        to="/whats-new"
        className="mt-0.5 inline-flex min-h-8 items-center text-[11px] font-medium text-[var(--color-muted)] hover:text-[var(--color-ink-secondary)] md:mt-1.5 md:min-h-0 md:text-[10px]"
      >
        v{APP_VERSION} · What's new
      </NavLink>
    </div>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <span className="relative block h-4 w-5" aria-hidden>
      <span
        className={cn(
          "absolute left-0 block h-0.5 w-5 rounded-full bg-current transition-all duration-200",
          open ? "top-1.5 rotate-45" : "top-0",
        )}
      />
      <span
        className={cn(
          "absolute top-1.5 left-0 block h-0.5 w-5 rounded-full bg-current transition-all duration-200",
          open ? "scale-x-0 opacity-0" : "opacity-100",
        )}
      />
      <span
        className={cn(
          "absolute left-0 block h-0.5 w-5 rounded-full bg-current transition-all duration-200",
          open ? "top-1.5 -rotate-45" : "top-3",
        )}
      />
    </span>
  );
}

function MobileNavDrawer({
  open,
  onClose,
  isDemo,
  sync,
  csvImport,
  titleId,
}: {
  open: boolean;
  onClose: () => void;
  isDemo: boolean;
  sync: SyncPresentation;
  csvImport: CsvImportPresentation;
  titleId: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 md:hidden",
        open ? "pointer-events-auto" : "pointer-events-none",
      )}
      aria-hidden={!open}
    >
      <button
        type="button"
        tabIndex={open ? 0 : -1}
        aria-label="Close menu"
        className={cn(
          "absolute inset-0 bg-[var(--color-ink)]/30 transition-opacity duration-300 ease-out motion-safe-only",
          open ? "opacity-100" : "opacity-0",
        )}
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          "nav-dark absolute inset-y-0 left-0 flex w-[min(100vw-3rem,20rem)] flex-col pt-[env(safe-area-inset-top)] shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe-only",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line-strong)] px-2 py-2">
          <BrandBlock titleId={titleId} compact />
          <button
            type="button"
            onClick={onClose}
            className="mr-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-ink-secondary)] hover:bg-black/[0.04] hover:text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35"
            aria-label="Close menu"
          >
            <MenuIcon open />
          </button>
        </div>

        <nav
          className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] [scrollbar-width:thin]"
          aria-label="All pages"
        >
          <NavSections onNavigate={onClose} mobile />
        </nav>

        <ModeFooter isDemo={isDemo} sync={sync} csvImport={csvImport} compact />
      </div>
    </div>
  );
}

/** "Wealth · Markets" above the page title so deep pages keep their bearings (md+). */
function Eyebrow({ pathname }: { pathname: string }) {
  const trail = navTrail(pathname);
  if (trail.length < 2) return null;
  // The tabs already say where you are on the investment side.
  if (trail[0] === "Wealth" || trail[0] === "Ideas") return null;
  const parents = trail.slice(0, -1);
  return (
    <p
      className="mb-2 hidden items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)] md:flex"
      aria-label="Section"
    >
      {parents.map((label, i) => (
        <span key={label} className="flex items-center gap-1.5">
          {i > 0 ? <span aria-hidden>·</span> : null}
          {label}
        </span>
      ))}
    </p>
  );
}

export function AppShell() {
  const { isDemo } = useAppMode();
  const sync = useSyncPresentation(isDemo);
  const { csvImport } = useBanking();
  const csvChip = useCsvImportPresentation(csvImport, false);
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTitleId = useId();
  // Same number as the length of Today's "Needs you" list (tab badge and app icon).
  const attentionCount = useNeedsYou().count;
  useAppBadge(attentionCount);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const closeMenu = () => setMenuOpen(false);
  const toggleMenu = () => setMenuOpen((v) => !v);

  return (
    <div className="flex min-h-full bg-[var(--color-canvas)]">
      <aside className="nav-dark sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col px-2 py-3 md:flex">
        <BrandBlock />

        <nav
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-1 [scrollbar-width:thin]"
          aria-label="Main"
        >
          <NavSections />
        </nav>

        <div className="mt-1.5 shrink-0">
          <ModeFooter isDemo={isDemo} sync={sync} csvImport={csvChip} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden md:block">
          <DemoBanner sticky />
        </div>

        {/* Home Screen app: the status bar is translucent (index.html), so reserve
            the notch / Dynamic Island height in rail ink behind the white clock. */}
        <div className="sticky top-0 z-40 bg-[var(--color-sidebar)] pt-[env(safe-area-inset-top)] md:hidden">
          <DemoBanner sticky={false} />
          <header className="nav-dark border-b border-[var(--color-line-strong)]">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                onClick={toggleMenu}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] text-[var(--color-ink)] active:bg-[var(--color-surface-muted)]"
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-drawer"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
              >
                <MenuIcon open={menuOpen} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold tracking-[0.14em] text-[var(--color-accent)] uppercase">
                  Household
                </div>
                <div className="truncate text-base font-bold tracking-tight text-[var(--color-ink)]">
                  Wealth OS
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <HeaderLiveBadge
                  isDemo={isDemo}
                  sync={sync}
                  csvImport={csvChip}
                />
              </div>
            </div>
          </header>
        </div>

        <main
          className={cn(
            "mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-5 md:px-6 md:py-6 lg:max-w-[100rem] lg:px-8 xl:px-10",
            PHONE_TAB_BAR_PAD,
          )}
        >
          <ServerAlertSync />
          <HeldSymbolSync />
          <ActivityTracker />
          <UnsavedBanner sync={sync} />
          <Eyebrow pathname={location.pathname} />
          <PageEnter>
            <Suspense fallback={<PageLoader label="Loading page" />}>
              <Outlet />
            </Suspense>
          </PageEnter>
        </main>

        <MobileSyncDock
          isDemo={isDemo}
          sync={sync}
          csvImport={csvChip}
          hidden={menuOpen}
        />

        <PhoneTabBar
          attentionCount={attentionCount}
          moreOpen={menuOpen}
          onMore={toggleMenu}
        />

        <div id="mobile-nav-drawer">
          <MobileNavDrawer
            open={menuOpen}
            onClose={closeMenu}
            isDemo={isDemo}
            sync={sync}
            csvImport={csvChip}
            titleId={menuTitleId}
          />
        </div>
      </div>
    </div>
  );
}
