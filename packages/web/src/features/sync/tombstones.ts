type TombstoneMap = Record<string, string>;

export type BagEdit = {
  removedIds?: string[];
  restoredIds?: string[];
};

function readTombstones(raw: string | null | undefined): TombstoneMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as { deletedIds?: unknown };
    if (!parsed?.deletedIds || typeof parsed.deletedIds !== "object") return {};
    const out: TombstoneMap = {};
    for (const [id, ts] of Object.entries(
      parsed.deletedIds as Record<string, unknown>,
    )) {
      if (typeof ts === "string" && ts) out[id] = ts;
    }
    return out;
  } catch {
    return {};
  }
}

export function nextTombstones(
  prevRaw: string | null | undefined,
  edit?: BagEdit,
  now = new Date().toISOString(),
): TombstoneMap {
  const next = readTombstones(prevRaw);
  for (const id of edit?.removedIds ?? []) {
    if (id) next[id] = now;
  }
  for (const id of edit?.restoredIds ?? []) {
    delete next[id];
  }
  return next;
}
