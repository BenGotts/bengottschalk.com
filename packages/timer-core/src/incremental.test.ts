// The carried-over stats and session views (updateStats, updateRolling,
// updateSessionSolves) must give exactly what working them out from scratch
// gives, whatever happens to the solves: these replay random sessions of
// saves, DNFs, +2s, deletes and penalty changes and compare after every step.

import { describe, expect, it } from "vitest";
import { countInMain, createMainSession, createNamedSession, createSet, endSet, sessionSolves, updateSessionSolves, type SessionView, type TimerSession } from "./sessions";
import { solveValue, type Penalty, type Solve } from "./solve";
import { DEFAULT_AVERAGES, isNewBest, rollingAverages, sessionStats, updateRolling, updateStats, type AverageSpec, type RollingState, type StatsState } from "./stats";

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

const SPECS: AverageSpec[] = [...DEFAULT_AVERAGES, { kind: "average", size: 3 }, { kind: "mean", size: 1 }, { kind: "average", size: 25 }, { kind: "mean", size: 10 }];

function makeSolve(id: number, sessionId: string, startedAt: number, timeMs: number, penalty: Penalty): Solve {
  return {
    id: `s${String(id).padStart(6, "0")}`, eventId: "333", sessionId, timeMs, penalty, scramble: "", comment: "",
    startedAt, endedAt: startedAt + timeMs, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
    createdAt: startedAt, updatedAt: startedAt, deletedAt: null,
  };
}

const randomPenalty = (next: () => number): Penalty => {
  const roll = next();
  return roll < 0.08 ? "dnf" : roll < 0.16 ? "+2" : "none";
};

/** Expect the carried-over stats to equal sessionStats (toEqual tells Infinity and NaN apart, and checks every average). */
function checkStats(state: StatsState, values: number[], specs: readonly AverageSpec[]) {
  expect(state.stats).toEqual(sessionStats(values, specs));
}

describe("updateStats and updateRolling", () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`match working them out from scratch over a random session (seed ${seed})`, () => {
      const next = random(seed);
      // A solve is its time and penalty; values come from them as on screen.
      let solves: { timeMs: number; penalty: Penalty }[] = [];
      const valuesOf = () => solves.map((s) => solveValue({ eventId: "333", fmc: null, multi: null, ...s }));
      let stats: StatsState | null = null;
      let rolling: RollingState | null = null;
      let mo3: RollingState | null = null;
      for (let step = 0; step < 700; step++) {
        const roll = next();
        if (roll < 0.8 || solves.length < 3) {
          // Mostly saves, sometimes a few at once (a sync bringing several).
          const count = next() < 0.9 ? 1 : 1 + Math.floor(next() * 5);
          for (let k = 0; k < count; k++) solves.push({ timeMs: 6000 + Math.floor(next() * 9000), penalty: randomPenalty(next) });
        } else if (roll < 0.88) {
          const at = Math.floor(next() * solves.length);
          solves = solves.toSpliced(at, 1);
        } else if (roll < 0.96) {
          // A penalty change: often on the latest solve, as the buttons under the time do.
          const at = next() < 0.5 ? solves.length - 1 : Math.floor(next() * solves.length);
          solves = solves.with(at, { ...solves[at], penalty: randomPenalty(next) });
        } else {
          // Nothing changed, but the values were worked out again (a new array).
        }
        const values = valuesOf();
        stats = updateStats(stats, values, SPECS);
        rolling = updateRolling(rolling, values, { kind: "average", size: 5 });
        mo3 = updateRolling(mo3, values, { kind: "mean", size: 3 });
        checkStats(stats, values, SPECS);
        expect(rolling.rolling).toEqual(rollingAverages(values, { kind: "average", size: 5 }));
        expect(mo3.rolling).toEqual(rollingAverages(values, { kind: "mean", size: 3 }));
        // The timer screen's "new best" check reads it from the stats.
        expect(stats.stats.count >= 2 && stats.stats.bestIndex === stats.stats.count - 1).toBe(isNewBest(values));
      }
    });
  }

  it("covers ao1000 across a long session of saves", () => {
    const next = random(42);
    const values: number[] = [];
    let stats: StatsState | null = null;
    for (let i = 0; i < 1300; i++) {
      values.push(next() < 0.05 ? Infinity : 5000 + Math.floor(next() * 10000));
      stats = updateStats(stats, values.slice(), DEFAULT_AVERAGES);
      if (i % 50 === 0 || i >= 995) checkStats(stats, values, DEFAULT_AVERAGES);
    }
  });

  it("handles every solve a DNF, then the first time", () => {
    const values = [Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];
    let stats = updateStats(null, values, SPECS);
    checkStats(stats, values, SPECS);
    expect(stats.stats.best).toBeNull();
    const more = [...values, 9000];
    stats = updateStats(stats, more, SPECS);
    checkStats(stats, more, SPECS);
    expect(stats.stats.bestIndex).toBe(6);
  });

  it("starts over when the averages asked for change", () => {
    const values = [9000, 8000, 7000, 10000, 11000, 12000];
    const first = updateStats(null, values, DEFAULT_AVERAGES);
    const specs = [...DEFAULT_AVERAGES, { kind: "average", size: 3 } as const];
    checkStats(updateStats(first, [...values, 6000], specs), [...values, 6000], specs);
  });

  it("carries over rather than starting over when solves are only added", () => {
    // Plant a marker in the carried state: only a carried-over update keeps it.
    const values = [9000, 8000, 7000, 10000, 11000];
    const stats = updateStats(null, values);
    const planted: StatsState = { ...stats, stats: { ...stats.stats, best: -1 } };
    expect(updateStats(planted, [...values, 9500]).stats.best).toBe(-1);
    expect(updateStats(planted, [...values.slice(1), 9500]).stats.best).toBe(7000);
  });

  it("returns the same state when nothing changed", () => {
    const values = [9000, 8000, 7000, 10000, 11000];
    const stats = updateStats(null, values);
    expect(updateStats(stats, values.slice())).toBe(stats);
    const rolling = updateRolling(null, values, { kind: "average", size: 5 });
    expect(updateRolling(rolling, values.slice(), { kind: "average", size: 5 })).toBe(rolling);
  });
});

