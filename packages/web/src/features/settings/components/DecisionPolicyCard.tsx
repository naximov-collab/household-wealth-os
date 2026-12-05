/**
 * Strategy: the rules the weekly decision card applies. No position cap: a
 * trim only ever comes from the swing rule, and only once history backs it.
 */

import { DEFAULT_INVESTMENT_POLICY, type InvestmentPolicy } from "@investment-tracker/core";
import { Card } from "@/shared/ui";

const INPUT =
  "mt-1 w-24 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]";
const HINT = "mt-1 block text-xs font-normal text-[var(--color-muted)]";

function NumberField({
  label,
  value,
  min,
  max,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  hint: string;
  onChange: (n: number) => void;
}) {
  return (
    <label className="block text-sm font-medium text-[var(--color-ink)]">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
        className={INPUT}
      />
      <span className={HINT}>{hint}</span>
    </label>
  );
}

export function DecisionPolicyCard({
  policy,
  patch,
}: {
  policy: InvestmentPolicy;
  patch: (partial: Partial<InvestmentPolicy>) => void;
}) {
  const d = DEFAULT_INVESTMENT_POLICY;
  return (
    <Card className="max-w-xl space-y-5 p-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--color-ink)]">This week's decisions</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          The rules behind the "This week" card. A position is never flagged for being big. A trim
          only comes from the swing rule below, and only once ten years of prices show it paying
          after HL costs.
        </p>
      </div>
      <NumberField
        label="Actions a week, at most"
        value={policy.actionsPerWeek}
        min={1}
        max={10}
        hint={`The rest wait for next week. Default ${d.actionsPerWeek}.`}
        onChange={(n) => patch({ actionsPerWeek: n })}
      />
      <div className="space-y-3">
        <div className="text-sm font-semibold text-[var(--color-ink)]">Swing trim: sell high, buy back lower</div>
        <NumberField
          label="Sell the slice at daily RSI"
          value={policy.swingSellRsi}
          min={55}
          max={95}
          hint={`At or above. Default ${d.swingSellRsi}.`}
          onChange={(n) => patch({ swingSellRsi: n })}
        />
        <NumberField
          label="Buy it back at daily RSI"
          value={policy.swingBackRsi}
          min={10}
          max={policy.swingSellRsi - 1}
          hint={`At or below. Default ${d.swingBackRsi}.`}
          onChange={(n) => patch({ swingBackRsi: n })}
        />
        <NumberField
          label="Or after this many sessions"
          value={policy.swingMaxDays}
          min={5}
          max={250}
          hint={`Whichever comes first. Default ${d.swingMaxDays}. The slice is ${Math.round(policy.swingSlicePct * 100)}% of the position.`}
          onChange={(n) => patch({ swingMaxDays: n })}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-[var(--color-ink)]">Tiny positions</div>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Once a month, one "commit or clear" prompt for holdings under{" "}
            {(policy.tailPct * 100).toFixed(1)}% of the household book. A prompt to decide, not a
            sell.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={policy.tailPrompt}
          aria-label="Tiny positions prompt"
          onClick={() => patch({ tailPrompt: !policy.tailPrompt })}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
            policy.tailPrompt ? "bg-[var(--color-accent)]" : "bg-[var(--color-line-strong)]"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
              policy.tailPrompt ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
    </Card>
  );
}
