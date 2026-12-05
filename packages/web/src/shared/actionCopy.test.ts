import { describe, expect, it } from "vitest";
import { routeActionLabel } from "./actionCopy";

describe("routeActionLabel", () => {
  it("never returns a bare Open", () => {
    expect(routeActionLabel("/markets/review")).toBe("Open Watchlist");
    expect(routeActionLabel("/markets/holding/AXON")).toBe("Open chart");
    expect(routeActionLabel("/cashflow")).toBe("Open Calendar");
    expect(routeActionLabel("/unknown")).toBe("Open page");
  });

  it("names the front door Today, not Home", () => {
    expect(routeActionLabel("/")).toBe("Open Today");
    expect(routeActionLabel("/?tab=1")).toBe("Open Today");
  });
});
