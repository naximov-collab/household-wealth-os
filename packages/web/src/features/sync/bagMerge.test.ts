import { describe, expect, it } from "vitest";
import { mergeBagValue, mergeSharedBags } from "./syncKeys";

function cashflow(
  updatedAt: string,
  items: { id: string; label: string }[],
  extra: Record<string, unknown> = {},
) {
  return JSON.stringify({
    version: 1,
    updatedAt,
    cashBalance: extra.cashBalance ?? 0,
    ...(typeof extra.cashBalanceAsOf === "string"
      ? { cashBalanceAsOf: extra.cashBalanceAsOf }
      : {}),
    emergencyMonthsTarget: extra.emergencyMonthsTarget ?? 3,
    items,
    ...("deletedIds" in extra ? { deletedIds: extra.deletedIds } : {}),
  });
}

function cryptoBag(
  updatedAt: string,
  positions: { id: string; ticker: string }[],
  deletedIds?: Record<string, string>,
) {
  return JSON.stringify({
    version: 1,
    updatedAt,
    positions,
    ...(deletedIds ? { deletedIds } : {}),
  });
}

function historyBag(
  updatedAt: string,
  owners: Record<
    string,
    { fingerprint: string; description: string; firstSeenAt?: string }[]
  >,
) {
  const byOwner: Record<string, unknown> = {};
  for (const [owner, rows] of Object.entries(owners)) {
    byOwner[owner] = {
      owner,
      updatedAt,
      transactions: rows.map((r) => ({
        account: "ISA",
        tradeDate: "2026-08-13",
        settleDate: "2026-08-13",
        reference: r.fingerprint,
        description: r.description,
        unitCostP: "1",
        quantity: "1",
        valueGbp: "-1",
        fingerprint: r.fingerprint,
        firstSeenAt: r.firstSeenAt ?? updatedAt,
        lastSourceFile: "t.csv",
      })),
      batches: [],
    };
  }
  return JSON.stringify({ version: 1, updatedAt, byOwner });
}

