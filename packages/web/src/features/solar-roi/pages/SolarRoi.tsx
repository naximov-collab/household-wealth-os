import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  HA_SEEDED_ENERGY_MONTHS,
  computeSolarRoi,
  energyMonthNet,
  type CpiIndexPoint,
  type EnergyMonthRow,
  type SolarRoiConfig,
} from "@investment-tracker/core";
import {
  ActualVsBaselineChart,
  CumulativePaybackChart,
} from "@/features/solar-roi/components/SolarRoiCharts";
import { MonthEditor } from "@/features/solar-roi/components/MonthEditor";
import { EnergyMonthTable } from "@/features/solar-roi/components/EnergyMonthTable";
import { InstallSettingsCard } from "@/features/solar-roi/components/InstallSettingsCard";
import {
  draftFromEnergyRow,
  emptyMonthDraft,
  energyMonthFromDraft,
  type MonthDraft,
} from "@/features/solar-roi/lib/energyMonthDraft";
import {
  defaultSolarRoiStore,
  loadSolarRoiStore,
  onSolarRoiStoreChange,
  persistRemoveEnergyMonth,
  persistSolarRoiConfig,
  persistUpsertEnergyMonth,
  saveSolarRoiStore,
  upsertEnergyMonth,
  type SolarRoiStore,
} from "@/features/solar-roi/lib/solarRoiStore";
import {
  embeddedUkCpiSeries,
  householdCpiSource,
  loadUkCpiSeries,
} from "@/features/property/lib/ukCpi";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  EmptyState,
  InfoTip,
  MetricCard,
  MetricStrip,
  Money,
  PageHeader,
} from "@/shared/ui";
import { IconClock, IconCoin, IconSun, IconTrend } from "@/shared/icons";
import { gbp, gbpPrecise, pct } from "@/shared/format";
import { useRevealOnShow } from "@/shared/useRevealOnShow";

