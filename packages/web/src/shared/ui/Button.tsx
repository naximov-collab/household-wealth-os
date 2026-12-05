import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/shared/format";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--color-ink)] text-[var(--color-on-strong)] shadow-[var(--shadow-sm)] hover:bg-[var(--color-ink-secondary)] active:bg-[var(--color-ink)] disabled:bg-[var(--color-surface-muted)] disabled:text-[var(--color-muted)] disabled:shadow-none",
  secondary:
    "border border-[var(--color-line-strong)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-[var(--shadow-sm)] hover:bg-[var(--color-surface-muted)] active:bg-[var(--color-line)]",
  ghost:
    "bg-transparent text-[var(--color-ink-secondary)] hover:bg-black/[0.04] hover:text-[var(--color-ink)]",
  danger:
    "bg-[var(--color-negative)] text-[var(--color-on-strong)] shadow-[var(--shadow-sm)] hover:brightness-95 active:brightness-90",
};

/**
 * `sm` keeps a 44px hit area on touch screens (DESIGN.md) and compacts to
 * 36px once a pointer is present (md and up).
 */
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-11 md:min-h-9 rounded-[var(--radius-md)] px-3 text-xs font-medium",
  md: "min-h-11 rounded-[var(--radius-md)] px-4 text-sm font-medium",
  lg: "min-h-12 rounded-[var(--radius-md)] px-5 text-sm font-semibold",
};

export function Button({
  children,
  className,
  variant = "primary",
  size = "md",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/35 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
