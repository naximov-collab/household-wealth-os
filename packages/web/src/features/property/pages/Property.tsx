import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  mortgageBalanceForProperty,
  newPropertyId,
  ownedValue,
  propertyGrossYield,
  propertyLtv,
  propertyNetYield,
  propertyRealTerms,
  type CpiIndexPoint,
  type PropertyRecord,
  currentDate,
} from "@investment-tracker/core";
import {
  embeddedUkCpiSeries,
  householdCpiSource,
  loadUkCpiSeries,
} from "@/features/property/lib/ukCpi";
import {
  Button,
  Card,
  Chip,
  EmptyHint,
  InfoTip,
  MetricCard,
  Money,
  PageHeader,
} from "@/shared/ui";
import { IconCreditCard, IconHomeProp, IconLayers } from "@/shared/icons";
import { gbp, pct, ratioPct } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import {
  REVEAL_SCROLL_MARGIN,
  useRevealOnShow,
} from "@/shared/useRevealOnShow";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { ValuationSnapshotChart } from "@/features/wealth/components/ValuationSnapshotChart";
import {
  KINDS,
  PropertyForm,
  type PropertyFormValues,
} from "@/features/property/components/PropertyForm";

function emptyForm(): PropertyFormValues {
  const today = currentDate();
  return {
    label: "",
    kind: "main_home",
    person: "joint",
    ownershipPct: 100,
    purchasePrice: 0,
    purchaseDate: "",
    estimatedValue: 0,
    valueAsOf: today,
    monthlyRent: undefined,
    monthlyCosts: undefined,
    linkedLiabilityId: undefined,
    notes: "",
  };
}

