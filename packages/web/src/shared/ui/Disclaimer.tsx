import { cn } from "@/shared/format";
import { Chip } from "@/shared/ui/Chip";

export const DISCLAIMER_TEXT = "Educational, not advice.";

/**
 * The one wording for "this is a model, not regulated advice".
 * `chip` sits in a PageHeader meta row; `note` closes a card or page.
 */
export function Disclaimer({
  variant = "note",
  detail,
  className,
}: {
  variant?: "chip" | "note";
  /** Optional page-specific tail, e.g. "Tax on exercise depends on the scheme." */
  detail?: string;
  className?: string;
}) {
  if (variant === "chip") {
    return <Chip tone="neutral">{DISCLAIMER_TEXT.replace(/\.$/, "")}</Chip>;
  }
  return (
    <p className={cn("text-xs leading-relaxed text-[var(--color-muted)]", className)}>
      {DISCLAIMER_TEXT}
      {detail ? ` ${detail}` : null}
    </p>
  );
}
