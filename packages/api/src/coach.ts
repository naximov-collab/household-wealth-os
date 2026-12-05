/**
 * OpenAI-compatible Coach relay — keys pass through, never stored server-side.
 */

export type CoachRelayBody = {
  mode: "test" | "briefing" | "steelman" | "calibration";
  provider: {
    preset: string;
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  pack?: {
    asOf: string;
    headline: string;
    sections: Array<{ title: string; bullets: string[] }>;
  };
};

export type CoachRelayResult =
  | { ok: true; reply: string; model: string; citedFacts: string[] }
  | { ok: false; error: string };

const SYSTEM_PROMPT = `You are a household wealth coach for a UK couple managing their own investments.
You read structured facts only — never invent prices, holdings, or trades.
Rules:
- Never emit a buy, sell, or order instruction.
- Frame everything as questions and review prompts.
- Cite which fact in the pack supports each point.
- PAD (30-day) is a reminder, not a lock.
- Keep answers concise and plain English.`;

export async function handleCoachRelay(
  body: CoachRelayBody,
  ai?: Ai,
): Promise<CoachRelayResult> {
  const model = body.provider.model.trim();
  if (!model) return { ok: false, error: "Model is required" };

  const preset = body.provider.preset;
  const keyOptional = preset === "workers-ai";

  if (!keyOptional && !body.provider.apiKey.trim()) {
    return { ok: false, error: "API key is required for this provider" };
  }

  const userContent =
    body.mode === "test"
      ? 'Reply with exactly: "Coach relay OK — I will not recommend trades."'
      : body.mode === "steelman"
        ? formatSteelmanPrompt(body.pack)
        : body.mode === "calibration"
          ? formatCalibrationPrompt(body.pack)
          : formatPackPrompt(body.pack);

  if (
    (body.mode === "briefing" ||
      body.mode === "steelman" ||
      body.mode === "calibration") &&
    !body.pack
  ) {
    return { ok: false, error: "Pack is required" };
  }

  const maxTokens =
    body.mode === "test"
      ? 64
      : body.mode === "steelman"
        ? 700
        : body.mode === "calibration"
          ? 600
          : 900;

  try {
    if (preset === "workers-ai" && ai) {
      const reply = await runWorkersAi(ai, model, userContent, maxTokens);
      return {
        ok: true,
        reply,
        model,
        citedFacts: extractCitedFacts(body.pack),
      };
    }

    if (preset === "workers-ai" && !ai) {
      return {
        ok: false,
        error: "Workers AI binding is not configured on this Worker",
      };
    }

    const baseUrl = resolveBaseUrl(body.provider);
    if (!baseUrl) {
      return { ok: false, error: "Base URL is required for this provider" };
    }

    const reply = await runOpenAiCompatible({
      baseUrl,
      apiKey: body.provider.apiKey,
      model,
      userContent,
      maxTokens,
    });
    return {
      ok: true,
      reply,
      model,
      citedFacts: extractCitedFacts(body.pack),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Coach relay failed";
    return { ok: false, error: msg.slice(0, 240) };
  }
}

function resolveBaseUrl(provider: CoachRelayBody["provider"]): string {
  const raw = provider.baseUrl.trim().replace(/\/+$/, "");
  if (raw) return raw;
  const defaults: Record<string, string> = {
    openai: "https://api.openai.com/v1",
    groq: "https://api.groq.com/openai/v1",
    mistral: "https://api.mistral.ai/v1",
    openrouter: "https://openrouter.ai/api/v1",
    xai: "https://api.x.ai/v1",
    gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  };
  return defaults[provider.preset] ?? "";
}

function formatPackPrompt(
  pack: CoachRelayBody["pack"] | undefined,
): string {
  if (!pack) return "";
  const lines = [
    `Weekly briefing pack as of ${pack.asOf}.`,
    `Headline: ${pack.headline}`,
  ];
  for (const section of pack.sections) {
    lines.push(`\n## ${section.title}`);
    for (const b of section.bullets) lines.push(`- ${b}`);
  }
  lines.push(
    "\nWrite a short weekly briefing (3–5 paragraphs). End with two review questions. Do not recommend trades.",
  );
  return lines.join("\n");
}

function formatCalibrationPrompt(
  pack: CoachRelayBody["pack"] | undefined,
): string {
  if (!pack) return "";
  const lines = [
    `Journal calibration pack as of ${pack.asOf}.`,
    `Headline: ${pack.headline}`,
  ];
  for (const section of pack.sections) {
    lines.push(`\n## ${section.title}`);
    for (const b of section.bullets) lines.push(`- ${b}`);
  }
  lines.push(
    "\nSummarise calibration patterns in plain English (2–4 short paragraphs). Name recurring themes without judgement or a win rate. End with two reflective questions. Do not recommend trades.",
  );
  return lines.join("\n");
}

function formatSteelmanPrompt(
  pack: CoachRelayBody["pack"] | undefined,
): string {
  if (!pack) return "";
  const lines = [
    `Steelman pack as of ${pack.asOf}.`,
    `Name: ${pack.headline}`,
  ];
  for (const section of pack.sections) {
    lines.push(`\n## ${section.title}`);
    for (const b of section.bullets) lines.push(`- ${b}`);
  }
  lines.push(
    "\nWrite the case for and against, in plain words, with sections: Bull case, Bear case, What would change your mind (as questions). Use only facts from the pack. Tag news items as supporting or challenging when relevant. Do not recommend trades.",
  );
  return lines.join("\n");
}

function extractCitedFacts(pack: CoachRelayBody["pack"] | undefined): string[] {
  if (!pack) return [];
  return pack.sections.flatMap((s) => s.bullets).slice(0, 12);
}

async function runOpenAiCompatible(args: {
  baseUrl: string;
  apiKey: string;
  model: string;
  userContent: string;
  maxTokens: number;
}): Promise<string> {
  const url = `${args.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  if (!url.startsWith("https://")) {
    throw new Error("Base URL must use HTTPS");
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${args.apiKey}`,
    },
    body: JSON.stringify({
      model: args.model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: args.userContent },
      ],
      max_tokens: args.maxTokens,
      temperature: 0.3,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      text.slice(0, 120) || `Provider returned ${res.status}`,
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("Empty reply from provider");
  return content;
}

async function runWorkersAi(
  ai: Ai,
  model: string,
  userContent: string,
  maxTokens: number,
): Promise<string> {
  const res = await ai.run(model as keyof AiModels, {
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userContent },
    ],
    max_tokens: maxTokens,
  });
  if (typeof res === "string") return res.trim();
  if (res && typeof res === "object" && "response" in res) {
    const r = (res as { response?: string }).response;
    if (r) return r.trim();
  }
  throw new Error("Workers AI returned an empty reply");
}
