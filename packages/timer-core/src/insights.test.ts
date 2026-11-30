import { describe, expect, it } from "vitest";
import { averageTrend, bestTrend, countUnder, lastIndexAtOrBefore, milestoneBelow, recentSpread, recentSuccess } from "./insights";
import type { AverageSpec } from "./stats";

const D = Infinity;
const DAY = 86_400_000;

describe("recentSpread", () => {
  it("is the population deviation of the window's solves, leaving out DNFs", () => {
    const s = recentSpread([1, 100, 10, D, 12, 14], 4)!;
    expect(s.sd).toBeCloseTo(Math.sqrt(8 / 3), 9);
    expect(s).toMatchObject({ mean: 12, count: 4, solved: 3 });
  });
  it("uses every solve when there are fewer than the window, and needs two", () => {
    expect(recentSpread([10, 20], 100)?.sd).toBe(5);
    expect(recentSpread([10, D], 100)).toBeNull();
  });
});

describe("milestoneBelow", () => {
  it("steps by seconds, then five, then thirty", () => {
    expect(milestoneBelow(11_437, "ms")).toBe(11_000);
    expect(milestoneBelow(10_000, "ms")).toBe(10_000);
    expect(milestoneBelow(92_400, "ms")).toBe(90_000);
    expect(milestoneBelow(245_000, "ms")).toBe(240_000);
    expect(milestoneBelow(29.67, "moves")).toBe(29);
  });
  it("has none for a DNF or a tiny average", () => {
    expect(milestoneBelow(D, "ms")).toBeNull();
    expect(milestoneBelow(800, "ms")).toBeNull();
  });
});

describe("countUnder", () => {
  it("counts recent and all-time solves strictly under, never a DNF", () => {
    expect(countUnder([9, 10, 11, 8, D, 9.5], 10, 3)).toEqual({ recent: 2, recentCount: 3, all: 3 });
  });
});

describe("recentSuccess", () => {
  it("counts the window's solves that aren't DNFs", () => {
    expect(recentSuccess([D, 1, D, 2, 3], 4)).toEqual({ solved: 3, count: 4 });
  });
});

describe("trends", () => {
  const solves = Array.from({ length: 40 }, (_, i) => ({ startedAt: i * DAY }));
  // Getting faster by 100 ms a solve.
  const values = solves.map((_, i) => 20_000 - i * 100);
  const ao5: AverageSpec = { kind: "average", size: 5 };

  it("finds the last solve by a moment", () => {
    expect(lastIndexAtOrBefore(solves, -1)).toBe(-1);
    expect(lastIndexAtOrBefore(solves, 0)).toBe(0);
    expect(lastIndexAtOrBefore(solves, 10.5 * DAY)).toBe(10);
    expect(lastIndexAtOrBefore(solves, 100 * DAY)).toBe(39);
  });

  it("compares the average then with the average now", () => {
    // The ao5 ending at solve 20 is solves 17–19 kept (value of 18); now it's 36–38 (value of 37).
    expect(averageTrend(solves, values, ao5, 20 * DAY)).toEqual({ spec: ao5, then: 20_000 - 1800, now: 20_000 - 3700, change: -1900 });
  });

  it("has no trend before the average existed, or with nothing since", () => {
    expect(averageTrend(solves, values, { kind: "average", size: 12 }, 5 * DAY)).toBeNull();
    expect(averageTrend(solves, values, ao5, 50 * DAY)).toBeNull();
  });

  it("picks the largest average that was already there", () => {
    const specs: AverageSpec[] = [{ kind: "average", size: 12 }, { kind: "average", size: 100 }, ao5];
    expect(bestTrend(solves, values, specs, 20 * DAY)?.spec.size).toBe(12);
    expect(bestTrend(solves, values, specs, 6 * DAY)?.spec.size).toBe(5);
    expect(bestTrend(solves, values, specs, 2 * DAY)).toBeNull();
  });

  it("isn't a trend when either end is a DNF", () => {
    const withDnfs = [...values];
    withDnfs[38] = D;
    withDnfs[39] = D;
    expect(averageTrend(solves, withDnfs, ao5, 20 * DAY)).toBeNull();
  });
});
