import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * Width of a box in CSS px, tracked live. Charts size their viewBox to it so
 * 1 unit = 1 px and text never scales down on a phone.
 */
export function useMeasuredWidth(
  fallback = 720,
): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setW(next);
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
