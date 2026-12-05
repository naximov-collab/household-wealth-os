import { useEffect, type RefObject } from "react";
import { stepZoom, type CalendarZoom } from "@/features/cashflow/lib/calendarModel";

/** Pinch, ctrl-wheel, and +/− drive the same zoom morph. */
export function useCalendarGestures(
  rootRef: RefObject<HTMLElement | null>,
  zoom: CalendarZoom,
  go: (next: CalendarZoom) => void,
) {
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      go(stepZoom(zoom, e.deltaY < 0 ? 1 : -1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [go, rootRef, zoom]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let startDist = 0;
    const dist = (a: Touch, b: Touch) =>
      Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) startDist = dist(e.touches[0], e.touches[1]);
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || startDist <= 0) return;
      const ratio = dist(e.touches[0], e.touches[1]) / startDist;
      if (ratio > 1.18) {
        e.preventDefault();
        go(stepZoom(zoom, 1));
        startDist = 0;
      } else if (ratio < 0.82) {
        e.preventDefault();
        go(stepZoom(zoom, -1));
        startDist = 0;
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
    };
  }, [go, rootRef, zoom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement) {
        const tag = t.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (t.isContentEditable) return;
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        go(stepZoom(zoom, 1));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        go(stepZoom(zoom, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, zoom]);
}
