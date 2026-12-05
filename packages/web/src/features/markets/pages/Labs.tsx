/**
 * Labs: the scanner lab's scenarios — candidate ways of picking about 10
 * shares — each with its backtest and its live record, scored on prices that
 * came after each list was made. Tap one for its chart against the market.
 * Data: the nightly scan (`scan.lab`, written by scripts/scanner-lab.mjs).
 */

import { useSearchParams } from "react-router-dom";
import type { ScannerLabScenario } from "@/features/markets/lib/scoutCandleTypes";
import { useScoutCandle } from "@/features/markets/lib/scoutCandle";
import { EquityCurveChart } from "@/features/markets/components/EquityCurveChart";
import { CoinLabSection } from "@/features/markets/components/CoinLabSection";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { SectionTabs } from "@/shell/SectionTabs";
import { Card, CardHeader, Chip, EmptyHint, PageHeader } from "@/shared/ui";
import { cn, formatDate, pct } from "@/shared/format";

const pc = (v: number | null | undefined, digits = 1) => (v == null ? "–" : pct(v * 100, digits));

/** One short line on where a scenario stands live. */
function liveLine(s: ScannerLabScenario): string {
  const live = s.live;
  if (!live || live.sessions === 0) return "Live record not started";
  const weeks = Math.max(1, Math.round(live.sessions / 5));
  return `Live ${weeks} week${weeks === 1 ? "" : "s"}: ${pc(live.netVsMarket)} vs the market after costs`;
}

function statusChip(s: ScannerLabScenario) {
  if (s.control) return <Chip tone="neutral">Control</Chip>;
  if (s.live && s.live.wholeQuarters >= 8) {
    return (s.live.netVsMarket ?? 0) > 0 ? <Chip tone="positive">Ahead live</Chip> : <Chip tone="negative">Behind live</Chip>;
  }
  return s.backtest?.proven ? <Chip tone="accent">Passed backtest</Chip> : <Chip tone="neutral">Failed backtest</Chip>;
}

function ScenarioRow({ s, selected, onSelect }: { s: ScannerLabScenario; selected: boolean; onSelect: () => void }) {
  const bt = s.backtest;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-[var(--color-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]/35",
        selected && "bg-[var(--color-surface-muted)]",
      )}
    >
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-[var(--color-ink)]">{s.name}</span>
        {statusChip(s)}
        <span aria-hidden className="ml-auto text-[var(--color-muted)]">
          {selected ? "▾" : "›"}
        </span>
      </span>
      <span className="text-xs text-[var(--color-ink-secondary)]">{liveLine(s)}</span>
      {bt ? (
        <span className="text-xs text-[var(--color-muted)]">
          Backtest: {pc(bt.net)} a quarter vs the market after costs, ahead in {bt.netWins} of {bt.quarters} quarters
        </span>
      ) : null}
    </button>
  );
}

/** A scenario that is the momentum list with one sell rule added. */
const isExit = (s: ScannerLabScenario) => s.id.startsWith("exit-");

/**
 * What an exit did against the same list without it, in one plain line:
 * the backtest's quarterly result after costs, and the live one once there is
 * a live record for both.
 */
function exitVerdict(s: ScannerLabScenario, plain: ScannerLabScenario): string | null {
  const a = s.backtest?.net;
  const b = plain.backtest?.net;
  if (a == null || b == null) return null;
  const diff = a - b;
  const backtest =
    diff < 0
      ? `In the backtest this sell rule cost ${(Math.abs(diff) * 100).toFixed(1)}% a quarter after costs (${pc(a)} against the market, vs ${pc(b)} for the same list with no sell rule).`
      : `In the backtest this sell rule added ${(Math.abs(diff) * 100).toFixed(1)}% a quarter after costs (${pc(a)} against the market, vs ${pc(b)} for the same list with no sell rule).`;
  const la = s.live?.netVsMarket;
  const lb = plain.live?.netVsMarket;
  const liveLong = (s.live?.sessions ?? 0) >= 20 && (plain.live?.sessions ?? 0) >= 20;
  const liveText =
    liveLong && la != null && lb != null
      ? ` Live so far: ${pc(la)} vs ${pc(lb)} without it.`
      : " Live: too early to compare.";
  return backtest + liveText;
}

