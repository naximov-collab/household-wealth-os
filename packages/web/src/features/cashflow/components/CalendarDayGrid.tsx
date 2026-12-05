import { useMemo } from "react";
import {
  calendarMonthTotals,
  currentMonth,
  type TimelineMonth,
  currentDate,
} from "@investment-tracker/core";
import {
  cellFlows,
  cellNet,
  dayTipNames,
  heatForCells,
  heatStyle,
} from "@/features/cashflow/lib/calendarHeat";
import {
  badgeMoney,
  cellMoney,
  monthShortName,
  weekdayLabels,
  type CalendarDayCell,
  type DayBalance,
} from "@/features/cashflow/lib/calendarModel";
import { cn, gbp } from "@/shared/format";
import { InfoTip } from "@/shared/ui";

function DayTip({ cell }: { cell: CalendarDayCell }) {
  const flow = cellFlows(cell);
  const names = dayTipNames(cell);
  if (flow.inflow <= 0 && flow.outflow <= 0 && names.length === 0) {
    return (
      <div className="cf-day-tip" role="tooltip">
        Nothing moved
      </div>
    );
  }
  return (
    <div className="cf-day-tip" role="tooltip">
      <p>
        {flow.inflow > 0 ? (
          <span className="cf-day-tip-in">In {gbp(flow.inflow, 0)}</span>
        ) : null}
        {flow.inflow > 0 && flow.outflow > 0 ? " · " : null}
        {flow.outflow > 0 ? (
          <span className="cf-day-tip-out">Out {gbp(flow.outflow, 0)}</span>
        ) : null}
      </p>
      {names.length > 0 ? (
        <p className="cf-day-tip-names">{names.join(" · ")}</p>
      ) : null}
    </div>
  );
}

function DayCell({
  cell,
  selected,
  heat,
  balance,
  onSelect,
  onAdd,
}: {
  cell: CalendarDayCell;
  selected: boolean;
  heat?: ReturnType<typeof heatStyle>;
  /** Cash after this day — shown only on days that moved money. */
  balance?: DayBalance;
  onSelect: (el: HTMLElement, date: string) => void;
  onAdd?: (date: string) => void;
}) {
  if (cell.day == null || !cell.date) {
    return <div className="cf-day-cell cf-day-pad" />;
  }
  const today = cell.date === currentDate();
  const date = cell.date;
  const busy = heat != null;
  const flow = cellFlows(cell);
  const hasAmt = flow.inflow > 0 || flow.outflow > 0;
  const net = cellNet(flow);

  return (
    <div
      className={cn(
        "cf-day-cell cf-day-wash",
        busy && "is-heat",
        selected && "is-selected",
        today && "is-today",
      )}
      style={heat}
    >
      <button
        type="button"
        data-cf-day={date}
        onClick={(e) => onSelect(e.currentTarget, date)}
        className="cf-day-hit"
      >
        <span className="cf-day-num block text-[11px] font-medium tabular leading-none">
          {cell.day}
        </span>
        {hasAmt ? (
          <span className="cf-day-net">{cellMoney(net)}</span>
        ) : null}
      </button>
      {hasAmt && balance ? (
        <span
          className={cn("cf-day-bal", `is-${balance.tone}`)}
          data-cf-bal={balance.balance}
          aria-label={`Cash after this day ${gbp(balance.balance, 0)}`}
        >
          {badgeMoney(balance.balance)}
        </span>
      ) : null}
      <DayTip cell={cell} />
      {onAdd ? (
        <button
          type="button"
          className="cf-day-add"
          data-cf-add-day={date}
          aria-label={`Add to plan on ${date}`}
          onClick={(e) => {
            e.stopPropagation();
            onAdd(date);
          }}
        >
          +
        </button>
      ) : null}
    </div>
  );
}

