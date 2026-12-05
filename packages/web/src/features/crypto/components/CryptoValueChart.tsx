import { useEffect, useMemo, useRef, useState } from "react";
import {
  cryptoMarketValue,
  monthLabel,
  type CryptoPosition,
} from "@investment-tracker/core";
import {
  buildCryptoValueSeries,
  fetchCryptoWeeklyGbp,
  localIsoDate,
  syntheticWeeklyHistory,
  type WeeklyPoint,
} from "@/features/crypto/lib/cryptoHistory";
import {
  cryptoHistoryBag,
  emptyCryptoHistory,
  historyByAsset,
  loadCryptoHistory,
  pruneCryptoHistory,
  saveCryptoHistory,
  upsertCryptoHistory,
  weeklyRefreshDue,
  type CryptoHistoryBag,
} from "@/features/crypto/lib/cryptoHistoryStore";
import { normalizeAsset } from "@/features/crypto/lib/cryptoPrices";
import { recordValuationSnapshot } from "@/features/wealth/lib/valuationSnapshots";
import { cn, formatDateShort } from "@/shared/format";
import { Card, CardHeader, InfoTip } from "@/shared/ui";
import { WealthLineChart } from "@/shared/WealthLineChart";

type Range = "1y" | "3y" | "max";

const RANGES: Array<{ id: Range; label: string; years: number | null }> = [
  { id: "1y", label: "1y", years: 1 },
  { id: "3y", label: "3y", years: 3 },
  { id: "max", label: "Max", years: null },
];

/** Demo draws five years so the feature reads the same as Live. */
const DEMO_WEEKS = 5 * 52;

/** Coins worth pricing by the week — a lump-sum mark with no quantity stays flat. */
function heldAssets(positions: CryptoPosition[]): string[] {
  return [
    ...new Set(
      positions
        .filter((p) => p.quantity > 0)
        .map((p) => normalizeAsset(p.asset))
        .filter(Boolean),
    ),
  ].sort();
}

/** Unit £ mark for a coin in Demo — priced positions only. */
function demoUnitPrice(positions: CryptoPosition[], asset: string): number {
  for (const p of positions) {
    if (normalizeAsset(p.asset) !== asset || p.quantity <= 0) continue;
    if (p.priceGbp != null && p.priceGbp > 0) return p.priceGbp;
    if (p.marketValueGbp != null && p.marketValueGbp > 0) {
      return p.marketValueGbp / p.quantity;
    }
  }
  return 0;
}

function sinceDate(today: Date, years: number): string {
  const d = new Date(today);
  d.setFullYear(d.getFullYear() - years);
  return localIsoDate(d);
}

/**
 * Crypto valuation over time: today's coins priced at each week's close for
 * up to five years (Yahoo, stored and refreshed weekly), ending on today's
 * live mark. Range buttons narrow the window; Demo draws a synthetic path.
 */
