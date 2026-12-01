// Reads a Square-1 PBL case off its alg, for the case set test: which
// pieces each layer has where, as a 3×3 last layer would (four corners, an
// edge after each), so a layer can be named like a PLL.
//
// Layers are read clockwise as seen from outside: the top from above, the
// bottom from below (as if it were turned up to face you), the way the
// scramble picture draws them.

import type { KPuzzle } from "cubing/kpuzzle";
import { Alg } from "cubing/alg";
import { isEdgeWedge } from "@bengottschalk/timer-core/square1";

/** A layer in cube shape: the corner and the edge in each of its four places (edge j comes clockwise after corner j). */
export interface Square1Layer {
  corners: number[];
  edges: number[];
}

/** The first half of each corner, by layer (see timer-core's square1.ts for the numbering). */
const firstHalf = (wedge: number) => !isEdgeWedge(wedge) && (wedge < 12 ? wedge % 3 === 0 : wedge % 3 === 1);

/** The wedges in each slot after the alg undone, from cubing.js; null unless it's in cube shape with each layer's own pieces. */
export function square1Case(kpuzzle: KPuzzle, alg: string): { top: number[]; bottom: number[]; middleFlipped: boolean } | null {
  const data = kpuzzle.defaultPattern().applyAlg(new Alg(alg).invert()).patternData;
  const wedges = data.WEDGES.pieces;
  const top = wedges.slice(0, 12);
  const bottom = wedges.slice(12);
  if (!top.every((w) => w < 12) || !bottom.every((w) => w >= 12)) return null;
  // Cube shape: corner, corner, edge, all the way round (in some turn of the layer).
  for (const layer of [top, bottom]) {
    const start = layer.findIndex(firstHalf);
    for (let j = 0; j < 4; j++) {
      if (!firstHalf(layer[(start + 3 * j) % 12]) || !isEdgeWedge(layer[(start + 3 * j + 2) % 12])) return null;
    }
  }
  return { top, bottom, middleFlipped: data.EQUATOR.orientation[1] !== 0 };
}

/** A layer's pieces, numbered 0–3 in their solved order. */
export function square1Layer(layer: number[], isTop: boolean): Square1Layer {
  const start = layer.findIndex(firstHalf);
  const corners: number[] = [];
  const edges: number[] = [];
  for (let j = 0; j < 4; j++) {
    const corner = layer[(start + 3 * j) % 12];
    const edge = layer[(start + 3 * j + 2) % 12];
    // Top: corners 0, 3, 6, 9 with edges 2, 5, 8, 11 after them. Bottom: corners 13, 16, 19, 22 with edges 15, 18, 21, 12.
    corners.push(isTop ? corner / 3 : (corner - 13) / 3);
    edges.push(isTop ? (edge - 2) / 3 : ((edge - 15) / 3 + 4) % 4);
  }
  return { corners, edges };
}

const turned = (list: number[], k: number) => list.map((_, i) => list[(i + k) % 4]);

/** The same for every turn of the layer before and after: the smallest reading over them. */
export function layerKey({ corners, edges }: Square1Layer): string {
  let best: string | null = null;
  for (let before = 0; before < 4; before++) {
    for (let after = 0; after < 4; after++) {
      const key = [...turned(corners, after).map((c) => (c + before) % 4), "|", ...turned(edges, after).map((e) => (e + before) % 4)].join("");
      if (best === null || key < best) best = key;
    }
  }
  return best!;
}

/** Whether a permutation is odd (an odd number of swaps). */
export function isOdd(pieces: number[]): boolean {
  const seen = new Set<number>();
  let swaps = 0;
  for (let start = 0; start < pieces.length; start++) {
    for (let i = start, length = 0; !seen.has(i); i = pieces[i], length++) {
      seen.add(i);
      if (length > 0) swaps++;
    }
  }
  return swaps % 2 === 1;
}
