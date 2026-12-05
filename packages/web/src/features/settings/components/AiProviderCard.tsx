import { useEffect, useState } from "react";
import {
  AI_PROVIDER_PRESETS,
  applyPreset,
  loadAiProvider,
  providerStatusLabel,
  friendlyCoachError,
  relayCoachRequest,
  saveAiProvider,
  type AiProviderConfig,
  type AiProviderPreset,
} from "@/features/settings/lib/aiProviderStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { onBagsChange } from "@/features/sync/bagStore";
import { Button, Card, CardHeader, Chip } from "@/shared/ui";

export function AiProviderCard() {
  const { isDemo } = useAppMode();
  const { showToast } = useToast();
  const [config, setConfig] = useState<AiProviderConfig>(() => loadAiProvider());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    return onBagsChange(["wealth-os-ai-provider-v1"], () => {
      setConfig(loadAiProvider());
    });
  }, []);

  function persist(next: AiProviderConfig) {
    if (isDemo) return;
    const saved = { ...next, updatedAt: new Date().toISOString() };
    setConfig(saved);
    saveAiProvider(saved);
    setTestResult(null);
  }

  function onPresetChange(preset: AiProviderPreset) {
    persist(applyPreset(config, preset));
  }

  async function onTest() {
    if (isDemo) {
        showToast({ title: "Demo mode", detail: "Switch to Live to save and test an AI provider." });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await relayCoachRequest({
        mode: "test",
        provider: {
          preset: config.preset,
          baseUrl: config.baseUrl,
          apiKey: config.apiKey,
          model: config.model,
        },
      });
      if (result.ok) {
        setTestResult(result.reply);
        showToast({ title: "Coach relay OK", detail: result.model, tone: "success" });
      } else {
        setTestResult(friendlyCoachError(result.error));
        showToast({ title: "Test failed", detail: result.error, tone: "warn" });
      }
    } catch (e) {
      const msg = friendlyCoachError(e instanceof Error ? e.message : null);
      setTestResult(msg);
      showToast({ title: "Test failed", detail: msg, tone: "warn" });
    } finally {
      setTesting(false);
    }
  }

  const meta = AI_PROVIDER_PRESETS[config.preset];
  const status = providerStatusLabel(config);

  return (
    <Card className="mb-4 max-w-xl space-y-4">
      <CardHeader
        title="AI provider"
        meta="Who writes Coach notes"
        action={
          <Chip tone={meta.keyOptional || config.apiKey ? "accent" : "warn"}>
            {status}
          </Chip>
        }
      />
      <p className="text-sm text-[var(--color-muted)]">
        Coach can use a service you already pay for. The key stays in the
        household backup and is sent only when Coach asks a question — it is
        not written to a log.
      </p>

      <label className="block text-sm font-medium text-[var(--color-ink)]">
        Preset
        <select
          value={config.preset}
          disabled={isDemo}
          onChange={(e) => onPresetChange(e.target.value as AiProviderPreset)}
          className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-sm text-[var(--color-ink)]"
        >
          {(Object.keys(AI_PROVIDER_PRESETS) as AiProviderPreset[]).map((id) => (
            <option key={id} value={id}>
              {AI_PROVIDER_PRESETS[id].label}
            </option>
          ))}
        </select>
      </label>

      {meta.note ? (
        <p className="text-xs text-[var(--color-warn)]">{meta.note}</p>
      ) : null}

      {config.preset === "custom" || config.baseUrl !== meta.baseUrl ? (
        <label className="block text-sm font-medium text-[var(--color-ink)]">
          Base URL
          <input
            type="url"
            value={config.baseUrl}
            disabled={isDemo}
            placeholder="https://api.example.com/v1"
            onChange={(e) => persist({ ...config, baseUrl: e.target.value })}
            className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-sm text-[var(--color-ink)]"
          />
        </label>
      ) : null}

      {!meta.keyOptional ? (
        <label className="block text-sm font-medium text-[var(--color-ink)]">
          API key
          <input
            type="password"
            autoComplete="off"
            value={config.apiKey}
            disabled={isDemo}
            onChange={(e) => persist({ ...config, apiKey: e.target.value })}
            className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-sm text-[var(--color-ink)]"
          />
        </label>
      ) : null}

      <label className="block text-sm font-medium text-[var(--color-ink)]">
        Model
        <input
          type="text"
          value={config.model}
          disabled={isDemo}
          onChange={(e) => persist({ ...config, model: e.target.value })}
          className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-sm text-[var(--color-ink)]"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={testing || isDemo}
          onClick={() => void onTest()}
        >
          {testing ? "Testing…" : "Test Coach"}
        </Button>
        {isDemo ? (
          <span className="text-xs text-[var(--color-muted)]">
            Demo mode — switch to Live to save keys.
          </span>
        ) : null}
      </div>

      {testResult ? (
        <p className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2 text-xs text-[var(--color-muted)]">
          {testResult}
        </p>
      ) : null}
    </Card>
  );
}
