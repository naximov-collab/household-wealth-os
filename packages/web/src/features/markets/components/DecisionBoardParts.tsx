/**
 * The rest of the decision card on Ideas: one line per holding, and how past
 * suggestions did since they were shown.
 */

import { Link } from "react-router-dom";
import type { HoldingStatus } from "@investment-tracker/engine";
import type { SuggestionScore } from "@/features/markets/lib/decisionLog";
import { formatDateShort } from "@/shared/format";

const DOT: Record<HoldingStatus["status"], { color: string; label: string }> = {
  action: { color: "var(--color-accent)", label: "Action" },
  review: { color: "var(--color-warn)", label: "Review" },
  watch: { color: "var(--color-muted)", label: "Watch" },
  ok: { color: "var(--color-line-strong)", label: "OK" },
};

function weightText(w: number): string {
  if (w > 0 && w < 0.0005) return "under 0.1%";
  return `${(w * 100).toFixed(w < 0.1 ? 1 : 0)}%`;
}

function StatusRow({ h }: { h: HoldingStatus }) {
  const dot = DOT[h.status];
  const name = h.symbol ? (
    <Link
      to={`/markets/holding/${encodeURIComponent(h.symbol)}`}
      className="font-semibold text-[var(--color-ink)] hover:underline"
    >
      {h.name}
    </Link>
  ) : (
    <span className="font-semibold text-[var(--color-ink)]">{h.name}</span>
  );
  return (
    <li className="flex items-baseline gap-2 text-xs" data-holding-status={h.status}>
      <span
        aria-label={dot.label}
        role="img"
        className="inline-block h-2.5 w-2.5 shrink-0 translate-y-0.5 rounded-full"
        style={{ background: dot.color }}
      />
      <span className="min-w-0 flex-1">
        {name} <span className="tabular text-[var(--color-muted)]">{weightText(h.weight)}</span>
        <span className="block text-[var(--color-ink-secondary)]">{h.note}</span>
      </span>
    </li>
  );
}

export function HoldingStatusList({ holdings }: { holdings: HoldingStatus[] }) {
  if (holdings.length === 0) return null;
  const flagged = holdings.filter((h) => h.status !== "ok");
  const quiet = holdings.filter((h) => h.status === "ok");
  return (
    <section className="space-y-2 border-t border-[var(--color-line)] pt-3" data-testid="holding-status">
      <h3 className="text-sm font-semibold text-[var(--color-ink)]">Your holdings this week</h3>
      {flagged.length > 0 ? (
        <ul className="space-y-2">
          {flagged.map((h) => (
            <StatusRow key={h.symbol ?? h.name} h={h} />
          ))}
        </ul>
      ) : null}
      {quiet.length > 0 ? (
        <details className="group">
          <summary className="min-h-11 cursor-pointer py-2 text-xs font-semibold text-[var(--color-accent)]">
            {quiet.length} with nothing this week
          </summary>
          <ul className="space-y-2">
            {quiet.map((h) => (
              <StatusRow key={h.symbol ?? h.name} h={h} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

const KIND_TEXT: Record<SuggestionScore["kind"], string> = {
  "swing-trim": "Swing trim",
  exit: "Exit",
  "buy-back": "Buy back",
  add: "Top up",
  review: "Review",
  "decide-tail": "Decide",
};

export function SuggestionScorecard({ scores }: { scores: SuggestionScore[] }) {
  if (scores.length === 0) return null;
  const right = scores.filter((s) => s.rightWay).length;
  return (
    <details className="group border-t border-[var(--color-line)] pt-1" data-testid="suggestion-scorecard">
      <summary className="min-h-11 cursor-pointer py-2 text-xs font-semibold text-[var(--color-accent)]">
        How past suggestions did: {right} of {scores.length} went the way they needed
      </summary>
      <p className="text-xs text-[var(--color-muted)]">
        Price since each suggestion was shown, whether or not you acted, before costs. This grades
        the rules, not you.
      </p>
      <ul className="mt-2 space-y-1">
        {scores.map((s) => (
          <li key={s.key} className="text-xs text-[var(--color-ink-secondary)]">
            {formatDateShort(s.day)} · {KIND_TEXT[s.kind]} {s.name}:{" "}
            <span className="tabular">
              {s.change >= 0 ? "+" : "−"}
              {(Math.abs(s.change) * 100).toFixed(1)}%
            </span>{" "}
            since, {s.rightWay ? "the way it needed" : "against it"}
            {s.status === "done" ? " (you acted)" : ""}.
          </li>
        ))}
      </ul>
    </details>
  );
}
