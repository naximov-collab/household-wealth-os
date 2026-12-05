/**
 * Holding steelman — rules-based bull/bear plus optional AI narrative (A5).
 */

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { TapeStats } from "@investment-tracker/engine";
import { currentDate } from "@investment-tracker/core";
import {
  buildHoldingSteelmanPack,
  buildRulesSteelman,
  evaluateRulesForHolding,
  type NewsHeadline,
} from "@/features/markets/lib/holdingSteelman";
import { loadSteelmanNews } from "@/features/markets/lib/steelmanNews";
import { loadJournal } from "@/features/markets/lib/journalStore";
import { useInsightsBag } from "@/features/markets/lib/insightsStore";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";
import {
  loadAiProvider,
  friendlyCoachError,
  relayCoachRequest,
} from "@/features/settings/lib/aiProviderStore";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { Button, Card, Chip, InfoTip } from "@/shared/ui";

export function HoldingSteelmanCard({
  symbol,
  displayName,
  stats,
  bookWeightPct,
}: {
  symbol: string;
  displayName: string;
  stats: TapeStats | null;
  bookWeightPct: number | null;
}) {
  const { isDemo } = useAppMode();
  const { file: insights } = useInsightsBag(isDemo);
  const policy = loadMarketPolicy();
  const conviction = policy.convictionSymbols.some(
    (s) => s.toUpperCase() === symbol.toUpperCase(),
  );

  const thesis = useMemo(
    () =>
      insights.notes.find(
        (n) => n.id.toUpperCase() === symbol.toUpperCase(),
      ) ?? null,
    [insights.notes, symbol],
  );

  const lastJournal = useMemo(() => {
    return loadJournal()
      .filter((j) => j.symbol.toUpperCase() === symbol.toUpperCase())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  }, [symbol]);

  const ruleHits = useMemo(
    () => evaluateRulesForHolding(symbol, stats),
    [symbol, stats],
  );

  const [news, setNews] = useState<NewsHeadline[]>([]);
  const [newsMsg, setNewsMsg] = useState<string | null>(null);
  const [newsLoading, setNewsLoading] = useState(true);
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setNewsLoading(true);
    setNewsMsg(null);
    void loadSteelmanNews(symbol).then((result) => {
      if (cancelled) return;
      setNews(result.items);
      setNewsMsg(result.message);
      setNewsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const rules = useMemo(
    () =>
      buildRulesSteelman({
        stats,
        conviction,
        thesis,
        ruleHits,
        bookWeightPct,
      }),
    [stats, conviction, thesis, ruleHits, bookWeightPct],
  );

  const pack = useMemo(
    () =>
      buildHoldingSteelmanPack({
        asOf: currentDate(),
        symbol,
        displayName,
        stats,
        bookWeightPct,
        conviction,
        thesis,
        ruleHits,
        lastJournal: lastJournal ?? null,
        news,
      }),
    [
      symbol,
      displayName,
      stats,
      bookWeightPct,
      conviction,
      thesis,
      ruleHits,
      lastJournal,
      news,
    ],
  );

  async function generateAiSteelman() {
    if (isDemo) return;
    setAiBusy(true);
    setAiReply(null);
    const provider = loadAiProvider();
    try {
      const result = await relayCoachRequest({
        mode: "steelman",
        provider: {
          preset: provider.preset,
          baseUrl: provider.baseUrl,
          apiKey: provider.apiKey,
          model: provider.model,
        },
        pack,
      });
      if (result.ok) setAiReply(result.reply);
      else setAiReply(`Could not generate: ${result.error}`);
    } catch (e) {
      setAiReply(friendlyCoachError(e instanceof Error ? e.message : null));
    } finally {
      setAiBusy(false);
    }
  }

  const linkClass =
    "text-xs font-semibold text-[var(--color-accent)] hover:underline";

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            For and against
            <InfoTip term="steelman" />
          </p>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            The case for and against, from prices, your notes and the news.
            You decide.
          </p>
        </div>
        {!isDemo ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={aiBusy}
            onClick={() => void generateAiSteelman()}
          >
            {aiBusy ? "Generating…" : "Generate with AI"}
          </Button>
        ) : null}
      </div>

      {aiReply ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-ink)]">
          {aiReply}
        </p>
      ) : null}

      {rules.thesisDrift ? (
        <p className="rounded-[var(--radius-md)] border border-[var(--color-warn)]/40 bg-[var(--color-wash-warn)] px-3 py-2 text-xs text-[var(--color-ink-secondary)]">
          {rules.thesisDrift}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            Bull case
          </p>
          <ul className="list-disc space-y-1 pl-4 text-sm text-[var(--color-muted)]">
            {rules.bull.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            Bear case
          </p>
          <ul className="list-disc space-y-1 pl-4 text-sm text-[var(--color-muted)]">
            {rules.bear.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
          What would change your mind
        </p>
        <ul className="list-disc space-y-1 pl-4 text-sm text-[var(--color-muted)]">
          {rules.mindChangers.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </div>

      {news.length > 0 ? (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            News digest
          </p>
          <ul className="space-y-2">
            {news.slice(0, 5).map((n) => (
              <li
                key={n.url}
                className="flex flex-wrap items-start gap-2 text-sm"
              >
                <Chip
                  tone={
                    n.tag === "supports"
                      ? "positive"
                      : n.tag === "challenges"
                        ? "warn"
                        : "neutral"
                  }
                >
                  {n.tag}
                </Chip>
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-0 flex-1 text-[var(--color-ink)] hover:underline"
                >
                  {n.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : newsLoading ? (
        <p className="text-xs text-[var(--color-muted)]">Loading headlines…</p>
      ) : (
        <p className="text-xs text-[var(--color-muted)]">
          {newsMsg ?? "No recent headlines for this symbol."}
        </p>
      )}

      <details className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-canvas)] px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-[var(--color-muted)]">
          What the Coach saw
        </summary>
        <div className="mt-2 space-y-2">
          {pack.sections.map((s) => (
            <div key={s.title}>
              <p className="text-xs font-semibold text-[var(--color-ink)]">
                {s.title}
              </p>
              <ul className="mt-0.5 list-disc pl-4 text-xs text-[var(--color-muted)]">
                {s.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>

      <p className="text-xs text-[var(--color-muted)]">
        Configure AI in{" "}
        <Link to="/settings" className={linkClass}>
          Settings
        </Link>
        . Educational, not advice.
      </p>
    </Card>
  );
}
