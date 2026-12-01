import { describe, expect, it } from "vitest";
import { caseGroups, caseStats, caseWeights, pickCase, recognitionChoices, type CaseAttempt, type CaseSet } from "./caseTrainer";

let clock = 0;
const attempt = (caseId: string, ms: number, failed = false): CaseAttempt => ({
  id: `a${clock}`,
  setId: "set",
  caseId,
  mode: "solve",
  ms,
  failed,
  answeredCaseId: null,
  scramble: "",
  createdAt: clock++,
});

const SET: CaseSet = {
  id: "set",
  name: "Set",
  description: "",
  eventId: "333",
  adjustments: { before: [""], after: [""] },
  cases: [
    { id: "a", name: "A", group: "One", algs: ["R"] },
    { id: "b", name: "B", group: "One", algs: ["U"] },
    { id: "c", name: "C", group: "Two", algs: ["F"] },
    { id: "d", name: "D", group: "Two", algs: ["L"] },
  ],
};

/** A random() that returns these numbers in turn. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe("caseStats", () => {
  it("works out mean, best, count and recent per case, slowest first", () => {
    const attempts = [attempt("a", 1000), attempt("a", 1200), attempt("b", 2000), attempt("b", 2400), attempt("c", 500)];
    const stats = caseStats(["a", "b", "c"], attempts);
    expect(stats.map((s) => s.caseId)).toEqual(["b", "a", "c"]);
    expect(stats[0]).toMatchObject({ caseId: "b", count: 2, failures: 0, mean: 2200, best: 2000, recent: 2200, trend: null });
  });

  it("puts cases never tried first, and ignores cases not asked about", () => {
    const stats = caseStats(["a", "d"], [attempt("a", 1000), attempt("c", 9000)]);
    expect(stats.map((s) => s.caseId)).toEqual(["d", "a"]);
    expect(stats[0]).toMatchObject({ count: 0, mean: null, best: null, recent: null });
  });

  it("counts a miss as twice the case's mean in recent, but not in mean or best", () => {
    const [stats] = caseStats(["a"], [attempt("a", 1000), attempt("a", 1000), attempt("a", 800, true)]);
    expect(stats).toMatchObject({ count: 3, failures: 1, mean: 1000, best: 1000 });
    expect(stats.recent).toBeCloseTo((1000 + 1000 + 2000) / 3);
  });

  it("only looks at the last 12 for recent, and compares their halves for the trend", () => {
    const slowThenFast = [...Array.from({ length: 10 }, () => attempt("a", 5000)), ...Array.from({ length: 6 }, () => attempt("a", 1000)), ...Array.from({ length: 6 }, () => attempt("a", 900))];
    const [stats] = caseStats(["a"], slowThenFast);
    expect(stats.recent).toBeCloseTo(950);
    expect(stats.trend).toBeCloseTo(900 / 1000 - 1);
  });
});

describe("caseWeights", () => {
  it("weighs a case by how slow it is next to the typical case, squared and capped", () => {
    const stats = caseStats(["a", "b", "c", "d"], [attempt("a", 1000), attempt("b", 1000), attempt("c", 2000), attempt("d", 100_000)]);
    const weights = caseWeights(stats);
    expect(weights.get("a")).toBeCloseTo(0.25);
    expect(weights.get("c")).toBeCloseTo(1);
    expect(weights.get("d")).toBe(8);
  });

  it("gives every case the same weight before any attempts, and untried ones the slowest's", () => {
    expect([...caseWeights(caseStats(["a", "b"], [])).values()]).toEqual([1, 1]);
    const weights = caseWeights(caseStats(["a", "b", "c"], [attempt("a", 1000), attempt("b", 2000)]));
    expect(weights.get("c")).toBe(weights.get("b"));
  });
});

describe("pickCase", () => {
  it("picks by weight", () => {
    const attempts = [attempt("a", 1000), attempt("b", 1000), attempt("c", 1000), attempt("d", 2000)];
    // Weights: a, b, c 1 each; d 4. Total 7.
    expect(pickCase(["a", "b", "c", "d"], attempts, null, sequence(0.1))).toBe("a");
    expect(pickCase(["a", "b", "c", "d"], attempts, null, sequence(0.5))).toBe("d");
  });

  it("slow cases come up more often", () => {
    const attempts = [attempt("a", 1000), attempt("b", 1000), attempt("c", 3000)];
    let state = 1;
    const random = () => {
      state = (state * 16_807) % 2_147_483_647;
      return state / 2_147_483_647;
    };
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 3000; i++) counts[pickCase(["a", "b", "c"], attempts, null, random)!]++;
    expect(counts.c).toBeGreaterThan(counts.a * 4);
  });

  it("doesn't repeat the case just done unless it's the only one", () => {
    for (const r of [0, 0.3, 0.6, 0.99]) expect(pickCase(["a", "b"], [], "a", sequence(r))).toBe("b");
    expect(pickCase(["a"], [], "a")).toBe("a");
    expect(pickCase([], [], null)).toBeNull();
  });
});

describe("caseGroups", () => {
  it("keeps the set's order", () => {
    expect(caseGroups(SET).map((g) => [g.group, g.cases.map((c) => c.id)])).toEqual([["One", ["a", "b"]], ["Two", ["c", "d"]]]);
  });
});

describe("recognitionChoices", () => {
  it("includes the answer and prefers its own group's cases", () => {
    const choices = recognitionChoices(SET, "a", ["a", "b", "c", "d"], 2, sequence(0.5, 0.2, 0.7));
    expect(choices.map((c) => c.id).toSorted()).toEqual(["a", "b"]);
  });
  it("only offers practised cases", () => {
    const choices = recognitionChoices(SET, "c", ["a", "c"], 4, sequence(0.3));
    expect(choices.map((c) => c.id).toSorted()).toEqual(["a", "c"]);
  });
});
