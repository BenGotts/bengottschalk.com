import { describe, expect, it } from "vitest";
import {
  attemptCount, averageKind, beatsCutoff, compareWithPractice, defaultFormat, roundFormats, roundPresets, roundProgress, roundResult, roundTitle,
  simRounds, weekOf, withTimeLimit, type AttemptInput, type SimAttempt, type SimRoundConfig,
} from "./competitionSim";

const t = (ms: number, penalty: AttemptInput["penalty"] = "none", eventId = "333"): AttemptInput => ({ eventId, timeMs: ms, penalty, fmc: null, multi: null });
const dnf = (ms = 9000) => t(ms, "dnf");
const round = (over: Partial<SimRoundConfig> = {}): SimRoundConfig => ({ eventId: "333", roundTypeId: "1", format: "a", cutoff: null, timeLimit: null, ...over });

describe("formats", () => {
  it("uses each event's WCA format first", () => {
    expect(defaultFormat("333")).toBe("a");
    expect(defaultFormat("sq1")).toBe("a");
    expect(defaultFormat("666")).toBe("m");
    expect(defaultFormat("333fm")).toBe("m");
    expect(defaultFormat("333bf")).toBe("3");
    expect(roundFormats("333mbf")).toEqual(["1", "2", "3"]);
    expect(attemptCount("a")).toBe(5);
    expect(attemptCount("2")).toBe(2);
  });
  it("gives best-of-3 blindfolded rounds a mean, other best-ofs none", () => {
    expect(averageKind({ eventId: "333bf", format: "3" })).toBe("mean");
    expect(averageKind({ eventId: "333", format: "3" })).toBeNull();
    expect(averageKind({ eventId: "333mbf", format: "3" })).toBeNull();
    expect(averageKind({ eventId: "333", format: "a" })).toBe("average");
  });
  it("names rounds", () => {
    expect(roundTitle({ eventId: "sq1", roundTypeId: "f", format: "a" })).toBe("Square-1 Final · Average of 5");
  });
});

describe("an average of 5", () => {
  it("drops the best and worst", () => {
    const result = roundResult(round(), [t(7500), t(8200), t(6900), t(7700, "+2"), t(8000)]);
    expect(result.ended).toBe("complete");
    expect(result.best).toBe(6900);
    expect(result.bestIndex).toBe(2);
    expect(result.average).toBeCloseTo((7500 + 8200 + 8000) / 3);
    expect(result.attempts.map((a) => a.dropped)).toEqual([null, null, "best", "worst", null]);
  });
  it("is a DNF with two DNFs", () => {
    expect(roundResult(round(), [t(7500), dnf(), t(6900), dnf(), t(8000)]).average).toBe(Infinity);
  });
  it("has no average until every attempt is done", () => {
    const result = roundResult(round(), [t(7500), t(8200)]);
    expect(result.average).toBeNull();
    expect(result.ended).toBeNull();
    expect(roundProgress(round(), [t(7500), t(8200)]).next).toBe(3);
  });
});

describe("cutoffs", () => {
  const cut = round({ cutoff: { attempts: 2, value: 8000 } });
  it("ends the round after the cutoff attempts when neither beats it", () => {
    const progress = roundProgress(cut, [t(8100), t(8000)]);
    expect(progress).toMatchObject({ next: null, ended: "cutoff", cutoffMade: false });
    const result = roundResult(cut, [t(8100), t(8000)]);
    expect(result.average).toBeNull();
    expect(result.best).toBe(8000);
    expect(result.attempts.map((a) => a.missing)).toEqual([null, null, "skipped", "skipped", "skipped"]);
  });
  it("goes on once one attempt beats it", () => {
    expect(roundProgress(cut, [t(8100), t(7999)])).toMatchObject({ next: 3, ended: null, cutoffMade: true });
    expect(roundProgress(cut, [t(8100)])).toMatchObject({ next: 2, cutoffMade: null });
  });
  it("counts the +2", () => {
    expect(beatsCutoff(cut, t(6500, "+2"))).toBe(false);
  });
  it("uses points for Multi-Blind", () => {
    const mbld = round({ eventId: "333mbf", format: "2", cutoff: { attempts: 1, value: 2 }, cubes: 5 });
    const attempt = (solved: number) => ({ ...t(1_800_000, "none", "333mbf"), multi: { solved, attempted: 5 } });
    expect(beatsCutoff(mbld, attempt(4))).toBe(true); // 3 points
    expect(beatsCutoff(mbld, attempt(3))).toBe(false); // 1 point
  });
});

