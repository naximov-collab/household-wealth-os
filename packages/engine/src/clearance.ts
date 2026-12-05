/**
 * PAD pre-clearance window arithmetic — pure, no I/O.
 * Employer rule: clearance valid for N hours (default 48) from grantedAt.
 */

export type ClearanceState =
  | "requested"
  | "granted"
  | "traded"
  | "lapsed"
  | "cancelled";

export type ClearanceIntent = "buy" | "sell" | "swing-sell" | "swing-buy";

export type ClearanceRecord = {
  id: string;
  symbol: string;
  stockName: string;
  owner: string;
  account: string;
  intent: ClearanceIntent;
  state: ClearanceState;
  /** ISO timestamp when clearance was requested. */
  requestedAt: string;
  /** ISO timestamp when clearance was granted (starts the window). */
  grantedAt?: string;
  /** Validity length in hours (copied from policy at grant time). */
  validityHours: number;
  /** ISO timestamp when the linked HL trade was matched (optional). */
  tradedAt?: string;
  note?: string;
  updatedAt: string;
};

export type ClearanceWindow = {
  active: boolean;
  /** Hours left in the window; 0 when expired or not granted. */
  hoursRemaining: number;
  /** ISO end of the validity window, if granted. */
  expiresAt: string | null;
  state: ClearanceState;
};

function parseMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** End of the grant window, or null if not granted. */
export function clearanceExpiresAt(
  grantedAt: string | undefined,
  validityHours: number,
): string | null {
  const start = parseMs(grantedAt);
  if (start == null || !(validityHours > 0)) return null;
  return new Date(start + validityHours * 3_600_000).toISOString();
}

/**
 * Evaluate a clearance as of `asOf` (ISO). Lapses granted clearances whose
 * window has ended and that were not traded.
 */
export function evaluateClearance(
  record: ClearanceRecord,
  asOf: string = new Date().toISOString(),
): ClearanceWindow {
  if (record.state === "traded" || record.state === "cancelled") {
    return {
      active: false,
      hoursRemaining: 0,
      expiresAt: clearanceExpiresAt(record.grantedAt, record.validityHours),
      state: record.state,
    };
  }
  if (record.state === "requested") {
    return {
      active: false,
      hoursRemaining: 0,
      expiresAt: null,
      state: "requested",
    };
  }
  // granted (or still labelled granted)
  const expires = clearanceExpiresAt(record.grantedAt, record.validityHours);
  const expMs = parseMs(expires ?? undefined);
  const asOfMs = parseMs(asOf) ?? Date.now();
  if (expMs == null) {
    return {
      active: false,
      hoursRemaining: 0,
      expiresAt: null,
      state: "granted",
    };
  }
  if (asOfMs >= expMs) {
    return {
      active: false,
      hoursRemaining: 0,
      expiresAt: expires,
      state: "lapsed",
    };
  }
  const hoursRemaining = (expMs - asOfMs) / 3_600_000;
  return {
    active: true,
    hoursRemaining,
    expiresAt: expires,
    state: "granted",
  };
}

/** Apply lapse transitions for a list (idempotent). */
export function refreshClearanceStates(
  rows: ClearanceRecord[],
  asOf: string = new Date().toISOString(),
): ClearanceRecord[] {
  return rows.map((r) => {
    const w = evaluateClearance(r, asOf);
    if (r.state === "granted" && w.state === "lapsed") {
      return { ...r, state: "lapsed", updatedAt: asOf };
    }
    return r;
  });
}

export function hoursRemainingLabel(hours: number): string {
  if (hours <= 0) return "Window ended";
  if (hours < 1) {
    return `About ${Math.max(1, Math.round(hours * 60))} minutes left`;
  }
  if (hours < 24) return `About ${Math.round(hours)} hours left`;
  const days = hours / 24;
  return `About ${days.toFixed(1)} days left`;
}
