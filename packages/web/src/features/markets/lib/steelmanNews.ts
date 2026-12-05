/**
 * Shared steelman news fetch — soft empty when the feed is down.
 * Never surfaces raw HTTP status codes to the household.
 */

import { tagNewsHeadline, type NewsHeadline } from "@/features/markets/lib/holdingSteelman";

export type SteelmanNewsResult = {
  items: NewsHeadline[];
  /** Soft unavailable (empty feed or transport failure). */
  unavailable: boolean;
  message: string | null;
};

const NEWS_UNAVAILABLE_MSG =
  "Headlines unavailable right now — open again later, or check the Holding page.";

export async function loadSteelmanNews(
  symbol: string,
): Promise<SteelmanNewsResult> {
  let res: Response;
  try {
    res = await fetch(`/api/news?symbol=${encodeURIComponent(symbol)}`);
  } catch {
    return { items: [], unavailable: true, message: NEWS_UNAVAILABLE_MSG };
  }

  if (!res.ok) {
    return { items: [], unavailable: true, message: NEWS_UNAVAILABLE_MSG };
  }

  let data: { items?: NewsHeadline[]; unavailable?: boolean };
  try {
    data = (await res.json()) as {
      items?: NewsHeadline[];
      unavailable?: boolean;
    };
  } catch {
    return { items: [], unavailable: true, message: NEWS_UNAVAILABLE_MSG };
  }

  const items = (data.items ?? []).map((n) => ({
    ...n,
    tag: tagNewsHeadline(n.title),
  }));

  if (items.length === 0) {
    return {
      items: [],
      unavailable: !!data.unavailable,
      message: data.unavailable
        ? NEWS_UNAVAILABLE_MSG
        : "No recent headlines for this symbol.",
    };
  }

  return { items, unavailable: false, message: null };
}
