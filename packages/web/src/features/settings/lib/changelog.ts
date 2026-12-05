/**
 * Product version + user-facing change list.
 * The site shows whatever is baked into this file at build time —
 * that is the version running in production once this build is deployed.
 *
 * Newest release first. Keep notes short and non-technical.
 */

type ChangelogRelease = {
  version: string;
  date: string;
  title: string;
  notes: string[];
};

export const CHANGELOG: ChangelogRelease[] = [
  {
    version: "0.17.7",
    date: "2026-12-04",
    title: "Ahead or behind, at a glance",
    notes: [
      "Charts that test one way against another (the share and coin labs, your portfolio against its benchmark) shade the gap between the two lines: green where the solid line, the one being tested, is ahead of the dashed comparison, red where it's behind. A rule that lost to simply holding now reads as red, not as a line you have to trace.",
      "Both lines are named at their right-hand end, so you can tell the tested line from the comparison without the key.",
    ],
  },
  {
    version: "0.17.6",
    date: "2026-12-04",
    title: "Clearer chart axes",
    notes: [
      "Line charts label their axis at round steps (0%, +250%, +500%) instead of the padded edges (+618%, −145%), so the top label matches where the line actually peaks. Percentage charts no longer get 100 points of empty space above and below.",
      "Where a chart compares two lines, the key under it shows where each one ends, so a small line under a much bigger one can be read without squinting at the axis.",
    ],
  },
  {
    version: "0.17.5",
    date: "2026-12-03",
    title: "Airbnb owner statements read properly",
    notes: [
      "A short-let owner statement (a month of bookings with total price, payment fees, manager fee, VAT, cleaning and owner payout per stay) is now read figure by figure from its Totals row, not guessed at. It files one line each for the month's rent, platform fees, manager fee with VAT, and cleaning, dated the last day of the month, the way your earlier ones were filed.",
      "Before filing, it checks the totals add up to the owner payout. If they don't, nothing is filed and the note says so. A difference the statement doesn't explain, such as a payout a few pounds more than price less fees, waits in Check these as its own line.",
    ],
  },
  {
    version: "0.17.4",
    date: "2026-12-03",
    title: "Agent statements: rent no longer counted twice",
    notes: [
      "When the reader picks up the same rent twice from an agent statement (once from the Net column, once from the Gross), the copy is left out if that makes the statement add up exactly to what the agent paid you. The lines then file straight away, with a note naming the line left out. Two genuine identical fees are never merged unless the totals prove it.",
    ],
  },
  {
    version: "0.17.3",
    date: "2026-12-03",
    title: "Statements read more carefully, full tax record download",
    notes: [
      "Letting agent statements no longer gain a phantom rent line from the opening balance carried over from last month. Balances and payments to you are taken out before the statement is read.",
      "Each statement is checked against itself: rent less the fees must equal what the agent paid you. If it doesn't add up, it's read once more and told what's wrong; if it still doesn't, every line waits in Check these instead of counting.",
      "A line whose date or amount isn't printed on the document, or whose property isn't named (\"paid the plumber £85\"), now waits in Check these instead of being filed to a guessed property. A supplier you've filed to a property before still counts as naming it.",
      "The Evidence card is now Evidence and records, with a second button, Everything (.zip): the evidence pack plus the lines waiting for a check, the year's settings and tax figures as Tax record.json, and step-by-step instructions to give an AI model with the folder so it can re-check every line against its original.",
    ],
  },
  {
    version: "0.17.2",
    date: "2026-12-03",
    title: "Tax evidence download",
    notes: [
      "Tax › Tracker has a new Evidence card. Download (.zip) gives one file for the chosen tax year: every kept receipt and statement in a folder per property or consultancy, named by date and what it was, plus Entries.csv (each line with the file behind it) and Totals.csv (by stream and category), ready for an accountant or HMRC.",
      "The originals are unlocked on your own device as the zip is made. Lines still waiting in Check these are left out, and any original that can't be fetched is marked in Entries.csv rather than stopping the download.",
    ],
  },
  {
    version: "0.17.1",
    date: "2026-12-03",
    title: "Tax tracker files itself",
    notes: [
      "The Tracker now opens on one box: type or dictate a line (\"Annex cleaning £45 yesterday\"), or add receipt photos, PDF statements, CSVs or spreadsheets. On iPhone the button offers Take Photo, Photo Library or Choose File. Each is read in a few seconds and filed to the right property or consultancy and category, learning from how you've filed similar things before. A letting agent statement becomes the rent plus each fee. Long statements are read a section at a time and take a minute or so.",
      "Each drop lists what it filed (date, stream, category, amount) next to Undo.",
      "Lines the reader isn't sure of (no clear stream, an odd date, a tax year that isn't set up, a possible duplicate) wait in Check these and don't count until you accept or fix them. Everything else can be undone straight after with Undo.",
      "The original of every receipt and statement is kept, encrypted with the household key, and opens from its entry with Show the original. Sending the same file twice is caught. Files up to about 6 MB are kept; if keeping one fails, its figures are still filed.",
    ],
  },
  {
    version: "0.17.0",
    date: "2026-12-03",
    title: "Tax tracker",
    notes: [
      "Tax now opens on a Tracker: income and expenses for each property and any self-employed work, totalled by stream and category, with each stream's ownership split and where it goes on the return. Tap any entry to fix or delete it, or add one by hand.",
      "Tax to set aside so far works it out per person the way the earlier tracker did: the extra tax on top of a PAYE salary, Class 4 NI on self-employed profit, the cheaper of actual costs or the £1,000 property allowance, the mortgage interest credit, and what's still to cover after payments on account. An estimate from what's recorded, not tax advice.",
      "Every setting from the earlier tracker (salary, interest, payments on account, relief brought forward, rates and bands, ownership shares) can be edited under Settings, with a still-needed checklist. The allowance headroom page moved to the Allowances tab.",
    ],
  },
  {
    version: "0.16.1",
    date: "2026-12-03",
    title: "Today's date filled in",
    notes: [
      "Add to plan on the Calendar now always opens on today's date, whichever month you are looking at. A day's own + still opens on that day.",
      "Editing a bank or savings account now sets Balance as of to today, so updating a balance no longer keeps the old date. New accounts already started on today.",
    ],
  },
  {
    version: "0.16.0",
    date: "2026-12-02",
    title: "Bitcoin and Ether: when to be out",
    notes: [
      "Each Bitcoin and Ether card on Crypto now says where the coin stands against its 200-day average and since when, with what selling below the line and buying back above it has done to the number of coins over the whole price history. Bitcoin: 0.72× the coins of holding. Ether: 3.11×, but not statistically proven. A fact and its record, not a buy or sell call.",
      "Labs has a new group, Bitcoin and Ether: when to be out, with two trend rules on each coin (200-day and 20-week average). Each shows its backtest counted in coins, quarters ahead, level and behind, worst fall against holding, and a frozen nightly live record that starts tonight.",
      "Assumes 0.75% each way. Crypto cannot sit in an ISA, so every sale is taxable, and buying back within 30 days is matched to the sale for tax.",
    ],
  },
  {
    version: "0.15.1",
    date: "2026-12-01",
    title: "Plainer scan labels and chart keys",
    notes: [
      "Your holdings on Ideas now say what the scanner's rules would do with each one: Keep (top 30 for momentum), No signal (mid-pack), Sell signal (bottom 30%, not proven on its own) or Not scanned, with a one-line key. A rank past halfway reads \"Bottom 9%\" instead of \"Top 92%\".",
      "Charts with two lines (Labs, Performance) name both under the chart, and hovering shows each line's value without the old \"fc\" label. On Labs the dashed line is 10 random shares (what luck alone did), or for a sell rule the same list without that rule.",
    ],
  },
  {
    version: "0.15.0",
    date: "2026-11-30",
    title: "The simpler layout is now the only layout",
    notes: [
      "Everyone gets the simpler layout; the switch in Settings is gone. Wealth is Investments (holdings inside), Performance, Crypto and Net worth. Ideas is the Market scan and This week, with Labs and More tools (Risk, Strategy, Alerts).",
      "Retired: Watchlist, Decisions, Coach, the separate Portfolio page, the weekly briefing on Today and the old Ideas lists. Old links and phone alerts land on Ideas, Investments or Today instead. Nothing saved was deleted.",
      "Your price rules moved to the Alerts page: add a rule (RSI falls to, RSI rises to, or a fall below the 1-year high) or remove one. Rules on Strategy's conviction names stay on Strategy.",
      "A share you do not own now shows where it stands in the Market scan instead of the old decision tools. Today's Needs you and its badge count only unopened alerts and household flags; what to do with investments is in This week.",
      "Also gone from Today: the earnings-date and watchlist-ready rows, and coin holding pages lose the old decide tools and the for-and-against case (the Crypto page keeps each coin's weekly read).",
      "Fix: the overnight price refresh now reaches every ticker before refreshing any twice. Before, held shares were refreshed over and over and watched tickers never, so a price rule on a share you do not hold (NatWest's, last checked 11 November) was never checked.",
    ],
  },
  {
    version: "0.14.2",
    date: "2026-11-30",
    title: "Phone alerts only for what you would act on",
    notes: [
      "Phone alerts now come from the Market scan: a share joining the list (with its conviction), and a holding whose momentum falls to the bottom 30% of the ranking. Each change is sent once. The first check records today's list quietly, so you are not sent all ten names at once.",
      "Your own price rules (for example Tesla's 50/200-day crosses from Strategy) now reach your phone when they fire overnight, not just the Alerts page.",
      "The weekly \"trend broken\" alert is no longer sent: none of the weekly readings beat simply holding in ten years of prices. Past ones stay listed on Alerts.",
      "\"Momentum faded\" on Ideas and the holding page now means the bottom 30% of the ranking, the exit that was actually tested. Before, any holding outside the top 30% was called faded.",
    ],
  },
  {
    version: "0.14.1",
    date: "2026-11-30",
    title: "More tools: only what earns its place",
    notes: [
      "Simpler layout: More tools now holds Risk, Strategy and Alerts. Watchlist (the Market scan watches about 500 shares for you), Decisions (a diary) and Coach (a retelling of Today and Risk) are gone from it. What you mark Done is still recorded in the background, and Labs keeps the live record of the scanner.",
      "Investments shows how spread the book is in one line, for example \"behaves like about 4 equal holdings · one name is 47% of it\", with a link to Risk. Concentration is the risk the exit tests point to, not timing.",
    ],
  },
  {
    version: "0.14.0",
    date: "2026-11-30",
    title: "Ideas: just the scan and what to do",
    notes: [
      "Simpler layout: Ideas is now two cards. The Market scan (buy candidates and where your holdings stand) and This week (only things to act on). Until the first nightly scan it says when it will fill in.",
      "Gone from Ideas in the simpler layout: the signals lab, weekly scan, daily divergence list, lenses, shortlist, for and against, and the notepad. None of them is proven to work; what is being tested live is on Labs.",
      "This week on Ideas and Today drops the long \"Do nothing\" list for one line saying how many holdings show untested chart signals, with a link to Labs. The cash line now points to the Market scan.",
      "The Research section is now called Ideas everywhere, matching the page it opens.",
    ],
  },
  {
    version: "0.13.3",
    date: "2026-11-30",
    title: "Unilever’s ice-cream split, and adjustments that stay put",
    notes: [
      "Unilever’s December 2025 separation of The Magnum Ice Cream Company is now in the book: one Magnum share for every five Unilever shares, then the consolidation that turned 65 Unilever shares into 57 whole shares, with the cash paid for the spare fraction. Selling both closes them with a real gain or loss.",
      "A quantity typed in by hand no longer puts a share back on the list after it has been sold. If a new import changes the holding underneath an adjustment, that adjustment steps aside and is marked Review adjustment, so it can be checked or cleared.",
      "A Hargreaves Lansdown CSV that does not say ISA or SIPP asks which account it is before the rows are added. If the client name on the file is the other person, it asks before the two histories are mixed.",
    ],
  },
  {
    version: "0.13.2",
    date: "2026-11-30",
    title: "Clickable companies, clearer trade look-back",
    notes: [
      "Every company in \"Gain by company\" now opens its share page.",
      "\"Your trades, looking back\" shows each best and worst buy as what the share did in the year after you bought it next to what its market did (for example \"+480% · market +13%\"), instead of only the difference. It is what the share did, whether or not you still held it.",
      "When your three biggest winners made more than your whole gain, the card now says so plainly: the rest of your shares lost money overall.",
    ],
  },
  {
    version: "0.13.1",
    date: "2026-11-30",
    title: "The market scan on each holding page",
    notes: [
      "Simpler layout: under \"What to do\" on a holding you own, one line says where the share stands in tonight's market scan (for example \"Rank 372 of 494: momentum has faded; the scanner would not hold it\"), and, when momentum has faded, what history says about selling on that alone.",
    ],
  },
  {
    version: "0.13.0",
    date: "2026-11-30",
    title: "An honest benchmark, and your own trades looking back",
    notes: [
      "The VWRL and VUAG benchmarks on Performance are now total return (dividends reinvested) and priced from your first trade. Before, every cash flow older than five years of daily prices was priced at the first price on file (VWRL at £89.95 in November 2021 instead of £67.71 in May 2020), and dividends were left out, so the benchmark looked much weaker than it was. From May 2020 to now VWRL returned about 13% a year with dividends.",
      "\"Your return\" is now priced from real prices for every share you have held, including ones you sold, back to 2016, instead of today's price or the trade price for dates before the last five years. The page header says how much of it rests on real closes.",
      "Simpler layout, Performance: a new fold, \"Your trades, looking back\", shows how many of your buys beat their market over the next 12 months, how much of your gain came from your three biggest winners, how your winning buys looked on the day you bought them, and how many shares you sold went on to beat the market. Looking back, not a forecast.",
    ],
  },
  {
    version: "0.12.0",
    date: "2026-11-30",
    title: "Market scan: buy candidates with a conviction score",
    notes: [
      "Simpler layout, Ideas: a new Market scan card ranks about 500 large, tradable shares across the US, UK and Europe every night on how much they rose over the last year (leaving out the latest month), each within its own market.",
      "Buy candidates are the scanner's 10-share list (the same list the Labs page tracks live), minus what you already own, each with a conviction score from 0 to 100. The score says how past shares in the same situation did, judged by rank, how much the share swings, and how far it sits below its high, against all past top-ranked shares. One line gives what similar past cases did after your dealing costs: how often they became big winners, how often they trailed the market, and how often they fell 30% or more behind it.",
      "Your holdings show where each stands today: strong (top 30), fine, or momentum faded (the scanner would not hold it), with what history says about selling on that alone.",
      "The list's own record is stated plainly: in ten years of prices it beat the average share in 24 of 35 quarters, but past results are flattered because today's index members include the shares that rose into them. Candidates to check, not advice. The card fills in after the first nightly run.",
    ],
  },
  {
    version: "0.11.2",
    date: "2026-11-30",
    title: "What history says, in plain words",
    notes: [
      "Every tested chart reading now says one of three things: \"Proven to work\", \"Not statistically proven to work\" or \"Has lost money in the past\", followed by one sentence, for example \"since 2017, shares did 2.4% worse than the market on average over the next 26 weeks (2,643 past cases)\".",
      "\"Against the index\" and \"not a reliable difference\" are gone. \"The market\" means the share's own index fund (S&P 500, FTSE 100 or STOXX Europe 600) over the same dates.",
      "Your swing line now reads \"Has lost money in the past\" with the loss per swing across the whole list, instead of a t-statistic.",
    ],
  },
  {
    version: "0.11.1",
    date: "2026-11-30",
    title: "Labs: five classic sell rules, tested live",
    notes: [
      "Labs has a new section, Same list with a sell rule: the momentum top 10 with one classic way of selling each (a bearish RSI divergence, a blow-off, a close under the 200-day average, a 25% trailing stop, a close under the 55-day low).",
      "Each is charted against the same list with no sell rule, with one plain line on what the rule cost or added. In the backtest every one cost money: from about 2% a quarter (blow-off) to over 4% (trailing stop). Their live records start now.",
    ],
  },
  {
    version: "0.11.0",
    date: "2026-11-30",
    title: "Labs: ways of picking shares, tested live",
    notes: [
      "New Labs page under Research: eight ways of picking about 10 shares (momentum, big winners, leaders on a dip, volatile and calm momentum, momentum plus a classic chart signal, and a random-10 placebo as the yardstick).",
      "Each one's list is recorded every night and frozen, then scored on the prices that came after. Tap a scenario for its reasoning, its live record, and a chart of how far ahead of or behind the market it has been, next to the placebo.",
      "The backtest charts show how each would have done since 2018, after your dealing costs. They are flattered by using today's index members, so the live record is what decides.",
      "Fixed: the daily chart-signal evidence published overnight was being dropped before it reached the site.",
    ],
  },
  {
    version: "0.10.2",
    date: "2026-11-30",
    title: "\"Sell to rebuy cheaper\" now properly tested",
    notes: [
      "The retirement brief only says \"rich, sell to rebuy below a price\" once that trade has paid in past prices. Before, it passed if the price merely dipped at some point afterwards, which nearly always happens.",
      "The test now replays the trade: sell at the next open, buy back at the rebuy price, or after about three months if it never gets there, counting dealing costs and any dividends missed while out. Across 451 past cases on about 1,200 shares it lost 2.7% of the shares per trade on average, so the brief will stop suggesting it from tonight's run.",
      "The overnight log now says what each step did, including what the chart scan published.",
    ],
  },
  {
    version: "0.10.1",
    date: "2026-11-30",
    title: "Shares held on Investments",
    notes: [
      "Simpler layout: the Investments list shows how many shares you hold of each company, as a Shares column on a computer and next to the share of the book on a phone.",
      "Share counts everywhere now have thousands separators (6,200 rather than 6200).",
    ],
  },
  {
    version: "0.10.0",
    date: "2026-11-28",
    title: "34 daily chart signals, each tested against ten years of prices",
    notes: [
      "Your holdings are now read on daily candles for the classic signals: MACD crosses and divergences, golden and death crosses, 20-day over 50-day, new 52-week highs and lows on volume, breaks of a three-month range on volume, heavy buying and selling, on-balance-volume divergences, double tops and bottoms, head and shoulders (and inverse), triangles, bull and bear flags, engulfing days, hammers, shooting stars, dojis at support or resistance, hidden RSI divergences and stochastic turns.",
      "Each one is tested every night on about 1,200 shares: how the shares did over the next 20 sessions, against the index and against an ordinary day, after dealing costs. A signal only becomes something to do on This week when that edge has held up; a sell also has to save more than the cost of selling. The rest show under \"Do nothing\" with what history says.",
      "On the first full test, none of the 34 has paid after costs. The closest, a MACD divergence down, was followed by a 0.2% shortfall against an ordinary day over a month, smaller than the cost of selling.",
      "Holding pages show how much the share typically moves in a day (ATR); hover it for where a stop two ATRs below the price would sit.",
    ],
  },
  {
    version: "0.9.11",
    date: "2026-11-28",
    title: "Chart readings use finished candles only",
    notes: [
      "Your swing line is now tested exactly as it fires: two daily closes at or over the RSI line, selling and buying back at the next morning's open. Across about 1,200 shares it still has not paid after costs (about −0.7% a swing at 70/50).",
      "Readings ignore a day that is still trading and a week that is not over, so a call made at lunchtime or on a Wednesday no longer rests on a part-candle.",
      "A day where the price feed sent a close but no high or low is filled from the open and close, instead of being dropped or read as zero.",
      "RSI on a completely flat stretch now reads 50, not 100.",
    ],
  },
  {
    version: "0.9.10",
    date: "2026-11-28",
    title: "This week says \"Do nothing\", and why, in plain words",
    notes: [
      "The fold under This week is now \"Do nothing on the other chart readings\". Each reading gets one row: what the chart shows, which holdings show it, and one sentence on why it is not a reason to buy or sell, for example how the shares did against the index after the same reading in the past.",
      "Each company appears once. One whose readings point opposite ways (overbought on the daily chart but turning up on the weekly) is listed once under \"Readings point both ways\", and two tickers for one company count as one.",
    ],
  },
  {
    version: "0.9.9",
    date: "2026-11-28",
    title: "One company counts once in This week",
    notes: [
      "This week and the tiny-positions check now join lines with the same name, so a company priced under two tickers in different accounts counts once. Alphabet, held as GOOG in one account and GOOGL in another, is no longer listed as a tiny position.",
    ],
  },
  {
    version: "0.9.8",
    date: "2026-11-28",
    title: "Adjust a holding from its own page",
    notes: [
      "Each holding page now has an Adjust button per account under Lots, so a wrong ticker, quantity or price is fixed there. Before, it sent you to another page that only linked back.",
      "A holding with no price now opens its own page, says no price was found and opens Adjust ready for the right ticker. On Investments its card reads \"No price · tap to fix\". Saving a new ticker moves the page to that ticker.",
      "Simpler layout, Performance: the two figures are now \"Yearly return on your money\" and \"Yearly return of your picks\", each saying what it counts. The largest past fall is gone from that page.",
    ],
  },
  {
    version: "0.9.7",
    date: "2026-11-28",
    title: "Preview: every investment page down to its one job",
    notes: [
      "With \"Try the simpler layout\" on, each investment page now answers one question, and each figure appears in one place.",
      "Investments: what you own and what it is worth. Portfolio is folded in: one list by company (tap All, ISA or SIPP for each line, its purchases and Adjust), showing value, gain, share of the book and a flag for anything bought in the last 30 days. Trend chips stay on each holding page.",
      "Performance: how you have done against the index. Three return figures, the index comparison and value over time, then two folds: what drove it (gain by company, cash put in) and trades and sales.",
      "Crypto: one value with the gain, then the coins, then value over time. Net worth: one number, what you own and owe, and the areas it is made of (planning tools are gone from that grid).",
      "Ideas leads with this week; the two signal lists sit inside one \"Signals lab\". Coach is one weekly briefing. Decision calibration moved to Decisions.",
      "Wealth tabs are now Investments, Performance, Crypto and Net worth. Research is Ideas and More tools, which holds Watchlist, Decisions, Alerts, Strategy, Coach and Risk.",
    ],
  },
  {
    version: "0.9.5",
    date: "2026-11-28",
    title: "Preview: one clear answer on each holding page",
    notes: [
      "New switch at the top of Settings: \"Try the simpler layout\". It only affects the device you turn it on, and turning it off puts everything back.",
      "With it on, a holding you own shows one answer under the price: Hold, Review, or a trade that has paid after costs in ten years of prices. When the chart leans one way it says so, marked untested, for example \"Hold · chart leans weak (untested)\".",
      "Everything behind the answer (chart readings with their track record, your RSI rules, the retirement brief label, and the case for and against) sits under one \"Why\". Company facts and purchases are folded. The four separate decision boxes are hidden.",
      "Nothing changes for anyone with the switch off. Try it and say what to change; once you approve, it becomes the only layout.",
    ],
  },
  {
    version: "0.9.4",
    date: "2026-11-28",
    title: "Fewer boxes on Ideas and holding pages",
    notes: [
      "First step of simplifying the investment pages. Ideas is back to just the short \"This week\" card: the shape bar and the list of every holding are gone from it.",
      "Holding pages lose the extra \"This week\" box added in 0.9.2. A single, clearer answer for each holding comes next, as a preview you can switch on in Settings.",
    ],
  },
  {
    version: "0.9.3",
    date: "2026-11-28",
    title: "Prices no longer drop off a holding, and a tidier Portfolio",
    notes: [
      "Importing an HL file cleared that person’s prices until the next price run, and if that run did not finish the values stayed blank. This morning that left all of Sam’s holdings without a value, so Portfolio showed dashes and the book fell back to cost. An import now keeps each holding’s last price per share, a refresh keeps a holding’s last price when it cannot fetch a new one, and the site prices again straight away when a holding it can price has no value. Until this version is open on your device, tapping Refresh prices restores the values.",
      "Every Portfolio row now says Adjust. Holdings you have changed by hand carry an Adjusted tag instead of a different button.",
      "The Ticker column shows a dash rather than repeating the holding’s name when there is no ticker, and the opened row no longer repeats the owner and account tags.",
      "The Largest open holdings card is gone from Investments; Portfolio lists every holding.",
      "The Match trades card is gone from Import holdings. Matching runs by itself after every import.",
    ],
  },
  {
    version: "0.9.2",
    date: "2026-11-28",
    title: "Every holding's line for the week, and a scorecard for the suggestions",
    notes: [
      "Ideas lists every holding once with a coloured dot: an action this week, something to review, a signal to watch, or nothing. Holdings with nothing to do fold away, and each name opens its holding page.",
      "Each holding page shows its own line from the \"This week\" card, with any signal readings and what history says about them.",
      "Marking a trade done on the card (a swing trim, a buy-back, a top-up or an exit) now also records it in Decisions, so it is matched to your Hargreaves Lansdown import and graded like your other decisions.",
      "Ideas keeps a scorecard of past trade suggestions: how the price moved since each was shown, whether or not you acted. It grades the rules, not you, and fills in as suggestions build up.",
      "Removed old panels nothing showed any more.",
    ],
  },
  {
    version: "0.9.1",
    date: "2026-11-27",
    title: "Today counts your bank cash and this month's planned income",
    notes: [
      "Cash runway on Today now uses the cash in your bank accounts when no cash figure is typed, as the Calendar already did. It no longer reads 0 months while the savings sit in your accounts.",
      "This month's income and bills include dated plans, such as a salary or rent set to start in a given month. Before, only undated regular lines counted, so income showed £0.",
      "Income that has already arrived still counts towards the month. A planned bill already matched to a bank payment is not counted twice.",
      "Runway still divides by regular bills only, so a one-off such as a tax bill does not swing it. The bar now shows the monthly bills figure it uses.",
      "Coach, Stress test and Plan use the same cash figure.",
    ],
  },
  {
    version: "0.9.0",
    date: "2026-11-27",
    title: "This week: a short list of what to do, instead of lists of names",
    notes: [
      "Today and Ideas now open with a \"This week\" card: at most three things to do, each from a rule you set or a signal that has paid after costs in ten years of prices. When nothing qualifies it says \"All clear\". Done and Next week buttons clear an item.",
      "No position is ever flagged for being big. A trim only comes from your swing rule (sell a slice at a high daily RSI, buy it back lower), and only once history shows it paying. Today it does not: on Tesla, 20 past swings at RSI 70 lost about 8.6% of the slice each after costs, and across the list the rule lost money too, so a high RSI shows as context with that figure.",
      "Once you mark a swing trim done, the card watches for your buy-back line and tells you when to buy back.",
      "Holdings under 1% of the household book get one monthly \"decide: commit or clear\" prompt, which you can switch off on Strategy.",
      "New money stays as cash unless a tested idea beats it; the card says how much is waiting.",
      "Ideas shows the shape of the book (largest names, how many equal-sized holdings it behaves like). The weekly scan, divergences, lenses and shortlist are folded into Signals lab sections below.",
      "Strategy has a new section for these rules: actions per week, the swing sell and buy-back RSI, and the tiny-positions prompt.",
    ],
  },
  {
    version: "0.8.4",
    date: "2026-11-27",
    title: "Daily RSI divergence on Ideas",
    notes: [
      "Ideas now looks for RSI divergence on the daily chart, the way it is drawn in TradingView: the price makes a lower low while RSI(14) makes a higher low, or the mirror at a high. The old weekly version needed three swings and almost never fired.",
      "Fresh divergences from the last five sessions get their own section on the weekly scan card, with the two lows (or highs) and RSI readings. Bullish ones are shown for any name, bearish ones only for holdings. A bullish one also counts on the Technical lens.",
      "Every night the signal is retested on ten years of the Ideas list. The section says what usually followed over the next month, against the index, against an ordinary day, and after HL costs. Until it beats an ordinary day by a reliable margin it is shown as Watch, and it never sends a phone alert.",
    ],
  },
  {
    version: "0.8.3",
    date: "2026-11-27",
    title: "Coin verdicts follow the same evidence rule as Ideas",
    notes: [
      "The weekly chart verdict on each coin on the Crypto page now follows the same rule as Ideas. If ten years of history does not back a verdict, it shows as a grey \"Watch\" item, such as \"Watch: trend broken\", not as a coloured action, and it says what followed that verdict against the index.",
      "A verdict keeps its colour (Room to add, Wait to rebuy, Exit, Trend broken) only once the backtest backs it. The coin card and the Ideas list always use the same words for the same chart.",
    ],
  },
  {
    version: "0.8.2",
    date: "2026-11-27",
    title: "An early read for SpaceX and other recent listings",
    notes: [
      "Shares listed less than about nine months ago, like SpaceX, now get a clear early read from the prices there are: room to add, hold, hold and wait to add, or wait to add. Each comes with the caveat that it rests on little history, has not been tested, and that there is no full year of results yet to value the company.",
      "The early read appears on the holding page and always in the Ideas weekly list for a holding, instead of a generic hold that talked about a long trend it did not have.",
      "On a recent listing, the chart facts say \"average since listing\" and \"high since listing\" rather than 40-week and 3-year figures.",
    ],
  },
  {
    version: "0.8.1",
    date: "2026-11-27",
    title: "Ideas catch up on European trading days",
    notes: [
      "On a US holiday the nightly price check skipped the night, even though London and Europe had traded. It now runs whenever any of the three markets has a new close, so Thanksgiving's European prices and the corrected tickers are in today's Ideas.",
      "The old Smurfit Kappa ticker is gone (the company is in the list as Smurfit Westrock), so every name in the scan now has prices.",
    ],
  },
  {
    version: "0.8.0",
    date: "2026-11-26",
    title: "Ideas only claim what history backs",
    notes: [
      "The retirement brief's 12-month check is stricter and fairer: it uses only company figures that had been published at the time, counts dividends, takes off dealing costs, and compares each pick with an index fund for the same market. A list opens only when it beat the index in a way that holds across years, including recent ones.",
      "Each weekly chart verdict (trend broken, turning up, stretched and others) was tested on ten years of prices for about 1,100 shares. The Ideas card now says what followed each verdict against the index. A verdict history does not back is shown as \"Watch\".",
      "So far history does not back \"trend broken\" as a reason to sell, so those phone alerts pause until it does. You still see the verdict on the Ideas page.",
      "A 12-month check more than eight days old is treated as missing, so a stale result never opens a list.",
    ],
  },
  {
    version: "0.7.18",
    date: "2026-11-26",
    title: "Ideas scan: right tickers, right trading days, SpaceX covered",
    notes: [
      "About 120 shares in the idea scan never had prices, because the list used the wrong codes for some European exchanges. 72 now use the right codes (Air Liquide, BNP Paribas, Atlas Copco, Volvo, Crédit Agricole and others); 47 that were taken over, delisted or listed twice are gone.",
      "Each share is now judged on its own exchange's last finished trading day, with holidays, so London and European price signals count, and a day still trading is never read as finished.",
      "Recent listings such as SpaceX now get a weekly trend reading and a fall-from-high figure (from the high since listing), marked as short history.",
      "Valuations for US-listed Chinese shares no longer compare earnings in yuan with a price in dollars; where earnings are not reported in dollars, no valuation is shown.",
    ],
  },
  {
    version: "0.7.17",
    date: "2026-11-26",
    title: "Holdings alerts no longer depend on the home computer",
    notes: [
      "The website now reads the weekly trend of every holding itself, each weeknight after the US close, from the prices it already keeps. \"Trend broken\" alerts and the holdings in the weekly scan stay current even when the home computer is off or asleep.",
      "If the home computer misses two weeknights in a row, your phone gets one \"Ideas not updated\" notice, and the Ideas page says since when. Before, a stale scan looked the same as a fresh one.",
      "The nightly price check publishes prices first and reads the insider-buying filings afterwards, so a slow or failed filing read no longer costs the night. Each filing is now read in one request and kept between nights, so the step takes minutes instead of over an hour.",
    ],
  },
  {
    version: "0.7.16",
    date: "2026-11-26",
    title: "Crypto has its own Wealth tab, and each coin says what its chart means",
    notes: [
      "Crypto is now a tab in Wealth, next to Risk and Net worth, so the coins are one tap away instead of hidden behind the Net worth tiles.",
      "Each coin on the Crypto page shows what its weekly chart says, in the same words Ideas uses for held shares: Room to add, Hold, Wait to rebuy, Exit or Trend broken. It also says whether the price is rising or falling over the last eight weeks, whether it is above its 40-week average, how far it is under its three-year high, and its weekly RSI.",
      "Open coin page takes you to the coin's own page, with the same verdict, a 12-month price line, trend signals and the case for and against, like a share.",
      "On a coin's page, the decision board now counts what you hold in that coin instead of £0.",
    ],
  },
  {
    version: "0.7.15",
    date: "2026-11-20",
    title: "Firefox saves to the household copy straight away",
    notes: [
      "In Firefox, changes were only sent to the shared household copy the next time the site was opened (or when you pressed Push changes), so the phone and other devices could lag behind. Firefox now saves within a couple of seconds of a change, the same as Chrome and Safari.",
    ],
  },
  {
    version: "0.7.14",
    date: "2026-11-20",
    title: "Portfolio update from 0.7.13 now applies on every browser",
    notes: [
      "The one-time portfolio update from 0.7.13 (SpaceX IPO shares, ShareSave sales left out of profit) did not run in Firefox. It now runs as soon as the site opens, saves straight away, and then refreshes prices so values follow the corrected share counts.",
    ],
  },
  {
    version: "0.7.13",
    date: "2026-11-20",
    title: "SpaceX IPO shares and ShareSave sales counted properly",
    notes: [
      "The SpaceX IPO payments on 12 June are now counted as the IPO shares they bought (at the IPO price), not as a fee. Share counts match HL without a manual fix, the money paid stays in the cost, and each IPO purchase has its own 30-day clock.",
      "Sales of shares that arrived without a purchase in the HL file, such as Employer ShareSave shares moved into the ISA, no longer count as pure profit. They are left out of realised profit and of the return figures, and the Investments page says how much was left out.",
      "Your book updates itself the first time you open the site; there is nothing to re-import.",
      "The nightly retirement brief now lists your current holdings from the website, so sold names drop off and new ones such as SpaceX appear.",
    ],
  },
  {
    version: "0.7.12",
    date: "2026-11-19",
    title: "Saving no longer stays on",
    notes: [
      "Saves on the phone were taking about a third of a second; it was the Saving label that would not clear. When the phone and the computer both had the site open and had each refreshed prices, each thought it had changes the other lacked, so they kept re-uploading in turn and Saving stayed on.",
      "The two devices now agree on which copy wins when neither is newer, so they settle after at most one extra upload. Fresh prices always beat older ones.",
      "When the app spots something not yet uploaded, it now uploads straight away instead of waiting up to a minute.",
      "Recent saves in Settings now names the section behind each catch-up save.",
    ],
  },
  {
    version: "0.7.11",
    date: "2026-11-19",
    title: "Saves start within two seconds",
    notes: [
      "A change now starts uploading within two seconds, even while other parts of the app keep saving in the background. Before, each background write restarted the short wait, so an upload could be put off for a long time.",
      "A save that hangs on the network (iOS can leave one stuck after the app was in the background) now gives up after 45 seconds and tries again, instead of holding up every later save.",
      "Recent saves in Settings now also shows how long a save waited before its upload started.",
    ],
  },
  {
    version: "0.7.10",
    date: "2026-11-19",
    title: "Fewer uploads, and a record of each save",
    notes: [
      "Opening a page with your portfolio on it no longer re-uploads the whole household copy. Before, each page opened sent an extra full upload that your real change then had to wait behind.",
      "Adjusting a holding now goes up as one save instead of three.",
      "Settings, Shared Live sync has a new Recent saves list: when each save from this device happened, how long it took, which parts were slow, and what set it off. If a save on the phone still feels slow, a screenshot of that list shows where the time goes.",
    ],
  },
  {
    version: "0.7.9",
    date: "2026-11-19",
    title: "Price tickers checked as you type",
    notes: [
      "When you correct a holding's price ticker, the app now looks it up straight away and shows the price it found.",
      "If there is no price, it says so and offers the right listing to tap. HL's own short codes need the exchange ending, so OCDO becomes OCDO.L (London) and WKL becomes WKL.AS (Amsterdam).",
      "Picking a suggestion also resets the currency and pence setting, so they follow the new listing.",
    ],
  },
  {
    version: "0.7.8",
    date: "2026-11-19",
    title: "Faster saving on the phone",
    notes: [
      "Each change now goes up in a single upload. Before, the app first asked the server whether anything had changed, and the first save after opening the app also downloaded the whole household copy before sending yours.",
      "That copy now loads quietly in the background a moment after you open the app, so your first save is as quick as the rest.",
      "Figures the app works out by itself after a change (today's valuation point, coin price history) no longer send a second upload straight after yours. They go up a few seconds later, or with your next change.",
      "You never have to wait for Saving to finish: changes are kept on the phone straight away, and if you close the app mid-upload it carries on the next time you open it.",
    ],
  },
  {
    version: "0.7.7",
    date: "2026-11-19",
    title: "Bitcoin and Ether in the weekly read",
    notes: [
      "Coins on the Crypto page, such as Bitcoin and Ether, now count as holdings in the weekly scan. They start showing after you next open the site and the home computer's nightly run has finished.",
      "If a coin's weekly trend breaks, your phone gets the same trend-broken alert as a share, once per break.",
      "Ideas lists a held coin at the top when its weekly chart says add, wait or exit.",
      "Tapping a coin opens its own page: the verdict, a year of prices (in pounds for Bitcoin and Ether), what you hold and what it cost, and an Open Crypto button. Company facts and HL lots are left off.",
      "Shares you hold that are outside the scanned list of about 1,100 names are now read each night too, so they get the same weekly read and alert.",
    ],
  },
  {
    version: "0.7.6",
    date: "2026-11-16",
    title: "Dark mode polish",
    notes: [
      "Calendar days with money in or out are readable in dark mode — the light gloss on those cells is gone at night.",
      "Buttons that are switched off (for example Push changes in Demo) now look clearly greyed out in both light and dark mode.",
      "Loading placeholders no longer flash white in dark mode.",
      "The last old names are gone from the Ideas cash box, Coach and the guide, and the optional AI briefing is asked for the case for and against in plain words.",
    ],
  },
  {
    version: "0.7.5",
    date: "2026-11-16",
    title: "Dark mode",
    notes: [
      "When your iPhone is in dark mode, the app is too — darker cards on a dark background, the same green and red for money, and buttons that stay readable.",
      "The last few old names in the advice text are gone too: rows on Today now say \"Save an idea to the watchlist\" and \"Open decisions\".",
    ],
  },
  {
    version: "0.7.4",
    date: "2026-11-16",
    title: "Colours mean one thing, and fewer sideways tables",
    notes: [
      "Green and red now only mean money or prices going up or down. Labels such as Past 30 days, Ready and Book loaded are neutral, and trend chips say Above or Below the 50-day average instead of 50d ▲.",
      "Every fold-away section opens the same way, with the same turning arrow.",
      "Negative amounts use a proper minus sign everywhere, the same width as the plus.",
      "Ideas opens on the weekly list with its verdicts; the lenses and shortlist sit behind Filter by lens.",
      "On a phone the retirement table fits the screen, home energy shows one card per month (latest six first), and Tax shows your allowances and the 5 April checklist first, with the input forms one tap away.",
    ],
  },
  {
    version: "0.7.3",
    date: "2026-11-16",
    title: "Plain words for the investing pages",
    notes: [
      "The app's own jargon is gone from the screens: Scout is now Ideas, Steelman is For and against, the tape is the price history, Fit is Match, the journal is Decisions, and PAD is the 30-day rule. The Markets page is called Investments.",
      "The guide uses the same words. The copy on Google Drive still has the old names until it is next updated.",
      "The price line on a holding now says which currency it is in — US dollars or pence — instead of showing pounds.",
    ],
  },
  {
    version: "0.7.2",
    date: "2026-11-16",
    title: "A holding opens with its verdict",
    notes: [
      "The top of a holding now says in one sentence what the weekly chart shows — Hold, Stretched, Trend broken — with a simple line of the last twelve months' prices underneath.",
      "The signals, facts and the case for and against still follow below for when you want the detail.",
    ],
  },
  {
    version: "0.7.1",
    date: "2026-11-16",
    title: "One way around, one list of what needs you",
    notes: [
      "Money, Wealth and Research now work the same way: open the section and its pages are in one row of tabs under the title. Wealth has Investments, Portfolio, Performance, Risk and Net worth; Research has Ideas, Watchlist, Alerts, Decisions, Strategy and Coach.",
      "The menu is down from 30 entries to 11 — Today, the three sections, the planning pages, Import, Settings and Guide.",
      "Net worth is a new Wealth page with every area as a tile — Property, ShareSave, Private holdings, Crypto, Debts — plus allocation, debt mix and the largest lines.",
      "Today fits on about one and a half phone screens: the headline, Needs you, and one card for this month. Everything else moved to Net worth.",
      "Needs you is the one list: phone alerts you have not opened, this week's top three, then household flags. Each is one tappable row. The number on the Today tab and on the app icon counts that list — everything except low-priority flags, which still show on Today; Coach and Risk point to it instead of repeating it.",
    ],
  },
  {
    version: "0.7.0",
    date: "2026-11-16",
    title: "Calendar first, and no more silent save failures",
    notes: [
      "The calendar now starts near the top of the screen. The page has one title, the Money pages sit in one row you can swipe, and the repeated heading and breadcrumb inside the calendar are gone. Upload a statement from Accounts.",
      "If changes on a device have not reached the household copy for ten minutes, a red banner says so on every page with a Try again button. It remembers across visits, so a save that keeps failing cannot hide again the way it did from September to November.",
      "Prices say how fresh they are — \"updated 12 minutes ago\" — and turn amber when markets have traded since. Prices still refresh by themselves when you open the app.",
      "A holding page has a Find on HL button that opens Hargreaves Lansdown on that share, ready to deal.",
    ],
  },
  {
    version: "0.6.2",
    date: "2026-11-15",
    title: "Easier on an iPhone",
    notes: [
      "The Home Screen app no longer slides under the clock and battery at the top of an iPhone, and it gets a proper app icon.",
      "Text is never smaller than easy-to-read on a phone, buttons and links are a thumb's width to tap, and typing in a box no longer zooms the page. Pinch-to-zoom works again.",
      "Portfolio cards are three short lines — name and value, who holds it and the gain, and one note only when it matters. Tap a card to open the holding; purchases sit behind Show. ISA, SIPP and By company are one row of filters.",
      "A holding page now opens with the essentials: the price, that day's move, what you hold and the gain, plus today's alert if there was one. The decision card no longer shows twice.",
      "The calendar opens on this month on a phone, with one row of controls and no box-inside-a-box scrolling in the year view.",
      "Today shows the three most important flags with Show more for the rest. Settings leads with sync, alerts and backup, links the rest in one list, and folds the technical cards under Advanced.",
      "Long pages fold their detail on a phone — Performance, Markets and Coach lead with the answer. What's new shows the last five releases, with earlier ones one tap away.",
    ],
  },
  {
    version: "0.6.1",
    date: "2026-11-15",
    title: "Phone alerts only when a holding's trend breaks",
    notes: [
      "Your phone now buzzes for one thing: a holding the Scout weekly scan marks Trend broken. Price-move alerts and the overnight chart checks no longer send notifications.",
      "Each break alerts once. It alerts again only if that holding recovers and later breaks again, or after you sell and buy back.",
      "One break opens that holding. Several at once open the Scout. Every break is also listed on the Alerts page.",
      "The move-size setting is gone, since nothing uses it now. Trend broken is not an instruction to sell.",
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-15",
    title: "Phone alerts for big price moves",
    notes: [
      "Turn on alerts once from the Home Screen app (Settings or the new Alerts page) and your phone buzzes when something you hold or watch moves past your threshold since the last close — checked every five minutes while London and New York are open.",
      "Pick 2%, 3%, 4%, 5%, 7% or 10%, or Off. A name alerts once at that size, again at twice and three times as far, and starts fresh the next trading day.",
      "Tap an alert to land straight on that holding. When several names move at once, the alert opens the new Alerts page with every recent alert in one list.",
      "The overnight chart checks (RSI, drawdown, average crossings) now reach your phone too, instead of waiting unseen on the site.",
      "Saving to the shared household copy works again. Since early September a server setting stopped every device from saving, so entries stayed only in the browser that made them. Open the site once on each device you used and they merge in.",
      "Prices come from Yahoo and can trail the exchange by up to 15 minutes. Alerts are a nudge to look, not an order.",
    ],
  },
  {
    version: "0.5.111",
    date: "2026-10-07",
    title: "A bullish divergence needs two swings",
    notes: [
      "A rising-RSI idea now needs the price to make a lower low more than once, with weekly RSI making a higher low each time. One uptick is not enough.",
      "Flags, turns, and the exit rule are unchanged. The list is still not an order.",
    ],
  },
  {
    version: "0.5.110",
    date: "2026-10-07",
    title: "Technical is a Scout lens",
    notes: [
      "Scout has a Technical chip next to the other lenses. Turn it on and a weekly turn, rising RSI, or breakout flag counts in the fit score.",
      "An exit, a wait, or a broken trend does not raise that score. The weekly list is unchanged, and it is still not an order.",
    ],
  },
  {
    version: "0.5.109",
    date: "2026-10-07",
    title: "Holding pages drop the price chart",
    notes: [
      "Each holding no longer shows the candlestick chart. The weekly read and the short price stats stay.",
    ],
  },
  {
    version: "0.5.108",
    date: "2026-10-07",
    title: "Scout can flag an exit on a holding",
    notes: [
      "A holding can now show Exit when the price keeps making higher highs and weekly RSI makes a lower high more than once.",
      "One lower high is not enough. New ideas are unchanged, and the list is still not an order.",
    ],
  },
  {
    version: "0.5.107",
    date: "2026-10-07",
    title: "Scout reads two more weekly signals",
    notes: [
      "A falling price with weekly RSI that is low and rising now counts as strength. A sharp rise that pauses in a tight flag counts too.",
      "Those names join the same list of at most twenty. The list is still not an order.",
    ],
  },
  {
    version: "0.5.106",
    date: "2026-10-07",
    title: "Scout is a short ranked list",
    notes: [
      "Scout now shows at most twenty names. Holdings appear only when the weekly chart says there is room to add, or the price is extended and worth waiting on. The strongest new turns follow.",
      "A holding that is simply fine stays off the list. Lenses and the tape are tucked away until you open them.",
    ],
  },
  {
    version: "0.5.105",
    date: "2026-10-07",
    title: "Scout leads with the weekly candle scan",
    notes: [
      "Scout now opens with a weekly candlestick scan from the home computer: holdings, names turning up off a low, and charts that look stretched or broken. It is not an order.",
      "The retirement valuation brief is paused on this page. The research still runs in the background. On a holding, the weekly read is shown unless Chart only is switched off.",
    ],
  },
  {
    version: "0.5.104",
    date: "2026-10-04",
    title: "A holding can be read from weekly candles only",
    notes: [
      "On a holding, Chart only hides the valuation line and the daily swing checks. The recommendation is then the weekly candlestick read: hold, stretched near a multi-year high, or a broken weekly trend.",
      "A hot daily RSI or a high price on its own is not treated as a peak. The retirement brief underneath is unchanged.",
    ],
  },
  {
    version: "0.5.103",
    date: "2026-09-24",
    title: "Scout picks up a brief as soon as it is published",
    notes: [
      "An empty Scout brief no longer sits on this device for an hour. The page asks the site again until the home computer has published one.",
    ],
  },
  {
    version: "0.5.102",
    date: "2026-09-24",
    title: "Scout opens with a retirement brief",
    notes: [
      "Scout now starts with the equity book as it is, the income and growth split to aim for, and how the next monthly amount would close the gap.",
      "It names income and growth shares to study, and it says when a holding is rich enough to wait for a cheaper price or the business looks finished. A high on its own is not a reason to leave.",
      "The home computer does that research. The site only shows the result.",
    ],
  },
  {
    version: "0.5.101",
    date: "2026-09-24",
    title: "The calendar uses a large screen",
    notes: [
      "On a wide monitor the calendar runs across the page beside the menu. The month fills the height under the chart, and the cash line is taller.",
    ],
  },
  {
    version: "0.5.100",
    date: "2026-09-24",
    title: "The cash figure stays on the chart",
    notes: [
      "On Calendar, the amount next to the line stays on screen when cash is near the top of the chart. The same hover label on the other charts stays inside the plot.",
    ],
  },
  {
    version: "0.5.99",
    date: "2026-09-24",
    title: "Remove leaves the watchlist at once",
    notes: [
      "Pressing Remove on a watchlist pick drops that row straight away. The page does not wait for a reload.",
    ],
  },
  {
    version: "0.5.98",
    date: "2026-09-24",
    title: "The watchlist is the list",
    notes: [
      "Research → Watchlist is the list of stock picks you saved from Scout. Scout finds names; this page is where you decide.",
      "One line asks you to act, and only when a pick’s checks have all passed or its Fit has fallen off. Cues, this week’s queue, cash to invest, and clearance notes are no longer on that page.",
      "Scout’s shortlist and the watchlist now show up to 24 names. Today still lists earnings, cash to invest, and other household items under Needs you.",
    ],
  },
  {
    version: "0.5.97",
    date: "2026-09-22",
    title: "A day stays a day",
    notes: [
      "Markets, Portfolio, and Capture name the day a price or an import belongs to. They no longer add midnight when that day has no time.",
      "Home energy and Property describe inflation as yearly UK price averages, or the Bank of England price index when that series is in use.",
      "Settings no longer says the shared copy was saved in 1970 when nothing has been saved yet.",
    ],
  },
  {
    version: "0.5.96",
    date: "2026-09-22",
    title: "A statement opens on Categories",
    notes: [
      "After you import a statement, the link opens Categories on that month, so you can check and re-tag the new lines. Accounts no longer sends you to Calendar under the old History name.",
      "Today’s area list, Activity, and the accounts guide use the same names as the pages: Calendar, Categories, and Plan. On Calendar, a planned day and the add button say Plan.",
      "On Today, the debt mix total matches the liabilities figure, including cards and overdrafts kept under Accounts.",
    ],
  },
  {
    version: "0.5.95",
    date: "2026-09-22",
    title: "The first screen asks once",
    notes: [
      "The menu, the phone header, and Today share one Scout list and one calendar.",
      "Opening the app spends less time waiting on that list before the page is ready.",
    ],
  },
  {
    version: "0.5.94",
    date: "2026-09-22",
    title: "An event on the line needs a date ahead",
    notes: [
      "With Events on, Scout says an event is already on the name only when the calendar still has a date ahead for that name.",
      "When this name has none, that part of the line stays off. Scout does not make up a date. The countdown and the event list stay as they are.",
    ],
  },
  {
    version: "0.5.93",
    date: "2026-09-22",
    title: "A countdown needs a date still ahead",
    notes: [
      "Scout counts down only when the calendar still has a date ahead for that name, and the line uses that calendar title.",
      "When the only mark is a number of days with no date, that line stays off and the name stays off the event list.",
    ],
  },
  {
    version: "0.5.92",
    date: "2026-09-22",
    title: "Scout picks match the facts on the page",
    notes: [
      "A name stays off the shortlist when none of the lenses you have on has a measured mark. An empty insider or event list stays empty, instead of filling with every name.",
      "Fit keeps the published tape. When the holding chart disagrees, Scout still says so, and that chart no longer changes the rank or the chips.",
      "The Tape number shows only when the facts that went into it are on the page. Scout says last night only for yesterday’s session, and today only when that session is today. A pick with no date no longer says it was updated.",
    ],
  },
  {
    version: "0.5.91",
    date: "2026-09-22",
    title: "Scout does not call an undated list last night",
    notes: [
      "When Scout has no date for the list, it no longer says the prices came from last night.",
      "The page still says the list is not dated yet, and the study notes on each pick stay as they were.",
    ],
  },
  {
    version: "0.5.90",
    date: "2026-09-22",
    title: "The main figure leads",
    notes: [
      "On each page the household number that answers the question is larger, and the supporting figures sit quieter beside it.",
      "Today on a wide screen now shows net worth, assets, liabilities, and the monthly net before Needs you, so the standing of the household is the first thing on the page.",
      "Sentences that still sounded like software — the Scout list date, Settings, and a few labels — now read in the same household language as the rest of the site.",
    ],
  },
  {
    version: "0.5.89",
    date: "2026-09-22",
    title: "The same names, shorter sentences",
    notes: [
      "Today, Calendar, Categories, Markets, and Risk now use the same names on the page as on the rail and the phone tabs.",
      "Sentences are shorter and say the same thing on every screen. A link no longer says Open Home when the tab says Today, or a bare Open when the page has a real name.",
      "On a phone, the Money tabs scroll instead of clipping, Today no longer repeats the same four headline figures, and Scout filters are large enough to tap.",
      "Empty Debts, Crypto, Private, and ShareSave screens now say what is missing and the one action that fills them. The monthly flow view no longer uses a chart-jargon name.",
    ],
  },
  {
    version: "0.5.88",
    date: "2026-09-22",
    title: "Demo Today uses the same book as its pages",
    notes: [
      "In Demo, Today now uses the same Markets, ShareSave, Crypto, and Private figures those pages already show.",
      "A plan from Today, Coach, Stress, Retirement, or Risk now follows that same household. Property, debts, and the cash balance stay as they were.",
    ],
  },
  {
    version: "0.5.87",
    date: "2026-09-21",
    title: "A stale price is not called today’s",
    notes: [
      "When a price is from an earlier day, Markets, Portfolio, and ShareSave now name that day in the sentence.",
      "They only say today when the price really is from today.",
    ],
  },
  {
    version: "0.5.86",
    date: "2026-09-21",
    title: "Markets and Performance share one return",
    notes: [
      "Markets and Performance now describe the holdings that are open. Demo no longer shows one return on Markets and a different one on Performance.",
      "When those holdings have no transaction history, the return says it is not available. A largest fall of zero is not shown in its place.",
      "Live still measures the open book.",
    ],
  },
  {
    version: "0.5.85",
    date: "2026-09-21",
    title: "Scout Fit uses only measured quality and growth",
    notes: [
      "A quality or growth figure now moves Fit only when it was actually measured. A sector label no longer stands in for those figures, and a filing with nothing reported no longer shows as Quality 50 from SEC filings.",
      "When a filing has sales and assets for one period, the pick calls that turnover — sales divided by assets. A margin or cash-flow ratio is cited on its own when that is the figure on file.",
      "If last night’s tape is what ranked a name, the line says so. Fit stays a 0–100 study rank. Nothing is added to or removed from the watchlist.",
    ],
  },
  {
    version: "0.5.84",
    date: "2026-09-21",
    title: "Scout's insider list includes the rest of the recent filings",
    notes: [
      "Under the shortlist, the insider lines now include the rest of the recent US open-market filings from the 18 September session, not only the first batch.",
      "A buy filed later in that same window can show on the list and add to the same tape number. Fit is unchanged, and nothing is added to or removed from the watchlist.",
    ],
  },
  {
    version: "0.5.83",
    date: "2026-09-21",
    title: "The first screen shows the answer",
    notes: [
      "On Categories, each spending row is a positive amount, so those rows add up to the Spent total. Money in stays money in.",
      "The spending card names the statement month, so a figure from the latest statement is not read as the calendar month that is still open.",
      "Scout puts a pick on the first screen. On the phone the shortlist sits above the cash box. On a wider screen it sits above coverage.",
      "On the phone, Today shows net worth, assets, liabilities, and the monthly net above Needs you.",
    ],
  },
  {
    version: "0.5.82",
    date: "2026-09-21",
    title: "Scout adds a recent insider buy to the tape number",
    notes: [
      "Under the shortlist, Scout can name a US company whose insiders bought shares in the open market and filed that recently. The line shows the filing day, and how many people bought or how many purchases were filed.",
      "A single recent buy adds a little to the same tape number. More buyers and more purchases add more, and they add on top of last night’s tape readings. The number appears only when a real signal was published. The list stays hidden when nothing qualifies.",
      "When several buyers filed together, the line says so. Names outside the US are not on this insider list. Fit is unchanged, and nothing is added to or removed from the watchlist.",
    ],
  },
  {
    version: "0.5.81",
    date: "2026-09-21",
    title: "Categories show where the money went",
    notes: [
      "Categories opens with a large spent total and a colour bar sized to each category, so the split of the month is obvious before you read a row.",
      "Categories stay in size order, each with its own colour, and the amount on the row is still that category’s real total for the month. Money in and transfers sit apart from spending.",
      "Headings, cards, and the side navigation are heavier, so the household figures stand out from the page.",
    ],
  },
  {
    version: "0.5.80",
    date: "2026-09-21",
    title: "Scout puts a number on last night’s tape",
    notes: [
      "Under the shortlist, Scout can list a name when last night’s tape shows a close near the high of that session, on at least twice the recent volume, while RSI is still outside the stretched zone.",
      "The same list can note when the last 10 sessions’ daily range is at most 60% of the usual swing. A name is shown for one of those facts or both.",
      "Each listed name shows one tape number. A weak reading adds a little, a strong reading adds more, and several readings add up, so you can compare names. The highest numbers come first. The list stops at eight and stays hidden when nothing qualifies — there is no zero.",
      "Fit is unchanged, and nothing is added to or removed from the watchlist.",
    ],
  },
  {
    version: "0.5.79",
    date: "2026-09-21",
    title: "This month’s days match the month",
    notes: [
      "On the current month, regular pay and bills now sit on a day — the 1st when no due day is set — so the calendar days add up to the same in, out, and net as the month header.",
      "Today and Debts now share the buy-now-pay-later balance, so the liabilities figure is the same list.",
      "On the phone, Monthly flow explains the three leftovers before the figures: the diagram needs a wider screen, and cash pays only cash expenses.",
      "On the phone, the year opens on this month instead of a screen of empty months.",
      "On the phone, Today drops the weekly briefing card when Needs you already leads with that same headline, so the headline numbers sit higher.",
    ],
  },
  {
    version: "0.5.78",
    date: "2026-09-21",
    title: "Scout says which tape and which lens",
    notes: [
      "When the chart on a holding and Scout’s tape are not the same series — a different RSI, or a different last day — the page says so, instead of showing one number as if they agreed.",
      "Each pick now has one line for which lens scored it, and whether that used last night’s tape, SEC filings, or the study seed. Fit stays a 0–100 study rank.",
      "Picks can also show a short note from marks already on the tape: an RSI zone, whether the household chart sits above or below the 50-day and 200-day averages, a cheaper-versus-its-own-history mark, and 13F, insider, or calendar context when that is already on the name. Nothing is added to or removed from the watchlist for you.",
    ],
  },
  {
    version: "0.5.77",
    date: "2026-09-21",
    title: "Scout says what is known — and what is not",
    notes: [
      "A short price history no longer invents a mid-pack fall from the year high or a flat 6-month strength. Those marks stay blank until there is enough tape.",
      "Fit now says whether quality and growth came from SEC filings or a study seed, so a high score on a non-US name is not read as filed fundamentals.",
      "When last night’s job published a last close, that number shows on the shortlist — only when it is really there.",
      "On the phone, coverage vs the tracker starts folded so the picks are first.",
      "“New on shortlist — Watch?” waits for a real overnight tape publish. Opening Scout for the first time no longer asks you to watch every name.",
    ],
  },
  {
    version: "0.5.76",
    date: "2026-09-21",
    title: "Scout cites the tape, not a placeholder",
    notes: [
      "A name that is not on last night’s universe tape no longer gets a made-up mid-pack RSI. Fit and the why-lines only use marks that came from the overlay or the chart on this device — otherwise the row says tape not yet.",
      "Each shortlist and watch name now shows RSI, how far it sits below the year high, and 6-month strength next to Fit, so you can see the same numbers the rank used.",
      "Why-lines cite those marks (quality, growth, RSI, drawdown) instead of a generic “looks solid”. RSI is labelled RSI everywhere it appears — including watch checks — so it is not mixed up with the 6-month momentum lens.",
      "If the live universe cannot load, Scout says it is showing the Demo study list instead of quietly swapping the names.",
      "On the phone, lens pills stay one line so the shortlist is closer.",
    ],
  },
  {
    version: "0.5.75",
    date: "2026-09-16",
    title: "Calendar day totals and past cash",
    notes: [
      "A credit that landed on a day is now in that day’s total on the calendar, matching the list when you open the day — including money the statement tagged as a transfer.",
      "Overall cash when you scroll back through months now follows the money that actually moved — including credits the statement tagged as a transfer — so a cash figure you set today is not replayed as if those inflows were already sitting in every earlier month.",
    ],
  },
  {
    version: "0.5.74",
    date: "2026-09-12",
    title: "Home energy months stay saved",
    notes: [
      "A monthly bill you enter on Home energy is written straight away, so a refresh or another device still shows the figure you saved.",
      "If you change the net bill, that is the number the graph uses — leftover import, gas, and export from an older month no longer overwrite it.",
      "Install cost and date on the same page save as you change them — no second tap under settings.",
      "While you edit a cashflow map, a sync from another device no longer throws away lines you have not saved yet.",
    ],
  },
  {
    version: "0.5.73",
    date: "2026-09-11",
    title: "Scout dates follow last night’s publish",
    notes: [
      "Scout’s last-updated lines now follow when last night’s universe tape was published — not an older close from a name’s chart.",
      "The universe line and each shortlist or watchlist name share that publish stamp (UK date such as 11 Sep 26, with the time when it has one). Names that are not on the tape still say not yet.",
    ],
  },
  {
    version: "0.5.72",
    date: "2026-09-11",
    title: "When Scout last updated",
    notes: [
      "Scout now shows a small line for when last night’s universe tape landed — a UK date such as 11 Sep 26, with the time when the publish stamp has one.",
      "Each shortlist and watchlist name has the same kind of line for that name’s last tape update. If a stamp has not arrived yet, it says not yet rather than inventing today’s date.",
    ],
  },
  {
    version: "0.5.71",
    date: "2026-09-11",
    title: "Live Fit on the watchlist",
    notes: [
      "Every name on the watchlist now shows the same Fit 0–100 as today’s shortlist, for the lenses you have on. After last night’s tape lands, the number updates — and if you added it at 82 you will see “was 82 → now 61” when it fades.",
      "When a name is new on the shortlist, or Fit jumps a lot, Scout and Review ask “Watch?” One tap parks it; you still set or accept the checks. High scores are not copied onto the list for you.",
      "If Fit has dropped a lot and the checks are still waiting, you get Keep or remove — the name stays until you choose.",
    ],
  },
  {
    version: "0.5.70",
    date: "2026-09-11",
    title: "Remove names from the watchlist",
    notes: [
      "Each name on Scout’s watchlist now has a Remove button on the row itself — next to Edit conditions and Steelman — so you can drop a name without opening the editor.",
      "After you remove it, the name is gone from Scout and from Review’s ready-to-look list.",
    ],
  },
  {
    version: "0.5.69",
    date: "2026-09-10",
    title: "Scout uses last night's closes",
    notes: [
      "Live Scout now ranks names with real closing momentum and how far each has fallen from its year high — not a flat placeholder for the whole list.",
      "On the home computer, a one-click installer keeps those numbers current after the US market close, and again when you sign in if the PC was off. The phone picks them up the next time you open Scout.",
      "Recalculate on this device still only re-ranks what is already on the phone. It does not pull a fresh market list.",
    ],
  },
  {
    version: "0.5.68",
    date: "2026-09-09",
    title: "30-day clock, fewer clearance nags",
    notes: [
      "Review, Holding, Journal, and Portfolio no longer nudge you to request work clearance. You already know that process.",
      "Each purchase still shows a 30-day clock — days to go and the date it clears the window. Home and Needs you stay quiet about lots inside that window.",
      "The 30-day clock is on by default. Investment policy still lets you change the number of days.",
    ],
  },
  {
    version: "0.5.67",
    date: "2026-09-09",
    title: "Alerts say what to do",
    notes: [
      "Review pings no longer sit as standalone words like Drawdown or Ready to look. Each one now says what happened, why you are being told, and what to do next — open the chart, log a decision, or dismiss.",
      "The same household language is on Home’s Needs you, Scout watches, Holding Decide, Coach, and the cash / tax / ShareSave flags — so a chip always has a next step, not just a label.",
      "Work clearance that is about to end, reports due, and watches that passed their checks use the same pattern: a short chip, a plain sentence, and a verb-plus-object button.",
    ],
  },
  {
    version: "0.5.66",
    date: "2026-09-08",
    title: "Selections stay saved",
    notes: [
      "Scout names you add stay on the household watchlist and still show on Review after you close the browser or open another device — they no longer vanish overnight.",
      "Dismissing a Review alert (Ready to look, earnings, or a clearance that is about to expire) stays dismissed. It does not come back the next day just because you opened a new tab.",
      "Marking a tape alert as read keeps it read. The same rule does not create a fresh unread card while it is still firing.",
      "Demo still keeps its own in-memory picks and does not write over Live household data.",
    ],
  },
  {
    version: "0.5.65",
    date: "2026-09-04",
    title: "Watch timing, re-entry, and journal match",
    notes: [
      "Scout watches can now wait on a price zone, valuation versus history, or earnings within a set number of days — not only RSI and drawdown.",
      "A full exit from an Hargreaves Lansdown import adds a re-entry watch. Review shows Re-entry ready when those conditions are met.",
      "Holding shows an open-swing scorecard when a swing-sell is still open and you logged a fill price — days open and how far the tape is from break-even.",
      "After import, Capture can match trades to journal entries and clearances, stamp the HL reference, and mark a clearance traded. Journal and Portfolio link those matches. Pending journal reviews surface on Review.",
    ],
  },
  {
    version: "0.5.64",
    date: "2026-09-04",
    title: "Clearer Coach generate errors",
    notes: [
      "Generate with AI no longer shows raw browser messages like “NetworkError when attempting to fetch resource.” — you get a plain note to check your connection and AI provider in Settings.",
      "Local development returns a clear Coach-unavailable message instead of a failed fetch when the Worker is not running.",
    ],
  },
  {
    version: "0.5.63",
    date: "2026-09-04",
    title: "Scout recalculate on this device",
    notes: [
      "Scout gains Recalculate on this device — reloads the Demo baseline or the on-device Live snapshot and re-runs fit ranking in the browser.",
      "It does not pull a fresh live market universe from Cloudflare or Yahoo; full index refreshes stay an occasional offline script so the free plan stays safe.",
    ],
  },
  {
    version: "0.5.62",
    date: "2026-09-04",
    title: "Clearer Scout steelman news and Demo vs Live tape",
    notes: [
      "Scout steelman no longer shows raw news errors like “(500)” — when headlines cannot load you get a plain empty state instead.",
      "“What the Coach saw” labels Demo fixtures as Demo snapshot (with a tip to switch to Live) and Live Yahoo overlays as Market tape, so educational fixtures are not mistaken for live prices.",
      "Generate with AI failures now point at Settings instead of a bare “Internal error”.",
    ],
  },
  {
    version: "0.5.60",
    date: "2026-09-04",
    title: "Tooltips and a clearer trading advisor guide",
    notes: [
      "Info tips now explain trading jargon where it appears — tape, steelman, Scout, Needs you, clearance, fit, watch conditions, journal, HL trade, and Demo vs Live — so brief labels make sense without leaving the page.",
      "The household Guide (and matching handbook) walks the full trading advisor loop in plain language: what each step is for, what good use looks like, and a short jargon table for tape and steelman.",
    ],
  },
  {
    version: "0.5.59",
    date: "2026-09-04",
    title: "Household guide for the trading advisor",
    notes: [
      "A new Guide walks through day-to-day Wealth OS use and the full trading advisor loop — Scout, watches, Review and Needs you, Holding Decide and steelman, journal, clearance and policy — plus Demo vs Live and the educational stance.",
      "Open it from Settings, the More menu, What’s new, or Coach; a shared Drive copy is linked from the Guide when available.",
    ],
  },
  {
    version: "0.5.58",
    date: "2026-09-03",
    title: "Scout calendar depth and honest fund_val marks",
    notes: [
      "Scout Events and Review calendars now cover Demo Scout names (Shopify, Spotify, Axon and the European set) with curated index, spin-off, IPO and guidance markers — still offline, not a live Finnhub feed.",
      "Holding Facts shows free-cash-flow margin only when it is real FCF (no profit-margin stand-in) and hides thin “vs own history” rows; Scout gets fund_val fit tilts for more Live and Demo names from curated own-history scores.",
    ],
  },
  {
    version: "0.5.57",
    date: "2026-09-03",
    title: "Deploy routing, rule hits, and Insights on Performance",
    notes: [
      "This month’s deploy on Review now uses your Tax ISA room and the policy monthly amount (not a hard-coded £1,000), so ISA-then-SIPP routing matches what you already entered.",
      "Conviction rule hits (RSI swing and pre-arm) show in the Review queue beside clearances and calendar events.",
      "Policy RSI backtests follow Live vs Demo tape; closed names, sold-then-ran, dead money and fill timing sit on Performance after Insights moved; Holding charts default to the 20-day average and Portfolio chips keep 50/200 and 3M/1Y in the dense row.",
    ],
  },
  {
    version: "0.5.56",
    date: "2026-09-03",
    title: "Calendar depth and fairer FCF marks",
    notes: [
      "Review and Scout calendars now include Demo holdings (and ex-dividend dates when Yahoo prints them), so event cards show up on the names you actually hold.",
      "Holding Facts uses true free-cash-flow margin versus each name’s own history, hides empty “vs history” chips, and Scout gently lifts names that look cheap or strong on that score.",
    ],
  },
  {
    version: "0.5.55",
    date: "2026-09-03",
    title: "Events calendar and valuation vs history",
    notes: [
      "Scout gains an Events lens and calendar set for index inclusions, spin-offs, IPOs and guidance — Review ranks those beside earnings.",
      "Holding Facts now compares forward P/E, PEG, growth and FCF margin with each name’s own history, so cheap-vs-itself marks are easier to spot.",
    ],
  },
  {
    version: "0.5.54",
    date: "2026-09-03",
    title: "Insider buys on Scout",
    notes: [
      "Scout adds an Insider buys lens and set for open-market Form 4 purchases — clusters rise when more than one insider is buying.",
      "US Form 4 open-market buys are uncommon; Demo shows a couple of educational clusters so the lens is easy to try.",
    ],
  },
  {
    version: "0.5.53",
    date: "2026-09-03",
    title: "Monthly flow inside Categories",
    notes: [
      "Sankey’s income-to-spend sheet now sits on Categories & transactions as a Monthly flow view — Transactions stays the default for statement browse.",
      "Old Sankey links open that view directly so the Money strip does not lose the flow sheet.",
    ],
  },
  {
    version: "0.5.52",
    date: "2026-09-03",
    title: "Smart money from 13F managers",
    notes: [
      "Scout’s Smart money lens now folds in the latest Berkshire, ARK and Baillie Gifford 13F books — names held in more than one of those books rise further.",
      "A new In 13F books set lists Scout names that appear in those filings, beside the trusted-trust holdings you already had.",
    ],
  },
  {
    version: "0.5.51",
    date: "2026-09-03",
    title: "US Scout marks from SEC filings",
    notes: [
      "Scout’s US names now prefer growth and quality marks derived from official SEC quarterly filings, so quality-growth and fallen-angel ranks track reported results instead of only curated guesses.",
      "UK and European names stay on their thinner summary marks until a matching free source is as solid.",
    ],
  },
  {
    version: "0.5.50",
    date: "2026-09-03",
    title: "Jobs rail, folds, and clearance alerts",
    notes: [
      "The desktop sidebar now matches the phone jobs: Today, Money, Wealth, Research and More — Scout, Review and Coach sit under Research; Risk under Wealth.",
      "Old Sankey and Markets Transactions links redirect into Categories and Portfolio.",
      "Review Alerts also call out clearances that expire within about twelve hours.",
    ],
  },
  {
    version: "0.5.49",
    date: "2026-09-03",
    title: "Phone tab bar for the five jobs",
    notes: [
      "On the phone, a bottom bar jumps between Today, Money, Wealth, Research and More — the drawer stays behind More for everything else.",
      "The bar tucks away while you type so it does not fight the keyboard; Needs-you count sits on Today.",
    ],
  },
  {
    version: "0.5.48",
    date: "2026-09-03",
    title: "Money pages one tap apart",
    notes: [
      "Calendar, Categories, Plan, Accounts and Debts share one segmented strip at the top, so hopping between the money pages you use most no longer needs the drawer.",
      "Accounts and Debts show the same strip as Cashflow — the Calendar and Plan header shortcuts on Accounts are gone because the strip covers them.",
    ],
  },
  {
    version: "0.5.47",
    date: "2026-09-03",
    title: "Ready to look on Review alerts",
    notes: [
      "When Scout watch conditions are all met, Review’s Alerts strip shows Ready to look beside earnings — dismiss for this session or open the Holding.",
      "Demo starts with one watch name already ready so the strip is visible without setting conditions first.",
    ],
  },
  {
    version: "0.5.46",
    date: "2026-09-03",
    title: "Scout smart money from trusted trusts",
    notes: [
      "Scout adds a Smart money lens and a Held by trusts set — names that sit in Scottish Mortgage or Edinburgh Worldwide look-through, ranked by how large the stake is.",
      "Private stubs stay out of the screen; reasons say which trust the name comes from so you can compare with what you already own.",
    ],
  },
  {
    version: "0.5.45",
    date: "2026-09-03",
    title: "Earnings tomorrow on Review alerts",
    notes: [
      "When a held or watched name reports today or tomorrow, Review’s Alerts strip shows it up front — dismiss for this session, or open the Holding.",
      "The header attention count includes those calendar alerts so Demo is not empty when tape rules have not fired yet.",
    ],
  },
  {
    version: "0.5.44",
    date: "2026-09-03",
    title: "Earnings this week on Review",
    notes: [
      "Review’s ranked queue now includes upcoming earnings for names you hold or watch, so a report in the next two weeks shows up beside Ready to look and deploy.",
      "Holding fact sheets in Demo show a sample next-earnings date so the Facts card is never blank.",
    ],
  },
  {
    version: "0.5.43",
    date: "2026-09-03",
    title: "Review Ready to look uses the live tape",
    notes: [
      "Ready to look on Review (and the ranked queue on Home) now uses the same live RSI and distance-from-high as Scout, so a watch condition that is met on the tape shows up without opening Scout first.",
    ],
  },
  {
    version: "0.5.42",
    date: "2026-09-03",
    title: "Scout tape RSI and peers of the book",
    notes: [
      "On Live, Scout overlays real RSI and distance from the high from the daily tape for held names, the watchlist, and the shortlist — so fallen-angel ranks and Ready to look use the same tape as Holding.",
      "A Peers of book set shows names that share themes with what you already hold, without repeating those holdings.",
      "Demo keeps its curated sample so the page stays predictable without a live feed.",
    ],
  },
  {
    version: "0.5.41",
    date: "2026-09-03",
    title: "Scout universe from the major indexes",
    notes: [
      "Scout now screens about 1,200 names from the S&P 500, Nasdaq-100, FTSE 350, STOXX 600, and trusted-trust holdings — not a few dozen seeds.",
      "Pick a set at the top of Scout; the shortlist still respects the cap in Investment policy.",
      "Demo keeps a small sample so the page stays fast without the live feed.",
    ],
  },
  {
    version: "0.5.40",
    date: "2026-09-03",
    title: "Holding chart indicators and server symbol list",
    notes: [
      "The Holding chart adds volume, moving averages (20/50/200), Bollinger bands, and an RSI pane — each overlay toggles on or off so you can match the TradingView layout you already use.",
      "Settings → Data held on the server now lists synced tape symbols (held, watch, benchmark) alongside alert rules.",
      "Scout watchlist adds Yahoo symbol search so you can watch names outside the shortlist.",
    ],
  },
  {
    version: "0.5.39",
    date: "2026-09-03",
    title: "Allocation card fits the phone again",
    notes: [
      "On Markets the Allocation and Contribution cards no longer spill off the right edge of a phone: when the By account / By ticker switch cannot sit beside the title it drops onto its own full-width line, so the segment bar, the values and the percentages are all back on screen. Every card header across the site behaves the same way.",
    ],
  },
  {
    version: "0.5.38",
    date: "2026-09-03",
    title: "Spending by category you can actually read",
    notes: [
      "The category trend on Categories & transactions is now a stacked area chart: each category is a solid band sitting on the one below, the top edge is the month's total, and nothing crosses or hides behind anything else. The readout adds a Total line and a dot marks each band as you move along the months.",
      "Chart colours are now eight clearly different hues (teal, amber, green, violet, cobalt, rose, olive, taupe) instead of several near-identical slate blues, so Shopping and Utilities no longer look the same. The month mix columns and the allocation bars on Portfolio use the same set.",
      "Tapping a category name still highlights it: the other bands fade so the chosen one and its outline stand out.",
    ],
  },
  {
    version: "0.5.37",
    date: "2026-09-03",
    title: "Synced tape ground truth and Scout universe",
    notes: [
      "Live mode registers your held, watched, and benchmark symbols on the server so the nightly tape cron prioritises them. Performance can value the book at each day's close when history is available.",
      "Markets Overview top holdings show RSI and 52-week chips like Portfolio. Watchlist add uses Yahoo symbol search instead of free typing.",
      "Scout loads a curated PAD-safe universe from the server with live RSI and drawdown enrichment. Each Holding page adds a fact sheet — forward P/E, growth, earnings date — with a summary-only chip for thin UK/EU data.",
    ],
  },
  {
    version: "0.5.36",
    date: "2026-09-03",
    title: "In-tool alert centre",
    notes: [
      "Review shows server-fired alerts at the top — RSI, drawdown, and moving-average crosses evaluated after the daily tape refresh. Each alert links to the Holding page and can be marked read.",
      "The header count pill, Review nav badge, and installed app icon badge now include clearances, ready-to-look Scout names, and unread alerts.",
      "Settings adds Data held on the server — lists symbol-level alert rules stored in D1 and one-tap revoke. Scout watch conditions sync on Live open.",
    ],
  },
  {
    version: "0.5.35",
    date: "2026-09-03",
    title: "Coach calibration and Scout steelman",
    notes: [
      "Coach adds journal calibration — counts graded outcomes, surfaces neutral patterns from your swing and hold entries, and can generate a reflective narrative when an AI provider is set.",
      "Scout shortlist and watchlist rows open a steelman for study candidates — bull and bear from Scout fit and demo tape, plus headlines, before anything is in the book.",
      "Coach links steelman on Review holdings and points to Scout for candidates.",
    ],
  },
  {
    version: "0.5.34",
    date: "2026-09-03",
    title: "Holding steelman and news digest",
    notes: [
      "Each Holding page adds a steelman section — bull and bear cases from your tape, thesis note, and rule hits, plus questions for what would change your mind. Recent headlines load from a cached news feed, tagged as supporting or challenging.",
      "Optional Generate with AI uses the same Coach relay and shows the structured pack under What the Coach saw. The Coach never picks trades.",
    ],
  },
  {
    version: "0.5.33",
    date: "2026-09-03",
    title: "Coach AI provider and weekly briefing",
    notes: [
      "Settings adds an AI provider card — pick Cloudflare Workers AI, Gemini, Groq, OpenAI, or any OpenAI-compatible endpoint, then Test the relay. Keys sync in your encrypted household blob and pass through the Worker per call.",
      "Coach builds a weekly briefing pack from Review, alerts, and household checks. Home teases the headline; Coach shows the full pack and can generate a narrative when a provider is configured. The Coach never picks trades.",
    ],
  },
  {
    version: "0.5.32",
    date: "2026-09-03",
    title: "Home shows top Review items",
    notes: [
      "The Needs you card on Home now lists the top three ranked Review items — clearances, Scout ready-to-look names, and this month’s deploy — with links to Holding, Journal, and Review.",
      "Review and Home share the same queue ranking so what you see at a glance matches the full list on Markets → Review.",
    ],
  },
  {
    version: "0.5.31",
    date: "2026-09-03",
    title: "Holding decision helper and Insights redirect",
    notes: [
      "Each Holding page adds a decision helper — evidence from RSI, trend, rules, and clearance, plus framed choices (hold, trim, swing the slice, exit with a re-entry plan). You log the decision; the app does not pick.",
      "Markets Insights now redirects to Review. Deploy, the ranked queue, Scout watchlist, Performance record, and Risk concentration replaced the old twelve-section page. TradingView webhooks stay deferred on the free plan.",
    ],
  },
  {
    version: "0.5.30",
    date: "2026-09-03",
    title: "Review queue ranking and deploy card",
    notes: [
      "Review ranks clearances, Scout ready-to-look names, and this month’s deploy by weight × urgency so the top of the list is what needs a decision first.",
      "A deploy card on Review shows the monthly amount from investment policy with keep / trim / add candidates. TradingView webhooks stay deferred on the free plan.",
    ],
  },
  {
    version: "0.5.29",
    date: "2026-09-03",
    title: "Trust look-through on Holding and Risk",
    notes: [
      "Scottish Mortgage and Edinburgh Worldwide show a look-through of top underlying holdings on the Holding page, so NVIDIA via SMT (and peers) appear as pounds of exposure, not just the trust line.",
      "Risk adds look-through concentration — direct book plus trust top holdings — so true issuer weight is clearer. Weights are curated factsheet-style snapshots, not a live feed. TradingView webhooks stay deferred on the free plan.",
    ],
  },
  {
    version: "0.5.28",
    date: "2026-09-03",
    title: "Scout coverage map and condition editor",
    notes: [
      "Scout adds a coverage map of your book versus an illustrative global-tracker theme mix, highlighting the largest underweights so the coverage-gap lens has somewhere to point.",
      "Each watchlist row can edit RSI / drawdown entry conditions (or remove the name). TradingView webhooks stay deferred on the free plan — in-app RSI still covers that job.",
    ],
  },
  {
    version: "0.5.27",
    date: "2026-09-03",
    title: "Scout shortlist and Ready to look",
    notes: [
      "Markets → Scout ranks a demo universe with lens chips (quality growth, fallen angel, momentum, coverage gap, thematic) and a fit score, then lets you add names to the watchlist with RSI / drawdown entry conditions.",
      "Review shows Ready to look when every watch condition is met, with links to the Holding chart and Log decision. Insights stays reachable; Scout took its nav slot under Markets. TradingView webhooks stay deferred on the free plan — in-app RSI covers the same job for now.",
    ],
  },
  {
    version: "0.5.26",
    date: "2026-09-03",
    title: "Rule backtests and correlation clusters",
    notes: [
      "Investment policy shows an RSI swing backtest for each conviction name — share-count scorecard with hit rate and round trips from the daily tape (educational, with an over-fitting caveat).",
      "Risk adds book volatility and beta versus VWRL, plus correlation clusters so names that move together show as one bet alongside employer concentration and effective bets.",
    ],
  },
  {
    version: "0.5.25",
    date: "2026-09-03",
    title: "Your trade record and employer concentration",
    notes: [
      "Performance shows Your record (closed buy→sell hit rate and holds), Swing record (sell→buy-back pairs scored in shares), and a Regret / relief list of recent exits versus today’s mark.",
      "Risk adds employer concentration (Employer shares + ShareSave vs liquid net worth) and an effective-bets count for how diversified the book behaves. Soft alerts fire when employer stock is a large share of liquid wealth.",
    ],
  },
  {
    version: "0.5.24",
    date: "2026-09-03",
    title: "Swing rules, scorecard maths, and a decision journal",
    notes: [
      "Conviction names (default Tesla) get a Decide strip on Holding: RSI rule hits, a 25% swing-slice plan with break-even buy-back and round-trip cost, plus Log decision and Request clearance. Investment policy lists which tickers may swing.",
      "Markets → Journal (and New entry) records the decision before you trade — action, size, thesis, invalidation, linked clearance. Review cards open Log decision with the clearance already attached.",
    ],
  },
  {
    version: "0.5.23",
    date: "2026-09-03",
    title: "Clearance tracker and Review",
    notes: [
      "Markets → Review is where you request, grant and track work’s pre-clearance before a trade. Granted clearances count down for 48 hours (or whatever you set under Investment policy), show on Home’s Needs you card, and appear as a count pill in the phone header so you can open Review from any page.",
      "Investment policy (Settings) turns the optional 30-day purchase clock off by default, sets the monthly deploy target, ISA front-load, and clearance validity. Holding pages link straight to Request clearance for that name.",
    ],
  },
  {
    version: "0.5.22",
    date: "2026-09-03",
    title: "Open a holding for its chart and tape chips",
    notes: [
      "Tap a name on Portfolio to open its Holding page: a candlestick chart with range pills, RSI and 52-week chips, and the purchase lots for every wrapper you hold it in. Portfolio rows also show RSI and distance from the 52-week high when the daily tape is available (Demo ships a sample tape so the page is never empty).",
    ],
  },
  {
    version: "0.5.21",
    date: "2026-09-03",
    title: "Real VWRL and S&P 500 history on the live site",
    notes: [
      "Performance can now compare your book to the real VWRL and VUAG price history on finances.example.com, not only the steady 7% / 10% stand-ins. The Worker keeps a shared daily tape for those trackers and refreshes it overnight, so both phones see the same series.",
    ],
  },
  {
    version: "0.5.20",
    date: "2026-09-03",
    title: "The 30-day clock is a reminder, not a rule",
    notes: [
      "Portfolio, Markets overview, Insights, Capture and Risk no longer describe the 30-day purchase clock as a holding period or say a lot cannot be sold. Badges now read as bought in the last 30 days or past 30 days, and the PAD explainer states the actual work rule: pre-clearance before every trade, valid for 2 days. The clock stays as a household reminder.",
      "On the live site, the VWRL and S&P 500 benchmark note now says plainly that real price history is not connected there yet and a steady 7% or 10% path stands in, instead of suggesting a load that was never attempted.",
    ],
  },
  {
    version: "0.5.19",
    date: "2026-09-03",
    title: "See how category spending changes over time",
    notes: [
      "Categories & transactions now opens with a spending chart for the year: lines for your biggest categories, a month-by-month mix, and a prior-month comparison when you focus one. Tap a category or a month on the chart to jump straight into that slice of the browse list.",
    ],
  },
  {
    version: "0.5.18",
    date: "2026-09-03",
    title: "Clearer path to manage categories",
    notes: [
      "Manage categories is the one place to rename, merge or delete — the sidebar and Settings card now say that plainly, and Categories & transactions points there instead of a vague “rules” label. Deleting only goes through the move-to dialog, so transactions are never left on a removed name.",
    ],
  },
  {
    version: "0.5.17",
    date: "2026-09-03",
    title: "Manage, merge and tidy spend categories",
    notes: [
      "Settings → Spend categories now lets you rename, merge or delete a custom category. Renaming or merging retags every matching transaction and plan line, and combines keywords so duplicates disappear without losing history.",
      "Deleting a category asks where those transactions should go (default Other), so rows never sit under a removed name. Stray names that only appear on statements show up in a tidy-up list so you can fold them into a real category.",
    ],
  },
  {
    version: "0.5.16",
    date: "2026-09-02",
    title: "Category review stays where you were",
    notes: [
      "Applying a category in Categories & transactions no longer throws the page back to the top of the list. On larger statements the month view used to flash a “Preparing cashflow” loader while it re-counted, which reset your scroll; the list now stays put and the next transaction simply slides into the gap, so you can work down a category in one go.",
    ],
  },
  {
    version: "0.5.15",
    date: "2026-09-02",
    title: "One field size everywhere",
    notes: [
      "Every text box, dropdown and category picker across the site now uses the same 14px text and a slightly shorter field, so forms on a phone match the surrounding text instead of one oversized box standing out. Tapping into a field on an iPhone no longer zooms the page, and pinch-to-zoom still works.",
    ],
  },
  {
    version: "0.5.14",
    date: "2026-09-02",
    title: "Apply a category fits one phone screen",
    notes: [
      "After you pick a category on a phone the keyboard drops away on its own, and the Apply a category sheet is shorter: the chosen category shows as a summary with a Change button, the two scope choices are tighter, and Cancel and Apply sit side by side so they are visible without scrolling or dismissing anything.",
    ],
  },
  {
    version: "0.5.13",
    date: "2026-09-02",
    title: "Change a category from your phone",
    notes: [
      "Tapping a transaction's category on a phone no longer zooms the page or drops the suggestion list on top of the field: the field is finger-sized, the list opens right underneath it, and Create “…” is easy to hit. The Apply a category sheet also previews matches as tidy rows instead of a sideways-scrolling table.",
    ],
  },
  {
    version: "0.5.12",
    date: "2026-09-02",
    title: "Calmer motion across the app",
    notes: [
      "Pages ease in a little more softly, the phone menu slides with a smoother spring, filter pills give a light press, and toasts rise into place — all in the browser, with no extra Cloudflare cost.",
    ],
  },
  {
    version: "0.5.11",
    date: "2026-09-02",
    title: "Categories fit on a phone",
    notes: [
      "On Categories & transactions, the month summary no longer clips Transfers off the right edge, and each category shows as a stacked row with amount fully visible instead of a table that ran off-screen.",
    ],
  },
  {
    version: "0.5.10",
    date: "2026-09-02",
    title: "Cashflow day view fits on a phone",
    notes: [
      "On the Cashflow calendar day view, the month grid no longer pushes Sunday off the screen, and each forecast line keeps Edit and Delete fully visible — the amount and actions sit on their own row under the name on a phone.",
    ],
  },
  {
    version: "0.5.9",
    date: "2026-09-02",
    title: "Add account button fits on a phone",
    notes: [
      "On Bank accounts (and every other page header with several actions), the buttons wrap onto a second line on a phone instead of running off the right edge — Add account is fully visible again.",
    ],
  },
  {
    version: "0.5.8",
    date: "2026-09-02",
    title: "Compact debt cards",
    notes: [
      "Debt cards are shorter on a phone: Edit and Delete sit as small buttons on the right instead of a full-width footer, metrics sit closer together, and more debts fit on the first screen.",
    ],
  },
  {
    version: "0.5.7",
    date: "2026-09-02",
    title: "Tighter phone menu",
    notes: [
      "The phone navigation menu is denser — shorter rows, tighter section gaps, and a smaller header — so Money, Wealth and the rest fit on one screen without as much scrolling, matching the compact feel of the slimmer cards.",
    ],
  },

  {
    version: "0.5.6",
    date: "2026-09-02",
    title: "Slimmer cards everywhere",
    notes: [
      "Every card across the app now uses the same tighter padding as Portfolio: less empty space around metrics, holdings, accounts, debts, property, crypto and private holdings, so more of the page fits on a phone screen.",
      "Markets Transactions on a phone shows each line as one slim card — name and realised gain on the first row, trade count and bought/sold on the second, then owner and account chips — matching the Portfolio holding cards.",
    ],
  },
  {
    version: "0.5.5",
    date: "2026-09-02",
    title: "Slimmer Portfolio cards, faster starts",
    notes: [
      "Portfolio on a phone shows each holding as one slim card: the name and today's value on the first line, ticker, shares, purchases and unrealised gain on the second, then owner and PAD status with cost and weight. Four holdings fit on the first screen where two did before, and the repeated 'switch to By account' footer is gone. In By account mode, tap a holding to open its purchase clocks and the Adjust action.",
      "Opening the site with a long bank ledger no longer re-checks every planned bill against the statements before the first page appears; that work now runs only when a statement is imported, edited or arrives from the other device, so a cold start on the phone is noticeably quicker.",
      "The Markets overview keeps its performance report while you sort, filter or group holdings instead of solving the whole return history again on every tap.",
      "Two browser tabs on the same device now stay in step: a change saved in one appears in the other straight away, the same way changes already flowed between your phone and the desktop.",
      "Dates stamped on marks, imports and notes now follow the UK calendar day even late in the evening; previously anything saved after 11pm in summer could carry the previous day's date.",
    ],
  },
  {
    version: "0.5.4",
    date: "2026-09-02",
    title: "Crypto valuation with five years of real history",
    notes: [
      "The Crypto valuation chart now shows five years of weekly prices instead of one flat mark a month. It prices the coins you hold today at each week's closing price, so the line carries the real swings — the 2022 slide, the 2024 run — and ends on today's live mark.",
      "Weekly prices are fetched once a week and kept with your household data, so the history builds up over time, appears on both your phone and the desktop, and the chart is instant on later visits. A coin with no price feed is carried at today's value and says so under the chart.",
      "Buttons above the chart switch between the last year, three years and the full span; the caption tells you where the history starts. Press or hover a point for that week's value.",
      "Crypto marks refresh themselves too: open the Crypto page with prices more than a week old and it pulls fresh ones, so the Market value card and the chart's last point are never stale for long.",
    ],
  },
  {
    version: "0.5.3",
    date: "2026-09-02",
    title: "Every line chart readable on a phone",
    notes: [
      "The line charts on Performance, Equity, Property, Home energy, Retirement, Crypto, Private holdings and the Cashflow plan now draw at real pixel size, like the calendar chart already did. Axis figures and dates are 10px text on any screen instead of shrinking to 4px on a phone, and the plot is taller where the screen is narrow.",
      "On a phone (or any narrow card) the value you press on reads out above the chart — date on the left, each series with its colour dot, name and figure on the right — and follows your finger. Wide screens keep the label beside the point, now with each figure in its own series colour so Historic and the benchmark are never confused.",
      "Performance charts spanning several years label the axis 'Apr 2023' rather than a run of identical '6 Apr's; the retirement path reads 'Age 65' where it used to show a bare '65'.",
    ],
  },
  {
    version: "0.5.2",
    date: "2026-09-02",
    title: "Chart labels that stay readable",
    notes: [
      "Calendar Year view: the month labels along the bottom no longer pile onto each other on a phone (May and Sep were printing on top of one another in the bottom-right corner). The axis now spaces itself to the width you have, always marks January with the year, and only labels the end of the horizon when there is room.",
      "The same fix runs through every other line chart — Cashflow plan, Performance, Equity, Property, Home energy, Retirement — so the last date label never lands on the one before it.",
      "Those charts also grow their side gutters to fit what they print: a wide percentage on the left or an end-of-line name such as 'Saved so far' on the right is no longer cut off, and a stray £0 no longer appears beneath a chart whose values never reach zero.",
      "Performance chart dates read as '6 Apr' instead of '6 6 A'.",
    ],
  },
  {
    version: "0.5.1",
    date: "2026-09-02",
    title: "Controls that fit a phone",
    notes: [
      "Short filter rows — Household / Alex / Sam, All wrappers / ISA / SIPP, By account / By ticker, Live / Demo, the Cashflow tabs — are now one full-width segmented control on a phone, with every option evenly spread instead of bunched on the left. Longer rows still scroll.",
      "Page headers on a phone put the status chip and the action button on one line when they fit (Prices as of … beside Refresh prices); when they do not, the buttons drop to their own line, right-aligned. Dates in those chips are shorter (3 Aug 2026, 00:00).",
      "Capture: a chosen thesis no longer repeats 'selected' in its label — the filled pill already says so.",
    ],
  },
  {
    version: "0.5.0",
    date: "2026-09-02",
    title: "The calendar shows your cash",
    notes: [
      "Calendar chart: the line in Month and Day view now tracks your cash balance day by day — solid for days already on a statement, dashed for the plan ahead — instead of spiking on each day's net. A large outgoing shows as the dip in your savings it really is.",
      "On a phone the chart is taller, its labels are real text size, and the date and cash figure you are pressing on read out above the chart instead of in a tiny label on the line.",
      "Each day that moves money shows the cash you will have after it, small in the top-right corner: amber when it dips into your near-zero band (a fifth of the month's spending, at least £250), red below zero. Quiet days stay uncluttered.",
      "Day amounts stay on one line in every cell; larger sums shorten to £14.8k.",
      "Cashflow is one place with three tabs: Calendar (past and plan), Plan (regular lines, planned events, a big purchase) and Categories & transactions (search statements, fix categories). The plan's month table is gone — the calendar's Year view is the same list — and the repeated Open history / Open forecast buttons and explanation boxes are gone with it.",
      "Navigation puts everyday money first: Cashflow, Bank accounts and Debts sit at the top under Money, with Wealth below. Stress test has left the menu; it is still one tap away from Risk.",
      "Tooltips on a phone open where you can read them — inside the screen, above the button when there is no room below — and stay open until you tap away.",
      "Impact has an ⓘ explaining what 'vs typical' and 'vs forecast' compare and how the typical month is worked out.",
      "Monzo Flex lines lose their 'left to pay' suffix in the calendar, the day list and the plan, so the merchant name is what you read.",
      "Smarter spend prediction: a bill that has stopped appearing is no longer projected forever; a subscription that changed price follows its recent amount rather than an old average; and category averages pushed from the bank no longer double-count what a recurring line already covers.",
      "The month where your statement stops part-way keeps the plan for the rest of the month — a salary due after the last statement day still shows — while earlier months stay purely what happened.",
    ],
  },
  {
    version: "0.4.1",
    date: "2026-09-01",
    title: "Cash that carries forward",
    notes: [
      "Calendar: the Overall / Cash figure is now the cash you should have at the end of each month. It starts from your latest savings figure, adds what is still to come this month, and carries every month's surplus or shortfall into the next — October no longer forgets September's salary.",
      "The month strip says which figure you are looking at: 'projected for end of Oct' ahead of today, 'at end of Jul' for months already on your statements.",
      "A balance taken from your account statements is treated as that statement's closing figure, so the months after it add their full movement; a cash figure you typed is treated as today's.",
      "A planned item with no due day now counts as still to come rather than as if it had happened on the 1st.",
      "Forecast & purchase: the current month adds only the income and bills still ahead of today (salary already in the bank is not counted twice), so its cash path and the Calendar now show the same end-of-month balance.",
      "Impact for a month still in progress compares what has actually landed with what was due by today, not with a whole month; and the 'typical' month no longer includes the half-finished one.",
    ],
  },
  {
    version: "0.4.0",
    date: "2026-09-01",
    title: "Ledger look, honest numbers, locked door",
    notes: [
      "A new look built for a finance tracker: a dark navigation rail, an airy canvas, white hairline cards, one accent colour for actions and green/red kept strictly for gains and losses.",
      "Every page reads the same way on a phone and a desktop: 44-pixel tap targets, no sideways scrolling, sortable table headers you can reach with a keyboard, and Sankey usable on a small screen with its table and totals.",
      "Plain-English copy throughout — clearer titles, buttons that say what they do, one educational note instead of repeated disclaimers, and small ⓘ explainers for terms such as XIRR, drawdown, LTV and the 4% rule.",
      "Retirement plan now keeps everything in today's money: the sustainable-spend figure was being deflated twice and the pot was drawn down with inflated spend, so the plan looked worse and ran out years early. The card now says headroom or shortfall with the right sign.",
      "Purchase planner: before-and-after runway are read at the same month, so a £0 purchase changes nothing and the difference is the purchase alone; a purchase dated in a past month is treated as now instead of vanishing; loan and card repayments stop at the end of the term instead of running forever.",
      "Performance: the growth curve and XIRR now follow the same events as cost basis (splits, rights issues, takeovers, write-offs, spin-offs), drawdown no longer counts a deposit as a peak or a withdrawal as a loss, and XIRR converges on deep-loss books instead of showing nothing.",
      "Pricing: sub-£1 London shares quoted in pence were valued 100 times too high in some feeds — the quote's own currency now decides. Holdings without a live price join totals at cost instead of as £0, so tiles, net worth and performance agree.",
      "Smaller corrections: monthly run-rates count bounded plans only while they run and round the total rather than each line; a tax allowance can no longer gain headroom from a loss; blank CSV amounts import as missing rather than £0; the monthly snapshot uses your local calendar month.",
      "Live prices are cached properly at the edge again, so repeat views cost fewer requests on the free plan, and saving the household no longer downloads the whole book just to check for a conflict.",
      "Security: sign-in sessions now last a day instead of a month, the session cookie is bound to this app, the site answers on the one household address only (no workers.dev or preview links), key rotation at Cloudflare no longer locks you out for an hour, unexpected errors never reveal details, the spreadsheet reader moved to a version without known flaws, and the live site makes no third-party requests from your browser.",
    ],
  },
  {
    version: "0.3.44",
    date: "2026-08-31",
    title: "Safer writes, snappier prices, modal fix",
    notes: [
      "Live API writes now require a same-site browser origin, so a tab on another website cannot quietly push a household update using your Access session.",
      "The site shell is marked private for caching, matching the rest of the household app.",
      "Market, ShareSave, and crypto quotes reuse recent prices in the same tab so switching pages asks the live API less often.",
      "Forecast add/edit and category apply dialogs open in the viewport even after a page transition animation.",
    ],
  },
  {
    version: "0.3.43",
    date: "2026-08-31",
    title: "Short-term debt on Debts",
    notes: [
      "The Debts summary now shows Short Term Debt — the total of cards, loans, BNPL, and other non-mortgage balances — instead of weighted APR.",
    ],
  },
  {
    version: "0.3.42",
    date: "2026-08-23",
    title: "Calendar cash as of that date",
    notes: [
      "The Calendar overall figure is cash and savings on that date, not that month’s leftover.",
      "The year graph follows that running cash total — past months walk back from the latest savings you have, and future months add the forecast.",
      "Month in, out, and net stay on the summary; day zoom still shows daily leftover, with overall in the strip.",
      "Month and day chart lines are smoothed without scribbles, and day zoom shows the full window around the selected day.",
    ],
  },
  {
    version: "0.3.41",
    date: "2026-08-23",
    title: "Faster live site, tighter gate",
    notes: [
      "The live site opens sooner when this device already has the household book — it no longer waits on a full download before the first screen.",
      "Idle sync no longer rewrites an unchanged household book, so quiet tabs stop waking the other devices.",
      "Market, ShareSave, and crypto prices share one batch and reuse recent quotes instead of repeating the same fetches.",
      "The live API refuses calls from other websites, ignores non-app Access tokens, and will not accept the local-only test login on the real site.",
      "A change on another device in one area no longer wipes an unsaved edit elsewhere, and the forecast edit card scrolls on a small screen.",
    ],
  },
  {
    version: "0.3.40",
    date: "2026-08-23",
    title: "Edit or remove forecast plans",
    notes: [
      "You can edit or delete a planned income or expense from the Calendar day view or the Forecast page — historic statement lines stay read-only.",
      "Changing a repeating plan applies from that month onward; earlier forecast months keep the old amount until a statement upload supersedes them.",
      "The Sankey views menu opens in view without scrolling down the page.",
    ],
  },
  {
    version: "0.3.39",
    date: "2026-08-23",
    title: "Saved Sankey views",
    notes: [
      "Save and switch between named Sankey views from the menu — each view keeps its own table and diagram snapshot.",
      "Your existing household flow becomes the default “Household” view the first time you open Sankey after this update.",
      "The Cashflow Calendar forecast shows a running overall total that includes savings, not just that month’s net — the year chart’s dashed line follows it; month summaries show both.",
    ],
  },
  {
    version: "0.3.38",
    date: "2026-08-21",
    title: "Calendar month line stays clean",
    notes: [
      "Zooming the Calendar into a month or day no longer scribbles the net line — it reads left to right, without a hook at the first day or a loop at the last.",
    ],
  },
  {
    version: "0.3.37",
    date: "2026-08-21",
    title: "Calendar zoom chart and monthly plans",
    notes: [
      "Zooming the Calendar into a month no longer breaks the net chart — the line stays on the day’s scale, and the forecast shade no longer paints a solid block across half the month.",
      "On a phone, the year / month steppers and Year · Month · Day controls wrap so “Month” is no longer clipped off the card.",
      "Add to forecast can repeat Every month (same day of month), as well as Once and Every year — plans keep showing on future months until a statement upload covers that month.",
      "Automatic recurring forecasts now match on the shop or person and a near-identical amount, on a rough weekly or monthly rhythm — the day can slip a few days for a weekend, and the forecast sits around the usual window rather than an exact date.",
    ],
  },
  {
    version: "0.3.34",
    date: "2026-08-21",
    title: "Household income and spend, as a flow",
    notes: [
      "A new desktop Sankey page shows Alex and Sam’s income flowing into what you spend, with leftover at the end.",
      "The diagram follows the household sheet: salary and lets through pension and tax, both nets into one joint account, and cash as its own untaxed income — reduced as on the sheet, then only cash spend comes out of it.",
      "Bank bills come out of the joint salary leftover; cash bills come out of cash. Leftover on each pot is what’s left after that.",
      "Lets sit between the two salaries and split toward each person, so those ribbons no longer jump over someone.",
      "Edit the table under the diagram — the ribbons update straight away.",
      "On a phone the page asks you to open it on a computer.",
    ],
  },
  {
    version: "0.3.33",
    date: "2026-08-20",
    title: "Stricter household gate on the live site",
    notes: [
      "Only Alex and Sam’s Access logins can call the live API — even if someone were added to Access by mistake, other emails are refused.",
      "Market price responses are no longer marked as publicly cacheable, and the household upload path rejects oversized or length-less requests earlier.",
      "Desktop-only activity and shared-file helpers no longer talk to the live site.",
    ],
  },
  {
    version: "0.3.32",
    date: "2026-08-20",
    title: "Capture ignores junk Excel sheets",
    notes: [
      "If a Markets Capture workbook has no ISA or SIPP sheet, the file is rejected without opening the rest of the sheets.",
    ],
  },
  {
    version: "0.3.31",
    date: "2026-08-20",
    title: "Tighter Access checks and safer Capture",
    notes: [
      "Signed-in API calls reject Access tokens that never expire — only time-bounded household sessions are accepted.",
      "Markets Capture only opens the ISA and SIPP sheets in an Excel file, so junk sheets in a workbook are ignored.",
    ],
  },
  {
    version: "0.3.30",
    date: "2026-08-20",
    title: "Recurring salary and mortgage forecast",
    notes: [
      "When a salary or mortgage (and similar) shows up at least three times on a regular schedule with nearly the same amount, the Forecast and Calendar project it forward automatically.",
      "Only high-confidence patterns are kept — one-offs and irregular shopping are skipped.",
      "Those projections stay clearly marked as forecast (not statement history), and drop off a month once that month’s statement is in.",
      "Re-opening the app or re-importing statements refreshes the series without duplicating them.",
    ],
  },
  {
    version: "0.3.29",
    date: "2026-08-20",
    title: "Lighter sync and prices on free tier",
    notes: [
      "Idle Live sync checks a tiny status ping first, so an unchanged household book is not re-downloaded and unlocked every half-minute.",
      "Cloud sync waits longer between quiet polls when the tab is open, and still pauses while the tab is hidden.",
      "Markets price refresh asks the proxy for fewer overlapping quote fetches, and skips a duplicate FX round-trip when the batch already has rates.",
      "Repeat visits keep hashed scripts and styles in the browser cache; the page shell still refreshes on each deploy.",
      "Access checks reuse verified keys so each API call costs less Worker time.",
    ],
  },
  {
    version: "0.3.28",
    date: "2026-08-20",
    title: "Safer saves while prices refresh",
    notes: [
      "Adding crypto while prices refresh no longer wipes the new position.",
      "Planned Calendar bills stay put when statements update in the background — cash and emergency targets are not overwritten by a stale save.",
      "Property, debts, categories, and tax edits no longer lose a quick second save.",
      "ShareSave Add scrolls to the form on a phone, same as Accounts and Crypto.",
      "Markets price refresh will not bring back a book you just cleared or replaced mid-fetch.",
    ],
  },
  {
    version: "0.3.27",
    date: "2026-08-20",
    title: "Calendar time controls in one place",
    notes: [
      "Calendar time controls live in one place — year and month arrows sit with Add and Year/Month/Day; the extra year list under the chart is gone.",
    ],
  },
  {
    version: "0.3.26",
    date: "2026-08-20",
    title: "Calendar chart past and future",
    notes: [
      "Calendar days use a wider colour range so big nets read stronger than small ones — light mint or rose for little moves, richer wash for large days.",
      "The cashflow chart uses ink blue for statement months and muted amber for the forecast — clearly different after Today, not one blue line through the horizon.",
      "Forecast is a thin dashed path with a soft amber fan for where monthly leftover might land, based on how wiggly recent statement months have been.",
      "Historic no longer sits on the line; the subtitle says solid = statement, dashed/shaded = forecast.",
    ],
  },
  {
    version: "0.3.25",
    date: "2026-08-20",
    title: "ShareSave plans and Add focus",
    notes: [
      "You can add more than one Employer ShareSave plan on a phone — the second plan no longer disappears after save.",
      "Add opens the form (or jumps to it) so you don’t hunt for it on a phone.",
      "Bank accounts also has Import statement — it scrolls to the CSV picker and focuses the account dropdown.",
    ],
  },
  {
    version: "0.3.24",
    date: "2026-08-19",
    title: "Plans step aside for statements",
    notes: [
      "Once a month’s bank statement is uploaded, planned Calendar bills and income for that month drop off.",
      "The forecast no longer stacks those plans on top of what already landed. Transfer-only days do not count as a statement month.",
    ],
  },
  {
    version: "0.3.23",
    date: "2026-08-19",
    title: "Valuation charts, Calendar language",
    notes: [
      "ShareSave, Private Holdings, Crypto, and Property now show a short monthly valuation chart — same dusk-blue line and on-the-line date and amount as Calendar.",
      "Forecast cash, retirement path, markets performance, drawdown, and solar charts use that same hover and Historic / Forecast wording. Hover sits on the line, not in the corner.",
      "One honest point is fine when you have only today. Demo does not save those marks to the household book.",
    ],
  },
  {
    version: "0.3.22",
    date: "2026-08-19",
    title: "Clearer bank payment names",
    notes: [
      "Payment references on statements now show the shop or person, not the bank’s code.",
    ],
  },
  {
    version: "0.3.21",
    date: "2026-08-19",
    title: "Calendar months, years, and quieter days",
    notes: [
      "The cashflow tab is Calendar — not a calculator. Same address, clearer name.",
      "On a desktop, hairline arrows step month to month (and year to year when the book spans more than one) without zooming out first. Day view keeps the same-ish day, or the last day if that month is shorter.",
      "Each busy day shows one net amount. Mixed income and spend is one colour on a green-to-amber wash from the net — not a two-tone split. Hover still lists the lines, and long names wrap.",
      "The chart is shorter so the calendar has room. Year view plots the full multi-year span. Hover date and amount sit on the line, not in the corner.",
      "Click a day and the detail card stays fully on the screen — it opens up or left if you are near an edge, and long days scroll inside the card.",
      "Chart hover follows the line more calmly. The date and amount ease along the path instead of snapping at month changes.",
      "The chart says Historic for money already in a statement, and Forecast for the dashed run-rate — not a vague Actual.",
    ],
  },
  {
    version: "0.3.20",
    date: "2026-08-18",
    title: "Clearer calendar, calmer chart",
    notes: [
      "Calendar days use a cleaner mint for income and rose for spend — stronger on big days, a clean split when both happen, not a muddy mix.",
      "Click a date to see the exact income and expense lines for that day, labelled historic or forecast. Hover gives a slim preview.",
      "The cashflow chart draws on quietly, eases when you change year, month, or day, and the hover hairline no longer jumps.",
      "Chart colours are a soft dusk blue and dusty teal — livelier than grey ink, still calm.",
    ],
  },
  {
    version: "0.3.19",
    date: "2026-08-18",
    title: "Quieter charts, same family",
    notes: [
      "Charts are thinner and quieter — a hairline instead of a ribbon, smaller type, and ink greys with a dusty forecast rather than a loud blue.",
      "The cashflow chart no longer loops in the background. Hover is calmer: a hairline and a slim readout, without the line sliding around under the pointer.",
      "Calendar days are colour-graded so you can see when money moved — muted green for income, rose for spend — without a pile of amounts on the grid.",
      "Markets, Home, Solar ROI, forecast, and retirement graphs now share that same language so the site reads as one set of charts.",
    ],
  },
  {
    version: "0.3.18",
    date: "2026-08-18",
    title: "A cashflow chart that moves with you",
    notes: [
      "The cashflow chart now draws on when you open the page — actuals first, then the forecast unfurls after the last real month.",
      "It follows your hand: a light down the line, a hairline that belongs to the picture, and the nearest point swells as the readout updates.",
      "Year, month, and day on the calendar retarget the chart. The line morphs into that window instead of sitting as one long scribble from the first upload to the last forecast.",
    ],
  },
  {
    version: "0.3.17",
    date: "2026-08-18",
    title: "Cashflow chart and calendar add",
    notes: [
      "The cashflow chart now reads like a proper fund chart — quiet grid, a soft fill under the historic line, and labels at the end of each series instead of a boxed legend.",
      "Scrub the line for a slim date and value readout; it stays on the last point after you lift your finger.",
      "Add a future income or expense from the calendar with the + control. It lands on that day in the forecast, not in uploaded history.",
    ],
  },
  {
    version: "0.3.16",
    date: "2026-08-18",
    title: "Markets Insights",
    notes: [
      "Markets has a new Insights page — separate sections, not one cramped strip.",
      "Each section is one signal plus a short why: versus the benchmark, concentration, helper versus drag, PAD caution, thesis notes, and closed names.",
      "You can see sold names that later ran, cash sitting still versus £1,000 a month, and whether later buys in the same name were cheaper than earlier ones.",
      "This month’s £1,000 ideas are candidates only — you still trade at HL. A watchlist holds names you almost bought.",
      "Coach now has one concentration card that opens Insights. Tax insights wait until Tax is filled.",
    ],
  },
  {
    version: "0.3.15",
    date: "2026-08-18",
    title: "A proper cashflow calendar",
    notes: [
      "The calculator is now a year, month, and day calendar — click a month to open it, click a day to see that day’s payments.",
      "Zooming expands and collapses like a desktop calendar, with quiet Year / Month / Day controls instead of fat buttons.",
      "The chart is rebuilt for a wide screen: a thin historic line, a dashed forecast, and a slim readout as you scrub — not a thick scribble over cropped month cards.",
      "Historic stays what already landed in a statement. Forecast stays run-rate plus planned events. They are never mixed.",
    ],
  },
  {
    version: "0.3.14",
    date: "2026-08-18",
    title: "Zoomable cashflow calendar",
    notes: [
      "Cashflow now opens a month strip you can zoom. Pinch, Ctrl-scroll, or the Month / Day buttons.",
      "Zoomed out, each month shows money in, money out, leftover, and the gap versus the forecast or your usual month.",
      "Zoomed in, you see the days cash actually moved — real payment dates from uploads, and planned bills or income on the forecast.",
      "Historic stays what already landed in a statement. Forecast stays run-rate plus planned events. They are labelled, not mixed.",
      "History is still there to search and recategorise. Forecast is still there to edit the plan.",
    ],
  },
  {
    version: "0.3.13",
    date: "2026-08-18",
    title: "Solar ROI, ShareSave, and a clearer menu",
    notes: [
      "Home energy is now Solar ROI. You can add or edit a month with just the actual net bill — import, gas, and export are optional.",
      "Equity schemes is labelled Employer ShareSave in the menu and on the page.",
      "Home sits at the top of the sidebar on its own. Wealth groups Markets (with Portfolio, Capture, Transactions, and Performance underneath), Employer ShareSave, Private Holdings, Crypto, Property, Bank accounts, Debt, and Cashflow. Solar ROI has its own place, not mixed into Wealth.",
      "Private Markets is now labelled Private Holdings in the menu, on the page, and on Home.",
      "A share you already sold no longer stays on Portfolio after you upload the HL file.",
      "Monzo Flex paydowns (notes like “earlier payment towards”) count as debt repayment, not everyday spend — they stay out of Forecast. Purchases marked “paid for by Flex” still use the shop and category.",
    ],
  },
  {
    version: "0.3.12",
    date: "2026-08-17",
    title: "Imported statements stay on Cashflow",
    notes: [
      "A statement that finished the progress ring now stays in Cashflow History instead of being wiped when the account balance was updated.",
      "You can still leave Bank accounts while it processes. Open History after Done.",
      "Monzo Flex paydowns (notes like “earlier payment towards”) count as debt repayment, not everyday spend — they stay out of Forecast. Purchases marked “paid for by Flex” still use the shop and category.",
    ],
  },
  {
    version: "0.3.11",
    date: "2026-08-17",
    title: "Statement import stays in the background",
    notes: [
      "After you pick a bank CSV you can leave Bank accounts — the file keeps reading while you move around.",
      "A smooth percent ring sits next to Live data (sidebar on desktop, same corner on a phone) until the statement is in History.",
      "Done links through to the imported month. A failed file stays visible long enough to read.",
    ],
  },
  {
    version: "0.3.10",
    date: "2026-08-17",
    title: "Bank CSV lands on History",
    notes: [
      "Choosing a statement now shows a Reading / Adding animation instead of the file picker looking finished while nothing happens.",
      "History opens the month you just imported and lists those new lines so a 2025 statement is not hidden behind this year’s tab.",
      "A file that added nothing says so — it no longer reads as a successful upload.",
    ],
  },
  {
    version: "0.3.9",
    date: "2026-08-17",
    title: "Sync sits quietly next to Live data",
    notes: [
      "The yellow bar at the top no longer pops in and out when the household file saves, so the page does not jump.",
      "A small Saving / Saved / Retry mark slides in next to Live data in the sidebar. On a phone the same mark fades in at the bottom left if a save is still going or needs a retry.",
    ],
  },
  {
    version: "0.3.8",
    date: "2026-08-17",
    title: "Phone and PC keep the same book",
    notes: [
      "You can add holdings, statements, and every other Live entry from the phone or the PC — they share one household book.",
      "If one device was offline or the tab went to sleep, it keeps retrying until the save lands, and a banner appears when this device is ahead of the website.",
      "A later edit on the other device no longer wipes rows you added on the first one.",
    ],
  },
  {
    version: "0.3.7",
    date: "2026-08-17",
    title: "HL website CSV imports",
    notes: [
      "You can drop a Hargreaves Lansdown Portfolio Summary CSV on Capture — the same activity table as the Excel export, including SpaceX buys and ISA cash lines.",
      "The file is tagged ISA or SIPP from the statement text, and UK dates like 13/08/2026 are read correctly.",
    ],
  },
  {
    version: "0.3.6",
    date: "2026-08-17",
    title: "Date fields stay on the card on a phone",
    notes: [
      "The Install go-live date on Home energy no longer spills off the right edge of the card on iPhone.",
      "Other date and month fields use the same constraint, so they should stay inside their cards too.",
    ],
  },
  {
    version: "0.3.5",
    date: "2026-08-17",
    title: "Live prices work after you sign in",
    notes: [
      "Refreshing crypto and market prices works again once you are signed in. ETH and other common tickers were never unknown — the site was treating a blocked price request as a missing ticker.",
      "Household sync on the website uses the same signed-in session, so both devices can share the live book again.",
    ],
  },
  {
    version: "0.3.4",
    date: "2026-08-14",
    title: "Demo stays off your live book",
    notes: [
      "Demo no longer shows or changes your real markets, energy bills, or household file. Backup, sync push, and wipe stay off until you switch back to Live.",
      "The desktop shared file only answers this computer and your home or Tailscale network — other websites cannot read it.",
      "A Hargreaves Lansdown snapshot now keeps a last-updated time so a newer copy is not overwritten.",
    ],
  },
  {
    version: "0.3.3",
    date: "2026-08-14",
    title: "Safer sync between your devices",
    notes: [
      "Two devices editing at once are much less likely to overwrite each other.",
      "The site is stricter about who can call the API, and browsers are told not to run unexpected scripts.",
    ],
  },
  {
    version: "0.3.2",
    date: "2026-08-14",
    title: "Private website for the two of you",
    notes: [
      "The household site is now on the web at finances.example.com. Only your two emails can sign in.",
      "Phones and laptops share one encrypted household copy. The server never sees the numbers in plain text.",
      "A large bank book still syncs on the free plan because the copy is compressed on your device first.",
    ],
  },
  {
    version: "0.3.1",
    date: "2026-08-14",
    title: "Activity log",
    notes: [
      "The app now records which pages you use, how long you stay, and which buttons, tabs, and filters you tap.",
      "You can review a summary and a recent list under Settings → Activity, pause recording, or download the log.",
      "Pound amounts, search wording, and account names are left out. The log stays on this device (and a local file when the desktop app is running) — it is not in the household backup.",
    ],
  },
  {
    version: "0.3.0",
    date: "2026-08-14",
    title: "Faster cashflow, slimmer charts, and this list",
    notes: [
      "Cashflow history stays in one place — pick a month, tap a category, and the lines appear there instead of further down the page.",
      "Bank accounts and cashflow open much faster when you have a large statement history.",
      "You can click to another page while one is still preparing.",
      "Loading screens are quieter, and charts show the date and amount in a slim strip you can drag on a phone.",
      "Odd characters on Cashflow (garbled dots and dashes) are fixed.",
      "This What’s new list — so you can see which version this site is running and what changed.",
    ],
  },
  {
    version: "0.2.0",
    date: "2026-08-11",
    title: "New look across the household",
    notes: [
      "A lighter, calmer design on every page — clearer numbers, softer cards, and better contrast.",
      "Sidebar has icons and tighter sections so it is easier to scan.",
      "Home snapshot and section headings are easier to read at a glance.",
      "Gentle motion on cards and loaders (off if you prefer reduced motion).",
      "Home energy ROI — track a solar and battery install against your bills.",
    ],
  },
  {
    version: "0.1.0",
    date: "2026-08-07",
    title: "Household tools",
    notes: [
      "Bank uploads for Monzo and NatWest, including Flex and duplicate cleanup.",
      "Cashflow history and forecast, with search and spend categories.",
      "Markets, portfolio, and performance, including grouping by ticker.",
      "Property with an inflation-adjusted comparison, debts (including Flex), and equity schemes with live share prices.",
      "Demo vs Live, encrypted backup, and a shared file on your PC for this household.",
    ],
  },
];

export const APP_VERSION = CHANGELOG[0]?.version ?? "0.0.0";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatReleaseDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1] ?? ""} ${y}`.replace("  ", " ");
}
