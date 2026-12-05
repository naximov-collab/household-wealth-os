/**
 * Download the year as one zip. Evidence: the kept originals in a folder per
 * stream, with Entries.csv and Totals.csv, for an accountant. Everything: the
 * same plus the lines waiting for a check, the year's settings and tax figures
 * as JSON, and instructions for an AI model to check it all again. The
 * originals are decrypted here, in the browser, so the pack exists only on
 * this device.
 */

import { useState } from "react";
import type { TaxEntry, TaxSoFar, TaxTrackerSettings } from "@investment-tracker/core";
import { evidenceItems, safeName, zipStore, type EvidenceOriginal } from "@/features/tax/lib/evidenceZip";
import { fetchTaxFile } from "@/features/tax/lib/taxFiles";
import { Button, Card, CardHeader } from "@/shared/ui";

const AT_ONCE = 4;

export function EvidenceCard({
  yearLabel,
  entries,
  waiting,
  settings,
  figures,
}: {
  yearLabel: string;
  entries: TaxEntry[];
  /** This year's lines still in Check these. */
  waiting: TaxEntry[];
  settings: TaxTrackerSettings;
  figures: TaxSoFar;
}) {
  const [state, setState] = useState<{ busy: boolean; note?: string; failed?: boolean }>({ busy: false });
  const idsOf = (list: TaxEntry[]) => [...new Set(list.flatMap((e) => (e.fileId ? [e.fileId] : [])))];
  const kept = idsOf(entries).length;

  async function download(full: boolean) {
    const ids = idsOf(full ? [...entries, ...waiting] : entries);
    setState({ busy: true, note: ids.length ? `Getting 0 of ${ids.length} originals…` : undefined });
    try {
      const originals = new Map<string, EvidenceOriginal>();
      let next = 0;
      let done = 0;
      await Promise.all(
        Array.from({ length: Math.min(AT_ONCE, ids.length) }, async () => {
          while (next < ids.length) {
            const id = ids[next++]!;
            try {
              originals.set(id, await fetchTaxFile(id));
            } catch {
              // Listed as "couldn't be loaded" in Entries.csv; the rest still download.
            }
            done++;
            setState({ busy: true, note: `Getting ${done} of ${ids.length} originals…` });
          }
        }),
      );
      const record = full ? { exportedAt: new Date().toISOString(), waiting, settings, figures } : undefined;
      const zip = zipStore(evidenceItems(yearLabel, entries, originals, record));
      const url = URL.createObjectURL(new Blob([zip as unknown as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName(`Tax ${full ? "record" : "evidence"} ${yearLabel}`)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const missing = ids.length - originals.size;
      setState({
        busy: false,
        failed: missing > 0,
        note: `Downloaded: ${entries.length} entries${full && waiting.length ? ` and ${waiting.length} waiting for a check` : ""}, ${originals.size} ${
          originals.size === 1 ? "original" : "originals"
        }${missing ? `. ${missing} couldn't be loaded; Entries.csv marks them` : ""}.`,
      });
    } catch (e) {
      setState({ busy: false, failed: true, note: e instanceof Error ? e.message : "Couldn't build the download." });
    }
  }

  const none = entries.length === 0 && waiting.length === 0;
  return (
    <Card className="mb-4">
      <CardHeader title="Evidence and records" meta={`${yearLabel} · ${entries.length} entries · ${kept} kept ${kept === 1 ? "original" : "originals"}`} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => void download(false)} disabled={state.busy || entries.length === 0}>
          Evidence (.zip)
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void download(true)} disabled={state.busy || none}>
          Everything (.zip)
        </Button>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-[var(--color-muted)]">
        <li>
          <span className="font-medium text-[var(--color-ink)]">Evidence</span>, for an accountant: every receipt and statement in a folder per
          stream, Entries.csv with the file behind each line, and Totals.csv.
        </li>
        <li>
          <span className="font-medium text-[var(--color-ink)]">Everything</span>, to check it again: the same plus lines waiting in Check
          these, the settings and tax figures as Tax record.json, and instructions to give an AI model with the folder so it can re-check
          every line against its original.
        </li>
      </ul>
      {state.busy || state.note ? (
        <p className={`mt-2 text-xs ${state.failed ? "text-[var(--color-negative)]" : "text-[var(--color-muted)]"}`} aria-live="polite">
          {state.busy && !state.note ? "Preparing…" : state.note}
        </p>
      ) : null}
    </Card>
  );
}
