// Checks the 3×3 PLL names given to Square-1 PBL cases: each PLL algorithm is
// applied to a 3×3 with cubing.js, and its top layer, seen from above, is read
// as a Square-1 top layer.

import { puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { PBL_CASES, pblCaseOfLayer, topLayerFromSides } from "@bengottschalk/timer-core/cases/sq1";

/** Two algorithms for each PLL where there's a well-known second one, so a misremembered one shows up. */
const PLL_ALGS: Record<string, string[]> = {
  Ua: ["R U' R U R U R U' R' U' R2", "M2 U M U2 M' U M2"],
  Ub: ["R2 U R U R' U' R' U' R' U R'", "M2 U' M U2 M' U' M2"],
  H: ["M2 U M2 U2 M2 U M2"],
  Z: ["M' U M2 U M2 U M' U2 M2"],
  Aa: ["x R' U R' D2 R U' R' D2 R2 x'"],
  Ab: ["x R2 D2 R U R' D2 R U' R x'"],
  E: ["x' R U' R' D R U R' D' R U R' D R U' R' D' x"],
  T: ["R U R' U' R' F R2 U' R' U' R U R' F'"],
  F: ["R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"],
  Ja: ["R' U L' U2 R U' R' U2 R L"],
  Jb: ["R U R' F' R U R' U' R' F R2 U' R'", "R U2 R' U' R U2 L' U R' U' L"],
  Ra: ["R U' R' U' R U R D R' U' R D' R' U2 R'", "R U R' F' R U2 R' U2 R' F R U R U2 R'"],
  Rb: ["R2 F R U R U' R' F' R U2 R' U2 R", "R' U2 R U2 R' F R U R' U' R' F' R2"],
  Ga: ["R2 U R' U R' U' R U' R2 U' D R' U R D'"],
  Gb: ["R' U' R U D' R2 U R' U R U' R U' R2 D"],
  Gc: ["R2 U' R U' R U R' U R2 U D' R U' R' D"],
  Gd: ["R U R' U' D R2 U' R U' R' U R' U R2 D'"],
  Na: ["R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"],
  Nb: ["R' U R U' R' F' U' F R U R' F R' F' R U' R"],
  V: ["R' U R' U' R D' R' D R' U D' R2 U' R2 D R2"],
  Y: ["F R U' R' U' R U R' F' R U R' U' R' F R F'"],
};

// cubing.js's 3×3: corners UFR, URB, UBL, ULF, …; edges UF, UR, UB, UL, …
/** Each U corner's side colors clockwise seen from above, and each U edge's side color. */
const CORNER_SIDES = [["R", "F"], ["B", "R"], ["L", "B"], ["F", "L"]];
const EDGE_SIDE = ["F", "R", "B", "L"];

describe("Square-1 PBL cases' 3×3 names", () => {
  it("match the PLLs they are", async () => {
    const kpuzzle = await puzzles["3x3x3"].kpuzzle();
    const found = new Map<string, string>();
    for (const [pll, algs] of Object.entries(PLL_ALGS)) {
      for (const alg of algs) {
        const pattern = kpuzzle.defaultPattern().applyAlg(alg);
        // A PLL leaves everything but the top layer's places solved.
        const { CORNERS, EDGES } = pattern.patternData;
        expect(CORNERS.orientation.every((o) => o === 0), `${pll}: ${alg}`).toBe(true);
        expect(EDGES.orientation.every((o) => o === 0), `${pll}: ${alg}`).toBe(true);
        expect(CORNERS.pieces.slice(4), `${pll}: ${alg}`).toEqual([4, 5, 6, 7]);
        expect(EDGES.pieces.slice(4), `${pll}: ${alg}`).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
        const corner = (place: number) => CORNER_SIDES[CORNERS.pieces[place]];
        const edge = (place: number) => EDGE_SIDE[EDGES.pieces[place]];
        // Clockwise from the back-left corner's back side, as `PblCase.sides`.
        const sides = [corner(2)[1], edge(2), ...corner(1), edge(1), ...corner(0), edge(0), ...corner(3), edge(3), corner(2)[0]].join("");
        const layerCase = pblCaseOfLayer(topLayerFromSides(sides)!)!;
        expect(layerCase.pll, `${pll}: ${alg} is ${layerCase.key}`).toBe(pll);
        found.set(pll, layerCase.key);
      }
    }
    expect(found.size).toBe(21);
    expect(new Set(found.values()).size).toBe(21);
    expect(new Set(PBL_CASES.filter((c) => c.pll && c.pll !== "solved").map((c) => c.pll))).toEqual(new Set(Object.keys(PLL_ALGS)));
  });
});
