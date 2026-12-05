// Square-1 cases for case tagging: OBL (orienting both layers: which pieces
// belong to the top and which to the bottom) and PBL (permuting both layers),
// picked one layer at a time: a top-layer case and a bottom-layer case.
//
// A layer case is a layer in cube shape, up to turning that layer (AUF) and,
// for PBL, up to where the solved layer ends up (the AUF after the solve).
// A bottom layer is read as seen from below, clockwise from below, the way
// square1.ts numbers its slots; that's how it looks after flipping the puzzle
// over, so the same name works on either layer (both naming schemes say so).
//
// PBL names are Makanaming (by Stepan Makarenko). For the 22 cases that are
// 3×3 PLLs the standard PLL name is given too; checked by applying the PLL
// algorithms to a 3×3 (see the timer app's sq1Cases.test.ts). The other 22 are
// parity cases, which only have Makanaming names.
//
// OBL layer and pair names, the good/bad pairs and the slicer counts follow
// jdsolano02's OBL Trainer (https://jdsolano02.github.io/OBLTrainer/).

import { isEdgeWedge, layerPieces, sideColor, type Square1Color } from "../square1";
import type { CaseDef, CaseGroup, CasePair, CaseSet } from "./types";

export type Sq1CaseSet = "sq1-obl" | "sq1-pbl";
export type Sq1Layer = "top" | "bottom";

/** A case picked for one layer of a solve, ready to store (`set` and `case` make the id). */
export interface Sq1LayerPick {
  set: Sq1CaseSet;
  case: string;
  layer: Sq1Layer;
}

/** The id a case is stored and grouped under, e.g. `sq1-pbl/Rr`. */
export const sq1CaseId = (set: Sq1CaseSet, key: string): string => `${set}/${key}`;

// ---------------------------------------------------------------------------
// Layers in cube shape

/**
 * Each piece's place in its own layer when solved, clockwise from its first
 * corner: corners at even places, edges at odd. Pieces are named by their
 * first wedge (see square1.ts). The top starts at the front-left corner, the
 * bottom at the front-right one (both clockwise as seen from their own face).
 */
const PLACE = new Map<number, number>([
  ...[0, 2, 3, 5, 6, 8, 9, 11].map((wedge, place): [number, number] => [wedge, place]),
  ...[13, 15, 16, 18, 19, 21, 22, 12].map((wedge, place): [number, number] => [wedge, place]),
]);

/** A layer's pieces (by first wedge) clockwise from a corner, or null if the layer isn't in cube shape. */
function cubeShapePieces(layer: readonly number[]): number[] | null {
  if (layer.length !== 12) return null;
  const pieces = layerPieces([...layer]);
  if (pieces.length !== 8) return null;
  const start = pieces.findIndex((piece) => piece.wedges.length === 2);
  const ordered = [...pieces.slice(start), ...pieces.slice(0, start)];
  if (!ordered.every((piece, i) => piece.wedges.length === (i % 2 === 0 ? 2 : 1))) return null;
  return ordered.map((piece) => piece.wedges[0]);
}

const isTopWedge = (wedge: number) => wedge < 12;

/**
 * Where a top-layer slot's picture position is on the bottom layer: the
 * bottom slot (0–11, i.e. slot 12 + this) that's drawn in the same place when
 * the bottom is shown from below. Used to draw a case on the bottom so it looks
 * just like it does on the top.
 */
const bottomSlotOf = (topSlot: number) => (topSlot + 7) % 12;

// ---------------------------------------------------------------------------
// PBL

export type PblCornerGroup = "EP" | "Adj" | "Diag";

export interface PblCase {
  /** Makanaming name, also the key (`-` is a solved layer). */
  key: string;
  /** EP: corners solved; Adj: two adjacent corners swapped; Diag: two diagonal corners swapped. */
  group: PblCornerGroup;
  /** An odd permutation of the layer (corners and edges swapped an unequal number of times): not a 3×3 PLL. */
  parity: boolean;
  /** The 3×3 PLL name, for cases that are PLLs. */
  pll?: string;
  /**
   * The case as Makanaming's own picture of it shows the top layer: the side
   * colors going clockwise round the layer (seen from above, front at the
   * bottom) from the back-left corner's back side, as face letters: a corner
   * shows two, an edge one.
   */
  sides: string;
}

