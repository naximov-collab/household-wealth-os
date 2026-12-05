/** Inline nav badge beside a label. */
export function NavCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto inline-flex min-w-[1.125rem] items-center justify-center rounded-full bg-[var(--color-warn-soft)] px-1 text-[10px] font-semibold tabular text-[var(--color-warn)]">
      {count > 99 ? "99+" : count}
    </span>
  );
}
