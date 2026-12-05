import { useState } from "react";
import type { SolarRoiMonthResult } from "@investment-tracker/core";
import { Button, Chip } from "@/shared/ui";
import { gbpPrecise } from "@/shared/format";

function sourceLabel(s: string): string {
  switch (s) {
    case "same_month":
      return "Same month before the install";
    case "season_average":
      return "Average for the season before the install";
    case "all_preinstall_average":
      return "Average of every month before the install";
    default:
      return "—";
  }
}

const th = "py-2 pr-2 font-semibold";
const td = "py-2 pr-2 tabular-nums";

export function EnergyMonthTable({
  months,
  isReadOnly,
  onEdit,
  onRemove,
}: {
  months: SolarRoiMonthResult[];
  isReadOnly: boolean;
  onEdit: (month: string) => void;
  onRemove: (month: string) => void;
}) {
  const rows = [...months].reverse();
  const [showAll, setShowAll] = useState(false);
  const PHONE_MONTHS = 6;
  const phoneRows = showAll ? rows : rows.slice(0, PHONE_MONTHS);
  const saveTone = (v: number | null) =>
    v == null ? "" : v >= 0 ? "text-[var(--color-positive)]" : "text-[var(--color-negative)]";
  return (
    <>
    {/* Phone: one card per month with the figures that answer "did it pay?". */}
    <ul className="space-y-2 md:hidden">
      {phoneRows.map((m) => (
        <li key={m.month} className="rounded-[var(--radius-md)] border border-[var(--color-line)] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">{m.month}</p>
            {m.phase === "pre_install" ? <Chip>Before</Chip> : <Chip tone="accent">After</Chip>}
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-[var(--color-muted)]">Net bill</dt>
            <dd className="text-right font-medium tabular-nums">{gbpPrecise(m.actualNet)}</dd>
            <dt className="text-[var(--color-muted)]">Without solar</dt>
            <dd className="text-right tabular-nums">{m.baselineInflated != null ? gbpPrecise(m.baselineInflated) : "—"}</dd>
            <dt className="text-[var(--color-muted)]">Saving</dt>
            <dd className={`text-right font-medium tabular-nums ${saveTone(m.saving)}`}>{m.saving != null ? gbpPrecise(m.saving) : "—"}</dd>
            <dt className="text-[var(--color-muted)]">Saved so far</dt>
            <dd className="text-right tabular-nums">{m.cumulativeSaving != null ? gbpPrecise(m.cumulativeSaving) : "—"}</dd>
          </dl>
          <p className="mt-1.5 text-xs text-[var(--color-muted)]">
            Import {m.importGbp != null ? gbpPrecise(m.importGbp) : "—"} · Gas {m.gasGbp != null ? gbpPrecise(m.gasGbp) : "—"} · Export {m.exportGbp != null ? gbpPrecise(m.exportGbp) : "—"}
          </p>
          {!isReadOnly ? (
            <div className="mt-1 flex gap-1">
              <Button variant="ghost" size="sm" aria-label={`Edit ${m.month}`} onClick={() => onEdit(m.month)}>Edit</Button>
              <Button variant="ghost" size="sm" className="text-[var(--color-negative)] hover:text-[var(--color-negative)]" aria-label={`Delete ${m.month}`} onClick={() => onRemove(m.month)}>Delete</Button>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
    {rows.length > PHONE_MONTHS ? (
      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-[var(--color-ink-secondary)] md:hidden"
      >
        {showAll ? "Show the latest six" : `Show all ${rows.length} months`}
      </button>
    ) : null}
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--color-line)] text-[11px] tracking-wide text-[var(--color-muted)] uppercase">
            <th className={th}>Month</th>
            <th className={th}>Solar</th>
            <th className={`${th} text-right`}>Import</th>
            <th className={`${th} text-right`}>Gas</th>
            <th className={`${th} text-right`}>Export</th>
            <th className={`${th} text-right`}>Net bill</th>
            <th className={`${th} text-right`}>Without solar</th>
            <th className={`${th} text-right`}>Saving</th>
            <th className={`${th} text-right`}>Saved so far</th>
            <th className="py-2 font-semibold">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.month} className="border-b border-[var(--color-line)]/70">
              <td className={`${td} font-medium`}>{m.month}</td>
              <td className="py-2 pr-2">
                {m.phase === "pre_install" ? (
                  <Chip>Before</Chip>
                ) : (
                  <Chip tone="accent">After</Chip>
                )}
              </td>
              <td className={`${td} text-right`}>
                {m.importGbp != null ? gbpPrecise(m.importGbp) : "—"}
              </td>
              <td className={`${td} text-right`}>
                {m.gasGbp != null ? gbpPrecise(m.gasGbp) : "—"}
              </td>
              <td className={`${td} text-right`}>
                {m.exportGbp != null ? gbpPrecise(m.exportGbp) : "—"}
              </td>
              <td className={`${td} text-right font-medium`}>
                {gbpPrecise(m.actualNet)}
              </td>
              <td
                className={`${td} text-right text-[var(--color-muted)]`}
                title={sourceLabel(m.baselineSource)}
              >
                {m.baselineInflated != null
                  ? gbpPrecise(m.baselineInflated)
                  : "—"}
              </td>
              <td
                className={`${td} text-right font-medium ${
                  m.saving != null && m.saving >= 0
                    ? "text-[var(--color-positive)]"
                    : m.saving != null
                      ? "text-[var(--color-negative)]"
                      : ""
                }`}
              >
                {m.saving != null ? gbpPrecise(m.saving) : "—"}
              </td>
              <td className={`${td} text-right`}>
                {m.cumulativeSaving != null
                  ? gbpPrecise(m.cumulativeSaving)
                  : "—"}
              </td>
              <td className="py-2 text-right">
                {!isReadOnly ? (
                  <span className="inline-flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Edit ${m.month}`}
                      onClick={() => onEdit(m.month)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[var(--color-negative)] hover:text-[var(--color-negative)]"
                      aria-label={`Delete ${m.month}`}
                      onClick={() => onRemove(m.month)}
                    >
                      Delete
                    </Button>
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}
