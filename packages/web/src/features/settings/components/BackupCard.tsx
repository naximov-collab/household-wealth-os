import type { RefObject } from "react";
import { Field, inputClass } from "@/shared/FormFields";
import { Button, Card, CardHeader } from "@/shared/ui";

const fileInputClass =
  "mt-1 block w-full min-w-0 text-sm text-[var(--color-ink-secondary)] file:mr-3 file:rounded-[var(--radius-md)] file:border-0 file:bg-[var(--color-surface-muted)] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-50";

export function BackupCard({
  passphrase,
  onPassphraseChange,
  restorePass,
  onRestorePassChange,
  fileRef,
  isReadOnly,
  busy,
  message,
  error,
  onExport,
  onImportFile,
}: {
  passphrase: string;
  onPassphraseChange: (v: string) => void;
  restorePass: string;
  onRestorePassChange: (v: string) => void;
  fileRef: RefObject<HTMLInputElement | null>;
  isReadOnly: boolean;
  busy: boolean;
  message: string | null;
  error: string | null;
  onExport: () => void;
  onImportFile: (file: File) => void;
}) {
  return (
    <Card className="mb-4 max-w-xl">
      <CardHeader
        title="Encrypted backup"
        meta="Locked with a passphrase that never leaves this device"
      />
      <p className="mb-3 text-sm text-[var(--color-muted)]">
        Downloads your Live data — markets, property, debts, share plans,
        private holdings, crypto, cashflow, and tax — as one file. Without the
        passphrase the file cannot be read.
      </p>
      <Field
        label="Passphrase"
        hint="At least 8 characters. You need it again to restore"
      >
        <input
          type="password"
          className={inputClass}
          autoComplete="new-password"
          value={passphrase}
          onChange={(e) => onPassphraseChange(e.target.value)}
          disabled={isReadOnly || busy}
        />
      </Field>
      <Button
        className="mt-3"
        disabled={isReadOnly || busy || passphrase.length < 8}
        onClick={onExport}
      >
        Download backup
      </Button>

      <div className="my-5 h-px bg-[var(--color-line)]" />

      <Field
        label="Backup passphrase"
        hint="The passphrase used when the backup was made"
      >
        <input
          type="password"
          className={inputClass}
          autoComplete="off"
          value={restorePass}
          onChange={(e) => onRestorePassChange(e.target.value)}
          disabled={isReadOnly || busy}
        />
      </Field>
      <Field
        label="Backup file"
        className="mt-3"
        hint="Choosing a file starts the restore straight away"
      >
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className={fileInputClass}
          disabled={isReadOnly || busy || restorePass.length < 8}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportFile(f);
          }}
        />
      </Field>
      {message ? (
        <p className="mt-3 text-sm text-[var(--color-positive)]" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-[var(--color-negative)]" role="alert">
          {error}
        </p>
      ) : null}
      {isReadOnly ? (
        <p className="mt-2 text-xs text-[var(--color-warn)]">
          Switch to Live to back up or restore.
        </p>
      ) : null}
    </Card>
  );
}
