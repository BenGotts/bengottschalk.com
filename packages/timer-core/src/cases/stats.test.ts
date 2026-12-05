import { describe, expect, it } from "vitest";
import type { Solve } from "../solve";
import { CASE_SETS, withCase } from "./sets";
import { caseSetStats } from "./stats";

const solve = (timeMs: number, oll: string | null, pll: string | null, penalty: Solve["penalty"] = "none"): Solve => ({
  id: String(Math.random()), eventId: "333", sessionId: "main-333", timeMs, penalty, scramble: "", comment: "",
  startedAt: 0, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer",
  createdAt: 0, updatedAt: 0, deletedAt: null,
  cases: withCase(withCase(null, { set: "oll" }, oll), { set: "pll" }, pll),
});

describe("case stats", () => {
  const solves = [
    solve(10_000, "27", "Ua"),
    solve(12_000, "27", "T", "+2"),
    solve(9_000, "21", "Ua", "dnf"),
    solve(11_000, null, "skip"),
    { ...solve(8_000, null, null), cases: undefined },
  ];

  it("counts each case, its share of the tagged solves and its mean time", () => {
    const oll = caseSetStats(solves, CASE_SETS.oll);
    expect(oll.tagged).toBe(3);
    const sune = oll.cases.find((c) => c.case.key === "27")!;
    // 10.00 and 14.00 (12.00 with its +2).
    expect(sune).toMatchObject({ count: 2, meanMs: 12_000, dnfs: 0 });
    expect(sune.frequency).toBeCloseTo(2 / 3);
    // A DNF counts, but has no time for the mean.
    expect(oll.cases.find((c) => c.case.key === "21")).toMatchObject({ count: 1, meanMs: null, dnfs: 1 });
    expect(oll.cases).toHaveLength(58);
    expect(oll.unseen).toHaveLength(56);
    expect(oll.unseen.map((c) => c.key)).not.toContain("27");
  });

  it("works out each set apart", () => {
    const pll = caseSetStats(solves, CASE_SETS.pll);
    expect(pll.tagged).toBe(4);
    expect(pll.cases.find((c) => c.case.key === "Ua")).toMatchObject({ count: 2, meanMs: 10_000, dnfs: 1, frequency: 0.5 });
    expect(pll.cases.find((c) => c.case.key === "skip")).toMatchObject({ count: 1, meanMs: 11_000 });
  });

  it("has nothing for untagged solves", () => {
    const none = caseSetStats([], CASE_SETS.pll);
    expect(none).toMatchObject({ tagged: 0 });
    expect(none.unseen).toHaveLength(22);
  });
});
