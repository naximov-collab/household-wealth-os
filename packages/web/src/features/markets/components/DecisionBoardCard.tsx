/**
 * "This week": at most a few actions, each from Alex's own rules or a signal
 * with tested evidence. Everything else is folded away as context. "All clear"
 * is a real answer.
 */

import { Link } from "react-router-dom";
import type { Decision, DecisionKind } from "@investment-tracker/engine";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useRankedReviewQueue } from "@/features/markets/lib/reviewQueue";
import { useDecisionBoard } from "@/features/markets/lib/decisionBoard";
import { PortfolioShapeStrip } from "@/features/markets/components/PortfolioShapeStrip";
import { HoldingStatusList, SuggestionScorecard } from "@/features/markets/components/DecisionBoardParts";
import { scoreSuggestions } from "@/features/markets/lib/decisionLog";
import { groupContext } from "@/features/markets/lib/contextGroups";
import { Button, Card, Chip } from "@/shared/ui";
import { gbp } from "@/shared/format";

const VERB: Record<DecisionKind, { label: string; tone: "accent" | "warn" | "neutral" }> = {
  "buy-back": { label: "Buy back", tone: "accent" },
  review: { label: "Review", tone: "neutral" },
  "swing-trim": { label: "Swing trim", tone: "warn" },
  add: { label: "Top up", tone: "accent" },
  exit: { label: "Exit", tone: "warn" },
  "decide-tail": { label: "Decide", tone: "neutral" },
};

function ActionRow({ action, onMark }: { action: Decision; onMark: (status: "done" | "snoozed") => void }) {
  const verb = VERB[action.kind];
  const where = [action.owner, action.account].filter(Boolean).join(" ");
  return (
    <li className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-line)] p-3" data-decision={action.kind}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={verb.tone}>{verb.label}</Chip>
        {action.symbol ? (
          <Link
            to={`/markets/holding/${encodeURIComponent(action.symbol)}`}
            className="text-sm font-semibold text-[var(--color-ink)] hover:underline"
          >
            {action.name}
          </Link>
        ) : (
          <span className="text-sm font-semibold text-[var(--color-ink)]">{action.name}</span>
        )}
        {action.amountGbp != null ? (
          <span className="text-sm tabular text-[var(--color-ink-secondary)]">
            {gbp(action.amountGbp, 0)}
            {where ? ` · ${where}` : ""}
          </span>
        ) : null}
        <span className="ml-auto text-[11px] font-medium uppercase tracking-wide text-[var(--color-muted)]">
          {action.badge === "tested-edge" ? "Tested edge" : "Your rule"}
        </span>
      </div>
      <p className="text-xs text-[var(--color-ink-secondary)]">{action.why}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => onMark("done")}>
          Done
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onMark("snoozed")}>
          Next week
        </Button>
      </div>
    </li>
  );
}

/**
 * `full` (Ideas) adds the book's shape, every holding's status and the scorecard.
 * `compact` (simpler layout) keeps only what to do: the readings nobody should
 * act on become one line pointing to the live test on Labs.
 */
export function DecisionBoardCard({ full = false, compact = false }: { full?: boolean; compact?: boolean }) {
  const { isDemo } = useAppMode();
  const { items } = useRankedReviewQueue();
  const { board, policy, mark, log, prices, today, companyOf } = useDecisionBoard(isDemo, items);
  if (!board) return null;
  const groups = groupContext(board.context, companyOf);
  const named = new Set(groups.flatMap((g) => g.symbols)).size;
  const cash = policy.monthlyDeployGbp;
  return (
    <Card className="space-y-3 p-4" >
      <div data-testid="decision-board">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">This week</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          At most {policy.actionsPerWeek} things to do, from your own rules or a signal proven to work
          after costs in ten years of prices. Not personal advice.
        </p>
      </div>
      {board.allClear ? (
        <p className="rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] px-3 py-3 text-sm font-semibold text-[var(--color-ink)]">
          All clear: nothing to do this week.
        </p>
      ) : (
        <ol className="space-y-2">
          {board.actions.map((action) => (
            <ActionRow key={action.key} action={action} onMark={(status) => mark(action.key, status)} />
          ))}
        </ol>
      )}
      {board.waiting > 0 ? (
        <p className="text-xs text-[var(--color-muted)]">
          {board.waiting} more wait{board.waiting === 1 ? "s" : ""} for next week.
        </p>
      ) : null}
      {cash > 0 ? (
        <p className="text-xs text-[var(--color-ink-secondary)]" data-testid="decision-cash">
          Cash waiting: {gbp(cash, 0)} this month.{" "}
          {compact
            ? "The Market scan on Ideas lists the candidates to check."
            : "No tested idea beats holding it, so it stays as cash."}
        </p>
      ) : null}
      {compact && groups.length > 0 ? (
        <p className="text-xs text-[var(--color-muted)]">
          {named} {named === 1 ? "holding shows" : "holdings show"} chart signals this week; none is proven to work, so
          there is nothing to do about them.{" "}
          <Link to="/markets/labs" className="font-semibold text-[var(--color-accent)] hover:underline">
            What is being tested live →
          </Link>
        </p>
      ) : null}
      {!compact && groups.length > 0 ? (
        <details className="group" data-testid="decision-context">
          <summary className="min-h-11 cursor-pointer py-2 text-xs font-semibold text-[var(--color-accent)]">
            Do nothing on the other chart readings ({named} {named === 1 ? "holding" : "holdings"}): why
          </summary>
          <p className="mb-3 text-xs text-[var(--color-ink-secondary)]">
            Each reading below either did no better than simply holding in past prices, after dealing
            costs, or has not been tested yet. So none is a reason to buy or sell.
          </p>
          <ul className="space-y-3">
            {groups.map((g) => (
              <li key={g.title} className="text-xs">
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <Chip tone="neutral">Do nothing</Chip>
                  <span className="font-semibold text-[var(--color-ink)]">{g.title}</span>
                  <span className="text-[var(--color-muted)]">·</span>
                  {g.symbols.map((s, i) => (
                    <span key={s}>
                      <Link
                        to={`/markets/holding/${encodeURIComponent(s)}`}
                        className="font-medium text-[var(--color-accent)] hover:underline"
                      >
                        {s}
                      </Link>
                      {i < g.symbols.length - 1 ? "," : ""}
                    </span>
                  ))}
                </p>
                <p className="mt-1 text-[var(--color-ink-secondary)]">{g.reason}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {full ? <PortfolioShapeStrip shape={board.shape} tailPct={policy.tailPct} /> : null}
      {full ? <HoldingStatusList holdings={board.holdings} /> : null}
      {full ? <SuggestionScorecard scores={scoreSuggestions(log.entries, prices, today)} /> : null}
    </Card>
  );
}
