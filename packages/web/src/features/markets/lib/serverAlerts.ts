/**
 * Server-side symbol alerts (A6) — sync watch conditions and read stored rules.
 * Fired alerts are not shown on the watchlist.
 */

import type { AlertRuleKind, SymbolAlertRule } from "@investment-tracker/engine";
import type { WatchItem } from "@/features/markets/lib/insightsStore";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";

function rulesFromWatchlist(watchlist: WatchItem[]): SymbolAlertRule[] {
  const rules: SymbolAlertRule[] = [];
  for (const w of watchlist) {
    for (const c of w.conditions ?? []) {
      const kind = c.kind as AlertRuleKind;
      rules.push({
        id: `${w.symbol}-${kind}-${c.value}`,
        symbol: w.symbol.toUpperCase(),
        kind,
        threshold: c.value,
      });
    }
  }
  return rules;
}

function rulesFromPolicy(): SymbolAlertRule[] {
  const policy = loadMarketPolicy();
  const rules: SymbolAlertRule[] = [];
  for (const sym of policy.convictionSymbols) {
    rules.push({
      id: `${sym}-ma-golden-cross`,
      symbol: sym.toUpperCase(),
      kind: "ma-golden-cross",
      threshold: 0,
    });
    rules.push({
      id: `${sym}-ma-death-cross`,
      symbol: sym.toUpperCase(),
      kind: "ma-death-cross",
      threshold: 0,
    });
  }
  return rules;
}

function buildServerAlertRules(watchlist: WatchItem[]): SymbolAlertRule[] {
  const byId = new Map<string, SymbolAlertRule>();
  for (const r of [...rulesFromWatchlist(watchlist), ...rulesFromPolicy()]) {
    byId.set(r.id, r);
  }
  return [...byId.values()];
}

export async function syncServerAlertRules(
  watchlist: WatchItem[],
  opts?: { replace?: boolean },
): Promise<number> {
  const rules = buildServerAlertRules(watchlist);
  const replace = opts?.replace === true;
  if (rules.length === 0 && !replace) return 0;
  const q = replace ? "?replace=1" : "";
  const res = await fetch(`/api/alert-rules${q}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rules }),
  });
  if (!res.ok) throw new Error(`Could not sync alert rules (${res.status})`);
  const data = (await res.json()) as { synced?: number };
  return data.synced ?? rules.length;
}

export async function revokeServerAlertProfile(): Promise<void> {
  const res = await fetch("/api/alert-profile", { method: "DELETE" });
  if (!res.ok) throw new Error(`Could not revoke server alerts (${res.status})`);
}

export async function fetchServerAlertRules(): Promise<
  Array<{ id: string; symbol: string; kind: string; threshold: number }>
> {
  const res = await fetch("/api/alert-rules");
  if (!res.ok) throw new Error(`Rules unavailable (${res.status})`);
  const data = (await res.json()) as {
    rules?: Array<{
      id: string;
      symbol: string;
      kind: string;
      threshold: number;
    }>;
  };
  return data.rules ?? [];
}
