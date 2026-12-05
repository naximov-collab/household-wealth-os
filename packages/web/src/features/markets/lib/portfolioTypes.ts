import type { PortfolioSummary, StockResult } from "@investment-tracker/engine";

/** Household tags for HL accounts */
export const OWNERS = ["Alex", "Sam"] as const;
export type OwnerTag = (typeof OWNERS)[number];

const DEFAULT_OWNER: OwnerTag = "Alex";

export interface TaggedHolding extends StockResult {
  owner: OwnerTag;
}

/** Last successful import batch for one person */
export interface OwnerImportSource {
  owner: OwnerTag;
  sourceFileName: string;
  fileHash: string;
  importedAt: string;
  transactionCount: number;
  openCount: number;
  summary: PortfolioSummary;
  /** Rows in aggregate history after this batch */
  historyRows?: number;
  /** New rows added in last batch */
  lastBatchAdded?: number;
  /** Duplicates skipped in last batch */
  lastBatchSkipped?: number;
}

export interface PortfolioSnapshot {
  /** v2 = multi-owner merge */
  version: 1 | 2;
  /** Most recent import across owners */
  importedAt: string;
  /** Last local write — multi-device merge uses this, then importedAt. */
  updatedAt?: string;
  /** @deprecated v1 — kept for migration */
  sourceFileName?: string;
  /** @deprecated v1 */
  fileHash?: string;
  transactionCount: number;
  openCount: number;
  summary: PortfolioSummary;
  holdings: TaggedHolding[];
  /** Per-owner import metadata (v2) */
  sources?: OwnerImportSource[];
  /** Live market values £ by "owner|account|stock" (v2) or "account|stock" (v1) */
  marketValues?: Record<string, number>;
  gbpPerShare?: Record<string, number>;
  pricesAsOf?: string;
  fx?: { usdGbp: number; eurGbp: number };
  /** Engine rules the holdings were computed with (ENGINE_VERSION); older books rebuild once. */
  engineVersion?: number;
}

export function holdingKey(
  owner: string,
  account: string,
  stock: string,
): string {
  return `${owner}|${account}|${stock}`;
}

/** Legacy v1 key without owner */
function legacyHoldingKey(account: string, stock: string): string {
  return `${account}|${stock}`;
}

export function isOpenHolding(h: StockResult): boolean {
  return h.heldQty > 1e-6;
}

