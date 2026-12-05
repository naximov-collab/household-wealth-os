/**
 * Labs: Bitcoin and Ether, when to be out. Two trend rules on each coin
 * (scripts/coin-lab.mjs), counted in coins against simply holding: the
 * backtest as a guide, the frozen nightly record as the test. Each row opens
 * in place, so the share lab's selection is left alone.
 */

import { EquityCurveChart } from "@/features/markets/components/EquityCurveChart";
import { trendLine, trendVerdict } from "@/features/crypto/lib/coinTrendCopy";
import type { CoinLab, CoinRule } from "@/features/markets/lib/scoutCandleTypes";
import { Card, Chip } from "@/shared/ui";
import { formatDate, pct } from "@/shared/format";

const pc = (v: number | null | undefined) => (v == null ? "–" : pct(v * 100, 0));
const times = (v: number | null | undefined) => (v == null ? "–" : `${v.toFixed(2)}×`);

/** The rule's curve (coins against holding − 1) and a flat dashed line for holding. */
function series(rule: CoinRule, curve: Array<[string, number]>) {
  const points = curve.map(([date, value]) => ({ date, value }));
  return [
    { id: "rule", label: `${rule.name} rule`, color: "var(--color-accent)", points },
    { id: "hold", label: "Holding the coin", color: "var(--color-muted)", dashed: true, points: points.map((p) => ({ date: p.date, value: 0 })) },
  ];
}

function RuleDetail({ coin, rule, cost }: { coin: string; rule: CoinRule; cost: number }) {
  const bt = rule.backtest;
  const live = rule.live;
  return (
    <div className="space-y-3 px-4 pb-4">
      <p className="text-xs text-[var(--color-muted)]">Rules: {rule.rules}</p>
      {rule.now ? <p className="text-sm text-[var(--color-ink)]">Now: {trendLine(rule)}.</p> : null}
      <section aria-label={`${coin} ${rule.name} live record`}>
        <p className="text-xs font-semibold text-[var(--color-ink)]">Live record{live?.since ? ` since ${formatDate(live.since)}` : ""}</p>
        <p className="text-sm text-[var(--color-ink)]">{live?.verdict ?? "Not started: the first nightly run starts it."}</p>
        {live && live.curve.length >= 2 ? (
          <div className="mt-2">
            <EquityCurveChart series={series(rule, live.curve)} formatValue={pc} formatTick={pc} />
          </div>
        ) : null}
      </section>
      {bt ? (
        <section aria-label={`${coin} ${rule.name} backtest`}>
          <p className="text-xs font-semibold text-[var(--color-ink)]">Backtest, {formatDate(bt.from)} to now</p>
          <p className="text-xs text-[var(--color-muted)]">
            How many more (above 0) or fewer (below 0) coins the rule held than simply holding, after{" "}
            {(cost * 100).toFixed(2).replace(/0$/, "")}% each way.
          </p>
          <div className="mt-2">
            <EquityCurveChart series={series(rule, bt.curve)} formatValue={pc} formatTick={pc} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[var(--color-muted)]">Coins at the end vs holding</dt>
              <dd className="font-semibold tabular">{times(bt.coinsVsHold)}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Quarters ahead / level / behind</dt>
              <dd className="font-semibold tabular">
                {bt.ahead} / {bt.level} / {bt.behind}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Worst fall: rule vs holding</dt>
              <dd className="font-semibold tabular">
                −{pc(bt.maxDd).replace(/^\+/, "")} vs −{pc(bt.holdMaxDd).replace(/^\+/, "")}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Trades a year</dt>
              <dd className="font-semibold tabular">{bt.tradesPerYear?.toFixed(0) ?? "–"}</dd>
            </div>
          </dl>
        </section>
      ) : null}
    </div>
  );
}

export function CoinLabSection({ lab }: { lab: CoinLab }) {
  return (
    <Card padding={false} className="mt-4 overflow-hidden" data-testid="coin-lab">
      <div className="px-4 pt-3 pb-2">
        <h2 className="text-sm font-semibold text-[var(--color-ink)]">Bitcoin and Ether: when to be out</h2>
        <p className="mt-0.5 max-w-2xl text-xs text-[var(--color-muted)]">
          Two trend rules on each coin, frozen on {formatDate(lab.frozen)}. Success is counted in coins: selling and buying
          back has to end with more coins than simply holding. {lab.note} Every sale is taxable.
        </p>
      </div>
      <div className="divide-y divide-[var(--color-line)] border-t border-[var(--color-line)]">
        {lab.coins.flatMap((c) =>
          c.rules.map((r) => (
            <details key={`${c.symbol}-${r.id}`} className="group">
              <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
                <span className="font-semibold text-[var(--color-ink)]">
                  {c.name}, {r.name}
                </span>
                <Chip tone={r.backtest?.proven ? "positive" : "neutral"}>{trendVerdict(r)}</Chip>
                <span className="text-xs text-[var(--color-muted)]">
                  {r.backtest ? `Backtest ${times(r.backtest.coinsVsHold)} coins vs holding` : ""}
                  {r.now ? ` · now ${r.now.in ? "above" : "below"} the line` : ""}
                </span>
              </summary>
              <RuleDetail coin={c.name} rule={r} cost={lab.cost} />
            </details>
          )),
        )}
      </div>
    </Card>
  );
}
