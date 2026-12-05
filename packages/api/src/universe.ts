/**
 * Scout universe snapshot — index constituents + curated overlay.
 * RSI / drawdown / momentum come from the desktop nightly overlay in D1
 * (one row). The Worker never walks Yahoo or D1 bars for the full list.
 * US growth/quality prefer SEC Frames when that half was measured.
 * A null half is missing: the sector stamp does not fill it.
 * A measured Frames growth figure is one-period turnover.
 */

import seed from "../data/scout-universe-seed.json";
import fundamentalsUs from "../data/fundamentals-us.json";
import fundValHistoryFile from "../data/fund-val-history.json";

type UniverseSeedEntry = {
  symbol: string;
  name: string;
  tags: string[];
  growth: number;
  quality: number;
  overlapsBookCluster: boolean;
  fillsCoverageGap: boolean;
  buyable: boolean;
  sets?: string[];
};

type FundamentalsUsFile = {
  asOf?: string;
  period?: string;
  items?: Array<{
    symbol: string;
    growth?: number | null;
    quality?: number | null;
    name?: string;
  }>;
};

/**
 * Same pairs as `proxiesFromTags` in scripts/universe-refresh.mjs.
 * An exact pair is a sector costume, not a measurement.
 */
function sectorStamp(tags: string[]): { growth: number; quality: number } {
  let growth = 0.42;
  let quality = 0.62;
  if (tags.includes("semis") || tags.includes("ai") || tags.includes("software")) {
    growth = 0.58;
    quality = 0.68;
  } else if (tags.includes("healthcare")) {
    growth = 0.48;
    quality = 0.78;
  } else if (tags.includes("financials")) {
    growth = 0.32;
    quality = 0.72;
  } else if (tags.includes("energy")) {
    growth = 0.22;
    quality = 0.65;
  } else if (tags.includes("consumer")) {
    growth = 0.38;
    quality = 0.7;
  } else if (tags.includes("defence")) {
    growth = 0.4;
    quality = 0.7;
  }
  return { growth, quality };
}

function isSectorStamp(entry: UniverseSeedEntry): boolean {
  const stamp = sectorStamp(entry.tags ?? []);
  return entry.growth === stamp.growth && entry.quality === stamp.quality;
}

type PublishedFundamentals = {
  growth: number | null;
  quality: number | null;
  fundamentalsSource?: "frames" | "seed";
};

type UniverseSnapshotEntry = Omit<UniverseSeedEntry, "growth" | "quality"> &
  PublishedFundamentals & {
  drawdownFromHigh: number;
  rsi: number | null;
  momentum: number;
  tapeUpdatedAt: string | null;
  /** Educational fund_val fit tilt when a curated score exists. */
  fundValScore?: number | null;
  /** True only when last night's overlay scored this name. */
  tapeReady: boolean;
  /** Last close from the desktop overlay — only when published. */
  lastClose?: number;
  /** Participation close: position in the session range. Only when published. */
  rangePosition?: number;
  /** Participation close: volume ÷ prior-20 median. Only when published. */
  volumeVsMedian?: number;
  /** Tight range: last-10 average ÷ prior-60 median. Only when published. */
  tightRange?: number;
  /** Sum of real signal contributions. Only when at least one signal passed. */
  signalScore?: number;
  /** Form 4 file date when a fresh open-market buy was published. */
  form4FileDate?: string;
  form4BuyerCount?: number;
  form4PurchaseCount?: number;
};

type FundValHistoryFile = {
  scoutScores?: Record<string, number>;
};

type ScoutTapeScore = {
  rsi: number | null;
  drawdownFromHigh: number | null;
  momentum: number | null;
  lastDay?: string;
  lastClose?: number;
  rangePosition?: number;
  volumeVsMedian?: number;
  tightRange?: number;
  signalScore?: number;
  form4FileDate?: string;
  form4BuyerCount?: number;
  form4PurchaseCount?: number;
};

type ScoutTapeScoresFile = {
  asOf: string;
  sessionDay?: string;
  items: Record<string, ScoutTapeScore>;
};

function finiteOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function ymdOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const s = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function wholeCount(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}

