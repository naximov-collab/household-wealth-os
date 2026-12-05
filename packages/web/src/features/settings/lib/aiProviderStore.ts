/**
 * Bring-your-own LLM provider — stored in the encrypted household blob.
 */

import { defineBag } from "@/features/sync/bagStore";

export type AiProviderPreset =
  | "workers-ai"
  | "gemini"
  | "groq"
  | "mistral"
  | "openrouter"
  | "openai"
  | "xai"
  | "custom";

export type AiProviderConfig = {
  preset: AiProviderPreset;
  /** OpenAI-compatible chat-completions base (no trailing slash). */
  baseUrl: string;
  apiKey: string;
  model: string;
  updatedAt: string;
};

export type AiProviderPresetMeta = {
  label: string;
  baseUrl: string;
  model: string;
  /** Shown in Settings when the preset has privacy caveats. */
  note?: string;
  /** True when no API key is required (Workers AI on the relay). */
  keyOptional?: boolean;
};

export const AI_PROVIDER_PRESETS: Record<AiProviderPreset, AiProviderPresetMeta> =
  {
    "workers-ai": {
      label: "Cloudflare Workers AI",
      baseUrl: "",
      model: "@cf/meta/llama-3.1-8b-instruct",
      note: "Included with the site. No key to store.",
      keyOptional: true,
    },
    gemini: {
      label: "Google Gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.0-flash",
      note: "Free tier may use prompts for model improvement — check Google's terms.",
    },
    groq: {
      label: "Groq",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
    },
    mistral: {
      label: "Mistral",
      baseUrl: "https://api.mistral.ai/v1",
      model: "mistral-small-latest",
    },
    openrouter: {
      label: "OpenRouter",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "openai/gpt-4o-mini",
    },
    openai: {
      label: "OpenAI",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
    },
    xai: {
      label: "xAI",
      baseUrl: "https://api.x.ai/v1",
      model: "grok-2-1212",
    },
    custom: {
      label: "Another service",
      baseUrl: "",
      model: "",
    },
  };

export function emptyAiProvider(): AiProviderConfig {
  const preset = AI_PROVIDER_PRESETS["workers-ai"];
  return {
    preset: "workers-ai",
    baseUrl: preset.baseUrl,
    apiKey: "",
    model: preset.model,
    updatedAt: new Date().toISOString(),
  };
}

function normalizePreset(raw: unknown): AiProviderPreset {
  if (typeof raw === "string" && raw in AI_PROVIDER_PRESETS) {
    return raw as AiProviderPreset;
  }
  return "workers-ai";
}

export function normalizeAiProvider(parsed: Record<string, unknown>): AiProviderConfig {
  const preset = normalizePreset(parsed.preset);
  const fallback = AI_PROVIDER_PRESETS[preset];
  return {
    preset,
    baseUrl:
      typeof parsed.baseUrl === "string" ? parsed.baseUrl.trim() : fallback.baseUrl,
    apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
    model:
      typeof parsed.model === "string" && parsed.model.trim()
        ? parsed.model.trim()
        : fallback.model,
    updatedAt:
      typeof parsed.updatedAt === "string"
        ? parsed.updatedAt
        : new Date().toISOString(),
  };
}

export function applyPreset(
  current: AiProviderConfig,
  preset: AiProviderPreset,
): AiProviderConfig {
  const meta = AI_PROVIDER_PRESETS[preset];
  return normalizeAiProvider({
    ...current,
    preset,
    baseUrl: meta.baseUrl,
    model: meta.model,
    apiKey: meta.keyOptional ? current.apiKey : "",
    updatedAt: new Date().toISOString(),
  });
}

export function providerStatusLabel(config: AiProviderConfig): string {
  const meta = AI_PROVIDER_PRESETS[config.preset];
  if (meta.keyOptional) return `${meta.label} · ready`;
  if (!config.apiKey.trim()) return `${meta.label} · key needed`;
  if (!config.model.trim()) return `${meta.label} · model needed`;
  return `${meta.label} · configured`;
}

