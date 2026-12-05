/**
 * Symbol-level alert evaluation from daily tape — pure, no I/O.
 */

import { tapeAlertChip, tapeAlertNotice } from "./householdCopy.js";
import {
  closesOf,
  range52w,
  rsi,
  smaSeries,
  type DailyBar,
} from "./tape.js";

export type AlertRuleKind =
  | "rsi-below"
  | "rsi-above"
  | "drawdown-at-least"
  | "ma-golden-cross"
  | "ma-death-cross";

export type SymbolAlertRule = {
  id: string;
  symbol: string;
  kind: AlertRuleKind;
  threshold: number;
};

export type EvaluatedAlert = {
  ruleId: string;
  symbol: string;
  kind: AlertRuleKind;
  message: string;
};

export function alertKindLabel(kind: AlertRuleKind): string {
  return tapeAlertChip(kind);
}

export function evaluateSymbolAlertRules(
  bars: DailyBar[],
  rules: SymbolAlertRule[],
): EvaluatedAlert[] {
  if (bars.length < 30 || rules.length === 0) return [];

  const closes = closesOf(bars);
  const rsiVal = rsi(closes, 14);
  const range = range52w(bars);
  const drawdownFrac = range ? range.pctBelowHigh / 100 : null;
  const ma50 = smaSeries(closes, 50);
  const ma200 = smaSeries(closes, 200);
  const last = closes.length - 1;
  const prev = closes.length - 2;

  const out: EvaluatedAlert[] = [];
  for (const rule of rules) {
    const sym = rule.symbol.toUpperCase();
    let message: string | null = null;

    switch (rule.kind) {
      case "rsi-below":
        if (rsiVal != null && rsiVal <= rule.threshold) {
          message = tapeAlertNotice(rule.kind, sym, {
            rsi: rsiVal,
            threshold: rule.threshold,
          }).what;
        }
        break;
      case "rsi-above":
        if (rsiVal != null && rsiVal >= rule.threshold) {
          message = tapeAlertNotice(rule.kind, sym, {
            rsi: rsiVal,
            threshold: rule.threshold,
          }).what;
        }
        break;
      case "drawdown-at-least":
        if (drawdownFrac != null && drawdownFrac >= rule.threshold) {
          message = tapeAlertNotice(rule.kind, sym, {
            pctBelowHigh: drawdownFrac * 100,
          }).what;
        }
        break;
      case "ma-golden-cross":
        if (
          prev >= 0 &&
          ma50[prev] != null &&
          ma200[prev] != null &&
          ma50[last] != null &&
          ma200[last] != null &&
          ma50[prev]! <= ma200[prev]! &&
          ma50[last]! > ma200[last]!
        ) {
          message = tapeAlertNotice(rule.kind, sym).what;
        }
        break;
      case "ma-death-cross":
        if (
          prev >= 0 &&
          ma50[prev] != null &&
          ma200[prev] != null &&
          ma50[last] != null &&
          ma200[last] != null &&
          ma50[prev]! >= ma200[prev]! &&
          ma50[last]! < ma200[last]!
        ) {
          message = tapeAlertNotice(rule.kind, sym).what;
        }
        break;
    }

    if (message) {
      out.push({
        ruleId: rule.id,
        symbol: sym,
        kind: rule.kind,
        message,
      });
    }
  }
  return out;
}
