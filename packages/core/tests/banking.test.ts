import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  bankAccountsToNetWorthLines,
  withLiquidCash,
  buildDemoBankingBook,
  cardDebtAmount,
  dedupeBankTransactionsForCashflow,
  isFlexCardSpendNote,
  isFlexFinancingMovement,
  isFlexPurchase,
  isFlexRepaymentNote,
  bankTxnFingerprint,
  latestBalanceFromTransactions,
  cashBufferAsOf,
  liquidSavingsAsOf,
  liquidSavingsBaseline,
  resolveLiquidSavings,
  mergeBankTransactionsIncremental,
  parseBankCsv,
  parseBankCsvSlice,
  planBankCsvParse,
  totalCashBuffer,
  totalCardDebt,
  totalSavingsBalance,
  transactionsForCashflow,
  type BankTransaction,
} from "../src/banking";

const monzoSearchPath =
  "D:/Downloads/Telegram/Monzo Data Export - Search (4 August 2026 at 22_00).csv";
const natwestPath =
  "C:/Users/Alex/Downloads/1Joint12345678-20260807.csv";

describe("banking accounts", () => {
  it("sums cash buffer and card debt from demo", () => {
    const book = buildDemoBankingBook();
    expect(totalCashBuffer(book.accounts)).toBeCloseTo(4_250 + 14_350);
    expect(totalSavingsBalance(book.accounts)).toBeCloseTo(14_350);
    expect(liquidSavingsBaseline(0, book.accounts)).toBeCloseTo(4_250 + 14_350);
    expect(liquidSavingsBaseline(500, book.accounts)).toBe(500);
    expect(liquidSavingsBaseline(0, [])).toBeNull();
    expect(liquidSavingsAsOf(500, book.accounts)).toBeNull();
    expect(liquidSavingsAsOf(500, book.accounts, "2026-09-16")).toBe(
      "2026-09-16",
    );
    expect(cashBufferAsOf(book.accounts)).toBe("2026-08-04");
    const buffer = 4_250 + 14_350;
    // Manual only (today-dated).
    expect(resolveLiquidSavings(8_000, [], "2026-09-16")).toEqual({
      baseline: 8_000,
      asOf: "2026-09-16",
    });
    // Import only.
    expect(resolveLiquidSavings(0, book.accounts)).toEqual({
      baseline: buffer,
      asOf: "2026-08-04",
    });
    // Today-dated manual + imported accounts: typed figure wins, never summed.
    expect(
      resolveLiquidSavings(8_000, book.accounts, "2026-09-16"),
    ).toEqual({ baseline: 8_000, asOf: "2026-09-16" });
    expect(resolveLiquidSavings(8_000, book.accounts)).toEqual({
      baseline: 8_000,
      asOf: null,
    });
    expect(totalCardDebt(book.accounts)).toBeCloseTo(2_450);
    expect(cardDebtAmount(book.accounts[2])).toBeCloseTo(2_450);
  });

  it("exports NW lines for cash and cards", () => {
    const lines = bankAccountsToNetWorthLines(
      buildDemoBankingBook().accounts,
      "2026-08-04",
    );
    const cash = lines.filter((l) => l.moduleId === "cashflow");
    const debt = lines.filter((l) => l.moduleId === "liabilities");
    expect(cash.length).toBe(2);
    expect(debt.length).toBe(1);
  });
});

