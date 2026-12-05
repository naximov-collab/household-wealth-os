import { useEffect, useRef, useState } from "react";
import { cashflowHistoryHref, type BankCsvImportPhase } from "./bankCsvImport";
import {
  easeDisplayPercent,
  importChipLabel,
  stepImportChip,
} from "./bankCsvProgress";
import type { BankCsvImportJob } from "./runBankCsvImport";

export type CsvImportPresentation = {
  visible: boolean;
  phase: BankCsvImportPhase;
  percent: number;
  label: string;
  fileName: string;
  accountLabel: string;
  href: string;
  tone: "run" | "ok" | "warn" | "error";
};

export function useCsvImportPresentation(
  job: BankCsvImportJob,
  dismissed: boolean,
): CsvImportPresentation {
  const [display, setDisplay] = useState(0);
  const [holdUntil, setHoldUntil] = useState(0);
  const holdRef = useRef(0);
  holdRef.current = holdUntil;
  const displayRef = useRef(0);
  displayRef.current = display;

  useEffect(() => {
    if (
      job.phase === "reading" ||
      job.phase === "parsing" ||
      job.phase === "saving"
    ) {
      setHoldUntil(0);
    }
    if (job.phase === "reading") {
      displayRef.current = 0;
      setDisplay(0);
    }
    if (job.phase === "idle") {
      displayRef.current = 0;
      setDisplay(0);
    }
  }, [job.phase, job.fileName]);

  useEffect(() => {
    const running =
      job.phase === "reading" ||
      job.phase === "parsing" ||
      job.phase === "saving" ||
      job.phase === "done" ||
      job.phase === "error";
    if (!running) return;

    let raf = 0;
    const tick = () => {
      const nextDisplay = easeDisplayPercent(
        displayRef.current,
        job.targetPercent,
      );
      if (nextDisplay !== displayRef.current) {
        displayRef.current = nextDisplay;
        setDisplay(nextDisplay);
      }
      const next = stepImportChip({
        phase: job.phase,
        now: Date.now(),
        holdUntil: holdRef.current,
        dismissed,
      });
      if (next.holdUntil !== holdRef.current) {
        holdRef.current = next.holdUntil;
        setHoldUntil(next.holdUntil);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [job.phase, job.targetPercent, dismissed]);

  const stepped = stepImportChip({
    phase: job.phase,
    now: Date.now(),
    holdUntil,
    dismissed,
  });

  const copyTone =
    job.phase === "error"
      ? "error"
      : job.phase === "done" && job.summary && job.summary.added === 0
        ? "warn"
        : job.phase === "done"
          ? "ok"
          : "run";

  return {
    visible: stepped.visible && job.phase !== "idle",
    phase: job.phase,
    percent: display,
    label: importChipLabel(job.phase, display),
    fileName: job.fileName,
    accountLabel: job.accountLabel,
    href: cashflowHistoryHref(job.summary?.from ?? null, job.summary?.to ?? null),
    tone: copyTone,
  };
}
