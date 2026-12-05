/**
 * Demo snapshot aligned with engine golden totals (Demo.xlsx).
 * Phase 1 UI reads this until Cloudflare API + D1 are wired.
 */
import type { PortfolioSnapshot, TaggedHolding } from "@/features/markets/lib/portfolioTypes";
interface HoldingRow {
  account: "ISA" | "SIPP";
  stock: string;
  ticker?: string;
  heldQty: number;
  heldCost: number;
  realizedPnl: number;
  /** Demo market value £ — illustrative until live prices */
  marketValue?: number;
}

const DEMO_SUMMARY = {
  totalRealizedPnl: 4020.66,
  totalHeldCost: 18249.5,
  openPositions: 9,
  asOf: "2026-08-03",
  /** Placeholder market value (illustrative only) */
  estimatedMarketValue: 21480,
  netContributedApprox: 18249.5 + 4020.66 - 21480, // rough narrative only
};

// Showcase copy: an invented portfolio that matches data/samples/Demo.xlsx.
const DEMO_HOLDINGS: HoldingRow[] = [
  { account: "ISA", stock: "Apple Inc", ticker: "AAPL", heldQty: 25, heldCost: 2382.47, realizedPnl: 433.57, marketValue: 4100 },
  { account: "ISA", stock: "Microsoft Corporation", ticker: "MSFT", heldQty: 15, heldCost: 2680.46, realizedPnl: 745.06, marketValue: 4950 },
  { account: "ISA", stock: "Rolls-Royce Holdings plc", ticker: "RR.L", heldQty: 1000, heldCost: 1060.98, realizedPnl: 1927.08, marketValue: 3100 },
  { account: "ISA", stock: "Scottish Mortgage Investment Trust", ticker: "SMT.L", heldQty: 300, heldCost: 2861.95, realizedPnl: 0, marketValue: 2940 },
  { account: "ISA", stock: "NVIDIA Corp", ticker: "NVDA", heldQty: 30, heldCost: 2711.95, realizedPnl: 0, marketValue: 3300 },
  { account: "ISA", stock: "Tesla Inc", ticker: "TSLA", heldQty: 12, heldCost: 1980.0, realizedPnl: 0, marketValue: 1800 },
  { account: "ISA", stock: "SpaceX", ticker: "SPCX", heldQty: 20, heldCost: 1500.0, realizedPnl: 0, marketValue: 1700 },
  { account: "ISA", stock: "Harbour Energy plc", ticker: "HBR.L", heldQty: 500, heldCost: 1200.0, realizedPnl: 0, marketValue: 1100 },
  { account: "ISA", stock: "Bumble Inc", ticker: "BMBL", heldQty: 30, heldCost: 300.0, realizedPnl: 0, marketValue: 120 },
  { account: "SIPP", stock: "Tesla Inc", ticker: "TSLA", heldQty: 10, heldCost: 1411.95, realizedPnl: 0, marketValue: 1500 },
  { account: "SIPP", stock: "Unilever plc", ticker: "ULVR.L", heldQty: 57, heldCost: 2900.0, realizedPnl: 0, marketValue: 2510 },
  { account: "SIPP", stock: "The Magnum Ice Cream Company", ticker: "MICC.L", heldQty: 13, heldCost: 156.79, realizedPnl: 0, marketValue: 150 },
  { account: "SIPP", stock: "ASML Holding NV", ticker: "ASML", heldQty: 3, heldCost: 2111.95, realizedPnl: 0, marketValue: 1930 },
];

export function buildDemoPortfolioSnapshot(): PortfolioSnapshot {
  const holdings: TaggedHolding[] = DEMO_HOLDINGS.map((h) => ({
    account: h.account,
    stock: h.stock,
    owner: "Alex",
    buysQty: h.heldQty,
    sellsQty: 0,
    otherInQty: 0,
    otherOutQty: 0,
    totalCostIn: h.heldCost,
    totalProceeds: 0,
    corpCashIn: 0,
    corpCashOut: 0,
    realizedPnl: h.realizedPnl,
    heldQty: h.heldQty,
    heldCost: h.heldCost,
    tradeCount: 1,
    openLots:
      h.heldQty > 0
        ? [
            {
              acquiredOn: h.ticker === "BMBL" ? "2026-09-20" : "2024-01-15",
              qty: h.heldQty,
              costGbp: h.heldCost,
              source: "BUY" as const,
            },
          ]
        : [],
    warnings: [],
    eventsLog: [],
  }));
  const marketValues: Record<string, number> = {};
  const gbpPerShare: Record<string, number> = {};
  for (const h of holdings) {
    const key = `${h.owner}|${h.account}|${h.stock}`;
    const demo = DEMO_HOLDINGS.find(
      (d) => d.account === h.account && d.stock === h.stock,
    );
    if (demo?.marketValue != null) {
      marketValues[key] = demo.marketValue;
      if (h.heldQty > 0) gbpPerShare[key] = demo.marketValue / h.heldQty;
    }
  }
  return {
    version: 2,
    importedAt: `${DEMO_SUMMARY.asOf}T00:00:00.000Z`,
    transactionCount: holdings.length,
    openCount: holdings.filter((h) => h.heldQty > 1e-6).length,
    summary: {
      totalRealizedPnl: DEMO_SUMMARY.totalRealizedPnl,
      totalHeldCost: DEMO_SUMMARY.totalHeldCost,
      openPositions: DEMO_SUMMARY.openPositions,
      lines: holdings.length,
    },
    holdings,
    sources: [
      {
        owner: "Alex",
        sourceFileName: "DEMO",
        fileHash: "demo",
        importedAt: `${DEMO_SUMMARY.asOf}T00:00:00.000Z`,
        transactionCount: holdings.length,
        openCount: DEMO_SUMMARY.openPositions,
        summary: {
          totalRealizedPnl: DEMO_SUMMARY.totalRealizedPnl,
          totalHeldCost: DEMO_SUMMARY.totalHeldCost,
          openPositions: DEMO_SUMMARY.openPositions,
          lines: holdings.length,
        },
      },
    ],
    marketValues,
    gbpPerShare,
    pricesAsOf: `${DEMO_SUMMARY.asOf}T00:00:00.000Z`,
  };
}
