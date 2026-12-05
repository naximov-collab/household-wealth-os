/** Shared identity and net-worth contracts (Household Wealth OS). */

export type PersonId = "alex" | "sam" | "joint";

export type Liquidity = "daily" | "weekly" | "locked" | "illiquid";

export type Confidence = "high" | "medium" | "low" | "stale";

export type Money = {
  amount: number;
  currency: "GBP";
};

export type ModuleId =
  | "markets"
  | "equity-comp"
  | "private"
  | "crypto"
  | "property"
  | "liabilities"
  | "cashflow"
  | "tax"
  | "retirement"
  | "stress"
  | "big-purchase"
  | "other";

export type NetWorthLine = {
  id: string;
  moduleId: ModuleId;
  label: string;
  person: PersonId;
  /** Positive asset value in GBP */
  assetValue: Money;
  /** Positive liability balance in GBP */
  liabilityValue: Money;
  liquidity: Liquidity;
  asOf: string;
  confidence: Confidence;
};

export type NetWorthSnapshot = {
  asOf: string;
  lines: NetWorthLine[];
  totalAssets: Money;
  totalLiabilities: Money;
  netWorth: Money;
};

export type DataMode = "live" | "demo";

export type AllocationSlice = {
  moduleId: ModuleId;
  label: string;
  amount: number;
  weight: number;
};
