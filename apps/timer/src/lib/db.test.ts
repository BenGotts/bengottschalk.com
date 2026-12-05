// oxlint-disable-next-line import/no-unassigned-import -- installs IndexedDB for Dexie in Node
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { addSolve, db, setSolveCase } from "./db";

const newSolve = () =>
  addSolve({ eventId: "333", sessionId: "main-333", timeMs: 9000, penalty: "none", scramble: "R U R'", startedAt: 1, endedAt: 9001, memoMs: null, fmc: null, multi: null, entry: "timer", timing: "keyboard" });

describe("setSolveCase", () => {
  beforeEach(async () => {
    await db.solves.clear();
  });

  it("keeps every pick when they're made faster than they save", async () => {
    const solve = await newSolve();
    // Not awaited in between, as when an OLL and then its COLL are typed quickly.
    await Promise.all([
      setSolveCase(solve.id, { set: "oll" }, "26"),
      setSolveCase(solve.id, { set: "coll" }, "AS2"),
      setSolveCase(solve.id, { set: "pll" }, "Ua"),
    ]);
    const saved = await db.solves.get(solve.id);
    expect(saved?.cases?.map((entry) => `${entry.set}/${entry.case}`).toSorted()).toEqual(["coll/AS2", "oll/26", "pll/Ua"]);
    expect(saved?.pendingSync).toBe(1);
  });

  it("says which case it cleared", async () => {
    const solve = await newSolve();
    await setSolveCase(solve.id, { set: "oll" }, "26");
    await setSolveCase(solve.id, { set: "coll" }, "AS2");
    const cleared = await setSolveCase(solve.id, { set: "oll" }, "33");
    expect(cleared).toMatchObject({ set: "coll", case: "AS2" });
    expect((await db.solves.get(solve.id))?.cases?.map((entry) => entry.set)).toEqual(["oll"]);
  });

  it("saves the cross as its face, with x-cross when it was one", async () => {
    const solve = await newSolve();
    await setSolveCase(solve.id, { set: "cross" }, "D", { xcross: true });
    expect((await db.solves.get(solve.id))?.cases).toEqual([{ set: "cross", case: "D", source: "manual", xcross: true }]);
    await setSolveCase(solve.id, { set: "cross" }, "F");
    expect((await db.solves.get(solve.id))?.cases).toEqual([{ set: "cross", case: "F", source: "manual" }]);
  });
});
