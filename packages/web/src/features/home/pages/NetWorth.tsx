/**
 * Net worth (Wealth › Net worth): one number, what it is made of, and each
 * area to open. Debt mix lives on Debts; the largest holdings on Investments.
 */

import { ModuleTiles } from "@/features/home/components/ModuleTiles";
import { useHouseholdPicture } from "@/features/home/lib/useHouseholdPicture";
import { SectionTabs } from "@/shell/SectionTabs";
import { gbp } from "@/shared/format";
import { PageLoader } from "@/shared/motion";
import { PlainValueHero } from "@/shared/PlainValueHero";
import { Chip, PageHeader } from "@/shared/ui";

export default function NetWorthPage() {
  const p = useHouseholdPicture();
  if (p.loading && !p.isDemo) {
    return <PageLoader label="Loading household data" variant="drive" />;
  }
  const { nw } = p;
  return (
    <div>
      <PageHeader title="Net worth" />
      <SectionTabs section="wealth" />
      <PlainValueHero label="Net worth today" value={nw.netWorth.amount}>
        <Chip tone="positive">Owns {gbp(nw.totalAssets.amount, 0)}</Chip>
        <Chip tone="negative">Owes {gbp(nw.totalLiabilities.amount, 0)}</Chip>
      </PlainValueHero>
      <ModuleTiles filled={p.filled} tileAmount={p.tileAmount} balanceOnly />
    </div>
  );
}
