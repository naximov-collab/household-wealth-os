/**
 * The household book at a glance: one bar of the largest names and the rest,
 * plus how many equal-sized bets it behaves like. Information only: the
 * decision card never asks to trim a name for its size.
 */

import type { DecisionShape } from "@investment-tracker/engine";

/** Largest name darkest; the rest in a neutral grey. */
const SHADES = [1, 0.78, 0.6, 0.45, 0.32];

function pct(w: number): string {
  return `${(w * 100).toFixed(w < 0.1 ? 1 : 0)}%`;
}

export function PortfolioShapeStrip({ shape, tailPct }: { shape: DecisionShape; tailPct: number }) {
  if (!(shape.totalGbp > 0)) return null;
  const segments = [
    ...shape.top.map((t, i) => ({ label: t.name, weight: t.weight, shade: SHADES[i] ?? 0.3 })),
    ...(shape.rest.count > 0 ? [{ label: `${shape.rest.count} others`, weight: shape.rest.weight, shade: 0 }] : []),
  ];
  return (
    <section className="space-y-2 border-t border-[var(--color-line)] pt-3" data-testid="portfolio-shape">
      <h3 className="text-sm font-semibold text-[var(--color-ink)]">Shape of the book</h3>
      <div
        className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]"
        role="img"
        aria-label={segments.map((s) => `${s.label} ${pct(s.weight)}`).join(", ")}
      >
        {segments.map((s) => (
          <div
            key={s.label}
            style={{
              width: `${s.weight * 100}%`,
              background: s.shade > 0 ? "var(--color-accent)" : "var(--color-line-strong)",
              opacity: s.shade > 0 ? s.shade : 1,
            }}
            className="h-full border-r border-[var(--color-surface)] last:border-r-0"
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-ink-secondary)]">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-2 w-2 rounded-full"
              style={{
                background: s.shade > 0 ? "var(--color-accent)" : "var(--color-line-strong)",
                opacity: s.shade > 0 ? s.shade : 1,
              }}
            />
            {s.label} <span className="tabular text-[var(--color-muted)]">{pct(s.weight)}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-[var(--color-muted)]">
        Behaves like about {shape.effectiveBets.toFixed(1)} equal-sized holdings.
        {shape.tail.count > 0
          ? ` ${shape.tail.count} position${shape.tail.count === 1 ? " is" : "s are"} under ${pct(tailPct)} each, ${pct(shape.tail.weight)} of the book together.`
          : ""}
      </p>
    </section>
  );
}
