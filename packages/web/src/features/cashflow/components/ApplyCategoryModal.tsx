import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  merchantKey,
  newCategoryId,
  suggestKeyword,
  type BankTransaction,
  type MatchMode,
} from "@investment-tracker/core";
import { CategoryCombobox } from "@/features/banking/components/CategoryCombobox";
import { useCategories } from "@/features/banking/state/CategoryContext";
import {
  Field,
  FormActions,
  FormGrid,
  checkboxClass,
  inputClass,
  selectClass,
} from "@/shared/FormFields";
import { Button, Chip } from "@/shared/ui";
import { cn, formatDate, gbp } from "@/shared/format";

const PREVIEW_LIMIT = 25;

type ApplyScope = "similar" | "this_only";

function ScopeOption({
  checked,
  onSelect,
  title,
  detail,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
}) {
  return (
    <label
      className={cn(
        "flex flex-1 cursor-pointer items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-sm transition-colors sm:py-2.5",
        checked
          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]/60"
          : "border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-accent)]/50",
      )}
    >
      <input
        type="radio"
        name="apply-scope"
        className={cn(checkboxClass, "mt-0.5")}
        checked={checked}
        onChange={onSelect}
      />
      <span>
        <span className="font-semibold">{title}</span>
        <span className="mt-0.5 hidden text-[11px] text-[var(--color-muted)] sm:block">
          {detail}
        </span>
      </span>
    </label>
  );
}

