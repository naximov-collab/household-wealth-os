import type { CalendarZoom } from "@/features/cashflow/lib/calendarModel";
import { cn } from "@/shared/format";

const LEVELS: CalendarZoom[] = ["year", "month", "day"];

const LABELS: Record<CalendarZoom, string> = {
  year: "Year",
  month: "Month",
  day: "Day",
};

export function CalendarZoomBar({
  zoom,
  canIn,
  canOut,
  onZoom,
  onStep,
}: {
  zoom: CalendarZoom;
  canIn: boolean;
  canOut: boolean;
  onZoom: (z: CalendarZoom) => void;
  onStep: (dir: 1 | -1) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        className="cf-zoom-icon"
        aria-label="Zoom out"
        disabled={!canOut}
        onClick={() => onStep(-1)}
      >
        −
      </button>
      <div className="cf-zoom-seg" role="tablist" aria-label="Calendar zoom">
        {LEVELS.map((z) => (
          <button
            key={z}
            type="button"
            role="tab"
            aria-selected={zoom === z}
            className={cn("cf-zoom-tab", zoom === z && "is-active")}
            onClick={() => onZoom(z)}
          >
            {LABELS[z]}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="cf-zoom-icon"
        aria-label="Zoom in"
        disabled={!canIn}
        onClick={() => onStep(1)}
      >
        +
      </button>
    </div>
  );
}
