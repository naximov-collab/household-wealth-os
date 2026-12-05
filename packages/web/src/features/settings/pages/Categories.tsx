import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  builtinCategoryDefs,
  newCategoryId,
  orphanCategoryNames,
  remapCategoryLabels,
  type CashflowKind,
  type CategoryMoveResult,
} from "@investment-tracker/core";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCategories } from "@/features/banking/state/CategoryContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import {
  BuiltinCategoriesCard,
  CustomCategoriesCard,
  LearnedRulesCard,
  OrphanCategoriesCard,
} from "@/features/settings/components/CategoryBookPanels";
import { CategoryEditForm } from "@/features/settings/components/CategoryEditForm";
import {
  CategoryMoveDialog,
  outcomeMessage,
  usageHint,
  type CategoryMoveMode,
} from "@/features/settings/components/CategoryMoveDialog";
import { Button, Card, InfoTip, PageHeader } from "@/shared/ui";

type MoveState = {
  mode: CategoryMoveMode;
  id: string | null;
  sourceName: string;
  target: string;
};

export function CategoriesPage() {
  const {
    book,
    isReadOnly,
    categoryNames,
    upsertCategory,
    renameCategory,
    mergeCategory,
    deleteCategoryMoving,
    remapOrphanCategory,
    updateBuiltinKeywords,
    removeRule,
  } = useCategories();
  const { book: banking, replaceTransactions } = useBanking();
  const { book: cashflow, replaceBook } = useCashflow();

  const builtins = useMemo(() => builtinCategoryDefs(book), [book]);
  const orphans = useMemo(
    () => orphanCategoryNames(book, banking.transactions),
    [book, banking.transactions],
  );

  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kindOut, setKindOut] = useState<CashflowKind>("discretionary");
  const [kindIn, setKindIn] = useState<CashflowKind>("income");
  const [keywordsText, setKeywordsText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [move, setMove] = useState<MoveState | null>(null);

  function applyMoveResult(result: CategoryMoveResult | null) {
    if (!result || result.outcome === "noop") {
      setMsg("No category change.");
      return;
    }
    const tx = remapCategoryLabels(
      banking.transactions,
      result.from,
      result.to,
    );
    if (tx.changed) replaceTransactions(tx.rows);
    const plans = remapCategoryLabels(cashflow.items, result.from, result.to);
    if (plans.changed) {
      replaceBook({ ...cashflow, items: plans.rows });
    }
    setMsg(
      outcomeMessage(
        result.outcome,
        result.from,
        result.to,
        tx.changed,
        plans.changed,
      ),
    );
  }

  function startNew() {
    setMove(null);
    setEditId("new");
    setName("");
    setKindOut("discretionary");
    setKindIn("income");
    setKeywordsText("");
  }

  function startEditCustom(id: string) {
    const c = book.custom.find((x) => x.id === id);
    if (!c) return;
    setMove(null);
    setEditId(c.id);
    setName(c.name);
    setKindOut(c.kindOut);
    setKindIn(c.kindIn);
    setKeywordsText(c.keywords.join(", "));
  }

  function startEditBuiltin(catName: string) {
    const b = builtins.find((x) => x.name === catName);
    if (!b) return;
    setMove(null);
    setEditId(b.id);
    setName(b.name);
    setKindOut(b.kindOut);
    setKindIn(b.kindIn);
    setKeywordsText(b.keywords.join(", "));
  }

  function openMove(
    mode: CategoryMoveMode,
    id: string | null,
    sourceName: string,
  ) {
    setEditId(null);
    const options = categoryNames.filter(
      (n) => n.trim().toLowerCase() !== sourceName.trim().toLowerCase(),
    );
    const customPeers = book.custom
      .map((c) => c.name)
      .filter(
        (n) => n.trim().toLowerCase() !== sourceName.trim().toLowerCase(),
      );
    const preferred =
      mode === "merge"
        ? (customPeers[0] ??
          options.find((n) => n === "Other") ??
          options[0] ??
          "Other")
        : (options.find((n) => n === "Other") ?? options[0] ?? "Other");
    setMove({
      mode,
      id,
      sourceName,
      target: preferred,
    });
  }

  function parseKeywords(text: string): string[] {
    return text
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function save() {
    if (isReadOnly || !name.trim()) return;
    const keywords = parseKeywords(keywordsText);
    if (editId?.startsWith("builtin-")) {
      updateBuiltinKeywords(name, keywords);
      setMsg(`Keywords for “${name}” saved. New imports use them.`);
      setEditId(null);
      return;
    }

    const nextName = name.trim();
    if (editId && editId !== "new") {
      const existing = book.custom.find((c) => c.id === editId);
      if (existing && existing.name !== nextName) {
        const result = renameCategory(editId, nextName);
        applyMoveResult(result);
        if (result?.outcome === "renamed") {
          upsertCategory({
            id: editId,
            name: nextName,
            kindOut,
            kindIn,
            keywords,
          });
        }
        setEditId(null);
        return;
      }
      upsertCategory({
        id: editId,
        name: nextName,
        kindOut,
        kindIn,
        keywords,
      });
      setMsg(`Category “${nextName}” saved.`);
      setEditId(null);
      return;
    }

    upsertCategory({
      id: newCategoryId(),
      name: nextName,
      kindOut,
      kindIn,
      keywords,
    });
    setMsg(`Category “${nextName}” created.`);
    setEditId(null);
  }

  function confirmMove() {
    if (!move || isReadOnly) return;
    let result: CategoryMoveResult | null = null;
    if (move.mode === "merge" && move.id) {
      result = mergeCategory(move.id, move.target);
    } else if (move.mode === "delete" && move.id) {
      result = deleteCategoryMoving(move.id, move.target);
    } else if (move.mode === "orphan") {
      result = remapOrphanCategory(move.sourceName, move.target);
    }
    applyMoveResult(result);
    setMove(null);
  }

  const moveTargets = move
    ? categoryNames.filter(
        (n) =>
          n.trim().toLowerCase() !== move.sourceName.trim().toLowerCase(),
      )
    : [];

  return (
    <div>
      <PageHeader
        title="Spend categories"
        subtitle="Add, rename, merge or delete categories. Matched rows move with them."
        actions={
          <>
            <Link to="/cashflow/history">
              <Button variant="secondary" size="sm">
                Open Categories
              </Button>
            </Link>
            <Link to="/settings">
              <Button variant="secondary" size="sm">
                Settings
              </Button>
            </Link>
          </>
        }
      />

      <Card className="mb-5 border-[var(--color-accent)]/20 bg-[var(--color-wash-accent)] shadow-none">
        <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">
          <strong>Keywords</strong> <InfoTip term="keywordTagging" /> match the
          merchant text when a statement is imported and when you re-run rules.
          Renaming or merging a category retags every matching transaction and
          plan line. Deleting asks where those rows should go.
        </p>
      </Card>

      {msg ? (
        <p
          role="status"
          className="mb-3 text-sm font-medium text-[var(--color-accent)]"
        >
          {msg}
        </p>
      ) : null}

      {!isReadOnly ? (
        <div className="mb-5">
          <Button onClick={startNew}>Add category</Button>
        </div>
      ) : null}

      {move && !isReadOnly ? (
        <CategoryMoveDialog
          mode={move.mode}
          sourceName={move.sourceName}
          targetOptions={moveTargets}
          target={move.target}
          onTargetChange={(v) => setMove({ ...move, target: v })}
          txnCount={usageHint(banking.transactions, move.sourceName)}
          planCount={usageHint(cashflow.items, move.sourceName)}
          onCancel={() => setMove(null)}
          onConfirm={confirmMove}
        />
      ) : null}

      {editId && !isReadOnly ? (
        <CategoryEditForm
          editId={editId}
          name={name}
          kindOut={kindOut}
          kindIn={kindIn}
          keywordsText={keywordsText}
          onName={setName}
          onKindOut={setKindOut}
          onKindIn={setKindIn}
          onKeywords={setKeywordsText}
          onCancel={() => setEditId(null)}
          onSave={save}
        />
      ) : null}

      <CustomCategoriesCard
        custom={book.custom}
        transactions={banking.transactions}
        isReadOnly={isReadOnly}
        onEdit={startEditCustom}
        onMerge={(id, n) => openMove("merge", id, n)}
        onDelete={(id, n) => openMove("delete", id, n)}
      />

      {!isReadOnly ? (
        <OrphanCategoriesCard
          orphans={orphans}
          onTidy={(n) => openMove("orphan", null, n)}
        />
      ) : null}

      <LearnedRulesCard
        book={book}
        isReadOnly={isReadOnly}
        onRemoveRule={removeRule}
      />

      <BuiltinCategoriesCard
        builtins={builtins}
        isReadOnly={isReadOnly}
        onEdit={startEditBuiltin}
      />
    </div>
  );
}
