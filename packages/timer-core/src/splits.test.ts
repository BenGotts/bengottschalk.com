import { describe, expect, it } from "vitest";
import type { Solve } from "./solve";
import {
  defaultSteps, parseSteps, splitNote, sameSteps, slowestStepThisWeek, solveSplits, splitFields, splitsFromMarks, splitSummary, splitWeeks, stepPresets, stepRows, stepsText,
  stepTimes, stepTrends, typicalMs, weekStart,
} from "./splits";

const CFOP = ["Cross", "F2L", "LL"];
const DAY = 86_400_000;
/** Monday 2026-11-02, noon UTC. */
const MONDAY = Date.UTC(2026, 10, 2, 12);

const solve = (fields: Partial<Solve> = {}): Solve => ({
  id: "s", eventId: "333", sessionId: "main-333", timeMs: 8000, penalty: "none", scramble: "", comment: "",
  startedAt: MONDAY, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
  createdAt: 0, updatedAt: 0, deletedAt: null, ...fields,
});

/** A 3×3 solve with these step times. */
const cfop = (cross: number, f2l: number, ll: number, startedAt = MONDAY, extra: Partial<Solve> = {}) =>
  solve({ timeMs: cross + f2l + ll, startedAt, splits: { steps: CFOP, atMs: [cross, cross + f2l] }, ...extra });

describe("steps", () => {
  it("has defaults as data, with choices for Square-1", () => {
    expect(defaultSteps("333")).toEqual(["Cross", "F2L", "LL"]);
    expect(defaultSteps("sq1")).toEqual(["Cubeshape", "CSP", "OBL", "PBL"]);
    expect(stepPresets("sq1").length).toBeGreaterThan(1);
    expect(defaultSteps("333bf")).toEqual(["Memo", "Exec"]);
    expect(defaultSteps("444")).toEqual(["Centers", "Edges", "3x3"]);
    expect(defaultSteps("minx")).toEqual(["S2L", "LL"]);
    expect(defaultSteps("333fm")).toBeNull();
  });
  it("reads typed steps", () => {
    expect(parseSteps(" Cross /F2L,  OLL / / PLL ")).toEqual(["Cross", "F2L", "OLL", "PLL"]);
    expect(parseSteps("a/b/c/d/e/f/g/h/i/j")).toHaveLength(8);
    expect(stepsText(CFOP)).toBe("Cross / F2L / LL");
    expect(sameSteps(["cross", "f2l", "ll"], CFOP)).toBe(true);
    expect(sameSteps(["Cross", "F2L"], CFOP)).toBe(false);
  });
});

describe("splits on a solve", () => {
  it("keeps marks only when there's one per step but the last, in order", () => {
    expect(splitsFromMarks(CFOP, [1200, 4800], 7000)).toEqual({ steps: CFOP, atMs: [1200, 4800] });
    expect(splitsFromMarks(CFOP, [1200], 7000)).toBeNull();
    expect(splitsFromMarks(CFOP, [4800, 1200], 7000)).toBeNull();
    expect(splitsFromMarks(CFOP, [1200, 8000], 7000)).toBeNull();
    expect(splitsFromMarks(null, [], 7000)).toBeNull();
  });
  it("fills memo for blindfolded events, so older versions still show it", () => {
    expect(splitFields("333bf", ["Memo", "Exec"], [40_000], 95_000)).toEqual({ memoMs: 40_000, splits: { steps: ["Memo", "Exec"], atMs: [40_000] } });
    expect(splitFields("333", CFOP, [1200, 4800], 7000).memoMs).toBeNull();
    expect(splitFields("333", CFOP, [], 7000)).toEqual({ memoMs: null, splits: null });
  });
  it("reads an old memo split as Memo / Exec", () => {
    const old = solve({ eventId: "333bf", timeMs: 100_000, memoMs: 42_000 });
    expect(solveSplits(old)).toEqual({ steps: ["Memo", "Exec"], atMs: [42_000] });
    expect(stepTimes(old)).toEqual([{ step: "Memo", ms: 42_000 }, { step: "Exec", ms: 58_000 }]);
  });
  it("says the steps finished so far, each with its own time", () => {
    expect(splitNote(CFOP, [], "hundredths")).toBeNull();
    expect(splitNote(CFOP, [920, 5230], "hundredths")).toBe("Cross 0.92 · F2L 4.31");
    expect(splitNote(null, [45_000], "hundredths")).toBe("Step 1 45.00");
  });
  it("works out each step's time", () => {
    expect(stepTimes(cfop(900, 4100, 2500))).toEqual([{ step: "Cross", ms: 900 }, { step: "F2L", ms: 4100 }, { step: "LL", ms: 2500 }]);
    expect(stepTimes(solve())).toBeNull();
  });
});

