/**
 * Scout trust copy — tape disagreement, which lens scored, technical tips.
 * Pure functions. Fit stays a study rank. Never invents a price or a tape mark.
 */

import {
  scoutFundamentalsLabel,
  snapshotHasTape,
  type ScoutLensId,
  type ScoutSnapshot,
  type ScoutTapeSplit,
} from "./scout.js";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const LENS_LABEL: Record<ScoutLensId, string> = {
  "quality-growth": "Quality growth",
  "fallen-angel": "Fallen angel",
  momentum: "Momentum",
  "coverage-gap": "Coverage gap",
  thematic: "Thematic",
  "smart-money": "Smart money",
  insider: "Insider buys",
  event: "Events",
  technical: "Technical",
};

const TAPE_LENSES = new Set<ScoutLensId>(["fallen-angel", "momentum"]);

export type TapeSplitInput = {
  rsi?: number | null;
  tapeReady?: boolean;
  tapeUpdatedAt?: string | null;
};

export type HouseholdTapeInput = {
  rsi?: number | null;
  lastDay?: string | null;
};

function calendarDay(value: string | null | undefined): string | null {
  if (value == null) return null;
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

function roundRsi(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value);
}

function ukDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const month = MONTHS[(m ?? 1) - 1] ?? "Jan";
  const yy = String(y ?? "").slice(2);
  return `${d} ${month} ${yy}`;
}

function scoutRsiKnown(overlay: TapeSplitInput): number | null {
  if (overlay.tapeReady === false) return null;
  if (overlay.tapeReady !== true && (overlay.rsi == null || !Number.isFinite(overlay.rsi))) {
    return null;
  }
  return roundRsi(overlay.rsi);
}

/**
 * Compare a holding chart with the Scout row. Returns null when they agree,
 * or when either side is missing — never a guessed fill.
 */
export function buildTapeSplit(
  overlay: TapeSplitInput,
  household: HouseholdTapeInput,
): ScoutTapeSplit | null {
  const scoutRsi = scoutRsiKnown(overlay);
  const holdingRsi = roundRsi(household.rsi);
  const scoutDay = calendarDay(overlay.tapeUpdatedAt);
  const holdingDay = calendarDay(household.lastDay);
  const rsiDiff =
    scoutRsi != null && holdingRsi != null && scoutRsi !== holdingRsi;
  const dayDiff =
    scoutDay != null && holdingDay != null && scoutDay !== holdingDay;
  if (!rsiDiff && !dayDiff) return null;
  return {
    holdingRsi: holdingRsi,
    scoutRsi,
    holdingDay,
    scoutDay,
  };
}

/** One line when the holding chart and Scout are not the same series. */
export function describeTapeDisagreement(
  split: ScoutTapeSplit | null | undefined,
): string | null {
  if (!split) return null;
  const holdingRsi = roundRsi(split.holdingRsi);
  const scoutRsi = roundRsi(split.scoutRsi);
  const holdingDay = calendarDay(split.holdingDay);
  const scoutDay = calendarDay(split.scoutDay);
  const rsiDiff =
    holdingRsi != null && scoutRsi != null && holdingRsi !== scoutRsi;
  const dayDiff =
    holdingDay != null && scoutDay != null && holdingDay !== scoutDay;
  if (!rsiDiff && !dayDiff) return null;
  const scoutName = scoutDay ? "overnight Ideas prices" : "Ideas study row";
  if (rsiDiff && dayDiff) {
    return `Holding chart RSI ${holdingRsi} (through ${ukDay(holdingDay!)}) and ${scoutName} RSI ${scoutRsi} (through ${ukDay(scoutDay!)}) are different series.`;
  }
  if (rsiDiff) {
    return `Holding chart RSI ${holdingRsi} and ${scoutName} RSI ${scoutRsi} are different series.`;
  }
  return `Holding chart through ${ukDay(holdingDay!)} and ${scoutName} through ${ukDay(scoutDay!)} are different series.`;
}

