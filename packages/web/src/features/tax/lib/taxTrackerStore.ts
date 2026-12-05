/**
 * Tax tracker book: settings plus entries, one synced bag. Entries carry ids
 * and merge by id across devices; settings follow the newer copy.
 */

import {
  emptyTaxTrackerSettings,
  type TaxEntry,
  type TaxTrackerSettings,
} from "@investment-tracker/core";
import { defineBag } from "@/features/sync/bagStore";

export const TAX_TRACKER_KEY = "wealth-os-tax-tracker-v1";

export interface TaxTrackerBook {
  settings: TaxTrackerSettings;
  entries: TaxEntry[];
}

function emptyTaxTrackerBook(): TaxTrackerBook {
  return { settings: emptyTaxTrackerSettings(), entries: [] };
}

const isEntry = (e: unknown): e is TaxEntry => {
  const x = e as TaxEntry;
  return !!x && typeof x.id === "string" && typeof x.amount === "number" && typeof x.stream === "string";
};

export const taxTrackerBag = defineBag<TaxTrackerBook>({
  key: TAX_TRACKER_KEY,
  empty: emptyTaxTrackerBook,
  tombstones: true,
  read: (p) => {
    const settings = p.settings as Partial<TaxTrackerSettings> | undefined;
    if (!settings || !Array.isArray(p.entries)) return null;
    const empty = emptyTaxTrackerSettings();
    return {
      settings: {
        ...empty,
        ...settings,
        categories: { ...empty.categories, ...settings.categories },
        years: Array.isArray(settings.years) ? settings.years : [],
        streams: Array.isArray(settings.streams) ? settings.streams : [],
        stillNeeded: Array.isArray(settings.stillNeeded) ? settings.stillNeeded : [],
      },
      entries: p.entries.filter(isEntry),
    };
  },
  write: (book) => ({ settings: book.settings, entries: book.entries }),
});
