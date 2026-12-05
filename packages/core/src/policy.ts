/**
 * Household investment policy — defaults from the assistant roadmap (§13 / A1).
 * Pure data + routing; the UI edits a Live bag copy of this shape.
 */

export type InvestmentPolicy = {
  /** Monthly cash to deploy (£). Default 5000. */
  monthlyDeployGbp: number;
  /**
   * Personal 30-day lot clock (in-app PAD surface). 0 is treated as 30 in the
   * UI so older saved policies still show the clock. Not a sell lock.
   */
  minHoldDays: number;
  /** Pre-clearance validity window in hours (employer: 48). */
  clearanceValidityHours: number;
  /** Informational trades-per-month budget (swings count double). */
  tradesPerMonthBudget: number;
  /** Max names on the Scout shortlist and the watchlist. */
  scoutCandidateCap: number;
  /**
   * When true, route all monthly deploy to ISAs until both £20k allowances
   * are full, then SIPPs. When false, fill ISAs evenly through the tax year.
   */
  isaFrontLoad: boolean;
  /**
   * Yahoo symbols opted into conviction swings (e.g. TSLA). Empty = none.
   * SpaceX is private — not on the public Markets tape yet.
   */
  convictionSymbols: string[];
  /** RSI points before the sell threshold to suggest pre-arming clearance. */
  preArmRsiDistance: number;
  /** Swing slice as a fraction of the position (core is never touched). */
  swingSlicePct: number;
  /**
   * Target share of the equity book in dividend compounders.
   * Growth is the rest. Default 0.30 — accumulation at a long horizon.
   */
  incomeTargetPct: number;
  /** Most actions the weekly decision card shows. Default 3. */
  actionsPerWeek: number;
  /** A holding under this share of the household book gets a monthly "commit or clear" prompt. */
  tailPct: number;
  /** Show that prompt at all. */
  tailPrompt: boolean;
  /** Swing trim: daily RSI at or above this suggests selling the slice. */
  swingSellRsi: number;
  /** Swing trim: buy the slice back at or below this daily RSI… */
  swingBackRsi: number;
  /** …or after this many sessions, whichever comes first. */
  swingMaxDays: number;
  updatedAt: string;
};

/** Shortlist and watchlist size. Ranking stays in the browser. */
export const SCOUT_LIST_CAP = 24;
/** Stop a saved value from asking the phone to render the whole universe. */
export const SCOUT_LIST_CAP_MAX = 40;
/** Untouched policies from before the watchlist grew. */
const LEGACY_SCOUT_LIST_CAP = 8;

export function normalizeScoutListCap(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return SCOUT_LIST_CAP;
  const n = Math.floor(raw);
  const lifted = n === LEGACY_SCOUT_LIST_CAP ? SCOUT_LIST_CAP : n;
  return Math.min(SCOUT_LIST_CAP_MAX, Math.max(1, lifted));
}

export const DEFAULT_INVESTMENT_POLICY: Omit<InvestmentPolicy, "updatedAt"> = {
  monthlyDeployGbp: 5_000,
  minHoldDays: 30,
  clearanceValidityHours: 48,
  tradesPerMonthBudget: 4,
  scoutCandidateCap: SCOUT_LIST_CAP,
  isaFrontLoad: false,
  convictionSymbols: ["TSLA"],
  preArmRsiDistance: 5,
  swingSlicePct: 0.25,
  incomeTargetPct: 0.3,
  actionsPerWeek: 3,
  tailPct: 0.01,
  tailPrompt: true,
  swingSellRsi: 70,
  swingBackRsi: 50,
  swingMaxDays: 60,
};

export function emptyInvestmentPolicy(now = new Date().toISOString()): InvestmentPolicy {
  return { ...DEFAULT_INVESTMENT_POLICY, updatedAt: now };
}