describe("time limits", () => {
  it("makes an attempt at the per-attempt limit a DNF", () => {
    const limited = round({ timeLimit: { ms: 10_000, cumulative: false } });
    expect(withTimeLimit(limited, [], t(9_999)).penalty).toBe("none");
    expect(withTimeLimit(limited, [], t(8_500, "+2")).penalty).toBe("dnf");
  });
  it("ends the round when a cumulative limit runs out, the rest DNS", () => {
    const bld = round({ eventId: "333bf", format: "3", timeLimit: { ms: 300_000, cumulative: true } });
    const first = { ...t(110_000, "none", "333bf") };
    const second = withTimeLimit(bld, [first], { ...t(200_000, "none", "333bf") });
    expect(second.penalty).toBe("dnf");
    expect(roundProgress(bld, [first, second])).toMatchObject({ ended: "time-limit", timeLeftMs: 0, next: null });
    const result = roundResult(bld, [first, second]);
    expect(result.attempts[2].missing).toBe("dns");
    expect(result.average).toBe(Infinity);
    expect(result.best).toBe(110_000);
  });
  it("keeps Multi-Blind's own limit", () => {
    const mbld = round({ eventId: "333mbf", format: "1", cubes: 2 });
    expect(withTimeLimit(mbld, [], { ...t(1_200_000, "none", "333mbf"), multi: { solved: 2, attempted: 2 } }).penalty).toBe("dnf");
  });
  it("leaves FMC alone", () => {
    const fmc = round({ eventId: "333fm", format: "m", timeLimit: { ms: 1000, cumulative: false } });
    const attempt = { ...t(3_000_000, "none", "333fm"), fmc: { solution: "R", moves: 28 } };
    expect(withTimeLimit(fmc, [], attempt).penalty).toBe("none");
  });
});

describe("FMC and Multi-Blind results", () => {
  it("means move counts", () => {
    const fmc = round({ eventId: "333fm", format: "m" });
    const moves = (n: number) => ({ ...t(0, "none", "333fm"), fmc: { solution: "", moves: n } });
    expect(roundResult(fmc, [moves(28), moves(31), moves(27)]).average).toBeCloseTo(86 / 3);
  });
  it("ranks Multi-Blind by points first", () => {
    const mbld = round({ eventId: "333mbf", format: "2", cubes: 8 });
    const a = { ...t(3_000_000, "none", "333mbf"), multi: { solved: 6, attempted: 8 } }; // 4 points
    const b = { ...t(3_500_000, "none", "333mbf"), multi: { solved: 7, attempted: 8 } }; // 6 points
    expect(roundResult(mbld, [a, b]).bestIndex).toBe(1);
  });
});

describe("presets", () => {
  it("has a cutoff where competitions usually set one", () => {
    expect(roundPresets("sq1")[0].config.cutoff).toEqual({ attempts: 2, value: 60_000 });
    expect(roundPresets("333")[0].config.cutoff).toBeNull();
    expect(roundPresets("333bf")[0].config.timeLimit).toEqual({ ms: 600_000, cumulative: true });
    expect(roundPresets("666")[0].config.cutoff?.attempts).toBe(1);
  });
});

describe("history", () => {
  const config = round();
  const sim = (roundId: string, attempt: number): SimAttempt => ({ roundId, attempt, round: config });
  const solve = (ms: number, startedAt: number, s: SimAttempt | null = null) => ({ ...t(ms), startedAt, sim: s, deletedAt: null });

  it("groups simulated solves into rounds, by attempt", () => {
    const solves = [solve(8000, 30, sim("r2", 1)), solve(7000, 12, sim("r1", 2)), solve(7500, 10, sim("r1", 1)), solve(9000, 5)];
    const rounds = simRounds(solves);
    expect(rounds.map((r) => r.roundId)).toEqual(["r1", "r2"]);
    expect(rounds[0].solves.map((s) => s.timeMs)).toEqual([7500, 7000]);
    expect(rounds[0].startedAt).toBe(10);
  });

  it("compares each period's round averages with practice averages", () => {
    const day = 86_400_000;
    const simSolves = [7000, 7200, 7400, 7600, 7800].map((ms, i) => solve(ms, 2 * day + i, sim("r1", i + 1)));
    const practice = [6000, 6200, 6400, 6600, 6800, 7000].map((ms, i) => solve(ms, day + i));
    const periodOf = (ms: number) => String(Math.floor(ms / (7 * day)));
    const [week] = compareWithPractice(simRounds(simSolves), practice, periodOf, "average");
    expect(week).toMatchObject({ period: "0", rounds: 1, simDnfs: 0, practiceCount: 2 });
    expect(week.simMean).toBeCloseTo(7400);
    expect(week.practiceMean).toBeCloseTo((6400 + 6600) / 2);
  });

  it("starts weeks on Monday", () => {
    expect(weekOf(new Date(2026, 10, 26, 18).getTime())).toBe("2026-11-23"); // a Thursday
    expect(weekOf(new Date(2026, 10, 23, 1).getTime())).toBe("2026-11-23");
    expect(weekOf(new Date(2026, 10, 22, 23).getTime())).toBe("2026-11-16"); // a Sunday
  });
});
