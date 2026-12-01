import { describe, expect, it } from "vitest";
import { DEFAULT_INSPECTION_EDGES, inspectionStats, inspectionUsed } from "./inspection";
import type { Penalty, Solve } from "./solve";

type Row = Pick<Solve, "inspectionMs" | "timeMs" | "penalty" | "source">;
const row = (inspectionMs: number | null | undefined, timeMs: number, penalty: Penalty = "none", source: Solve["source"] = "home"): Row => ({ inspectionMs, timeMs, penalty, source });

describe("inspectionUsed", () => {
  it("reads recorded inspection, and nothing for solves without it", () => {
    expect(inspectionUsed({ inspectionMs: 8200 })).toBe(8200);
    expect(inspectionUsed({ inspectionMs: null })).toBeNull();
    expect(inspectionUsed({})).toBeNull();
    expect(inspectionUsed({ inspectionMs: -5 })).toBeNull();
  });
});

describe("inspectionStats", () => {
  it("leaves out solves without inspection", () => {
    const stats = inspectionStats([row(undefined, 7000), row(null, 8000)]);
    expect(stats.count).toBe(0);
    expect(stats.meanInspectionMs).toBeNull();
    expect(stats.medianInspectionMs).toBeNull();
    expect(stats.slopeMsPerSecond).toBeNull();
    expect(stats.buckets).toHaveLength(DEFAULT_INSPECTION_EDGES.length);
    expect(stats.buckets.every((b) => b.count === 0 && b.meanTimeMs === null)).toBe(true);
  });

  it("averages the inspection used and the share over 15 seconds", () => {
    const stats = inspectionStats([row(6000, 7000), row(8000, 7500), row(10_000, 8000), row(16_000, 9000, "+2"), row(null, 1000)]);
    expect(stats.count).toBe(4);
    expect(stats.meanInspectionMs).toBe(10_000);
    expect(stats.medianInspectionMs).toBe(9000);
    expect(stats.overShare).toBe(0.25);
  });

  it("groups solve times by inspection used, without penalties", () => {
    const stats = inspectionStats([row(3000, 6000), row(7000, 7000), row(7900, 8000), row(15_500, 9000, "+2"), row(18_000, 10_000, "dnf")]);
    const byStart = new Map(stats.buckets.map((b) => [b.fromMs, b]));
    expect(byStart.get(0)).toMatchObject({ toMs: 4000, count: 1, meanTimeMs: 6000 });
    expect(byStart.get(6000)).toMatchObject({ toMs: 8000, count: 2, meanTimeMs: 7500 });
    expect(byStart.get(15_000)).toMatchObject({ count: 1, meanTimeMs: 9000, plusTwo: 1 });
    expect(byStart.get(17_000)).toMatchObject({ toMs: null, count: 1, meanTimeMs: 10_000, dnf: 1 });
    expect(byStart.get(4000)).toMatchObject({ count: 0, meanTimeMs: null });
  });

  it("leaves competition DNFs (no time) out of the times, but counts them", () => {
    const stats = inspectionStats([row(9000, 0, "dnf", "competition"), row(9500, 8000)]);
    expect(stats.buckets.find((b) => b.fromMs === 8000)).toMatchObject({ count: 2, dnf: 1, meanTimeMs: 8000 });
    expect(stats.points).toEqual([{ index: 1, inspectionMs: 9500, timeMs: 8000 }]);
  });

  it("fits how solve time changes with inspection", () => {
    // Each second more of inspection, 200 ms faster.
    const rising = inspectionStats([row(5000, 9000), row(6000, 8800), row(7000, 8600), row(8000, 8400)]);
    expect(rising.slopeMsPerSecond).toBeCloseTo(-200, 6);
    expect(rising.correlation).toBeCloseTo(-1, 6);
    expect(rising.interceptMs).toBeCloseTo(10_000, 6);
    const flat = inspectionStats([row(5000, 8000), row(5000, 9000), row(5000, 7000)]);
    expect(flat.slopeMsPerSecond).toBeNull();
    expect(inspectionStats([row(5000, 8000), row(6000, 9000)]).correlation).toBeNull();
  });

  it("takes other bucket edges", () => {
    const stats = inspectionStats([row(2000, 5000), row(9000, 6000)], [0, 5000]);
    expect(stats.buckets.map((b) => [b.fromMs, b.toMs, b.count])).toEqual([[0, 5000, 1], [5000, null, 1]]);
  });
});
