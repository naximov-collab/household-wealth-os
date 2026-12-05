/**
 * Small UK Scout “last updated” copy from the nightly overlay publish.
 * Never invents “now”, and never uses last-bar / chart session days.
 */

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

type ScoutFreshnessItem = {
  tapeUpdatedAt?: string | null;
};

function blankToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const t = value.trim();
  return t.length > 0 ? t : null;
}

function isPublishIso(value: string): boolean {
  return /T\d{2}:\d{2}/.test(value);
}

/** Publish ISO on a scored name — ignore date-only last-bar days. */
function latestPublishIso(items: ScoutFreshnessItem[]): string | null {
  let best: string | null = null;
  for (const item of items) {
    const stamp = blankToNull(item.tapeUpdatedAt);
    if (!stamp || !isPublishIso(stamp)) continue;
    if (!best || stamp > best) best = stamp;
  }
  return best;
}

/** Overlay publish ISO, else session day. Date-only last bars are ignored. */
export function resolveUniverseStamp(args: {
  asOf?: string | null;
  sessionDay?: string | null;
  items?: ScoutFreshnessItem[];
}): string | null {
  return (
    blankToNull(args.asOf) ??
    blankToNull(args.sessionDay) ??
    latestPublishIso(args.items ?? [])
  );
}

/**
 * A scored name uses the overlay publish when we have it.
 * Unscored names stay empty — do not borrow the universe stamp.
 */
export function resolveNameStamp(
  tapeUpdatedAt?: string | null,
  overlayAsOf?: string | null,
): string | null {
  if (!blankToNull(tapeUpdatedAt)) return null;
  return blankToNull(overlayAsOf) ?? blankToNull(tapeUpdatedAt);
}

function parseStamp(value: string): { date: Date; withTime: boolean } | null {
  const s = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    const local = new Date(y, m - 1, d);
    return Number.isNaN(local.getTime()) ? null : { date: local, withTime: false };
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return { date: d, withTime: isPublishIso(s) };
}

function formatUkDate(d: Date): string {
  const day = d.getDate();
  const mon = MONTHS[d.getMonth()];
  const yy = String(d.getFullYear()).slice(-2);
  return `${day} ${mon} ${yy}`;
}

function formatUkDateTime(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "numeric",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const mon = MONTHS[Number(map.month) - 1];
  if (!mon || !map.day || !map.year || !map.hour || !map.minute) return formatUkDate(d);
  return `${Number(map.day)} ${mon} ${map.year}, ${map.hour}:${map.minute}`;
}

/** `11 Sep 26` or `11 Sep 26, 22:20` (UK). Missing / junk → `not yet`. */
export function formatScoutStamp(value: string | null | undefined): string {
  const raw = blankToNull(value);
  if (!raw) return "not yet";
  const parsed = parseStamp(raw);
  if (!parsed) return "not yet";
  return parsed.withTime ? formatUkDateTime(parsed.date) : formatUkDate(parsed.date);
}

export function universeUpdatedLine(args: {
  asOf?: string | null;
  sessionDay?: string | null;
  items?: ScoutFreshnessItem[];
}): string {
  const stamp = resolveUniverseStamp(args);
  const formatted = formatScoutStamp(stamp);
  if (!stamp || formatted === "not yet") return "List not dated yet";
  return `List last updated ${formatted}`;
}

function shiftYmd(ymd: string, days: number): string | null {
  const day = ymd.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  if (Number.isNaN(dt.getTime())) return null;
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function londonYmd(date: Date): string | null {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  if (!map.year || !map.month || !map.day) return null;
  return `${map.year}-${map.month.padStart(2, "0")}-${map.day.padStart(2, "0")}`;
}

function stampCalendarDay(stamp: string | null | undefined): string | null {
  const raw = blankToNull(stamp);
  if (!raw) return null;
  const parsed = parseStamp(raw);
  if (!parsed) return null;
  const stampDay = parsed.withTime
    ? londonYmd(parsed.date)
    : raw.trim().slice(0, 10);
  if (!stampDay || !/^\d{4}-\d{2}-\d{2}$/.test(stampDay)) return null;
  return stampDay;
}

/**
 * True only when the stamp falls on yesterday in the household calendar.
 * Today is not last night. An older or missing stamp is not last night.
 */
export function stampIsLastNight(
  stamp: string | null | undefined,
  today: string | null | undefined,
): boolean {
  const day = ymdOrNull(today);
  const stampDay = stampCalendarDay(stamp);
  if (!stampDay || !day) return false;
  return stampDay === shiftYmd(day, -1);
}

export type TapeRelativeDay = "today" | "last-night" | "other";

/**
 * Word for the tape the household can see.
 * "today" only when the session day is today.
 * "last-night" when that session is yesterday, or — if there is no session —
 * when the list stamp is yesterday. A publish dated today with no session
 * is not called today.
 */
function tapeRelativeDay(args: {
  asOf?: string | null;
  sessionDay?: string | null;
  items?: ScoutFreshnessItem[];
  today?: string | null;
}): TapeRelativeDay {
  const today = ymdOrNull(args.today);
  if (!today) return "other";
  const session = ymdOrNull(args.sessionDay);
  if (session) {
    if (session === today) return "today";
    if (session === shiftYmd(today, -1)) return "last-night";
    return "other";
  }
  return stampIsLastNight(resolveUniverseStamp(args), today)
    ? "last-night"
    : "other";
}

function ymdOrNull(value: string | null | undefined): string | null {
  const raw = blankToNull(value);
  if (!raw) return null;
  const day = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/** Cash-box line for where Scout prices come from. No date invented. */
export function universeTapeSourceLine(args: {
  asOf?: string | null;
  sessionDay?: string | null;
  items?: ScoutFreshnessItem[];
  today?: string | null;
}): string {
  const rel = tapeRelativeDay(args);
  if (rel === "today") return "Prices are today’s closes, on this device.";
  if (rel === "last-night") return "Prices are last night’s closes, on this device.";
  return "Prices are the latest closes on this device.";
}

/** In-progress line while the on-device tape overlay is loading. */
export function universeTapeBusyLine(args: {
  asOf?: string | null;
  sessionDay?: string | null;
  items?: ScoutFreshnessItem[];
  today?: string | null;
}): string {
  const rel = tapeRelativeDay(args);
  if (rel === "today") return " Updating today’s prices…";
  if (rel === "last-night") return " Updating last night’s prices…";
  return " Updating prices…";
}

export function nameUpdatedLine(
  tapeUpdatedAt?: string | null,
  overlayAsOf?: string | null,
): string {
  const stamp = resolveNameStamp(tapeUpdatedAt, overlayAsOf);
  const formatted = formatScoutStamp(stamp);
  if (!stamp || formatted === "not yet") return "";
  return `Updated ${formatted}`;
}