export const aiProviderBag = defineBag<AiProviderConfig>({
  key: "wealth-os-ai-provider-v1",
  empty: emptyAiProvider,
  read: (p) => normalizeAiProvider(p),
});

export const loadAiProvider = aiProviderBag.load;
export const saveAiProvider = aiProviderBag.save;
export const clearAiProvider = aiProviderBag.clear;

/** Payload sent to `/api/coach` — symbols and weights only unless opted in. */
export type CoachPack = {
  asOf: string;
  headline: string;
  sections: Array<{ title: string; bullets: string[] }>;
};

export type CoachRelayRequest = {
  mode: "test" | "briefing" | "steelman" | "calibration";
  provider: Pick<AiProviderConfig, "preset" | "baseUrl" | "apiKey" | "model">;
  pack?: CoachPack;
};

export type CoachRelayResponse =
  | { ok: true; reply: string; model: string; citedFacts: string[] }
  | { ok: false; error: string };

export async function relayCoachRequest(
  body: CoachRelayRequest,
): Promise<CoachRelayResponse> {
  const early = validateCoachProvider(body.provider);
  if (early) return { ok: false, error: early };

  let res: Response;
  try {
    res = await fetch("/api/coach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return {
      ok: false,
      error: friendlyCoachError(
        e instanceof Error ? e.message : "network error",
        0,
      ),
    };
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    if (
      res.status === 404 ||
      res.headers.get("content-type")?.includes("text/html")
    ) {
      return {
        ok: false,
        error:
          "Coach is unreachable from this page — use the live site or check AI provider in Settings",
      };
    }
    return { ok: false, error: friendlyCoachError(null, res.status) };
  }

  if (
    data &&
    typeof data === "object" &&
    "ok" in data &&
    typeof (data as { ok: unknown }).ok === "boolean"
  ) {
    const typed = data as CoachRelayResponse;
    if (!typed.ok) {
      return { ok: false, error: friendlyCoachError(typed.error, res.status) };
    }
    return typed;
  }

  const raw =
    data && typeof data === "object" && "error" in data
      ? String((data as { error: unknown }).error)
      : null;
  return { ok: false, error: friendlyCoachError(raw, res.status) };
}

/** Client-side guard before hitting the relay. */
export function validateCoachProvider(
  provider: CoachRelayRequest["provider"],
): string | null {
  if (!provider.model?.trim()) {
    return "Choose a model in Settings → AI provider before generating";
  }
  const preset = provider.preset;
  const keyOptional = preset === "workers-ai";
  if (!keyOptional && !provider.apiKey?.trim()) {
    return "Add an API key in Settings → AI provider, or pick Workers AI";
  }
  return null;
}

/** Household-facing Coach errors — never echo raw browser/HTTP jargon. */
export function friendlyCoachError(
  message: string | null | undefined,
  status?: number,
): string {
  const msg = (message ?? "").trim();
  if (
    /networkerror|failed to fetch|load failed|network request failed|err_network|err_connection|err_internet|aborterror|the operation was aborted/i.test(
      msg,
    ) ||
    status === 0
  ) {
    return "Could not reach Coach — check your connection, then AI provider in Settings";
  }
  if (/internal error/i.test(msg) || status === 500) {
    return "Coach hit an internal error — check AI provider in Settings, or try again";
  }
  if (msg) return msg.slice(0, 240);
  if (status && status >= 500) {
    return "Coach is temporarily unavailable — try again in a moment";
  }
  if (status === 403 || status === 401) {
    return "Coach request was blocked — sign in again and retry";
  }
  if (status === 404) {
    return "Coach is unreachable from this page — use the live site or check AI provider in Settings";
  }
  return "Could not generate a reply — check AI provider in Settings";
}
