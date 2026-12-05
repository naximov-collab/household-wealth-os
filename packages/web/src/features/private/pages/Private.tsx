import { SectionTabs } from "@/shell/SectionTabs";
import { useMemo, useState } from "react";
import {
  concentrationWarnings,
  costPerShare,
  effectiveMark,
  isMarkStale,
  markPerShare,
  newPrivateHoldingId,
  totalPrivateCost,
  totalPrivateMark,
  unrealisedPnl,
  type PrivateHolding,
  currentDate,
} from "@investment-tracker/core";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  EmptyState,
  InfoTip,
  MetricCard,
  MetricStrip,
  Money,
  PageHeader,
} from "@/shared/ui";
import { IconLayers } from "@/shared/icons";
import { formatDate, gbp } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import {
  REVEAL_SCROLL_MARGIN,
  useRevealOnShow,
} from "@/shared/useRevealOnShow";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { ValuationSnapshotChart } from "@/features/wealth/components/ValuationSnapshotChart";
import {
  PLATFORMS,
  PrivateHoldingForm,
  type PrivateHoldingFormValues,
} from "@/features/private/components/PrivateHoldingForm";

function emptyForm(): PrivateHoldingFormValues {
  return {
    company: "",
    platform: "crowdcube",
    person: "alex",
    quantity: undefined,
    cost: 0,
    mark: undefined,
    markAsOf: "",
    shareClass: "",
    lastRoundNote: "",
    haircutPct: undefined,
    notes: "",
  };
}

function formatQty(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return n.toLocaleString("en-GB", { maximumFractionDigits: 4 });
}

