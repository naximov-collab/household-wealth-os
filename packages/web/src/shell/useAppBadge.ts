import { useEffect } from "react";

/** PWA app icon badge — same count as the watchlist decision badge. */
export function useAppBadge(count: number): void {
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (count: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (!nav.setAppBadge && !nav.clearAppBadge) return;
    if (count <= 0) {
      void nav.clearAppBadge?.();
      return;
    }
    void nav.setAppBadge?.(Math.min(count, 99));
    return () => {
      void nav.clearAppBadge?.();
    };
  }, [count]);
}
