/** Step 2 on Bank accounts: pick an account, then choose a statement CSV. */

import type { RefObject } from "react";
import { Link } from "react-router-dom";
import type { BankAccount } from "@investment-tracker/core";
import {
  BankCsvImportPanel,
  importJobToPanel,
  isBankCsvBusy,
} from "@/features/banking/components/BankCsvImportPanel";
import type { BankCsvImportJob } from "@/features/banking/lib/runBankCsvImport";
import { ACCOUNT_TYPES } from "@/features/banking/components/AccountForm";
import { Field, selectClass } from "@/shared/FormFields";
import { Button, Card, CardHeader, EmptyHint, InfoTip } from "@/shared/ui";
import { IconUpload } from "@/shared/icons";

function accountTypeLabel(type: BankAccount["type"]): string {
  return ACCOUNT_TYPES.find((t) => t.id === type)?.label ?? type;
}

export function StatementImportCard({
  isReadOnly,
  accounts,
  importableAccounts,
  csvAccountId,
  onAccountChange,
  csvImport,
  onDismissImport,
  onCsv,
  fileRef,
  message,
  error,
}: {
  isReadOnly: boolean;
  accounts: BankAccount[];
  importableAccounts: BankAccount[];
  csvAccountId: string;
  onAccountChange: (id: string) => void;
  csvImport: BankCsvImportJob;
  onDismissImport: () => void;
  onCsv: (file: File) => void;
  fileRef: RefObject<HTMLInputElement | null>;
  message: string | null;
  error: string | null;
}) {
  const busy = isBankCsvBusy(csvImport.phase);
  const target = accounts.find((a) => a.id === csvAccountId);
  return (
    <Card>
      <CardHeader
        title="Import statement"
        meta="Pick the account first · every row is tagged to it"
        info={
          <InfoTip text="Download a CSV statement from your bank’s app or website (NatWest and Monzo work). Rows already imported are skipped, so re-uploading is safe." />
        }
      />
      {!isReadOnly ? (
        <>
          <Field
            label="Import into account"
            required
            hint={
              csvAccountId ? (
                <>
                  Rows will be tagged to{" "}
                  <strong className="text-[var(--color-ink)]">
                    {target?.label ?? "this account"}
                  </strong>
                  . Wrong account? Change it before choosing a file.
                </>
              ) : (
                <span className="text-[var(--color-warn)]">
                  Choose an account first so each row is tagged to the right
                  bank.
                </span>
              )
            }
          >
            <select
              className={selectClass}
              value={csvAccountId}
              onChange={(e) => onAccountChange(e.target.value)}
            >
              <option value="">Choose an account…</option>
              {importableAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                  {a.institution ? ` · ${a.institution}` : ""} ·{" "}
                  {accountTypeLabel(a.type)}
                </option>
              ))}
            </select>
          </Field>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              variant="secondary"
              disabled={!csvAccountId || busy}
              onClick={() => fileRef.current?.click()}
              className="w-full sm:w-auto"
            >
              <IconUpload size={16} />
              {busy ? "Importing…" : "Choose CSV file"}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              disabled={!csvAccountId || busy}
              className="hidden"
              aria-label="Statement CSV file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onCsv(f);
              }}
            />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
            You can leave this page once the file is chosen; the import keeps
            going and shows its progress beside the Live badge. When it
            finishes, open{" "}
            <Link
              className="font-semibold text-[var(--color-accent)]"
              to="/cashflow/history"
            >
              Categories
            </Link>{" "}
            for that month. Re-uploading a statement is safe — rows already
            imported are skipped. Keep <strong>current account</strong> and{" "}
            <strong>Flex</strong> statements on separate accounts.
          </p>
          <BankCsvImportPanel
            status={importJobToPanel(csvImport)}
            onDismiss={onDismissImport}
          />
          {csvImport.flexHint ? (
            <p className="mt-2 text-xs text-[var(--color-accent)]">
              {csvImport.flexHint}
            </p>
          ) : null}
          {message ? (
            <p role="status" className="mt-2 text-xs text-[var(--color-accent)]">
              {message}
            </p>
          ) : null}
        </>
      ) : (
        <EmptyHint>Switch to Live to import statements.</EmptyHint>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-negative)]">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
