import { sortIndicator, type SortDir } from "@/shared/useSortable";
import { cn } from "@/shared/format";

/**
 * Sortable column header. The <th> carries aria-sort for screen readers and
 * the click target is a real button so keyboard users can sort too.
 */
export function SortTh({
  label,
  colKey,
  sortKey,
  sortDir,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  colKey: string;
  sortKey: string;
  sortDir: SortDir;
  onSort: (key: string) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = sortKey === colKey;
  const ariaSort = !active
    ? "none"
    : sortDir === "asc"
      ? "ascending"
      : "descending";
  return (
    <th
      aria-sort={ariaSort}
      className={cn(
        "px-1.5 py-1.5 font-medium sm:px-2 lg:px-3",
        align === "right" ? "text-right" : "text-left",
        active ? "text-[var(--color-ink)]" : "text-[var(--color-muted)]",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSort(colKey)}
        title={`Sort by ${label}`}
        className={cn(
          "inline-flex min-h-8 max-w-full items-center gap-0.5 rounded-[var(--radius-sm)] font-medium transition-colors hover:text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35",
          align === "right" && "justify-end",
        )}
      >
        <span className="truncate">{label}</span>
        <span className="shrink-0 text-[10px] opacity-70" aria-hidden>
          {sortIndicator(sortKey, colKey, sortDir)}
        </span>
      </button>
    </th>
  );
}