describe("mergeBagValue — list bags keep both devices' new rows", () => {
  it("keeps cashflow items added on phone and PC", () => {
    const phone = cashflow("2026-08-17T08:00:00.000Z", [
      { id: "rent", label: "Rent" },
      { id: "train", label: "Train" },
    ]);
    const pc = cashflow("2026-08-17T09:00:00.000Z", [
      { id: "rent", label: "Rent" },
      { id: "childcare", label: "Childcare" },
    ]);
    const merged = JSON.parse(
      mergeBagValue("wealth-os-cashflow-v1", pc, phone),
    ) as { items: { id: string }[]; cashBalance: number };
    expect(merged.items.map((i) => i.id).sort()).toEqual([
      "childcare",
      "rent",
      "train",
    ]);
  });

  it("keeps superseded plan months from either device", () => {
    const phone = cashflow("2026-08-17T08:00:00.000Z", [
      { id: "holiday", label: "Holiday", supersededMonths: ["2026-12"] },
    ] as { id: string; label: string }[]);
    const pc = cashflow("2026-08-17T09:00:00.000Z", [
      { id: "holiday", label: "Holiday" },
    ]);
    const merged = JSON.parse(
      mergeBagValue("wealth-os-cashflow-v1", pc, phone),
    ) as { items: { id: string; supersededMonths?: string[] }[] };
    const holiday = merged.items.find((i) => i.id === "holiday");
    expect(holiday?.supersededMonths).toEqual(["2026-12"]);
  });

  it("takes scalar fields from the newer bag", () => {
    const older = cashflow(
      "2026-08-17T08:00:00.000Z",
      [{ id: "rent", label: "Rent" }],
      { cashBalance: 100 },
    );
    const newer = cashflow(
      "2026-08-17T09:00:00.000Z",
      [{ id: "rent", label: "Rent" }],
      { cashBalance: 250 },
    );
    const merged = JSON.parse(
      mergeBagValue("wealth-os-cashflow-v1", newer, older),
    ) as { cashBalance: number };
    expect(merged.cashBalance).toBe(250);
  });

  it("takes the dated cash figure from the newer bag", () => {
    const older = cashflow(
      "2026-09-15T08:00:00.000Z",
      [{ id: "rent", label: "Rent" }],
      { cashBalance: 100, cashBalanceAsOf: "2026-08-01" },
    );
    const newer = cashflow(
      "2026-09-16T09:00:00.000Z",
      [{ id: "rent", label: "Rent" }],
      { cashBalance: 250, cashBalanceAsOf: "2026-09-16" },
    );
    const merged = JSON.parse(
      mergeBagValue("wealth-os-cashflow-v1", newer, older),
    ) as { cashBalance: number; cashBalanceAsOf?: string };
    expect(merged.cashBalance).toBe(250);
    expect(merged.cashBalanceAsOf).toBe("2026-09-16");
  });

  it("honours an explicit delete so removed rows stay gone", () => {
    const phone = cashflow("2026-08-17T08:00:00.000Z", [
      { id: "rent", label: "Rent" },
      { id: "train", label: "Train" },
    ]);
    const pc = cashflow(
      "2026-08-17T09:00:00.000Z",
      [{ id: "rent", label: "Rent" }],
      { deletedIds: { train: "2026-08-17T09:00:00.000Z" } },
    );
    const merged = JSON.parse(
      mergeBagValue("wealth-os-cashflow-v1", pc, phone),
    ) as { items: { id: string }[] };
    expect(merged.items.map((i) => i.id)).toEqual(["rent"]);
  });

  it("does not treat a later save as a delete of an unseen phone row", () => {
    const phone = cryptoBag("2026-08-17T08:00:00.000Z", [
      { id: "btc", ticker: "BTC" },
      { id: "eth", ticker: "ETH" },
    ]);
    const pc = cryptoBag("2026-08-17T10:00:00.000Z", [
      { id: "btc", ticker: "BTC" },
    ]);
    const merged = JSON.parse(
      mergeBagValue("wealth-os-crypto-v1", pc, phone),
    ) as { positions: { id: string }[] };
    expect(merged.positions.map((p) => p.id).sort()).toEqual(["btc", "eth"]);
  });

  it("unions valuation snapshot months by id", () => {
    const phone = JSON.stringify({
      version: 1,
      updatedAt: "2026-08-17T08:00:00.000Z",
      snapshots: [
        { id: "crypto:2026-07", domain: "crypto", month: "2026-07", valueGbp: 1, updatedAt: "2026-08-17T08:00:00.000Z" },
      ],
    });
    const pc = JSON.stringify({
      version: 1,
      updatedAt: "2026-08-17T10:00:00.000Z",
      snapshots: [
        { id: "crypto:2026-08", domain: "crypto", month: "2026-08", valueGbp: 2, updatedAt: "2026-08-17T10:00:00.000Z" },
      ],
    });
    const merged = JSON.parse(
      mergeBagValue("wealth-os-valuation-snapshots-v1", pc, phone),
    ) as { snapshots: { id: string }[] };
    expect(merged.snapshots.map((s) => s.id).sort()).toEqual([
      "crypto:2026-07",
      "crypto:2026-08",
    ]);
  });

  it("unions crypto weekly history by coin and keeps the fresher row for a shared coin", () => {
    const phone = JSON.stringify({
      version: 1,
      updatedAt: "2026-08-31T08:00:00.000Z",
      series: [
        { id: "BTC", asset: "BTC", weeks: ["2026-08-17"], gbp: [50000], updatedAt: "2026-08-31T08:00:00.000Z" },
        { id: "SOL", asset: "SOL", weeks: ["2026-08-17"], gbp: [120], updatedAt: "2026-08-31T08:00:00.000Z" },
      ],
    });
    const pc = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-01T10:00:00.000Z",
      series: [
        { id: "BTC", asset: "BTC", weeks: ["2026-08-17", "2026-08-24"], gbp: [50000, 51000], updatedAt: "2026-09-01T10:00:00.000Z" },
        { id: "ETH", asset: "ETH", weeks: ["2026-08-24"], gbp: [2500], updatedAt: "2026-09-01T10:00:00.000Z" },
      ],
    });
    const merged = JSON.parse(
      mergeBagValue("wealth-os-crypto-history-v1", pc, phone),
    ) as { series: { id: string; weeks: string[] }[] };
    expect(merged.series.map((s) => s.id)).toEqual(["BTC", "ETH", "SOL"]);
    expect(merged.series.find((s) => s.id === "BTC")?.weeks).toEqual([
      "2026-08-17",
      "2026-08-24",
    ]);
  });

  it("unions HL history rows from two devices", () => {
    const phone = historyBag("2026-08-17T08:00:00.000Z", {
      Alex: [{ fingerprint: "fp-spacex", description: "SpaceX" }],
    });
    const pc = historyBag("2026-08-17T11:00:00.000Z", {
      Alex: [{ fingerprint: "fp-vwrl", description: "VWRL" }],
    });
    const merged = JSON.parse(
      mergeBagValue("hl-transaction-history-v1", pc, phone),
    ) as {
      byOwner: { Alex: { transactions: { fingerprint: string }[] } };
    };
    const fps = merged.byOwner.Alex.transactions.map((t) => t.fingerprint).sort();
    expect(fps).toEqual(["fp-spacex", "fp-vwrl"]);
  });
});

