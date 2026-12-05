import { describe, expect, it, vi, afterEach } from "vitest";
import { handleCoachRelay } from "./coach";

describe("handleCoachRelay", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects missing API key for OpenAI preset", async () => {
    const result = await handleCoachRelay({
      mode: "test",
      provider: {
        preset: "openai",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
        model: "gpt-4o-mini",
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/key/i);
  });

  it("rejects missing model", async () => {
    const result = await handleCoachRelay({
      mode: "test",
      provider: {
        preset: "groq",
        baseUrl: "",
        apiKey: "sk-test",
        model: "",
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/model/i);
  });

  it("reports Workers AI binding missing when no AI env", async () => {
    const result = await handleCoachRelay({
      mode: "test",
      provider: {
        preset: "workers-ai",
        baseUrl: "",
        apiKey: "",
        model: "@cf/meta/llama-3.1-8b-instruct",
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Workers AI binding/i);
  });

  it("relays test call to OpenAI-compatible endpoint", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          choices: [
            {
              message: {
                content: "Coach relay OK — I will not recommend trades.",
              },
            },
          ],
        }),
      ),
    );

    const result = await handleCoachRelay({
      mode: "test",
      provider: {
        preset: "groq",
        baseUrl: "https://api.groq.com/openai/v1",
        apiKey: "gsk_test",
        model: "llama-3.3-70b-versatile",
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.reply).toContain("Coach relay OK");
      expect(result.model).toBe("llama-3.3-70b-versatile");
    }
  });
});
