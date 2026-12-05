import { useEffect, type MutableRefObject } from "react";
import { onBagsChange } from "@/features/sync/bagStore";

/**
 * Soft rehydrate for a context's Live state: when another device or tab
 * rewrites one of `keys`, reload and publish it — unless it is identical, so
 * mid-edit screens do not flicker or lose form state. `liveRef` is the ref the
 * context's mutators read, kept in step with the state here.
 */
export function useBagReload<T>(
  keys: string[],
  load: () => T,
  liveRef: MutableRefObject<T>,
  setLive: (next: T) => void,
): void {
  useEffect(
    () =>
      onBagsChange(keys, () => {
        const next = load();
        if (JSON.stringify(next) === JSON.stringify(liveRef.current)) return;
        liveRef.current = next;
        setLive(next);
      }),
    // Keys and loader are fixed per context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}
