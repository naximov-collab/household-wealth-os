import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link } from "react-router-dom";
import type {
  BankTransaction,
  CashflowItem,
  PlannedDayEvent,
  TimelineMonth,
} from "@investment-tracker/core";
import { currentDate, isEditableForecastItem } from "@investment-tracker/core";
import { CalendarDayAgenda } from "@/features/cashflow/components/CalendarDayAgenda";
import {
  CalendarDayGrid,
  MonthSummary,
} from "@/features/cashflow/components/CalendarDayGrid";
import { CalendarDayPopover } from "@/features/cashflow/components/CalendarDayPopover";
import { CalendarNetChart } from "@/features/cashflow/components/CalendarNetChart";
import { CalendarYearGrid } from "@/features/cashflow/components/CalendarYearGrid";
import { CalendarMonthStep } from "@/features/cashflow/components/CalendarMonthStep";
import { CalendarZoomBar } from "@/features/cashflow/components/CalendarZoomBar";
import {
  dateInMonth,
  firstBusyDate,
  lowCashLevel,
  monthInYear,
  quietMonthLabel,
  runningDayBalances,
  stepTimelineMonth,
  stepTimelineYear,
  stepZoom,
  yearsInTimeline,
  zoomIndex,
  type CalendarDayCell,
  type CalendarZoom,
} from "@/features/cashflow/lib/calendarModel";
import type { DayHeat } from "@/features/cashflow/lib/calendarHeat";
import { useCalendarGestures } from "@/features/cashflow/lib/calendarGestures";
import {
  boxInStage,
  morphVars,
  prefersReducedMotion,
  type MorphBox,
} from "@/features/cashflow/lib/calendarVirtual";
import { AddPlannedEventModal } from "@/features/cashflow/components/AddPlannedEventModal";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { Card } from "@/shared/ui";
import { cn } from "@/shared/format";

type Morph = {
  from: CalendarZoom;
  dir: "in" | "out";
  phase: "prepare" | "start" | "run";
  box: MorphBox | null;
};