describe("updateSessionSolves", () => {
  for (const seed of [11, 12, 13, 14]) {
    it(`matches sessionSolves over random saves, deletes and edits (seed ${seed})`, () => {
      const next = random(seed);
      const main = createMainSession("333", 0);
      // A temporary session from before sets, which joins Main partway (the view has to be worked out again).
      let branch: TimerSession = { ...createSet(main, { id: "b1", name: "ao12", goal: 12, now: 0 }), status: "active" };
      let sessions: TimerSession[] = [main, branch];
      let solves: Solve[] = [];
      let clock = 1000;
      let id = 0;
      const views: Record<string, SessionView | null> = { main: null, branch: null };
      for (let step = 0; step < 500; step++) {
        const roll = next();
        if (roll < 0.75 || solves.length === 0) {
          // A save, now and then started before the latest (a typed-in solve, or one synced from another device).
          clock += 1000 + Math.floor(next() * 30_000);
          const startedAt = next() < 0.05 ? clock - Math.floor(next() * 500_000) : clock;
          solves = [...solves, makeSolve(id++, next() < 0.7 ? main.id : branch.id, startedAt, 8000, randomPenalty(next))];
        } else if (roll < 0.85) {
          const at = Math.floor(next() * solves.length);
          solves = solves.with(at, { ...solves[at], deletedAt: clock });
        } else if (roll < 0.95) {
          const at = Math.floor(next() * solves.length);
          solves = solves.with(at, { ...solves[at], penalty: randomPenalty(next), updatedAt: clock });
        } else if (branch.status === "active") {
          branch = countInMain(branch, clock, { running: true });
          sessions = [main, branch];
        } else if (branch.mergedAt === null) {
          branch = endSet(branch, clock);
          sessions = [main, branch];
        }
        for (const [name, session] of [["main", main], ["branch", branch]] as const) {
          const view = updateSessionSolves(views[name], session, sessions, solves);
          views[name] = view;
          expect(view.view).toEqual(sessionSolves(session, sessions, solves));
        }
      }
    });
  }

  it("keeps the same view when the new solve isn't in it", () => {
    const main = createMainSession("333", 0);
    const branch = createNamedSession(main, { id: "b1", name: "", now: 0 });
    const sessions = [main, branch];
    const solves = [makeSolve(1, main.id, 1, 8000, "none")];
    const view = updateSessionSolves(null, main, sessions, solves);
    const after = updateSessionSolves(view, main, sessions, [...solves, makeSolve(2, branch.id, 2, 8000, "none")]);
    expect(after.view).toBe(view.view);
  });
});
