import { Link } from "react-router-dom";
import { IconTile } from "@/shared/ui";
import { Stagger } from "@/shared/motion";
import { gbp } from "@/shared/format";
import {
  IconAlert,
  IconAward,
  IconBank,
  IconBriefcase,
  IconCalendar,
  IconChart,
  IconClock,
  IconCoin,
  IconCreditCard,
  IconHomeProp,
  IconLayers,
  IconShield,
  IconWallet,
} from "@/shared/icons";

const MODULE_LINKS = [
  { to: "/markets", label: "Markets", icon: IconChart, tone: "info" as const, key: "markets" },
  { to: "/property", label: "Property", icon: IconHomeProp, tone: "warn" as const, key: "property" },
  { to: "/debts", label: "Debts", icon: IconCreditCard, tone: "negative" as const, key: "debts" },
  { to: "/accounts", label: "Bank accounts", icon: IconBank, tone: "accent" as const, key: "bank" },
  { to: "/cashflow", label: "Calendar", icon: IconWallet, tone: "accent" as const, key: "cashflow" },
  { to: "/plan/purchase", label: "Big purchase", icon: IconCalendar, tone: "neutral" as const, key: "plan" },
  { to: "/equity", label: "Employer ShareSave", icon: IconAward, tone: "info" as const, key: "equity" },
  { to: "/private", label: "Private holdings", icon: IconLayers, tone: "neutral" as const, key: "private" },
  { to: "/crypto", label: "Crypto", icon: IconCoin, tone: "neutral" as const, key: "crypto" },
  { to: "/tax", label: "Tax", icon: IconBriefcase, tone: "neutral" as const, key: "tax" },
  { to: "/plan/stress", label: "Stress test", icon: IconAlert, tone: "warn" as const, key: "plan" },
  { to: "/plan/retirement", label: "Retirement", icon: IconClock, tone: "positive" as const, key: "plan" },
  { to: "/risk", label: "Risk", icon: IconShield, tone: "warn" as const, key: "plan" },
] as const;

/** Areas that hold or owe money: what net worth is made of. */
const BALANCE_KEYS = new Set(["markets", "property", "debts", "bank", "equity", "private", "crypto"]);

/** Domain jump tiles: icon, label, and the module's household value (or readiness). */
export function ModuleTiles({
  filled,
  tileAmount,
  balanceOnly = false,
}: {
  filled: Record<string, boolean>;
  tileAmount: Record<string, number | undefined>;
  /** Simpler layout: only the areas net worth is made of (no planning tools). */
  balanceOnly?: boolean;
}) {
  return (
    <Stagger className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
      {MODULE_LINKS.filter((m) => !balanceOnly || BALANCE_KEYS.has(m.key)).map((m) => {
        const Icon = m.icon;
        const ready = filled[m.key] ?? true;
        const amount = tileAmount[m.key];
        const showAmount =
          ready &&
          amount != null &&
          Number.isFinite(amount) &&
          (m.key === "cashflow" || Math.abs(amount) >= 0.5);
        return (
          <Link
            key={m.to}
            to={m.to}
            className="group flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2.5 shadow-[var(--shadow-sm)] motion-card-hover motion-safe-only"
          >
            <IconTile tone={m.tone} className="h-8 w-8">
              <Icon size={15} />
            </IconTile>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--color-ink)]">
                {balanceOnly && m.key === "markets" ? "Investments" : m.label}
              </div>
              <div
                className={`truncate text-[11px] ${
                  showAmount && amount < 0
                    ? "tabular font-medium text-[var(--color-negative)]"
                    : showAmount
                      ? "tabular font-medium text-[var(--color-ink-secondary)]"
                      : "text-[var(--color-muted)]"
                }`}
              >
                {showAmount
                  ? m.key === "cashflow"
                    ? `${gbp(amount, 0)}/mo`
                    : gbp(amount, 0)
                  : ready
                    ? "Ready"
                    : "Nothing added yet"}
              </div>
            </div>
          </Link>
        );
      })}
    </Stagger>
  );
}
