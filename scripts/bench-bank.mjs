import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

// Use vitest/tsx-style: compile via vite-node if available
const { createServer } = await import("vite");
const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});
const mod = await server.ssrLoadModule("./packages/core/src/index.ts");
const {
  dedupeBankTransactionsForCashflow,
  monthlyOutflows,
  averageMonthlyByCategory,
  historicMonthlyCashflow,
  buildTxnSearchIndex,
} = mod;

const store = JSON.parse(
  readFileSync("data/local-persist/live-store.json", "utf8"),
);
const tParse0 = performance.now();
const book = JSON.parse(store.bags["wealth-os-banking-v1"]);
console.log("parse bank ms", (performance.now() - tParse0).toFixed(1));
console.log("accounts", book.accounts.length, "txns", book.transactions.length);

function time(label, fn) {
  const t0 = performance.now();
  const r = fn();
  console.log(label, (performance.now() - t0).toFixed(1) + "ms");
  return r;
}

const d = time("dedupe", () =>
  dedupeBankTransactionsForCashflow(book.transactions),
);
console.log(
  "kept",
  d.kept.length,
  "suppressed",
  d.suppressed.length,
  "financing",
  d.financing.length,
);
time("monthlyOutflows", () => monthlyOutflows(book.transactions));
time("averageMonthlyByCategory", () =>
  averageMonthlyByCategory(book.transactions),
);
time("historicMonthlyCashflow", () =>
  historicMonthlyCashflow(book.transactions),
);
time("historic no-dedupe", () =>
  historicMonthlyCashflow(book.transactions, { dedupeMonzo: false }),
);
time("searchIndex", () => buildTxnSearchIndex(d.kept, () => ""));
time("dedupe again", () =>
  dedupeBankTransactionsForCashflow(book.transactions),
);

await server.close();
