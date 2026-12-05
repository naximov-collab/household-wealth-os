type JsonObj = Record<string, unknown>;

/** `updatedAt` (or the older `importedAt`) of an already-parsed bag, as epoch ms. */
function objStamp(obj: JsonObj): number {
  const stamp = obj.updatedAt || obj.importedAt;
  const t = typeof stamp === "string" ? Date.parse(stamp) : Number.NaN;
  return Number.isFinite(t) ? t : 0;
}

function stampOf(raw: string | null | undefined): number {
  if (!raw) return 0;
  try {
    return objStamp(JSON.parse(raw) as JsonObj);
  } catch {
    return 0;
  }
}

/**
 * Which side wins when neither is newer. Both devices must pick the same one:
 * "this device wins a tie" made two devices with equal clocks but different
 * contents (each refreshing prices, say) each think they had unsent changes,
 * so they re-uploaded in turn for as long as both were open. With no clock at
 * all (0), local still wins so an edit to an unstamped value is never lost.
 */
function localWinsTie(stamp: number, localText: string, remoteText: string): boolean {
  if (stamp === 0) return true;
  return localText >= remoteText;
}

/** Newer clock wins; on a tie, the same side on every device. */
function localIsNewer(lt: number, rt: number, localText: () => string, remoteText: () => string): boolean {
  if (lt !== rt) return lt > rt;
  return localWinsTie(lt, localText(), remoteText());
}

type ListBagSpec = {
  arrays: { field: string; id: string }[];
  /** Copied from the newer bag after lists are unioned. */
  scalars?: string[];
};

const LIST_BAGS: Record<string, ListBagSpec> = {
  "wealth-os-cashflow-v1": {
    arrays: [{ field: "items", id: "id" }],
    scalars: ["cashBalance", "cashBalanceAsOf", "emergencyMonthsTarget"],
  },
  "wealth-os-crypto-v1": {
    arrays: [{ field: "positions", id: "id" }],
  },
  // One row per coin; both devices fetch the same Yahoo weeks, newer row wins.
  "wealth-os-crypto-history-v1": {
    arrays: [{ field: "series", id: "id" }],
  },
  "wealth-os-property-v1": {
    arrays: [{ field: "properties", id: "id" }],
  },
  "wealth-os-liabilities-v1": {
    arrays: [{ field: "liabilities", id: "id" }],
  },
  "wealth-os-equity-v1": {
    arrays: [{ field: "grants", id: "id" }],
  },
  "wealth-os-private-v1": {
    arrays: [{ field: "holdings", id: "id" }],
  },
  "wealth-os-banking-v1": {
    arrays: [
      { field: "accounts", id: "id" },
      { field: "transactions", id: "id" },
    ],
  },
  "wealth-os-categories-v1": {
    arrays: [
      { field: "custom", id: "id" },
      { field: "learned", id: "id" },
    ],
    scalars: ["builtinKeywordOverrides"],
  },
  "wealth-os-holding-overrides-v1": {
    arrays: [{ field: "overrides", id: "key" }],
  },
  "wealth-os-market-insights-v1": {
    arrays: [
      { field: "notes", id: "id" },
      { field: "watchlist", id: "id" },
      { field: "dismissals", id: "id" },
    ],
  },
  "wealth-os-clearances-v1": {
    arrays: [{ field: "rows", id: "id" }],
  },
  "wealth-os-decision-journal-v1": {
    arrays: [{ field: "rows", id: "id" }],
  },
  "wealth-os-session-alert-dismissals-v1": {
    arrays: [{ field: "rows", id: "id" }],
  },
  "wealth-os-solar-roi-v1": {
    arrays: [{ field: "months", id: "month" }],
    scalars: ["config", "seededFromHa"],
  },
  "wealth-os-valuation-snapshots-v1": {
    arrays: [{ field: "snapshots", id: "id" }],
  },
  "wealth-os-tax-tracker-v1": {
    arrays: [{ field: "entries", id: "id" }],
    scalars: ["settings"],
  },
};

function parseObj(raw: string): JsonObj | null {
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as JsonObj;
  } catch {
    return null;
  }
}

function asObj(value: unknown): JsonObj {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as JsonObj;
}

function asArr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asStampMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [id, ts] of Object.entries(value as Record<string, unknown>)) {
    if (typeof ts === "string" && ts) out[id] = ts;
  }
  return out;
}

function mergeDeletedIds(a: unknown, b: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const src of [asStampMap(a), asStampMap(b)]) {
    for (const [id, ts] of Object.entries(src)) {
      const prev = out[id];
      if (!prev || Date.parse(ts) >= Date.parse(prev)) out[id] = ts;
    }
  }
  return out;
}

function rowStamp(row: JsonObj): number {
  const raw = row.updatedAt;
  if (typeof raw !== "string") return 0;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : 0;
}

