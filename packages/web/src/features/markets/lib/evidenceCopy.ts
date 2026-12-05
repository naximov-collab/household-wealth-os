/**
 * Every "what history says" sentence on the site, in one plain shape. Three
 * verdicts, and one sentence that says what usually followed and how many
 * past cases that rests on:
 *
 *   "Not statistically proven to work: since 2017, shares did 2.4% worse than
 *    the market on average over the next 26 weeks (2,643 past cases)."
 *
 * "The market" is the share's own index fund (S&P 500, FTSE 100 or STOXX
 * Europe 600) over the same dates.
 */

type EvidenceVerdict = "proven" | "unproven" | "lost";

export const VERDICT_LABEL: Record<EvidenceVerdict, string> = {
  proven: "Proven to work",
  unproven: "Not statistically proven to work",
  lost: "Has lost money in the past",
};

/**
 * The verdict from a published test: proven when its gate opened; lost when
 * it reliably went the wrong way (t of 2 or more against the claim);
 * otherwise not proven.
 */
export function verdictOf(args: { open: boolean; t: number | null; claim: "up" | "down" }): EvidenceVerdict {
  if (args.open) return "proven";
  const against = args.t != null && (args.claim === "up" ? args.t <= -2 : args.t >= 2);
  return against ? "lost" : "unproven";
}

function pctText(fraction: number): string {
  const v = Math.abs(fraction * 100);
  return `${v < 10 ? v.toFixed(1) : v.toFixed(0)}%`;
}

/** "did 2.4% worse than the market", "did 1.1% better than the market", "did about the same as the market". */
export function vsMarketText(fraction: number): string {
  if (Math.abs(fraction) < 0.0005) return "did about the same as the market";
  return `did ${pctText(fraction)} ${fraction > 0 ? "better" : "worse"} than the market`;
}

/**
 * One sentence on what followed a reading. `vsMarket` is the average move
 * against the market over `window` ("3 months", "26 weeks", "a month").
 */
export function evidenceSentence(args: {
  verdict: EvidenceVerdict;
  vsMarket: number | null;
  window: string;
  cases: number;
  since?: string | null;
}): string {
  const head = VERDICT_LABEL[args.verdict];
  if (args.vsMarket == null || args.cases <= 0) return `${head}: too few past cases to judge.`;
  const since = args.since ? `since ${args.since.slice(0, 4)}, ` : "";
  return `${head}: ${since}shares ${vsMarketText(args.vsMarket)} on average over the next ${args.window} (${args.cases.toLocaleString("en-GB")} past cases).`;
}

/** The fallback when a reading has never been tested. */
export const NOT_TESTED = "Not tested yet: no past record to judge it by.";
