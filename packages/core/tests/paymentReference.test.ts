import { describe, expect, it } from "vitest";
import {
  applyPaymentReferenceCleanup,
  cleanPaymentReference,
  migrateBankPaymentReferences,
} from "../src/paymentReference";

describe("cleanPaymentReference", () => {
  it("keeps the person from a NatWest Faster Payment line", () => {
    expect(
      cleanPaymentReference(
        "ALEX DOE , FP 20/11/25 0409 , P5LA52C7PKPREM1EQE",
      ),
    ).toBe("ALEX DOE");
  });

  it("keeps the merchant and drops P. refs, FP stamps, and hashes", () => {
    expect(
      cleanPaymentReference(
        "EBAY COMMERCE UK L, P.7196957799 , FP 20/11/25 0600 , FXJZCTQVHX5C , P.7196957799",
      ),
    ).toBe("EBAY COMMERCE UK L");
  });

  it("keeps useful short names and store numbers", () => {
    expect(cleanPaymentReference("PLATINUM M/C")).toBe("PLATINUM M/C");
    expect(cleanPaymentReference("TESCO STORES 1234")).toBe("TESCO STORES 1234");
    expect(cleanPaymentReference("Netflix")).toBe("Netflix");
    expect(cleanPaymentReference("ACME LTD SALARY FPS")).toBe(
      "ACME LTD SALARY FPS",
    );
  });

  it("does not collapse ordinary comma lists without bank codes", () => {
    expect(cleanPaymentReference("ALEX DOE MONDO , MONDO")).toBe(
      "ALEX DOE MONDO , MONDO",
    );
    expect(
      cleanPaymentReference("Waitrose & Partners · WAITROSE STORES HOMETOWN GBR"),
    ).toBe("Waitrose & Partners · WAITROSE STORES HOMETOWN GBR");
  });

  it("strips a trailing FP block when commas are missing", () => {
    expect(
      cleanPaymentReference("ALEX DOE FP 20/11/25 0409 P5LA52C7PKPREM1EQE"),
    ).toBe("ALEX DOE");
  });

  it("returns the original when only codes remain", () => {
    const onlyCodes = "FP 20/11/25 0409 , P5LA52C7PKPREM1EQE";
    expect(cleanPaymentReference(onlyCodes)).toBe(onlyCodes);
  });

  it("is idempotent", () => {
    const once = cleanPaymentReference(
      "EBAY COMMERCE UK L, P.7196957799 , FP 20/11/25 0600 , FXJZCTQVHX5C",
    );
    expect(cleanPaymentReference(once)).toBe(once);
  });
});

describe("migrateBankPaymentReferences", () => {
  it("cleans display names once and keeps raw text", () => {
    const dirty =
      "ALEX DOE , FP 20/11/25 0409 , P5LA52C7PKPREM1EQE";
    const book = {
      transactions: [
        { id: "1", description: dirty, category: "Transfers" },
        { id: "2", description: "Netflix", category: "Subscriptions" },
      ],
    };
    const once = migrateBankPaymentReferences(book);
    expect(once.transactions[0]).toMatchObject({
      description: "ALEX DOE",
      rawDescription: dirty,
      category: "Transfers",
    });
    expect(once.transactions[1].description).toBe("Netflix");
    expect(once.transactions[1].rawDescription).toBeUndefined();
    expect(migrateBankPaymentReferences(once)).toBe(once);
  });

  it("applyPaymentReferenceCleanup is a no-op when already clean", () => {
    const t = { description: "PLATINUM M/C" };
    expect(applyPaymentReferenceCleanup(t)).toBe(t);
  });
});
