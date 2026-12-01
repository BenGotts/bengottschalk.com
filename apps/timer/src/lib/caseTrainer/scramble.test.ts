import { puzzles } from "cubing/puzzles";
import { describe, expect, it, vi } from "vitest";
import { caseScramble, caseSetup, joinSquare1Turns, withCentersHome } from "./scramble";
import { OLL } from "./sets/oll";
import { PLL } from "./sets/pll";
import { SQUARE1_PBL } from "./sets/sq1Pbl";

// The page loads cubing.js from public/vendor; tests use the npm package it's bundled from.
vi.mock("../cubing", () => ({
  loadAlg: () => import("cubing/alg"),
  loadPuzzles: () => import("cubing/puzzles"),
  loadSearch: () => import("cubing/search"),
}));

/** A random() that returns these numbers in turn. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe("joinSquare1Turns", () => {
  it("joins turns written next to each other and drops (0, 0)", () => {
    expect(joinSquare1Turns("(3, 0) (1, -1) / (0, 0) / (6, 3) (0, 3) /")).toBe("(4, -1) / / (6, 6) /");
    expect(joinSquare1Turns("(0, 0) / (-3, 0) (3, 0) / (2, 2)")).toBe("/ / (2, 2)");
  });
  it("leaves other notation alone", () => {
    expect(joinSquare1Turns("R U R' U'")).toBe("R U R' U'");
  });
});

describe("caseSetup", () => {
  it("undoes the alg between the chosen adjustments", async () => {
    const ua = PLL.cases.find((c) => c.id === "ua")!;
    // Picks "U" before the alg and "U2" after it, so the setup is (U alg U2) undone.
    expect(await caseSetup(PLL, ua, sequence(0.3, 0.6))).toBe("U2 M2 U' M U2 M' U' M2 U'");
  });
});

describe("caseScramble", () => {
  it("sets up the case without giving the alg away (3×3, with a solver)", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    for (const [set, item] of [[PLL, PLL.cases.find((c) => c.id === "ua")!], [PLL, PLL.cases.find((c) => c.id === "v")!], [OLL, OLL.cases[26]]] as const) {
      const scramble = await caseScramble(set, item, sequence(0.1, 0.9));
      expect(scramble).not.toContain(item.algs[0]);
      const position = withCentersHome(kpuzzle.defaultPattern().applyAlg(scramble));
      // Only the last layer is out of place.
      expect(position.patternData.EDGES.pieces.slice(4)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
      // Solving the scramble's position with the case's alg (and some U turns) solves the cube.
      const solved = ["", "U", "U2", "U'"].some((before) => ["", "U", "U2", "U'"].some((after) =>
        withCentersHome(position.applyAlg(`${before} ${item.algs[0]} ${after}`)).experimentalIsSolved({ ignorePuzzleOrientation: false, ignoreCenterOrientation: true })));
      expect(solved, `${set.name} ${item.name}: ${scramble}`).toBe(true);
    }
  }, 60_000);

  it("falls back to the undone alg for a puzzle without a solver (Square-1)", async () => {
    const item = SQUARE1_PBL.cases[0];
    const scramble = await caseScramble(SQUARE1_PBL, item, sequence(0));
    const kpuzzle = await puzzles.square1.kpuzzle();
    const position = kpuzzle.defaultPattern().applyAlg(scramble).applyAlg(item.algs[0]);
    expect(position.patternData.WEDGES.pieces).toEqual(Array.from({ length: 24 }, (_, i) => i));
  });

  it("turns the layers at random around the Square-1 alg, and the alg still solves it", async () => {
    const kpuzzle = await puzzles.square1.kpuzzle();
    const solvedWedges = Array.from({ length: 24 }, (_, i) => i);
    for (const item of SQUARE1_PBL.cases.slice(0, 6)) {
      const scramble = await caseScramble(SQUARE1_PBL, item, sequence(0.35, 0.8));
      expect(scramble).not.toBe(item.algs[0]);
      const position = kpuzzle.defaultPattern().applyAlg(scramble);
      const turns = SQUARE1_PBL.adjustments.before;
      const solves = turns.some((before) => turns.some((after) =>
        JSON.stringify(position.applyAlg(`${before} ${item.algs[0]} ${after}`).patternData.WEDGES.pieces) === JSON.stringify(solvedWedges)));
      expect(solves, `${item.name}: ${scramble}`).toBe(true);
    }
  });
});