/** Accept a desktop overlay payload; ignore junk rather than throw. */
export function parseTapeScores(raw: unknown): ScoutTapeScoresFile | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const itemsIn = rec.items;
  if (!itemsIn || typeof itemsIn !== "object") return null;
  const items: Record<string, ScoutTapeScore> = {};
  for (const [key, value] of Object.entries(
    itemsIn as Record<string, unknown>,
  )) {
    const symbol = key.trim().toUpperCase();
    if (!symbol || !value || typeof value !== "object") continue;
    const row = value as Record<string, unknown>;
    const rsi = finiteOrNull(row.rsi ?? row.r);
    const drawdownFromHigh = finiteOrNull(row.drawdownFromHigh ?? row.d);
    const momentum = finiteOrNull(row.momentum ?? row.m);
    const lastClose = finiteOrNull(row.lastClose ?? row.c);
    const rangePosition = finiteOrNull(row.rangePosition ?? row.p);
    const volumeVsMedian = finiteOrNull(row.volumeVsMedian ?? row.x);
    const tightRange = finiteOrNull(row.tightRange ?? row.t);
    const signalScore = finiteOrNull(row.signalScore ?? row.s);
    const participation = rangePosition != null && volumeVsMedian != null;
    const tight = tightRange != null;
    const form4FileDate = ymdOrNull(row.form4FileDate ?? row.f);
    const form4BuyerCount = wholeCount(row.form4BuyerCount ?? row.b);
    const form4PurchaseCount = wholeCount(row.form4PurchaseCount ?? row.q);
    const insider =
      form4FileDate != null && form4BuyerCount != null && form4PurchaseCount != null;
    const scored = signalScore != null && signalScore > 0;
    if (
      rsi == null &&
      drawdownFromHigh == null &&
      momentum == null &&
      lastClose == null &&
      !participation &&
      !tight &&
      !insider
    ) {
      continue;
    }
    const lastDayRaw = row.lastDay ?? row.day;
    const lastDay =
      typeof lastDayRaw === "string" && lastDayRaw.length >= 8
        ? lastDayRaw.slice(0, 10)
        : undefined;
    const score: ScoutTapeScore = { rsi, drawdownFromHigh, momentum, lastDay };
    if (lastClose != null) score.lastClose = lastClose;
    if (participation) {
      score.rangePosition = rangePosition;
      score.volumeVsMedian = volumeVsMedian;
    }
    if (tight) score.tightRange = tightRange;
    if (insider) {
      score.form4FileDate = form4FileDate;
      score.form4BuyerCount = form4BuyerCount;
      score.form4PurchaseCount = form4PurchaseCount;
    }
    if (scored && (participation || tight || insider)) {
      score.signalScore = signalScore;
    }
    items[symbol] = score;
  }
  if (Object.keys(items).length === 0) return null;
  return {
    asOf: typeof rec.asOf === "string" ? rec.asOf : "",
    sessionDay:
      typeof rec.sessionDay === "string" ? rec.sessionDay : undefined,
    items,
  };
}

const SEED = seed as UniverseSeedEntry[];

const SCOUT_FUND_VAL_SCORES = (() => {
  const map = new Map<string, number>();
  const file = fundValHistoryFile as FundValHistoryFile;
  for (const [sym, score] of Object.entries(file.scoutScores ?? {})) {
    if (typeof score === "number" && Number.isFinite(score)) {
      map.set(sym.toUpperCase(), Math.max(0, Math.min(1, score)));
    }
  }
  return map;
})();

function publishedNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const FUND_BY_SYMBOL = (() => {
  const map = new Map<
    string,
    { growth: number | null; quality: number | null; name?: string }
  >();
  const file = fundamentalsUs as FundamentalsUsFile;
  for (const row of file.items ?? []) {
    const sym = String(row.symbol ?? "")
      .trim()
      .toUpperCase();
    if (!sym) continue;
    map.set(sym, {
      growth: publishedNumber(row.growth),
      quality: publishedNumber(row.quality),
      name: row.name,
    });
  }
  return map;
})();

