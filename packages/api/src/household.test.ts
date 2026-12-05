import { describe, expect, it } from "vitest";
import { parseEnvelope } from "./household";

const base = {
  updatedAt: "2026-08-14T12:00:00.000Z",
  lastClientId: "client-a",
  iv: "AAAAAAAAAAAAAAAA",
  ciphertext: "dGVzdA==",
};

describe("parseEnvelope", () => {
  it("keeps gzip envelope version 2", () => {
    const parsed = parseEnvelope({ ...base, v: 2 });
    expect(parsed?.v).toBe(2);
    expect(parsed?.ciphertext).toBe(base.ciphertext);
  });

  it("keeps raw envelope version 1", () => {
    expect(parseEnvelope({ ...base, v: 1 })?.v).toBe(1);
  });

  it("rejects unknown versions and empty fields", () => {
    expect(parseEnvelope({ ...base, v: 3 })).toBeNull();
    expect(parseEnvelope({ ...base, v: 2, lastClientId: "" })).toBeNull();
    expect(parseEnvelope({ ...base, v: 2, iv: "" })).toBeNull();
  });

  it("rejects oversized ciphertext strings", () => {
    expect(
      parseEnvelope({ ...base, v: 2, ciphertext: "a".repeat(1_800_001) }),
    ).toBeNull();
  });

  it("rejects a non-ISO clock and a too-short IV", () => {
    expect(parseEnvelope({ ...base, v: 2, updatedAt: "tonight" })).toBeNull();
    expect(parseEnvelope({ ...base, v: 2, iv: "AAAA" })).toBeNull();
    expect(parseEnvelope({ ...base, v: 2, ciphertext: "%%%" })).toBeNull();
  });
});
