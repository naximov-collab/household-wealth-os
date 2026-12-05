/**
 * "This week" readings that have not paid in past prices, cut down to a
 * decision: one row per reading with the companies showing it, and one plain
 * reason it is not worth acting on. A company with readings that point both
 * ways gets one "mixed" row instead of showing twice.
 */

import type { DecisionContext } from "@investment-tracker/engine";

type ContextGroup = {
  /** What the chart or rule shows ("Trend broken"). */
  title: string;
  /** One ticker per company, linkable. */
  symbols: string[];
  /** Why that is no reason to act. */
  reason: string;
};

/** "Watch: trend broken" → "trend broken"; "RSI 77: your swing line, not backed" → "your swing line". */
function readingOf(label: string): string {
  return label
    .replace(/^Watch:\s*/i, "")
    .replace(/^RSI \d+:\s*/i, "")
    .replace(/,\s*not backed$/i, "")
    .replace(/^Retirement brief:\s*/i, "retirement brief: ")
    .trim();
}

function title(reading: string): string {
  if (/^your swing line$/i.test(reading)) return "Overbought, your swing line";
  // A weekly verdict named as a trade ("exit") reads as an order next to "Do nothing".
  if (/^(exit|trim|sell|add|buy)\b/i.test(reading)) return `Chart leans to ${reading.toLowerCase()}`;
  return reading.charAt(0).toUpperCase() + reading.slice(1);
}

function lean(c: DecisionContext): "up" | "weak" | null {
  return c.lean ?? null;
}

/** One sentence on why the reading is no reason to trade, from its evidence. */
function reasonFor(c: DecisionContext): string {
  const not = lean(c) === "up" ? "Not a reason to buy." : "Not a reason to sell.";
  // The evidence sentence (evidenceCopy.ts) already says it plainly: keep it, drop the reading's own text.
  const evidence = c.why.match(/(Proven to work|Not statistically proven to work|Has lost money in the past): [^]*?\(([\d,]+) past cases\)\./);
  if (evidence) return `${evidence[0]} ${not}`;
  const swing = c.why.match(/across ([\d,]+) past swings on the list, (gained|lost) ([\d.]+%) a swing after costs/);
  if (swing) {
    const head = swing[2] === "lost" ? "Has lost money in the past" : "Not statistically proven to work";
    return `${head}: selling a slice at this level and buying back lower ${swing[2]} ${swing[3]} a swing after costs, across ${swing[1]} past swings. ${not}`;
  }
  if (/retirement brief/i.test(c.label)) {
    return `The price is high against its own history, but selling to rebuy cheaper has not passed its test on past prices. ${not}`;
  }
  if (/not been tested|has no past swings/i.test(c.why)) {
    return `Not tested yet: no past record to judge it by. ${not}`;
  }
  // No figures to quote: the reading itself, then why it is not a trade.
  const said = c.why
    .replace(/\s*(Not an instruction to sell|Shown for context, not as an action)\.?/gi, "")
    .trim();
  return `${said} Not tested yet: no past record to judge it by. ${not}`;
}

export function groupContext(
  context: DecisionContext[],
  /** Ticker → company name, so GOOG and GOOGL count as one company. */
  companyOf: Record<string, string> = {},
): ContextGroup[] {
  const byCompany = new Map<string, { symbol: string; items: DecisionContext[] }>();
  for (const c of context) {
    const company = (companyOf[c.symbol.toUpperCase()] ?? c.symbol).trim().toLowerCase();
    const entry = byCompany.get(company) ?? { symbol: c.symbol, items: [] };
    entry.items.push(c);
    byCompany.set(company, entry);
  }

  const groups = new Map<string, ContextGroup>();
  const add = (key: string, make: () => Omit<ContextGroup, "symbols">, symbol: string) => {
    const g = groups.get(key) ?? { ...make(), symbols: [] };
    if (!g.symbols.includes(symbol)) g.symbols.push(symbol);
    groups.set(key, g);
  };

  for (const { symbol, items } of byCompany.values()) {
    const readings = [...new Map(items.map((c) => [readingOf(c.label).toLowerCase(), c])).values()];
    const leans = new Set(readings.map(lean).filter(Boolean));
    if (leans.size > 1 || readings.some((c) => c.label === "Mixed signals")) {
      add(
        "mixed",
        () => ({
          title: "Readings point both ways",
          reason: "One reading leans to selling and another to buying, and neither is statistically proven to work.",
        }),
        symbol,
      );
      continue;
    }
    for (const c of readings) {
      const reading = readingOf(c.label);
      add(reading.toLowerCase(), () => ({ title: title(reading), reason: reasonFor(c) }), symbol);
    }
  }
  return [...groups.values()].sort((a, b) => b.symbols.length - a.symbols.length);
}
