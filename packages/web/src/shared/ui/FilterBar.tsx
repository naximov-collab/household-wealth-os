import { Children, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/shared/format";

/**
 * Row of filter pills. On a phone a short row (≤ 4 pills, or `segmented`)
 * becomes a full-width segmented control so the options spread across the
 * screen instead of bunching on the left; longer rows keep scrolling.
 */
export function FilterBar({
  children,
  className,
  segmented,
}: {
  children: ReactNode;
  className?: string;
  segmented?: boolean;
}) {
  const count = Children.toArray(children).length;
  const seg = segmented ?? (count > 0 && count <= 4);
  return (
    <div
      className={cn(
        "flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        seg && "ui-seg w-full sm:w-auto",
        className,
      )}
      role="toolbar"
    >
      {children}
    </div>
  );
}

export function FilterPill({
  active,
  children,
  onClick,
  className,
  ...rest
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
} & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "onClick" | "className" | "children"
>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-sm font-medium transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35 focus-visible:ring-offset-2 md:min-h-9",
        active
          ? "bg-[var(--color-ink)] text-[var(--color-on-strong)] shadow-[var(--shadow-sm)]"
          : "border border-[var(--color-line-strong)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]",
        className,
      )}
      aria-pressed={active}
      {...rest}
    >
      {children}
    </button>
  );
}
