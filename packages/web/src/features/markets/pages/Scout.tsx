/**
 * Ideas: only what to act on. The Market scan's buy candidates and where your
 * holdings stand, then this week's actions. How the lists do live is on Labs.
 */

import { SectionTabs } from "@/shell/SectionTabs";
import { DecisionBoardCard } from "@/features/markets/components/DecisionBoardCard";
import { MarketScanCard } from "@/features/markets/components/MarketScanCard";
import { useScoutCandle } from "@/features/markets/lib/scoutCandle";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { Disclaimer, PageHeader } from "@/shared/ui";

export function ScoutPage() {
  const { isDemo } = useAppMode();
  const { scan } = useScoutCandle(isDemo);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <PageHeader title="Ideas" meta={<Disclaimer variant="chip" />} />
        <SectionTabs section="research" />
      </div>
      <MarketScanCard scan={scan} />
      <DecisionBoardCard compact />
    </div>
  );
}

export default ScoutPage;