/** Makanaming PBL layer cases, in the order of the Makanaming sheet. */
export const PBL_CASES: readonly PblCase[] = [
  // Corners solved
  { key: "-", group: "EP", parity: false, pll: "solved", sides: "BBBRRRFFFLLL" },
  { key: "Z", group: "EP", parity: false, pll: "Z", sides: "BLBRFRFRFLBL" },
  { key: "H", group: "EP", parity: false, pll: "H", sides: "BFBRLRFBFLRL" },
  { key: "Ur", group: "EP", parity: false, pll: "Ub", sides: "BBBRLRFRFLFL" },
  { key: "Ul", group: "EP", parity: false, pll: "Ua", sides: "BBBRFRFLFLRL" },
  { key: "Adj", group: "EP", parity: true, sides: "BBBRFRFRFLLL" },
  { key: "Opp", group: "EP", parity: true, sides: "BFBRRRFBFLLL" },
  { key: "W", group: "EP", parity: true, sides: "BLBRFRFBFLRL" },
  { key: "Ol", group: "EP", parity: true, sides: "BRBRFRFLFLBL" },
  { key: "Or", group: "EP", parity: true, sides: "BLBRBRFRFLFL" },
  // Adjacent corners swapped
  { key: "T", group: "Adj", parity: false, pll: "T", sides: "BBRFLBRFFLRL" },
  { key: "F", group: "Adj", parity: false, pll: "F", sides: "BBBRLFLFRFRL" },
  { key: "Ja", group: "Adj", parity: false, pll: "Jb", sides: "BBBRRFLLRFFL" },
  { key: "Jm", group: "Adj", parity: false, pll: "Ja", sides: "BBBRFFLRRFLL" },
  { key: "Ar", group: "Adj", parity: false, pll: "Aa", sides: "LBLBRRFFBRLF" },
  { key: "Al", group: "Adj", parity: false, pll: "Ab", sides: "RBRFRLBFFLLB" },
  { key: "Rr", group: "Adj", parity: false, pll: "Rb", sides: "BLBRRFLFRFBL" },
  { key: "Rl", group: "Adj", parity: false, pll: "Ra", sides: "BRBRBFLFRFLL" },
  { key: "Gal", group: "Adj", parity: false, pll: "Gb", sides: "BRBRLFLBRFFL" },
  { key: "Gor", group: "Adj", parity: false, pll: "Ga", sides: "BFBRBFLLRFRL" },
  { key: "Gar", group: "Adj", parity: false, pll: "Gd", sides: "BLBRFFLBRFRL" },
  { key: "Gol", group: "Adj", parity: false, pll: "Gc", sides: "BFBRLFLRRFBL" },
  { key: "pJ", group: "Adj", parity: true, sides: "BBBRRFLFRFLL" },
  { key: "M", group: "Adj", parity: true, sides: "BFBRLFLBRFRL" },
  { key: "Ba", group: "Adj", parity: true, sides: "BLBRRFLBRFFL" },
  { key: "Bm", group: "Adj", parity: true, sides: "BRBRFFLBRFLL" },
  { key: "Da", group: "Adj", parity: true, sides: "BFBRRFLLRFBL" },
  { key: "Dm", group: "Adj", parity: true, sides: "BFBRBFLRRFLL" },
  { key: "Ka", group: "Adj", parity: true, sides: "BRBRBFLLRFFL" },
  { key: "Km", group: "Adj", parity: true, sides: "BLBRFFLRRFBL" },
  { key: "Pr", group: "Adj", parity: true, sides: "BBBRFFLLRFRL" },
  { key: "Pl", group: "Adj", parity: true, sides: "BBBRLFLRRFFL" },
  { key: "Cl", group: "Adj", parity: true, sides: "BRBRLFLFRFBL" },
  { key: "Cr", group: "Adj", parity: true, sides: "BLBRBFLFRFRL" },
  // Diagonal corners swapped
  { key: "E", group: "Diag", parity: false, pll: "E", sides: "LBRFRBRFLBLF" },
  { key: "V", group: "Diag", parity: false, pll: "V", sides: "FRBRBLBFFLLR" },
  { key: "Y", group: "Diag", parity: false, pll: "Y", sides: "BRFLBRFFBRLL" },
  { key: "Na", group: "Diag", parity: false, pll: "Na", sides: "BBFLLRFFBRRL" },
  { key: "Nm", group: "Diag", parity: false, pll: "Nb", sides: "FBBRLLBFFLRR" },
  { key: "pN", group: "Diag", parity: true, sides: "FBBRRLBFFLLR" },
  { key: "Q", group: "Diag", parity: true, sides: "LBRFLBRFLBRF" },
  { key: "X", group: "Diag", parity: true, sides: "RBLBLFLFRFRB" },
  { key: "Sa", group: "Diag", parity: true, sides: "BLFLBRFFBRRL" },
  { key: "Sm", group: "Diag", parity: true, sides: "FRBRLLBFFLBR" },
];

