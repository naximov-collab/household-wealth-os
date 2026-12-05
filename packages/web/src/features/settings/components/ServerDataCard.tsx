/**
 * Settings — what the Worker stores for alerting (A6).
 */

import { useCallback, useEffect, useState } from "react";
import {
  fetchServerAlertRules,
  revokeServerAlertProfile,
} from "@/features/markets/lib/serverAlerts";
import {
  fetchServerSymbols,
  type ListedSymbol,
} from "@/features/markets/lib/serverSymbols";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { Button, Card, CardHeader, Chip } from "@/shared/ui";

export function ServerDataCard() {
  const { isDemo } = useAppMode();
  const { showToast } = useToast();
  const [rules, setRules] = useState<
    Array<{ id: string; symbol: string; kind: string; threshold: number }>
  >([]);
  const [symbols, setSymbols] = useState<ListedSymbol[]>([]);
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const reload = useCallback(async () => {
    if (isDemo) {
      setRules([]);
      setSymbols([]);
      return;
    }
    setLoading(true);
    try {
      const [ruleRows, symbolRows] = await Promise.all([
        fetchServerAlertRules(),
        fetchServerSymbols(),
      ]);
      setRules(ruleRows);
      setSymbols(symbolRows);
    } catch {
      setRules([]);
      setSymbols([]);
    } finally {
      setLoading(false);
    }
  }, [isDemo]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function revoke() {
    if (
      !confirm(
        "Revoke all server alert rules and fired alerts? Watch conditions will re-sync on next Live open.",
      )
    ) {
      return;
    }
    setRevoking(true);
    try {
      await revokeServerAlertProfile();
      setRules([]);
      setSymbols([]);
      showToast({
        title: "Server alerts revoked",
        detail: "Rules and alert history deleted from D1.",
        tone: "success",
      });
    } catch (e) {
      showToast({
        title: "Revoke failed",
        detail: e instanceof Error ? e.message : "Could not revoke",
        tone: "warn",
      });
    } finally {
      setRevoking(false);
    }
  }

  return (
    <Card className="mb-4 max-w-xl">
      <CardHeader
        title="Alerts kept with the site"
        meta="Names and alert thresholds only — no amounts or account names"
        action={
          !isDemo && (rules.length > 0 || symbols.length > 0) ? (
            <Chip tone="neutral">
              {symbols.length} symbols · {rules.length} rules
            </Chip>
          ) : undefined
        }
      />
      {isDemo ? (
        <p className="text-sm text-[var(--color-muted)]">
          Demo does not send alert rules. Switch to Live to keep watch
          conditions for overnight checks.
        </p>
      ) : loading ? (
        <p className="text-sm text-[var(--color-muted)]">Loading…</p>
      ) : rules.length === 0 && symbols.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">
          No price-history symbols or alert rules on the server yet. Open Live once after
          import — held and watchlist tickers sync automatically; Scout watch
          conditions sync alert rules.
        </p>
      ) : (
        <>
          {symbols.length > 0 ? (
            <div className="mb-3">
              <p className="mb-1 text-xs font-medium text-[var(--color-ink)]">
                Tape symbols ({symbols.length})
              </p>
              <ul className="max-h-32 space-y-0.5 overflow-y-auto text-sm text-[var(--color-muted)]">
                {symbols.map((s) => (
                  <li key={s.symbol}>
                    <span className="font-semibold text-[var(--color-ink)]">
                      {s.symbol}
                    </span>{" "}
                    · {s.source}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {rules.length > 0 ? (
            <ul className="mb-3 max-h-32 space-y-1 overflow-y-auto text-sm text-[var(--color-muted)]">
              {rules.map((r) => (
                <li key={r.id}>
                  <span className="font-semibold text-[var(--color-ink)]">
                    {r.symbol}
                  </span>{" "}
                  · {r.kind}
                  {r.threshold > 0 ? ` ${r.threshold}` : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      {!isDemo ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={revoking || (rules.length === 0 && symbols.length === 0)}
          onClick={() => void revoke()}
        >
          {revoking ? "Revoking…" : "Revoke server alerts"}
        </Button>
      ) : null}
    </Card>
  );
}
