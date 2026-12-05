/** Shared constants and types used across engine and web. */

export const ACCOUNTS = ["ISA", "SIPP"] as const;
export type AccountName = (typeof ACCOUNTS)[number];

export const THESIS_STATUSES = ["intact", "weakening", "broken", "unknown"] as const;
export type ThesisStatus = (typeof THESIS_STATUSES)[number];

/** PAD default: calendar days before a lot may be sold */
export const DEFAULT_MIN_HOLD_DAYS = 30;

export const SIGNAL_PHASES = ["P1", "P2", "P3", "P4", "P5", "P6"] as const;

export {
  TICKER_MAP,
  localPriceToGbp,
  lookupTicker,
  metaFromYahooTicker,
  type FxRates,
  type QuoteCcy,
  type TickerMeta,
} from "./tickers";

