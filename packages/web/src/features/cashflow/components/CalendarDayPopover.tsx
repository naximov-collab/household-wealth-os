import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BankTransaction, PlannedDayEvent } from "@investment-tracker/core";
import { CalendarDayAgenda } from "@/features/cashflow/components/CalendarDayAgenda";
import {
  isPhonePop,
  placeDayPopover,
  popWidth,
  type PopBox,
} from "@/features/cashflow/lib/placeDayPopover";

export function CalendarDayPopover({
  date,
  txns,
  events,
  editableForecastIds,
  anchorEl,
  onClose,
  onAdd,
  onEditForecast,
  onDeleteForecast,
}: {
  date: string;
  txns: BankTransaction[];
  events: PlannedDayEvent[];
  editableForecastIds?: ReadonlySet<string>;
  anchorEl: HTMLElement;
  onClose: () => void;
  onAdd?: (date: string) => void;
  onEditForecast?: (itemId: string, date: string) => void;
  onDeleteForecast?: (itemId: string, date: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<PopBox | null>(null);

  useLayoutEffect(() => {
    function place() {
      const w = popWidth();
      if (isPhonePop()) {
        setBox({
          top: 0,
          left: 12,
          width: w,
          maxH: Math.min(22 * 16, window.innerHeight * 0.7),
        });
        return;
      }
      const el = ref.current;
      const measured = el?.offsetHeight ?? 0;
      const h = measured > 0 ? measured : Math.min(22 * 16, window.innerHeight * 0.7);
      setBox(placeDayPopover(anchorEl.getBoundingClientRect(), { w, h }));
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorEl, date]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onDown(e: MouseEvent) {
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (ref.current?.contains(t)) return;
      if (t instanceof Element && t.closest("[data-cf-day], [data-cf-add-day], [data-cf-add]")) {
        return;
      }
      onClose();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const ready = box != null;
  const node = (
    <div
      ref={ref}
      data-cf-day-pop={date}
      role="dialog"
      aria-label={`Money on ${date}`}
      className="cf-day-pop"
      data-placing={ready ? undefined : ""}
      style={
        box
          ? {
              top: box.top,
              left: box.left,
              width: box.width,
              maxHeight: box.maxH,
            }
          : {
              top: 0,
              left: 0,
              width: popWidth(),
              maxHeight: Math.min(22 * 16, window.innerHeight * 0.7),
            }
      }
    >
      <CalendarDayAgenda
        date={date}
        txns={txns}
        events={events}
        editableForecastIds={editableForecastIds}
        onAdd={onAdd}
        onEditForecast={onEditForecast}
        onDeleteForecast={onDeleteForecast}
        compact
      />
    </div>
  );

  return createPortal(node, document.body);
}
