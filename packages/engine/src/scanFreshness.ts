/**
 * When the home computer's nightly price check counts as missing.
 * Shared by the Worker (phone warning) and the website (banner) so both say
 * the same thing at the same time.
 */

/** Weekday nights the scan is allowed to miss before it counts as stale. */
const SCAN_STALE_WEEKDAYS = 2;

function utcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Weekdays (Monday–Friday, by UTC date) after the day of `from`, up to and
 * including the day of `now`. Same day → 0; Friday → Monday → 1.
 */
export function weekdaysSince(from: Date, now: Date): number {
  const start = utcDay(from);
  const end = utcDay(now);
  if (!(end > start)) return 0;
  let count = 0;
  for (let t = start + 86_400_000; t <= end; t += 86_400_000) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) count += 1;
  }
  return count;
}

/**
 * Stale once the last publish is two weekdays behind: the scan missed two
 * weeknights in a row (one missed night is usually caught up at sign-in).
 * A missing or unreadable stamp is not called stale — there is nothing to date.
 */
export function scanIsStale(publishedAt: string | null | undefined, now: Date): boolean {
  if (!publishedAt) return false;
  const t = Date.parse(publishedAt);
  if (!Number.isFinite(t)) return false;
  return weekdaysSince(new Date(t), now) >= SCAN_STALE_WEEKDAYS;
}