function lensHead(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? "Quality growth";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

/**
 * One line for a pick: which lens scored, and whether that used tape or fundamentals.
 * Fit is a study rank.
 */
function measuredMark(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function qualityGrowthPhrase(
  snap: Pick<ScoutSnapshot, "quality" | "growth" | "fundamentalsSource">,
): string | null {
  const quality = measuredMark(snap.quality);
  const growth = measuredMark(snap.growth);
  if (quality == null && growth == null) return null;
  const fund = scoutFundamentalsLabel(snap.fundamentalsSource);
  const frames = snap.fundamentalsSource === "frames";
  if (frames) {
    if (quality != null && growth != null) {
      return `${fund} for quality, and turnover (revenue divided by assets for that period)`;
    }
    if (quality != null) return `${fund} for quality`;
    return `${fund} for turnover (revenue divided by assets for that period)`;
  }
  if (quality != null && growth != null) return `${fund} for quality and growth`;
  if (quality != null) return `${fund} for quality`;
  return `${fund} for growth`;
}

function calendarDateStillAhead(
  snap: Pick<ScoutSnapshot, "eventDaysUntil" | "eventLabel">,
): boolean {
  const label = snap.eventLabel?.trim();
  return (
    snap.eventDaysUntil != null &&
    snap.eventDaysUntil >= 0 &&
    Boolean(label)
  );
}

export function lensUsedLine(
  lenses: ScoutLensId[],
  snap: Pick<
    ScoutSnapshot,
    | "tapeReady"
    | "rsi"
    | "fundamentalsSource"
    | "quality"
    | "growth"
    | "eventDaysUntil"
    | "eventLabel"
  >,
): string {
  const active = lenses.length > 0 ? lenses : (["quality-growth"] as ScoutLensId[]);
  const head = lensHead(active.map((id) => LENS_LABEL[id]));
  const fund = scoutFundamentalsLabel(snap.fundamentalsSource);
  const tapeOn = snapshotHasTape(snap);
  const usesTape = active.some((id) => TAPE_LENSES.has(id));
  const bits: string[] = [];
  if (active.includes("quality-growth")) {
    const phrase = qualityGrowthPhrase(snap);
    if (phrase) bits.push(usesTape ? phrase : `${phrase}, not the price history`);
  } else if (
    measuredMark(snap.quality) != null &&
    active.some(
      (id) =>
        id === "fallen-angel" ||
        id === "coverage-gap" ||
        id === "smart-money" ||
        id === "event",
    )
  ) {
    bits.push(`${fund} for quality`);
  } else if (
    active.includes("thematic") &&
    measuredMark(snap.growth) != null
  ) {
    bits.push(
      snap.fundamentalsSource === "frames"
        ? `${fund} for turnover (revenue divided by assets for that period)`
        : `${fund} for growth`,
    );
  }
  if (
    bits.length === 0 &&
    active.includes("quality-growth") &&
    measuredMark(snap.quality) == null &&
    measuredMark(snap.growth) == null &&
    !usesTape
  ) {
    bits.push("quality and growth were not measured");
  }
  if (usesTape) {
    const tapePhrase = !tapeOn
      ? "prices not used — those marks are not in yet"
      : snap.tapeReady === true
        ? "overnight prices for RSI, the fall from the year high, or 6-month strength"
        : "the study-row prices for RSI, the fall from the year high, or 6-month strength";
    bits.push(tapePhrase);
  }
  if (active.includes("coverage-gap")) bits.push("coverage versus the tracker");
  if (active.includes("thematic")) bits.push("theme tags");
  if (active.includes("smart-money")) {
    bits.push("13F and trust weights already on the name");
  }
  if (active.includes("insider")) bits.push("insider buys already on the name");
  if (active.includes("technical")) bits.push("the weekly chart read");
  if (active.includes("event") && calendarDateStillAhead(snap)) {
    bits.push("the event already on the name");
  }
  return `Lens used: ${head} — ${bits.join("; ")}. Study rank, not a buy.`;
}

export type ScoutTipInput = Pick<
  ScoutSnapshot,
  | "rsi"
  | "tapeReady"
  | "fundValScore"
  | "smartMoneyManagers"
  | "smartMoneyWeight"
  | "insiderScore"
  | "insiderCluster"
  | "insiderBuyerCount"
  | "eventDaysUntil"
  | "eventLabel"
  | "aboveMa50"
  | "aboveMa200"
>;

function eventWhen(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/**
 * Short study notes from marks already on the snapshot or the household chart.
 * No new prices, and no tip when the mark is missing.
 */
export function scoutTechnicalTips(snap: ScoutTipInput): string[] {
  const tips: string[] = [];
  if (snapshotHasTape(snap) && snap.rsi != null && Number.isFinite(snap.rsi)) {
    const rsi = Math.round(snap.rsi);
    if (rsi <= 30) {
      tips.push(
        `RSI ${rsi} is in the washed-out zone on these prices. Weak prices can stay weak.`,
      );
    } else if (rsi <= 35) {
      tips.push(`RSI ${rsi} is in the soft zone on these prices.`);
    } else if (rsi >= 70) {
      tips.push(`RSI ${rsi} is in the stretched zone on these prices.`);
    }
  }
  if (snap.aboveMa50 != null || snap.aboveMa200 != null) {
    const parts: string[] = [];
    if (snap.aboveMa50 != null) {
      parts.push(
        `${snap.aboveMa50 ? "above" : "below"} the 50-day average`,
      );
    }
    if (snap.aboveMa200 != null) {
      parts.push(
        `${snap.aboveMa200 ? "above" : "below"} the 200-day average`,
      );
    }
    tips.push(`Household chart: price is ${parts.join(" and ")}.`);
  }
  if (snap.fundValScore != null && Number.isFinite(snap.fundValScore)) {
    tips.push(
      `Versus its own history: ${Math.round(snap.fundValScore * 100)} — a study mark, not a price.`,
    );
  }
  const managers = (snap.smartMoneyManagers ?? []).filter((m) => m.trim());
  if ((snap.smartMoneyWeight ?? 0) > 0 && managers.length > 0) {
    tips.push(`13F already on file: ${managers.slice(0, 3).join(", ")}.`);
  }
  if ((snap.insiderScore ?? 0) > 0) {
    tips.push(
      snap.insiderCluster
        ? `Insider cluster already on file (${snap.insiderBuyerCount ?? 0} buyers).`
        : "Open-market insider buy already on file.",
    );
  }
  if (
    snap.eventDaysUntil != null &&
    snap.eventDaysUntil >= 0 &&
    snap.eventLabel
  ) {
    tips.push(
      `${snap.eventLabel} ${eventWhen(snap.eventDaysUntil)} — already on the calendar.`,
    );
  }
  return tips.slice(0, 4);
}
