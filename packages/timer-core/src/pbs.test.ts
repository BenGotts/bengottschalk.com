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
  it("marks each solve at least as good as everything before it (a tie counts), but not the first", () => {
    const { single } = personalBests(times(12_000, 13_000, 11_000, 11_000, 10_500, 14_000, 10_000));
    expect(marked(single)).toEqual([2, 3, 4, 6]);
  });

  it("ties the first result, and a tie after a better one isn't a PB", () => {
    expect(marked(personalBests(times(12_000, 12_000)).single)).toEqual([1]);
    expect(marked(personalBests(times(12_000, 11_000, 12_000)).single)).toEqual([1]);
  });

  it("compares times as shown: both reading 12.34 is a tie, at thousandths it isn't", () => {
    expect(marked(personalBests(times(12_341, 12_349)).single)).toEqual([1]);
    expect(marked(personalBests(times(12_341, 12_349), [], 1).single)).toEqual([]);
    expect(marked(personalBests(times(12_349, 12_341), [], 1).single)).toEqual([1]);
    // From ten minutes, whole seconds: 10:00.40 and 10:00.10 both show 10:00.
    expect(marked(personalBests(times(600_400, 600_100)).single)).toEqual([1]);
    expect(marked(personalBests(times(600_100, 600_400)).single)).toEqual([1]);
  });

  it("skips DNFs, and a first success after DNFs is nothing to beat yet", () => {
    const { single } = personalBests(times("dnf", 12_000, "dnf", 11_000));
    expect(marked(single)).toEqual([3]);
  });

  it("counts the +2", () => {
    // 9.00+2 is 11.00: not better than 10.50, but ties 11.00.
    expect(marked(personalBests(times(10_500, "+2")).single)).toEqual([]);
    expect(marked(personalBests(times(11_500, "+2")).single)).toEqual([1]);
    expect(marked(personalBests(times(11_000, "+2")).single)).toEqual([1]);
  });

  it("counts competition attempts like any solve", () => {
    const solves = [solve("333", 10_000, { source: "competition" }), solve("333", 10_500), solve("333", 9_900)];
    expect(marked(personalBests(solves).single)).toEqual([2]);
  });

  it("compares FMC move counts", () => {
    const solves = [fmc(30), fmc(28), fmc(28), fmc(25, { penalty: "dnf" }), fmc(27), fmc(29)];
    expect(marked(personalBests(solves).single)).toEqual([1, 2, 4]);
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
      mbld(6, 6, 3_000_004), // the same points, missed and shown time: a tie
      mbld(7, 8, 3_000_000), // 6 points, the same time, one more missed: worse
    ];
    expect(marked(personalBests(solves).single)).toEqual([1, 2, 6, 7]);
    expect(marked(personalBests(solves).average)).toEqual([]);
  });

  it("handles no solves", () => {
    expect(personalBests([])).toEqual({ single: [], average: [] });
  });
});

describe("personalBests averages", () => {
  it("marks each rolling ao5 at least as good as every one before it", () => {
    const solves = times(10_000, 11_000, 12_000, 13_000, 14_000, 9_000, 10_000, 15_000, 9_000);
    const rolling = rollingAverages(solves.map((s) => s.timeMs), { kind: "average", size: 5 });
    // ao5s: 12.00 (the first), 12.00 (a tie), 11.67, 12.33, 11.00
    expect(marked(personalBests(solves, rolling).average)).toEqual([5, 6, 8]);
  });

  it("compares averages rounded as shown", () => {
    // 20.004 and 19.996 both show as 20.00.
    expect(marked(personalBests(times(1, 2, 3, 4), [null, null, 20.004 * 1000, 19.996 * 1000]).average)).toEqual([3]);
    expect(marked(personalBests(times(1, 2, 3, 4), [null, null, 20_004, 20_006]).average)).toEqual([]);
    expect(marked(personalBests(times(1, 2, 3, 4), [null, null, 20_004, 20_006], 1).average)).toEqual([]);
  });

  it("compares FMC means exactly", () => {
    const solves = [fmc(30), fmc(28), fmc(29), fmc(28), fmc(30), fmc(29)];
    const rolling = rollingAverages(solves.map((s) => s.fmc!.moves), { kind: "mean", size: 3 });
    // mo3s: 29 (the first), 28.33, 29, 29: only 28.33 is a PB (the later 29s tie the first, not the best).
    expect(marked(personalBests(solves, rolling).average)).toEqual([3]);
  });

  it("never marks a DNF average, and the first counting average is nothing to beat yet", () => {
    const rolling = [null, null, Infinity, 20_000, 21_000, 19_000, 19_000, Infinity];
    expect(marked(personalBests(times(1, 2, 3, 4, 5, 6, 7, 8), rolling).average)).toEqual([5, 6]);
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
