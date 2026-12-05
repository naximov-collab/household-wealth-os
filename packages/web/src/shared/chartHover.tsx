import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { cn } from "@/shared/format";

/** Map pointer X on an SVG (with fixed viewBox width) into viewBox coordinates. */
function pointerToViewBoxX(
  e: ReactPointerEvent<SVGSVGElement>,
  viewBoxWidth: number,
): number {
  const rect = e.currentTarget.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return ((e.clientX - rect.left) / rect.width) * viewBoxWidth;
}

/** Nearest index for a sorted list of x positions. */
function nearestIndex(xs: number[], x: number): number {
  if (xs.length === 0) return -1;
  let best = 0;
  let bestDist = Math.abs(xs[0] - x);
  for (let i = 1; i < xs.length; i++) {
    const d = Math.abs(xs[i] - x);
    if (d < bestDist) {
      best = i;
      bestDist = d;
    }
  }
  return best;
}

function prefersReduce(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const FOLLOW = 0.14;
const HYSTERESIS = 0.42;
const HAIR_FOLLOW = 0.16;

type HoverTooltipRow = {
  label: string;
  color: string;
  value: string;
  dashed?: boolean;
};

/**
 * Pointer tracking with rAF damping + hysteresis so the nearest-point
 * pick does not flicker between neighbours.
 */
export function useChartHover(xs: number[]) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hairX, setHairX] = useState<number | null>(null);
  const xsRef = useRef(xs);
  const targetX = useRef<number | null>(null);
  const shownX = useRef<number | null>(null);
  const hairRef = useRef<number | null>(null);
  const idxRef = useRef<number | null>(null);
  const raf = useRef(0);
  xsRef.current = xs;

  const clear = useCallback(() => {
    targetX.current = null;
    shownX.current = null;
    hairRef.current = null;
    idxRef.current = null;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    setHoverIndex(null);
    setHairX(null);
  }, []);

  const tick = useCallback(() => {
    raf.current = 0;
    const list = xsRef.current;
    const target = targetX.current;
    if (target == null || list.length === 0) return;
    const snap = prefersReduce();
    const shown = snap ? target : (shownX.current ?? target);
    const next = snap ? target : shown + (target - shown) * FOLLOW;
    shownX.current = next;

    const raw = nearestIndex(list, next);
    const cur = idxRef.current;
    let pick = raw;
    if (cur != null && cur >= 0 && cur < list.length && raw !== cur) {
      const spacing = list.length > 1 ? Math.abs(list[1] - list[0]) : 24;
      const toRaw = Math.abs(next - list[raw]);
      const toCur = Math.abs(next - list[cur]);
      if (toRaw > toCur - spacing * HYSTERESIS) pick = cur;
    }
    idxRef.current = pick;

    const dest = list[pick];
    const hair = snap
      ? dest
      : (hairRef.current ?? dest) + (dest - (hairRef.current ?? dest)) * HAIR_FOLLOW;
    hairRef.current = hair;
    setHoverIndex(pick);
    setHairX(hair);

    const moving =
      !snap &&
      (Math.abs(next - target) > 0.2 || Math.abs(hair - dest) > 0.2);
    if (moving) raf.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => () => {
    if (raf.current) cancelAnimationFrame(raf.current);
  }, []);

  const setFromPointer = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>, viewBoxWidth: number) => {
      if (xsRef.current.length === 0) {
        clear();
        return;
      }
      targetX.current = pointerToViewBoxX(e, viewBoxWidth);
      if (!raf.current) raf.current = requestAnimationFrame(tick);
    },
    [clear, tick],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>, viewBoxWidth: number) => {
      setFromPointer(e, viewBoxWidth);
    },
    [setFromPointer],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>, viewBoxWidth: number) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setFromPointer(e, viewBoxWidth);
    },
    [setFromPointer],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (e.pointerType === "touch") return;
      const r = e.currentTarget.getBoundingClientRect();
      const inside =
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom;
      if (!inside) clear();
    },
    [clear],
  );

  const onPointerLeave = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (e.pointerType === "touch") return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) return;
      clear();
    },
    [clear],
  );

  const onPointerCancel = useCallback(() => {
    clear();
  }, [clear]);

  return {
    hoverIndex,
    hairX,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
  };
}

/**
 * Date + values strip in HTML, above the plot. On a narrow box this replaces
 * the in-plot pin text, so the value you press on stays legible on a phone.
 */
export function ChartReadout({
  title,
  rows,
  live,
  labels,
}: {
  title: string;
  rows: HoverTooltipRow[];
  live?: boolean;
  /** Name each value. Defaults to "when more than one row" — pass true for a
   *  multi-series chart so the name does not vanish where only one series has a point. */
  labels?: boolean;
}) {
  if (rows.length === 0) return null;
  const named = labels ?? rows.length > 1;
  return (
    <div
      className={cn(
        "cf-live-readout flex min-h-[1.25rem] flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[12px] tabular",
        live ? "" : "opacity-90",
      )}
      aria-live="polite"
    >
      <span className="shrink-0 text-[var(--color-muted)]">{title}</span>
      <span className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-2.5 gap-y-0.5">
        {rows.map((r) => (
          <span
            key={`${r.label}-${r.value}`}
            className="inline-flex items-baseline gap-1 whitespace-nowrap"
          >
            <span
              className="h-1.5 w-1.5 shrink-0 self-center rounded-full"
              style={{
                background: r.color,
                opacity: r.dashed ? 0.6 : 0.9,
              }}
            />
            {named ? (
              <span className="max-w-[6rem] truncate text-[11px] text-[var(--color-muted)]">
                {r.label}
              </span>
            ) : null}
            <span className="font-semibold tracking-tight text-[var(--color-ink)]">
              {r.value}
            </span>
          </span>
        ))}
      </span>
    </div>
  );
}