describe("mergeSharedBags uses deep merge", () => {
  it("keeps both cashflow extras across keys", () => {
    const remote = {
      "wealth-os-cashflow-v1": cashflow("2026-08-17T09:00:00.000Z", [
        { id: "a", label: "A" },
      ]),
    };
    const local = {
      "wealth-os-cashflow-v1": cashflow("2026-08-17T08:00:00.000Z", [
        { id: "b", label: "B" },
      ]),
    };
    const merged = mergeSharedBags(remote, local);
    const items = (
      JSON.parse(merged["wealth-os-cashflow-v1"]!) as { items: { id: string }[] }
    ).items.map((i) => i.id);
    expect(items.sort()).toEqual(["a", "b"]);
  });
});

describe("market insights bag unions by id", () => {
  it("keeps thesis and watchlist rows from both devices", () => {
    const key = "wealth-os-market-insights-v1";
    const remote = JSON.stringify({
      version: 1,
      updatedAt: "2026-08-18T10:00:00.000Z",
      notes: [{ id: "TSLA", status: "intact", note: "r", updatedAt: "2026-08-18T10:00:00.000Z" }],
      watchlist: [],
      dismissals: [],
    });
    const local = JSON.stringify({
      version: 1,
      updatedAt: "2026-08-18T11:00:00.000Z",
      notes: [],
      watchlist: [
        {
          id: "wl-1",
          label: "Noted",
          symbol: "VWRL.L",
          notedAt: "2026-08-01",
          updatedAt: "2026-08-18T11:00:00.000Z",
        },
      ],
      dismissals: [],
    });
    const merged = JSON.parse(mergeBagValue(key, remote, local)) as {
      notes: { id: string }[];
      watchlist: { id: string }[];
    };
    expect(merged.notes.map((n) => n.id)).toEqual(["TSLA"]);
    expect(merged.watchlist.map((w) => w.id)).toEqual(["wl-1"]);
  });

  it("does not let a newer empty watchlist wipe remote watches", () => {
    const key = "wealth-os-market-insights-v1";
    const remote = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-07T10:00:00.000Z",
      notes: [],
      watchlist: [
        {
          id: "wl-scott",
          label: "Scott's",
          symbol: "SSD",
          notedAt: "2026-09-07",
          updatedAt: "2026-09-07T10:00:00.000Z",
        },
      ],
      dismissals: [],
    });
    const local = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-08T09:00:00.000Z",
      notes: [],
      watchlist: [],
      dismissals: [],
    });
    const merged = JSON.parse(mergeBagValue(key, remote, local)) as {
      watchlist: { id: string }[];
    };
    expect(merged.watchlist.map((w) => w.id)).toEqual(["wl-scott"]);
  });
});

describe("session alert dismissals bag unions by id", () => {
  it("keeps dismissals from both devices", () => {
    const key = "wealth-os-session-alert-dismissals-v1";
    const remote = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-07T10:00:00.000Z",
      rows: [{ id: "ready:SSD", dismissedAt: "2026-09-07T10:00:00.000Z" }],
    });
    const local = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-08T09:00:00.000Z",
      rows: [{ id: "earnings:TSLA:2026-09-08", dismissedAt: "2026-09-08T09:00:00.000Z" }],
    });
    const merged = JSON.parse(mergeBagValue(key, remote, local)) as {
      rows: { id: string }[];
    };
    expect(merged.rows.map((r) => r.id).sort()).toEqual([
      "earnings:TSLA:2026-09-08",
      "ready:SSD",
    ]);
  });
});