const PBL_BY_KEY = new Map(PBL_CASES.map((c) => [c.key, c]));
export const pblCase = (key: string): PblCase | undefined => PBL_BY_KEY.get(key);

/** Top slots in the order `sides` lists them: from the back-left corner's back half (slot 4), clockwise. */
const SIDES_SLOTS = Array.from({ length: 12 }, (_, i) => (4 + i) % 12);

/** The top layer (wedges by slot) a `sides` string shows, or null if no layer looks like that. */
export function topLayerFromSides(sides: string): number[] | null {
  if (!/^[FBLR]{12}$/.test(sides)) return null;
  const colorAt = new Map(SIDES_SLOTS.map((slot, i) => [slot, sides[i] as Square1Color]));
  const layer: number[] = [];
  for (const slot of [0, 2, 3, 5, 6, 8, 9, 11]) {
    const corner = !isEdgeWedge(slot);
    // The top piece whose side colors match (a corner's two halves in order).
    const piece = [0, 2, 3, 5, 6, 8, 9, 11].find((wedge) =>
      isEdgeWedge(wedge) === corner ? false
        : corner ? sideColor(wedge) === colorAt.get(slot) && sideColor(wedge + 1) === colorAt.get(slot + 1)
          : sideColor(wedge) === colorAt.get(slot),
    );
    if (piece === undefined) return null;
    layer[slot] = piece;
    if (corner) layer[slot + 1] = piece + 1;
  }
  return new Set(layer).size === 12 ? layer : null;
}

/** Moves a top layer to the bottom (top wedges become the matching bottom ones), drawn in the same places. */
function topLayerToBottom(top: readonly number[], relabel: boolean): number[] {
  const bottom: number[] = [];
  top.forEach((wedge, slot) => {
    bottom[bottomSlotOf(slot)] = relabel && isTopWedge(wedge) ? 12 + bottomSlotOf(wedge) : wedge;
  });
  return bottom;
}

/** A case key for a permutation, the same for every turn of the layer and every place the solved layer could end up. */
function permutationKey(places: readonly number[]): string {
  let best = "";
  for (let turn = 0; turn < 8; turn += 2) {
    for (let auf = 0; auf < 8; auf += 2) {
      const key = places.map((_, i) => (places[(i + turn) % 8] + auf) % 8).join("");
      if (best === "" || key < best) best = key;
    }
  }
  return best;
}