function mergeArrayById(
  remote: unknown,
  local: unknown,
  idField: string,
  deleted: Record<string, string>,
  /** Whose rows win when a row's own clock ties: the newer bag's (an edit stamps the bag). */
  localBagWins = true,
): JsonObj[] {
  const map = new Map<string, JsonObj>();
  const remoteIds = new Set<string>();
  for (const row of asArr(remote)) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const rec = row as JsonObj;
    const id = String(rec[idField] ?? "");
    if (!id) continue;
    const prev = map.get(id);
    if (!prev || rowStamp(rec) >= rowStamp(prev)) map.set(id, rec);
    remoteIds.add(id);
  }
  for (const row of asArr(local)) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const rec = row as JsonObj;
    const id = String(rec[idField] ?? "");
    if (!id) continue;
    const prev = map.get(id);
    if (!prev) {
      map.set(id, rec);
      continue;
    }
    const ls = rowStamp(rec);
    const rs = rowStamp(prev);
    if (ls > rs || (ls === rs && remoteIds.has(id) ? localBagWins : ls >= rs)) map.set(id, rec);
  }
  const out: JsonObj[] = [];
  for (const [id, row] of map) {
    const del = deleted[id];
    if (del) {
      const delTs = Date.parse(del);
      const itemTs = rowStamp(row);
      if (Number.isFinite(delTs) && (!itemTs || delTs >= itemTs)) continue;
    }
    out.push(row);
  }
  out.sort((a, b) => String(a[idField]).localeCompare(String(b[idField])));
  return out;
}

function monthList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m));
}

function unionSupersededMonths(
  remote: unknown,
  local: unknown,
  merged: unknown,
): JsonObj[] {
  const byId = new Map<string, string[]>();
  for (const src of [remote, local, merged]) {
    for (const row of asArr(src)) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const rec = row as JsonObj;
      const id = String(rec.id ?? "");
      if (!id) continue;
      byId.set(id, [
        ...new Set([... (byId.get(id) ?? []), ...monthList(rec.supersededMonths)]),
      ].sort());
    }
  }
  return asArr(merged).map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return row as JsonObj;
    const rec = row as JsonObj;
    const months = byId.get(String(rec.id ?? ""));
    if (!months?.length) return rec;
    return { ...rec, supersededMonths: months };
  });
}

function mergeListBag(
  spec: ListBagSpec,
  remote: JsonObj,
  local: JsonObj,
): JsonObj {
  const rt = objStamp(remote);
  const lt = objStamp(local);
  const localWins = localIsNewer(lt, rt, () => JSON.stringify(local), () => JSON.stringify(remote));
  const newer = localWins ? local : remote;
  const older = newer === local ? remote : local;
  const deleted = mergeDeletedIds(remote.deletedIds, local.deletedIds);
  const out: JsonObj = { ...older, ...newer, version: 1 };
  for (const { field, id } of spec.arrays) {
    out[field] = mergeArrayById(remote[field], local[field], id, deleted, localWins);
  }
  if (spec === LIST_BAGS["wealth-os-cashflow-v1"]) {
    out.items = unionSupersededMonths(
      remote.items,
      local.items,
      out.items,
    );
  }
  if (spec.scalars) {
    for (const field of spec.scalars) {
      if (field in newer) out[field] = newer[field];
    }
  }
  out.deletedIds = deleted;
  out.updatedAt =
    typeof newer.updatedAt === "string"
      ? newer.updatedAt
      : typeof older.updatedAt === "string"
        ? older.updatedAt
        : new Date().toISOString();
  return out;
}

function mergeSankeyView(remote: JsonObj, local: JsonObj): JsonObj {
  const rt = rowStamp(remote);
  const lt = rowStamp(local);
  const newer = lt >= rt ? local : remote;
  const older = newer === local ? remote : local;
  const deleted = mergeDeletedIds(remote.deletedIds, local.deletedIds);
  return {
    ...older,
    ...newer,
    id: newer.id ?? older.id,
    name: typeof newer.name === "string" ? newer.name : older.name,
    lines: mergeArrayById(remote.lines, local.lines, "id", deleted),
    deletedIds: deleted,
    updatedAt:
      typeof newer.updatedAt === "string"
        ? newer.updatedAt
        : typeof older.updatedAt === "string"
          ? older.updatedAt
          : new Date().toISOString(),
  };
}

function legacySankeyToViews(obj: JsonObj): JsonObj {
  const lines = asArr(obj.lines);
  return {
    version: 1,
    schema: 3,
    updatedAt:
      typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    views: [
      {
        id: "view-household",
        name: "Household",
        updatedAt:
          typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
        lines,
        deletedIds: obj.deletedIds,
      },
    ],
  };
}

function normalizeSankeyStore(obj: JsonObj): JsonObj {
  if (Array.isArray(obj.views)) return obj;
  if (Array.isArray(obj.lines)) return legacySankeyToViews(obj);
  return obj;
}

