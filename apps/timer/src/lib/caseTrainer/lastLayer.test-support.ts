// Reads a 3×3 last-layer case off its alg, for the case set tests: the
// position the alg solves, seen from every angle (a U turn before and
// after), so two algs can be checked to solve the same case.

import type { KPattern, KPuzzle } from "cubing/kpuzzle";
import { Alg } from "cubing/alg";
import { withCentersHome } from "./scramble";

const AUF = ["", "U", "U2", "U'"];

export interface LastLayer {
  /** The pieces in the U layer's four edge slots and four corner slots, and how each is turned. */
  edges: number[];
  edgeTwists: number[];
  corners: number[];
  cornerTwists: number[];
}

/** Whether everything but the U layer is solved. */
export function firstTwoLayersSolved(pattern: KPattern): boolean {
  const { EDGES, CORNERS } = pattern.patternData;
  for (let slot = 4; slot < 12; slot++) if (EDGES.pieces[slot] !== slot || EDGES.orientation[slot] !== 0) return false;
  for (let slot = 4; slot < 8; slot++) if (CORNERS.pieces[slot] !== slot || CORNERS.orientation[slot] !== 0) return false;
  return true;
}

export function lastLayer(pattern: KPattern): LastLayer {
  const { EDGES, CORNERS } = pattern.patternData;
  return {
    edges: EDGES.pieces.slice(0, 4),
    edgeTwists: EDGES.orientation.slice(0, 4),
    corners: CORNERS.pieces.slice(0, 4),
    cornerTwists: CORNERS.orientation.slice(0, 4),
  };
}

/** The position `alg` solves, with the cube held the usual way. */
export function caseOf(kpuzzle: KPuzzle, alg: string): KPattern {
  return withCentersHome(kpuzzle.defaultPattern().applyAlg(new Alg(alg).invert()));
}

/** The case's position from every angle: each U turn before and after the alg. */
export function caseViews(kpuzzle: KPuzzle, alg: string): KPattern[] {
  return AUF.flatMap((before) => AUF.map((after) => caseOf(kpuzzle, `${before} ${alg} ${after}`)));
}

/** A name for the case that's the same for every angle: the smallest of `key` over the views. */
export function caseKey(kpuzzle: KPuzzle, alg: string, key: (layer: LastLayer) => string): string {
  return caseViews(kpuzzle, alg).map((view) => key(lastLayer(view))).toSorted()[0];
}

/** The lengths of a permutation's cycles longer than 1, largest first, like [3] or [2, 2]. */
export function cycleLengths(pieces: number[]): number[] {
  const seen = new Set<number>();
  const lengths: number[] = [];
  for (let start = 0; start < pieces.length; start++) {
    let length = 0;
    for (let i = start; !seen.has(i); i = pieces[i]) {
      seen.add(i);
      length++;
    }
    if (length > 1) lengths.push(length);
  }
  return lengths.toSorted((a, b) => b - a);
}
