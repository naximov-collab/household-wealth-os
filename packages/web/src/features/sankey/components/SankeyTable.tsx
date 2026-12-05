import { useEffect, useRef, useState } from "react";
import { Button, Card, CardHeader, Money } from "@/shared/ui";
import type { BagEdit } from "@/features/sync/tombstones";
import {
  PERSON_NAME,
  PERSONS,
  addLine,
  expenseChannel,
  formatEditAmount,
  isRemovable,
  newLineId,
  nowIso,
  parseAmount,
  removeLine,
  updateLine,
  type SankeyBag,
  type SankeyLine,
  type SankeySummary,
  type SpendChannel,
} from "@/features/sankey/lib/sankeyModel";

function AmountInput({
  id,
  value,
  onChange,
  ariaLabel,
}: {
  id: string;
  value: number;
  onChange: (n: number) => void;
  ariaLabel: string;
}) {
  const [text, setText] = useState(formatEditAmount(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(formatEditAmount(value));
  }, [value]);
  return (
    <input
      data-sankey-amount={id}
      aria-label={ariaLabel}
      inputMode="decimal"
      className="w-[6.25rem] shrink-0 rounded-[var(--radius-sm)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2 py-1 text-right text-sm tabular-nums outline-none focus:ring-2 focus:ring-[var(--color-accent)]/30 sm:w-[7.2rem]"
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseAmount(e.target.value);
        if (n != null) onChange(n);
      }}
      onBlur={() => {
        focused.current = false;
        const n = parseAmount(text);
        if (n != null) {
          onChange(n);
          setText(formatEditAmount(n));
        } else setText(formatEditAmount(value));
      }}
    />
  );
}

function LabelInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <input
      data-sankey-label={id}
      aria-label="Label"
      className="min-w-0 w-0 flex-1 rounded-[var(--radius-sm)] border border-transparent bg-transparent px-1.5 py-1 text-sm outline-none hover:border-[var(--color-line)] focus:border-[var(--color-line-strong)] focus:bg-white"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function Row({
  line,
  suffix,
  onPatch,
  onRemove,
}: {
  line: SankeyLine;
  suffix: string;
  onPatch: (id: string, patch: Partial<Pick<SankeyLine, "label" | "amount">>) => void;
  onRemove?: (id: string) => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <LabelInput
        id={line.id}
        value={line.label}
        onChange={(label) => onPatch(line.id, { label })}
      />
      <AmountInput
        id={line.id}
        value={line.amount}
        ariaLabel={`${line.label} ${suffix}`}
        onChange={(amount) => onPatch(line.id, { amount })}
      />
      {onRemove && isRemovable(line) ? (
        <button
          type="button"
          aria-label={`Remove ${line.label}`}
          className="text-xs text-[var(--color-muted)] hover:text-[var(--color-negative)]"
          onClick={() => onRemove(line.id)}
        >
          ×
        </button>
      ) : (
        <span className="w-3" />
      )}
    </div>
  );
}

function Totals({
  rows,
}: {
  rows: { label: string; value: number; signed?: boolean }[];
}) {
  return (
    <div className="mt-3 space-y-1 border-t border-[var(--color-line)] pt-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between text-sm">
          <span className="text-[var(--color-ink-secondary)]">{r.label}</span>
          <Money value={r.value} size="sm" signed={r.signed} />
        </div>
      ))}
    </div>
  );
}

