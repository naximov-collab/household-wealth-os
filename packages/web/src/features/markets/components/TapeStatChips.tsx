import { Chip } from "@/shared/ui";
import { withMinus } from "@/shared/format";
import type { TapeStats } from "@investment-tracker/engine";

function fmtPct(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return withMinus(`${sign}${n.toFixed(digits)}%`);
}

/** Compact tape chips for Portfolio rows and the Holding stats strip. */
export function TapeStatChips({
  stats,
  dense = false,
}: {
  stats: TapeStats | null | undefined;
  dense?: boolean;
}) {
  if (!stats) return null;
  const rsi = stats.rsi14;
  // Colour rule: green/red only for price moves. Status reads in words;
  // amber marks "worth a look" (stretched, far below the high).
  const rsiTone = rsi != null && rsi >= 70 ? "warn" : "neutral";
  const rsiWord = rsi == null ? "" : rsi >= 70 ? " · stretched" : rsi <= 35 ? " · weak" : "";
  const below = stats.range?.pctBelowHigh;
  const t50 = stats.trend.above50;
  const t200 = stats.trend.above200;

  return (
    <div className={`flex flex-wrap items-center gap-1 ${dense ? "" : "gap-1.5"}`}>
      {rsi != null ? (
        <Chip tone={rsiTone}>RSI {Math.round(rsi)}{rsiWord}</Chip>
      ) : null}
      {below != null ? (
        <Chip tone={below > 20 ? "warn" : "neutral"}>
          {below < 1 ? "Near year high" : `${below.toFixed(0)}% below year high`}
        </Chip>
      ) : null}
      {t50 != null ? (
        <Chip tone="neutral">{t50 ? "Above" : "Below"} 50-day average</Chip>
      ) : null}
      {t200 != null ? (
        <Chip tone="neutral">{t200 ? "Above" : "Below"} 200-day average</Chip>
      ) : null}
      {stats.change1m != null ? (
        <Chip tone={stats.change1m >= 0 ? "positive" : "negative"}>
          1M {fmtPct(stats.change1m, dense ? 0 : 1)}
        </Chip>
      ) : null}
      {stats.change3m != null ? (
        <Chip tone={stats.change3m >= 0 ? "positive" : "negative"}>
          3M {fmtPct(stats.change3m, dense ? 0 : 1)}
        </Chip>
      ) : null}
      {stats.atrPct != null && stats.atr != null ? (
        <span title={`Average true range over 14 days. A stop two ATRs under the last close sits near ${(stats.lastClose - 2 * stats.atr).toFixed(2)}.`}>
          <Chip tone="neutral">Moves ±{stats.atrPct.toFixed(1)}% a day</Chip>
        </span>
      ) : null}
      {stats.change1y != null ? (
        <Chip tone={stats.change1y >= 0 ? "positive" : "negative"}>
          1Y {fmtPct(stats.change1y, dense ? 0 : 1)}
        </Chip>
      ) : null}
    </div>
  );
}
