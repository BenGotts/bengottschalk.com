import { describe, expect, it } from "vitest";
import type { Solve } from "../solve";
import { CASE_SETS, withCase } from "./sets";
import { casePairStats, caseSetStats, collPllStats, crossStats, parityStats } from "./stats";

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

describe("Square-1 pair stats", () => {
  const sq1 = (timeMs: number, obl: [string, string] | null, pbl: [string, string | null]): Solve => {
    let cases = withCase(null, { set: "sq1-pbl", layer: "top" }, pbl[0]);
    cases = withCase(cases, { set: "sq1-pbl", layer: "bottom" }, pbl[1]);
    if (obl) cases = withCase(withCase(cases, { set: "sq1-obl", layer: "top" }, obl[0]), { set: "sq1-obl", layer: "bottom" }, obl[1]);
    return { ...solve(timeMs, null, null), eventId: "sq1", cases };
  };
  const solves = [
    sq1(10_000, ["left kite", "right cut"], ["Rr", "Gor"]),
    sq1(12_000, ["right kite", "left cut"], ["Rr", "Gor"]),
    sq1(14_000, ["left kite", "left cut"], ["Jm", "Al"]),
    sq1(9_000, null, ["Jm", null]),
  ];

  it("groups by the pair the two layers make, from solves with both tagged", () => {
    const obl = casePairStats(solves, CASE_SETS["sq1-obl"]);
    expect(obl.tagged).toBe(3);
    expect(obl.pairs.map((p) => [p.pair.name, p.count, p.meanMs])).toEqual([["bad kite/cut", 2, 11_000], ["good kite/cut", 1, 14_000]]);
    expect(obl.pairs[0].pair.note).toBe("6 slicers");
    const pbl = casePairStats(solves, CASE_SETS["sq1-pbl"]);
    expect(pbl.tagged).toBe(3);
    expect(pbl.pairs.map((p) => [p.pair.name, p.count])).toEqual([["Rr/Gor", 2], ["Jm/Al", 1]]);
    expect(pbl.pairs[0].frequency).toBeCloseTo(2 / 3);
    // Per layer still works as for any set.
    expect(caseSetStats(solves, CASE_SETS["sq1-pbl"], "top").cases.find((c) => c.case.key === "Jm")?.count).toBe(2);
  });

  it("counts parity from the two PBL layers, whatever CSP did", () => {
    const parity = parityStats([
      ...solves,
      sq1(20_000, null, ["Adj", "-"]),
      { ...sq1(30_000, null, ["Jm", "W"]), penalty: "dnf" },
    ], CASE_SETS["sq1-pbl"]);
    // Rr/Gor twice and Jm/Al: no parity. Adj/- and Jm/W: parity (one a DNF).
    expect(parity).toEqual({
      tagged: 5, rate: 2 / 5,
      parity: { count: 2, meanMs: 20_000, dnfs: 1 },
      noParity: { count: 3, meanMs: 12_000, dnfs: 0 },
    });
    expect(parityStats([], CASE_SETS["sq1-pbl"]).rate).toBeNull();
  });
});

describe("PLL after COLL", () => {
  const withColl = (timeMs: number, coll: string | null, pll: string | null, penalty: Solve["penalty"] = "none"): Solve => {
    const base = solve(timeMs, "22", pll, penalty);
    return { ...base, cases: withCase(base.cases, { set: "coll" }, coll) };
  };

  it("counts the PLLs a COLL should leave, the skips among them, and the rest", () => {
    const stats = collPllStats([
      withColl(8_000, "Pi3", "skip"),
      withColl(9_000, "Pi3", "Ua"),
      withColl(10_000, "Pi1", "Z", "dnf"),
      withColl(12_000, "Pi2", "T"),
      // Not counted: no COLL, or no PLL.
      withColl(7_000, null, "skip"),
      withColl(7_000, "Pi3", null),
    ]);
    expect(stats.tagged).toBe(4);
    expect(stats.expected).toEqual({ count: 3, meanMs: 8_500, dnfs: 1 });
    expect(stats.skip).toEqual({ count: 1, meanMs: 8_000, dnfs: 0 });
    expect(stats.other).toEqual({ count: 1, meanMs: 12_000, dnfs: 0 });
    expect(stats.expectedRate).toBeCloseTo(3 / 4);
    expect(stats.skipRate).toBeCloseTo(1 / 4);
  });

  it("has no rates with nothing tagged", () => {
    expect(collPllStats([])).toMatchObject({ tagged: 0, expectedRate: null, skipRate: null });
  });
});

describe("cross stats", () => {
  const withCross = (timeMs: number, face: string | null, xcross = false, penalty: Solve["penalty"] = "none"): Solve => {
    const base = solve(timeMs, null, null, penalty);
    return { ...base, cases: withCase(base.cases, { set: "cross" }, face, "manual", { xcross }) };
  };

  it("counts each face, its x-crosses and mean, and x-cross against not", () => {
    const stats = crossStats([
      withCross(10_000, "D"),
      withCross(8_000, "D", true),
      withCross(12_000, "U", false, "dnf"),
      withCross(9_000, "F", true, "+2"),
      withCross(7_000, null),
    ]);
    expect(stats.tagged).toBe(4);
    expect(stats.faces.map((f) => f.face)).toEqual(["U", "D", "F", "B", "R", "L"]);
    expect(stats.faces.find((f) => f.face === "D")).toMatchObject({ count: 2, xcrosses: 1, meanMs: 9_000, dnfs: 0, frequency: 0.5 });
    expect(stats.faces.find((f) => f.face === "U")).toMatchObject({ count: 1, xcrosses: 0, meanMs: null, dnfs: 1 });
    expect(stats.faces.find((f) => f.face === "B")).toMatchObject({ count: 0, frequency: 0, meanMs: null });
    expect(stats.xcross).toEqual({ count: 2, meanMs: 9_500, dnfs: 0 });
    expect(stats.noXcross).toEqual({ count: 2, meanMs: 10_000, dnfs: 1 });
    expect(stats.xcrossRate).toBe(0.5);
  });

  it("has no rate with nothing tagged", () => {
    expect(crossStats([])).toMatchObject({ tagged: 0, xcrossRate: null });
  });
});
