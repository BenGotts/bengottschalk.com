import { describe, expect, it } from "vitest";
import {
  acceptsSolves, branchesOf, createBranch, createMainSession, createNamedSession, deleteBranch, deletingKeepsSolves, discardBranch, extendGoal,
  isNamedSession, isTemporarySession, mergeBranch, namedSessionsOf, reachesGoal, sessionSolves, withSessionKind,
} from "./sessions";
import { sessionStats } from "./stats";
import type { Solve } from "./solve";

const solve = (id: string, sessionId: string, startedAt: number): Solve => ({
  id, eventId: "333", sessionId, timeMs: 10000, penalty: "none", scramble: "", comment: "",
  startedAt, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
  createdAt: startedAt, updatedAt: startedAt, deletedAt: null,
});

describe("branches", () => {
  const main = createMainSession("333", 0);
  const branch = createBranch(main, { id: "b1", name: "ao100 attempt", goal: 100, now: 1 });
  const solves = [solve("m1", main.id, 1), solve("b1-1", "b1", 2), solve("m2", main.id, 3), solve("b1-2", "b1", 4)];

  it("keeps branch solves out of main until merged", () => {
    expect(sessionSolves(main, [main, branch], solves).map((s) => s.id)).toEqual(["m1", "m2"]);
    expect(sessionSolves(branch, [main, branch], solves).map((s) => s.id)).toEqual(["b1-1", "b1-2"]);
  });

  it("merges branch solves into main in the order they were done", () => {
    const merged = mergeBranch(branch, 5);
    expect(merged.status).toBe("merged");
    expect(sessionSolves(main, [main, merged], solves).map((s) => s.id)).toEqual(["m1", "b1-1", "m2", "b1-2"]);
    expect(sessionSolves(merged, [main, merged], solves).map((s) => s.id)).toEqual(["b1-1", "b1-2"]);
  });

  it("leaves discarded branches out of main", () => {
    const discarded = discardBranch(branch, 5);
    expect(sessionSolves(main, [main, discarded], solves).map((s) => s.id)).toEqual(["m1", "m2"]);
  });

  it("refuses branches of branches and merging twice", () => {
    expect(() => createBranch(branch, { id: "b2", name: "x", goal: null, now: 2 })).toThrow();
    expect(() => mergeBranch(mergeBranch(branch, 5), 6)).toThrow();
    expect(() => mergeBranch(main, 5)).toThrow();
  });

  it("hides deleted solves", () => {
    const withDeleted = [...solves, { ...solve("m3", main.id, 6), deletedAt: 7 }];
    expect(sessionSolves(main, [main, branch], withDeleted).map((s) => s.id)).toEqual(["m1", "m2"]);
  });
});

describe("deleting branches", () => {
  const main = createMainSession("333", 0);
  const branch = createBranch(main, { id: "b1", name: "ao5", goal: 5, now: 1 });
  const solves = [solve("m1", main.id, 1), solve("b1-1", "b1", 2), solve("b1-2", "b1", 3), solve("m2", main.id, 4)];
  const values = (list: Solve[]) => list.map((s) => s.timeMs);

  it("marks the branch deleted, so the deletion syncs, and hides it from the list", () => {
    const deleted = deleteBranch(branch, 9);
    expect(deleted).toMatchObject({ deletedAt: 9, updatedAt: 9, status: "active" });
    expect(branchesOf(main, [main, deleted])).toEqual([]);
    expect(acceptsSolves(deleted)).toBe(false);
  });

  it("never deletes Main", () => {
    expect(() => deleteBranch(main, 9)).toThrow();
  });

  it("keeps a merged branch's solves in Main (and its stats) after the branch is deleted", () => {
    const deleted = deleteBranch(mergeBranch(branch, 5), 9);
    expect(deletingKeepsSolves(mergeBranch(branch, 5))).toBe(true);
    const inMain = sessionSolves(main, [main, deleted], solves);
    expect(inMain.map((s) => s.id)).toEqual(["m1", "b1-1", "b1-2", "m2"]);
    expect(sessionStats(values(inMain)).count).toBe(4);
    expect(branchesOf(main, [main, deleted])).toEqual([]);
  });

  it("deletes the solves of an active or discarded branch with it", () => {
    expect(deletingKeepsSolves(branch)).toBe(false);
    expect(deletingKeepsSolves(discardBranch(branch, 5))).toBe(false);
    // The app soft-deletes those solves; Main never showed them and still doesn't.
    const afterDelete = solves.map((s) => (s.sessionId === "b1" ? { ...s, deletedAt: 9 } : s));
    const deleted = deleteBranch(branch, 9);
    expect(sessionSolves(main, [main, deleted], afterDelete).map((s) => s.id)).toEqual(["m1", "m2"]);
    expect(sessionSolves(deleted, [main, deleted], afterDelete)).toEqual([]);
  });
});

