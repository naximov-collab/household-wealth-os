/**
 * Verb + object labels for links that used to say only “Open”.
 */

export function routeActionLabel(href: string): string {
  if (href.includes("/markets/review")) return "Open Watchlist";
  if (href.includes("/markets/holding")) return "Open chart";
  if (href.includes("/markets/journal")) return "Open decisions";
  if (href.includes("/markets/scout")) return "Open Ideas";
  if (href.includes("/performance")) return "Open Performance";
  if (href.includes("/capture")) return "Open Capture";
  if (href.includes("/cashflow/history")) return "Open Categories";
  if (href.includes("/cashflow/forecast")) return "Open plan";
  if (href.includes("/cashflow")) return "Open Calendar";
  if (href.includes("/equity")) return "Open ShareSave";
  if (href.includes("/private")) return "Open private";
  if (href.includes("/tax")) return "Open tax";
  if (href.includes("/risk")) return "Open Risk";
  if (href.includes("/portfolio")) return "Open Portfolio";
  if (href.includes("/property")) return "Open property";
  if (href.includes("/plan/stress")) return "Open Stress";
  if (href.includes("/plan/retirement")) return "Open Retirement";
  if (href.includes("/plan")) return "Open plan";
  if (href.includes("/debts")) return "Open Debts";
  if (href.includes("/accounts")) return "Open accounts";
  if (href.includes("/settings")) return "Open Settings";
  if (href.includes("/coach")) return "Open Coach";
  if (href === "/" || href.startsWith("/?")) return "Open Today";
  return "Open page";
}
