import { taxYearForDate } from "@investment-tracker/core";

/** "2026-27" for an ISO date (tax years start 6 April). */
export function taxYearOfDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return taxYearForDate(new Date(y!, (m ?? 1) - 1, d ?? 1));
}