describe("temporary sessions", () => {
  const main = createMainSession("333", 0);

  it("are named for what they are when no name is given", () => {
    expect(createBranch(main, { id: "t", name: "  ", goal: null, now: 1 }).name).toBe("Temporary session");
  });

  it("come up for ending exactly when the solve that reaches the goal is saved", () => {
    const temp = createBranch(main, { id: "t", name: "", goal: 5, now: 1 });
    expect([3, 4, 5, 6].map((n) => reachesGoal(temp, n))).toEqual([false, false, true, false]);
    expect(reachesGoal(createBranch(main, { id: "u", name: "", goal: null, now: 1 }), 5)).toBe(false);
    expect(reachesGoal(main, 5)).toBe(false);
    expect(reachesGoal(mergeBranch(temp, 2), 5)).toBe(false);
  });

  it("can keep going with a higher goal, which syncs", () => {
    const temp = createBranch(main, { id: "t", name: "", goal: 5, now: 1 });
    const extended = extendGoal(temp, 5, 9);
    expect(extended.goal).toBe(10);
    expect(extended.updatedAt).toBe(9);
    expect(reachesGoal(extended, 10)).toBe(true);
    expect(() => extendGoal(temp, 0, 9)).toThrow();
    expect(() => extendGoal(mergeBranch(temp, 2), 5, 9)).toThrow();
    expect(() => extendGoal(main, 5, 9)).toThrow();
  });
});

describe("named sessions", () => {
  const main = createMainSession("333", 0);
  const stone = createNamedSession(main, { id: "n1", name: " stone ", now: 50, createdAt: 10 });
  const temp = createBranch(main, { id: "t1", name: "ao5", goal: 5, now: 20 });
  const solves = [solve("m1", main.id, 1), solve("n1-1", "n1", 2), solve("t1-1", "t1", 3), solve("m2", main.id, 4)];

  it("start from Main with no goal, and can be dated back", () => {
    expect(stone).toMatchObject({ kind: "named", parentId: main.id, eventId: "333", name: "stone", goal: null, status: "active", createdAt: 10, updatedAt: 50 });
    expect(createNamedSession(main, { id: "n2", name: "", now: 5 })).toMatchObject({ name: "Named session", createdAt: 5 });
    expect(() => createNamedSession(stone, { id: "n3", name: "x", now: 5 })).toThrow();
    expect(isNamedSession(stone)).toBe(true);
    expect(isTemporarySession(stone)).toBe(false);
    expect(isTemporarySession(temp)).toBe(true);
    expect(isNamedSession(main)).toBe(false);
    expect(isTemporarySession(main)).toBe(false);
  });

  it("can't be merged, discarded or given a goal", () => {
    expect(() => mergeBranch(stone, 60)).toThrow();
    expect(() => discardBranch(stone, 60)).toThrow();
    expect(() => extendGoal(stone, 5, 60)).toThrow();
  });

  it("always take new solves, never reach a goal, and are deleted with their solves", () => {
    expect(acceptsSolves(stone)).toBe(true);
    expect(reachesGoal(stone, 5)).toBe(false);
    expect(deletingKeepsSolves(stone)).toBe(false);
    const deleted = deleteBranch(stone, 70);
    expect(acceptsSolves(deleted)).toBe(false);
    expect(namedSessionsOf(main, [main, deleted])).toEqual([]);
  });

  it("never count in Main, even marked merged by a device that didn't know about them", () => {
    expect(sessionSolves(main, [main, stone], solves).map((s) => s.id)).toEqual(["m1", "m2"]);
    const wronglyMerged = { ...stone, status: "merged" as const, mergedAt: 60 };
    expect(sessionSolves(main, [main, wronglyMerged, mergeBranch(temp, 60)], solves).map((s) => s.id)).toEqual(["m1", "t1-1", "m2"]);
    expect(sessionSolves(stone, [main, stone], solves).map((s) => s.id)).toEqual(["n1-1"]);
  });

  it("are listed apart from temporary sessions, by name", () => {
    const big = createNamedSession(main, { id: "n2", name: "Big", now: 60 });
    expect(branchesOf(main, [main, stone, temp, big]).map((s) => s.id)).toEqual(["t1"]);
    expect(namedSessionsOf(main, [main, stone, temp, big]).map((s) => s.name)).toEqual(["Big", "stone"]);
  });

  it("treats sessions saved before kinds existed as temporary", () => {
    const { kind: _kind, ...legacy } = temp;
    expect(withSessionKind(legacy).kind).toBe("temporary");
    expect(withSessionKind({ ...legacy, kind: null }).kind).toBe("temporary");
    expect(withSessionKind(stone).kind).toBe("named");
  });
});
