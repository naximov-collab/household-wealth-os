import { describe, expect, it } from "vitest";
import { remoteKeysTouched } from "./syncEvents";

function ev(keys?: string[]): Event {
  return new CustomEvent("wealth-os-remote-sync", { detail: { keys } });
}

describe("remoteKeysTouched", () => {
  it("treats a missing key list as all bags", () => {
    expect(remoteKeysTouched(ev(), "wealth-os-banking-v1")).toBe(true);
  });

  it("ignores a pull that only touched another bag", () => {
    expect(
      remoteKeysTouched(ev(["wealth-os-sankey-v1"]), "wealth-os-cashflow-v1"),
    ).toBe(false);
    expect(
      remoteKeysTouched(ev(["wealth-os-cashflow-v1"]), "wealth-os-cashflow-v1"),
    ).toBe(true);
  });
});
