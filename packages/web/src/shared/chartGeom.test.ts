import { describe, expect, it } from "vitest";
import {
  bandBetween,
  clampLabelX,
  evenXs,
  labelWidth,
  niceTicks,
  pinLineYs,
  pinStackClearance,
  pinTextAnchor,
  xAxisTicks,
  yDomain,
} from "@/shared/chartGeom";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Month points like the year zoom draws: January carries the year. */
function monthLabels(from: string, count: number): { labels: string[]; janIndex: number } {
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const labels: string[] = [];
  for (let i = 0; i < count; i++) {
    labels.push(m === 1 ? String(y) : MONTHS[m - 1]);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return { labels, janIndex: labels.findIndex((l) => /^\d{4}$/.test(l)) };
}

function noOverlaps(ticks: number[], xs: number[], labels: string[], size: number) {
  for (let i = 1; i < ticks.length; i++) {
    const a = ticks[i - 1];
    const b = ticks[i];
    const need = (labelWidth(labels[a], size) + labelWidth(labels[b], size)) / 2;
    expect(xs[b] - xs[a]).toBeGreaterThanOrEqual(need);
  }
}

describe("x-axis ticks", () => {
  const SIZE = 10;
  const PHONE = { l: 46, w: 324 - 46 - 14 };
  const DESK = { l: 46, w: 720 - 46 - 14 };

  it("never lets the end label sit on the tick before it (the Ma|Sep collision)", () => {
    // ~8 years of statements plus a two-year horizon on a phone.
    const { labels, janIndex } = monthLabels("2020-05", 100);
    const xs = evenXs(100, PHONE.l, PHONE.w);
    const ticks = xAxisTicks({ xs, labels, size: SIZE, minEvery: 10, janIndex });
    noOverlaps(ticks, xs, labels, SIZE);
    // Long ranges read as years: every January is a tick, nothing in between.
    expect(ticks.map((i) => labels[i])).toEqual([
      "2021", "2022", "2023", "2024", "2025", "2026", "2027", "2028",
    ]);
  });

  it("keeps January on the axis so the year is always readable", () => {
    const { labels, janIndex } = monthLabels("2026-07", 27);
    const phone = xAxisTicks({
      xs: evenXs(27, PHONE.l, PHONE.w),
      labels,
      size: SIZE,
      minEvery: 3,
      janIndex,
    });
    expect(phone.map((i) => labels[i])).toEqual(["Sep", "2027", "May", "Sep", "2028", "May", "Sep"]);
    const desk = xAxisTicks({
      xs: evenXs(27, DESK.l, DESK.w),
      labels,
      size: SIZE,
      minEvery: 3,
      janIndex,
    });
    // The horizon end (Sep 2028) is two months past "Jul": room on a desktop, not a phone.
    expect(desk.map((i) => labels[i])).toEqual([
      "Jul", "Oct", "2027", "Apr", "Jul", "Oct", "2028", "Apr", "Jul", "Sep",
    ]);
    noOverlaps(desk, evenXs(27, DESK.l, DESK.w), labels, SIZE);
  });

  it("labels days 1, 6, 11 … and the month end when there is room", () => {
    const labels = Array.from({ length: 30 }, (_, i) => String(i + 1));
    const xs = evenXs(30, PHONE.l, PHONE.w);
    const ticks = xAxisTicks({ xs, labels, size: SIZE, minEvery: Math.ceil(30 / 7) });
    expect(ticks.map((i) => labels[i])).toEqual(["1", "6", "11", "16", "21", "26", "30"]);
    noOverlaps(ticks, xs, labels, SIZE);
  });

  it("handles tiny and single-point series", () => {
    expect(xAxisTicks({ xs: [], labels: [], size: SIZE, minEvery: 1 })).toEqual([]);
    expect(xAxisTicks({ xs: [50], labels: ["1"], size: SIZE, minEvery: 1 })).toEqual([0]);
    expect(
      xAxisTicks({ xs: [46, 310], labels: ["Mon", "Tue"], size: SIZE, minEvery: 1 }),
    ).toEqual([0, 1]);
  });

  it("keeps a label inside the drawing box", () => {
    expect(clampLabelX(310, "2028", SIZE, 324)).toBeLessThanOrEqual(324 - labelWidth("2028", SIZE) / 2);
    expect(clampLabelX(2, "Today", 9, 324)).toBeGreaterThanOrEqual(labelWidth("Today", 9) / 2);
    expect(clampLabelX(160, "Jul", SIZE, 324)).toBe(160);
  });
});

describe("hover pin", () => {
  const lines = ["21 Sept 2026", "Cash £18,410", "Day −£19"];
  const boxH = 132;

  it("drops a three-line pin under a point that sits on the top grid", () => {
    const pinY = 16;
    expect(pinY - pinStackClearance(lines.length)).toBeLessThan(2);
    const ys = pinLineYs({ pinY, count: lines.length, boxH, flipDown: true });
    expect(Math.min(...ys)).toBeGreaterThan(pinY);
    expect(Math.min(...ys) - 11).toBeGreaterThanOrEqual(1);
    expect(Math.max(...ys) + 4).toBeLessThanOrEqual(boxH - 1);
  });

  it("keeps the pin above a mid-chart point", () => {
    const ys = pinLineYs({ pinY: 70, count: lines.length, boxH, flipDown: false });
    expect(Math.max(...ys)).toBeLessThan(70);
    expect(Math.min(...ys) - 11).toBeGreaterThanOrEqual(1);
  });

  it("moves a late pin to the left so Cash £18,410 stays in the box", () => {
    const placed = pinTextAnchor(700, lines, 11, 720, false);
    expect(placed.anchor).toBe("end");
    expect(placed.x - labelWidth("Cash £18,410", 11)).toBeGreaterThanOrEqual(2);
  });

  it("keeps an early pin to the right of the point", () => {
    const placed = pinTextAnchor(40, lines, 11, 720, true);
    expect(placed.anchor).toBe("start");
    expect(placed.x + labelWidth("Cash £18,410", 11)).toBeLessThanOrEqual(718);
  });
});

describe("round axis ticks", () => {
  it("steps in 1, 2, 2.5 or 5 times a power of ten, inside the domain", () => {
    // A lab backtest in fractions: dips to -45%, peaks at +518%.
    const d = yDomain([-0.45, 5.18]);
    expect(d.y1).toBeLessThan(6.1);
    expect(niceTicks(d.y0, d.y1)).toEqual([0, 2.5, 5]);
    expect(niceTicks(0, 12_345)).toEqual([0, 5000, 10000]);
    expect(niceTicks(-200, 400)).toEqual([-200, 0, 200, 400]);
  });

  it("gives way when the range is empty", () => {
    expect(niceTicks(1, 1)).toBeNull();
  });
});

describe("band between two lines", () => {
  it("runs along the first line and back along the second", () => {
    const d = bandBetween(
      [{ x: 0, y: 10 }, { x: 10, y: 20 }],
      [{ x: 0, y: 15 }, { x: 10, y: 15 }],
    );
    expect(d).toBe("M 0.0 10.0 L 10.0 20.0 L 10.0 15.0 L 0.0 15.0 Z");
    expect(bandBetween([{ x: 0, y: 1 }], [{ x: 0, y: 2 }])).toBe("");
  });
});