let pblByPermutation: Map<string, PblCase> | undefined;
function pblIndex(): Map<string, PblCase> {
  if (!pblByPermutation) {
    pblByPermutation = new Map();
    for (const c of PBL_CASES) {
      const key = permutationKey(cubeShapePieces(topLayerFromSides(c.sides)!)!.map((wedge) => PLACE.get(wedge)!));
      pblByPermutation.set(key, c);
    }
  }
  return pblByPermutation;
}

/**
 * The PBL case of a layer (wedges by slot, as in `Square1State`'s `top` or
 * `bottom`), or null if it isn't in cube shape or holds pieces of both layers.
 * A bottom layer is read as seen from below.
 */
export function pblCaseOfLayer(layer: readonly number[]): PblCase | null {
  const pieces = cubeShapePieces(layer);
  if (!pieces) return null;
  const top = pieces.filter(isTopWedge).length;
  if (top !== 0 && top !== 8) return null;
  return pblIndex().get(permutationKey(pieces.map((wedge) => PLACE.get(wedge)!))) ?? null;
}

/** The layer to draw for a PBL case (wedges by slot): the top as Makanaming draws it, or the bottom looking the same from below. */
export function pblCaseLayer(key: string, layer: Sq1Layer): number[] | null {
  const c = pblCase(key);
  const top = c && topLayerFromSides(c.sides);
  if (!top) return null;
  return layer === "top" ? top : topLayerToBottom(top, true);
}

/** A PBL's name from its two layers, Makanaming style: top/bottom, e.g. `Jm/Al`. */
export const pblName = (top: string, bottom: string): string => `${top}/${bottom}`;

/**
 * Whether a puzzle whose top and bottom layers are these PBL cases has
 * parity (null if either isn't a case): the top's parity XOR the bottom's.
 * That's the whole puzzle's parity (its 8 corners' and 8 edges' orders
 * together, against solved), which no move that stays in cube shape changes
 * and which the middle layer has nothing to do with; sq1.test.ts checks this
 * on the puzzle model. So it's known from the two picks alone, whether CSP
 * was traced (or mistraced) or not.
 */
export function pblParity(top: string, bottom: string): boolean | null {
  const a = pblCase(top);
  const b = pblCase(bottom);
  return a && b ? a.parity !== b.parity : null;
}

// ---------------------------------------------------------------------------
// OBL

export interface OblCase {
  /** The OBL Trainer's name for the layer, also the key. `oriented` is a layer that's all one color. */
  key: string;
  /**
   * The layer clockwise from its back-left corner (seen from that layer's own
   * face): corner, edge, corner, … as `U` (a top-colored corner), `u` (a
   * top-colored edge), `D` or `d` (bottom-colored). A pattern and its colors
   * swapped are the same case, except for the T and tie cases, whose name says
   * which color makes the shape: black is the top color (black on a black-top
   * Square-1).
   */
  pattern: string;
}