export function filterUniverse(
  items: UniverseSeedEntry[],
  setId: string | null | undefined,
): UniverseSeedEntry[] {
  const set = (setId ?? "all").trim().toLowerCase();
  if (!set || set === "all") return items;
  return items.filter((e) => (e.sets ?? []).includes(set));
}

export function universeCounts(items: UniverseSeedEntry[]): Record<string, number> {
  const counts: Record<string, number> = { all: items.length };
  for (const e of items) {
    for (const s of e.sets ?? []) {
      counts[s] = (counts[s] ?? 0) + 1;
    }
  }
  return counts;
}

function withFramesOverlay(
  entry: UniverseSeedEntry,
): Omit<UniverseSeedEntry, "growth" | "quality"> & PublishedFundamentals {
  const fund = FUND_BY_SYMBOL.get(entry.symbol.toUpperCase());
  if (fund) {
    const measured = fund.growth != null || fund.quality != null;
    return {
      ...entry,
      growth: fund.growth,
      quality: fund.quality,
      ...(measured ? { fundamentalsSource: "frames" as const } : {}),
    };
  }
  if (isSectorStamp(entry)) {
    return { ...entry, growth: null, quality: null };
  }
  return { ...entry, fundamentalsSource: "seed" };
}

function toSnapshot(
  entry: Omit<UniverseSeedEntry, "growth" | "quality"> & PublishedFundamentals,
  scores: ScoutTapeScoresFile | null,
): UniverseSnapshotEntry {
  const fundValScore =
    SCOUT_FUND_VAL_SCORES.get(entry.symbol.toUpperCase()) ?? null;
  const score = scores?.items[entry.symbol.toUpperCase()];
  const hasTape =
    score != null &&
    (score.rsi != null ||
      score.drawdownFromHigh != null ||
      score.momentum != null);
  if (score) {
    return {
      ...entry,
      drawdownFromHigh: score.drawdownFromHigh ?? 0,
      rsi: score.rsi,
      momentum: score.momentum ?? 0,
      tapeUpdatedAt: scores?.asOf || score.lastDay || null,
      fundValScore,
      tapeReady: hasTape,
      lastClose: score.lastClose,
      ...(score.rangePosition != null && score.volumeVsMedian != null
        ? {
            rangePosition: score.rangePosition,
            volumeVsMedian: score.volumeVsMedian,
          }
        : {}),
      ...(score.tightRange != null ? { tightRange: score.tightRange } : {}),
      ...(score.signalScore != null ? { signalScore: score.signalScore } : {}),
      ...(score.form4FileDate != null &&
      score.form4BuyerCount != null &&
      score.form4PurchaseCount != null
        ? {
            form4FileDate: score.form4FileDate,
            form4BuyerCount: score.form4BuyerCount,
            form4PurchaseCount: score.form4PurchaseCount,
          }
        : {}),
    };
  }
  return {
    ...entry,
    drawdownFromHigh: 0,
    rsi: null,
    momentum: 0,
    tapeUpdatedAt: null,
    fundValScore,
    tapeReady: false,
  };
}

export type ScoutBriefSleeve = "income" | "growth";
export type ScoutBriefRole = "build" | "rich" | "broken" | "none";
export type ScoutBriefBand = "cheap" | "typical" | "rich";

export type ScoutBriefRow = {
  symbol: string;
  sleeve: ScoutBriefSleeve | null;
  role: ScoutBriefRole;
  yield: number | null;
  years: number | null;
  payout: number | null;
  band: ScoutBriefBand | null;
  price: number | null;
  cheapPrice: number | null;
  vol: number | null;
  trendUp: boolean | null;
  stretched: boolean;
  nearHigh: boolean;
  why: string | null;
};

export type ScoutBrief = {
  asOf: string;
  gates: { income: boolean; growth: boolean; rebuy: boolean; exit: boolean };
  income: ScoutBriefRow[];
  growth: ScoutBriefRow[];
  held: ScoutBriefRow[];
  incomeNote: string | null;
  growthNote: string | null;
};

const BRIEF_ROLES: Record<string, ScoutBriefRole> = {
  b: "build",
  r: "rich",
  x: "broken",
  n: "none",
  build: "build",
  rich: "rich",
  broken: "broken",
  none: "none",
};

