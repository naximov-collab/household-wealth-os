import { OWNERS, type OwnerTag } from "@/features/markets/lib/portfolioTypes";
import type { OwnerFilter } from "@/features/markets/state/PortfolioContext";
import { FilterBar, FilterPill } from "@/shared/ui";

export function OwnerFilterBar({
  value,
  onChange,
}: {
  value: OwnerFilter;
  onChange: (v: OwnerFilter) => void;
  sources?: { owner: OwnerTag; sourceFileName: string }[];
}) {
  const options: OwnerFilter[] = ["ALL", ...OWNERS];
  return (
    <div className="mb-3 sm:mb-4">
      <FilterBar>
        {options.map((f) => (
          <FilterPill
            key={f}
            active={value === f}
            onClick={() => onChange(f)}
          >
            {f === "ALL" ? "Household" : f}
          </FilterPill>
        ))}
      </FilterBar>
    </div>
  );
}
