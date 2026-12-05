import { describe, expect, it } from "vitest";
import { isEdgeWedge, layerPieces, solvedSquare1, square1State, type Square1State } from "../square1";
import {
  OBL_CASES, oblCaseLayer, oblCaseOfLayer, oblCaseOfPattern, oblPair, oblPatternOfLayer,
  PBL_CASES, pblCase, pblCaseLayer, pblCaseOfLayer, pblParity, SQ1_OBL_SET, SQ1_PBL_SET, topLayerFromSides,
} from "./sq1";

/** Every arrangement of a list. */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/** Whether a permutation of 0…n-1 is odd. */
function odd(perm: readonly number[]): boolean {
  let swaps = 0;
  for (let i = 0; i < perm.length; i++) for (let j = i + 1; j < perm.length; j++) if (perm[i] > perm[j]) swaps++;
  return swaps % 2 === 1;
}

/** A top layer with the given corners (0–3: front-left, back-left, back-right, front-right) and edges (0–3: left, back, right, front) in its four places. */
function topLayer(corners: readonly number[], edges: readonly number[]): number[] {
  const layer: number[] = [];
  for (let i = 0; i < 4; i++) {
    layer[3 * i] = 3 * corners[i];
    layer[3 * i + 1] = 3 * corners[i] + 1;
    layer[3 * i + 2] = 3 * edges[i] + 2;
  }
  return layer;
}

/** Where a layer's corners are, up to turning the layer and the solved layer's own turn: solved, two next to each other swapped, or two across swapped. */
function cornerGroup(corners: readonly number[]): "EP" | "Adj" | "Diag" {
  const key = (perm: readonly number[]) => {
    let best = "";
    for (let turn = 0; turn < 4; turn++) {
      for (let auf = 0; auf < 4; auf++) {
        const k = perm.map((_, i) => (perm[(i + turn) % 4] + auf) % 4).join("");
        if (best === "" || k < best) best = k;
      }
    }
    return best;
  };
  if (key(corners) === key([0, 1, 2, 3])) return "EP";
  return key(corners) === key([2, 1, 0, 3]) ? "Diag" : "Adj";
}

