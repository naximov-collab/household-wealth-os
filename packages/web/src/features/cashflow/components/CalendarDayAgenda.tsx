import {
  stripFlexLeftToPay,
  type BankTransaction,
  type PlannedDayEvent,
} from "@investment-tracker/core";
import { cn, formatDate, gbp } from "@/shared/format";
import { Button, EmptyHint } from "@/shared/ui";

type DayLine = {
  id: string;
  name: string;
  amount: number;
  source: "historic" | "forecast";
  editable: boolean;
};

function dayLines(
  txns: BankTransaction[],
  events: PlannedDayEvent[],
  editableIds?: ReadonlySet<string>,
): DayLine[] {
  // Flex twins carry "· £N left to pay"; the merchant alone reads better in a row.
  return [
    ...events.map((e) => ({
      id: e.id,
      name: stripFlexLeftToPay(e.label),
      amount: e.amount,
      source: "forecast" as const,
      editable: editableIds?.has(e.id) ?? false,
    })),
    ...txns.map((t) => ({
      id: t.id,
      name: stripFlexLeftToPay(t.description),
      amount: t.amount,
      source: "historic" as const,
      editable: false,
    })),
  ];
}

/** Compact ghost hits — Button `sm` is 44px and was shoving Delete off-screen. */
const rowActionBtn =
  "!h-8 !min-h-8 !min-w-0 !px-1.5 !py-0 text-[11px] font-medium leading-none";

function LineRow({
  line,
  onEdit,
  onDelete,
}: {
  line: DayLine;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
}) {
  const income = line.amount >= 0;
  const actions =
    line.editable && (onEdit || onDelete) ? (
      <span className="flex shrink-0 items-center">
        {onEdit ? (
          <Button
            variant="ghost"
            size="sm"
            className={rowActionBtn}
            onClick={() => onEdit(line.id)}
          >
            Edit
          </Button>
        ) : null}
        {onDelete ? (
          <Button
            variant="ghost"
            size="sm"
            className={rowActionBtn}
            onClick={() => onDelete(line.id)}
          >
            <span className="text-[var(--color-negative)]">Delete</span>
          </Button>
        ) : null}
      </span>
    ) : null;

  return (
    <li className="min-w-0 text-[13px]">
      {/*
        Phone: name on line 1, amount + actions on line 2 so Edit/Delete
        never clip. From sm up, keep the denser single row.
      */}
      <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={cn(
              "shrink-0 text-[10px] font-semibold uppercase tracking-wide",
              line.source === "forecast"
                ? "text-[var(--color-accent)]"
                : "text-[var(--color-muted)]",
            )}
          >
            {line.source === "forecast" ? "Plan" : "Historic"}
          </span>
          <span className="min-w-0 truncate" title={line.name}>
            {line.name}
          </span>
        </span>
        <span className="flex min-w-0 items-center justify-between gap-2 sm:justify-end">
          <span
            className={cn(
              "tabular font-medium whitespace-nowrap",
              income
                ? "text-[var(--color-positive)]"
                : "text-[var(--color-negative)]",
            )}
          >
            {income ? "+" : "−"}
            {gbp(Math.abs(line.amount), 2)}
          </span>
          {actions}
        </span>
      </div>
    </li>
  );
}

function LineGroup({
  title,
  lines,
  onEdit,
  onDelete,
}: {
  title: string;
  lines: DayLine[];
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
}) {
  if (lines.length === 0) return null;
  return (
    <div className="mt-2.5">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
        {title}
      </p>
      <ul className="space-y-1.5">
        {lines.map((line) => (
          <LineRow
            key={`${line.source}-${line.id}`}
            line={line}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </div>
  );
}

export function CalendarDayAgenda({
  date,
  txns,
  events,
  editableForecastIds,
  onAdd,
  onEditForecast,
  onDeleteForecast,
  compact,
}: {
  date: string;
  txns: BankTransaction[];
  events: PlannedDayEvent[];
  editableForecastIds?: ReadonlySet<string>;
  onAdd?: (date: string) => void;
  onEditForecast?: (itemId: string, date: string) => void;
  onDeleteForecast?: (itemId: string, date: string) => void;
  compact?: boolean;
}) {
  const lines = dayLines(txns, events, editableForecastIds);
  const income = lines.filter((l) => l.amount >= 0);
  const spend = lines.filter((l) => l.amount < 0);
  const empty = lines.length === 0;
  const onEdit = onEditForecast
    ? (id: string) => onEditForecast(id, date)
    : undefined;
  const onDelete = onDeleteForecast
    ? (id: string) => onDeleteForecast(id, date)
    : undefined;

  return (
    <div className="cf-day-agenda min-w-0">
      <p className="text-[13px] font-semibold tracking-tight">
        {formatDate(date)}
      </p>
      {empty ? (
        <EmptyHint className="mt-2">
          Nothing moved on this day.
        </EmptyHint>
      ) : (
        <>
          <LineGroup title="Income" lines={income} onEdit={onEdit} onDelete={onDelete} />
          <LineGroup title="Spend" lines={spend} onEdit={onEdit} onDelete={onDelete} />
        </>
      )}
      {onAdd ? (
        <Button
          variant="ghost"
          size="sm"
          className={cn("-ml-3", compact ? "mt-1.5" : "mt-2")}
          onClick={() => onAdd(date)}
        >
          Add to plan
        </Button>
      ) : null}
    </div>
  );
}
