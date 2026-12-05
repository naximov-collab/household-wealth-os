import { currentDate } from "@investment-tracker/core";
import { formatDate, gbp } from "./format";

/**
 * Word or date for a price stamp. “today” only when the stamp is this
 * local calendar day.
 */
export function priceStampLabel(
  asOf: string | Date | null | undefined,
  today: string = currentDate(),
): string {
  if (asOf == null || asOf === "") return "today";
  const dated = formatDate(asOf);
  if (dated === "—" || dated === formatDate(today)) return "today";
  return dated;
}

export function worthOnStampFooter(
  amount: number,
  asOf: string | Date | null | undefined,
  today?: string,
): string {
  const label = priceStampLabel(asOf, today);
  return label === "today"
    ? `Worth ${gbp(amount, 0)} today`
    : `Worth ${gbp(amount, 0)} on ${label}`;
}

export function shareSavePriceFooter(
  asOf: string | Date | null | undefined,
  today?: string,
): string {
  const label = priceStampLabel(asOf, today);
  return label === "today"
    ? "Options × today's share price"
    : `Options × the ${label} share price`;
}

type PricesFreshness = {
  /** e.g. "Prices updated 12 min ago" */
  text: string;
  /** True when markets have traded since the stamp and it was not refreshed. */
  stale: boolean;
};

/**
 * One wording for how fresh holding prices are, everywhere they are shown.
 * Weekends do not count as stale: Friday's close is still current on Sunday.
 */
export function pricesFreshness(
  asOf: string | null | undefined,
  now: Date = new Date(),
): PricesFreshness {
  const t = asOf ? Date.parse(asOf) : NaN;
  if (!Number.isFinite(t)) return { text: "Prices not loaded yet", stale: true };
  const ageMin = Math.max(0, Math.round((now.getTime() - t) / 60_000));
  const at = new Date(t);
  const clock = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const sameDay = at.toDateString() === now.toDateString();
  const yesterday = new Date(now.getTime() - 86_400_000).toDateString() === at.toDateString();
  const text =
    ageMin < 1
      ? "Prices updated just now"
      : ageMin < 60
        ? `Prices updated ${ageMin} min ago`
        : sameDay
          ? `Prices updated today at ${clock}`
          : yesterday
            ? `Prices updated yesterday at ${clock}`
            : `Prices from ${formatDate(at)}`;
  const ageH = ageMin / 60;
  const day = now.getDay(); // 0 Sun … 6 Sat
  const tradedSince = day >= 2 && day <= 5 ? ageH > 26 : ageH > 74;
  return { text, stale: tradedSince };
}
