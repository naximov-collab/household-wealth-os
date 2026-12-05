/**
 * Your own price rules, on the Alerts page: the only alerts you set yourself.
 * Each is checked overnight and reaches your phone when it fires. Rules are
 * stored as conditions on the (otherwise retired) watchlist bag, which
 * `ServerAlertSync` sends to the Worker; the 50/200-day crosses come from
 * Strategy's conviction names and are edited there.
 */

import { useState } from "react";
import { Link } from "react-router-dom";
import { watchConditionLabel, type WatchCondition } from "@investment-tracker/engine";
import {
  removeWatchItem,
  upsertWatchItem,
  useInsightsBag,
  type WatchItem,
} from "@/features/markets/lib/insightsStore";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { Button, Card, CardHeader } from "@/shared/ui";

/** The rule kinds the Worker checks overnight. */
const KINDS = [
  { kind: "rsi-below", label: "RSI falls to", placeholder: "30", unit: "" },
  { kind: "rsi-above", label: "RSI rises to", placeholder: "70", unit: "" },
  { kind: "drawdown-at-least", label: "Falls below its 1-year high by", placeholder: "20", unit: "%" },
] as const;

type RuleKind = (typeof KINDS)[number]["kind"];

const isRuleKind = (kind: string): kind is RuleKind => KINDS.some((k) => k.kind === kind);

/** A Yahoo ticker, as the Worker's `isYahooSymbol` accepts it. */
const TICKER = /^[A-Z0-9^][A-Z0-9.^_=/-]{0,31}$/;

/** Marks a watch item made here only to hold a price rule. */
const RULE_ONLY = "Price rule";

const inputClass =
  "min-h-11 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)]";

export function PriceRulesCard() {
  const { isDemo } = useAppMode();
  const { file, setFile } = useInsightsBag(isDemo);
  const [symbol, setSymbol] = useState("");
  const [kind, setKind] = useState<RuleKind>("rsi-below");
  const [value, setValue] = useState("");
  const crosses = loadMarketPolicy().convictionSymbols;

  const rules = file.watchlist.flatMap((item) =>
    (item.conditions ?? []).filter((c) => isRuleKind(c.kind)).map((c) => ({ item, condition: c })),
  );

  function add() {
    const sym = symbol.trim().toUpperCase();
    const n = Number(value);
    // The same shape the Worker accepts; anything else would be listed but never checked.
    if (!TICKER.test(sym) || !Number.isFinite(n) || n <= 0) return;
    const condition: WatchCondition = { kind, value: kind === "drawdown-at-least" ? n / 100 : n };
    const existing = file.watchlist.find((w) => w.symbol.toUpperCase() === sym);
    const item: WatchItem = existing ?? {
      id: crypto.randomUUID(),
      label: sym,
      symbol: sym,
      notedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      why: RULE_ONLY,
    };
    const others = (item.conditions ?? []).filter((c) => c.kind !== kind);
    setFile(upsertWatchItem(file, { ...item, conditions: [...others, condition] }));
    setSymbol("");
    setValue("");
  }

  function remove(itemId: string, condition: WatchCondition) {
    const item = file.watchlist.find((w) => w.id === itemId);
    if (!item) return;
    const left = (item.conditions ?? []).filter((c) => !(c.kind === condition.kind && c.value === condition.value));
    // Drop the item only when it was made here for the rule; an older watchlist
    // entry (notes, why, exit record) keeps everything but the rule.
    setFile(
      left.length === 0 && item.why === RULE_ONLY
        ? removeWatchItem(file, itemId)
        : upsertWatchItem(file, { ...item, conditions: left }),
    );
  }

  const unit = KINDS.find((k) => k.kind === kind)!;

  return (
    <Card className="mb-4 max-w-xl">
      <CardHeader title="Your price rules" meta="Checked overnight · each sends one alert when it fires" />
      {rules.length === 0 && crosses.length === 0 ? (
        <p className="mb-3 text-sm text-[var(--color-muted)]">No rules yet.</p>
      ) : (
        <ul className="mb-3 divide-y divide-[var(--color-line)]">
          {rules.map(({ item, condition }) => (
            <li key={`${item.id}-${condition.kind}-${condition.value}`} className="flex min-h-11 items-center gap-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-[var(--color-ink)]">{item.symbol.toUpperCase()}</span>{" "}
                <span className="text-[var(--color-ink-secondary)]">{watchConditionLabel(condition)}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => remove(item.id, condition)} aria-label={`Remove ${item.symbol} rule`}>
                Remove
              </Button>
            </li>
          ))}
          {crosses.map((s) => (
            <li key={`cross-${s}`} className="flex min-h-11 items-center gap-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-[var(--color-ink)]">{s.toUpperCase()}</span>{" "}
                <span className="text-[var(--color-ink-secondary)]">50-day average crosses the 200-day</span>
              </span>
              <Link to="/settings/policy" className="text-xs font-semibold text-[var(--color-accent)] hover:underline">
                On Strategy
              </Link>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          aria-label="Ticker"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder="NVDA"
          className={`${inputClass} w-32 uppercase`}
        />
        <select aria-label="Rule" value={kind} onChange={(e) => setKind(e.target.value as RuleKind)} className={inputClass}>
          {KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
        <input
          aria-label="Value"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={unit.placeholder}
          className={`${inputClass} w-20`}
        />
        {unit.unit ? <span className="text-sm text-[var(--color-muted)]">{unit.unit}</span> : null}
        <Button size="sm" type="submit">
          Add rule
        </Button>
      </form>
    </Card>
  );
}
