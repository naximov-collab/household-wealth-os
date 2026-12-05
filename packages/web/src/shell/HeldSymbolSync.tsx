/**
 * Sync held / watch / closed symbols to D1 on Live open (A0).
 */

import { useEffect } from "react";
import { useInsightsBag } from "@/features/markets/lib/insightsStore";
import { collectSymbolSyncEntries } from "@/features/markets/lib/symbolSync";
import { syncServerSymbols } from "@/features/markets/lib/serverSymbols";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { refreshPushWorker } from "@/features/settings/lib/phoneAlerts";
import { useWealth } from "@/features/wealth/WealthContext";

export function HeldSymbolSync() {
  const { isDemo } = useAppMode();
  const { snapshot, getHoldingOverride } = usePortfolio();
  const { file } = useInsightsBag(isDemo);
  const { cryptoPositions } = useWealth();

  // Re-register the notification worker on each Live open so a new sw.js lands.
  useEffect(() => {
    if (!isDemo) refreshPushWorker();
  }, [isDemo]);

  useEffect(() => {
    // Wait for the HL book: a list sent before it loads would mark held shares
    // as sold on the server (crypto alone counts as "held").
    if (isDemo || !snapshot) return;
    const entries = collectSymbolSyncEntries({
      holdings: snapshot.holdings,
      watchlist: file.watchlist,
      getHoldingOverride,
      cryptoPositions,
    });
    void syncServerSymbols(entries).catch(() => {
      /* offline or dev without Worker — ignore */
    });
  }, [isDemo, snapshot, file.watchlist, getHoldingOverride, cryptoPositions]);

  return null;
}