export function SolarRoiPage() {
  const { isDemo } = useAppMode();
  const { showToast } = useToast();
  const [store, setStore] = useState<SolarRoiStore>(() =>
    isDemo ? defaultSolarRoiStore() : loadSolarRoiStore(),
  );
  const [cpiSeries, setCpiSeries] = useState<CpiIndexPoint[]>(() =>
    embeddedUkCpiSeries(),
  );
  const [cpiSource, setCpiSource] = useState(householdCpiSource(false));
  const [dirty, setDirty] = useState(false);
  const [editRow, setEditRow] = useState<MonthDraft | null>(null);
  const [editingMonth, setEditingMonth] = useState<string | null>(null);
  const [editRevealNonce, setEditRevealNonce] = useState(0);
  const editRef = useRevealOnShow(editRow != null, editRevealNonce);
  const storeRef = useRef(store);
  const dirtyRef = useRef(dirty);
  const editOpenRef = useRef(editRow != null);
  storeRef.current = store;
  dirtyRef.current = dirty;
  editOpenRef.current = editRow != null;

  useEffect(() => {
    setStore(isDemo ? defaultSolarRoiStore() : loadSolarRoiStore());
    setDirty(false);
    setEditRow(null);
    setEditingMonth(null);
  }, [isDemo]);

  useEffect(() => {
    if (isDemo) return;
    return onSolarRoiStoreChange(() => {
      if (dirtyRef.current || editOpenRef.current) return;
      const next = loadSolarRoiStore();
      if (JSON.stringify(next) === JSON.stringify(storeRef.current)) return;
      setStore(next);
      setDirty(false);
    });
  }, [isDemo]);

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

  const isReadOnly = isDemo;

  const summary = useMemo(
    () => computeSolarRoi(store.months, store.config, cpiSeries),
    [store.months, store.config, cpiSeries],
  );

  function updateConfig(patch: Partial<SolarRoiConfig>) {
    if (isReadOnly) return;
    try {
      setStore(persistSolarRoiConfig(store, patch));
      setDirty(false);
    } catch (err) {
      setStore({
        ...store,
        config: { ...store.config, ...patch },
      });
      persistFailed(err);
    }
  }

  function persistFailed(err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "This browser could not store that change.";
    showToast({
      title: "Home energy did not save",
      detail: message,
      tone: "error",
    });
    setDirty(true);
  }

  function persist(next: SolarRoiStore) {
    try {
      saveSolarRoiStore(next);
      setStore(next);
      setDirty(false);
    } catch (err) {
      setStore(next);
      persistFailed(err);
    }
  }

  function saveAll() {
    if (isReadOnly) return;
    persist({ ...store, seededFromHa: true });
  }

  function reseedFromHa() {
    if (isReadOnly) return;
    if (
      !window.confirm(
        "Reload the Octopus history (Jul 2025–Aug 2026)? Months you added or edited will be lost.",
      )
    ) {
      return;
    }
    const next = defaultSolarRoiStore();
    next.config = { ...store.config };
    persist(next);
  }

  function upsertMonth(draft: MonthDraft) {
    if (isReadOnly) return;
    const prior = store.months.find((m) => m.month === draft.month.slice(0, 7));
    const cleaned = energyMonthFromDraft(draft, prior);
    if (!cleaned) return;
    try {
      setStore(persistUpsertEnergyMonth(store, cleaned));
      setDirty(false);
      setEditRow(null);
      setEditingMonth(null);
    } catch (err) {
      setStore(upsertEnergyMonth(store, cleaned));
      persistFailed(err);
    }
  }

  function removeMonth(month: string) {
    if (isReadOnly) return;
    try {
      setStore(persistRemoveEnergyMonth(store, month));
      setDirty(false);
    } catch (err) {
      setStore({
        ...store,
        months: store.months.filter((m) => m.month !== month),
      });
      persistFailed(err);
    }
  }

  function startAdd() {
    setEditingMonth(null);
    setEditRow(emptyMonthDraft());
    setEditRevealNonce((n) => n + 1);
  }

  function startEdit(row: EnergyMonthRow) {
    setEditingMonth(row.month);
    setEditRow(draftFromEnergyRow(row));
    setEditRevealNonce((n) => n + 1);
  }

  function cancelEdit() {
    setEditRow(null);
    setEditingMonth(null);
  }

  const editPrior =
    editRow != null
      ? store.months.find((m) => m.month === editRow.month.slice(0, 7))
      : undefined;
  const canSaveMonth =
    editRow != null && energyMonthFromDraft(editRow, editPrior) != null;
  const previewRow = editRow
    ? energyMonthFromDraft(editRow, editPrior)
    : null;
  const previewNote = previewRow
    ? ` Net bill to save: ${gbpPrecise(energyMonthNet(previewRow))}.`
    : "";

  const recoveredPct =
    summary.pctRecovered != null ? summary.pctRecovered * 100 : null;
  const annualRoiPct =
    summary.simpleAnnualRoi != null ? summary.simpleAnnualRoi * 100 : null;

  return (
    <div>
      <PageHeader
        title="Home energy"
        subtitle="How much the solar and battery install has saved against the old bills, and when it pays for itself."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Disclaimer variant="chip" />
            {dirty && !isReadOnly ? (
              <Chip tone="accent">Unsaved changes</Chip>
            ) : null}
          </div>
        }
        actions={
          <Link to="/property">
            <Button variant="secondary" size="sm">
              Open Property
            </Button>
          </Link>
        }
      />

      <MetricStrip className="mb-4">
        <MetricCard
          label="Cost recovered"
          value={recoveredPct != null ? `${recoveredPct.toFixed(1)}%` : "—"}
          iconTone="positive"
          icon={<IconSun size={16} />}
          footer={
            <>
              <Money value={summary.cumulativeSaving} size="sm" /> of the{" "}
              {gbp(summary.capexGbp)} install
            </>
          }
        />
        <MetricCard
          label="Still to recover"
          value={summary.remainingGbp}
          iconTone="warn"
          icon={<IconClock size={16} />}
          footer={
            summary.estMonthsRemaining != null
              ? `About ${summary.estMonthsRemaining} months at the current rate`
              : "Needs a positive monthly saving"
          }
        />
        <MetricCard
          label="Average monthly saving"
          value={
            summary.avgMonthlySaving != null
              ? gbp(summary.avgMonthlySaving)
              : "—"
          }
          iconTone="accent"
          icon={<IconCoin size={16} />}
          footer={`${summary.monthsLive} full month${
            summary.monthsLive === 1 ? "" : "s"
          } since install${
            summary.firstCountedMonth ? ` · from ${summary.firstCountedMonth}` : ""
          }`}
        />
        <MetricCard
          label="Yearly return"
          info={
            <InfoTip text="A year of savings at the current rate, divided by what the install cost." />
          }
          value={annualRoiPct != null ? pct(annualRoiPct) : "—"}
          iconTone="info"
          icon={<IconTrend size={16} />}
          footer={
            summary.annualisedSaving != null
              ? `${gbp(summary.annualisedSaving)}/yr at the current rate`
              : "Average month × 12"
          }
        />
      </MetricStrip>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Bills with and without solar"
            meta="Months since install · whole Octopus bill"
          />
          <ActualVsBaselineChart months={summary.months} />
        </Card>
        <Card>
          <CardHeader
            title="Payback progress"
            meta="Savings so far against the install cost"
          />
          <CumulativePaybackChart
            months={summary.months}
            capexGbp={summary.capexGbp}
          />
        </Card>
      </div>

      <InstallSettingsCard
        config={store.config}
        cpiSource={cpiSource}
        isReadOnly={isReadOnly}
        onChange={updateConfig}
        onSave={saveAll}
        onReseed={reseedFromHa}
      />

      {/* Month editor */}
      <Card className="mb-4">
        <CardHeader
          title="Monthly bills"
          meta={`${store.months.length} months`}
          action={
            !isReadOnly ? (
              <Button variant="secondary" size="sm" onClick={startAdd}>
                Add month
              </Button>
            ) : null
          }
        />

        {editRow ? (
          <MonthEditor
            draft={editRow}
            editingMonth={editingMonth}
            isReadOnly={isReadOnly}
            canSave={canSaveMonth}
            previewNote={previewNote}
            containerRef={editRef}
            onChange={setEditRow}
            onSave={() => upsertMonth(editRow)}
            onCancel={cancelEdit}
          />
        ) : null}

        <EnergyMonthTable
          months={summary.months}
          isReadOnly={isReadOnly}
          onEdit={(month) => {
            const src = store.months.find((x) => x.month === month);
            if (src) startEdit(src);
          }}
          onRemove={removeMonth}
        />
        {store.months.length === 0 ? (
          <EmptyState
            className="mt-3"
            title="No months yet"
            description={`Load the ${HA_SEEDED_ENERGY_MONTHS.length} months of Octopus history, or add a month by hand.`}
            action={
              !isReadOnly ? (
                <Button variant="secondary" size="sm" onClick={reseedFromHa}>
                  Load Octopus history
                </Button>
              ) : undefined
            }
          />
        ) : null}
      </Card>

      {summary.estPaybackDate ? (
        <p className="text-sm text-[var(--color-muted)]">
          At the current average saving, payback lands around{" "}
          <span className="font-medium text-[var(--color-ink)]">
            {summary.estPaybackDate}
          </span>
          {summary.trailing12mSaving != null
            ? ` · the last ${Math.min(12, summary.monthsLive)} months saved ${gbp(summary.trailing12mSaving)}`
            : null}
          .
        </p>
      ) : null}
    </div>
  );
}
