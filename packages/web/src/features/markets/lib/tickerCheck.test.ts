import { describe, expect, it } from "vitest";
import { rankTickerSuggestions, searchNameFromStock } from "./tickerCheck";

const hit = (symbol: string, exchange: string) => ({ symbol, name: symbol, exchange, quoteType: "EQUITY" });

describe("rankTickerSuggestions", () => {
  it("offers the HL code on its home exchange first and drops secondary venues", () => {
    const ocado = [hit("OCDO.L", "LSE"), hit("OCDOL.XC", "CXE"), hit("OCDOX", "NAS")];
    expect(rankTickerSuggestions(ocado, "OCDO").map((h) => h.symbol)).toEqual(["OCDO.L", "OCDOX"]);
    const wolters = [
      hit("WKL.AS", "AMS"),
      hit("WKLA.XD", "DXE"),
      hit("WKLA.XC", "CXE"),
      hit("0P0001HCBP.BO", "BSE"),
    ];
    expect(rankTickerSuggestions(wolters, "wkl").map((h) => h.symbol)).toEqual(["WKL.AS"]);
  });

  it("never suggests what was typed, and keeps at most three", () => {
    const hits = ["A.L", "B.L", "C.L", "D.L", "X"].map((s) => hit(s, "LSE"));
    expect(rankTickerSuggestions(hits, "X").map((h) => h.symbol)).toEqual(["A.L", "B.L", "C.L"]);
  });
});

describe("searchNameFromStock", () => {
  it("trims HL share-class wording to the company name", () => {
    expect(searchNameFromStock("Ocado Group plc Ordinary 2p")).toBe("Ocado Group");
    expect(searchNameFromStock("Wolters Kluwer CVA EUR0.12")).toBe("Wolters Kluwer");
    expect(searchNameFromStock("Tesla Inc Com Stk USD0.001")).toBe("Tesla");
  });
});