function recomputeSummary(holdings: TaggedHolding[]): {
  summary: PortfolioSummary;
  transactionCount: number;
  openCount: number;
} {
  const open = holdings.filter(isOpenHolding);
  return {
    summary: {
      totalRealizedPnl: round2(
        holdings.reduce((s, h) => s + h.realizedPnl, 0),
      ),
      totalHeldCost: round2(open.reduce((s, h) => s + h.heldCost, 0)),
      openPositions: open.length,
      lines: holdings.length,
    },
    transactionCount: holdings.reduce((s, h) => s + h.tradeCount, 0),
    openCount: open.length,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Migrate v1 (single person) → v2 multi-owner, tagging as Alex by default.
 */
export function migrateSnapshot(raw: unknown): PortfolioSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as PortfolioSnapshot;
  if (!Array.isArray(s.holdings)) return null;

  if (s.version === 2 && s.sources) {
    // Ensure every holding has owner
    const holdings = s.holdings.map((h) => ({
      ...h,
      owner: (h.owner as OwnerTag) || DEFAULT_OWNER,
    }));
    return {
      ...s,
      version: 2,
      holdings,
      updatedAt: s.updatedAt ?? s.importedAt,
    };
  }

  // v1 or unversioned
  const holdings: TaggedHolding[] = s.holdings.map((h) => ({
    ...h,
    owner: (h as TaggedHolding).owner ?? DEFAULT_OWNER,
  }));

  const { summary, transactionCount, openCount } = recomputeSummary(holdings);
  const importedAt = s.importedAt || new Date().toISOString();
  const sources: OwnerImportSource[] = [
    {
      owner: DEFAULT_OWNER,
      sourceFileName: s.sourceFileName || "imported.xlsx",
      fileHash: s.fileHash || "unknown",
      importedAt,
      transactionCount,
      openCount,
      summary: s.summary || summary,
    },
  ];

  // Remap prices keys if present
  const marketValues: Record<string, number> = {};
  const gbpPerShare: Record<string, number> = {};
  if (s.marketValues) {
    for (const h of holdings) {
      const legacy = legacyHoldingKey(h.account, h.stock);
      const next = holdingKey(h.owner, h.account, h.stock);
      if (s.marketValues[legacy] != null) marketValues[next] = s.marketValues[legacy];
      if (s.marketValues[next] != null) marketValues[next] = s.marketValues[next];
      if (s.gbpPerShare?.[legacy] != null) gbpPerShare[next] = s.gbpPerShare[legacy];
      if (s.gbpPerShare?.[next] != null) gbpPerShare[next] = s.gbpPerShare[next];
    }
  }

  return {
    version: 2,
    importedAt,
    updatedAt: s.updatedAt ?? importedAt,
    sources,
    holdings,
    summary,
    transactionCount,
    openCount,
    marketValues: Object.keys(marketValues).length ? marketValues : undefined,
    gbpPerShare: Object.keys(gbpPerShare).length ? gbpPerShare : undefined,
    pricesAsOf: s.pricesAsOf,
    fx: s.fx,
  };
}

/** Merge a newly imported owner book into the household snapshot */
export function mergeOwnerIntoSnapshot(
  existing: PortfolioSnapshot | null,
  owner: OwnerTag,
  ownerHoldings: StockResult[],
  source: Omit<OwnerImportSource, "owner"> & {
    historyRows?: number;
    lastBatchAdded?: number;
    lastBatchSkipped?: number;
  },
): PortfolioSnapshot {
  const base = existing ? migrateSnapshot(existing) : null;
  const tagged: TaggedHolding[] = ownerHoldings.map((h) => ({
    ...h,
    owner,
    openLots: h.openLots ?? [],
  }));

  const others =
    base?.holdings.filter((h) => h.owner !== owner) ?? [];
  const holdings = [...others, ...tagged];
  const { summary, transactionCount, openCount } = recomputeSummary(holdings);

  const otherSources =
    base?.sources?.filter((s) => s.owner !== owner) ?? [];
  const sources: OwnerImportSource[] = [
    ...otherSources,
    {
      owner,
      sourceFileName: source.sourceFileName,
      fileHash: source.fileHash,
      importedAt: source.importedAt,
      transactionCount: source.transactionCount,
      openCount: source.openCount,
      summary: source.summary,
      historyRows: source.historyRows,
      lastBatchAdded: source.lastBatchAdded,
      lastBatchSkipped: source.lastBatchSkipped,
    },
  ].sort((a, b) => a.owner.localeCompare(b.owner));

  // Other owners keep their marks. This owner’s lines that are still held
  // keep their last £/share at the new quantity, so the book never shows
  // them without a value if the price run after the import does not land;
  // new lines wait for that run. Sold-out lines drop their marks.
  const marketValues: Record<string, number> = {};
  const gbpPerShare: Record<string, number> = {};
  if (base?.marketValues) {
    for (const [k, v] of Object.entries(base.marketValues)) {
      if (!k.startsWith(`${owner}|`)) marketValues[k] = v;
    }
  }
  if (base?.gbpPerShare) {
    for (const [k, v] of Object.entries(base.gbpPerShare)) {
      if (!k.startsWith(`${owner}|`)) gbpPerShare[k] = v;
    }
  }
  for (const h of tagged) {
    if (h.heldQty <= 1e-6) continue;
    const key = holdingKey(owner, h.account, h.stock);
    const px = base?.gbpPerShare?.[key];
    if (px != null && px > 0) {
      gbpPerShare[key] = px;
      marketValues[key] = px * h.heldQty;
    }
  }

  return {
    version: 2,
    importedAt: source.importedAt,
    sources,
    holdings,
    summary,
    transactionCount,
    openCount,
    marketValues: Object.keys(marketValues).length ? marketValues : undefined,
    gbpPerShare: Object.keys(gbpPerShare).length ? gbpPerShare : undefined,
    pricesAsOf: base?.pricesAsOf,
    fx: base?.fx,
  };
}

/**
 * Sale proceeds left out of realised profit because the shares arrived without
 * a purchase on file (ShareSave transfers into the ISA), with the names sold.
 */
export function excludedSales(
  holdings: TaggedHolding[],
  owner: OwnerTag | "ALL" = "ALL",
): { total: number; stocks: string[] } {
  let total = 0;
  const stocks: string[] = [];
  for (const h of holdings) {
    if (owner !== "ALL" && h.owner !== owner) continue;
    const x = h.excludedProceeds ?? 0;
    if (x <= 0) continue;
    total += x;
    if (!stocks.includes(h.stock)) stocks.push(h.stock);
  }
  return { total, stocks };
}

export function sourceForOwner(
  snap: PortfolioSnapshot | null,
  owner: OwnerTag,
): OwnerImportSource | undefined {
  return snap?.sources?.find((s) => s.owner === owner);
}
