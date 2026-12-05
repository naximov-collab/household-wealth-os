/**
 * Plain-English explainers for terms the household sees on cards and tables.
 * One source so the same word gets the same explanation on every page.
 * Keep each entry to one or two short sentences, no jargon inside jargon.
 */
export const GLOSSARY = {
  xirr: "Money-weighted annual return. It counts when you put cash in or took it out, so it is the return you actually earned.",
  twr: "Time-weighted annual return. It ignores the timing of your deposits and withdrawals, so it is fair to compare against a fund or index.",
  drawdown:
    "How far the price or portfolio has fallen from its previous high. 36% below the year high means it is a long way from the top — a study fact, not a buy signal.",
  rsi: "A 0–100 score of recent price momentum. Low means the name has been selling off; high means it has been running up. Not a buy or sell by itself.",
  runway:
    "How many months your cash and savings would cover essential spending if income stopped.",
  essentials:
    "Bills and spending you cannot easily cut: housing, utilities, food, insurance, debt payments.",
  apr: "Annual percentage rate — the yearly cost of borrowing including interest and standard fees.",
  ltv: "Loan to value — the mortgage balance as a share of the property value. Lower is safer and usually cheaper.",
  pad: "Days since each purchase. The chip counts down to 30 days. Not a sell lock — work’s own dealing process stays at work.",
  isa: "Individual Savings Account — investments held here grow free of UK income and capital gains tax.",
  sipp: "Self-invested personal pension — tax-relieved pension pot you manage yourself; locked until the minimum pension age.",
  gia: "General investment account — a normal taxable account with no ISA or pension wrapper.",
  btl: "Buy to let — a property owned to rent out rather than live in.",
  bnpl: "Buy now, pay later — short instalment plans that count as debt until the last payment.",
  sharesave:
    "Workplace share plan: you save monthly for three or five years, then choose to buy shares at a price fixed at the start, or take the cash back.",
  vesting:
    "The dates your granted shares or options become yours to keep or sell.",
  cpi: "Consumer price index — the official inflation measure. Figures marked CPI-adjusted are shown in today's money.",
  fourPercentRule:
    "A rule of thumb: spending about 4% of a portfolio each year is usually sustainable over a long retirement. Not a guarantee.",
  netWorth:
    "Everything you own (property, investments, cash) minus everything you owe (mortgages, loans, cards).",
  monthlyNet:
    "Income minus essential bills for the month, before discretionary spending.",
  stressTest:
    "A what-if that applies one shock (market fall, rate rise, house price drop, lost income) to today's figures to see how much room you have.",
  benchmark:
    "A market index used as a comparison point so you can see whether your picks beat simply holding the market.",
  concentration:
    "How much of the portfolio sits in a few holdings. High concentration means one bad result moves the whole picture.",
  thesis:
    "The reason you hold something. Stale means the note has not been reviewed for a long time.",
  realised:
    "Gains or losses locked in by selling. Unrealised means still on paper.",
  demoMode:
    "Synthetic household data so you can explore every page. Nothing here is your real money.",
  liveMode:
    "Your household's real figures, stored on this device and synced through the private API.",
  keywordTagging:
    "Transactions whose description contains one of a category's keywords are tagged with that category automatically.",
  reconciled:
    "The bank balance you typed matches what the imported transactions add up to.",
  tape: "The daily price history this app uses for charts, RSI, and rule checks — the same story you would glance at on a market chart. A holding chart and the overnight Ideas prices can be different series; when they are, the page says so.",
  steelman:
    "The strongest opposing case before you decide — bull and bear laid out so you hear the other side. Not a recommendation.",
  scout:
    "A research desk. The retirement brief shows the equity mix, names to study, and when a holding is rich or finished. Lenses shortlist more names. Saved picks live on the watchlist. You do not buy from this page.",
  scoutRecalc:
    "Reloads the Demo seed or the Ideas snapshot already on this device, then re-runs match ranking here. It does not call Yahoo. Live momentum and drawdown refresh on the home computer after the US close — open Ideas again to pick up last night's numbers.",
  needsYou:
    "The short list of items that deserve a look first — each one says what happened and what you can do.",
  clearance:
    "Work’s pre-approval to trade your own money. Optional to log here; the app shows the 30-day rule as a clock on each purchase.",
  fit: "How well a name matches the Ideas lenses you picked — a 0–100 study score, not a buy signal. Quality and growth count only when they were measured, from SEC filings or a study seed. A sector label does not stand in for them. When a filing shows sales divided by assets for one period, that figure is turnover, not a growth rate. The shortlist and every watch row use the same number, and it updates after each night’s prices.",
  watchConditions:
    "Checks you attach to a watched name (for example a weak RSI, or a deep fall from the year high). When every check is true, the watchlist marks the name ready — time to study, not a buy.",
  journal:
    "A decision you log before a trade — intent, thesis, and invalidation — so you can grade the outcome later.",
  hlTrade:
    "A trade you place yourself at Hargreaves Lansdown. Wealth OS never sends orders.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