export function ApplyCategoryModal({
  source,
  nextCategory,
  allTxns,
  accountLabel,
  onCancel,
  onApplied,
  persistTxns,
}: {
  source: BankTransaction;
  nextCategory: string;
  allTxns: BankTransaction[];
  accountLabel: (id: string) => string;
  onCancel: () => void;
  onApplied: (msg: string) => void;
  persistTxns: (next: BankTransaction[]) => void;
}) {
  const titleId = useId();
  const { preview, applyCategoryWithPreview, categoryNames, upsertCategory } =
    useCategories();

  const [category, setCategory] = useState(nextCategory);
  const [scope, setScope] = useState<ApplyScope>("similar");
  const [mode, setMode] = useState<MatchMode>("merchant");
  const [pattern, setPattern] = useState(() =>
    suggestKeyword(source.description),
  );
  const [saveAsRule, setSaveAsRule] = useState(true);
  // The category was just chosen in the row; show it as a summary until
  // the household asks to change it, so the sheet stays short on a phone.
  const [editCategory, setEditCategory] = useState(false);

  // One-off applies should not train future rules by default
  useEffect(() => {
    if (scope === "this_only") setSaveAsRule(false);
    else setSaveAsRule(true);
  }, [scope]);

  const onlySource = scope === "this_only";

  const p = useMemo(
    () => preview(allTxns, source, category, mode, pattern),
    [allTxns, source, category, mode, pattern, preview],
  );

  const applyCount = onlySource ? 1 : p.matchCount;
  const willChange = onlySource
    ? (source.category ?? "Other") === category
      ? 0
      : 1
    : p.willChange;
  const alreadyCategory = onlySource
    ? (source.category ?? "Other") === category
      ? 1
      : 0
    : p.alreadyCategory;

  const sample = onlySource ? [source] : p.matches.slice(0, PREVIEW_LIMIT);

  function newCategory(name: string) {
    upsertCategory({
      id: newCategoryId(),
      name,
      kindOut: "discretionary",
      kindIn: "income",
      keywords: [],
    });
  }

  function confirm() {
    const { preview: result } = applyCategoryWithPreview({
      txns: allTxns,
      source,
      category,
      mode,
      pattern,
      saveAsRule: onlySource ? false : saveAsRule,
      onlySource,
      persistTxns,
    });
    const n = onlySource ? 1 : result.matchCount;
    onApplied(
      `Category applied to ${n} transaction${n === 1 ? "" : "s"}` +
        (!onlySource && saveAsRule ? " · rule saved" : ""),
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-ink)]/30 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id={titleId}
          className="text-[15px] font-semibold tracking-tight text-[var(--color-ink)]"
        >
          Apply a category
        </h2>
        <p className="mt-0.5 hidden text-xs text-[var(--color-muted)] sm:block">
          For this transaction alone or every one like it. Save a rule and
          future statements are tagged for you.
        </p>
        <p className="mt-3 mb-3 text-xs text-[var(--color-muted)] sm:mt-4 sm:text-sm">
          Starting from{" "}
          <strong className="text-[var(--color-ink)]">
            {source.description}
          </strong>{" "}
          · {formatDate(source.date)} · {gbp(source.amount, 2)}
        </p>

        <fieldset className="mb-3 sm:mb-4">
          <legend className="mb-2 text-xs font-medium text-[var(--color-muted)]">
            Apply to
          </legend>
          <div className="flex flex-col gap-2 sm:flex-row">
            <ScopeOption
              checked={onlySource}
              onSelect={() => setScope("this_only")}
              title="This transaction only"
              detail="Every other transaction stays as it is"
            />
            <ScopeOption
              checked={!onlySource}
              onSelect={() => setScope("similar")}
              title="Every similar transaction"
              detail="Same merchant, exact text, or keyword · optionally saved as a rule"
            />
          </div>
        </fieldset>

        <FormGrid>
          {editCategory ? (
            <Field label="Category">
              <CategoryCombobox
                value={category}
                options={categoryNames}
                compact={false}
                fluid
                onChange={(next, meta) => {
                  if (meta.created) newCategory(next);
                  setCategory(next);
                  setEditCategory(false);
                }}
                onCreate={newCategory}
              />
            </Field>
          ) : (
            <div className="flex min-h-10 items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface-muted)]/60 px-3 py-1.5 text-sm">
              <span className="min-w-0 truncate">
                <span className="text-xs text-[var(--color-muted)]">Category </span>
                <strong className="text-[var(--color-ink)]">{category}</strong>
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="!min-h-8 shrink-0 !px-2"
                onClick={() => setEditCategory(true)}
              >
                Change
              </Button>
            </div>
          )}
          {!onlySource ? (
            <Field label="Match similar by">
              <select
                className={selectClass}
                value={mode}
                onChange={(e) => {
                  const m = e.target.value as MatchMode;
                  setMode(m);
                  if (m === "merchant") {
                    setPattern(merchantKey(source.description));
                  } else if (m === "exact") {
                    setPattern(source.description);
                  } else {
                    setPattern(suggestKeyword(source.description));
                  }
                }}
              >
                <option value="merchant">
                  Same merchant (ignores reference numbers)
                </option>
                <option value="exact">Exact description only</option>
                <option value="keyword">Contains a keyword</option>
              </select>
            </Field>
          ) : (
            <div className="flex items-end text-xs text-[var(--color-muted)] sm:pb-2">
              Only this transaction changes.
            </div>
          )}
          {!onlySource && mode === "keyword" ? (
            <Field label="Keyword" className="sm:col-span-2">
              <input
                className={inputClass}
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="e.g. waitrose"
              />
            </Field>
          ) : null}
          {!onlySource && mode !== "keyword" ? (
            <div className="sm:col-span-2 rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] px-3 py-1.5 text-xs text-[var(--color-muted)] sm:py-2">
              Matching on{" "}
              <span className="font-mono text-[var(--color-ink)]">
                {p.pattern}
              </span>
            </div>
          ) : null}
        </FormGrid>

        <div className="mt-3 flex flex-wrap gap-2 text-sm sm:mt-4">
          <Chip tone="accent">
            {applyCount}{" "}
            {onlySource ? "transaction" : `match${applyCount === 1 ? "" : "es"}`}
          </Chip>
          <Chip tone="warn">{willChange} will change</Chip>
          <Chip tone="neutral">
            {alreadyCategory} already “{category}”
          </Chip>
        </div>

        {!onlySource ? (
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
            <input
              type="checkbox"
              className={checkboxClass}
              checked={saveAsRule}
              onChange={(e) => setSaveAsRule(e.target.checked)}
            />
            Save as a rule so future statements are tagged the same way
          </label>
        ) : (
          <p className="mt-3 text-xs text-[var(--color-muted)]">
            One-off change. No rule is saved, so future statements are not
            affected.
          </p>
        )}

        {/* Phone: stacked preview rows (the wide table scrolled sideways) */}
        <ul className="mt-3 max-h-32 divide-y divide-[var(--color-line)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-line)] text-sm sm:hidden">
          {sample.map((t) => (
            <li
              key={t.id}
              className={cn(
                "px-3 py-2",
                t.id === source.id && "bg-[var(--color-accent-soft)]/60",
              )}
            >
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{t.description}</span>
                <span className="shrink-0 tabular">{gbp(t.amount, 2)}</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--color-muted)]">
                {formatDate(t.date)} · {accountLabel(t.accountId)} ·{" "}
                {t.category ?? "Other"}
                {(t.category ?? "Other") !== category ? (
                  <span className="text-[var(--color-accent)]"> → {category}</span>
                ) : null}
              </div>
            </li>
          ))}
          {!onlySource && p.matchCount > PREVIEW_LIMIT ? (
            <li className="px-3 py-1.5 text-[11px] text-[var(--color-muted)]">
              Showing {PREVIEW_LIMIT} of {p.matchCount} matches. All of them
              change when you apply.
            </li>
          ) : null}
        </ul>

        <div className="mt-3 hidden max-h-56 overflow-x-auto overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-line)] sm:block">
          <table className="w-full min-w-[28rem] text-left text-xs sm:text-sm">
            <thead className="sticky top-0 bg-[var(--color-canvas)] text-[11px] text-[var(--color-muted)]">
              <tr>
                <th className="px-2 py-1.5">Date</th>
                <th className="px-2 py-1.5">Account</th>
                <th className="px-2 py-1.5">Description</th>
                <th className="px-2 py-1.5">Category</th>
                <th className="px-2 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {sample.map((t) => (
                <tr
                  key={t.id}
                  className={cn(
                    "border-t border-[var(--color-line)]",
                    t.id === source.id && "bg-[var(--color-accent-soft)]/60",
                  )}
                >
                  <td className="px-2 py-1 whitespace-nowrap">
                    {formatDate(t.date)}
                  </td>
                  <td className="px-2 py-1">{accountLabel(t.accountId)}</td>
                  <td
                    className="max-w-[12rem] truncate px-2 py-1"
                    title={t.description}
                  >
                    {t.description}
                  </td>
                  <td className="px-2 py-1 text-[var(--color-muted)]">
                    {t.category ?? "Other"}
                    {(t.category ?? "Other") !== category ? (
                      <span className="text-[var(--color-accent)]">
                        {" "}→ {category}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-2 py-1 text-right tabular">
                    {gbp(t.amount, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!onlySource && p.matchCount > PREVIEW_LIMIT ? (
            <p className="border-t border-[var(--color-line)] px-2 py-1.5 text-[11px] text-[var(--color-muted)]">
              Showing {PREVIEW_LIMIT} of {p.matchCount} matches. All of them
              change when you apply.
            </p>
          ) : null}
        </div>

        <FormActions sticky>
          {/* Side by side on a phone so the sheet stays one screen tall;
              Apply gets the wider column so "Apply to N transactions" fits on one line */}
          <div className="grid w-full grid-cols-[2fr_3fr] gap-2 sm:flex sm:w-auto">
            <Button variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button onClick={confirm}>
              Apply to {applyCount} transaction{applyCount === 1 ? "" : "s"}
            </Button>
          </div>
        </FormActions>
      </div>
    </div>,
    document.body,
  );
}
