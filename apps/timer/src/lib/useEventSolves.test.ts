import { describe, expect, it } from "vitest";
import { RangeSet, type IntervalTree } from "dexie";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { changedSolveIds, holdSolves, patchSolves } from "./useEventSolves";
import { updateFiltered, updateMapped } from "./carry";

const PART = "idb://cube-timer/solves/";

const solve = (id: string, extra: Partial<Solve> = {}): Solve => ({
  id, eventId: "333", sessionId: "main-333", timeMs: 10000, penalty: "none", scramble: "", comment: "",
  startedAt: 1, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
  createdAt: 1, updatedAt: 1, deletedAt: null, ...extra,
});

describe("changedSolveIds", () => {
  it("lists the solves a write touched", () => {
    expect(changedSolveIds({ [PART]: new RangeSet().addKeys(["b", "a", "c"]) })?.toSorted()).toEqual(["a", "b", "c"]);
  });
  it("reads a change from another tab, which arrives as a plain object", () => {
    // What structured cloning leaves of a RangeSet: its tree, without the class.
    const tree = new RangeSet().addKeys(["x", "y"]);
    const plain: IntervalTree = structuredClone(tree);
    expect(Object.getPrototypeOf(plain)).toBe(Object.prototype);
    expect(changedSolveIds({ [PART]: plain })?.toSorted()).toEqual(["x", "y"]);
  });
  it("asks for everything again after a clear or a big write", () => {
    expect(changedSolveIds({ [PART]: new RangeSet(-Infinity, [[]]) })).toBeNull();
    expect(changedSolveIds({ all: new RangeSet(-Infinity, [[]]) })).toBeNull();
    expect(changedSolveIds({ [PART]: new RangeSet().addKeys(Array.from({ length: 600 }, (_, i) => `k${i}`)) })).toBeNull();
  });
  it("ignores changes to other tables", () => {
    expect(changedSolveIds({ "idb://cube-timer/sessions/": new RangeSet().addKey("main-333") })).toBeUndefined();
    expect(changedSolveIds({ [PART]: new RangeSet() })).toBeUndefined();
  });
});

describe("patchSolves", () => {
  const a = solve("a");
  const b = solve("b");
  const list = [a, b];

  it("adds a new solve to the end, keeping the others as they were", () => {
    const c = solve("c");
    const next = patchSolves(holdSolves(list), "333", ["c"], [c]);
    expect(next.solves).toEqual([a, b, c]);
    expect(next.solves[0]).toBe(a);
    expect(next.index.get("c")).toBe(2);
    expect(list).toHaveLength(2);
    // Then changing the new one finds it.
    const edited = solve("c", { penalty: "dnf", updatedAt: 3 });
    expect(patchSolves(next, "333", ["c"], [edited]).solves).toEqual([a, b, edited]);
  });
  it("swaps in a changed solve", () => {
    const edited = solve("a", { penalty: "+2", updatedAt: 2 });
    expect(patchSolves(holdSolves(list), "333", ["a"], [edited]).solves).toEqual([edited, b]);
  });
  it("keeps the same list when only the sync flag changed", () => {
    const held = holdSolves(list);
    expect(patchSolves(held, "333", ["a"], [{ ...solve("a"), pendingSync: 0 } as Solve])).toBe(held);
  });
  it("drops solves deleted for good and leaves other events' solves out", () => {
    const next = patchSolves(holdSolves(list), "333", ["b", "z"], [undefined, solve("z", { eventId: "222" })]);
    expect(next.solves).toEqual([a]);
    expect([...next.index]).toEqual([["a", 0]]);
  });
  it("keeps solves marked deleted (sessions leave them out)", () => {
    const deleted = solve("b", { deletedAt: 5, updatedAt: 5 });
    expect(patchSolves(holdSolves(list), "333", ["b"], [deleted]).solves).toEqual([a, deleted]);
  });
});

const id = (s: Solve) => s.id;
const home = (s: Solve) => s.source === "home";

describe("updateMapped and updateFiltered", () => {
  const a = solve("a");
  const b = solve("b", { source: "competition" });
  const c = solve("c");

  it("maps only what was added", () => {
    const first = updateMapped(null, [a, b], id);
    const calls: string[] = [];
    const next = updateMapped(first, [a, b, c], (s) => { calls.push(s.id); return s.id; });
    expect(next.to).toEqual(["a", "b", "c"]);
    expect(calls).toEqual(["c"]);
    expect(updateMapped(next, [a, b, c], id)).toBe(next);
  });
  it("starts over when an earlier item changed", () => {
    const first = updateMapped(null, [a, b], id);
    expect(updateMapped(first, [a, solve("b2"), c], id).to).toEqual(["a", "b2", "c"]);
  });
  it("filters only what was added", () => {
    const first = updateFiltered(null, [a, b], home);
    expect(first.to).toEqual([a]);
    expect(updateFiltered(first, [a, b, c], home).to).toEqual([a, c]);
    expect(updateFiltered(first, [a, b, solve("d", { source: "competition" })], home).to).toBe(first.to);
    expect(updateFiltered(first, [b, c], home).to).toEqual([c]);
  });
});