export function PrivatePage() {
  const { isDemo } = useAppMode();
  const {
    privateHoldings,
    upsertPrivateHolding,
    removePrivateHolding,
    isReadOnly,
  } = useWealth();
  const { totalMarketValue } = usePortfolio();
  const { book } = useCashflow();

  const [showForm, setShowForm] = useState(false);
  const [formRevealNonce, setFormRevealNonce] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const formRef = useRevealOnShow(showForm, formRevealNonce);

  const asOf = currentDate();
  const bookMark = totalPrivateMark(privateHoldings);
  const bookCost = totalPrivateCost(privateHoldings);
  const liquidNw = (totalMarketValue ?? 0) + book.cashBalance;
  const warnings = useMemo(
    () => concentrationWarnings(privateHoldings, liquidNw),
    [privateHoldings, liquidNw],
  );

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function startEdit(h: PrivateHolding) {
    setEditingId(h.id);
    setForm({
      company: h.company,
      platform: h.platform,
      person: h.person,
      quantity: h.quantity,
      cost: h.cost,
      mark: h.mark,
      markAsOf: h.markAsOf ?? "",
      shareClass: h.shareClass ?? "",
      lastRoundNote: h.lastRoundNote ?? "",
      haircutPct: h.haircutPct,
      notes: h.notes ?? "",
    });
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function save() {
    if (isReadOnly || !form.company.trim() || form.cost < 0) return;
    const qty =
      form.quantity != null && form.quantity > 0 ? form.quantity : undefined;
    upsertPrivateHolding({
      id: editingId ?? newPrivateHoldingId(),
      company: form.company.trim(),
      platform: form.platform,
      person: form.person,
      quantity: qty,
      cost: form.cost,
      mark: form.mark && form.mark > 0 ? form.mark : undefined,
      markAsOf: form.markAsOf || undefined,
      shareClass: form.shareClass || undefined,
      lastRoundNote: form.lastRoundNote || undefined,
      haircutPct: form.haircutPct,
      notes: form.notes || undefined,
    });
    setShowForm(false);
  }

  return (
    <div>
      <PageHeader
        title="Private holdings"
        subtitle="What unlisted shares are worth, and which marks have gone stale."
        actions={
          !isReadOnly ? (
            <Button size="sm" onClick={startAdd}>
              Add holding
            </Button>
          ) : undefined
        }
      />
      <SectionTabs section="wealth" />

      <MetricStrip className="mb-[var(--space-section)]" cols={3}>
        <MetricCard
          weight="hero"
          label="Current value"
          value={bookMark}
          iconTone="neutral"
          icon={<IconLayers size={16} />}
          footer="Latest valuation, or cost where there is none"
        />
        <MetricCard
          weight="quiet"
          label="Cost"
          value={bookCost}
          iconTone="neutral"
        />
        <MetricCard
          weight="quiet"
          label="Share of liquid wealth"
          info={<InfoTip term="concentration" />}
          value={
            liquidNw > 0 ? `${((bookMark / liquidNw) * 100).toFixed(0)}%` : "—"
          }
          iconTone="info"
          footer={`Markets plus cash ≈ ${gbp(liquidNw, 0)}`}
        />
      </MetricStrip>

      <ValuationSnapshotChart
        domain="private"
        currentGbp={bookMark}
        persist={!isDemo}
        caption="Valuation · a mark each month"
      />

      {warnings.length > 0 ? (
        <Card className="mb-5 border-[var(--color-warn)]/30 bg-[var(--color-wash-warn)]">
          <CardHeader
            title="Concentration"
            meta="Soft limits on how much sits in unlisted names"
          />
          <ul className="list-inside list-disc space-y-1 text-sm text-[var(--color-ink-secondary)]">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {showForm && !isReadOnly ? (
        <div ref={formRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
          <PrivateHoldingForm
            form={form}
            editingId={editingId}
            onChange={setForm}
            onSave={save}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {privateHoldings.length === 0 ? (
          <EmptyState
            title="No private holdings yet"
            description="Add a Crowdcube or Seedrs investment with what it cost to track it here."
            action={
              !isReadOnly ? (
                <Button onClick={startAdd}>Add holding</Button>
              ) : undefined
            }
          />
        ) : (
          privateHoldings.map((h) => {
            const mark = effectiveMark(h);
            const pnl = unrealisedPnl(h);
            const stale = isMarkStale(h, asOf);
            const costOnly = h.mark == null || h.mark <= 0;
            return (
              <Card key={h.id}>
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{h.company}</h3>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Chip>
                        {PLATFORMS.find((p) => p.id === h.platform)?.label}
                      </Chip>
                      <Chip>{personLabel(h.person)}</Chip>
                      {stale ? <Chip tone="warn">Stale valuation</Chip> : null}
                      {costOnly ? <Chip tone="warn">At cost</Chip> : null}
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Shares
                        </dt>
                        <dd className="font-medium tabular">
                          {formatQty(h.quantity)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Valuation
                        </dt>
                        <dd className="font-medium tabular">{gbp(mark, 0)}</dd>
                        {markPerShare(h) != null ? (
                          <dd className="text-[11px] text-[var(--color-muted)] tabular">
                            {gbp(markPerShare(h)!, 2)}/share
                          </dd>
                        ) : null}
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Cost
                        </dt>
                        <dd className="font-medium tabular">
                          {gbp(h.cost, 0)}
                        </dd>
                        {costPerShare(h) != null ? (
                          <dd className="text-[11px] text-[var(--color-muted)] tabular">
                            {gbp(costPerShare(h)!, 2)}/share
                          </dd>
                        ) : null}
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Unrealised gain
                        </dt>
                        <dd>
                          <Money value={pnl} size="sm" signed />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Valued on
                        </dt>
                        <dd className="font-medium">
                          {h.markAsOf ? formatDate(h.markAsOf) : "—"}
                        </dd>
                      </div>
                      {h.shareClass ? (
                        <div>
                          <dt className="text-xs text-[var(--color-muted)]">
                            Share class
                          </dt>
                          <dd className="font-medium">{h.shareClass}</dd>
                        </div>
                      ) : null}
                    </dl>
                    {h.lastRoundNote ? (
                      <p className="mt-2 text-xs text-[var(--color-muted)]">
                        {h.lastRoundNote}
                      </p>
                    ) : null}
                  </div>
                  {!isReadOnly ? (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => startEdit(h)}
                      >
                        Edit holding
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          if (
                            confirm(
                              `Delete ${h.company}? Its value leaves net worth.`,
                            )
                          )
                            removePrivateHolding(h.id);
                        }}
                      >
                        Delete holding
                      </Button>
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
