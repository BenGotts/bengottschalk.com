import { describe, expect, it } from "vitest";
import { personalBests, solveDeltas } from "./pbs";
import type { Solve } from "./solve";
import { rollingAverages } from "./stats";

let next = 0;
const solve = (eventId: string, timeMs: number, overrides: Partial<Solve> = {}): Solve => ({
  id: `s${next++}`, eventId, sessionId: `main-${eventId}`, timeMs, penalty: "none", scramble: "", comment: "",
  startedAt: next, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
  createdAt: 0, updatedAt: 0, deletedAt: null, ...overrides,
});
const times = (...ms: (number | "dnf" | "+2")[]): Solve[] =>
  ms.map((m) => (m === "dnf" ? solve("333", 9_000, { penalty: "dnf" }) : m === "+2" ? solve("333", 9_000, { penalty: "+2" }) : solve("333", m)));
const fmc = (moves: number, overrides: Partial<Solve> = {}) => solve("333fm", 3_600_000, { fmc: { solution: "", moves }, ...overrides });
const mbld = (solved: number, attempted: number, timeMs: number, overrides: Partial<Solve> = {}) => solve("333mbf", timeMs, { multi: { solved, attempted }, ...overrides });
const marked = (flags: boolean[]) => flags.flatMap((flag, i) => (flag ? [i] : []));

describe("personalBests singles", () => {
  it("marks each solve better than everything before it, but not the first or a tie", () => {
    const { single } = personalBests(times(12_000, 13_000, 11_000, 11_000, 10_500, 14_000, 10_000));
    expect(marked(single)).toEqual([2, 4, 6]);
  });

  it("skips DNFs, and a first success after DNFs is nothing to beat yet", () => {
    const { single } = personalBests(times("dnf", 12_000, "dnf", 11_000));
    expect(marked(single)).toEqual([3]);
  });

  it("counts the +2", () => {
    // 9.00+2 is 11.00: not better than 10.50.
    expect(marked(personalBests(times(10_500, "+2")).single)).toEqual([]);
    expect(marked(personalBests(times(11_500, "+2")).single)).toEqual([1]);
  });

  it("counts competition attempts like any solve", () => {
    const solves = [solve("333", 10_000, { source: "competition" }), solve("333", 10_500), solve("333", 9_900)];
    expect(marked(personalBests(solves).single)).toEqual([2]);
  });

  it("compares FMC move counts", () => {
    const solves = [fmc(30), fmc(28), fmc(28), fmc(25, { penalty: "dnf" }), fmc(27)];
    expect(marked(personalBests(solves).single)).toEqual([1, 4]);
  });

  it("ranks Multi-Blind by points, then time", () => {
    const solves = [
      mbld(3, 4, 1_800_000), // 2 points
      mbld(4, 4, 2_000_000), // 4 points: better
      mbld(5, 6, 1_500_000), // 4 points, faster: better
      mbld(1, 2, 60_000), // DNF
      mbld(5, 6, 1_600_000), // 4 points, slower
      mbld(7, 7, 3_000_000, { penalty: "dnf" }), // over the limit: DNF
      mbld(6, 6, 3_000_000), // 6 points: better
    ];
    expect(marked(personalBests(solves).single)).toEqual([1, 2, 6]);
    expect(marked(personalBests(solves).average)).toEqual([]);
  });

  it("handles no solves", () => {
    expect(personalBests([])).toEqual({ single: [], average: [] });
  });
});

describe("personalBests averages", () => {
  it("marks each rolling ao5 better than every one before it", () => {
    const solves = times(10_000, 11_000, 12_000, 13_000, 14_000, 9_000, 10_000, 15_000, 9_000);
    const rolling = rollingAverages(solves.map((s) => s.timeMs), { kind: "average", size: 5 });
    // ao5s: 12.00 (the first), 12.00 (a tie), 11.67, 12.33, 11.00
    expect(marked(personalBests(solves, rolling).average)).toEqual([6, 8]);
  });

  it("never marks a DNF average, and the first counting average is nothing to beat yet", () => {
    const rolling = [null, null, Infinity, 20, 21, 19];
    expect(marked(personalBests(times(1, 2, 3, 4, 5, 6), rolling).average)).toEqual([5]);
  });
});

describe("solveDeltas", () => {
  it("compares each time with the one before, as shown", () => {
    // 12.349 shows as 12.34 and 11.501 as 11.50: −0.84, not −0.848.
    const deltas = solveDeltas(times(12_349, 11_501, 12_811, 12_811));
    expect(deltas).toEqual([
      null,
      { amount: -840, unit: "ms", direction: "better" },
      { amount: 1310, unit: "ms", direction: "worse" },
      { amount: 0, unit: "ms", direction: "same" },
    ]);
    expect(solveDeltas(times(12_349, 12_340), 1)[1]?.amount).toBe(-9);
  });

  it("skips DNFs either side and counts a +2", () => {
    expect(solveDeltas(times(12_000, "dnf", 11_000))).toEqual([null, null, null]);
    expect(solveDeltas(times(10_000, "+2"))[1]).toEqual({ amount: 1000, unit: "ms", direction: "worse" });
  });

  it("uses moves for FMC and points for Multi-Blind", () => {
    expect(solveDeltas([fmc(30), fmc(27)])[1]).toEqual({ amount: -3, unit: "moves", direction: "better" });
    expect(solveDeltas([mbld(3, 4, 1), mbld(5, 5, 1), mbld(1, 3, 1), mbld(4, 4, 1)])).toEqual([
      null,
      { amount: 3, unit: "points", direction: "better" },
      null,
      null,
    ]);
    expect(solveDeltas([mbld(5, 5, 1), mbld(4, 4, 1)])[1]?.direction).toBe("worse");
  });

  it("handles no solves", () => {
    expect(solveDeltas([])).toEqual([]);
  });
});
