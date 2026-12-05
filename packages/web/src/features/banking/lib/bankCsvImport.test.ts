import { describe, expect, it } from "vitest";
import {
  bankCsvPhaseLabel,
  cashflowHistoryHref,
  dateRangeOf,
  describeBankCsvImport,
  focusFromImport,
  historyLedgerPhase,
  parseFocusParam,
  readLastBankImport,
  writeLastBankImport,
  type BankCsvImportSummary,
} from "./bankCsvImport";

function summary(
  patch: Partial<BankCsvImportSummary> = {},
): BankCsvImportSummary {
  return {
    fileName: "1Joint12345678-20260817.csv",
    accountId: "nw",
    accountLabel: "Joint current",
    added: 40,
    skippedDupes: 0,
    updated: 0,
    skippedZero: 0,
    skippedBadDate: 0,
    parsed: 40,
    from: "2025-08-15",
    to: "2026-08-14",
    ...patch,
  };
}

describe("describeBankCsvImport", () => {
  it("treats a real add as success and points History at the newest month", () => {
    const copy = describeBankCsvImport(summary());
    expect(copy.tone).toBe("ok");
    expect(copy.title).toMatch(/40 new/);
    expect(copy.title).toMatch(/Joint current/);
    expect(copy.href).toBe("/cashflow/history?focus=2026-08");
    expect(copy.detail).toMatch(/Categories/);
    expect(copy.detail).not.toMatch(/History/);
  });

  it("does not celebrate a file that added nothing", () => {
    const dupes = describeBankCsvImport(
      summary({ added: 0, skippedDupes: 40, parsed: 40 }),
    );
    expect(dupes.tone).toBe("warn");
    expect(dupes.title).toMatch(/Already in Categories/);
    expect(dupes.detail).toMatch(/Open Categories/);
    expect(dupes.detail).not.toMatch(/History/);
    expect(dupes.href).toBe("/cashflow/history?focus=2026-08");

    const unread = describeBankCsvImport(
      summary({
        added: 0,
        parsed: 0,
        skippedBadDate: 12,
        from: null,
        to: null,
      }),
    );
    expect(unread.tone).toBe("error");
    expect(unread.title).toMatch(/dates/i);
    expect(unread.detail).toMatch(/Nothing was added/);
  });
});

describe("history focus", () => {
  it("opens the newest imported month", () => {
    expect(focusFromImport("2025-01-03", "2025-08-15")).toEqual({
      year: "2025",
      month: "2025-08",
    });
    expect(cashflowHistoryHref("2025-01-03", "2025-08-15")).toBe(
      "/cashflow/history?focus=2025-08",
    );
    expect(cashflowHistoryHref(null, null)).toBe("/cashflow/history");
    expect(bankCsvPhaseLabel("saving", "statement.csv").title).toBe(
      "Adding to Categories",
    );
    expect(parseFocusParam("2025-08")).toEqual({
      year: "2025",
      month: "2025-08",
    });
    expect(parseFocusParam("2025")).toEqual({ year: "2025", month: null });
  });

  it("keeps History in preparing while the ledger compute is still empty", () => {
    expect(
      historyLedgerPhase({
        storedCount: 0,
        pending: false,
        kept: 0,
        suppressed: 0,
        financing: 0,
      }),
    ).toBe("empty");
    expect(
      historyLedgerPhase({
        storedCount: 200,
        pending: true,
        kept: 0,
        suppressed: 0,
        financing: 0,
      }),
    ).toBe("preparing");
    expect(
      historyLedgerPhase({
        storedCount: 200,
        pending: false,
        kept: 0,
        suppressed: 0,
        financing: 0,
      }),
    ).toBe("preparing");
    expect(
      historyLedgerPhase({
        storedCount: 200,
        pending: false,
        kept: 180,
        suppressed: 20,
        financing: 0,
      }),
    ).toBe("ready");
  });
});

describe("last import store", () => {
  it("reads back a fresh record and ignores a stale one", () => {
    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    };
    const rec = { ...summary(), at: "2026-08-17T20:00:00.000Z" };
    writeLastBankImport(rec, store);
    expect(readLastBankImport(Date.parse(rec.at) + 60_000, store)?.added).toBe(
      40,
    );
    expect(
      readLastBankImport(Date.parse(rec.at) + 31 * 60 * 1000, store),
    ).toBeNull();
  });
});

describe("dateRangeOf", () => {
  it("sorts ISO dates", () => {
    expect(dateRangeOf(["2026-08-14", "2025-08-15", "nope"])).toEqual({
      from: "2025-08-15",
      to: "2026-08-14",
    });
  });
});
