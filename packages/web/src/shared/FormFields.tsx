import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/shared/format";

/**
 * Label + control wrapper. Wrapping the control in <label> gives an implicit
 * accessible name without wiring ids. `hint` explains the field; `error`
 * announces a validation problem (rendered with role="alert").
 */
export function Field({
  label,
  children,
  className,
  hint,
  error,
  required,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
}) {
  return (
    <label className={cn("block min-w-0 max-w-full text-sm", className)}>
      <span className="mb-1 flex items-baseline gap-1 text-xs font-medium text-[var(--color-muted)]">
        {label}
        {required ? (
          <span aria-hidden className="text-[var(--color-negative)]">
            *
          </span>
        ) : null}
      </span>
      {children}
      {error ? (
        <span
          role="alert"
          className="mt-1 block text-xs font-medium text-[var(--color-negative)]"
        >
          {error}
        </span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-[var(--color-muted)]">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

/**
 * 16px text on inputs avoids iOS Safari zoom-on-focus.
 * min-h keeps a comfortable touch target.
 * min-w-0 / max-w-full: iOS date/month controls have a large intrinsic
 * width and will blow out a 1-col grid (implicit `auto` track) on phones.
 *
 * 14px / 40px everywhere (phones included) so fields match body text.
 * iOS would normally zoom into a <16px input on focus; the viewport meta
 * in index.html carries `maximum-scale=1`, which suppresses that zoom
 * while pinch-zoom keeps working on iOS 10+.
 */
export const inputClass =
  "w-full min-w-0 max-w-full min-h-10 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none transition-shadow placeholder:text-[var(--color-muted)]/70 focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-[var(--color-negative)] aria-invalid:focus:ring-[var(--color-negative)]/20";

export const selectClass = inputClass;

export const textareaClass = cn(inputClass, "min-h-[5.5rem] resize-y");

/** Compact checkbox/radio sizing with a comfortable hit area. */
export const checkboxClass =
  "h-5 w-5 shrink-0 rounded border-[var(--color-line-strong)] text-[var(--color-accent)] accent-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/30";

/**
 * Money / numeric inputs: decimal keypad on phones and no scroll-wheel
 * surprises. Spread onto <input> after your own props.
 */
export const moneyInputProps: Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "inputMode" | "step" | "autoComplete"
> = {
  type: "number",
  inputMode: "decimal",
  step: "any",
  autoComplete: "off",
};

export const integerInputProps: Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "inputMode" | "step" | "autoComplete"
> = {
  type: "number",
  inputMode: "numeric",
  step: "1",
  autoComplete: "off",
};

/** Responsive form grid: 1 col on phones, 2 on ≥sm; pass `cols` for 3/4. */
export function FormGrid({
  children,
  className,
  cols = 2,
}: {
  children: ReactNode;
  className?: string;
  cols?: 2 | 3 | 4;
}) {
  const colClass =
    cols === 4
      ? "sm:grid-cols-2 lg:grid-cols-4"
      : cols === 3
        ? "sm:grid-cols-2 lg:grid-cols-3"
        : "sm:grid-cols-2";
  return (
    <div className={cn("grid gap-3", colClass, className)}>{children}</div>
  );
}

/**
 * Form footer: actions right-aligned on desktop, full-width stacked on
 * phones. `sticky` pins it above the keyboard/safe-area inside long modals.
 */
export function FormActions({
  children,
  className,
  sticky,
  note,
}: {
  children: ReactNode;
  className?: string;
  sticky?: boolean;
  note?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end",
        sticky &&
          "sticky bottom-0 -mx-3.5 -mb-3 border-t border-[var(--color-line)] bg-[var(--color-surface)]/95 px-3.5 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:mb-0 sm:border-0 sm:bg-transparent sm:p-0",
        className,
      )}
    >
      {note ? (
        <p className="text-xs text-[var(--color-muted)] sm:mr-auto">{note}</p>
      ) : null}
      {children}
    </div>
  );
}