const BRIEF_BANDS: Record<string, ScoutBriefBand> = {
  c: "cheap",
  t: "typical",
  r: "rich",
  cheap: "cheap",
  typical: "typical",
  rich: "rich",
};

function briefRows(value: unknown, cap: number): ScoutBriefRow[] {
  if (!Array.isArray(value)) return [];
  const out: ScoutBriefRow[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const symbol = String(row.symbol ?? row.s ?? "").trim().toUpperCase();
    if (!symbol) continue;
    const role = BRIEF_ROLES[String(row.role ?? "n")] ?? "none";
    const sleeveRaw = String(row.sleeve ?? row.sl ?? "");
    const sleeve: ScoutBriefSleeve | null =
      sleeveRaw === "income" || sleeveRaw === "i"
        ? "income"
        : sleeveRaw === "growth" || sleeveRaw === "g"
          ? "growth"
          : null;
    const bandRaw = String(row.band ?? "");
    const why = typeof row.why === "string" && row.why ? row.why : null;
    out.push({
      symbol,
      sleeve,
      role,
      yield: finiteOrNull(row.yield ?? row.y),
      years: finiteOrNull(row.years ?? row.yrs),
      payout: finiteOrNull(row.payout ?? row.cov),
      band: BRIEF_BANDS[bandRaw] ?? null,
      price: finiteOrNull(row.price ?? row.px),
      cheapPrice: finiteOrNull(row.cheapPrice ?? row.cheap),
      vol: finiteOrNull(row.vol),
      trendUp:
        row.trendUp === true || row.trend === 1
          ? true
          : row.trendUp === false || row.trend === 0
            ? false
            : null,
      stretched: row.stretched === true || row.stretch === 1,
      nearHigh: row.nearHigh === true || row.high === 1,
      why,
    });
    if (out.length >= cap) break;
  }
  return out;
}

/** Expand the desktop brief. Junk becomes null. No scoring. */
export function expandScoutBrief(raw: unknown): ScoutBrief | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const gatesIn =
    rec.gates && typeof rec.gates === "object"
      ? (rec.gates as Record<string, unknown>)
      : {};
  const flag = (long: string, short: string) =>
    gatesIn[long] === true || gatesIn[short] === true;
  const note = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, 180) : null;
  return {
    asOf: typeof rec.asOf === "string" ? rec.asOf : "",
    gates: {
      income: flag("income", "i"),
      growth: flag("growth", "g"),
      rebuy: flag("rebuy", "r"),
      exit: flag("exit", "x"),
    },
    income: briefRows(rec.income, 8),
    growth: briefRows(rec.growth, 8),
    held: briefRows(rec.held, 80),
    incomeNote: note(rec.incomeNote),
    growthNote: note(rec.growthNote),
  };
}

/** Full universe for Scout. `set` filters to one index / adjacency set. */
export function buildUniverseSnapshot(opts?: {
  set?: string;
  tapeScores?: ScoutTapeScoresFile | null;
  brief?: ScoutBrief | null;
}): {
  items: UniverseSnapshotEntry[];
  asOf: string;
  sessionDay: string | null;
  counts: Record<string, number>;
  set: string;
  brief: ScoutBrief | null;
} {
  const set = (opts?.set ?? "all").trim().toLowerCase() || "all";
  const tapeScores = opts?.tapeScores ?? null;
  const items = filterUniverse(SEED, set)
    .map(withFramesOverlay)
    .map((entry) => toSnapshot(entry, tapeScores));
  return {
    items,
    asOf: tapeScores?.asOf || "",
    sessionDay: tapeScores?.sessionDay ?? null,
    counts: universeCounts(SEED),
    set,
    brief: opts?.brief ?? null,
  };
}

export function seedEntryForSymbol(symbol: string) {
  const sym = symbol.trim().toUpperCase();
  const base = SEED.find((e) => e.symbol.toUpperCase() === sym) ?? null;
  if (!base) return null;
  return withFramesOverlay(base);
}

export { SEED as SCOUT_UNIVERSE_SEED };