export function SankeyTable({
  bag,
  summary,
  setBag,
}: {
  bag: SankeyBag;
  summary: SankeySummary;
  setBag: (next: SankeyBag, edit?: BagEdit) => void;
}) {
  const patch = (id: string, next: Partial<Pick<SankeyLine, "label" | "amount">>) => {
    setBag(updateLine(bag, id, next));
  };
  const drop = (id: string) => setBag(removeLine(bag, id), { removedIds: [id] });
  const addLet = () =>
    setBag(
      addLine(bag, {
        id: newLineId(),
        owner: "household",
        kind: "let-source",
        label: "New let",
        amount: 0,
        period: "annual",
        updatedAt: nowIso(),
      }),
      { restoredIds: [] },
    );
  const addExp = (channel: SpendChannel) =>
    setBag(
      addLine(bag, {
        id: newLineId(),
        owner: channel === "bank" ? "alex" : "sam",
        kind: "expense",
        label: "New expense",
        amount: 0,
        period: "monthly",
        channel,
        updatedAt: nowIso(),
      }),
    );

  const lets = bag.lines.filter((l) => l.kind === "let-source");
  const of = (owner: SankeyLine["owner"], kind: SankeyLine["kind"]) =>
    bag.lines.filter((l) => l.owner === owner && l.kind === kind);
  const expenses = (channel: SpendChannel) =>
    bag.lines.filter((l) => l.kind === "expense" && expenseChannel(l) === channel);

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader
          title="Lets (annual)"
          meta="Properties feed both people by their share"
          action={
            <Button size="sm" variant="ghost" onClick={addLet}>
              Add
            </Button>
          }
        />
        <div className="space-y-1.5">
          {lets.map((l) => (
            <Row key={l.id} line={l} suffix="annual" onPatch={patch} onRemove={drop} />
          ))}
          {of("alex", "lets").map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 px-1.5 text-sm">Alex share</span>
              <AmountInput
                id={l.id}
                value={l.amount}
                ariaLabel="Alex lets share annual"
                onChange={(amount) => patch(l.id, { amount })}
              />
              <span className="w-3" />
            </div>
          ))}
          {of("sam", "lets").map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 px-1.5 text-sm">Sam share</span>
              <AmountInput
                id={l.id}
                value={l.amount}
                ariaLabel="Sam lets share annual"
                onChange={(amount) => patch(l.id, { amount })}
              />
              <span className="w-3" />
            </div>
          ))}
        </div>
        <Totals
          rows={[
            { label: "Listed", value: summary.letsListed },
            { label: "Allocated", value: summary.letsAllocated },
            ...(summary.letsUnlisted > 0
              ? [{ label: "Unlisted (balancing)", value: summary.letsUnlisted }]
              : []),
            ...(summary.letsUnalloc > 0
              ? [{ label: "Unallocated", value: summary.letsUnalloc }]
              : []),
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title="Employment (annual)"
          meta="Salary and lets, then pension and tax — cash is separate"
        />
        <div className="grid gap-5 sm:grid-cols-2">
          {PERSONS.map((id) => {
            const p = summary.persons[id];
            return (
              <div key={id}>
                <p className="mb-2 text-sm font-semibold">{PERSON_NAME[id]}</p>
                {of(id, "salary").map((l) => (
                  <Row key={l.id} line={l} suffix="annual" onPatch={patch} />
                ))}
                {of(id, "pension").map((l) => (
                  <Row key={l.id} line={l} suffix="annual" onPatch={patch} />
                ))}
                {of(id, "tax").map((l) => (
                  <Row key={l.id} line={l} suffix="annual" onPatch={patch} />
                ))}
                <Totals
                  rows={[
                    { label: "Taxable", value: p.taxableAnnual },
                    { label: "Annual net", value: p.takeHomeAnnual },
                    { label: "Monthly net", value: p.monthlyNet },
                  ]}
                />
              </div>
            );
          })}
        </div>
      </Card>

      <Card>
        <CardHeader title="Cash (annual)" meta="Own income line — no tax, then the sheet reduction" />
        <div className="space-y-1.5">
          {bag.lines
            .filter((l) => l.kind === "cash" || l.kind === "cash-reduction")
            .map((l) => (
              <Row key={l.id} line={l} suffix="annual" onPatch={patch} />
            ))}
        </div>
        <Totals
          rows={[
            { label: "After reduction", value: summary.cashNetAnnual },
            { label: "Monthly", value: summary.cashMonthly },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title="Bank expenses (monthly)"
          meta="Paid from the joint salary account"
          action={
            <Button size="sm" variant="ghost" onClick={() => addExp("bank")}>
              Add
            </Button>
          }
        />
        <div className="space-y-1.5">
          {expenses("bank").map((l) => (
            <Row key={l.id} line={l} suffix="monthly" onPatch={patch} onRemove={drop} />
          ))}
        </div>
        <Totals
          rows={[
            { label: "Both monthly nets", value: summary.joint.inflowMonthly },
            { label: "Spend", value: summary.joint.expenseMonthly },
            { label: "Joint leftover", value: summary.joint.leftoverMonthly, signed: true },
          ]}
        />
        <div
          hidden
          data-sankey-leftover="joint"
          data-value={summary.joint.leftoverMonthly.toFixed(4)}
        />
      </Card>

      <Card>
        <CardHeader
          title="Cash expenses (monthly)"
          meta="Paid from cash, not the joint account"
          action={
            <Button size="sm" variant="ghost" onClick={() => addExp("cash")}>
              Add
            </Button>
          }
        />
        <div className="space-y-1.5">
          {expenses("cash").map((l) => (
            <Row key={l.id} line={l} suffix="monthly" onPatch={patch} onRemove={drop} />
          ))}
        </div>
        <Totals
          rows={[
            { label: "Spend", value: summary.cash.expenseMonthly },
            { label: "Cash leftover", value: summary.cash.leftoverMonthly, signed: true },
          ]}
        />
        <div
          hidden
          data-sankey-leftover="cash"
          data-value={summary.cash.leftoverMonthly.toFixed(4)}
        />
      </Card>
    </div>
  );
}
