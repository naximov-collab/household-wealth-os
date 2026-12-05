/**
 * Manual correction form for a single HL holding line.
 * All fields optional — only fill what is wrong.
 */

import { useEffect, useState } from "react";
import type { QuoteCcy } from "@investment-tracker/shared";
import {
  adjustmentSizeState,
  draftOverrideFromHolding,
  type HoldingOverride,
} from "@/features/markets/lib/holdingOverrides";
import type { TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import { checkTicker, type TickerCheck } from "@/features/markets/lib/tickerCheck";
import {
  Field,
  FormActions,
  FormGrid,
  inputClass,
  moneyInputProps,
  selectClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";
import { gbp, qty } from "@/shared/format";

const CCY_OPTIONS: { id: QuoteCcy; label: string }[] = [
  { id: "USD", label: "USD" },
  { id: "EUR", label: "EUR" },
  { id: "GBp", label: "GBp (pence)" },
  { id: "GBP", label: "GBP (pounds)" },
];

function numOrUndef(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function HoldingAdjustForm({
  holding,
  imported,
  existing,
  onSave,
  onClear,
  onCancel,
  afterSave,
}: {
  holding: TaggedHolding;
  /** Engine figures, before this adjustment. Defaults to `holding`. */
  imported?: TaggedHolding;
  existing?: HoldingOverride;
  onSave: (o: HoldingOverride) => void;
  onClear?: () => void;
  onCancel: () => void;
  afterSave?: () => void;
}) {
  const base = existing ?? draftOverrideFromHolding(holding);
  const engineLine = imported ?? holding;
  const [displayName, setDisplayName] = useState(base.displayName ?? "");
  const [yahooTicker, setYahooTicker] = useState(base.yahooTicker ?? "");
  const [quoteCcy, setQuoteCcy] = useState<QuoteCcy | "">(base.quoteCcy ?? "");
  const [priceScale, setPriceScale] = useState(
    base.priceScale != null ? String(base.priceScale) : "",
  );
  const [heldQty, setHeldQty] = useState(
    base.heldQty != null ? String(base.heldQty) : "",
  );
  const [heldCost, setHeldCost] = useState(
    base.heldCost != null ? String(base.heldCost) : "",
  );
  const [gbpPerShare, setGbpPerShare] = useState(
    base.gbpPerShare != null ? String(base.gbpPerShare) : "",
  );
  const [marketValueGbp, setMarketValueGbp] = useState(
    base.marketValueGbp != null ? String(base.marketValueGbp) : "",
  );
  const [notes, setNotes] = useState(base.notes ?? "");
  // Look the typed ticker up as you type, so a code with no price is caught here.
  const [check, setCheck] = useState<{ ticker: string; result: TickerCheck | null } | null>(null);
  useEffect(() => {
    const t = yahooTicker.trim().toUpperCase();
    if (!t) {
      setCheck(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      void checkTicker(t, holding.stock).then((result) => {
        if (live) setCheck({ ticker: t, result });
      });
    }, 600);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [yahooTicker, holding.stock]);
  const shownCheck =
    check && check.ticker === yahooTicker.trim().toUpperCase() ? check.result : null;

  function save() {
    const o: HoldingOverride = {
      key: base.key,
      owner: holding.owner,
      account: String(holding.account),
      stock: holding.stock,
      displayName: displayName.trim() || undefined,
      yahooTicker: yahooTicker.trim().toUpperCase() || undefined,
      quoteCcy: quoteCcy || undefined,
      priceScale: numOrUndef(priceScale),
      heldQty: numOrUndef(heldQty),
      heldCost: numOrUndef(heldCost),
      gbpPerShare: numOrUndef(gbpPerShare),
      marketValueGbp: numOrUndef(marketValueGbp),
      notes: notes.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    // Nothing set → treat as clear
    const hasAny =
      o.displayName ||
      o.yahooTicker ||
      o.quoteCcy ||
      o.priceScale != null ||
      o.heldQty != null ||
      o.heldCost != null ||
      o.gbpPerShare != null ||
      o.marketValueGbp != null ||
      o.notes;
    if (!hasAny) {
      onClear?.();
      onCancel();
      return;
    }
    onSave(o);
    afterSave?.();
    onCancel();
  }

  return (
    <Card className="border-[var(--color-accent)]/20 bg-[var(--color-wash-accent)] shadow-none">
      <CardHeader
        title="Adjust holding"
        meta={`${holding.owner} · ${holding.account} · ${holding.stock}`}
      />
      <p className="mb-3 text-xs leading-relaxed text-[var(--color-muted)]">
        Correct anything the import or the price lookup got wrong. Leave a
        field blank to keep the imported value; re-imports still match on the
        original stock name.
      </p>
      <p className="mb-3 text-[11px] text-[var(--color-muted)]">
        Imported: quantity {qty(engineLine.heldQty)} · cost{" "}
        {gbp(engineLine.heldCost, 0)}
      </p>
      {existing && adjustmentSizeState(engineLine, existing) === "review" ? (
        <p className="mb-3 text-xs text-[var(--color-warn)]">
          This adjustment was saved against a different imported quantity, so
          it is not being applied. Saving again applies what is on this form
          to the holding as it is now. Clear it to keep the import.
        </p>
      ) : null}
      <FormGrid>
        <Field label="Display name">
          <input
            className={inputClass}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={holding.stock}
          />
        </Field>
        <Field
          label="Price ticker"
          hint="The price source's ticker, with the exchange ending: .L London, .AS Amsterdam, .PA Paris, .DE Germany, none for US. HL's own short code (OCDO) has no price."
        >
          <input
            className={inputClass}
            value={yahooTicker}
            onChange={(e) => setYahooTicker(e.target.value.toUpperCase())}
            placeholder="TSLA / NWG.L / AAPL"
            spellCheck={false}
            autoCapitalize="characters"
          />
          {shownCheck?.state === "ok" ? (
            <p className="mt-1 text-xs text-[var(--color-positive)]" role="status">
              Price found: {shownCheck.price.toLocaleString("en-GB", { maximumFractionDigits: 2 })}{" "}
              {shownCheck.currency ?? ""}
            </p>
          ) : null}
          {shownCheck?.state === "missing" ? (
            <div className="mt-1 text-xs" role="status">
              <p className="text-[var(--color-warn)]">
                No price for {yahooTicker.trim().toUpperCase()}.
                {shownCheck.suggestions.length > 0 ? " Did you mean:" : " Check the exchange ending."}
              </p>
              {shownCheck.suggestions.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {shownCheck.suggestions.map((h) => (
                    <button
                      key={h.symbol}
                      type="button"
                      className="min-h-11 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 text-left text-xs"
                      onClick={() => {
                        setYahooTicker(h.symbol);
                        // A new listing brings its own currency and pence/pounds unit.
                        setQuoteCcy("");
                        setPriceScale("");
                      }}
                    >
                      <span className="font-medium">{h.symbol}</span>
                      <span className="text-[var(--color-muted)]">
                        {" "}
                        · {h.name}
                        {h.exchange ? ` · ${h.exchange}` : ""}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Field>
        <Field label="Quote currency">
          <select
            className={selectClass}
            value={quoteCcy}
            onChange={(e) =>
              setQuoteCcy((e.target.value as QuoteCcy) || "")
            }
          >
            <option value="">Work out from the ticker</option>
            {CCY_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Price scale"
          hint="Multiplies the quoted price before currency conversion. London shares quoted in pence usually need 0.01."
        >
          <input
            {...moneyInputProps}
            className={inputClass}
            value={priceScale}
            onChange={(e) => setPriceScale(e.target.value)}
            placeholder="1, or 0.01 for pence → £"
          />
        </Field>
        <Field label="Quantity (shares)">
          <input
            {...moneyInputProps}
            className={inputClass}
            value={heldQty}
            onChange={(e) => setHeldQty(e.target.value)}
            placeholder={String(holding.heldQty)}
          />
        </Field>
        <Field label="Total cost (£)">
          <input
            {...moneyInputProps}
            className={inputClass}
            value={heldCost}
            onChange={(e) => setHeldCost(e.target.value)}
            placeholder={String(holding.heldCost)}
          />
        </Field>
        <Field
          label="Price per share (£)"
          hint="Fixes the price in pounds instead of looking it up"
        >
          <input
            {...moneyInputProps}
            className={inputClass}
            value={gbpPerShare}
            onChange={(e) => setGbpPerShare(e.target.value)}
            placeholder="e.g. 12.50"
          />
        </Field>
        <Field
          label="Market value (£)"
          hint="Wins over everything else when set — replaces price × quantity."
        >
          <input
            {...moneyInputProps}
            className={inputClass}
            value={marketValueGbp}
            onChange={(e) => setMarketValueGbp(e.target.value)}
            placeholder="Total value of this line in £"
          />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <input
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why this adjustment exists"
          />
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        {existing && onClear ? (
          <Button
            variant="danger"
            onClick={() => {
              onClear();
              onCancel();
            }}
          >
            Remove adjustment
          </Button>
        ) : null}
        <Button onClick={save}>Save adjustment</Button>
      </FormActions>
    </Card>
  );
}
