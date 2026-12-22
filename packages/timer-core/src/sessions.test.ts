import { describe, expect, it } from "vitest";
import {
  acceptsSolves, countInMain, createMainSession, createNamedSession, createSet, deleteSession, endSet, extendGoal, isNamedSession, isOldTemporary, isRunning, isSet,
  keepSeparate, namedSessions, runningSet, sessionKind, sessionOfSolve, sessionSolves, type TimerSession,
} from "./sessions";
import type { Solve } from "./solve";

const solve = (id: string, sessionId: string, startedAt: number, changes: Partial<Solve> = {}): Solve => ({
  id, eventId: "333", sessionId, timeMs: 10000, penalty: "none", scramble: "", comment: "",
  startedAt, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
  createdAt: startedAt, updatedAt: startedAt, deletedAt: null, ...changes,
});
const ids = (solves: Solve[]) => solves.map((s) => s.id);

const main = createMainSession("333", 0);
const slow = createNamedSession(main, { id: "slow", name: " Slow solving ", now: 1 });
/** Records as the version with temporary sessions saved them. */
const old = (id: string, changes: Partial<TimerSession>): TimerSession => ({
  id, eventId: "333", parentId: main.id, name: id, goal: 100, status: "active", createdAt: 1, updatedAt: 1, mergedAt: null, deletedAt: null, ...changes,
});

describe("sets", () => {
  const set = createSet(main, { id: "s1", name: "Ao5", goal: 5, now: 2 });
  const solves = [solve("m1", main.id, 1), solve("s1-1", "s1", 2), solve("s1-2", "s1", 3), solve("m2", main.id, 4)];

  it("count in their session from the first solve, in the order they were done", () => {
    expect(ids(sessionSolves(main, [main, set], solves))).toEqual(["m1", "s1-1", "s1-2", "m2"]);
    expect(ids(sessionSolves(set, [main, set], solves))).toEqual(["s1-1", "s1-2"]);
    const ended = endSet(set, 9);
    expect(ids(sessionSolves(main, [main, ended], solves))).toEqual(["m1", "s1-1", "s1-2", "m2"]);
  });

  it("work inside a named session, without counting in Main", () => {
    const inside = createSet(slow, { id: "s2", name: "", goal: null, now: 3 });
    const all = [main, slow, inside];
    const list = [solve("m1", main.id, 1), solve("a", "slow", 2), solve("b", "s2", 3)];
    expect(ids(sessionSolves(slow, all, list))).toEqual(["a", "b"]);
    expect(ids(sessionSolves(main, all, list))).toEqual(["m1"]);
    expect(sessionOfSolve(list[2], all)?.id).toBe("slow");
    expect(sessionOfSolve(list[1], all)?.id).toBe("slow");
    expect(inside.goal).toBeNull();
  });

  it("run until they end, then take no more solves", () => {
    expect(isRunning(set)).toBe(true);
    expect(acceptsSolves(set)).toBe(true);
    const ended = endSet(set, 9);
    expect(isRunning(ended)).toBe(false);
    expect(acceptsSolves(ended)).toBe(false);
    expect(ended).toMatchObject({ mergedAt: 9, updatedAt: 9 });
    expect(() => endSet(ended, 10)).toThrow();
    expect(() => createSet(set, { id: "x", name: "", goal: 5, now: 3 })).toThrow();
  });

  it("find the one under way in a session, the latest if there are two", () => {
    const later = createSet(main, { id: "s3", name: "", goal: null, now: 5 });
    expect(runningSet(main, [main, slow, set, later])?.id).toBe("s3");
    expect(runningSet(main, [main, set, endSet(later, 6)])?.id).toBe("s1");
    expect(runningSet(slow, [main, slow, set, later])).toBeNull();
    expect(runningSet(main, [main, deleteSession(set, 6)])).toBeNull();
  });

  it("can be made longer while they're under way", () => {
    expect(extendGoal(set, 5, 9)).toMatchObject({ goal: 10, updatedAt: 9 });
    expect(() => extendGoal(set, 0, 9)).toThrow();
    expect(() => extendGoal(endSet(set, 8), 5, 9)).toThrow();
    expect(() => extendGoal(createSet(main, { id: "n", name: "", goal: null, now: 1 }), 5, 9)).toThrow();
  });

  it("keep their solves in the session when only the set is deleted", () => {
    const deleted = deleteSession(endSet(set, 8), 9);
    expect(ids(sessionSolves(main, [main, deleted], solves))).toEqual(["m1", "s1-1", "s1-2", "m2"]);
  });

  it("hide deleted solves", () => {
    expect(ids(sessionSolves(main, [main, set], [...solves, solve("gone", "s1", 5, { deletedAt: 6 })]))).not.toContain("gone");
  });
});

describe("named sessions", () => {
  it("stay out of Main and always take solves", () => {
    expect(slow.name).toBe("Slow solving");
    expect(isNamedSession(slow)).toBe(true);
    expect(isOldTemporary(slow)).toBe(false);
    expect(acceptsSolves(slow)).toBe(true);
    expect(ids(sessionSolves(main, [main, slow], [solve("a", "slow", 1)]))).toEqual([]);
  });

  it("are listed newest first, without sets or deleted ones", () => {
    const roux = createNamedSession(main, { id: "roux", name: "Roux", now: 5 });
    const gone = deleteSession(createNamedSession(main, { id: "gone", name: "Gone", now: 6 }), 7);
    const set = createSet(main, { id: "s1", name: "", goal: 5, now: 8 });
    expect(namedSessions(main, [main, slow, roux, gone, set]).map((s) => s.id)).toEqual(["roux", "slow"]);
  });

  it("belong to Main, which can't be deleted", () => {
    expect(() => createNamedSession(slow, { id: "x", name: "x", now: 1 })).toThrow();
    expect(() => deleteSession(main, 9)).toThrow();
  });
});

describe("records from before sets", () => {
  const merged = old("merged", { status: "merged", mergedAt: 5 });
  const discarded = old("discarded", { status: "discarded" });
  const active = old("active", {});

  it("read merged sessions as ended sets and discarded ones as named sessions", () => {
    expect([main, merged, discarded, active].map(sessionKind)).toEqual(["main", "set", "session", "session"]);
    expect(isSet(merged)).toBe(true);
    expect(isRunning(merged)).toBe(false);
    expect(acceptsSolves(discarded)).toBe(true);
    expect([merged, discarded, active].map(isOldTemporary)).toEqual([false, false, true]);
  });

  it("turn a temporary session into a set in Main, or keep it apart", () => {
    const list = [solve("a", "active", 1)];
    expect(ids(sessionSolves(main, [main, active], list))).toEqual([]);
    const counted = countInMain(active, 9);
    expect(ids(sessionSolves(main, [main, counted], list))).toEqual(["a"]);
    expect(isRunning(counted)).toBe(false);
    expect(isRunning(countInMain(active, 9, { running: true }))).toBe(true);
    const kept = keepSeparate(active, 9);
    expect(ids(sessionSolves(main, [main, kept], list))).toEqual([]);
    expect(isOldTemporary(kept)).toBe(false);
    expect(() => countInMain(kept, 10)).toThrow();
    expect(() => keepSeparate(counted, 10)).toThrow();
  });
});
