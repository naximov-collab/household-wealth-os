import {
  DEFAULT_MIN_HOLD_DAYS,
  summarizeLotsPad,
  todayIso,
  type HoldingLot,
  type LotPadStatus,
  type StockResult,
} from "@investment-tracker/engine";
import { formatDate } from "@/shared/format";
import type { OwnerTag, TaggedHolding } from "@/features/markets/lib/portfolioTypes";
import { loadMarketPolicy } from "@/features/markets/lib/policyStore";

export { todayIso, DEFAULT_MIN_HOLD_DAYS };

/** Days on the purchase clock. 0 in a saved policy still shows 30 — a clock, not a reminder. */
export function policyMinHoldDays(): number {
  const n = loadMarketPolicy().minHoldDays;
  return n > 0 ? n : 30;
}

export function holdingPad(
  h: StockResult,
  asOf: string = todayIso(),
  minDays: number = policyMinHoldDays(),
) {
  if (minDays <= 0) {
    return {
      statuses: [] as LotPadStatus[],
      restrictedQty: 0,
      sellableQty: h.heldQty,
      restrictedLotCount: 0,
      nextFreeOn: null as string | null,
    };
  }
  const lots = h.openLots ?? [];
  return summarizeLotsPad(lots, asOf, minDays);
}

export function portfolioPadSummary(
  holdings: TaggedHolding[],
  asOf: string = todayIso(),
  minDays: number = policyMinHoldDays(),
) {
  const restricted: Array<{
    owner: OwnerTag;
    account: string;
    stock: string;
    status: LotPadStatus;
  }> = [];

  let restrictedLotCount = 0;

  for (const h of holdings) {
    if (h.heldQty <= 1e-6) continue;
    const pad = holdingPad(h, asOf, minDays);
    restrictedLotCount += pad.restrictedLotCount;
    for (const s of pad.statuses) {
      if (s.restricted) {
        restricted.push({
          owner: h.owner,
          account: h.account,
          stock: h.stock,
          status: s,
        });
      }
    }
  }

  restricted.sort((a, b) =>
    a.status.daysRemaining === b.status.daysRemaining
      ? a.stock.localeCompare(b.stock)
      : a.status.daysRemaining - b.status.daysRemaining,
  );

  return {
    asOf,
    minDays,
    restrictedLotCount,
    restrictedLines: restricted,
    restrictedPurchaseCount: restricted.length,
  };
}

export function formatLotLabel(lot: HoldingLot): string {
  const src =
    lot.source === "BUY"
      ? "Purchase"
      : lot.source === "RIGHTS"
        ? "Rights"
        : lot.source === "SPINOFF"
          ? "Spin-off"
          : "Acquired";
  return `${src} ${formatDate(lot.acquiredOn)}`;
}
