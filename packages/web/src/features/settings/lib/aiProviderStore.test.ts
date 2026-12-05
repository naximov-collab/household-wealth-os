import { describe, expect, it, vi, afterEach } from "vitest";
import {
  friendlyCoachError,
  relayCoachRequest,
  validateCoachProvider,
} from "./aiProviderStore";

describe("friendlyCoachError", () => {
  it("hides Internal error / 500 from households", () => {
    expect(friendlyCoachError("Internal error", 500)).toMatch(/Settings/i);
    expect(friendlyCoachError(null, 500)).not.toMatch(/500/);
  });

  it("maps browser NetworkError to a clear Coach message", () => {
    expect(
      friendlyCoachError("NetworkError when attempting to fetch resource."),
    ).toMatch(/Settings/i);
    expect(friendlyCoachError("Failed to fetch")).not.toMatch(/Failed to fetch/i);
    expect(friendlyCoachError("network error", 0)).toMatch(/connection/i);
  });

  it("passes through provider messages", () => {
    expect(friendlyCoachError("API key is required for this provider")).toMatch(
      /API key/i,
    );
  });
});

describe("validateCoachProvider", () => {
  it("asks for a model", () => {
    expect(
      validateCoachProvider({
        preset: "openai",
        baseUrl: "",
        apiKey: "sk",
        model: "",
      }),
    ).toMatch(/model/i);
  });

  it("asks for an API key when the preset needs one", () => {
    expect(
      validateCoachProvider({
        preset: "openai",
        baseUrl: "",
        apiKey: "",
        model: "gpt-4o-mini",
      }),
    ).toMatch(/API key/i);
  });

  it("allows Workers AI without a key", () => {
    expect(
      validateCoachProvider({
        preset: "workers-ai",
        baseUrl: "",
        apiKey: "",
        model: "@cf/meta/llama-3.1-8b-instruct",
      }),
    ).toBeNull();
  });
});

describe("relayCoachRequest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not surface raw NetworkError from fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("NetworkError when attempting to fetch resource.");
      }),
    );
    const result = await relayCoachRequest({
      mode: "steelman",
      provider: {
        preset: "workers-ai",
        baseUrl: "",
        apiKey: "",
        model: "@cf/meta/llama-3.1-8b-instruct",
      },
      pack: { asOf: "2026-09-04", headline: "t", sections: [] },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).not.toMatch(/NetworkError/i);
      expect(result.error).toMatch(/Settings|connection/i);
    }
  });
});
