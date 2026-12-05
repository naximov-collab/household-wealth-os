/**
 * Simpler layout: one headline value with a plain-words line under it
 * ("Up £1,200 (+4.0%) on what you paid"). Used by Crypto and Net worth.
 */

import type { ReactNode } from "react";
import { Card, Chip, Money } from "@/shared/ui";
import { gbp, pct } from "@/shared/format";

export function PlainValueHero({
  label,
  value,
  cost,
  children,
}: {
  label: string;
  value: number;
  /** When given, adds "Up/Down £x (y%) on what you paid". */
  cost?: number;
  /** Extra chips. */
  children?: ReactNode;
}) {
  const gain = cost != null ? value - cost : null;
  return (
    <Card className="mb-[var(--space-section)]">
      <p className="text-[13px] font-medium text-[var(--color-muted)]">{label}</p>
      <div className="mt-1.5">
        <Money value={value} size="hero" />
      </div>
      {gain != null || children ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {gain != null && cost ? (
            <Chip tone={gain >= 0 ? "positive" : "negative"}>
              {gain >= 0 ? "Up" : "Down"} {gbp(Math.abs(gain), 0)} ({pct((gain / cost) * 100)}) on what
              you paid
            </Chip>
          ) : null}
          {children}
        </div>
      ) : null}
    </Card>
  );
}
