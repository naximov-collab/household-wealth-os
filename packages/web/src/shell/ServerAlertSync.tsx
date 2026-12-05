/**
 * Sync Scout watch conditions to server alert rules on Live open (A6).
 * Wait until the insights bag is trusted so an empty first paint cannot
 * DELETE every rule on the Worker.
 */

import { useEffect, useState } from "react";
import {
  MARKET_INSIGHTS_KEY,
  useInsightsBag,
} from "@/features/markets/lib/insightsStore";
import { syncServerAlertRules } from "@/features/markets/lib/serverAlerts";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { onBagsChange } from "@/features/sync/bagStore";

export function ServerAlertSync() {
  const { isDemo } = useAppMode();
  const { file } = useInsightsBag(isDemo);
  const [ready, setReady] = useState(() => file.watchlist.length > 0);

  useEffect(() => {
    if (file.watchlist.length > 0) setReady(true);
  }, [file.watchlist.length]);

  useEffect(() => {
    if (isDemo) return;
    const done = () => setReady(true);
    const t = window.setTimeout(done, 2500);
    const off = onBagsChange([MARKET_INSIGHTS_KEY], done);
    return () => {
      window.clearTimeout(t);
      off();
    };
  }, [isDemo]);

  useEffect(() => {
    if (isDemo || !ready) return;
    void syncServerAlertRules(file.watchlist, {
      replace: true,
    }).catch(() => {
      /* offline or dev without Worker — ignore */
    });
  }, [isDemo, ready, file.watchlist]);

  return null;
}