/** OBL layer cases: the OBL Trainer's names, plus `oriented`. */
export const OBL_CASES: readonly OblCase[] = [
  { key: "oriented", pattern: "UuUuUuUu" },
  // Only corners in the wrong layer
  { key: "1c", pattern: "DdUdDdDd" },
  { key: "cadj", pattern: "DdUdUdDd" },
  { key: "copp", pattern: "DdUdDdUd" },
  { key: "3c", pattern: "DdUdUdUd" },
  // Only edges in the wrong layer (4e: all the corners one color and all the edges the other)
  { key: "4e", pattern: "UdUdUdUd" },
  { key: "3e", pattern: "DdDuDuDu" },
  { key: "line", pattern: "DdDuDdDu" },
  { key: "L", pattern: "DdDuDuDd" },
  { key: "1e", pattern: "DdDuDdDd" },
  // Both
  { key: "left pair", pattern: "DdDuUdDd" },
  { key: "right pair", pattern: "DdUuDdDd" },
  { key: "left arrow", pattern: "DdUdDdDu" },
  { key: "right arrow", pattern: "DdUdDuDd" },
  { key: "gem", pattern: "DdDuUuDd" },
  { key: "left knight", pattern: "UdDdDuDu" },
  { key: "right knight", pattern: "DdUuDuDd" },
  { key: "left axe", pattern: "UuDdDuDd" },
  { key: "right axe", pattern: "DuUdDuDd" },
  { key: "squid", pattern: "DdUdDuDu" },
  { key: "left thumb", pattern: "DuDdDuUu" },
  { key: "right thumb", pattern: "DuDuUuDd" },
  { key: "left bunny", pattern: "DuDdUuDu" },
  { key: "right bunny", pattern: "DuDuDuUd" },
  { key: "shell", pattern: "DdUuUdDd" },
  { key: "left bird", pattern: "UdUdDdDu" },
  { key: "right bird", pattern: "DdUdUuDd" },
  { key: "hazard", pattern: "UdUdDuDd" },
  { key: "left kite", pattern: "DdUuUuDd" },
  { key: "right kite", pattern: "UdDdDuUu" },
  { key: "left cut", pattern: "DuUdUdDu" },
  { key: "right cut", pattern: "DdUdUuDu" },
  { key: "black T", pattern: "DdUuUdDu" },
  { key: "white T", pattern: "UuDdDuUd" },
  { key: "left N", pattern: "UdDuUdDu" },
  { key: "right N", pattern: "UuDdUuDd" },
  { key: "black tie", pattern: "UdDuUuDd" },
  { key: "white tie", pattern: "DuUdDdUu" },
  { key: "left yoshi", pattern: "DdUuDdUd" },
  { key: "right yoshi", pattern: "UdDdUdDu" },
];

const OBL_BY_KEY = new Map(OBL_CASES.map((c) => [c.key, c]));
export const oblCase = (key: string): OblCase | undefined => OBL_BY_KEY.get(key);

/** Whether a case's name says which color makes its shape, so swapping colors gives a different case. */
const colorNamed = (key: string) => /^(black|white) /.test(key);
const swapColors = (pattern: string) => pattern.replace(/[UuDd]/g, (c) => ({ U: "D", u: "d", D: "U", d: "u" })[c]!);
const turns = (pattern: string) => [0, 2, 4, 6].map((n) => pattern.slice(n) + pattern.slice(0, n));

let oblByPattern: Map<string, OblCase> | undefined;
function oblIndex(): Map<string, OblCase> {
  if (!oblByPattern) {
    oblByPattern = new Map();
    for (const c of OBL_CASES) {
      for (const pattern of [...turns(c.pattern), ...(colorNamed(c.key) ? [] : turns(swapColors(c.pattern)))]) {
        oblByPattern.set(pattern, c);
      }
    }
  }
  return oblByPattern;
}

/** A layer's orientation pattern (see `OblCase.pattern`), clockwise from a corner, or null if it isn't in cube shape. */
export function oblPatternOfLayer(layer: readonly number[]): string | null {
  const pieces = cubeShapePieces(layer);
  if (!pieces) return null;
  return pieces.map((wedge, i) => (isTopWedge(wedge) ? "U" : "D")[i % 2 === 0 ? "toUpperCase" : "toLowerCase"]()).join("");
}

/** The OBL case of a layer (wedges by slot), or null if it isn't in cube shape. A bottom layer is read as seen from below. */
export function oblCaseOfLayer(layer: readonly number[]): OblCase | null {
  const pattern = oblPatternOfLayer(layer);
  return pattern === null ? null : oblCaseOfPattern(pattern);
}

/** The OBL case of a pattern (any turn of it), or null for something that isn't a pattern. */
export const oblCaseOfPattern = (pattern: string): OblCase | null => oblIndex().get(pattern) ?? null;

/**
 * A layer to draw for an OBL case (wedges by slot): top-colored pieces are top
 * pieces and bottom-colored ones bottom pieces, so drawing the faces' colors
 * shows which pieces belong to the layer. The bottom looks the same from below
 * as the top does from above.
 */
