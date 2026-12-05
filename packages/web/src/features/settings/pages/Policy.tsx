import { SectionTabs } from "@/shell/SectionTabs";
import { useEffect, useState } from "react";
import {
  DEFAULT_INVESTMENT_POLICY,
  type InvestmentPolicy,
  normalizeInvestmentPolicy,
} from "@investment-tracker/core";
import { Card, PageHeader } from "@/shared/ui";
import { onBagsChange } from "@/features/sync/bagStore";
import {
  loadMarketPolicy,
  saveMarketPolicy,
} from "@/features/markets/lib/policyStore";
import { PolicyBacktestCard } from "@/features/settings/components/PolicyBacktestCard";
import { DecisionPolicyCard } from "@/features/settings/components/DecisionPolicyCard";

/**
 * Household investment policy — 30-day purchase clock, monthly deploy,
 * ISA front-load, optional clearance-note window.
 */
export function PolicyPage() {
  const [policy, setPolicy] = useState<InvestmentPolicy>(() => loadMarketPolicy());
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    return onBagsChange(["wealth-os-market-policy-v1"], () => {
      setPolicy(loadMarketPolicy());
    });
  }, []);

  function patch(partial: Partial<InvestmentPolicy>) {
    const next =
      normalizeInvestmentPolicy({
        ...policy,
        ...partial,
        updatedAt: new Date().toISOString(),
      }) ?? policy;
    setPolicy(next);
    saveMarketPolicy(next);
    setSavedAt(Date.now());
  }

  const clockDays = policy.minHoldDays > 0 ? policy.minHoldDays : 30;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Strategy"
      />
      <SectionTabs section="research" />

      <Card className="max-w-xl space-y-5 p-4">
        <div>
          <div className="text-sm font-semibold text-[var(--color-ink)]">
            30-day clock on each purchase
          </div>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Days until that lot is past the window. A clock, not a sell lock
            and not a reminder to ask work.
          </p>
          <label className="mt-3 block text-xs text-[var(--color-muted)]">
            Days
            <input
              type="number"
              min={1}
              max={365}
              value={clockDays}
              onChange={(e) =>
                patch({ minHoldDays: Number(e.target.value) || 30 })
              }
              className="mt-1 w-28 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1.5 text-sm text-[var(--color-ink)]"
            />
          </label>
        </div>

        <label className="block text-sm font-medium text-[var(--color-ink)]">
          Monthly deploy target (£)
          <input
            type="number"
            min={0}
            step={100}
            value={policy.monthlyDeployGbp}
            onChange={(e) =>
              patch({ monthlyDeployGbp: Number(e.target.value) || 0 })
            }
            className="mt-1 w-40 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
          <span className="mt-1 block text-xs font-normal text-[var(--color-muted)]">
            Default £
            {DEFAULT_INVESTMENT_POLICY.monthlyDeployGbp.toLocaleString("en-GB")}{" "}
            — used when routing new buys across accounts (ISA first when
            front-load is on).
          </span>
        </label>

        <label className="block text-sm font-medium text-[var(--color-ink)]">
          Income share of the equity book (%)
          <input
            type="number"
            min={5}
            max={80}
            value={Math.round(policy.incomeTargetPct * 100)}
            onChange={(e) =>
              patch({ incomeTargetPct: (Number(e.target.value) || 30) / 100 })
            }
            className="mt-1 w-28 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
          <span className="mt-1 block text-xs font-normal text-[var(--color-muted)]">
            Growth is the rest,{" "}
            {Math.round((1 - policy.incomeTargetPct) * 100)}%. The retirement
            brief uses this when it splits the next monthly deploy. Default 30.
          </span>
        </label>

        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--color-ink)]">
              ISA front-load
            </div>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Prefer filling the ISA before SIPP when deploying the monthly
              target.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={policy.isaFrontLoad}
            aria-label="ISA front-load"
            onClick={() => patch({ isaFrontLoad: !policy.isaFrontLoad })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              policy.isaFrontLoad
                ? "bg-[var(--color-accent)]"
                : "bg-[var(--color-line-strong)]"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                policy.isaFrontLoad ? "translate-x-5" : ""
              }`}
            />
          </button>
        </div>

        <label className="block text-sm font-medium text-[var(--color-ink)]">
          Conviction swing names
          <input
            type="text"
            value={policy.convictionSymbols.join(", ")}
            onChange={(e) =>
              patch({
                convictionSymbols: e.target.value
                  .split(/[,\s]+/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            placeholder="TSLA"
            className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
          <span className="mt-1 block text-xs font-normal text-[var(--color-muted)]">
            Comma-separated Yahoo symbols. Only these can use the{" "}
            {Math.round(policy.swingSlicePct * 100)}% swing slice; the core stays
            untouched. SpaceX is private and not publicly traded yet.
          </span>
        </label>

        <label className="block text-sm font-medium text-[var(--color-ink)]">
          Clearance validity (hours)
          <input
            type="number"
            min={1}
            max={168}
            value={policy.clearanceValidityHours}
            onChange={(e) =>
              patch({
                clearanceValidityHours:
                  Number(e.target.value) ||
                  DEFAULT_INVESTMENT_POLICY.clearanceValidityHours,
              })
            }
            className="mt-1 w-28 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
          <span className="mt-1 block text-xs font-normal text-[var(--color-muted)]">
            How long a logged work clearance stays open
            (default {DEFAULT_INVESTMENT_POLICY.clearanceValidityHours}h).
          </span>
        </label>

        {savedAt ? (
          <p className="text-xs text-[var(--color-positive)]">Saved</p>
        ) : null}
      </Card>

      <DecisionPolicyCard policy={policy} patch={patch} />

      <PolicyBacktestCard />
    </div>
  );
}

export default PolicyPage;
