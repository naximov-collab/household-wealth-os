import type { OwnerTag } from "@/features/markets/lib/portfolioTypes";
import { cn } from "@/shared/format";

export function OwnerChip({
  owner,
  className,
}: {
  owner: OwnerTag;
  className?: string;
}) {
  const tone =
    owner === "Alex"
      ? "bg-[var(--color-info-soft)] text-[var(--color-info)] ring-[var(--color-info)]/20"
      : "bg-[var(--color-tint-2)] text-[var(--color-tint-2-ink)] ring-[var(--color-tint-2-ink)]/20";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        tone,
        className,
      )}
    >
      {owner}
    </span>
  );
}

export function AccountChip({
  account,
  className,
}: {
  account: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-ink-secondary)]",
        className,
      )}
    >
      {account}
    </span>
  );
}
