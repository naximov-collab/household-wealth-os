import { type TimelineMonth } from "@investment-tracker/core";
import { heatStyle, type DayHeat } from "@/features/cashflow/lib/calendarHeat";
import {
  WEEKDAY_TINY,
  headlineNet,
  miniMonthPads,
  monthShortName,
  yearMonthSlots,
} from "@/features/cashflow/lib/calendarModel";
import { cn, gbp } from "@/shared/format";

const emptyHeat = new Map<string, DayHeat>();

function MiniMonth({
  year,
  index,
  row,
  focused,
  heat,
  onOpen,
}: {
  year: string;
  index: number;
  row: TimelineMonth | null;
  focused: boolean;
  heat: Map<string, DayHeat>;
  onOpen: (el: HTMLElement, month: string) => void;
}) {
  const ym = `${year}-${String(index + 1).padStart(2, "0")}`;
  const pads = miniMonthPads(ym);
  const net = row ? headlineNet(row) : null;
  const forecast = row?.source === "forecast";
  const missing = !row;
  const body = (
    <>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-semibold tracking-tight">
          {monthShortName(ym)}
        </span>
        {net != null ? (
          <span className="tabular text-[10px] font-medium text-[var(--color-muted)]">
            {gbp(net, 0)}
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-7 gap-px text-center">
        {WEEKDAY_TINY.map((d, i) => (
          <span
            key={`${d}-${i}`}
            className="text-[8px] font-medium text-[var(--color-muted)]"
          >
            {d}
          </span>
        ))}
        {pads.map((d, i) => {
          const date = d != null ? `${ym}-${String(d).padStart(2, "0")}` : null;
          const h = date ? heat.get(date) : undefined;
          const tint = heatStyle(h);
          return (
            <span
              key={`${ym}-${i}`}
              className={cn(
                "cf-mini-day cf-day-wash text-[9px] leading-3 tabular text-[var(--color-ink-secondary)]",
                tint && "is-heat",
              )}
              style={tint}
            >
              {d ?? ""}
            </span>
          );
        })}
      </div>
    </>
  );

  if (missing) {
    return (
      <div className="cf-mini-month w-full rounded-md px-1.5 py-1.5 opacity-35">
        {body}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-cf-month={ym}
      onClick={(e) => onOpen(e.currentTarget, ym)}
      className={cn(
        "cf-mini-month w-full rounded-md px-1.5 py-1.5 text-left",
        focused && "cf-mini-month-focus",
        forecast && "cf-mini-forecast",
      )}
    >
      {body}
    </button>
  );
}

export function CalendarYearGrid({
  months,
  year,
  focusedMonth,
  yearHeat,
  onOpenMonth,
}: {
  months: TimelineMonth[];
  year: string;
  focusedMonth: string | null;
  yearHeat?: Map<string, DayHeat>;
  onOpenMonth: (el: HTMLElement, month: string) => void;
}) {
  const slots = yearMonthSlots(months, year);
  return (
    // Phones used to get a 28rem inner scroller with 18rem of bottom padding,
    // auto-scrolled to this month: a scroll inside the page scroll, a blank
    // gap under it, and the cash chart pushed off screen. Months now flow.
    <div className="cf-year-grid grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 xl:grid-cols-4"
    >
      {slots.map((row, i) => (
        <MiniMonth
          key={`${year}-${i}`}
          year={year}
          index={i}
          row={row}
          focused={row?.month === focusedMonth}
          heat={yearHeat ?? emptyHeat}
          onOpen={onOpenMonth}
        />
      ))}
    </div>
  );
}
