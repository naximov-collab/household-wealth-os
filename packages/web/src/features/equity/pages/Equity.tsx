import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildVestTimeline,
  defaultMaturityFromStart,
  equityNetWorthValue,
  intrinsicValue,
  newEquityGrantId,
  type EquityGrant,
  currentDate,
} from "@investment-tracker/core";
import {
  Button,
  Card,
  CardHeader,
  Disclaimer,
  EmptyState,
  InfoTip,
  MetricCard,
  MetricStrip,
  PageHeader,
  ProgressBar,
} from "@/shared/ui";
import { IconAward } from "@/shared/icons";
import { formatDate, gbp, ratioPct } from "@/shared/format";
import { shareSavePriceFooter } from "@/shared/priceStampCopy";
import { personLabel } from "@/shared/personLabels";
import {
  REVEAL_SCROLL_MARGIN,
  useRevealOnShow,
} from "@/shared/useRevealOnShow";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { ValuationSnapshotChart } from "@/features/wealth/components/ValuationSnapshotChart";
import { EquityGrantCard } from "@/features/equity/components/EquityGrantCard";
import {
  EquityGrantForm,
  type EquityGrantFormValues,
} from "@/features/equity/components/EquityGrantForm";

function emptyForm(): EquityGrantFormValues {
  const start = currentDate();
  return {
    label: "",
    scheme: "sharesave",
    person: "alex",
    startDate: start,
    maturityDate: defaultMaturityFromStart(start),
    optionPrice: 0,
    shareMark: 0,
    markAsOf: start,
    ticker: "",
    quantity: 0,
    monthlyContribution: 250,
    bonusAtMaturity: undefined,
    status: "saving",
    notes: "",
  };
}

