import { describe, expect, it } from "vitest";
import {
  moneyTabActive,
  researchTabActive,
  wealthTabActive,
} from "@/shell/PhoneTabBar";

describe("phone tab active matching", () => {
  it("Money covers cashflow, accounts, debts", () => {
    expect(moneyTabActive("/cashflow")).toBe(true);
    expect(moneyTabActive("/cashflow/history")).toBe(true);
    expect(moneyTabActive("/accounts")).toBe(true);
    expect(moneyTabActive("/debts")).toBe(true);
    expect(moneyTabActive("/markets")).toBe(false);
  });

  it("Ideas owns Ideas, Labs and the More tools pages over Wealth", () => {
    expect(researchTabActive("/markets/scout")).toBe(true);
    expect(researchTabActive("/markets/labs")).toBe(true);
    expect(researchTabActive("/risk")).toBe(true);
    expect(wealthTabActive("/markets/scout")).toBe(false);
    expect(wealthTabActive("/risk")).toBe(false);
    expect(wealthTabActive("/markets")).toBe(true);
  });

  it("Net worth and the areas it opens sit under Wealth; Alerts under Research", () => {
    expect(wealthTabActive("/assets")).toBe(true);
    expect(wealthTabActive("/property")).toBe(true);
    expect(researchTabActive("/markets/alerts")).toBe(true);
    expect(wealthTabActive("/markets/alerts")).toBe(false);
  });
});