export function PropertyPage() {
  const { isDemo } = useAppMode();
  const {
    properties,
    liabilities,
    upsertProperty,
    removeProperty,
    isReadOnly,
  } = useWealth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [showForm, setShowForm] = useState(false);
  const [formRevealNonce, setFormRevealNonce] = useState(0);
  const formRef = useRevealOnShow(showForm, formRevealNonce);
  /** Real terms = inflate purchase price with UK CPI to compare with today’s value */
  const [realTerms, setRealTerms] = useState(false);
  const [cpiSeries, setCpiSeries] = useState<CpiIndexPoint[]>(() =>
    embeddedUkCpiSeries(),
  );
  const [cpiSource, setCpiSource] = useState(householdCpiSource(false));

  useEffect(() => {
    let cancelled = false;
    void loadUkCpiSeries().then((b) => {
      if (cancelled) return;
      setCpiSeries(b.series);
      setCpiSource(b.source);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const totalValue = properties.reduce((s, p) => s + ownedValue(p), 0);
  const purchaseSeeds = useMemo(
    () =>
      properties.flatMap((p) => {
        if (!p.purchaseDate || !(p.purchasePrice > 0)) return [];
        const month = p.purchaseDate.slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) return [];
        const share = Math.min(100, Math.max(0, p.ownershipPct)) / 100;
        return [{ month, valueGbp: p.purchasePrice * share }];
      }),
    [properties],
  );

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function startEdit(p: PropertyRecord) {
    setEditingId(p.id);
    setForm({
      label: p.label,
      kind: p.kind,
      person: p.person,
      ownershipPct: p.ownershipPct,
      purchasePrice: p.purchasePrice,
      purchaseDate: p.purchaseDate ?? "",
      estimatedValue: p.estimatedValue,
      valueAsOf: p.valueAsOf,
      monthlyRent: p.monthlyRent,
      monthlyCosts: p.monthlyCosts,
      linkedLiabilityId: p.linkedLiabilityId,
      notes: p.notes ?? "",
    });
    setShowForm(true);
    setFormRevealNonce((n) => n + 1);
  }

  function save() {
    if (isReadOnly) return;
    if (!form.label.trim() || form.estimatedValue <= 0) return;
    const record: PropertyRecord = {
      id: editingId ?? newPropertyId(),
      label: form.label.trim(),
      kind: form.kind,
      person: form.person,
      ownershipPct: form.ownershipPct,
      purchasePrice: form.purchasePrice,
      purchaseDate: form.purchaseDate || undefined,
      estimatedValue: form.estimatedValue,
      valueAsOf: form.valueAsOf,
      monthlyRent: form.monthlyRent,
      monthlyCosts: form.monthlyCosts,
      linkedLiabilityId: form.linkedLiabilityId || undefined,
      notes: form.notes || undefined,
    };
    upsertProperty(record);
    setShowForm(false);
    setEditingId(null);
  }

  const mortgages = liabilities.filter((l) => l.kind === "mortgage");

  return (
    <div>
      <PageHeader
        title="Property"
        subtitle="What your homes are worth, what is owed on them, and the equity left over."
        actions={
          <>
            <Button
              variant={realTerms ? "primary" : "secondary"}
              size="sm"
              role="switch"
              aria-checked={realTerms}
              onClick={() => setRealTerms((v) => !v)}
            >
              {realTerms ? "Inflation-adjusted · on" : "Inflation-adjusted · off"}
            </Button>
            {!isReadOnly ? (
              <Button size="sm" onClick={startAdd}>
                Add property
              </Button>
            ) : null}
          </>
        }
      />
      <SectionTabs section="wealth" />

      {realTerms ? (
        <p className="mb-4 text-xs leading-relaxed text-[var(--color-muted)]">
          Purchase prices are restated in today&apos;s money using the UK
          price index <InfoTip term="cpi" />, so the gain shows what each
          property really made. The comparison uses {cpiSource}. Each property
          needs a purchase price and date.
        </p>
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Owned value"
          value={totalValue}
          iconTone="warn"
          icon={<IconHomeProp size={16} />}
        />
        <MetricCard
          label="Properties"
          value={String(properties.length)}
          iconTone="neutral"
          icon={<IconLayers size={16} />}
        />
        <MetricCard
          label="Linked mortgages"
          info={<InfoTip term="ltv" />}
          value={String(mortgages.length)}
          iconTone="negative"
          icon={<IconCreditCard size={16} />}
          footer={
            <>
              Sets loan to value · link on each property or from{" "}
              <Link
                to="/debts"
                className="font-semibold text-[var(--color-accent)] hover:underline"
              >
                Debts
              </Link>
            </>
          }
        />
      </div>

      <ValuationSnapshotChart
        domain="property"
        currentGbp={totalValue}
        persist={!isDemo}
        seeds={purchaseSeeds}
        caption="Owned value · purchase prices, then a mark each month"
      />

      {showForm && !isReadOnly ? (
        <div ref={formRef} className={`mb-5 ${REVEAL_SCROLL_MARGIN}`}>
          <PropertyForm
            form={form}
            editingId={editingId}
            mortgages={mortgages}
            onChange={setForm}
            onSave={save}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {properties.length === 0 ? (
          <Card>
            <EmptyHint>
              No properties yet. Add your main home or a buy to let to count
              its equity in net worth.
            </EmptyHint>
          </Card>
        ) : (
          properties.map((p) => {
            // Prefer property.linkedLiabilityId; fall back to liability.linkedPropertyId
            const mortBal = mortgageBalanceForProperty(p, liabilities);
            const ltv = propertyLtv(p.estimatedValue, mortBal);
            const equity = ownedValue(p) - mortBal * (p.ownershipPct / 100);
            const gy = propertyGrossYield(p);
            const ny = propertyNetYield(p);
            const real = realTerms
              ? propertyRealTerms(p, cpiSeries, p.valueAsOf)
              : null;
            return (
              <Card key={p.id}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold">{p.label}</h3>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Chip>{KINDS.find((k) => k.id === p.kind)?.label}</Chip>
                      <Chip>{personLabel(p.person)}</Chip>
                      {ltv != null ? (
                        <Chip tone={ltv > 0.75 ? "warn" : "accent"}>
                          LTV {ratioPct(ltv * 100)}
                        </Chip>
                      ) : null}
                      {realTerms ? (
                        <Chip tone="accent">Inflation-adjusted</Chip>
                      ) : null}
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Estimated value
                        </dt>
                        <dd className="font-medium tabular">
                          {gbp(p.estimatedValue, 0)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Your share ({p.ownershipPct}%)
                        </dt>
                        <dd className="font-medium tabular">
                          {gbp(ownedValue(p), 0)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Equity after mortgage
                        </dt>
                        <dd className="font-medium tabular">
                          {gbp(equity, 0)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--color-muted)]">
                          Rental yield
                        </dt>
                        <dd className="font-medium tabular">
                          {gy != null ? `${pct(gy * 100, 1)} gross` : "—"}
                          {ny != null ? ` · ${pct(ny * 100, 1)} net` : ""}
                        </dd>
                      </div>
                    </dl>
                    {realTerms ? (
                      real ? (
                        <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--color-line)] pt-2 text-sm sm:grid-cols-4">
                          <div>
                            <dt className="text-xs text-[var(--color-muted)]">
                              Purchase price
                            </dt>
                            <dd className="font-medium tabular">
                              {gbp(real.purchasePrice, 0)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[var(--color-muted)]">
                              Purchase in today&apos;s £
                            </dt>
                            <dd className="font-medium tabular">
                              {gbp(real.purchaseInAsOfGbp, 0)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[var(--color-muted)]">
                              Change
                            </dt>
                            <dd className="font-medium tabular">
                              <Money value={real.nominalChange} size="sm" signed />
                              {real.nominalPct != null ? (
                                <span className="ml-1 text-xs text-[var(--color-muted)]">
                                  {pct(real.nominalPct * 100, 1)}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-[var(--color-muted)]">
                              Change after inflation
                            </dt>
                            <dd className="font-medium tabular">
                              <Money value={real.realChange} size="sm" signed />
                              {real.realPct != null ? (
                                <span className="ml-1 text-xs text-[var(--color-muted)]">
                                  {pct(real.realPct * 100, 1)}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="mt-3 text-xs text-[var(--color-muted)]">
                          Add a purchase price and date to see the change after
                          inflation.
                        </p>
                      )
                    ) : null}
                  </div>
                  {!isReadOnly ? (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => startEdit(p)}
                      >
                        Edit property
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          if (
                            confirm(
                              `Delete ${p.label}? Its equity leaves net worth.`,
                            )
                          )
                            removeProperty(p.id);
                        }}
                      >
                        Delete property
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
