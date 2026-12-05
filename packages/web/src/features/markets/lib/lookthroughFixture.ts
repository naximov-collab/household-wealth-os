/**
 * Curated Stage-A look-through for trusts Alex already holds.
 * Approximate top weights from public factsheet-style snapshots — educational,
 * refreshed manually, not a live feed.
 */

import type { LookthroughFund } from "@investment-tracker/engine";

export const LOOKTHROUGH_FUNDS: LookthroughFund[] = [
  {
    parentTicker: "SMT.L",
    parentNames: [
      "Scottish Mortgage Investment Trust",
      "Scottish Mortgage",
      "SMT",
    ],
    asOf: "2026-06-30",
    sourceNote:
      "Illustrative top holdings snapshot (Baillie Gifford style book) — not live weights",
    lines: [
      {
        underlying: "NVDA",
        name: "NVIDIA",
        weight: 0.09,
        theme: "ai",
      },
      {
        underlying: "TSLA",
        name: "Tesla",
        weight: 0.07,
        theme: "consumer",
      },
      {
        underlying: "AMZN",
        name: "Amazon",
        weight: 0.06,
        theme: "consumer",
      },
      {
        underlying: "ASML",
        name: "ASML Holding",
        weight: 0.05,
        theme: "semis",
      },
      {
        underlying: "MELI",
        name: "MercadoLibre",
        weight: 0.045,
        theme: "consumer",
      },
      {
        underlying: "SPOT",
        name: "Spotify",
        weight: 0.04,
        theme: "software",
      },
      {
        underlying: "SPACE-X",
        name: "SpaceX (private)",
        weight: 0.08,
        theme: "space",
      },
      {
        underlying: "MODERNA",
        name: "Moderna",
        weight: 0.03,
        theme: "healthcare",
      },
    ],
  },
  {
    parentTicker: "EWI.L",
    parentNames: [
      "Edinburgh Worldwide Investment Trust",
      "Edinburgh Worldwide",
      "EWI",
    ],
    asOf: "2026-06-30",
    sourceNote:
      "Illustrative top holdings snapshot (Baillie Gifford small/mid growth) — not live weights",
    lines: [
      {
        underlying: "AXON",
        name: "Axon Enterprise",
        weight: 0.06,
        theme: "defence",
      },
      {
        underlying: "ALNY",
        name: "Alnylam Pharmaceuticals",
        weight: 0.05,
        theme: "healthcare",
      },
      {
        underlying: "MARKETAXESS",
        name: "MarketAxess",
        weight: 0.04,
        theme: "software",
      },
      {
        underlying: "PSI",
        name: "PsiQuantum (private)",
        weight: 0.045,
        theme: "ai",
      },
      {
        underlying: "OCUL",
        name: "Ocular Therapeutix",
        weight: 0.035,
        theme: "healthcare",
      },
      {
        underlying: "APP",
        name: "AppLovin",
        weight: 0.04,
        theme: "software",
      },
      {
        underlying: "CYBR",
        name: "CyberArk",
        weight: 0.035,
        theme: "software",
      },
    ],
  },
];