export function CashflowCalendar({
  months,
  focusedMonth,
  zoom,
  onZoom,
  onFocusMonth,
  dayCells,
  yearHeat,
  selectedDate,
  onSelectDate,
  dayTxns,
  dayEvents,
}: {
  months: TimelineMonth[];
  focusedMonth: string | null;
  zoom: CalendarZoom;
  onZoom: (z: CalendarZoom) => void;
  onFocusMonth: (month: string) => void;
  dayCells: CalendarDayCell[];
  yearHeat?: Map<string, DayHeat>;
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  dayTxns: BankTransaction[];
  dayEvents: PlannedDayEvent[];
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [morph, setMorph] = useState<Morph | null>(null);
  const [outgoing, setOutgoing] = useState<CalendarZoom | null>(null);
  const [addDate, setAddDate] = useState<string | null>(null);
  const [editPlan, setEditPlan] = useState<{
    item: CashflowItem;
    date: string;
  } | null>(null);
  const [popEl, setPopEl] = useState<HTMLElement | null>(null);
  const { book, isReadOnly, upsertItem, editPlannedFromMonth, deletePlannedFromMonth } =
    useCashflow();
  const { showToast } = useToast();
  const focused = months.find((m) => m.month === focusedMonth) ?? null;
  // Cash after each day for the badge in the corner of busy cells — walked
  // from the previous month's closing figure to this month's.
  const dayBalances = useMemo(() => {
    if (!focused || focused.overallTotal == null || dayCells.length === 0) {
      return undefined;
    }
    const idx = months.findIndex((m) => m.month === focused.month);
    const prev = idx > 0 ? months[idx - 1] : undefined;
    return runningDayBalances({
      month: focused,
      prevTotal: prev?.overallTotal ?? null,
      cells: dayCells,
      lowBelow: lowCashLevel(focused),
    });
  }, [focused, months, dayCells]);
  const monthKeys = months.map((m) => m.month);
  const years = yearsInTimeline(months);
  const year = (focusedMonth ?? months[0]?.month ?? "").slice(0, 4);

  const closePop = useCallback(() => setPopEl(null), []);

  const openAdd = useCallback(
    (date: string) => {
      onSelectDate(date);
      setPopEl(null);
      setAddDate(date);
    },
    [onSelectDate],
  );

  /** The main Add button always starts on today; a day's own + keeps its day. */
  const defaultAddDate = useCallback(() => currentDate(), []);

  const editableForecastIds = useMemo(
    () =>
      new Set(
        book.items.filter(isEditableForecastItem).map((i) => i.id),
      ),
    [book.items],
  );

  const openEdit = useCallback(
    (itemId: string, date: string) => {
      const item = book.items.find((x) => x.id === itemId);
      if (!item || !isEditableForecastItem(item)) return;
      setPopEl(null);
      setAddDate(null);
      setEditPlan({ item, date });
    },
    [book.items],
  );

  const deleteForecast = useCallback(
    (itemId: string, date: string) => {
      if (isReadOnly) {
        showToast({ title: "Demo data — switch to Live to save", tone: "info" });
        return;
      }
      const item = book.items.find((x) => x.id === itemId);
      if (!item || !isEditableForecastItem(item)) return;
      const fromMonth = date.slice(0, 7);
      deletePlannedFromMonth(itemId, fromMonth);
      showToast({
        title: "Removed from forecast",
        detail: item.label,
        tone: "success",
      });
      setEditPlan(null);
      setPopEl(null);
    },
    [book.items, isReadOnly, deletePlannedFromMonth, showToast],
  );

  const savePlanned = useCallback(
    (item: CashflowItem, date: string) => {
      if (isReadOnly) {
        showToast({
          title: "Demo data — switch to Live to save",
          tone: "info",
        });
        return;
      }
      upsertItem(item);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) onSelectDate(date);
      showToast({
        title:
          item.kind === "income"
            ? "Income added to forecast"
            : "Expense added to forecast",
        detail: item.label,
        tone: "success",
      });
      setAddDate(null);
    },
    [isReadOnly, upsertItem, showToast, onSelectDate],
  );

  const saveEdited = useCallback(
    (item: CashflowItem, date: string) => {
      if (isReadOnly || !editPlan) {
        showToast({ title: "Demo data — switch to Live to save", tone: "info" });
        return;
      }
      const fromMonth = date.slice(0, 7);
      editPlannedFromMonth(editPlan.item.id, fromMonth, item);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) onSelectDate(date);
      showToast({
        title: "Plan updated",
        detail: item.label,
        tone: "success",
      });
      setEditPlan(null);
    },
    [isReadOnly, editPlan, editPlannedFromMonth, showToast, onSelectDate],
  );

  const pickDay = useCallback(() => {
    return (
      selectedDate ??
      firstBusyDate(dayCells) ??
      (focusedMonth ? `${focusedMonth}-01` : null)
    );
  }, [selectedDate, dayCells, focusedMonth]);

  const originFor = useCallback(
    (next: CalendarZoom, el?: HTMLElement | null) => {
      if (el) return el;
      const stage = stageRef.current;
      if (!stage) return null;
      if (next === "day") {
        const date = pickDay();
        return (
          (date && stage.querySelector(`[data-cf-day="${date}"]`)) ||
          (focusedMonth &&
            stage.querySelector(`[data-cf-month="${focusedMonth}"]`))
        );
      }
      if (focusedMonth) {
        return stage.querySelector(`[data-cf-month="${focusedMonth}"]`);
      }
      return null;
    },
    [focusedMonth, pickDay],
  );

  const go = useCallback(
    (next: CalendarZoom, originEl?: HTMLElement | null) => {
      if (next === zoom || morph) return;
      setPopEl(null);
      if (next === "day") {
        const date = pickDay();
        if (date) onSelectDate(date);
      }
      if (prefersReducedMotion()) {
        onZoom(next);
        return;
      }
      const dir = zoomIndex(next) > zoomIndex(zoom) ? "in" : "out";
      const stage = stageRef.current;
      setOutgoing(zoom);
      if (dir === "in") {
        const el = originFor(next, originEl);
        const box = el && stage ? boxInStage(el, stage) : null;
        onZoom(next);
        setMorph({ from: zoom, dir, phase: "start", box });
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setMorph((m) => (m ? { ...m, phase: "run" } : null));
          });
        });
        return;
      }
      onZoom(next);
      setMorph({ from: zoom, dir, phase: "prepare", box: null });
    },
    [zoom, onZoom, onSelectDate, originFor, pickDay, morph],
  );

  useLayoutEffect(() => {
    if (morph?.phase !== "prepare") return;
    const stage = stageRef.current;
    const sel =
      zoom === "year" && focusedMonth
        ? `[data-cf-month="${focusedMonth}"]`
        : zoom === "month" && selectedDate
          ? `[data-cf-day="${selectedDate}"]`
          : null;
    const el = sel && stage ? stage.querySelector(sel) : null;
    const box = el && stage ? boxInStage(el, stage) : null;
    setMorph((m) => (m ? { ...m, phase: "start", box } : null));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setMorph((m) => (m ? { ...m, phase: "run" } : null));
      });
    });
  }, [morph?.phase, zoom, focusedMonth, selectedDate]);

  const settle = useCallback(() => {
    setMorph(null);
    setOutgoing(null);
  }, []);

  useEffect(() => {
    if (!morph || morph.phase !== "run") return;
    const id = window.setTimeout(settle, 560);
    return () => window.clearTimeout(id);
  }, [morph, settle]);

  useCalendarGestures(rootRef, zoom, go);

  const shiftMonth = useCallback(
    (dir: 1 | -1) => {
      if (!focusedMonth || zoom === "year") return;
      const next = stepTimelineMonth(monthKeys, focusedMonth, dir);
      if (!next) return;
      setPopEl(null);
      if (zoom === "day" && selectedDate) {
        onSelectDate(dateInMonth(next, Number(selectedDate.slice(8, 10))));
        return;
      }
      onFocusMonth(next);
    },
    [focusedMonth, monthKeys, zoom, selectedDate, onSelectDate, onFocusMonth],
  );

  const shiftYear = useCallback(
    (dir: 1 | -1) => {
      const nextY = stepTimelineYear(years, year, dir);
      if (!nextY) return;
      const mm = focusedMonth?.slice(5, 7) ?? "01";
      const nextMonth = monthInYear(monthKeys, nextY, mm);
      const hit = nextMonth
        ? months.find((m) => m.month === nextMonth)
        : undefined;
      if (!hit) return;
      setPopEl(null);
      if (zoom === "day" && selectedDate) {
        onSelectDate(dateInMonth(hit.month, Number(selectedDate.slice(8, 10))));
        return;
      }
      onFocusMonth(hit.month);
    },
    [years, year, focusedMonth, monthKeys, months, zoom, selectedDate, onSelectDate, onFocusMonth],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (!window.matchMedia("(min-width: 768px)").matches) return;
      const t = e.target;
      if (t instanceof HTMLElement) {
        const tag = t.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (t.isContentEditable) return;
      }
      if (addDate) return;
      if (editPlan) return;
      if (document.querySelector('[role="dialog"]:not([data-cf-day-pop])')) return;
      if (!root.contains(document.activeElement)) return;
      e.preventDefault();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      if (zoom === "year") shiftYear(dir);
      else shiftMonth(dir);
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, [addDate, editPlan, zoom, shiftMonth, shiftYear]);

  function renderView(z: CalendarZoom) {
    if (z === "year") {
      return (
        <CalendarYearGrid
          months={months}
          year={year}
          focusedMonth={focusedMonth}
          yearHeat={yearHeat}
          onOpenMonth={(el, month) => {
            onFocusMonth(month);
            go("month", el);
          }}
        />
      );
    }
    if (z === "month" && focused) {
      return (
        <div className="cf-cal-view">
          <MonthSummary month={focused} />
          <CalendarDayGrid
            month={focused.month}
            cells={dayCells}
            selectedDate={selectedDate}
            dayBalances={dayBalances}
            onSelectDate={(el, date) => {
              onSelectDate(date);
              setPopEl(el);
            }}
            onAddDate={openAdd}
          />
        </div>
      );
    }
    if (z === "day" && focused) {
      return (
        <div className="cf-cal-view">
          <MonthSummary month={focused} />
          <div className="cf-cal-split grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)]">
            <div className="cf-cal-days-col min-w-0">
              <CalendarDayGrid
                month={focused.month}
                cells={dayCells}
                selectedDate={selectedDate}
                dayBalances={dayBalances}
                onSelectDate={(_el, date) => onSelectDate(date)}
                onAddDate={openAdd}
              />
            </div>
            {selectedDate ? (
              <div className="min-w-0">
                <CalendarDayAgenda
                  date={selectedDate}
                  txns={dayTxns}
                  events={dayEvents}
                  editableForecastIds={editableForecastIds}
                  onAdd={openAdd}
                  onEditForecast={isReadOnly ? undefined : openEdit}
                  onDeleteForecast={isReadOnly ? undefined : deleteForecast}
                />
              </div>
            ) : (
              <p className="text-[13px] text-[var(--color-muted)]">
                Pick a day.
              </p>
            )}
          </div>
        </div>
      );
    }
    return (
      <p className="text-[13px] text-[var(--color-muted)]">Pick a month first.</p>
    );
  }

  const vars = morph?.box ? (morphVars(morph.box) as CSSProperties) : undefined;
  const incomingClass =
    morph?.dir === "in"
      ? cn(
          "cf-layer cf-layer-enter",
          morph.phase === "run" && "cf-layer-enter-run",
        )
      : morph?.dir === "out"
        ? cn(
            "cf-layer cf-layer-fade",
            morph.phase === "run" && "cf-layer-fade-run",
          )
        : "cf-layer cf-layer-static";
  const outgoingClass =
    morph?.dir === "in"
      ? cn(
          "cf-layer cf-layer-exit",
          morph.phase === "run" && "cf-layer-exit-run",
        )
      : cn(
          "cf-layer cf-layer-collapse",
          morph?.phase === "run" && "cf-layer-collapse-run",
        );

  return (
    <Card
      className={cn(
        "cf-cal-fill mb-5 hover:!translate-y-0 hover:!shadow-[var(--shadow-card)]",
        zoom !== "year" && "is-span",
      )}
    >
      <div ref={rootRef} tabIndex={0} className="outline-none">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start sm:justify-end">
          {/* No second "Calendar" title or year › month breadcrumb: the page
              title, the month arrows and the Year · Month · Day switch already
              say where you are, and on a phone they pushed the month down. */}
          <div className="cf-cal-toolbar">
            <div className="cf-cal-toolbar-steps">
              {years.length > 1 ? (
                // Phones: the month arrows already cross years, so the year
                // stepper only shows in Year view.
                <span className={cn("contents", zoom !== "year" && "max-md:hidden")}>
                <CalendarMonthStep
                  label={year || "Year"}
                  groupLabel="Change year"
                  prevLabel="Previous year"
                  nextLabel="Next year"
                  canPrev={!!stepTimelineYear(years, year, -1)}
                  canNext={!!stepTimelineYear(years, year, 1)}
                  onStep={shiftYear}
                />
                </span>
              ) : null}
              {zoom !== "year" && focusedMonth ? (
                <CalendarMonthStep
                  label={quietMonthLabel(focusedMonth)}
                  groupLabel="Change month"
                  prevLabel="Previous month"
                  nextLabel="Next month"
                  canPrev={!!stepTimelineMonth(monthKeys, focusedMonth, -1)}
                  canNext={!!stepTimelineMonth(monthKeys, focusedMonth, 1)}
                  onStep={shiftMonth}
                />
              ) : null}
              <button
                type="button"
                className="cf-add-planned"
                data-cf-add
                aria-label="Add to plan"
                onClick={() => openAdd(defaultAddDate())}
              >
                <span aria-hidden>+</span>
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add to plan</span>
              </button>
            </div>
            <CalendarZoomBar
              zoom={zoom}
              canIn={zoom !== "day"}
              canOut={zoom !== "year"}
              onZoom={(z) => go(z)}
              onStep={(dir) => go(stepZoom(zoom, dir))}
            />
          </div>
        </div>

        <CalendarNetChart
          months={months}
          zoom={zoom}
          focusedMonth={focusedMonth}
          selectedDate={selectedDate}
          dayCells={dayCells}
        />

        <div ref={stageRef} className="cf-stage mt-4">
          <div
            className={incomingClass}
            style={vars}
            onTransitionEnd={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.propertyName !== "transform" && e.propertyName !== "opacity")
                return;
              if (morph?.dir === "in") settle();
            }}
          >
            {renderView(zoom)}
          </div>
          {morph && outgoing ? (
            <div
              className={outgoingClass}
              style={vars}
              onTransitionEnd={(e) => {
                if (e.target !== e.currentTarget) return;
                if (
                  e.propertyName !== "transform" &&
                  e.propertyName !== "opacity"
                )
                  return;
                if (morph.dir === "out") settle();
              }}
            >
              {renderView(outgoing)}
            </div>
          ) : null}
        </div>

        {popEl && selectedDate && zoom === "month" ? (
          <CalendarDayPopover
            key={selectedDate}
            date={selectedDate}
            txns={dayTxns}
            events={dayEvents}
            editableForecastIds={editableForecastIds}
            anchorEl={popEl}
            onClose={closePop}
            onAdd={openAdd}
            onEditForecast={isReadOnly ? undefined : openEdit}
            onDeleteForecast={isReadOnly ? undefined : deleteForecast}
          />
        ) : null}

        {addDate ? (
          <AddPlannedEventModal
            date={addDate}
            readOnly={isReadOnly}
            onClose={() => setAddDate(null)}
            onSave={savePlanned}
          />
        ) : null}

        {editPlan ? (
          <AddPlannedEventModal
            date={editPlan.date}
            readOnly={isReadOnly}
            editItem={editPlan.item}
            onClose={() => setEditPlan(null)}
            onSave={saveEdited}
            onDelete={() => deleteForecast(editPlan.item.id, editPlan.date)}
          />
        ) : null}

        {focused && zoom !== "year" ? (
          <p className="mt-3 text-[11px] text-[var(--color-muted)]">
            {focused.source === "forecast"
              ? "Plan month · regular income and spending plus planned events"
              : focused.source === "both"
                ? "Historic month from your statements · plan shown underneath"
                : "Historic month from your statements"}
            {" · "}
            <Link
              className="font-medium text-[var(--color-accent)] underline"
              to={
                focused.source === "forecast"
                  ? "/cashflow/forecast"
                  : `/cashflow/history?focus=${focused.month}`
              }
            >
              {focused.source === "forecast"
                ? "Edit the plan"
                : "Review this month's transactions"}
            </Link>
          </p>
        ) : null}
      </div>
    </Card>
  );
}
