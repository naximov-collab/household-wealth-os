import {
  startTransition,
  useEffect,
  useState,
  type DependencyList,
} from "react";

/** Paint first, then a macrotask so sidebar clicks can be processed. */
function afterPaint(fn: () => void): () => void {
  let timeout = 0;
  const raf = requestAnimationFrame(() => {
    timeout = window.setTimeout(fn, 0);
  });
  return () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(timeout);
  };
}

/**
 * Run expensive ledger work after paint. Unmount (nav away) cancels
 * the result so the main thread is free for the next route.
 */
export function useAfterPaintCompute<T>(
  factory: () => T,
  deps: DependencyList,
  opts: { heavy: boolean; initial: T },
): { value: T; pending: boolean } {
  const [state, setState] = useState<{ value: T; pending: boolean }>(() =>
    opts.heavy
      ? { value: opts.initial, pending: true }
      : { value: factory(), pending: false },
  );

  useEffect(() => {
    if (!opts.heavy) return;
    setState((prev) => ({ ...prev, pending: true }));
    let cancelled = false;
    const stop = afterPaint(() => {
      if (cancelled) return;
      const value = factory();
      if (cancelled) return;
      startTransition(() => setState({ value, pending: false }));
    });
    return () => {
      cancelled = true;
      stop();
    };
    // Caller lists the values `factory` closes over.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- factory identity
  }, deps);

  if (!opts.heavy) {
    return { value: factory(), pending: false };
  }
  return state;
}