export function EquityPage() {
  const { isDemo } = useAppMode();
  const {
    equityGrants,
    upsertEquityGrant,
    removeEquityGrant,
    isReadOnly,
    refreshEquityPrices,
    equityPricing,
  } = useWealth();
  const { showToast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [formRevealNonce, setFormRevealNonce] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const formRef = useRevealOnShow(showForm, formRevealNonce);
  const autoRefreshDone = useRef(false);

  const asOf = currentDate();
  const timeline = useMemo(
    () => buildVestTimeline(equityGrants, asOf),
    [equityGrants, asOf],
  );
  const totalValue = equityGrants.reduce(
    (s, g) => s + equityNetWorthValue(g, asOf),
    0,
  );
  const totalGain = equityGrants.reduce((s, g) => s + intrinsicValue(g), 0);
  const tickerCount = equityGrants.filter((g) => g.ticker?.trim()).length;
  const priceStamp = equityGrants.reduce<string | null>((best, g) => {
    const stamp = g.markAsOf?.trim();
    if (!stamp) return best;
    if (!best || stamp > best) return stamp;
    return best;
  }, null);

  /** Auto-refresh live marks once when Live grants have tickers. */
  useEffect(() => {
    if (isReadOnly || autoRefreshDone.current) return;
    if (!equityGrants.some((g) => g.ticker?.trim())) return;
    autoRefreshDone.current = true;
    void (async () => {
      const result = await refreshEquityPrices();
      if (result.priced > 0) {
        showToast({
          tone: "success",
          title: result.title,
          detail: result.detail,
        });
      }
    })();
  }, [isReadOnly, equityGrants, refreshEquityPrices, showToast]);

  async function onRefreshPrices() {
    if (isReadOnly) {
      showToast({
        tone: "warn",
        title: "Demo is read-only",
        detail: "Switch to Live to refresh share prices.",
      });
      return;
    }
    const result = await refreshEquityPrices();
    showToast({
      tone: result.priced > 0 ? "success" : "warn",
      title: result.title,
      detail: result.detail,
    });
  }

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function startEdit(g: EquityGrant) {
    setEditingId(g.id);
    setForm({
      label: g.label,
      scheme: g.scheme,
      person: g.person,
      startDate: g.startDate,
      maturityDate: g.maturityDate,
      optionPrice: g.optionPrice,
      shareMark: g.shareMark,
      markAsOf: g.markAsOf ?? "",
      ticker: g.ticker ?? "",
      quantity: g.quantity,
      monthlyContribution: g.monthlyContribution,
      bonusAtMaturity: g.bonusAtMaturity,
      status: g.status,
      notes: g.notes ?? "",
    });
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function save() {
    if (isReadOnly || !form.label.trim()) return;
    const ticker = form.ticker?.trim().toUpperCase() || undefined;
    upsertEquityGrant({
      id: editingId ?? newEquityGrantId(),
      ...form,
      label: form.label.trim(),
      ticker,
      markAsOf: form.markAsOf || undefined,
      monthlyContribution: form.monthlyContribution,
      bonusAtMaturity:
        form.bonusAtMaturity != null && form.bonusAtMaturity > 0
          ? form.bonusAtMaturity
          : undefined,
      notes: form.notes || undefined,
    });
    setShowForm(false);
    // Pull live mark after save when a ticker is set
    if (ticker) {
      void (async () => {
        const result = await refreshEquityPrices();
        if (result.priced > 0) {
          showToast({
            tone: "success",
            title: result.title,
            detail: result.detail,
          });
        }
      })();
    }
  }

  return (
    <div>
      <PageHeader
        title="Employer ShareSave"
        subtitle="What the NatWest share plans are worth, and when each one matures."
        actions={
          <>
            {!isReadOnly && tickerCount > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void onRefreshPrices()}
                disabled={equityPricing}
              >
                {equityPricing ? "Refreshing…" : "Refresh prices"}
              </Button>
            ) : null}
            {!isReadOnly ? (
              <Button size="sm" onClick={startAdd}>
                Add grant
              </Button>
            ) : null}
          </>
        }
      />
      <SectionTabs section="wealth" />

      <MetricStrip className="mb-[var(--space-section)]">
        <MetricCard
          weight="hero"
          label="Market value"
          info={<InfoTip term="sharesave" />}
          value={totalValue}
          iconTone="info"
          icon={<IconAward size={16} />}
          footer={shareSavePriceFooter(priceStamp)}
        />
        <MetricCard
          weight="quiet"
          label="Estimated gain"
          value={totalGain}
          iconTone="positive"
          footer="Share price minus option price, × options"
        />
        <MetricCard
          weight="quiet"
          label="Active grants"
          value={String(timeline.length)}
          iconTone="neutral"
        />
        <MetricCard
          weight="quiet"
          label="Next maturity"
          info={<InfoTip term="vesting" />}
          value={timeline[0] ? formatDate(timeline[0].maturityDate) : "—"}
          iconTone="accent"
        />
      </MetricStrip>

      <ValuationSnapshotChart
        domain="equity"
        currentGbp={totalValue}
        persist={!isDemo}
        caption="ShareSave value · a mark each month"
      />

      {timeline.length > 0 ? (
        <Card className="mb-5">
          <CardHeader
            title="Vesting timeline"
            meta="Three-year cycles · start to maturity"
          />
          <ul className="space-y-4">
            {timeline.map((seg) => (
              <li key={seg.id}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">
                    {seg.label}{" "}
                    <span className="text-xs font-normal text-[var(--color-muted)]">
                      {personLabel(seg.person)}
                    </span>
                  </span>
                  <span className="text-xs text-[var(--color-muted)]">
                    {formatDate(seg.startDate)} → {formatDate(seg.maturityDate)}
                    {seg.daysToMaturity >= 0
                      ? ` · ${seg.daysToMaturity} days left`
                      : " · matured"}
                  </span>
                </div>
                <ProgressBar
                  value={Math.max(2, seg.progress * 100)}
                  tone="accent"
                />
                <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                  {ratioPct(seg.progress * 100)} of the way · about{" "}
                  {gbp(seg.value, 0)} · {seg.status}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {showForm && !isReadOnly ? (
        <div ref={formRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
          <EquityGrantForm
            form={form}
            editingId={editingId}
            onChange={setForm}
            onSave={save}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {equityGrants.length === 0 ? (
          <EmptyState
            title="No grants yet"
            description="Add a Sharesave grant to track its maturity and count it in net worth."
            action={
              !isReadOnly ? (
                <Button onClick={startAdd}>Add grant</Button>
              ) : undefined
            }
          />
        ) : (
          equityGrants.map((g) => (
            <EquityGrantCard
              key={g.id}
              grant={g}
              asOf={asOf}
              readOnly={isReadOnly}
              onEdit={() => startEdit(g)}
              onRemove={() => {
                if (
                  confirm(`Delete ${g.label}? Its value leaves net worth.`)
                )
                  removeEquityGrant(g.id);
              }}
            />
          ))
        )}
      </div>
      <Disclaimer
        className="mt-4"
        detail="Tax on exercise depends on the scheme rules."
      />
    </div>
  );
}