export function oblCaseLayer(key: string, layer: Sq1Layer): number[] | null {
  const c = oblCase(key);
  if (!c) return null;
  // Unless the name gives the colors (T and tie), most pieces are drawn as the
  // layer's own (top-colored on the top, bottom-colored on the bottom); half
  // and half is drawn as written on the top, and swapped on the bottom.
  let pattern = c.pattern;
  if (!colorNamed(c.key)) {
    const own = layer === "top" ? "U" : "D";
    const owned = [...pattern].filter((piece) => piece.toUpperCase() === own).length;
    if (owned < 4 || (owned === 4 && layer === "bottom")) pattern = swapColors(pattern);
  }
  const spare = { U: [3, 6, 9, 0], u: [5, 8, 11, 2], D: [13, 16, 19, 22], d: [12, 15, 18, 21] };
  const top: number[] = [];
  // From the back-left corner (slot 3), clockwise.
  [3, 5, 6, 8, 9, 11, 0, 2].forEach((slot, i) => {
    const wedge = spare[pattern[i] as keyof typeof spare].shift()!;
    top[slot] = wedge;
    if (i % 2 === 0) top[slot + 1] = wedge + 1;
  });
  return layer === "top" ? top : topLayerToBottom(top, false);
}

/**
 * OBL pairs and their slicer counts (the OBL Trainer's groups). A pair is
 * named after its two layers in either order; pairs of left/right (or
 * black/white) layers are good or bad, see `GOOD_WHEN_SAME`.
 */
const OBL_PAIRS: Record<number, string[]> = {
  1: ["good kite/kite"],
  2: ["copp/copp", "line/line", "good thumb/thumb", "good pair/pair", "good N/N"],
  3: [
    "good arrow/pair", "good arrow/arrow", "gem/axe", "good knight/axe", "good bunny/bunny", "good yoshi/bird", "yoshi/shell",
    "good kite/cut", "good kite/N", "good cut/cut", "good T/T", "good T/tie", "good tie/tie",
  ],
  4: [
    "cadj/cadj", "4e/4e", "L/L", "bad pair/pair", "bad arrow/pair", "bad arrow/arrow", "gem/gem", "gem/knight", "gem/squid",
    "good knight/knight", "bad knight/axe", "squid/axe", "squid/knight", "good thumb/bunny", "bad thumb/bunny", "shell/shell",
    "shell/bird", "shell/hazard", "good bird/bird", "bird/hazard", "bad yoshi/bird", "yoshi/hazard", "kite/T", "bad kite/N",
    "kite/tie", "cut/T", "good cut/N", "cut/tie", "bad T/T", "bad T/tie", "bad N/N", "bad tie/tie",
  ],
  5: [
    "1c/1c", "cadj/copp", "3c/3c", "3e/3e", "L/line", "1e/1e", "bad knight/knight", "good axe/axe", "bad axe/axe", "squid/squid",
    "bad thumb/thumb", "bad bunny/bunny", "bad bird/bird", "hazard/hazard", "good yoshi/yoshi", "bad yoshi/yoshi", "bad kite/kite",
    "bad cut/N", "T/N", "tie/N",
  ],
  6: ["bad kite/cut", "bad cut/cut"],
};

/** For pairs that are good or bad: whether it's good when both layers are the same side (left and left, black and black). */
const GOOD_WHEN_SAME: Record<string, boolean> = {
  "pair/pair": true, "arrow/pair": false, "arrow/arrow": true, "knight/knight": false, "knight/axe": true, "axe/axe": true,
  "thumb/thumb": true, "thumb/bunny": false, "bunny/bunny": true, "bird/bird": false, "yoshi/bird": true, "yoshi/yoshi": true,
  "kite/kite": true, "kite/cut": true, "kite/N": false, "cut/N": true, "cut/cut": true, "N/N": true,
  "T/T": true, "T/tie": true, "tie/tie": true,
};

