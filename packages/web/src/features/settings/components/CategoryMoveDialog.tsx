import {
  countCategoryLabels,
  type CategoryMoveOutcome,
} from "@investment-tracker/core";
import {
  Field,
  FormActions,
  FormGrid,
  selectClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";

export type CategoryMoveMode = "merge" | "delete" | "orphan";

type Props = {
  mode: CategoryMoveMode;
  sourceName: string;
  /** Names the user can move into (excludes source). */
  targetOptions: string[];
  target: string;
  onTargetChange: (v: string) => void;
  txnCount: number;
  planCount: number;
  onCancel: () => void;
  onConfirm: () => void;
};

function modeCopy(
  mode: CategoryMoveMode,
  sourceName: string,
): { title: string; meta: string; confirm: string } {
  if (mode === "merge") {
    return {
      title: `Merge “${sourceName}”`,
      meta: "Keywords combine · transactions move · duplicate removed",
      confirm: "Merge category",
    };
  }
  if (mode === "orphan") {
    return {
      title: `Tidy “${sourceName}”`,
      meta: "Move transactions tagged with this stray name into a real category",
      confirm: "Move transactions",
    };
  }
  return {
    title: `Delete “${sourceName}”`,
    meta: "Choose where matched transactions and learned rules should go",
    confirm: "Delete category",
  };
}

export function CategoryMoveDialog({
  mode,
  sourceName,
  targetOptions,
  target,
  onTargetChange,
  txnCount,
  planCount,
  onCancel,
  onConfirm,
}: Props) {
  const copy = modeCopy(mode, sourceName);
  return (
    <Card className="mb-5 border-[var(--color-negative)]/25">
      <CardHeader title={copy.title} meta={copy.meta} />
      <FormGrid>
        <Field
          label="Move to"
          required
          hint={
            txnCount || planCount
              ? `${txnCount} transaction${txnCount === 1 ? "" : "s"}${
                  planCount
                    ? ` · ${planCount} plan line${planCount === 1 ? "" : "s"}`
                    : ""
                } will be retagged`
              : "No transactions currently use this name"
          }
        >
          <select
            className={selectClass}
            value={target}
            onChange={(e) => onTargetChange(e.target.value)}
          >
            {targetOptions.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      </FormGrid>
      <FormActions>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          onClick={onConfirm}
          disabled={!target || target === sourceName}
          className={
            mode === "delete"
              ? "bg-[var(--color-negative)] hover:bg-[var(--color-negative)]"
              : undefined
          }
        >
          {copy.confirm}
        </Button>
      </FormActions>
    </Card>
  );
}

export function usageHint(
  rows: { category?: string }[],
  name: string,
): number {
  return countCategoryLabels(rows, name);
}

export function outcomeMessage(
  outcome: CategoryMoveOutcome,
  from: string,
  to: string,
  txnsChanged: number,
  plansChanged: number,
): string {
  const moved =
    txnsChanged || plansChanged
      ? ` Moved ${txnsChanged} transaction${txnsChanged === 1 ? "" : "s"}${
          plansChanged
            ? ` and ${plansChanged} plan line${plansChanged === 1 ? "" : "s"}`
            : ""
        }.`
      : "";
  if (outcome === "merged") {
    return `Merged “${from}” into “${to}”.${moved}`;
  }
  if (outcome === "deleted") {
    return `Deleted “${from}”. Matched rows now use “${to}”.${moved}`;
  }
  if (outcome === "renamed") {
    return `Renamed “${from}” to “${to}”.${moved}`;
  }
  return "No category change.";
}
