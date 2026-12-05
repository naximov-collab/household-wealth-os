import { describe, expect, it } from "vitest";
import { DEMO_SCOUT_UNIVERSE } from "@/features/markets/lib/scoutUniverse";
import { resolveScoutUniverseBase } from "@/features/markets/lib/scoutUniverseLive";

describe("resolveScoutUniverseBase", () => {
  it("keeps Demo on the bundled seed", () => {
    const out = resolveScoutUniverseBase(true, []);
    expect(out.origin).toBe("demo");
    expect(out.items).toBe(DEMO_SCOUT_UNIVERSE);
  });

  it("uses Live items when the Worker snapshot has names", () => {
    const live = [{ ...DEMO_SCOUT_UNIVERSE[0]!, symbol: "LIVE" }];
    const out = resolveScoutUniverseBase(false, live);
    expect(out.origin).toBe("live");
    expect(out.items).toBe(live);
  });

  it("marks a Demo fallback when Live has no snapshot — never quietly", () => {
    expect(resolveScoutUniverseBase(false, []).origin).toBe("demo-fallback");
    expect(resolveScoutUniverseBase(false, null).origin).toBe("demo-fallback");
    expect(resolveScoutUniverseBase(false, undefined).origin).toBe(
      "demo-fallback",
    );
  });
});
