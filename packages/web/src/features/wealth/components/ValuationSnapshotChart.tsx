import { useEffect, useMemo, useState } from "react";
import { currentMonth, monthLabel } from "@investment-tracker/core";
import { Card } from "@/shared/ui";
import { WealthLineChart } from "@/shared/WealthLineChart";
import {
  mergeValuationPoints,
  recordValuationSnapshot,
  snapshotsFor,
  valuationBag,
  type SeedPoint,
  type ValuationDomain,
} from "@/features/wealth/lib/valuationSnapshots";

function tickLabel(month: string, i: number, n: number): string {
  const short = monthLabel(month).replace(/ (\d{4})$/, (_, y) => ` ${String(y).slice(2)}`);
  if (n <= 8) return short;
  return i === 0 || i === n - 1 || month.endsWith("-01") ? short : "";
}

export function ValuationSnapshotChart({
  domain,
  currentGbp,
  persist,
  seeds = [],
  caption = "Monthly mark · Historic only",
}: {
  domain: ValuationDomain;
  currentGbp: number;
  persist: boolean;
  seeds?: SeedPoint[];
  caption?: string;
}) {
  const [tick, setTick] = useState(0);

  useEffect(() => valuationBag.onChange(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    if (!persist || !Number.isFinite(currentGbp)) return;
    recordValuationSnapshot(domain, currentGbp);
    setTick((n) => n + 1);
  }, [domain, currentGbp, persist]);

  const points = useMemo(() => {
    const stored = snapshotsFor(domain);
    return mergeValuationPoints(stored, seeds, {
      month: currentMonth(),
      valueGbp: currentGbp,
    });
  }, [domain, currentGbp, tick, JSON.stringify(seeds)]);

  if (!Number.isFinite(currentGbp) && points.length === 0) return null;

  const axis = points.map((p, i) => ({
    key: p.month,
    label: tickLabel(p.month, i, points.length) || monthLabel(p.month).slice(0, 3),
    hoverLabel: monthLabel(p.month),
  }));

  return (
    <Card className="mb-5">
      <WealthLineChart
        title="Valuation"
        caption={caption}
        axis={axis}
        series={[
          {
            id: "historic",
            label: "Historic",
            kind: "historic",
            values: points.map((p) => p.valueGbp),
          },
        ]}
        emptyText="No valuation yet."
        ariaLabel="Monthly valuation"
      />
    </Card>
  );
}