describe("parseBankCsv", () => {
  it("parses UK-style date and amount columns", () => {
    const csv = [
      "Date,Description,Amount,Balance",
      "01/08/2026,Salary,4200.00,10000",
      "02/08/2026,Mortgage,-1480.00,8520",
      "bad,row,x,y",
    ].join("\n");
    const r = parseBankCsv(csv, "acc1", "test.csv");
    expect(r.transactions).toHaveLength(2);
    expect(r.transactions[0].date).toBe("2026-08-02"); // sorted newest first
    expect(r.transactions.find((t) => t.amount > 0)?.amount).toBeCloseTo(4200);
    expect(r.skipped).toBeGreaterThanOrEqual(1);
    expect(r.skippedBadDate).toBe(1);
    expect(r.skippedZero).toBe(0);
  });

  it("parses NatWest export (Date '05 Aug 2026', Value, Type, Balance)", () => {
    const csv = [
      "Date,Type,Description,Value,Balance,Account Name,Account Number",
      '05 Aug 2026,DPC,"ALEX DOE MONDO , MONDO",-100.00,173.02,1. Joint,600000-12345678',
      "03 Aug 2026,D/D,SANTANDER MORTGAGE,-1250.00,2840.55,1. Joint,600000-12345678",
      "03 Aug 2026,BAC,TENANT A,1250.00,5911.30,1. Joint,600000-12345678",
      "31 Jul 2026,POC,POST OFFICE 30JUL,-500.00,1404.62,1. Joint,600000-12345678",
    ].join("\n");
    const r = parseBankCsv(csv, "nw1", "1Joint12345678-20260807.csv");
    expect(r.errors).toHaveLength(0);
    expect(r.transactions).toHaveLength(4);
    expect(r.skipped).toBe(0);
    expect(r.transactions[0].date).toBe("2026-08-05");
    expect(r.transactions[0].amount).toBeCloseTo(-100);
    expect(r.transactions[0].balanceAfter).toBeCloseTo(173.02);
    expect(r.transactions.find((t) => t.amount > 0)?.description).toMatch(
      /TENANT/i,
    );
    expect(r.transactions.find((t) => /SANTANDER/i.test(t.description))?.amount).toBeCloseTo(
      -1250.00,
    );
  });

  it("stores a cleaned NatWest payment reference and keeps the raw line", () => {
    const csv = [
      "Date,Type,Description,Value,Balance,Account Name,Account Number",
      '20 Nov 2025,DPC,"ALEX DOE , FP 20/11/25 0409 , P5LA52C7PKPREM1EQE",-10.00,100.00,1. Joint,600000-12345678',
      '20 Nov 2025,POS,"EBAY COMMERCE UK L, P.7196957799 , FP 20/11/25 0600 , FXJZCTQVHX5C , P.7196957799",-5.00,95.00,1. Joint,600000-12345678',
    ].join("\n");
    const r = parseBankCsv(csv, "nw1", "joint.csv");
    const person = r.transactions.find((t) => t.amount === -10)!;
    expect(person.description).toBe("ALEX DOE");
    expect(person.rawDescription).toMatch(/FP 20\/11\/25/);
    const ebay = r.transactions.find((t) => t.amount === -5)!;
    expect(ebay.description).toBe("EBAY COMMERCE UK L");
    expect(ebay.rawDescription).toMatch(/P\.7196957799/);
  });

  it("chunked slices match a single parse (stable fields)", () => {
    const csv = [
      "Date,Description,Amount,Balance",
      "01/08/2026,Salary,4200.00,10000",
      "02/08/2026,Mortgage,-1480.00,8520",
      "03/08/2026,Shop,-12.40,8507.60",
      "04/08/2026,Refund,5.00,8512.60",
    ].join("\n");
    const full = parseBankCsv(csv, "acc1", "chunk.csv");
    const plan = planBankCsvParse(csv, "acc1", "chunk.csv");
    expect(plan.errors).toHaveLength(0);
    const a = parseBankCsvSlice(plan, 1, 3);
    const b = parseBankCsvSlice(plan, 3, plan.lines.length);
    const combined = [...a.transactions, ...b.transactions].sort((x, y) =>
      y.date.localeCompare(x.date),
    );
    const key = (t: { date: string; description: string; amount: number }) =>
      `${t.date}|${t.description}|${t.amount}`;
    expect(combined.map(key)).toEqual(full.transactions.map(key));
    expect(a.skippedZero + b.skippedZero).toBe(full.skippedZero);
    expect(a.skippedBadDate + b.skippedBadDate).toBe(full.skippedBadDate);
  });

  it("parses money in / money out", () => {
    const csv = [
      "Date,Narrative,Money In,Money Out",
      "2026-07-15,Pay,3000,",
      "2026-07-16,Shop,,45.50",
    ].join("\n");
    const r = parseBankCsv(csv, "acc1");
    expect(r.errors).toHaveLength(0);
    expect(r.transactions).toHaveLength(2);
    const shop = r.transactions.find((t) => t.description === "Shop");
    expect(shop?.amount).toBeCloseTo(-45.5);
  });

  it("does not read a blank Balance cell as £0 (latest balance stays the last known figure)", () => {
    const csv = [
      "Date,Description,Amount,Balance",
      "01/08/2026,Salary,4200.00,10000.00",
      "02/08/2026,Mortgage,-1480.00,8520.00",
      "03/08/2026,Pending card,-12.40,",
    ].join("\n");
    const r = parseBankCsv(csv, "acc1", "pending.csv");
    expect(r.transactions).toHaveLength(3);
    const pending = r.transactions.find((t) => t.description === "Pending card");
    expect(pending?.amount).toBeCloseTo(-12.4);
    expect(pending?.balanceAfter).toBeUndefined();
    const latest = latestBalanceFromTransactions(r.transactions, "acc1");
    expect(latest).toEqual({ balance: 8520, asOf: "2026-08-02" });
  });

  it("parses Monzo Search / Telegram export (created, title, subtitle, categories)", () => {
    const csv = [
      "id,created,title,subtitle,amount,currency,categories",
      'tx_1,"04/08/26, 15:44",Example Mortgages Limited,12 High Street,-199,GBP,General',
      'tx_2,"03/08/26, 17:03",SAM DOE,CHASE,1600,GBP,Income',
      'tx_3,"03/08/26, 14:37",Disney Cruise Line,Active card check,0,GBP,Holidays',
    ].join("\n");
    const r = parseBankCsv(csv, "monzo1", "Monzo Data Export - Search.csv");
    expect(r.errors).toHaveLength(0);
    // Zero-amount row skipped
    expect(r.transactions).toHaveLength(2);
    expect(r.transactions[0].date).toBe("2026-08-04");
    expect(r.transactions[0].description).toMatch(/Example Mortgages/i);
    expect(r.transactions[0].amount).toBeCloseTo(-199);
    expect(r.transactions[0].category).toBe("General");
    const income = r.transactions.find((t) => t.amount > 0);
    expect(income?.date).toBe("2026-08-03");
    expect(income?.description).toMatch(/SAM/i);
    expect(income?.category).toBe("Income");
  });

  it.skipIf(!existsSync(monzoSearchPath))(
    "parses real Monzo Search export from Downloads",
    () => {
      const text = readFileSync(monzoSearchPath, "utf8");
      const r = parseBankCsv(text, "monzo-live", "search.csv");
      expect(r.errors).toHaveLength(0);
      expect(r.transactions.length).toBeGreaterThan(50);
      expect(r.transactions[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.transactions[0].description.length).toBeGreaterThan(1);
      expect(r.transactions[0].externalId).toMatch(/^tx_/);
    },
  );

  it.skipIf(!existsSync(natwestPath))(
    "parses real NatWest Joint account export",
    () => {
      const text = readFileSync(natwestPath, "utf8");
      const r = parseBankCsv(text, "nw-joint", "1Joint12345678-20260807.csv");
      expect(r.errors).toHaveLength(0);
      expect(r.transactions.length).toBeGreaterThan(100);
      expect(r.skipped).toBeLessThan(20);
      expect(r.transactions[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.transactions.some((t) => t.balanceAfter != null)).toBe(true);
    },
  );

  const natwestToday =
    "C:/Users/Alex/Downloads/1Joint12345678-20260817(1).csv";
  const natwestPriorYear =
    "C:/Users/Alex/Downloads/1Joint12345678-20260817(2).csv";

  it.skipIf(!existsSync(natwestToday))(
    "parses today's NatWest Joint export into 2026 months",
    () => {
      const text = readFileSync(natwestToday, "utf8");
      const r = parseBankCsv(text, "nw-joint", "1Joint12345678-20260817(1).csv");
      expect(r.errors).toHaveLength(0);
      expect(r.transactions.length).toBeGreaterThan(20);
      expect(r.skippedBadDate).toBe(0);
      expect(r.transactions[0].date.slice(0, 4)).toBe("2026");
      expect(r.transactions.some((t) => t.date.startsWith("2026-08"))).toBe(
        true,
      );
    },
  );

  it.skipIf(!existsSync(natwestPriorYear))(
    "parses the prior-year NatWest Joint export into 2025 months",
    () => {
      const text = readFileSync(natwestPriorYear, "utf8");
      const r = parseBankCsv(text, "nw-joint", "1Joint12345678-20260817(2).csv");
      expect(r.errors).toHaveLength(0);
      expect(r.transactions.length).toBeGreaterThan(20);
      expect(r.skippedBadDate).toBe(0);
      expect(r.transactions.some((t) => t.date.startsWith("2025-"))).toBe(true);
    },
  );

  it("parses classic Monzo export with Type/Notes/Transaction ID", () => {
    const csv = [
      "Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In",
      "tx_card1,30/08/2025,06:33:38,Card payment,Selecta,,Eating out,-2.86,GBP,-2.86,GBP,,,,SELECTA,,,",
      "tx_flex1,30/08/2025,15:31:11,Flex,Selecta,,Eating out,-2.86,GBP,-2.86,GBP,Paid for by Flex,,,Flex,,-2.86,",
      "tx_inst1,01/09/2025,10:00:00,Flex,,,Transfers,1.00,GBP,1.00,GBP,1 of 3 instalments towards Selecta,,,Flex,,,1.00",
      "tx_flexonly,01/10/2025,12:00:00,Flex,Deliveroo,,Holidays,-33.86,GBP,-33.86,GBP,Paid for by Flex,,,Flex,,-33.86,",
    ].join("\n");
    const r = parseBankCsv(csv, "flex-acc", "Monzo Data Export - CSV.csv");
    expect(r.errors).toHaveLength(0);
    expect(r.transactions).toHaveLength(4);
    const card = r.transactions.find((t) => t.externalId === "tx_card1")!;
    const flexTwin = r.transactions.find((t) => t.externalId === "tx_flex1")!;
    const inst = r.transactions.find((t) => t.externalId === "tx_inst1")!;
    const flexOnly = r.transactions.find((t) => t.externalId === "tx_flexonly")!;
    expect(isFlexPurchase(flexTwin)).toBe(true);
    expect(isFlexFinancingMovement(inst)).toBe(true);
    expect(flexOnly.pot).toBe("flex");

    // Merge as if current + flex accounts
    const current = r.transactions
      .filter((t) => t.externalId === "tx_card1")
      .map((t) => ({ ...t, accountId: "current" }));
    const flex = r.transactions
      .filter((t) => t.externalId !== "tx_card1")
      .map((t) => ({ ...t, accountId: "flex" }));
    const all: BankTransaction[] = [...current, ...flex];
    const d = dedupeBankTransactionsForCashflow(all);
    expect(d.financing.some((t) => t.externalId === "tx_inst1")).toBe(true);
    // Card + Flex twin → one spend kept
    const spends = d.kept.filter((t) => t.amount < 0);
    expect(spends).toHaveLength(2); // Selecta once + Deliveroo once
    expect(
      spends.some((t) => /Selecta/i.test(t.description)),
    ).toBe(true);
    expect(
      spends.some((t) => /Deliveroo/i.test(t.description)),
    ).toBe(true);
    expect(d.suppressed.some((t) => t.externalId === "tx_flex1")).toBe(true);
    expect(transactionsForCashflow(all).length).toBe(d.kept.length);
  });

  it("treats Earlier payment towards + Tax as Flex repayment, not spend", () => {
    const csv = [
      "Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description,Category split,Money Out,Money In,Tax",
      "tx_earlier,02/08/2026,10:00:00,Flex,,,Tax,-80.00,GBP,-80.00,GBP,Earlier payment towards Amazon,,,Flex,,-80.00,,Flex repayment",
      "tx_early,03/08/2026,10:00:00,Flex,,,Transfers,-40.00,GBP,-40.00,GBP,Early payment towards Netflix,,,Flex,,-40.00,,",
      "tx_spaces,04/08/2026,11:00:00,Flex,Deliveroo,,Eating out,-12.40,GBP,-12.40,GBP,  Paid  for  by  Flex  ,,,Flex,,-12.40,,",
    ].join("\n");
    const r = parseBankCsv(csv, "monzo", "Monzo Data Export - CSV.csv");
    expect(r.errors).toHaveLength(0);
    const earlier = r.transactions.find((t) => t.externalId === "tx_earlier")!;
    const early = r.transactions.find((t) => t.externalId === "tx_early")!;
    const paid = r.transactions.find((t) => t.externalId === "tx_spaces")!;

    expect(isFlexRepaymentNote(earlier.notes)).toBe(true);
    expect(isFlexFinancingMovement(earlier)).toBe(true);
    expect(isFlexPurchase(earlier)).toBe(false);
    expect(earlier.category).toBe("Transfers");

    expect(isFlexFinancingMovement(early)).toBe(true);
    expect(early.category).toBe("Transfers");

    expect(isFlexCardSpendNote(paid.notes)).toBe(true);
    expect(isFlexPurchase(paid)).toBe(true);
    expect(isFlexFinancingMovement(paid)).toBe(false);
    expect(paid.category).toBe("Eating out");
    expect(paid.description).toMatch(/Deliveroo/i);

    const d = dedupeBankTransactionsForCashflow(r.transactions);
    expect(d.financing.map((t) => t.externalId).sort()).toEqual([
      "tx_earlier",
      "tx_early",
    ]);
    expect(d.kept.some((t) => t.externalId === "tx_spaces")).toBe(true);
    expect(d.kept.some((t) => t.amount < 0 && t.category === "Transfers")).toBe(
      false,
    );
  });

  it("does not treat paid-for-by-Flex merchant rows as repayments", () => {
    const t: BankTransaction = {
      id: "p1",
      accountId: "monzo",
      date: "2026-08-01",
      description: "Selecta",
      amount: -2.86,
      category: "Eating out",
      monzoType: "Flex",
      notes: "Paid for by Flex",
      pot: "flex",
    };
    expect(isFlexPurchase(t)).toBe(true);
    expect(isFlexFinancingMovement(t)).toBe(false);
  });

  it("dedupes same-account Amazon vs Amazon · £left to pay Flex twin", () => {
    const card: BankTransaction = {
      id: "c1",
      accountId: "monzo",
      date: "2026-08-02",
      description: "Amazon",
      amount: -52,
      monzoType: "Card payment",
      pot: "current",
    };
    const flexTwin: BankTransaction = {
      id: "f1",
      accountId: "monzo",
      date: "2026-08-02",
      description: "Amazon · £52 left to pay",
      amount: -52,
      pot: "unknown",
    };
    const d = dedupeBankTransactionsForCashflow([card, flexTwin]);
    expect(d.kept).toHaveLength(1);
    expect(d.kept[0].description).toBe("Amazon");
    expect(d.suppressed).toHaveLength(1);
    expect(d.suppressed[0].description).toMatch(/left to pay/i);
  });

  it("dedupes Monzo short vs long merchant description same day", () => {
    // Real export shape: Name vs Name · LOCATION (not Flex)
    const long: BankTransaction = {
      id: "w1",
      accountId: "monzo",
      date: "2026-07-04",
      description: "Waitrose & Partners · WAITROSE STORES HOMETOWN GBR",
      amount: -21.8,
    };
    const short: BankTransaction = {
      id: "w2",
      accountId: "monzo",
      date: "2026-07-04",
      description: "Waitrose & Partners",
      amount: -21.8,
    };
    const wingLong: BankTransaction = {
      id: "y1",
      accountId: "monzo",
      date: "2026-07-04",
      description: "W Wing Yip London Lt · W WING YIP LONDON LT CROYDON",
      amount: -182.26,
    };
    const wingShort: BankTransaction = {
      id: "y2",
      accountId: "monzo",
      date: "2026-07-04",
      description: "W Wing Yip London Lt",
      amount: -182.26,
    };
    const d = dedupeBankTransactionsForCashflow([
      long,
      short,
      wingLong,
      wingShort,
    ]);
    expect(d.kept).toHaveLength(2);
    expect(d.suppressed).toHaveLength(2);
    // Prefer richer location description for the kept Waitrose row
    expect(
      d.kept.some((t) => /HOMETOWN/i.test(t.description)),
    ).toBe(true);
  });

  it("treats same-day merchant spends within 2p as twins", () => {
    const a: BankTransaction = {
      id: "a",
      accountId: "cur",
      date: "2026-07-01",
      description: "Tesco",
      amount: -10,
    };
    const b: BankTransaction = {
      id: "b",
      accountId: "cur",
      date: "2026-07-01",
      description: "Tesco",
      amount: -10.02,
    };
    const d = dedupeBankTransactionsForCashflow([a, b]);
    expect(d.kept).toHaveLength(1);
    expect(d.suppressed).toHaveLength(1);
  });

  it("does not twin same-merchant spends 3p apart", () => {
    const a: BankTransaction = {
      id: "a",
      accountId: "cur",
      date: "2026-07-01",
      description: "Tesco",
      amount: -10,
    };
    const b: BankTransaction = {
      id: "b",
      accountId: "cur",
      date: "2026-07-01",
      description: "Tesco",
      amount: -10.03,
    };
    const d = dedupeBankTransactionsForCashflow([a, b]);
    expect(d.kept).toHaveLength(2);
    expect(d.suppressed).toHaveLength(0);
  });

  it("collapses planted Flex twins on a large ledger quickly", () => {
    const txns: BankTransaction[] = [];
    for (let i = 0; i < 8_000; i++) {
      const month = 1 + (i % 12);
      const day = 1 + (i % 28);
      txns.push({
        id: `u${i}`,
        accountId: "cur",
        date: `2025-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        description: `Shop${i}`,
        amount: -(10 + (i % 90) + (i % 7) / 100),
      });
    }
    for (let i = 0; i < 200; i++) {
      txns.push({
        id: `card${i}`,
        accountId: "cur",
        date: "2026-07-04",
        description: `Waitrose Plant ${i}`,
        amount: -21.8,
      });
      txns.push({
        id: `flex${i}`,
        accountId: "flex",
        date: "2026-07-04",
        description: `Waitrose Plant ${i} · £21.80 left to pay`,
        amount: -21.8,
        pot: "flex",
      });
    }
    const t0 = performance.now();
    const d = dedupeBankTransactionsForCashflow(txns);
    expect(performance.now() - t0).toBeLessThan(400);
    expect(d.suppressed).toHaveLength(200);
    expect(d.kept).toHaveLength(8_200);
    expect(d.kept.some((t) => t.id.startsWith("flex"))).toBe(false);
  });

  it("mergeBankTransactionsIncremental only appends new rows", () => {
    const stored: BankTransaction[] = [
      {
        id: "old1",
        accountId: "acc1",
        date: "2026-08-01",
        description: "Tesco",
        amount: -40,
        externalId: "tx_aaa",
      },
      {
        id: "old2",
        accountId: "acc1",
        date: "2026-08-02",
        description: "Salary",
        amount: 2000,
        // legacy row without externalId
      },
    ];
    const incoming: BankTransaction[] = [
      // exact externalId match
      {
        id: "new-a",
        accountId: "acc1",
        date: "2026-08-01",
        description: "Tesco Stores",
        amount: -40,
        externalId: "tx_aaa",
        notes: "Paid for by Flex",
      },
      // soft match legacy (same date/amount/merchant)
      {
        id: "new-b",
        accountId: "acc1",
        date: "2026-08-02",
        description: "Salary FPS",
        amount: 2000,
        externalId: "tx_bbb",
        category: "Income",
      },
      // brand new
      {
        id: "new-c",
        accountId: "acc1",
        date: "2026-08-03",
        description: "Netflix",
        amount: -15.99,
        externalId: "tx_ccc",
      },
    ];
    const m = mergeBankTransactionsIncremental(stored, incoming);
    expect(m.added).toBe(1);
    expect(m.skippedDupes).toBe(2);
    expect(m.updated).toBeGreaterThanOrEqual(1);
    expect(m.transactions).toHaveLength(3);
    expect(m.transactions.some((t) => t.externalId === "tx_ccc")).toBe(true);
    // Enriched legacy salary with externalId
    const salary = m.transactions.find((t) => t.amount === 2000)!;
    expect(salary.externalId).toBe("tx_bbb");
    // Re-merge same file → no new rows
    const m2 = mergeBankTransactionsIncremental(m.transactions, incoming);
    expect(m2.added).toBe(0);
    expect(m2.skippedDupes).toBe(3);
    expect(m2.transactions).toHaveLength(3);
  });

  it("matches dirty stored refs to cleaned re-imports without a second row", () => {
    const dirty =
      "ALEX DOE , FP 20/11/25 0409 , P5LA52C7PKPREM1EQE";
    const stored: BankTransaction[] = [
      {
        id: "old",
        accountId: "nw1",
        date: "2025-11-20",
        description: dirty,
        amount: -12.5,
      },
    ];
    const incoming: BankTransaction[] = [
      {
        id: "new",
        accountId: "nw1",
        date: "2025-11-20",
        description: "ALEX DOE",
        rawDescription: dirty,
        amount: -12.5,
      },
    ];
    expect(bankTxnFingerprint(stored[0])).toBe(bankTxnFingerprint(incoming[0]));
    const m = mergeBankTransactionsIncremental(stored, incoming);
    expect(m.added).toBe(0);
    expect(m.skippedDupes).toBe(1);
    expect(m.transactions).toHaveLength(1);
    expect(m.transactions[0].description).toBe("ALEX DOE");
    expect(m.transactions[0].rawDescription).toBe(dirty);
    expect(m.transactions[0].id).toBe("old");
  });
});

describe("withLiquidCash", () => {
  const accounts = [
    { id: "a", label: "Current", type: "current" as const, person: "joint" as const, balance: 300, includeInCashBuffer: true, asOf: "2026-11-20" },
    { id: "b", label: "Savings", type: "savings" as const, person: "alex" as const, balance: 6855, includeInCashBuffer: true, asOf: "2026-11-25" },
    { id: "c", label: "Card", type: "credit_card" as const, person: "alex" as const, balance: -500, includeInCashBuffer: true, asOf: "2026-11-25" },
  ];

  it("uses the bank cash buffer when no cash figure is typed", () => {
    const b = withLiquidCash({ cashBalance: 0, emergencyMonthsTarget: 3, items: [] }, accounts);
    expect(b.cashBalance).toBe(7155);
    expect(b.cashBalanceAsOf).toBe("2026-11-25");
  });

  it("keeps a typed cash figure and never adds the accounts on top", () => {
    const book = { cashBalance: 2000, emergencyMonthsTarget: 3, items: [] };
    expect(withLiquidCash(book, accounts)).toBe(book);
  });

  it("leaves the book alone with no cash accounts", () => {
    const book = { cashBalance: 0, emergencyMonthsTarget: 3, items: [] };
    expect(withLiquidCash(book, []).cashBalance).toBe(0);
  });
});
