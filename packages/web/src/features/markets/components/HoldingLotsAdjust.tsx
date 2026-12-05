/**
 * Holding page: each owner · account line with its lots and its own Adjust
 * button, so a wrong ticker, quantity or price is fixed right here rather than
 * on another page. A new ticker moves the page to that ticker.
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { HoldingAdjustForm } from "@/features/markets/components/HoldingAdjustForm";
import { HoldingLotsTable } from "@/features/markets/components/PadLotsPanel";
import {
  adjustmentSizeState,
  resolveHoldingTickerMeta,
} from "@/features/markets/lib/holdingOverrides";
import { holdingKey, type TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { Button, Chip } from "@/shared/ui";

export function HoldingLotsAdjust({
  lines,
  symbol,
  startOpen = false,
}: {
  lines: TaggedHolding[];
  symbol: string;
  /** Open the first line's form straight away (no price found). */
  startOpen?: boolean;
}) {
  const { getHoldingOverride, saveHoldingOverride, clearHoldingOverride, refreshPrices, snapshot } =
    usePortfolio();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const firstKey = lines[0] ? holdingKey(lines[0].owner, lines[0].account, lines[0].stock) : null;
  const [openKey, setOpenKey] = useState<string | null>(startOpen ? firstKey : null);

  if (lines.length === 0) {
    return (
      <p className="text-sm text-[var(--color-muted)]">
        No open lots for this ticker in the filtered book.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {lines.map((h) => {
        const key = holdingKey(h.owner, h.account, h.stock);
        const existing = getHoldingOverride(key);
        const engine =
          snapshot?.holdings.find(
            (line) => holdingKey(line.owner, line.account, line.stock) === key,
          ) ?? h;
        const open = openKey === key;
        return (
          <div key={key}>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
                {h.owner} · {h.account}
                {existing && adjustmentSizeState(engine, existing) === "review" ? (
                  <Chip tone="warn">Review adjustment</Chip>
                ) : existing ? (
                  <Chip tone="accent">Adjusted</Chip>
                ) : null}
              </p>
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={open}
                aria-label={`Adjust ${h.owner} ${h.account}`}
                onClick={() => setOpenKey(open ? null : key)}
              >
                {open ? "Close" : "Adjust"}
              </Button>
            </div>
            {open ? (
              <div className="mb-3">
                <HoldingAdjustForm
                  holding={h}
                  imported={engine}
                  existing={existing}
                  onSave={(o) => {
                    saveHoldingOverride(o);
                    showToast({
                      title: "Holding adjusted",
                      detail: "Prices refreshed with your adjustment.",
                      tone: "success",
                    });
                    void refreshPrices();
                    const next =
                      resolveHoldingTickerMeta(h.stock, o)?.ticker ?? o.yahooTicker ?? h.stock;
                    if (next.toUpperCase() !== symbol.toUpperCase()) {
                      navigate(`/markets/holding/${encodeURIComponent(next)}`, { replace: true });
                    }
                  }}
                  onClear={() => {
                    clearHoldingOverride(key);
                    showToast({ title: "Adjustment removed", detail: h.stock, tone: "success" });
                    void refreshPrices();
                    const next = resolveHoldingTickerMeta(h.stock, null)?.ticker ?? h.stock;
                    if (next.toUpperCase() !== symbol.toUpperCase()) {
                      navigate(`/markets/holding/${encodeURIComponent(next)}`, { replace: true });
                    }
                  }}
                  onCancel={() => setOpenKey(null)}
                />
              </div>
            ) : null}
            <HoldingLotsTable holding={h} />
          </div>
        );
      })}
    </div>
  );
}
