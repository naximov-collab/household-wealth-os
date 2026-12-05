import type { DiskSyncStatus } from "@/features/sync/syncKeys";
import { describeSave, sectionLabel } from "@/features/sync/saveLog";
import { formatRecordedAt } from "@/shared/format";
import { Button, Card, CardHeader, Chip } from "@/shared/ui";

const PROD = import.meta.env.PROD;

export function SharedSyncCard({
  disk,
  busy,
  isDemo,
  onPush,
  onPull,
}: {
  disk: DiskSyncStatus;
  busy: boolean;
  isDemo: boolean;
  onPush: () => void;
  onPull: () => void;
}) {
  const connected = disk.available && disk.multiDevice;
  return (
    <Card className="mb-4 max-w-xl">
      <CardHeader
        title="Shared Live sync"
        meta={
          PROD
            ? "All signed-in devices share one encrypted household copy"
            : "One shared file on this PC, over home Wi‑Fi or Tailscale"
        }
      />
      <p className="mb-3 text-sm leading-relaxed text-[var(--color-muted)]">
        {PROD ? (
          <>
            Once signed in, this browser encrypts Live data before sending it
            to the household store, so every phone and PC signed in as Alex or
            Sam sees the same figures. Demo stays on this device. The small
            mark next to Live data shows when this device is saving or needs a
            retry.
          </>
        ) : (
          <>
            While the desktop server runs on the PC, every browser that opens
            this app reads and writes the <strong>same file</strong> on disk.
            Edits from a phone appear on the desktop within a few seconds, and
            the other way round.
          </>
        )}
      </p>
      <dl className="mb-3 space-y-1.5 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--color-muted)]">Shared store</dt>
          <dd>
            <Chip tone={connected ? "positive" : "warn"}>
              {connected
                ? "Connected · all devices"
                : disk.available
                  ? "Connected"
                  : "Not connected"}
            </Chip>
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-3">
          <dt className="text-[var(--color-muted)]">This browser</dt>
          <dd className="break-all text-left font-mono text-[11px] font-medium sm:text-right">
            {disk.origin || window.location.origin}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-[var(--color-muted)]">
            {PROD ? "Household store" : "Shared file"}
          </dt>
          <dd className="break-all font-mono text-[11px] text-[var(--color-ink)]">
            {disk.path ??
              (PROD ? "Encrypted in the cloud" : "Shared file on this PC")}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--color-muted)]">Last saved</dt>
          <dd className="text-xs">
            {formatRecordedAt(disk.updatedAt)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--color-muted)]">Sections saved</dt>
          <dd className="tabular font-medium">{disk.bagCount}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--color-muted)]">Last checked</dt>
          <dd className="text-xs">
            {formatRecordedAt(disk.lastPollAt)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--color-muted)]">This device</dt>
          <dd className="text-xs">
            {disk.dirty ? "Has unsaved changes" : "Up to date"}
          </dd>
        </div>
      </dl>
      {disk.saveLog.length > 0 ? (
        <details className="mb-3 text-xs">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
            Recent saves from this device
          </summary>
          <p className="mb-2 text-[var(--color-muted)]">
            How long each save took and what set it off. Slow parts are named:
            prepare and apply happen on this device, upload is the network.
          </p>
          <ol className="space-y-1.5">
            {disk.saveLog.map((e) => (
              <li key={e.at} className="flex flex-col gap-0.5 border-t border-[var(--color-line)] pt-1.5">
                <span className="flex justify-between gap-3">
                  <span className="tabular text-[var(--color-muted)]">
                    {new Date(e.at).toLocaleTimeString("en-GB")}
                  </span>
                  <span className={e.ok ? "tabular" : "tabular text-[var(--color-warn)]"}>
                    {e.ok ? describeSave(e) : `Failed · ${describeSave(e)}`}
                  </span>
                </span>
                <span className="text-[var(--color-muted)]">
                  {e.sections.length > 0
                    ? e.sections.slice(0, 4).map(sectionLabel).join(", ") +
                      (e.sections.length > 4 ? ` +${e.sections.length - 4}` : "")
                    : "Retry or catch-up"}
                  {e.kb ? ` · ${e.kb} KB` : ""}
                  {e.error ? ` · ${e.error}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {disk.lastError ? (
        <p className="mb-3 text-xs text-[var(--color-warn)]" role="status">
          {disk.lastError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || isDemo} onClick={onPush}>
          Push changes
        </Button>
        <Button variant="secondary" disabled={busy || isDemo} onClick={onPull}>
          Pull and reload
        </Button>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-[var(--color-muted)]">
        {PROD ? (
          <>
            Bank statements import in the background — you can leave the page
            and watch the progress next to Live data. The encrypted backup
            below is still your offline copy.
          </>
        ) : (
          <>
            The PC must keep the desktop server running and reachable on the
            same network or over Tailscale.
          </>
        )}
      </p>
      {connected ? (
        <p className="mt-2 rounded-[var(--radius-md)] border border-[var(--color-accent)]/30 bg-[var(--color-wash-accent)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-ink-secondary)]">
          {PROD
            ? "Use only finances.example.com in Live mode. Phone and PC keep each other's new entries. If the website is missing something added on a phone, open the site on that phone and tap Push changes."
            : "This desktop copy saves to the file on this PC, not to the live website. For the household's real figures use finances.example.com."}
        </p>
      ) : (
        <p className="mt-2 rounded-[var(--radius-md)] border border-[var(--color-warn)]/30 bg-[var(--color-wash-warn)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-ink-secondary)]">
          {PROD
            ? "Household store not connected. Sign in, stay on this page, and tap Push changes. Until it connects, this browser keeps its own copy only and the website will not see new entries."
            : "Shared store not connected. Start the desktop server on the PC and refresh. Until then each browser keeps its own copy."}
        </p>
      )}
    </Card>
  );
}