export function normalizeInvestmentPolicy(
  raw: unknown,
  now = new Date().toISOString(),
): InvestmentPolicy | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<InvestmentPolicy>;
  const base = emptyInvestmentPolicy(now);
  const monthly = Number(o.monthlyDeployGbp);
  const minHold = Number(o.minHoldDays);
  const hours = Number(o.clearanceValidityHours);
  const trades = Number(o.tradesPerMonthBudget);
  const scout = Number(o.scoutCandidateCap);
  const preArm = Number(o.preArmRsiDistance);
  const slice = Number(o.swingSlicePct);
  const incomeTarget = Number(o.incomeTargetPct);
  const actions = Number(o.actionsPerWeek);
  const tail = Number(o.tailPct);
  const sellRsi = Number(o.swingSellRsi);
  const backRsi = Number(o.swingBackRsi);
  const maxDays = Number(o.swingMaxDays);
  const conviction = Array.isArray(o.convictionSymbols)
    ? o.convictionSymbols
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .map((s) => s.trim().toUpperCase())
    : base.convictionSymbols;
  return {
    monthlyDeployGbp:
      Number.isFinite(monthly) && monthly >= 0 ? monthly : base.monthlyDeployGbp,
    minHoldDays:
      Number.isFinite(minHold) && minHold >= 0
        ? Math.floor(minHold)
        : base.minHoldDays,
    clearanceValidityHours:
      Number.isFinite(hours) && hours > 0 ? hours : base.clearanceValidityHours,
    tradesPerMonthBudget:
      Number.isFinite(trades) && trades > 0
        ? Math.floor(trades)
        : base.tradesPerMonthBudget,
    scoutCandidateCap: normalizeScoutListCap(scout),
    isaFrontLoad: Boolean(o.isaFrontLoad),
    convictionSymbols: [...new Set(conviction)],
    preArmRsiDistance:
      Number.isFinite(preArm) && preArm >= 0
        ? Math.floor(preArm)
        : base.preArmRsiDistance,
    swingSlicePct:
      Number.isFinite(slice) && slice > 0 && slice <= 1
        ? slice
        : base.swingSlicePct,
    incomeTargetPct:
      Number.isFinite(incomeTarget) && incomeTarget >= 0.05 && incomeTarget <= 0.8
        ? Math.round(incomeTarget * 100) / 100
        : base.incomeTargetPct,
    actionsPerWeek:
      Number.isFinite(actions) && actions >= 1 && actions <= 10 ? Math.floor(actions) : base.actionsPerWeek,
    tailPct: Number.isFinite(tail) && tail >= 0 && tail <= 0.1 ? tail : base.tailPct,
    tailPrompt: typeof o.tailPrompt === "boolean" ? o.tailPrompt : base.tailPrompt,
    swingSellRsi:
      Number.isFinite(sellRsi) && sellRsi >= 55 && sellRsi <= 95 ? Math.round(sellRsi) : base.swingSellRsi,
    swingBackRsi:
      Number.isFinite(backRsi) && backRsi >= 10 && backRsi < (Number.isFinite(sellRsi) && sellRsi >= 55 && sellRsi <= 95 ? Math.round(sellRsi) : base.swingSellRsi)
        ? Math.round(backRsi)
        : base.swingBackRsi,
    swingMaxDays:
      Number.isFinite(maxDays) && maxDays >= 5 && maxDays <= 250 ? Math.floor(maxDays) : base.swingMaxDays,
    updatedAt:
      typeof o.updatedAt === "string" && o.updatedAt ? o.updatedAt : now,
  };
}

export type PersonIsaRoom = {
  personId: string;
  /** ISA subscribed so far this tax year (£). */
  subscribedGbp: number;
};

export type DeploymentSlice = {
  personId: string;
  wrapper: "ISA" | "SIPP";
  amountGbp: number;
};

export type DeploymentPlan = {
  totalGbp: number;
  slices: DeploymentSlice[];
  /** True when both ISA allowances are already full. */
  isasFull: boolean;
  note: string;
};

const ISA_ALLOWANCE_GBP = 20_000;

/**
 * Split this month's deploy across ISAs then SIPPs.
 * Even path: up to £3,333/month into ISAs (both people) until allowances fill.
 * Front-load: dump into ISAs with room first, then SIPPs.
 */
export function routeMonthlyDeployment(
  policy: InvestmentPolicy,
  isaByPerson: PersonIsaRoom[],
  _taxYear?: string,
): DeploymentPlan {
  const total = Math.max(0, policy.monthlyDeployGbp);
  const people =
    isaByPerson.length > 0
      ? isaByPerson
      : [
          { personId: "Alex", subscribedGbp: 0 },
          { personId: "Sam", subscribedGbp: 0 },
        ];

  const room = people.map((p) => ({
    personId: p.personId,
    room: Math.max(0, ISA_ALLOWANCE_GBP - Math.max(0, p.subscribedGbp)),
  }));
  const totalIsaRoom = room.reduce((s, r) => s + r.room, 0);
  const slices: DeploymentSlice[] = [];
  let remaining = total;

  if (policy.isaFrontLoad) {
    for (const r of room) {
      if (remaining <= 0) break;
      const take = Math.min(r.room, remaining);
      if (take > 0) {
        slices.push({
          personId: r.personId,
          wrapper: "ISA",
          amountGbp: round2(take),
        });
        remaining -= take;
      }
    }
  } else {
    // Even through the tax year: up to ~£3,333 per person this month into ISA room.
    const evenCapPerPerson = 3_333.33;
    for (const r of room) {
      if (remaining <= 0) break;
      const take = Math.min(r.room, evenCapPerPerson, remaining);
      if (take > 0) {
        slices.push({
          personId: r.personId,
          wrapper: "ISA",
          amountGbp: round2(take),
        });
        remaining -= take;
      }
    }
  }

  if (remaining > 0.005) {
    const each = remaining / people.length;
    for (const p of people) {
      slices.push({
        personId: p.personId,
        wrapper: "SIPP",
        amountGbp: round2(each),
      });
    }
    remaining = 0;
  }

  const isasFull = totalIsaRoom <= 0;
  const note = isasFull
    ? "Both ISA allowances are full for this tax year — this month goes to SIPPs."
    : policy.isaFrontLoad
      ? "Front-loading ISAs until both £20k allowances are used, then SIPPs."
      : "Filling ISAs evenly through the tax year (~£3,333/month across both), balance to SIPPs.";

  return {
    totalGbp: total,
    slices: slices.filter((s) => s.amountGbp > 0),
    isasFull,
    note,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
