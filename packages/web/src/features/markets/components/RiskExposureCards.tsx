import type { IssuerExposure } from "@/features/markets/lib/tradeRecord";
import { Card, CardHeader, Chip } from "@/shared/ui";
import { gbp, ratioPct } from "@/shared/format";

/** Employer concentration + effective-bets cards for Risk. */
export function RiskExposureCards({
  exposure,
  effectiveBets,
}: {
  exposure: IssuerExposure;
  effectiveBets: number | null;
}) {
  const hot =
    exposure.pctOfLiquid != null && exposure.pctOfLiquid >= 0.15;
  return (
    <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Employer concentration"
          meta="NatWest listed shares + ShareSave as one issuer"
        />
        {exposure.total <= 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            No Employer shares or ShareSave value on the books yet.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Chip tone={hot ? "warn" : "neutral"}>
                {exposure.pctOfLiquid != null
                  ? ratioPct(exposure.pctOfLiquid * 100, 0)
                  : "—"}{" "}
                of liquid NW
              </Chip>
              <Chip tone="neutral">{gbp(exposure.total, 0)} total</Chip>
            </div>
            <p className="text-xs text-[var(--color-muted)]">
              Markets {gbp(exposure.marketsValue, 0)} · ShareSave{" "}
              {gbp(exposure.equitySchemeValue, 0)}. Salary is not included —
              treat this as shares only.
            </p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Effective bets"
          meta="How many independent names the book behaves like"
        />
        {effectiveBets == null ? (
          <p className="text-sm text-[var(--color-muted)]">
            Open holdings needed to estimate diversification.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-2xl font-semibold tabular">
              {effectiveBets.toFixed(1)}
            </p>
            <p className="text-xs text-[var(--color-muted)]">
              A concentrated book scores near 1–2; a balanced tracker-like book
              scores higher. Clusters show once last night’s prices cover the
              book.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
