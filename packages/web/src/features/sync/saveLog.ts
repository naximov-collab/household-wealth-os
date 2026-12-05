/**
 * A short, per-device record of recent saves to the household store: what set
 * each save off and where its time went. Shown under Settings → Shared Live
 * sync so a slow save on the phone can be read off the phone. Section names
 * and timings only — never values.
 */

export type SaveTimings = {
  /** Fetching the newer household copy after a conflict (0 when not needed). */
  downloadMs: number;
  /** Merge + compress + encrypt on this device. */
  encryptMs: number;
  /** The upload request itself. */
  uploadMs: number;
  /** Upload attempts (more than 1 means another device had saved first). */
  attempts: number;
  /** Size of the uploaded file, in KB. */
  kb: number;
};

export type SaveLogEntry = SaveTimings & {
  at: string;
  ok: boolean;
  totalMs: number;
  /** Reading this device's sections before the upload. */
  prepareMs: number;
  /** Writing the merged result back and refreshing the pages. */
  applyMs: number;
  /** From the first unsent change to the upload starting (debounce, or an earlier save still running). */
  waitMs?: number;
  /** Sections whose change started this save. */
  sections: string[];
  error?: string;
};

export const SAVE_LOG_MAX = 12;

export function emptyTimings(): SaveTimings {
  return { downloadMs: 0, encryptMs: 0, uploadMs: 0, attempts: 0, kb: 0 };
}

export function appendSaveLog(log: SaveLogEntry[], entry: SaveLogEntry): SaveLogEntry[] {
  return [entry, ...log].slice(0, SAVE_LOG_MAX);
}

export function parseSaveLog(raw: string | null): SaveLogEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v)
      ? (v.filter((e) => e && typeof e === "object" && typeof (e as SaveLogEntry).at === "string") as SaveLogEntry[]).slice(
          0,
          SAVE_LOG_MAX,
        )
      : [];
  } catch {
    return [];
  }
}

const LABELS: Record<string, string> = {
  "hl-portfolio-snapshot-v2": "Portfolio",
  "hl-portfolio-snapshot-v1": "Portfolio (old)",
  "hl-transaction-history-v1": "HL history",
  "wealth-os-holding-overrides-v1": "Holding adjustments",
  "wealth-os-valuation-snapshots-v1": "Valuation points",
  "wealth-os-crypto-v1": "Crypto",
  "wealth-os-crypto-history-v1": "Coin prices",
  "wealth-os-cashflow-v1": "Cash flow",
  "wealth-os-market-insights-v1": "Watchlist and notes",
  "wealth-os-decision-journal-v1": "Decisions",
};

/** Plain name for a section key ("wealth-os-tax-v1" → "tax"). */
export function sectionLabel(key: string): string {
  return LABELS[key] ?? key.replace(/^wealth-os-/, "").replace(/-v\d+$/, "").replace(/-/g, " ");
}

function secs(ms: number): string {
  return ms >= 10_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 1000).toFixed(1)} s`;
}

/** "1.3 s · upload 0.9 s · encrypt 0.2 s" — the total, then the slow parts (≥ 0.2 s). */
export function describeSave(e: SaveLogEntry): string {
  const parts: Array<[string, number]> = [
    ["prepare", e.prepareMs],
    ["download", e.downloadMs],
    ["encrypt", e.encryptMs],
    ["upload", e.uploadMs],
    ["apply", e.applyMs],
  ];
  const slow = parts
    .filter(([, ms]) => ms >= 200)
    .sort((a, b) => b[1] - a[1])
    .map(([name, ms]) => `${name} ${secs(ms)}`);
  const tries = e.attempts > 1 ? [`${e.attempts} tries`] : [];
  const waited = (e.waitMs ?? 0) >= 1000 ? `waited ${secs(e.waitMs ?? 0)}, then ` : "";
  return waited + [secs(e.totalMs), ...slow, ...tries].join(" · ");
}