function mergeSankeyStore(remote: JsonObj, local: JsonObj): JsonObj {
  const remoteNorm = normalizeSankeyStore(remote);
  const localNorm = normalizeSankeyStore(local);
  const viewMap = new Map<string, JsonObj>();
  const allIds = new Set<string>();
  for (const row of [...asArr(remoteNorm.views), ...asArr(localNorm.views)]) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const id = String((row as JsonObj).id ?? "");
    if (id) allIds.add(id);
  }
  for (const id of allIds) {
    const remoteView = asArr(remoteNorm.views).find(
      (v) => v && typeof v === "object" && String((v as JsonObj).id) === id,
    ) as JsonObj | undefined;
    const localView = asArr(localNorm.views).find(
      (v) => v && typeof v === "object" && String((v as JsonObj).id) === id,
    ) as JsonObj | undefined;
    if (remoteView && localView) viewMap.set(id, mergeSankeyView(remoteView, localView));
    else if (remoteView) viewMap.set(id, remoteView);
    else if (localView) viewMap.set(id, localView);
  }
  const rt = objStamp(remoteNorm);
  const lt = objStamp(localNorm);
  const newer = lt >= rt ? localNorm : remoteNorm;
  const views = [...viewMap.values()].sort((a, b) =>
    String(a.id).localeCompare(String(b.id)),
  );
  return {
    version: 1,
    schema: 3,
    updatedAt:
      typeof newer.updatedAt === "string"
        ? newer.updatedAt
        : new Date().toISOString(),
    views,
  };
}

function mergeHistoryBag(remote: JsonObj, local: JsonObj): JsonObj {
  const remoteOwners = asObj(remote.byOwner);
  const localOwners = asObj(local.byOwner);
  const names = new Set([
    ...Object.keys(remoteOwners),
    ...Object.keys(localOwners),
  ]);
  const byOwner: JsonObj = {};
  for (const owner of names) {
    const a = asObj(remoteOwners[owner]);
    const b = asObj(localOwners[owner]);
    const txMap = new Map<string, JsonObj>();
    for (const row of [...asArr(a.transactions), ...asArr(b.transactions)]) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const rec = row as JsonObj;
      const fp = String(rec.fingerprint ?? "");
      if (!fp || txMap.has(fp)) continue;
      txMap.set(fp, rec);
    }
    const batchMap = new Map<string, JsonObj>();
    for (const row of [...asArr(a.batches), ...asArr(b.batches)]) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const rec = row as JsonObj;
      const key = `${rec.fileHash ?? ""}|${rec.importedAt ?? ""}|${rec.sourceFileName ?? ""}`;
      if (!batchMap.has(key)) batchMap.set(key, rec);
    }
    const aTs = Date.parse(String(a.updatedAt ?? "")) || 0;
    const bTs = Date.parse(String(b.updatedAt ?? "")) || 0;
    const newerOwner = bTs >= aTs ? b : a;
    byOwner[owner] = {
      ...newerOwner,
      owner,
      updatedAt:
        bTs >= aTs
          ? (b.updatedAt ?? a.updatedAt)
          : (a.updatedAt ?? b.updatedAt),
      transactions: [...txMap.values()],
      batches: [...batchMap.values()].slice(-50),
    };
  }
  const rt = objStamp(remote);
  const lt = objStamp(local);
  const newer = lt >= rt ? local : remote;
  return {
    version: 1,
    updatedAt: newer.updatedAt ?? new Date().toISOString(),
    byOwner,
  };
}

/** Deep-merge one Live bag. Lists union by id; deletes only via deletedIds. */
export function mergeBagValue(
  key: string,
  remote: string,
  local: string | null | undefined,
): string {
  if (!local) return remote;
  if (local === remote) return local;
  const remoteObj = parseObj(remote);
  const localObj = parseObj(local);
  if (!remoteObj || !localObj) {
    return localIsNewer(stampOf(local), stampOf(remote), () => local, () => remote) ? local : remote;
  }
  if (key === "hl-transaction-history-v1") {
    return JSON.stringify(mergeHistoryBag(remoteObj, localObj));
  }
  if (key === "wealth-os-sankey-v1") {
    return JSON.stringify(mergeSankeyStore(remoteObj, localObj));
  }
  const spec = LIST_BAGS[key];
  if (spec) return JSON.stringify(mergeListBag(spec, remoteObj, localObj));
  const lt = objStamp(localObj);
  const rt = objStamp(remoteObj);
  if (lt === rt && key === "hl-portfolio-snapshot-v2") {
    // A price refresh keeps the book's clock, so ties are common here: the
    // later price time wins, so a refresh is never undone by an older copy.
    const lp = Date.parse(String(localObj.pricesAsOf ?? "")) || 0;
    const rp = Date.parse(String(remoteObj.pricesAsOf ?? "")) || 0;
    if (lp !== rp) return lp > rp ? local : remote;
  }
  return localIsNewer(lt, rt, () => local, () => remote) ? local : remote;
}
