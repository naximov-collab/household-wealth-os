/**
 * Alerts — every alert the site fired, newest first: Market scan changes (a
 * share joining the list, a holding whose momentum faded) and your own price
 * rules, both pushed to phones, plus the stale-scan warning. Older trend-broken
 * alerts stay listed as they were sent.
 */

import { useCallback, useEffect, useState } from "react";
import { SectionTabs } from "@/shell/SectionTabs";
import { Link } from "react-router-dom";
import { PriceRulesCard } from "@/features/markets/components/PriceRulesCard";
import { PhoneAlertsCard } from "@/features/settings/components/PhoneAlertsCard";
import {
  fetchFiredAlerts,
  markAlertRead,
  type FiredAlert,
} from "@/features/settings/lib/phoneAlerts";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { cn } from "@/shared/format";
import { Card, CardHeader, Chip, PageHeader } from "@/shared/ui";

function whenLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return sameDay
    ? `Today ${time}`
    : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${time}`;
}

function kindChip(kind: string): { label: string; tone: "positive" | "negative" | "neutral" } {
  if (kind === "scan-joined") return { label: "Joined the list", tone: "positive" };
  if (kind === "scan-faded") return { label: "Momentum faded", tone: "negative" };
  if (kind === "trend-broken") return { label: "Trend broken", tone: "neutral" };
  if (kind === "scan-stale") return { label: "Not updated", tone: "negative" };
  if (kind === "move-up") return { label: "Up today", tone: "positive" };
  if (kind === "move-down") return { label: "Down today", tone: "negative" };
  return { label: "Your rule", tone: "neutral" };
}

export default function AlertsPage() {
  const { isDemo } = useAppMode();
  const [items, setItems] = useState<FiredAlert[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (isDemo || !import.meta.env.PROD) {
      setItems([]);
      return;
    }
    try {
      const data = await fetchFiredAlerts();
      setItems(data.items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load alerts");
      setItems([]);
    }
  }, [isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

  function open(a: FiredAlert) {
    if (a.read_at) return;
    setItems((prev) =>
      prev?.map((x) => (x.id === a.id ? { ...x, read_at: new Date().toISOString() } : x)) ?? prev,
    );
    void markAlertRead(a.id).catch(() => {});
  }

  const unread = items?.filter((a) => !a.read_at).length ?? 0;

  return (
    <div>
      <PageHeader
        title="Alerts"
        subtitle="Changes in the Market scan and your own price rules. Both reach your phone."
      />
      <SectionTabs section="research" />
      <PhoneAlertsCard />
      <PriceRulesCard />
      <Card className="mb-4 max-w-xl">
        <CardHeader
          title="Recent alerts"
          meta="Newest first · tap a name to open it"
          action={unread > 0 ? <Chip tone="accent">{unread} new</Chip> : undefined}
        />
        {error ? (
          <p className="text-sm text-[var(--color-warn)]" role="status">
            {error}
          </p>
        ) : items == null ? (
          <p className="text-sm text-[var(--color-muted)]">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            {isDemo
              ? "Demo has no alerts. Switch to Live to see the household's."
              : "No alerts yet. They appear when a share joins the Market scan list, a holding's momentum fades, or one of your price rules fires."}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--color-line)]">
            {items.map((a) => {
              const chip = kindChip(a.kind);
              // The stale-scan warning is about the Ideas scan, not one name.
              const aboutScan = a.kind === "scan-stale";
              return (
                <li key={a.id}>
                  <Link
                    to={aboutScan ? "/markets/scout" : `/markets/holding/${encodeURIComponent(a.symbol)}`}
                    onClick={() => open(a)}
                    className="flex min-h-11 items-start gap-3 py-2.5"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        a.read_at ? "bg-transparent" : "bg-[var(--color-accent)]",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--color-ink)]">
                          {aboutScan ? "Ideas" : a.symbol}
                        </span>
                        <span className="shrink-0 text-xs text-[var(--color-muted)]">
                          {whenLabel(a.fired_at)}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-sm text-[var(--color-muted)]">
                        {a.message}
                      </span>
                      <Chip tone={chip.tone} className="mt-1">
                        {chip.label}
                      </Chip>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