const SLICERS = new Map(Object.entries(OBL_PAIRS).flatMap(([slicers, names]) => names.map((name): [string, number] => [name, Number(slicers)])));
const BASE_PAIRS = new Set([...SLICERS.keys()].map((name) => name.replace(/^(good|bad) /, "")));

export interface OblPair {
  /** E.g. `good kite/cut` or `gem/squid`; `skip` when both layers are oriented. */
  name: string;
  /** How many slices the OBL Trainer counts for the pair (0 for a skip). */
  slicers: number;
}

/**
 * The OBL pair of a top and a bottom layer case, for grouping stats, or null
 * if the two can't go together (their colors don't add up to a whole puzzle).
 */
export function oblPair(top: string, bottom: string): OblPair | null {
  if (!oblCase(top) || !oblCase(bottom)) return null;
  if (top === "oriented" || bottom === "oriented") return top === bottom ? { name: "skip", slicers: 0 } : null;
  const split = (key: string) => /^(?:(left|right|black|white) )?(.+)$/.exec(key)!.slice(1) as [string | undefined, string];
  const [topSide, topBase] = split(top);
  const [bottomSide, bottomBase] = split(bottom);
  const base = [`${topBase}/${bottomBase}`, `${bottomBase}/${topBase}`].find((name) => BASE_PAIRS.has(name));
  if (!base) return null;
  const goodWhenSame = GOOD_WHEN_SAME[base];
  const name = goodWhenSame === undefined ? base : `${(topSide === bottomSide) === goodWhenSame ? "good" : "bad"} ${base}`;
  const slicers = SLICERS.get(name);
  return slicers === undefined ? null : { name, slicers };
}

// ---------------------------------------------------------------------------
// As case sets (see sets.ts)
//
// Probabilities are for a random puzzle in cube shape. PBL: a layer's 4
// corners and 4 edges are in any of the 24 × 24 orders alike (Square-1 has
// no rule tying the corners' parity to the edges'), so a case's share is how
// many of the 576 it covers, and the two layers are independent. OBL: each
// layer holds 4 of the 8 corners and 4 of the 8 edges, any alike: a pattern
// with k top-colored corners and j top-colored edges comes up C(4,k)·C(4,j)
// times in 4,900 (70 ways for the corners × 70 for the edges), and a top
// pattern goes with each bottom pattern holding the rest of the pieces
// equally often, so each such pair of patterns is 1 in 4,900.

/** Every order of 0…n-1. */
function orders(n: number): number[][] {
  if (n === 0) return [[]];
  return orders(n - 1).flatMap((rest) => Array.from({ length: n }, (_, i) => [...rest.slice(0, i), n - 1, ...rest.slice(i)]));
}

/** The top layer with these corners and edges (0–3 each, in slot order) in its four places. */
function topLayerOf(corners: readonly number[], edges: readonly number[]): number[] {
  return corners.flatMap((corner, i) => [3 * corner, 3 * corner + 1, 3 * edges[i] + 2]);
}

/** Each PBL case's share of the 576 orders of a layer. */
const PBL_SHARES = new Map<string, number>();
for (const corners of orders(4)) {
  for (const edges of orders(4)) {
    const found = pblCaseOfLayer(topLayerOf(corners, edges))!;
    PBL_SHARES.set(found.key, (PBL_SHARES.get(found.key) ?? 0) + 1 / 576);
  }
}
const pblProbability = (key: string) => PBL_SHARES.get(key) ?? 0;

/** Every orientation pattern of a layer, clockwise from a corner, with its case and how many top-colored corners and edges it has. */
const ALL_PATTERNS = Array.from({ length: 256 }, (_, bits) => {
  const pattern = Array.from({ length: 8 }, (_, i) => ((bits >> i) & 1 ? "U" : "D")[i % 2 === 0 ? "toUpperCase" : "toLowerCase"]()).join("");
  return { key: oblCaseOfPattern(pattern)!.key, corners: pattern.split("U").length - 1, edges: pattern.split("u").length - 1 };
});
const CHOOSE_4 = [1, 4, 6, 4, 1];

