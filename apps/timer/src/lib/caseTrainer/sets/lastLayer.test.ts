// Every alg in the 3×3 last-layer sets is checked with cubing.js: it solves a
// case of the set's kind (and only the last layer), the algs given for one
// case all solve the same case, and no two cases are the same, so a set with
// the right number of cases has every case once.

import { puzzles } from "cubing/puzzles";
import type { KPuzzle } from "cubing/kpuzzle";
import { beforeAll, describe, expect, it } from "vitest";
import type { CaseSet } from "@bengottschalk/timer-core/caseTrainer";
import { caseKey, caseOf, caseViews, cycleLengths, firstTwoLayersSolved, lastLayer, type LastLayer } from "../lastLayer.test-support";
import { COLL } from "./coll";
import { OLL } from "./oll";
import { PLL } from "./pll";

let kpuzzle: KPuzzle;
beforeAll(async () => {
  kpuzzle = await puzzles["3x3x3"].kpuzzle();
});

const fullKey = (l: LastLayer) => JSON.stringify(l);
const orientationKey = (l: LastLayer) => JSON.stringify([l.edgeTwists, l.cornerTwists]);
const cornerKey = (l: LastLayer) => JSON.stringify([l.corners, l.cornerTwists]);

function checkSet(set: CaseSet, size: number, key: (l: LastLayer) => string, kind: (l: LastLayer) => boolean) {
  it(`has ${size} cases with distinct ids`, () => {
    expect(set.cases).toHaveLength(size);
    expect(new Set(set.cases.map((c) => c.id)).size).toBe(size);
  });
  for (const item of set.cases) {
    it(`${item.name}: every alg solves the same ${set.name} case`, () => {
      const keys = item.algs.map((alg) => {
        const position = caseOf(kpuzzle, alg);
        expect(firstTwoLayersSolved(position), alg).toBe(true);
        expect(kind(lastLayer(position)), alg).toBe(true);
        return caseKey(kpuzzle, alg, key);
      });
      expect(new Set(keys).size).toBe(1);
    });
  }
  it("has no case twice", () => {
    const keys = set.cases.map((item) => caseKey(kpuzzle, item.algs[0], key));
    const repeats = set.cases.filter((_, i) => keys.indexOf(keys[i]) !== i).map((c) => c.name);
    expect(repeats).toEqual([]);
  });
}

const allZero = (list: number[]) => list.every((n) => n === 0);
const solvedPerm = (list: number[]) => list.every((piece, slot) => piece === slot);
/** PLL: everything oriented, something to permute. */
const isPll = (l: LastLayer) => allZero(l.edgeTwists) && allZero(l.cornerTwists) && !(solvedPerm(l.edges) && solvedPerm(l.corners));
/** OLL: something to orient. */
const isOll = (l: LastLayer) => !(allZero(l.edgeTwists) && allZero(l.cornerTwists));
/** COLL: edges oriented, corners not solved (COLL solves the corners in one go, keeping the edges oriented). */
const isColl = (l: LastLayer) => allZero(l.edgeTwists) && !(allZero(l.cornerTwists) && solvedPerm(l.corners));
/** How many of a last layer's pieces are in place. */
const inPlace = (l: LastLayer) => [...l.edges, ...l.corners].filter((p, i) => p === i % 4).length;
/** How a case's corners are twisted (its OLL shape), the same from any angle. */
const twistsOf = (alg: string) => caseViews(kpuzzle, alg).map((v) => lastLayer(v).cornerTwists.join("")).toSorted()[0];

describe("PLL", () => {
  checkSet(PLL, 21, fullKey, isPll);

  /** What each group moves, seen from the angle that leaves the most pieces in place. */
  const EXPECTED: Record<string, { corners: number[]; edges: number[] }> = {
    "Corners only": { corners: [3], edges: [] },
    "Edges only": { corners: [], edges: [3] },
    "Adjacent swap": { corners: [2], edges: [2] },
    "Diagonal swap": { corners: [2], edges: [2] },
    "G perms": { corners: [3], edges: [3] },
  };
  for (const item of PLL.cases) {
    it(`${item.name} moves the pieces its name says`, () => {
      const views = caseViews(kpuzzle, item.algs[0]).map(lastLayer);
      const most = Math.max(...views.map(inPlace));
      // A G perm has more than one such angle (a corner and an edge 3-cycle, or a corner swap with an edge 4-cycle, …).
      const best = views.filter((view) => inPlace(view) === most);
      const shapes = best.map((view) => JSON.stringify({ corners: cycleLengths(view.corners), edges: cycleLengths(view.edges) }));
      const expected = item.name === "E" ? { corners: [2, 2], edges: [] }
        : item.name === "H" || item.name === "Z" ? { corners: [], edges: [2, 2] }
        : EXPECTED[item.group];
      expect(shapes).toContain(JSON.stringify(expected));
      // The swapped corners are diagonal for the diagonal swaps (slots 0 and 2, or 1 and 3), next to each other for the rest.
      if (expected.corners[0] === 2 && expected.edges.length === 1) {
        const moved = best[0].corners.map((p, i) => (p === i ? -1 : i)).filter((i) => i >= 0);
        expect(Math.abs(moved[0] - moved[1]) === 2, item.name).toBe(item.group === "Diagonal swap");
      }
    });
  }
});

describe("OLL", () => {
  checkSet(OLL, 57, orientationKey, isOll);

  // How many edges each group has oriented (dots have none; crosses and the corners-oriented cases all four).
  const EDGES_ORIENTED: Record<string, number> = { Dot: 0, Cross: 4, "Corners oriented": 2, Line: 2 };
  for (const item of OLL.cases.filter((c) => c.group in EDGES_ORIENTED)) {
    it(`${item.name} is a ${item.group} case`, () => {
      const l = lastLayer(caseOf(kpuzzle, item.algs[0]));
      expect(l.edgeTwists.filter((t) => t === 0).length).toBe(EDGES_ORIENTED[item.group]);
      if (item.group === "Cross") expect(allZero(l.cornerTwists)).toBe(false);
      if (item.group === "Corners oriented") expect(allZero(l.cornerTwists)).toBe(true);
    });
  }
});

describe("COLL", () => {
  checkSet(COLL, 42, cornerKey, isColl);

  // Each group is one OLL shape.
  for (const item of COLL.cases) {
    it(`${item.name} is in the ${item.group} group`, () => {
      const groupTwists = twistsOf(COLL.cases.find((c) => c.group === item.group)!.algs[0]);
      expect(twistsOf(item.algs[0])).toBe(groupTwists);
    });
  }
});