export function CalendarDayGrid({
  month,
  cells,
  selectedDate,
  dayBalances,
  onSelectDate,
  onAddDate,
  dimmed,
}: {
  month: string;
  cells: CalendarDayCell[];
  selectedDate: string | null;
  /** Running cash after each day, when a savings figure exists. */
  dayBalances?: Map<string, DayBalance>;
  onSelectDate: (el: HTMLElement, date: string) => void;
  onAddDate?: (date: string) => void;
  dimmed?: boolean;
}) {
  const heat = useMemo(() => heatForCells(cells), [cells]);
  return (
    <div className={cn("cf-cal-days", dimmed && "opacity-70")}>
      <div className="mb-1 grid min-w-0 grid-cols-7 text-center text-[10px] font-medium uppercase tracking-wide text-[var(--color-muted)] [grid-template-columns:repeat(7,minmax(0,1fr))]">
        {weekdayLabels().map((d) => (
          <div key={d} className="min-w-0 truncate py-1">
            {d}
          </div>
        ))}
      </div>
      <div className="cf-month-grid">
        {cells.map((cell, i) => (
          <DayCell
            key={cell.date ?? `pad-${month}-${i}`}
            cell={cell}
            selected={cell.date === selectedDate}
            heat={cell.date ? heatStyle(heat.get(cell.date)) : undefined}
            balance={cell.date ? dayBalances?.get(cell.date) : undefined}
            onSelect={onSelectDate}
            onAdd={onAddDate}
          />
        ))}
      </div>
    </div>
  );
}

export function MonthSummary({ month }: { month: TimelineMonth }) {
  const { income, spend, net } = calendarMonthTotals(month);
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[12px]">
      <span className="text-[var(--color-muted)]">
        In <span className="ml-1 tabular font-medium text-[var(--color-ink)]">{gbp(income, 0)}</span>
      </span>
      <span className="text-[var(--color-muted)]">
        Out <span className="ml-1 tabular font-medium text-[var(--color-ink)]">{gbp(spend, 0)}</span>
      </span>
      <span className="text-[var(--color-muted)]">
        Net{" "}
        <span
          className={cn(
            "ml-1 tabular font-semibold",
            net < 0
              ? "text-[var(--color-negative)]"
              : "text-[var(--color-ink)]",
          )}
        >
          {gbp(net, 0)}
        </span>
      </span>
      {month.overallTotal != null ? (
        <span className="text-[var(--color-muted)]">
          Overall / Cash{" "}
          <span className="ml-1 tabular font-semibold text-[var(--color-ink)]">
            {gbp(month.overallTotal, 0)}
          </span>
          <span className="ml-1 text-[10px]">
            {month.month >= currentMonth() ? "projected for" : "at"} end of{" "}
            {monthShortName(month.month)}
          </span>
        </span>
      ) : null}
      {month.impact != null ? (
        <span className="text-[var(--color-muted)]">
          Impact{" "}
          <span
            className={cn(
              "ml-1 tabular font-medium",
              month.impact < 0
                ? "text-[var(--color-negative)]"
                : "text-[var(--color-positive)]",
            )}
          >
            {month.impact > 0 ? "+" : ""}
            {gbp(month.impact, 0)}
          </span>
          <span className="ml-1">
            {month.source === "both" ? "vs forecast" : "vs typical"}
          </span>
          <InfoTip
            className="ml-0.5"
            label="About impact"
            text={
              month.source === "both"
                ? "Impact compares this month's operating net (income minus spending, transfers left out) with the forecast that was due by the last statement day — regular lines spread evenly, planned items on their day. The In / Out / Net figures include every statement line on the calendar, so a credit that landed is in the day's and month's total. Positive impact means ahead of plan."
                : "Typical is the average operating net of your complete statement months: income minus spending, transfers left out, the month still running excluded. Impact is this month's operating net against that average — positive means better than a usual month. The In / Out / Net figures still include every statement line."
            }
          />
        </span>
      ) : null}
    </div>
  );
}
