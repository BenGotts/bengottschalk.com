// Every Square-1 PBL alg is checked with cubing.js: it solves a position in
// cube shape with each layer's own pieces, each layer is the case its name
// says (a 3×3 PLL letter, an adjacent or diagonal corner swap, or a single
// edge swap), the parity group holds exactly the cases with parity, and no
// case is in the set twice.

import { puzzles } from "cubing/puzzles";
import type { KPuzzle } from "cubing/kpuzzle";
import { beforeAll, describe, expect, it } from "vitest";
import { caseOf, lastLayer } from "../lastLayer.test-support";
import { isOdd, layerKey, square1Case, square1Layer, type Square1Layer } from "../square1.test-support";
import { PLL } from "./pll";
import { SQUARE1_PBL } from "./sq1Pbl";

let square1: KPuzzle;
/** Each layer name's key (see layerKey). */
const LAYERS = new Map<string, string>();

const identity = [0, 1, 2, 3];
beforeAll(async () => {
  square1 = await puzzles.square1.kpuzzle();
  const cube = await puzzles["3x3x3"].kpuzzle();
  LAYERS.set("–", layerKey({ corners: identity, edges: identity }));
  LAYERS.set("Adj", layerKey({ corners: [1, 0, 2, 3], edges: identity }));
  LAYERS.set("Diag", layerKey({ corners: [2, 1, 0, 3], edges: identity }));
  LAYERS.set("Adj edges", layerKey({ corners: identity, edges: [1, 0, 2, 3] }));
  LAYERS.set("Opp edges", layerKey({ corners: identity, edges: [2, 1, 0, 3] }));
  // A Square-1 layer reads clockwise from a corner, an edge after each; cubing.js's 3×3 numbers the U layer
  // anticlockwise from UFR (corners UFR URB UBL ULF, edges UF UR UB UL), so place j clockwise is its piece ORDER[j].
  const ORDER = [0, 3, 2, 1];
  for (const item of PLL.cases) {
    const layer = lastLayer(caseOf(cube, item.algs[0]));
    LAYERS.set(item.name, layerKey({
      corners: identity.map((j) => ORDER[layer.corners[ORDER[j]]]),
      edges: identity.map((j) => ORDER[layer.edges[ORDER[j]]]),
    }));
  }
});

const hasParity = (top: Square1Layer, bottom: Square1Layer) =>
  [top.corners, top.edges, bottom.corners, bottom.edges].filter(isOdd).length % 2 === 1;

describe("Square-1 PBL", () => {
  it("has distinct ids", () => {
    expect(new Set(SQUARE1_PBL.cases.map((c) => c.id)).size).toBe(SQUARE1_PBL.cases.length);
  });

  const keys: string[] = [];
  for (const item of SQUARE1_PBL.cases) {
    it(`${item.name}: every alg solves it`, () => {
      const [topName, bottomName] = item.name.split("/");
      for (const alg of item.algs) {
        const position = square1Case(square1, alg);
        expect(position, alg).not.toBeNull();
        const top = square1Layer(position!.top, true);
        const bottom = square1Layer(position!.bottom, false);
        expect(layerKey(top), `top of ${alg}`).toBe(LAYERS.get(topName));
        expect(layerKey(bottom), `bottom of ${alg}`).toBe(LAYERS.get(bottomName));
        expect(hasParity(top, bottom)).toBe(item.group.includes("parity"));
      }
      keys.push(`${layerKey(square1Layer(square1Case(square1, item.algs[0])!.top, true))}/${layerKey(square1Layer(square1Case(square1, item.algs[0])!.bottom, false))}`);
    });
  }

  it("has no case twice", () => {
    expect(new Set(keys).size).toBe(SQUARE1_PBL.cases.length);
  });
});
