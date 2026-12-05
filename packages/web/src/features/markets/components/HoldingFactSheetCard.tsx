/**
 * Holding fact sheet — forward P/E, growth, earnings date (A3).
 */

import { useEffect, useState } from "react";
import { currentDate } from "@investment-tracker/core";
import {
  fetchFundamentals,
  type FundamentalsPayload,
} from "@/features/markets/lib/serverSymbols";
import { Card, Chip, Skeleton } from "@/shared/ui";
import { formatDate, pct } from "@/shared/format";

function demoEarningsDate(symbol: string): string {
  const asOf = currentDate();
  const t = Date.parse(`${asOf}T12:00:00Z`);
  const bump = symbol.toUpperCase() === "TSLA" ? 2 : 5;
  return new Date(t + bump * 86_400_000).toISOString().slice(0, 10);
}

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

export function HoldingFactSheetCard({
  symbol,
  demo,
}: {
  symbol: string;
  demo: boolean;
}) {
  const [data, setData] = useState<FundamentalsPayload | null>(null);
  const [loading, setLoading] = useState(!demo);

  useEffect(() => {
    if (demo) {
      setData({
        symbol,
        name: symbol,
        currency: symbol.endsWith(".L") ? "GBp" : "USD",
        growthProxy: 0.45,
        qualityProxy: 0.72,
        forwardPe: 22,
        trailingPe: 24,
        pegRatio: 1.4,
        revenueGrowth: 0.12,
        profitMargins: 0.18,
        fcfMargin: 0.22,
        earningsDate: demoEarningsDate(symbol),
        exDividendDate: null,
        rsi: 48,
        drawdownFromHigh: 0.15,
        summaryOnly: symbol.endsWith(".L"),
        vsOwnHistory: [
          {
            key: "forwardPe",
            current: 22,
            percentile: 0.28,
            sampleSize: 8,
            band: "cheap",
            label: "Forward P/E cheaper than ~72% of its own history",
          },
          {
            key: "pegRatio",
            current: 1.4,
            percentile: 0.32,
            sampleSize: 8,
            band: "cheap",
            label: "PEG cheaper than ~68% of its own history",
          },
          {
            key: "revenueGrowth",
            current: 0.12,
            percentile: 0.75,
            sampleSize: 8,
            band: "strong",
            label: "Growth stronger than ~75% of its own history",
          },
          {
            key: "fcfMargin",
            current: 0.22,
            percentile: 0.7,
            sampleSize: 8,
            band: "strong",
            label: "FCF margin stronger than ~70% of its own history",
          },
        ],
        fundValScore: 0.72,
        asOf: new Date().toISOString(),
      });
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchFundamentals(symbol)
      .then((row) => {
        if (!cancelled) setData(row);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, demo]);

  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">Facts</p>
        {data?.summaryOnly ? (
          <Chip tone="neutral">
            Summary only
          </Chip>
        ) : null}
        {data?.fundValScore != null ? (
          <Chip tone={data.fundValScore >= 0.6 ? "positive" : "neutral"}>
            Vs own history {Math.round(data.fundValScore * 100)}
          </Chip>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="h-20 w-full" />
      ) : !data ? (
        <p className="text-sm text-[var(--color-muted)]">
          Fundamentals are not available for this name yet.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Forward P/E</dt>
              <dd className="font-medium tabular">{fmtNum(data.forwardPe)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Trailing P/E</dt>
              <dd className="font-medium tabular">{fmtNum(data.trailingPe)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">PEG</dt>
              <dd className="font-medium tabular">{fmtNum(data.pegRatio, 2)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Revenue growth</dt>
              <dd className="font-medium tabular">
                {data.revenueGrowth != null
                  ? pct(data.revenueGrowth * 100, 0)
                  : data.growthProxy != null
                    ? pct(data.growthProxy * 100, 0)
                    : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">FCF margin</dt>
              <dd className="font-medium tabular">
                {data.fcfMargin != null
                  ? pct(data.fcfMargin * 100, 0)
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Next earnings</dt>
              <dd className="font-medium">
                {data.earningsDate ? formatDate(data.earningsDate) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--color-muted)]">Ex-dividend</dt>
              <dd className="font-medium">
                {data.exDividendDate ? formatDate(data.exDividendDate) : "—"}
              </dd>
            </div>
          </dl>
          {(data.vsOwnHistory ?? []).filter((row) => row.band !== "thin")
            .length > 0 ? (
            <ul className="mt-3 space-y-1.5">
              {(data.vsOwnHistory ?? [])
                .filter((row) => row.band !== "thin")
                .map((row) => (
                <li
                  key={row.key}
                  className="text-xs text-[var(--color-muted)]"
                >
                  {/* The label already says cheaper / richer / stronger; a
                      separate "cheap —" prefix only repeated it. */}
                  {row.label}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </Card>
  );
}
