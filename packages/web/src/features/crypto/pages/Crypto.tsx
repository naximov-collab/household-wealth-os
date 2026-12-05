import { PlainValueHero } from "@/shared/PlainValueHero";
import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useRef, useState } from "react";
import {
  newCryptoPositionId,
  totalCryptoCost,
  totalCryptoValue,
  type CryptoPosition,
  currentDate,
} from "@investment-tracker/core";
import { Button, EmptyState, PageHeader } from "@/shared/ui";
import {
  REVEAL_SCROLL_MARGIN,
  useRevealOnShow,
} from "@/shared/useRevealOnShow";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { CryptoValueChart } from "@/features/crypto/components/CryptoValueChart";
import {
  CryptoPositionForm,
  type CryptoFormValues,
} from "@/features/crypto/components/CryptoPositionForm";
import { CryptoPositionCard } from "@/features/crypto/components/CryptoPositionCard";
import { useCoinReads } from "@/features/crypto/lib/coinReads";
import { useScoutCandle } from "@/features/markets/lib/scoutCandle";
import { coinRuleFor } from "@/features/crypto/lib/coinTrendCopy";
import {
  cryptoChartSymbol,
  marksNeedWeeklyRefresh,
} from "@/features/crypto/lib/cryptoPrices";

function emptyForm(): CryptoFormValues {
  return {
    asset: "",
    label: "",
    quantity: "",
    costGbp: "",
    priceGbp: "",
    marketValueGbp: "",
    venue: "",
    person: "alex",
    markAsOf: currentDate(),
    notes: "",
  };
}

function numToField(n: number | undefined | null): string {
  if (n == null || !Number.isFinite(n)) return "";
  return String(n);
}

function parseNum(s: string): number | undefined {
  const t = s.trim().replace(/,/g, "");
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function positionToForm(p: CryptoPosition): CryptoFormValues {
  return {
    asset: p.asset,
    label: p.label ?? "",
    quantity: numToField(p.quantity),
    costGbp: numToField(p.costGbp),
    priceGbp: numToField(p.priceGbp),
    marketValueGbp: numToField(p.marketValueGbp),
    venue: p.venue ?? "",
    person: p.person,
    markAsOf: p.markAsOf ?? "",
    notes: p.notes ?? "",
  };
}

export function CryptoPage() {
  const { isDemo } = useAppMode();
  const {
    cryptoPositions,
    upsertCrypto,
    removeCrypto,
    refreshCryptoPrices,
    cryptoPricing,
    isReadOnly,
  } = useWealth();
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [formRevealNonce, setFormRevealNonce] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const formRef = useRevealOnShow(showForm, formRevealNonce);
  const coinReads = useCoinReads(cryptoPositions, isDemo);
  // Scout's published backtest decides whether a coin's verdict is an action or a watch item.
  const candleScan = useScoutCandle(isDemo).scan;
  const candleEvidence = candleScan?.evidence;

  // Weekly cadence for the live marks too: a stale book refreshes itself on
  // open, so the valuation and the chart's last point move without a tap.
  const autoRefreshed = useRef(false);
  useEffect(() => {
    if (isReadOnly || autoRefreshed.current || cryptoPricing) return;
    if (!marksNeedWeeklyRefresh(cryptoPositions)) return;
    autoRefreshed.current = true;
    void (async () => {
      const result = await refreshCryptoPrices();
      // Quiet on a hard failure — the manual button reports those with detail.
      if (result.priced > 0) {
        showToast({
          title: "Crypto prices updated",
          detail: `Weekly refresh · ${result.detail}`,
          tone: result.missing.length > 0 || result.errors.length > 0 ? "warn" : "success",
          durationMs: 4500,
        });
      }
    })();
  }, [isReadOnly, cryptoPricing, cryptoPositions, refreshCryptoPrices, showToast]);

  const totalMv = totalCryptoValue(cryptoPositions);
  const totalCost = totalCryptoCost(cryptoPositions);

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError(null);
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function startEdit(p: CryptoPosition) {
    setEditingId(p.id);
    setForm(positionToForm(p));
    setFormError(null);
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function save() {
    if (isReadOnly || !form.asset.trim()) return;
    const quantity = parseNum(form.quantity);
    if (quantity == null || quantity <= 0) {
      setFormError("Enter a quantity greater than zero (e.g. 0.078).");
      return;
    }
    const costGbp = parseNum(form.costGbp) ?? 0;
    const priceGbp = parseNum(form.priceGbp);
    const marketValueGbp = parseNum(form.marketValueGbp);
    // Total mark and unit price are alternatives — an explicit total wins
    const useTotal = marketValueGbp != null && marketValueGbp > 0;

    upsertCrypto({
      id: editingId ?? newCryptoPositionId(),
      asset: form.asset.trim().toUpperCase(),
      label: form.label?.trim() || undefined,
      quantity,
      costGbp: costGbp >= 0 ? costGbp : 0,
      priceGbp:
        !useTotal && priceGbp != null && priceGbp > 0 ? priceGbp : undefined,
      marketValueGbp: useTotal ? marketValueGbp : undefined,
      venue: form.venue.trim() || undefined,
      person: form.person,
      markAsOf: form.markAsOf || undefined,
      notes: form.notes.trim() || undefined,
    });
    setFormError(null);
    setShowForm(false);
  }

  const valueChart = (
    <CryptoValueChart
      positions={cryptoPositions}
      currentGbp={totalMv}
      persist={!isDemo}
    />
  );

  return (
    <div>
      <PageHeader
        title="Crypto"
        actions={
          <>
            {!isReadOnly ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={cryptoPricing || cryptoPositions.length === 0}
                  onClick={() => {
                    void (async () => {
                      const result = await refreshCryptoPrices();
                      showToast({
                        title: result.title,
                        detail: result.detail,
                        tone: result.ok
                          ? result.missing.length > 0 || result.errors.length > 0
                            ? "warn"
                            : "success"
                          : "error",
                        durationMs: result.ok ? 4500 : 7000,
                      });
                    })();
                  }}
                >
                  {cryptoPricing ? "Updating prices…" : "Refresh prices"}
                </Button>
                <Button size="sm" onClick={startAdd}>
                  Add position
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <SectionTabs section="wealth" />

      <PlainValueHero label="Value today" value={totalMv} cost={totalCost > 0 ? totalCost : undefined} />

      {showForm && !isReadOnly ? (
        <div ref={formRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
          <CryptoPositionForm
            form={form}
            editingId={editingId}
            error={formError}
            onChange={setForm}
            onSave={save}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {cryptoPositions.length === 0 ? (
          <EmptyState
            title="No crypto yet"
            description="Add a coin with what it cost to see its value here."
            action={
              !isReadOnly ? (
                <Button onClick={startAdd}>Add position</Button>
              ) : undefined
            }
          />
        ) : (
          cryptoPositions.map((p) => (
            <CryptoPositionCard
              key={p.id}
              position={p}
              read={coinReads.reads.get(cryptoChartSymbol(p.asset).toUpperCase())}
              loading={coinReads.loading}
              evidence={candleEvidence}
              trend={coinRuleFor(candleScan?.coinLab, cryptoChartSymbol(p.asset))}
              trendCost={candleScan?.coinLab?.cost ?? 0}
              readOnly={isReadOnly}
              onEdit={() => startEdit(p)}
              onDelete={() => {
                if (confirm(`Delete ${p.label || p.asset}? Its value leaves net worth.`))
                  removeCrypto(p.id);
              }}
            />
          ))
        )}
      </div>

      {/* The coins and what to do first, the history after. */}
      <div className="mt-5">{valueChart}</div>
    </div>
  );
}