describe("Square-1 PBL cases", () => {
  it("names every layer permutation exactly once: 44 cases, 22 of them parity", () => {
    const seen = new Map<string, number>();
    for (const corners of permutations([0, 1, 2, 3])) {
      for (const edges of permutations([0, 1, 2, 3])) {
        const found = pblCaseOfLayer(topLayer(corners, edges));
        expect(found).not.toBeNull();
        expect(found!.parity).toBe(odd(corners) !== odd(edges));
        expect(found!.group).toBe(cornerGroup(corners));
        seen.set(found!.key, (seen.get(found!.key) ?? 0) + 1);
      }
    }
    expect(seen.size).toBe(44);
    expect(PBL_CASES).toHaveLength(44);
    expect(PBL_CASES.filter((c) => c.parity)).toHaveLength(22);
    expect(PBL_CASES.filter((c) => c.pll)).toHaveLength(22);
    expect(PBL_CASES.every((c) => Boolean(c.pll) === !c.parity)).toBe(true);
  });

  it("reads each case's own picture back as that case, on the top and on the bottom", () => {
    for (const c of PBL_CASES) {
      expect(pblCaseOfLayer(topLayerFromSides(c.sides)!)?.key).toBe(c.key);
      expect(pblCaseOfLayer(pblCaseLayer(c.key, "top")!)?.key).toBe(c.key);
      expect(pblCaseOfLayer(pblCaseLayer(c.key, "bottom")!)?.key).toBe(c.key);
    }
  });

  it("pairs mirror-image cases: l with r, a with m (o with a for G perms)", () => {
    const mirror = (sides: string) => {
      // Reflect left-right: read the picture anticlockwise from the back-right corner's back side, swapping L and R.
      const swapped = [...sides].map((s) => ({ L: "R", R: "L" })[s] ?? s);
      return [2, 1, 0, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((i) => swapped[i]).join("");
    };
    const pairs: Record<string, string> = {
      Ur: "Ul", Ol: "Or", Ja: "Jm", Ar: "Al", Rr: "Rl", Gal: "Gar", Gor: "Gol",
      Ba: "Bm", Da: "Dm", Ka: "Km", Pr: "Pl", Cl: "Cr", Na: "Nm", Sa: "Sm",
    };
    for (const c of PBL_CASES) {
      const mirrored = pblCaseOfLayer(topLayerFromSides(mirror(c.sides))!)!.key;
      const expected = pairs[c.key] ?? Object.keys(pairs).find((key) => pairs[key] === c.key) ?? c.key;
      expect(mirrored, c.key).toBe(expected);
    }
  });

  it("reads the bottom as seen from below, like the sheet's examples Jm/Al and Rr/Gor", () => {
    // The Makanaming sheet's two example pictures: top from above, bottom from below (front at the top).
    // Bottom sides go clockwise from the picture's top-left corner's top side; the bottom shows F at the top when solved.
    const bottomFromPicture = (sides: string) => {
      // Seen from below with the front at the top, a solved bottom reads F R B L clockwise: relabel to the top's B R F L.
      const asTop = [...sides].map((s) => ({ F: "B", B: "F" })[s] ?? s).join("");
      const top = topLayerFromSides(asTop)!;
      // Same picture positions on the bottom, bottom pieces.
      const bottom: number[] = [];
      top.forEach((wedge, slot) => { bottom[(slot + 7) % 12] = 12 + ((wedge + 7) % 12); });
      return bottom;
    };
    expect(pblCaseOfLayer(topLayerFromSides("LBBRLLBRRFFF")!)?.key).toBe("Jm");
    expect(pblCaseOfLayer(bottomFromPicture("RFRBRLFBBLLF"))?.key).toBe("Al");
    expect(pblCaseOfLayer(topLayerFromSides("BBRFRBRLFLFL")!)?.key).toBe("Rr");
    expect(pblCaseOfLayer(bottomFromPicture("FLRBBFRFBLRL"))?.key).toBe("Gor");
  });

  it("reads real positions", () => {
    const solved = square1State("")!;
    expect(pblCaseOfLayer(solved.top)?.key).toBe("-");
    expect(pblCaseOfLayer(solved.bottom)?.key).toBe("-");
    // Turning a layer doesn't change its case.
    expect(pblCaseOfLayer(square1State("(3, -3)")!.top)?.key).toBe("-");
    // Out of cube shape, or a layer with pieces of both layers: no PBL case.
    expect(pblCaseOfLayer(square1State("(1, 0)")!.top)?.key).toBe("-");
    expect(pblCaseOfLayer(square1State("/ (3, 3) /")!.top)).toBeNull();
    expect(pblCaseOfLayer(square1State("(1, 0) / (-1, 0)")!.top)).toBeNull();
    expect(pblCase("Jm")?.pll).toBe("Ja");
  });
});

describe("Square-1 OBL cases", () => {
  it("names every orientation pattern exactly once, and uses every name", () => {
    const used = new Set<string>();
    for (let bits = 0; bits < 256; bits++) {
      const pattern = Array.from({ length: 8 }, (_, i) => ((bits >> i) & 1 ? "U" : "D")[i % 2 === 0 ? "toUpperCase" : "toLowerCase"]()).join("");
      const found = OBL_CASES.filter((c) => [0, 2, 4, 6].some((n) => {
        const turned = pattern.slice(n) + pattern.slice(0, n);
        const swapped = turned.replace(/[UuDd]/g, (x) => ({ U: "D", u: "d", D: "U", d: "u" })[x]!);
        return c.pattern === turned || (!/^(black|white) /.test(c.key) && c.pattern === swapped);
      }));
      expect(found, pattern).toHaveLength(1);
      expect(oblCaseOfPattern(pattern)?.key).toBe(found[0].key);
      used.add(found[0].key);
    }
    expect(used.size).toBe(OBL_CASES.length);
    expect(OBL_CASES).toHaveLength(40);
  });

  it("reads each case's picture back as that case, on the top and on the bottom", () => {
    for (const c of OBL_CASES) {
      for (const layer of ["top", "bottom"] as const) {
        const wedges = oblCaseLayer(c.key, layer)!;
        expect(new Set(wedges).size).toBe(12);
        expect(oblCaseOfLayer(wedges)?.key).toBe(c.key);
      }
      // Drawn on the bottom, a case's own pieces are the bottom ones (but T and tie keep their colors).
      const top = oblPatternOfLayer(oblCaseLayer(c.key, "top")!)!;
      const bottom = oblPatternOfLayer(oblCaseLayer(c.key, "bottom")!)!;
      const swapped = top.replace(/[UuDd]/g, (x) => ({ U: "D", u: "d", D: "U", d: "u" })[x]!);
      const expected = /^(black|white) /.test(c.key) ? top : swapped;
      expect([0, 2, 4, 6].map((n) => expected.slice(n) + expected.slice(0, n))).toContain(bottom);
    }
  });

  it("reads real positions", () => {
    const state = square1State("(1, 0) / (-1, 0) / (0, 3) /")!;
    // Whatever the case, the two layers' colors add up to the whole puzzle.
    const top = oblPatternOfLayer(state.top);
    const bottom = oblPatternOfLayer(state.bottom);
    if (top && bottom) expect(oblPair(oblCaseOfPattern(top)!.key, oblCaseOfPattern(bottom)!.key)).not.toBeNull();
    expect(oblCaseOfLayer(square1State("")!.top)?.key).toBe("oriented");
    expect(oblCaseOfLayer(square1State("/ (3, 3) /")!.top)).toBeNull();
  });

  it("names every pair of layers that can go together, and only those", () => {
    const patterns = Array.from({ length: 256 }, (_, bits) =>
      Array.from({ length: 8 }, (_, i) => ((bits >> i) & 1 ? "U" : "D")[i % 2 === 0 ? "toUpperCase" : "toLowerCase"]()).join(""));
    const count = (pattern: string, piece: string) => [...pattern].filter((p) => p === piece).length;
    const names = new Set<string>();
    for (const top of patterns) {
      for (const bottom of patterns) {
        const fits = count(top, "U") + count(bottom, "U") === 4 && count(top, "u") + count(bottom, "u") === 4;
        const pair = oblPair(oblCaseOfPattern(top)!.key, oblCaseOfPattern(bottom)!.key);
        if (fits) {
          expect(pair, `${top}/${bottom}`).not.toBeNull();
          names.add(pair!.name);
        }
      }
    }
    // 73 named pairs and the skip.
    expect(names.size).toBe(74);
    expect(oblPair("1c", "3c")).toBeNull();
    expect(oblPair("oriented", "kite")).toBeNull();
  });

  it("calls pairs good or bad by their sides", () => {
    expect(oblPair("left kite", "left kite")).toEqual({ name: "good kite/kite", slicers: 1 });
    expect(oblPair("left kite", "right kite")).toEqual({ name: "bad kite/kite", slicers: 5 });
    expect(oblPair("right cut", "left kite")).toEqual({ name: "bad kite/cut", slicers: 6 });
    expect(oblPair("left kite", "right N")).toEqual({ name: "good kite/N", slicers: 3 });
    expect(oblPair("black T", "white tie")).toEqual({ name: "bad T/tie", slicers: 4 });
    expect(oblPair("shell", "left yoshi")).toEqual({ name: "yoshi/shell", slicers: 3 });
    expect(oblPair("white T", "left kite")).toEqual({ name: "kite/T", slicers: 4 });
    expect(oblPair("oriented", "oriented")).toEqual({ name: "skip", slicers: 0 });
  });
});

describe("Square-1 case probabilities", () => {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

  it("PBL: each case's share of the 576 orders of a layer", () => {
    const counts = new Map<string, number>();
    for (const corners of permutations([0, 1, 2, 3])) {
      for (const edges of permutations([0, 1, 2, 3])) {
        const key = pblCaseOfLayer(topLayer(corners, edges))!.key;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    for (const def of SQ1_PBL_SET.cases) expect(def.probability, def.key).toBeCloseTo(counts.get(def.key)! / 576, 12);
    expect(sum(SQ1_PBL_SET.cases.map((c) => c.probability))).toBeCloseTo(1, 12);
    // As on a 3×3, where a PLL's share of 288 is twice its share here: 1/18 → 1/36, H 1/72 → 1/144.
    expect(SQ1_PBL_SET.cases.find((c) => c.key === "Ja")!.probability).toBeCloseTo(1 / 36, 12);
    expect(SQ1_PBL_SET.cases.find((c) => c.key === "H")!.probability).toBeCloseTo(1 / 144, 12);
    expect(SQ1_PBL_SET.cases.find((c) => c.key === "-")!.probability).toBeCloseTo(1 / 144, 12);
    expect(SQ1_PBL_SET.pair!("Jm", "Al")!.probability).toBeCloseTo(1 / 36 / 36, 12);
  });

  it("OBL: each case's and pair's share, over every way the 8 corners and 8 edges fill the slots", () => {
    // Corners 0–3 (and edges 0–3) are top pieces. Each of the 8! orders of the corners gives the top's
    // four corner colors and the bottom's; the same for the edges, independently.
    const colorsOf = (perm: number[]) => `${perm.slice(0, 4).map((p) => (p < 4 ? "U" : "D")).join("")}|${perm.slice(4).map((p) => (p < 4 ? "U" : "D")).join("")}`;
    const split = new Map<string, number>();
    const all = permutations([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const perm of all) split.set(colorsOf(perm), (split.get(colorsOf(perm)) ?? 0) + 1);
    const interleave = (corners: string, edges: string) => [...corners].map((c, i) => c + edges[i].toLowerCase()).join("");
    const layer = new Map<string, number>();
    const pair = new Map<string, number>();
    for (const [corners, cornerWays] of split) {
      for (const [edges, edgeWays] of split) {
        const [topC, bottomC] = corners.split("|");
        const [topE, bottomE] = edges.split("|");
        const share = (cornerWays / all.length) * (edgeWays / all.length);
        const top = oblCaseOfPattern(interleave(topC, topE))!.key;
        const bottom = oblCaseOfPattern(interleave(bottomC, bottomE))!.key;
        layer.set(top, (layer.get(top) ?? 0) + share);
        const p = SQ1_OBL_SET.pair!(top, bottom)!;
        pair.set(p.name, (pair.get(p.name) ?? 0) + share);
      }
    }
    for (const def of SQ1_OBL_SET.cases) expect(def.probability, def.key).toBeCloseTo(layer.get(def.key)!, 12);
    expect(sum(SQ1_OBL_SET.cases.map((c) => c.probability))).toBeCloseTo(1, 12);
    expect(pair.size).toBe(74);
    expect(sum([...pair.values()])).toBeCloseTo(1, 12);
    // Each pair's probability, through a top and bottom that make it.
    for (const top of OBL_CASES) {
      for (const bottom of OBL_CASES) {
        const p = SQ1_OBL_SET.pair!(top.key, bottom.key);
        if (p) expect(p.probability, p.name).toBeCloseTo(pair.get(p.name)!, 12);
      }
    }
    // The skip: each layer all one color, 2 ways in 70 × 70.
    expect(SQ1_OBL_SET.pair!("oriented", "oriented")!.probability).toBeCloseTo(2 / 4900, 12);
  });
});

// The parity PBL counts, checked on the puzzle model (square1.ts): a puzzle in
// cube shape has parity when the order of its 8 corners and the order of its 8
// edges (every place on both layers, against solved) aren't both even or both
// odd. Reading each layer from a different corner turns 4 corners and 4 edges
// around at once, which changes neither answer, so this is well defined.
describe("Square-1 parity", () => {
  /** Whether a wedge starts a piece: an edge, or a corner's first half (see square1.ts). */
  const startsPiece = (wedge: number) => isEdgeWedge(wedge) || (wedge < 12 ? wedge % 3 === 0 : wedge % 3 === 1);
  /** Whether "/" can be done: no corner across the cut, which runs through slots 0 and 6 of each layer. */
  const sliceable = (state: Square1State) => [state.top[0], state.top[6], state.bottom[0], state.bottom[6]].every(startsPiece);
  /** A layer's pieces (first wedges) clockwise from its first corner, or null if it isn't in cube shape. */
  const squarePieces = (layer: number[]) => {
    const pieces = layerPieces(layer);
    if (pieces.length !== 8) return null;
    const start = pieces.findIndex((p) => p.wedges.length === 2);
    const ordered = [...pieces.slice(start), ...pieces.slice(0, start)];
    return ordered.every((p, i) => p.wedges.length === (i % 2 === 0 ? 2 : 1)) ? ordered.map((p) => p.wedges[0]) : null;
  };
  const SOLVED = solvedSquare1();
  const solvedOrder = [...squarePieces(SOLVED.top)!, ...squarePieces(SOLVED.bottom)!];
  const evens = <T,>(list: T[]) => list.filter((_, i) => i % 2 === 0);
  const odds = <T,>(list: T[]) => list.filter((_, i) => i % 2 === 1);
  /** The whole puzzle's parity, or null if it isn't in cube shape. */
  const pieceParity = (state: Square1State): boolean | null => {
    const top = squarePieces(state.top);
    const bottom = squarePieces(state.bottom);
    if (!top || !bottom) return null;
    const order = [...top, ...bottom];
    const corners = evens(order).map((w) => evens(solvedOrder).indexOf(w));
    const edges = odds(order).map((w) => odds(solvedOrder).indexOf(w));
    return odd(corners) !== odd(edges);
  };
  const turn = (layer: number[], amount: number) => layer.map((_, i) => layer[(((i - amount) % 12) + 12) % 12]);
  // "/" as square1State does it.
  const slash = (s: Square1State): Square1State => ({
    top: [...s.top.slice(0, 6), ...s.bottom.slice(0, 6)],
    bottom: [...s.top.slice(6), ...s.bottom.slice(6)],
    middleFlipped: !s.middleFlipped,
  });
  /** Every (top, bottom) turn of a position, then "/", where "/" can be done. */
  const nextPositions = (state: Square1State) => {
    const out: Square1State[] = [];
    for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
      const turned = { ...state, top: turn(state.top, a), bottom: turn(state.bottom, b) };
      if (sliceable(turned)) out.push(slash(turned));
    }
    return out;
  };
  // A seeded random walk, so the test is the same each run.
  let seed = 12345;
  const random = (n: number) => {
    // xorshift32, in 32-bit integers (a plain multiply loses its low bits past 2^53).
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % n;
  };

  it("matches square1State on a real scramble's slashes", () => {
    const state = square1State("(1,0)/(2,-1)/(0,3)/")!;
    expect(sliceable(square1State("(1,0)")!)).toBe(true);
    expect(sliceable(square1State("(2,0)")!)).toBe(false);
    expect(state.middleFlipped).toBe(true);
  });

  it("no move that keeps cube shape changes it, whether or not the middle layer flips", () => {
    let state = SOLVED;
    const seen = new Set<string>();
    let moves = 0;
    for (let step = 0; step < 3000; step++) {
      const before = pieceParity(state)!;
      // Every cube-shape-to-cube-shape "/" from here (with the layers turned any way, 1/12 off included), all checked.
      const stay = nextPositions(state).filter((next) => pieceParity(next) !== null);
      expect(stay.length).toBeGreaterThan(0);
      for (const next of stay) expect(pieceParity(next)).toBe(before);
      moves += stay.length;
      state = stay[random(stay.length)];
      seen.add(`${pieceParity(state)}/${state.middleFlipped}`);
    }
    expect(moves).toBeGreaterThan(10_000);
    // The middle ends up both ways, the parity never moves from solved's.
    expect([...seen].toSorted()).toEqual(["false/false", "false/true"]);
  });

  it("can be either after leaving cube shape (what CSP is for), with the middle layer either way", () => {
    let state = SOLVED;
    const seen = new Set<string>();
    for (let step = 0; step < 100_000 && seen.size < 4; step++) {
      const moves = nextPositions(state);
      state = moves[random(moves.length)];
      const parity = pieceParity(state);
      if (parity !== null) seen.add(`${parity}/${state.middleFlipped}`);
    }
    expect([...seen].toSorted()).toEqual(["false/false", "false/true", "true/false", "true/true"]);
  });

  it("is the top layer's PBL parity XOR the bottom's, every case against every case", () => {
    const orders4 = permutations([0, 1, 2, 3]);
    /** The same arrangement as topLayer's, on the bottom with the bottom's pieces. */
    const bottomLayer = (corners: number[], edges: number[]) => {
      const out: number[] = [];
      topLayer(corners, edges).forEach((wedge, slot) => { out[(slot + 7) % 12] = 12 + ((wedge + 7) % 12); });
      return out;
    };
    const solvedBottom = bottomLayer([0, 1, 2, 3], [0, 1, 2, 3]);
    expect(solvedBottom).toEqual(SOLVED.bottom);
    // One layer for each PBL case on each side, found among all 576 orders.
    const byCase = (make: (c: number[], e: number[]) => number[]) => {
      const found = new Map<string, number[]>();
      for (const c of orders4) for (const e of orders4) {
        const layer = make(c, e);
        found.set(pblCaseOfLayer(layer)!.key, layer);
      }
      return found;
    };
    const tops = byCase(topLayer);
    const bottoms = byCase(bottomLayer);
    expect(tops.size).toBe(44);
    expect(bottoms.size).toBe(44);
    let checked = 0;
    for (const [topKey, top] of tops) for (const [bottomKey, bottom] of bottoms) {
      // Each layer turned any way (by whole pieces or 1/12 off, still cube shape), the middle either way.
      const state = { top: turn(top, random(12)), bottom: turn(bottom, random(12)), middleFlipped: random(2) === 1 };
      const parity = pieceParity(state)!;
      expect(parity).toBe(pblCase(topKey)!.parity !== pblCase(bottomKey)!.parity);
      expect(pblParity(topKey, bottomKey)).toBe(parity);
      checked++;
    }
    expect(checked).toBe(44 * 44);
    expect(pblParity("Jm", "nope")).toBeNull();
  });
});