function ScenarioDetail({
  s,
  baseline,
}: {
  s: ScannerLabScenario;
  /** What this scenario is charted against: the plain list for an exit rule, else the placebo. */
  baseline: { scenario: ScannerLabScenario; label: string } | null;
}) {
  const bt = s.backtest;
  const live = s.live;
  const toPoints = (curve: Array<[string, number]>) => curve.map(([date, value]) => ({ date, value }));
  const base = baseline && baseline.scenario.id !== s.id ? baseline : null;
  const backtestSeries = [
    ...(bt ? [{ id: "scenario", label: s.name, color: "var(--color-accent)", points: toPoints(bt.curve) }] : []),
    ...(base?.scenario.backtest
      ? [{ id: "baseline", label: base.label, color: "var(--color-muted)", dashed: true, points: toPoints(base.scenario.backtest.curve) }]
      : []),
  ];
  const liveSeries = [
    ...(live && live.curve.length >= 2 ? [{ id: "scenario", label: s.name, color: "var(--color-accent)", points: toPoints(live.curve) }] : []),
    ...(base?.scenario.live && base.scenario.live.curve.length >= 2
      ? [{ id: "baseline", label: base.label, color: "var(--color-muted)", dashed: true, points: toPoints(base.scenario.live.curve) }]
      : []),
  ];
  const verdict = base && isExit(s) ? exitVerdict(s, base.scenario) : null;
  const fmt = (v: number) => pct(v * 100, 0);
  return (
    <Card className="space-y-4" data-testid="lab-detail">
      <div>
        <h2 className="text-base font-semibold text-[var(--color-ink)]">{s.name}</h2>
        <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">{s.hypothesis}</p>
        <p className="mt-1 text-xs text-[var(--color-muted)]">Rules: {s.rules}</p>
        {verdict ? (
          <p className="mt-2 rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] px-3 py-2 text-sm text-[var(--color-ink)]">
            {verdict}
          </p>
        ) : null}
      </div>

      <section aria-label="Live record">
        <CardHeader title="Live record" meta={live?.since ? `Since ${formatDate(live.since)}` : undefined} />
        <p className="text-sm text-[var(--color-ink)]">{live?.verdict ?? "Not started."}</p>
        {live && live.sessions > 0 ? (
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            {pc(live.total)} in total · {pc(live.vsMarket)} vs the market · {pc(live.netVsMarket)} after costs
          </p>
        ) : null}
        {liveSeries.length > 0 ? (
          <div className="mt-2">
            <EquityCurveChart series={liveSeries} formatValue={fmt} formatTick={fmt} />
          </div>
        ) : (
          <p className="mt-2 text-xs text-[var(--color-muted)]">The live chart appears once there is a week of record.</p>
        )}
        {live?.holdings.length ? (
          <p className="mt-2 text-xs text-[var(--color-ink-secondary)]">Holding now: {live.holdings.join(", ")}</p>
        ) : null}
      </section>

      {bt ? (
        <section aria-label="Backtest">
          <CardHeader title="Backtest" meta={`${bt.from ?? ""} to now`} />
          <p className="text-xs text-[var(--color-muted)]">
            How far ahead of the market (after costs) it would have been since the start; above 0 is ahead, below is behind.
            {base ? " The solid line is this way of picking; the dashed line is the comparison named under the chart." : ""}{" "}
            Today's index members flatter every backtest, so read this as a ceiling, not a forecast.
          </p>
          <div className="mt-2">
            <EquityCurveChart series={backtestSeries} formatValue={fmt} formatTick={fmt} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[var(--color-muted)]">Vs the average share</dt>
              <dd className="font-semibold tabular">{pc(bt.edge)} a quarter</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Typical quarter</dt>
              <dd className="font-semibold tabular">{pc(bt.median)}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Worst quarter vs market</dt>
              <dd className="font-semibold tabular">{pc(bt.worstNet)}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Trades a quarter</dt>
              <dd className="font-semibold tabular">{bt.tradesPerQuarter?.toFixed(0) ?? "–"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {s.notes.length > 0 ? (
        <section aria-label="Notes">
          <CardHeader title="Notes" />
          <ul className="space-y-1 text-xs text-[var(--color-ink-secondary)]">
            {s.notes.map((n) => (
              <li key={`${n.at}:${n.text.slice(0, 20)}`}>
                <span className="text-[var(--color-muted)]">{formatDate(n.at)} · </span>
                {n.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Card>
  );
}

export function LabsPage() {
  const { isDemo } = useAppMode();
  const { scan, loading } = useScoutCandle(isDemo);
  const [params, setParams] = useSearchParams();
  const lab = scan?.lab ?? null;
  const selectedId = params.get("s");
  const selected = lab?.scenarios.find((s) => s.id === selectedId) ?? null;
  const placebo = lab?.scenarios.find((s) => s.id === "placebo") ?? null;
  const plainList = lab?.scenarios.find((s) => s.id === "mom10") ?? null;
  const candidates = lab?.scenarios.filter((s) => !s.control && !isExit(s)) ?? [];
  const exits = lab?.scenarios.filter((s) => !s.control && isExit(s)) ?? [];
  const controls = lab?.scenarios.filter((s) => s.control) ?? [];
  const baseline =
    selected && isExit(selected) && plainList
      ? { scenario: plainList, label: "The same list without this sell rule" }
      : placebo
        ? { scenario: placebo, label: "10 random shares (what luck alone did)" }
        : null;
  const select = (id: string) => {
    const opening = id !== selectedId;
    setParams(opening ? { s: id } : {}, { replace: true });
    // On a phone the detail sits under the list: bring it into view.
    if (opening && window.innerWidth < 1024) {
      requestAnimationFrame(() => document.getElementById("lab-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  return (
    <div>
      <PageHeader title="Labs" meta="Looking back, not advice" />
      <SectionTabs section="research" />
      <p className="mb-4 max-w-2xl text-sm text-[var(--color-ink-secondary)]">
        Each scenario is a way of picking about 10 shares. Every night its list is recorded and frozen, then scored on the
        prices that came after. The live record decides; the backtest is only a guide.
        {lab?.rule ? ` ${lab.rule}` : ""}
      </p>
      {!lab ? (
        <EmptyHint>{loading ? "Loading the lab…" : "No lab results yet. They arrive with the next overnight scan from the home computer."}</EmptyHint>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Card padding={false} className="divide-y divide-[var(--color-line)] overflow-hidden" data-testid="lab-list">
              {candidates.map((s) => (
                <ScenarioRow key={s.id} s={s} selected={s.id === selectedId} onSelect={() => select(s.id)} />
              ))}
            </Card>
            {exits.length > 0 ? (
              <Card padding={false} className="divide-y divide-[var(--color-line)] overflow-hidden">
                <div className="px-4 pt-3 pb-2">
                  <p className="text-xs font-semibold text-[var(--color-muted)]">Same list, with a sell rule</p>
                  <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    Each is the momentum top 10 plus one classic way of selling. Charted against the same list with no sell rule.
                  </p>
                </div>
                {exits.map((s) => (
                  <ScenarioRow key={s.id} s={s} selected={s.id === selectedId} onSelect={() => select(s.id)} />
                ))}
              </Card>
            ) : null}
            {controls.length > 0 ? (
              <Card padding={false} className="divide-y divide-[var(--color-line)] overflow-hidden">
                <p className="px-4 pt-3 text-xs font-semibold text-[var(--color-muted)]">Controls: what no skill looks like</p>
                {controls.map((s) => (
                  <ScenarioRow key={s.id} s={s} selected={s.id === selectedId} onSelect={() => select(s.id)} />
                ))}
              </Card>
            ) : null}
            <p className="text-xs text-[var(--color-muted)]">Updated {formatDate(lab.asOf.slice(0, 10))}.</p>
          </div>
          {selected ? (
            <div id="lab-detail" className="scroll-mt-4">
              <ScenarioDetail s={selected} baseline={baseline} />
            </div>
          ) : (
            <Card className="hidden lg:block">
              <EmptyHint>Pick a scenario to see its chart against the market.</EmptyHint>
            </Card>
          )}
        </div>
      )}
      {scan?.coinLab ? <CoinLabSection lab={scan.coinLab} /> : null}
    </div>
  );
}