/** Each OBL layer case's and pair's share of random puzzles. */
const OBL_LAYER_SHARES = new Map<string, number>();
const OBL_PAIR_SHARES = new Map<string, number>();
for (const top of ALL_PATTERNS) {
  OBL_LAYER_SHARES.set(top.key, (OBL_LAYER_SHARES.get(top.key) ?? 0) + (CHOOSE_4[top.corners] * CHOOSE_4[top.edges]) / 4900);
  for (const bottom of ALL_PATTERNS) {
    if (top.corners + bottom.corners !== 4 || top.edges + bottom.edges !== 4) continue;
    const name = oblPair(top.key, bottom.key)!.name;
    OBL_PAIR_SHARES.set(name, (OBL_PAIR_SHARES.get(name) ?? 0) + 1 / 4900);
  }
}

export const SQ1_PBL_GROUPS: readonly CaseGroup[] = [
  { id: "skip", name: "Solved" },
  { id: "ep", name: "Corners solved" },
  { id: "ep-parity", name: "Corners solved, parity" },
  { id: "adj", name: "Adjacent corner swap" },
  { id: "adj-parity", name: "Adjacent corner swap, parity" },
  { id: "diag", name: "Diagonal corner swap" },
  { id: "diag-parity", name: "Diagonal corner swap, parity" },
];

export const SQ1_OBL_GROUPS: readonly CaseGroup[] = [
  { id: "skip", name: "Oriented" },
  { id: "corners", name: "Only corners" },
  { id: "edges", name: "Only edges" },
  { id: "both", name: "Corners and edges" },
];

/** An OBL case's group (see the comments in OBL_CASES). */
const oblGroup = (key: string) =>
  key === "oriented" ? "skip" : ["1c", "cadj", "copp", "3c"].includes(key) ? "corners" : ["4e", "3e", "line", "L", "1e"].includes(key) ? "edges" : "both";

export const SQ1_PBL_SET: CaseSet = {
  id: "sq1-pbl",
  name: "PBL",
  puzzle: "square1",
  picture: "permutation",
  typeHint: "Jm",
  groups: SQ1_PBL_GROUPS,
  cases: PBL_CASES.map((c): CaseDef => ({
    id: sq1CaseId("sq1-pbl", c.key),
    key: c.key,
    name: c.key === "-" ? "Solved (-)" : c.key,
    ...(c.pll && c.pll !== "solved" ? { nickname: `3×3 ${c.pll}` } : {}),
    ...(c.pll && c.pll !== "solved" && c.pll !== c.key ? { aliases: [c.pll] } : {}),
    group: c.key === "-" ? "skip" : `${c.group.toLowerCase()}${c.parity ? "-parity" : ""}`,
    probability: pblProbability(c.key),
    alg: "",
  })),
  pair: (top, bottom) => (pblCase(top) && pblCase(bottom) ? { name: pblName(top, bottom), probability: pblProbability(top) * pblProbability(bottom) } : null),
  parity: pblParity,
};

export const SQ1_OBL_SET: CaseSet = {
  id: "sq1-obl",
  name: "OBL",
  puzzle: "square1",
  picture: "orientation",
  typeHint: "lkite",
  groups: SQ1_OBL_GROUPS,
  cases: OBL_CASES.map((c): CaseDef => ({
    id: sq1CaseId("sq1-obl", c.key),
    key: c.key,
    name: c.key === "oriented" ? "Oriented" : c.key,
    group: oblGroup(c.key),
    probability: OBL_LAYER_SHARES.get(c.key) ?? 0,
    alg: "",
  })),
  pair: (top, bottom): CasePair | null => {
    const pair = oblPair(top, bottom);
    if (!pair) return null;
    const note = pair.slicers > 0 ? { note: `${pair.slicers} ${pair.slicers === 1 ? "slicer" : "slicers"}` } : {};
    return { name: pair.name, probability: OBL_PAIR_SHARES.get(pair.name) ?? 0, ...note };
  },
};
