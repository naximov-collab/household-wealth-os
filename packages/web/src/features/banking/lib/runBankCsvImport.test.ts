import { describe, expect, it } from "vitest";
import {
  emptyBankingBook,
  type BankAccount,
  type BankingBook,
} from "@investment-tracker/core";
import { importJobToPanel } from "@/features/banking/components/BankCsvImportPanel";
import {
  idleBankCsvImportJob,
  runBankCsvImport,
  type BankCsvImportJob,
} from "./runBankCsvImport";

function account(): BankAccount {
  return {
    id: "acc1",
    label: "Joint current",
    type: "current",
    person: "joint",
    balance: 0,
    includeInCashBuffer: true,
    asOf: "2026-08-01",
    source: "manual",
  };
}

function csvFile(name: string, body: string): File {
  return new File([body], name, { type: "text/csv" });
}

describe("importJobToPanel", () => {
  it("maps a running job and a failed job", () => {
    const running = importJobToPanel({
      ...idleBankCsvImportJob(),
      phase: "parsing",
      fileName: "nw.csv",
      targetPercent: 38,
    });
    expect(running).toEqual({
      phase: "parsing",
      fileName: "nw.csv",
      percent: 38,
    });
    const failed = importJobToPanel({
      ...idleBankCsvImportJob(),
      phase: "error",
      fileName: "nw.csv",
      error: "Choose an account first.",
    });
    expect(failed.phase).toBe("error");
    if (failed.phase === "error") {
      expect(failed.message).toMatch(/account/i);
    }
  });
});

describe("runBankCsvImport", () => {
  it("yields percent updates and persists new rows", async () => {
    const csv = [
      "Date,Description,Amount,Balance",
      "01/08/2026,Salary,4200.00,10000",
      "02/08/2026,Mortgage,-1480.00,8520",
      "03/08/2026,Shop,-12.40,8507.60",
    ].join("\n");
    let book: BankingBook = {
      ...emptyBankingBook(),
      accounts: [account()],
    };
    const persists: BankingBook[] = [];
    const phases: BankCsvImportJob["phase"][] = [];
    const percents: number[] = [];
    await runBankCsvImport({
      file: csvFile("joint.csv", csv),
      accountId: "acc1",
      accountLabel: "Joint current",
      getLive: () => ({
        ...emptyBankingBook(),
        accounts: [account()],
      }),
      persist: (next) => {
        persists.push(next);
        book = next;
      },
      rules: [],
      isCancelled: () => false,
      onProgress: (job) => {
        phases.push(job.phase);
        percents.push(job.targetPercent);
      },
    });
    expect(phases[0]).toBe("reading");
    expect(phases).toContain("parsing");
    expect(phases).toContain("saving");
    expect(phases.at(-1)).toBe("done");
    expect(percents[0]).toBeGreaterThan(0);
    expect(percents.at(-1)).toBe(100);
    expect(persists).toHaveLength(1);
    expect(book.transactions).toHaveLength(3);
    expect(book.accounts[0]?.source).toBe("csv");
    expect(book.accounts[0]?.balance).toBeCloseTo(8507.6);
  });

  it("does not lose rows when getLive is still the pre-import book", async () => {
    const csv = [
      "Date,Description,Amount,Balance",
      "05/08/2026,Tesco,-23.40,100.00",
    ].join("\n");
    const empty = { ...emptyBankingBook(), accounts: [account()] };
    let book: BankingBook = empty;
    await runBankCsvImport({
      file: csvFile("nw.csv", csv),
      accountId: "acc1",
      accountLabel: "Joint current",
      getLive: () => empty,
      persist: (next) => {
        book = next;
      },
      rules: [],
      isCancelled: () => false,
      onProgress: () => {},
    });
    expect(book.transactions).toHaveLength(1);
    expect(book.transactions[0]?.description).toMatch(/Tesco/i);
  });

  it("stops when cancelled before persist", async () => {
    let cancelled = false;
    let persisted = false;
    await runBankCsvImport({
      file: csvFile(
        "x.csv",
        "Date,Description,Amount\n01/08/2026,Shop,-1.00\n",
      ),
      accountId: "acc1",
      accountLabel: "Joint current",
      getLive: () => ({ ...emptyBankingBook(), accounts: [account()] }),
      persist: () => {
        persisted = true;
      },
      rules: [],
      isCancelled: () => cancelled,
      onProgress: (job) => {
        if (job.phase === "parsing") cancelled = true;
      },
    });
    expect(persisted).toBe(false);
  });
});