describe("split stats", () => {
  it("uses only solves with the same steps, left out when deleted", () => {
    const solves = [
      cfop(1000, 4000, 3000),
      cfop(1000, 4000, 3000, MONDAY, { deletedAt: 1 }),
      solve({ splits: { steps: ["Cross", "F2L", "OLL", "PLL"], atMs: [1, 2, 3] } }),
      solve(),
    ];
    expect(stepRows(solves, CFOP)).toHaveLength(1);
  });
  it("averages each step the WCA way, with its share", () => {
    const solves = [cfop(1000, 4000, 3000), cfop(1200, 4400, 2400), cfop(800, 3600, 2600), cfop(5000, 4000, 2000), cfop(1000, 4000, 2500)];
    const summary = splitSummary(solves, CFOP);
    expect(summary.count).toBe(5);
    // Cross: 800 and 5000 dropped.
    expect(summary.steps[0].ms).toBeCloseTo((1000 + 1200 + 1000) / 3);
    expect(summary.steps[1].ms).toBeCloseTo(4000);
    const shares = summary.steps.map((s) => s.share ?? 0);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(shares[1]).toBeGreaterThan(shares[0]);
  });
  it("means fewer than three", () => {
    expect(typicalMs([])).toBeNull();
    expect(typicalMs([1000, 2000])).toBe(1500);
  });
  it("goes week by week, from Monday", () => {
    expect(weekStart("2026-11-08")).toBe("2026-11-02");
    expect(weekStart("2026-11-02")).toBe("2026-11-02");
    const solves = [cfop(1000, 4000, 3000), cfop(1200, 4000, 3000, MONDAY + 6 * DAY), cfop(900, 3800, 2800, MONDAY + 14 * DAY)];
    const weeks = splitWeeks(solves, CFOP, "UTC");
    expect(weeks.map((w) => [w.week, w.count])).toEqual([["2026-11-02", 2], ["2026-11-16", 1]]);
    expect(weeks[0].ms[0]).toBe(1100);
  });
  it("finds each step's trend a week", () => {
    const weeks = [0, 1, 2, 3].map((i) => ({ week: `2026-11-${String(2 + 7 * i).padStart(2, "0")}`, count: 10, ms: [1000 - 50 * i, 4000, 3000 + 100 * i] }));
    const trends = stepTrends(weeks, CFOP);
    expect(trends[0].perWeekMs).toBeCloseTo(-50);
    expect(trends[1].perWeekMs).toBeCloseTo(0);
    expect(trends[2].perWeekMs).toBeCloseTo(100);
    expect(stepTrends(weeks.slice(0, 1), CFOP)[0].perWeekMs).toBeNull();
  });
  it("finds this week's slowest step against its usual pace", () => {
    const earlier = Array.from({ length: 12 }, (_, i) => cfop(1000, 4000, 2500, MONDAY - (i + 1) * DAY));
    // This week: last layer is 20% behind, F2L only 5%.
    const thisWeek = Array.from({ length: 5 }, (_, i) => cfop(1000, 4200, 3000, MONDAY + i * 3_600_000));
    const slowest = slowestStepThisWeek([...earlier, ...thisWeek], CFOP, MONDAY + DAY, { timeZone: "UTC" });
    expect(slowest?.step).toBe("LL");
    expect(slowest?.ratio).toBeCloseTo(1.2);
    expect(slowest?.count).toBe(5);
  });
  it("falls back to the biggest share with no earlier weeks, and needs a few solves", () => {
    const thisWeek = Array.from({ length: 3 }, () => cfop(1000, 4000, 2500));
    expect(slowestStepThisWeek(thisWeek, CFOP, MONDAY, { timeZone: "UTC" })).toMatchObject({ step: "F2L", ratio: null });
    expect(slowestStepThisWeek(thisWeek.slice(0, 2), CFOP, MONDAY, { timeZone: "UTC" })).toBeNull();
  });
});
