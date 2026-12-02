import { describe, expect, it } from "vitest";
import { eventBests, pbSessionIds, personalBests, PB_AVERAGES } from "./pbs";
import { createBranch, createMainSession, discardBranch, mergeBranch, type TimerSession } from "./sessions";
import { solveValue, type Penalty, type Solve } from "./solve";
import { averageOf } from "./stats";

/** A small seeded random number generator (mulberry32), so failures repeat. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextId = 0;
function makeSolve(sessionId: string, startedAt: number, timeMs: number, penalty: Penalty = "none", extra: Partial<Solve> = {}): Solve {
  nextId++;
  return {
    id: `s${String(nextId).padStart(7, "0")}`, eventId: "333", sessionId, timeMs, penalty, scramble: "", comment: "",
    startedAt, endedAt: startedAt + timeMs, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
    createdAt: startedAt, updatedAt: startedAt, deletedAt: null, ...extra,
  };
}

/** The best of every window, the slow way. */
function bruteBest(values: number[], kind: "mean" | "average", size: number): number | null {
  let best: number | null = null;
  for (let end = size - 1; end < values.length; end++) {
    const value = averageOf(values.slice(end - size + 1, end + 1), kind);
    if (value !== null && Number.isFinite(value) && (best === null || value < best)) best = value;
  }
  return best;
}

describe("personalBests", () => {
  const main = createMainSession("333", 0);
  const branch = (id: string) => createBranch(main, { id, name: id, goal: null, now: 0 });

  it("counts Main and its merged temporary sessions, and nothing else", () => {
    const merged = mergeBranch(branch("merged"), 10);
    const active = branch("active");
    const discarded = discardBranch(branch("discarded"), 10);
    // A session with no parent that isn't the event's Main (like a future named session) never counts.
    const stray: TimerSession = { ...main, id: "stone-cube", name: "Stone cube" };
    const sessions = [main, merged, active, discarded, stray];
    const solves = [
      makeSolve(main.id, 1, 9000),
      makeSolve(merged.id, 2, 8000),
      makeSolve(active.id, 3, 5000),
      makeSolve(discarded.id, 4, 5000),
      makeSolve(stray.id, 5, 5000),
      makeSolve(main.id, 6, 4000, "none", { deletedAt: 7 }),
      makeSolve(main.id, 8, 10000),
    ];
    const [bests] = personalBests(sessions, solves);
    expect(bests.eventId).toBe("333");
    expect(bests.solves.map((s) => s.timeMs)).toEqual([9000, 8000, 10000]);
    expect(bests.single).toMatchObject({ value: 8000, end: 1 });
    expect(bests.averages.find((a) => a.label === "mo3")?.best).toMatchObject({ value: 9000, end: 2 });
    expect(pbSessionIds(sessions).toSorted()).toEqual([main.id, merged.id].toSorted());
  });

  it("lists only events with Main solves, in WCA order", () => {
    const sessions = ["444", "222", "333", "skewb"].map((id) => createMainSession(id, 0));
    const solves = [
      makeSolve("main-444", 1, 40000, "none", { eventId: "444" }),
      makeSolve("main-222", 1, 3000, "none", { eventId: "222" }),
      makeSolve("main-333", 1, 9000),
    ];
    expect(personalBests(sessions, solves).map((b) => b.eventId)).toEqual(["333", "222", "444"]);
  });

  it("counts competition attempts in Main, as Main's stats do", () => {
    const solves = [makeSolve(main.id, 1, 9000), makeSolve(main.id, 2, 7000, "none", { source: "competition", timing: "competition" })];
    const [bests] = personalBests([main], solves);
    expect(bests.single?.solve.source).toBe("competition");
  });
});

describe("eventBests", () => {
  it("matches the best of every window worked out the slow way", () => {
    const next = random(7);
    const solves = Array.from({ length: 1500 }, (_, i) => {
      const roll = next();
      return makeSolve("main-333", i, 7000 + Math.floor(next() * 6000), roll < 0.06 ? "dnf" : roll < 0.1 ? "+2" : "none");
    });
    const values = solves.map(solveValue);
    const bests = eventBests("333", solves);
    expect(bests.single?.value).toBe(Math.min(...values));
    for (const average of bests.averages) {
      expect(average.best?.value ?? null).toBe(bruteBest(values, average.spec.kind, average.spec.size));
      if (average.best) {
        const { end } = average.best;
        expect(averageOf(values.slice(end - average.spec.size + 1, end + 1), average.spec.kind)).toBe(average.best.value);
        expect(average.best.solve).toBe(solves[end]);
      }
    }
  });

  it("keeps the earliest of equal bests (when it was set)", () => {
    const solves = [10, 8, 9, 8, 12].map((t, i) => makeSolve("main-333", i, t * 1000));
    expect(eventBests("333", solves).single).toMatchObject({ value: 8000, end: 1 });
  });

  it("has no best from DNFs alone, and none before there are enough solves", () => {
    const solves = [makeSolve("main-333", 1, 9000, "dnf"), makeSolve("main-333", 2, 9000, "dnf"), makeSolve("main-333", 3, 9000)];
    const bests = eventBests("333", solves);
    expect(bests.single?.value).toBe(9000);
    expect(bests.averages.find((a) => a.label === "mo3")?.best).toBeNull();
    expect(bests.averages.find((a) => a.label === "ao5")?.best).toBeNull();
    expect(eventBests("333", solves.slice(0, 2)).single).toBeNull();
  });

  it("works FMC out in moves", () => {
    const fmc = (moves: number, i: number) => makeSolve("main-333fm", i, 0, "none", { eventId: "333fm", fmc: { solution: "", moves } });
    const bests = eventBests("333fm", [30, 28, 33, 26].map(fmc));
    expect(bests.single?.value).toBe(26);
    expect(bests.averages.find((a) => a.label === "mo3")?.best?.value).toBeCloseTo(29);
  });

  it("gives Multi-Blind its best result by points, and no averages", () => {
    const mbld = (solved: number, attempted: number, timeMs: number, i: number) =>
      makeSolve("main-333mbf", i, timeMs, "none", { eventId: "333mbf", multi: { solved, attempted } });
    const bests = eventBests("333mbf", [mbld(5, 6, 3_000_000, 1), mbld(7, 8, 3_500_000, 2), mbld(1, 4, 600_000, 3)]);
    expect(bests.single).toMatchObject({ value: 6, end: 1 });
    expect(bests.averages).toEqual([]);
  });

  it("stays fast with 70,000 solves in one Main", () => {
    const next = random(70);
    const main = createMainSession("333", 0);
    const solves = Array.from({ length: 70_000 }, (_, i) => makeSolve(main.id, i * 30_000, 6000 + Math.floor(next() * 8000), next() < 0.03 ? "dnf" : "none"));
    const started = performance.now();
    const [bests] = personalBests([main], solves);
    const elapsed = performance.now() - started;
    console.info(`PBs over 70,000 solves (${PB_AVERAGES.length} averages up to ao1000): ${elapsed.toFixed(0)} ms`);
    expect(bests.averages.map((a) => a.label)).toEqual(["mo3", "ao5", "ao12", "ao50", "ao100", "ao1000"]);
    expect(bests.averages.every((a) => a.best !== null)).toBe(true);
    // Generous for slow machines: it takes a fraction of this.
    expect(elapsed).toBeLessThan(5000);
  });
});
