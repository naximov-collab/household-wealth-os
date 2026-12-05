import { useMemo, useState } from "react";

export type SortDir = "asc" | "desc";

export function useSortable<T>(
  rows: T[],
  defaultKey: keyof T | string,
  defaultDir: SortDir = "desc",
) {
  const [sortKey, setSortKey] = useState<string>(String(defaultKey));
  const [sortDir, setSortDir] = useState<SortDir>(defaultDir);

  function toggle(key: string) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = getVal(a, sortKey);
      const bv = getVal(b, sortKey);
      const cmp = compare(av, bv);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  return { sorted, sortKey, sortDir, toggle };
}

function getVal(row: unknown, key: string): unknown {
  if (row == null || typeof row !== "object") return null;
  const parts = key.split(".");
  let cur: unknown = row;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return null;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function compare(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  return String(a).localeCompare(String(b), "en-GB", { numeric: true });
}

export function sortIndicator(
  activeKey: string,
  colKey: string,
  dir: SortDir,
): string {
  if (activeKey !== colKey) return "↕";
  return dir === "asc" ? "↑" : "↓";
}