export function CryptoValueChart({
  positions,
  currentGbp,
  persist,
}: {
  positions: CryptoPosition[];
  currentGbp: number;
  /** Live mode: read and refresh the stored weekly history. Demo never writes. */
  persist: boolean;
}) {
  const [bag, setBag] = useState<CryptoHistoryBag>(() =>
    persist ? loadCryptoHistory() : emptyCryptoHistory(),
  );
  const [range, setRange] = useState<Range>("max");
  const [fetching, setFetching] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mounted = useRef(true);
  const inflight = useRef(false);
  const assetsKey = heldAssets(positions).join(",");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!persist) {
      setBag(emptyCryptoHistory());
      return;
    }
    setBag(loadCryptoHistory());
    return cryptoHistoryBag.onChange(() => setBag(loadCryptoHistory()));
  }, [persist]);

  // The monthly "what it was actually worth" mark keeps recording alongside.
  useEffect(() => {
    if (!persist || !Number.isFinite(currentGbp)) return;
    recordValuationSnapshot("crypto", currentGbp);
  }, [persist, currentGbp]);

  // Weekly cadence: a coin is fetched again only once its row is from an earlier week.
  // Every write to the shared bag schedules a household sync, so save only real changes.
  useEffect(() => {
    if (!persist || !assetsKey || inflight.current) return;
    const assets = assetsKey.split(",");
    const today = new Date();
    const loaded = loadCryptoHistory();
    const stored = pruneCryptoHistory(loaded, assets);
    const due = assets.filter((a) =>
      weeklyRefreshDue(stored.series.find((r) => r.id === a), today),
    );
    if (due.length === 0) {
      if (stored !== loaded) {
        saveCryptoHistory(stored);
        setBag(stored);
      }
      return;
    }
    inflight.current = true;
    setFetching(true);
    void (async () => {
      try {
        const res = await fetchCryptoWeeklyGbp(due);
        const base = pruneCryptoHistory(loadCryptoHistory(), assets);
        let next = base;
        for (const asset of due) {
          const hit = res.byAsset[asset];
          if (hit) {
            next = upsertCryptoHistory(next, asset, hit.points, {
              symbol: hit.symbol,
              now: today,
            });
          } else if (res.missing.includes(asset)) {
            // Yahoo has no series: an empty row spaces the retry to next week.
            next = upsertCryptoHistory(next, asset, [], { now: today });
          }
          // A transient error leaves the row as it was, so the next visit retries.
        }
        if (next !== base) saveCryptoHistory(next);
        if (!mounted.current) return;
        setBag(next);
        const fetchedNothing = Object.keys(res.byAsset).length === 0 && res.errors.length > 0;
        setNote(
          fetchedNothing
            ? "Weekly prices could not be fetched — showing what is stored."
            : res.missing.length > 0
              ? `No weekly prices for ${res.missing.join(", ")} — carried at today's value.`
              : null,
        );
      } catch {
        if (mounted.current) {
          setNote("Weekly prices could not be fetched — showing what is stored.");
        }
      } finally {
        inflight.current = false;
        if (mounted.current) setFetching(false);
      }
    })();
  }, [persist, assetsKey]);

  // One Date per calendar day keeps the memoised series stable between renders.
  const todayKey = localIsoDate(new Date());
  const today = useMemo(() => new Date(), [todayKey]);

  const history = useMemo<Record<string, WeeklyPoint[]>>(() => {
    if (persist) return historyByAsset(bag);
    const out: Record<string, WeeklyPoint[]> = {};
    for (const asset of assetsKey.split(",").filter(Boolean)) {
      const unit = demoUnitPrice(positions, asset);
      if (unit > 0) out[asset] = syntheticWeeklyHistory(asset, unit, DEMO_WEEKS, today);
    }
    return out;
  }, [persist, bag, assetsKey, positions, today]);

  const all = useMemo(
    () => buildCryptoValueSeries({ positions, history, today, currentGbp }),
    [positions, history, today, currentGbp],
  );

  const years = RANGES.find((r) => r.id === range)?.years ?? null;
  const since = years != null ? sinceDate(today, years) : null;
  const points = since ? all.filter((p) => p.today || p.date >= since) : all;

  if (!positions.some((p) => p.quantity > 0 || cryptoMarketValue(p) > 0)) return null;

  const first = points[0];
  const spanLabel =
    first && points.length > 1 ? `since ${monthLabel(first.date.slice(0, 7))}` : null;
  const caption = fetching
    ? "Fetching weekly prices…"
    : ["Today's coins at each week's close", spanLabel].filter(Boolean).join(" · ");

  return (
    <Card className="mb-5">
      <CardHeader
        title="Valuation"
        meta={caption}
        info={
          <InfoTip
            label="About this chart"
            text="Your current coins priced at each week's closing price, ending on today's mark. Prices refresh once a week and are kept, so the history builds up. It shows what this stack was worth over time, not what you owned back then."
          />
        }
        action={
          <div className="cf-zoom-seg" role="group" aria-label="Chart range">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={range === r.id}
                className={cn("cf-zoom-tab", range === r.id && "is-active")}
                onClick={() => setRange(r.id)}
              >
                {r.label}
              </button>
            ))}
          </div>
        }
      />
      {points.length < 2 ? (
        <p className="text-sm text-[var(--color-muted)]">
          {fetching
            ? "Fetching five years of weekly prices…"
            : "Weekly prices are not available for these coins yet — the line starts once they arrive."}
        </p>
      ) : (
        <WealthLineChart
          axis={points.map((p) => ({
            key: p.date,
            label: monthLabel(p.date.slice(0, 7)),
            hoverLabel: p.today ? `Today · ${formatDateShort(p.date)}` : formatDateShort(p.date),
          }))}
          series={[
            {
              id: "value",
              label: "Value",
              kind: "historic",
              values: points.map((p) => p.valueGbp),
            },
          ]}
          ariaLabel="Crypto value by week"
        />
      )}
      {note ? (
        <p className="mt-2 text-[11px] text-[var(--color-muted)]">{note}</p>
      ) : null}
    </Card>
  );
}