describe("clearances bag unions by id", () => {
  it("keeps clearance rows from both devices", () => {
    const key = "wealth-os-clearances-v1";
    const remote = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-03T10:00:00.000Z",
      rows: [
        {
          id: "c-remote",
          symbol: "TSLA",
          stockName: "Tesla",
          owner: "Alex",
          account: "ISA",
          intent: "sell",
          state: "requested",
          requestedAt: "2026-09-03T10:00:00.000Z",
          validityHours: 48,
          updatedAt: "2026-09-03T10:00:00.000Z",
        },
      ],
      deletedIds: [],
    });
    const local = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-03T11:00:00.000Z",
      rows: [
        {
          id: "c-local",
          symbol: "VWRL.L",
          stockName: "Vanguard FTSE All-World",
          owner: "Sam",
          account: "SIPP",
          intent: "buy",
          state: "granted",
          requestedAt: "2026-09-02T09:00:00.000Z",
          grantedAt: "2026-09-03T09:00:00.000Z",
          validityHours: 48,
          updatedAt: "2026-09-03T11:00:00.000Z",
        },
      ],
      deletedIds: [],
    });
    const merged = JSON.parse(mergeBagValue(key, remote, local)) as {
      rows: { id: string }[];
    };
    expect(merged.rows.map((r) => r.id).sort()).toEqual(["c-local", "c-remote"]);
  });
});

describe("decision journal bag unions by id", () => {
  it("keeps journal rows from both devices", () => {
    const key = "wealth-os-decision-journal-v1";
    const remote = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-03T10:00:00.000Z",
      rows: [
        {
          id: "j-remote",
          symbol: "TSLA",
          owner: "Alex",
          account: "ISA",
          action: "swing-sell",
          sizeNote: "25%",
          thesis: "overbought",
          invalidation: "breaks support",
          horizon: "weeks",
          expectedOutcome: "more shares",
          outcome: "pending",
          createdAt: "2026-09-03T10:00:00.000Z",
          updatedAt: "2026-09-03T10:00:00.000Z",
        },
      ],
      deletedIds: [],
    });
    const local = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-03T11:00:00.000Z",
      rows: [
        {
          id: "j-local",
          symbol: "VWRL.L",
          owner: "Sam",
          account: "SIPP",
          action: "buy",
          sizeNote: "£1k",
          thesis: "deploy",
          invalidation: "n/a",
          horizon: "years",
          expectedOutcome: "hold",
          outcome: "pending",
          createdAt: "2026-09-03T11:00:00.000Z",
          updatedAt: "2026-09-03T11:00:00.000Z",
        },
      ],
      deletedIds: [],
    });
    const merged = JSON.parse(mergeBagValue(key, remote, local)) as {
      rows: { id: string }[];
    };
    expect(merged.rows.map((r) => r.id).sort()).toEqual(["j-local", "j-remote"]);
  });
});

describe("solar ROI bag merges months by calendar key", () => {
  it("keeps a newer typed net over an older remote breakdown", () => {
    const key = "wealth-os-solar-roi-v1";
    const config = { capexGbp: 1, installDate: "2026-04-01" };
    const remote = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-12T10:00:00.000Z",
      config,
      seededFromHa: true,
      months: [
        {
          month: "2026-08",
          importGbp: 4,
          gasGbp: 5,
          exportGbp: 1,
          updatedAt: "2026-09-01T00:00:00.000Z",
        },
      ],
    });
    const local = JSON.stringify({
      version: 1,
      updatedAt: "2026-09-12T10:00:05.000Z",
      config,
      seededFromHa: true,
      months: [
        {
          month: "2026-08",
          actualNetGbp: 20,
          updatedAt: "2026-09-12T10:00:05.000Z",
        },
      ],
    });
    const merged = JSON.parse(mergeBagValue(key, remote, local)) as {
      months: { month: string; actualNetGbp?: number; importGbp?: number }[];
    };
    expect(merged.months).toHaveLength(1);
    expect(merged.months[0]?.actualNetGbp).toBe(20);
    expect(merged.months[0]?.importGbp).toBeUndefined();
  });
});
