/**
 * Holding page answer: for a share you hold, what to do this week from the
 * decision board; for one you do not, where it stands in the Market scan.
 * The case for and against is folded under "Why".
 */

import type { TapeStats } from "@investment-tracker/engine";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useRankedReviewQueue } from "@/features/markets/lib/reviewQueue";
import { useDecisionBoard } from "@/features/markets/lib/decisionBoard";
import { holdingAnswer } from "@/features/markets/lib/holdingAnswer";
import { scanLineFor } from "@/features/markets/lib/marketScan";
import { useScoutCandle } from "@/features/markets/lib/scoutCandle";
import { HoldingSteelmanCard } from "@/features/markets/components/HoldingSteelmanCard";
import { Card, Chip } from "@/shared/ui";

export function HoldingAnswerCard({
  symbol,
  displayName,
  stats,
  bookWeightPct,
  held = true,
}: {
  symbol: string;
  displayName: string;
  stats: TapeStats | null;
  bookWeightPct: number | null;
  /** False for a share you do not own: no "what to do" verdict, just the scan. */
  held?: boolean;
}) {
  const { isDemo } = useAppMode();
  const { items } = useRankedReviewQueue();
  const { board, loading } = useDecisionBoard(isDemo, items);
  const { scan } = useScoutCandle(isDemo);
  const scanLine = scanLineFor(scan, symbol);
  const sym = symbol.toUpperCase();
  const status = board?.holdings.find((h) => h.symbol === sym) ?? null;
  const action = board?.actions.find((a) => a.symbol === sym) ?? null;
  const context = board?.context.filter((c) => c.symbol === sym) ?? [];
  const answer = holdingAnswer(status, action);
  return (
    <Card className="space-y-3 p-4">
      <div data-testid="holding-answer" className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">
          {held ? "What to do" : "Market scan"}
        </p>
        {!held ? (
          scanLine ? null : (
            <p className="text-sm text-[var(--color-muted)]">Not in today's Market scan ranking.</p>
          )
        ) : !board && loading ? (
          <p className="text-sm text-[var(--color-muted)]">Reading this week's signals…</p>
        ) : (
          <>
            <Chip tone={answer.tone}>{answer.chip}</Chip>
            <p className="text-sm text-[var(--color-ink-secondary)]">{answer.sentence}</p>
          </>
        )}
        {scanLine ? (
          <p className="text-xs text-[var(--color-ink-secondary)]" data-testid="holding-scan-line">
            {held ? <span className="font-semibold text-[var(--color-ink)]">Market scan: </span> : null}
            {scanLine.headline}.{scanLine.evidence ? ` ${scanLine.evidence}` : ""}
          </p>
        ) : null}
      </div>
      <details className="group" data-testid="holding-answer-why">
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-[var(--color-accent)]">
          Why
        </summary>
        <div className="space-y-3">
          {!held ? null : context.length > 0 ? (
            <ul className="space-y-2">
              {context.map((c) => (
                <li key={c.label} className="text-xs text-[var(--color-ink-secondary)]">
                  <span className="font-medium text-[var(--color-ink)]">{c.label}.</span> {c.why}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[var(--color-muted)]">
              No chart reading, rule or brief label stands out for this holding this week.
            </p>
          )}
          <HoldingSteelmanCard symbol={symbol} displayName={displayName} stats={stats} bookWeightPct={bookWeightPct} />
        </div>
      </details>
    </Card>
  );
}
