// Checks every case's algorithm with cubing.js: done in reverse to a solved
// cube, it leaves all but the top layer solved and makes exactly its case,
// no two cases are the same, together they cover every last layer, and each
// case's probability is its share of them.
//
// "Its case" is checked against an independent list: csTimer's tables of
// OLL, PLL and COLL cases (cs0x7f/cstimer, scramble_333_edit.js: oll_map,
// pll_map and coll_map), which define each case by its pieces' orientations
// or positions.

import { describe, expect, it } from "vitest";
import { cube3x3x3 } from "cubing/puzzles";
import { KTransformation, type KPuzzle } from "cubing/kpuzzle";
import { invertAlg } from "./cube";
import { CASE_SETS } from "./sets";
import type { CaseDef, CaseSet } from "./types";

const caseDef = (set: CaseSet, key: string): CaseDef => set.cases.find((c) => c.key === key)!;

const kpuzzle: KPuzzle = await cube3x3x3.kpuzzle();

/**
 * csTimer's OLL cases: [edge orientations, corner orientations, weight out of
 * 216, name]. Each is four hex digits, lowest first, for csTimer's positions
 * (edges UR UF UL UB, corners URF UFL ULB UBR): an edge 1 when flipped, a
 * corner's twist 0, 1 or 2 (its top color that many faces clockwise from the top).
 */
const CSTIMER_OLL: [number, number, number, string][] = [
  [0x0000, 0x0000, 1, "skip"], [0x1111, 0x1212, 2, "1"], [0x1111, 0x1122, 4, "2"], [0x1111, 0x0222, 4, "3"], [0x1111, 0x0111, 4, "4"],
  [0x0011, 0x2022, 4, "5"], [0x0011, 0x1011, 4, "6"], [0x0011, 0x2202, 4, "7"], [0x0011, 0x0111, 4, "8"], [0x0011, 0x1110, 4, "9"],
  [0x0011, 0x2220, 4, "10"], [0x0011, 0x0222, 4, "11"], [0x0011, 0x1101, 4, "12"], [0x0101, 0x2022, 4, "13"], [0x0101, 0x0111, 4, "14"],
  [0x0101, 0x0222, 4, "15"], [0x0101, 0x1011, 4, "16"], [0x1111, 0x0102, 4, "17"], [0x1111, 0x0012, 4, "18"], [0x1111, 0x0021, 4, "19"],
  [0x1111, 0x0000, 1, "20"], [0x0000, 0x1212, 2, "21"], [0x0000, 0x1122, 4, "22"], [0x0000, 0x0012, 4, "23"], [0x0000, 0x0021, 4, "24"],
  [0x0000, 0x0102, 4, "25"], [0x0000, 0x0111, 4, "26"], [0x0000, 0x0222, 4, "27"], [0x0011, 0x0000, 4, "28"], [0x0011, 0x0210, 4, "29"],
  [0x0011, 0x2100, 4, "30"], [0x0011, 0x0021, 4, "31"], [0x0011, 0x1002, 4, "32"], [0x0101, 0x0021, 4, "33"], [0x0101, 0x0210, 4, "34"],
  [0x0011, 0x1020, 4, "35"], [0x0011, 0x0102, 4, "36"], [0x0011, 0x2010, 4, "37"], [0x0011, 0x0201, 4, "38"], [0x0101, 0x1020, 4, "39"],
  [0x0101, 0x0102, 4, "40"], [0x0011, 0x1200, 4, "41"], [0x0011, 0x0120, 4, "42"], [0x0011, 0x0012, 4, "43"], [0x0011, 0x2001, 4, "44"],
  [0x0101, 0x0012, 4, "45"], [0x0101, 0x0120, 4, "46"], [0x0011, 0x1221, 4, "47"], [0x0011, 0x1122, 4, "48"], [0x0011, 0x2112, 4, "49"],
  [0x0011, 0x2211, 4, "50"], [0x0101, 0x1221, 4, "51"], [0x0101, 0x1122, 4, "52"], [0x0011, 0x2121, 4, "53"], [0x0011, 0x1212, 4, "54"],
  [0x0101, 0x2121, 2, "55"], [0x0101, 0x1212, 2, "56"], [0x0101, 0x0000, 2, "57"],
];

/**
 * csTimer's PLL cases: [edges, corners, weight out of 72, name]. Four hex
 * digits each, lowest first: the piece at each of csTimer's positions
 * (numbered as above).
 */
const CSTIMER_PLL: [number, number, number, string][] = [
  [0x3210, 0x3210, 1, "skip"], [0x1032, 0x3210, 1, "H"], [0x3102, 0x3210, 4, "Ua"], [0x3021, 0x3210, 4, "Ub"], [0x2301, 0x3210, 2, "Z"],
  [0x3210, 0x3021, 4, "Aa"], [0x3210, 0x3102, 4, "Ab"], [0x3210, 0x2301, 2, "E"], [0x3012, 0x3201, 4, "F"], [0x2130, 0x3021, 4, "Ga"],
  [0x1320, 0x3102, 4, "Gb"], [0x3021, 0x3102, 4, "Gc"], [0x3102, 0x3021, 4, "Gd"], [0x3201, 0x3201, 4, "Ja"], [0x3120, 0x3201, 4, "Jb"],
  [0x1230, 0x3012, 1, "Na"], [0x3012, 0x3012, 1, "Nb"], [0x0213, 0x3201, 4, "Ra"], [0x2310, 0x3201, 4, "Rb"], [0x1230, 0x3201, 4, "T"],
  [0x3120, 0x3012, 4, "V"], [0x3201, 0x3012, 4, "Y"],
];

/**
 * csTimer's COLL cases: [corners, corner orientations, weight out of 156,
 * name], numbered as above. Its three cases with the corners already
 * oriented (O-Adj, O-Diag, O-AUF) aren't here: they're PLLs after an OLL skip.
 */
const CSTIMER_COLL: [number, number, number, string][] = [
  [0x3210, 0x2121, 2, "H-1"], [0x2301, 0x1212, 2, "H-2"], [0x1203, 0x1212, 4, "H-3"], [0x2013, 0x1212, 4, "H-4"],
  [0x3021, 0x1020, 4, "L-1"], [0x1203, 0x0201, 4, "L-2"], [0x2301, 0x0102, 4, "L-3"], [0x3210, 0x1020, 4, "L-4"], [0x3102, 0x1020, 4, "L-5"], [0x2013, 0x0201, 4, "L-6"],
  [0x3210, 0x1122, 4, "Pi-1"], [0x2301, 0x2112, 4, "Pi-2"], [0x1203, 0x1221, 4, "Pi-3"], [0x3102, 0x1122, 4, "Pi-4"], [0x2013, 0x1221, 4, "Pi-5"], [0x3021, 0x1122, 4, "Pi-6"],
  [0x3210, 0x2220, 4, "S-1"], [0x2301, 0x0222, 4, "S-2"], [0x3021, 0x2220, 4, "S-3"], [0x2013, 0x2202, 4, "S-4"], [0x3102, 0x2220, 4, "S-5"], [0x1203, 0x2202, 4, "S-6"],
  [0x1203, 0x1002, 4, "T-1"], [0x3102, 0x2100, 4, "T-2"], [0x2301, 0x0210, 4, "T-3"], [0x3210, 0x2100, 4, "T-4"], [0x2013, 0x1002, 4, "T-5"], [0x3021, 0x2100, 4, "T-6"],
  [0x2301, 0x0120, 4, "U-1"], [0x3210, 0x1200, 4, "U-2"], [0x3021, 0x1200, 4, "U-3"], [0x2013, 0x2001, 4, "U-4"], [0x1203, 0x2001, 4, "U-5"], [0x3102, 0x1200, 4, "U-6"],
  [0x3210, 0x1101, 4, "aS-1"], [0x2301, 0x1110, 4, "aS-2"], [0x3021, 0x1101, 4, "aS-3"], [0x2013, 0x1011, 4, "aS-4"], [0x1203, 0x1011, 4, "aS-5"], [0x3102, 0x1101, 4, "aS-6"],
];

/** csTimer's top-layer positions as cubing.js numbers them (edges UF UR UB UL, corners UFR URB UBL ULF). */
const EDGE_AT = [1, 0, 3, 2];
const CORNER_AT = [0, 3, 2, 1];
const digit = (value: number, i: number) => (value >> (4 * i)) & 0xf;

/** A transformation that changes only the top layer: the piece at each position and its orientation. */
function topLayer(edges: number[], edgeTwists: number[], corners: number[], cornerTwists: number[]): KTransformation {
  const data = structuredClone(kpuzzle.identityTransformation().transformationData);
  for (let i = 0; i < 4; i++) {
    data.EDGES.permutation[i] = edges[i];
    data.EDGES.orientationDelta[i] = edgeTwists[i];
    data.CORNERS.permutation[i] = corners[i];
    data.CORNERS.orientationDelta[i] = cornerTwists[i];
  }
  return new KTransformation(kpuzzle, data);
}

function cstimerOll(edgeTwists: number, cornerTwists: number): KTransformation {
  const eo = [0, 0, 0, 0];
  const co = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    eo[EDGE_AT[i]] = digit(edgeTwists, i);
    co[CORNER_AT[i]] = digit(cornerTwists, i);
  }
  return topLayer([0, 1, 2, 3], eo, [0, 1, 2, 3], co);
}

function cstimerPll(edges: number, corners: number): KTransformation {
  const ep = [0, 0, 0, 0];
  const cp = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    ep[EDGE_AT[i]] = EDGE_AT[digit(edges, i)];
    cp[CORNER_AT[i]] = CORNER_AT[digit(corners, i)];
  }
  return topLayer(ep, [0, 0, 0, 0], cp, [0, 0, 0, 0]);
}

function cstimerColl(corners: number, cornerTwists: number): KTransformation {
  const cp = [0, 0, 0, 0];
  const co = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    cp[CORNER_AT[i]] = CORNER_AT[digit(corners, i)];
    co[CORNER_AT[i]] = digit(cornerTwists, i);
  }
  return topLayer([0, 1, 2, 3], [0, 0, 0, 0], cp, co);
}

const caseState = (def: CaseDef) => kpuzzle.algToTransformation(invertAlg(def.alg));

/** Whether a case leaves the rest of the cube (the first two layers and the centers) solved. */
function restSolved(state: KTransformation): boolean {
  const { EDGES, CORNERS, CENTERS } = kpuzzle.defaultPattern().applyTransformation(state).patternData;
  const home = (orbit: { pieces: number[]; orientation: number[] }, from: number) =>
    orbit.pieces.every((piece, i) => i < from || (piece === i && orbit.orientation[i] === 0));
  return home(EDGES, 4) && home(CORNERS, 4) && CENTERS.pieces.every((piece, i) => piece === i);
}

/**
 * Every top layer a case looks like, turned any way before and after (AUF):
 * for OLL, the orientations only; for PLL, where the pieces are.
 */
function looks(state: KTransformation, what: "orientation" | "permutation"): Set<string> {
  const seen = new Set<string>();
  for (const before of ["", "U", "U2", "U'"]) {
    for (const after of ["", "U", "U2", "U'"]) {
      const { EDGES, CORNERS } = kpuzzle.defaultPattern().applyAlg(before).applyTransformation(state).applyAlg(after).patternData;
      const parts = what === "orientation" ? [EDGES.orientation, CORNERS.orientation] : [EDGES.pieces, CORNERS.pieces];
      seen.add(parts.map((part) => part.slice(0, 4).join("")).join("|"));
    }
  }
  return seen;
}

/** One name for all the ways a case looks: the first of them. */
const canonical = (seen: Set<string>) => [...seen].toSorted()[0];

describe.each([
  { set: CASE_SETS.oll, what: "orientation" as const, reference: CSTIMER_OLL, total: 216, define: cstimerOll },
  { set: CASE_SETS.pll, what: "permutation" as const, reference: CSTIMER_PLL, total: 288, define: cstimerPll },
])("$set.name", ({ set, what, reference, total, define }) => {
  it("has every case once, with a unique id", () => {
    expect(set.cases.map((c) => c.key).toSorted()).toEqual(reference.map(([, , , name]) => name).toSorted());
    expect(new Set(set.cases.map((c) => c.id)).size).toBe(set.cases.length);
    for (const c of set.cases) expect(c.id).toBe(`${set.id}/${c.key}`);
    for (const c of set.cases) expect(set.groups.map((g) => g.id)).toContain(c.group);
  });

  it.each(set.cases.map((c) => [c.name, c] as const))("%s: the algorithm leaves the rest solved and makes the case", (_name, def) => {
    const state = caseState(def);
    expect(restSolved(state)).toBe(true);
    const [edges, corners] = reference.find(([, , , name]) => name === def.key)!;
    expect(canonical(looks(state, what))).toBe(canonical(looks(define(edges, corners), what)));
  });

  it("has no two cases alike, together making every last layer, each as likely as its share of them", () => {
    const shares = set.cases.map((def) => looks(caseState(def), what));
    expect(new Set(shares.map(canonical)).size).toBe(set.cases.length);
    // Distinct cases share no looks, so their sizes adding up to every last layer means none is missing.
    expect(shares.reduce((sum, seen) => sum + seen.size, 0)).toBe(total);
    set.cases.forEach((def, i) => expect(def.probability, def.name).toBeCloseTo(shares[i].size / total, 12));
    // And csTimer agrees.
    for (const [, , weight, name] of reference) {
      expect(set.cases.find((c) => c.key === name)!.probability, name).toBeCloseTo(weight / (set.id === "oll" ? 216 : 72), 12);
    }
  });

  it("has probabilities adding up to 1", () => {
    expect(set.cases.reduce((sum, c) => sum + c.probability, 0)).toBeCloseTo(1, 12);
  });
});

describe("OLL groups", () => {
  // How many top-layer edges each group has oriented, as a check on the groups.
  const orientedEdges = (def: CaseDef) => {
    const { EDGES } = kpuzzle.defaultPattern().applyTransformation(caseState(def)).patternData;
    return EDGES.orientation.slice(0, 4).filter((o) => o === 0).length;
  };
  it.each(CASE_SETS.oll.cases.map((c) => [c.name, c] as const))("%s is in the right kind of group", (_name, def) => {
    const expected = def.group === "skip" || def.group === "cross" ? 4 : def.group === "dot" ? 0 : 2;
    expect(orientedEdges(def)).toBe(expected);
  });
});

describe("COLL", () => {
  const { coll, oll } = CASE_SETS;
  /** csTimer's names as ours: "Pi-3" is Pi3, "aS-2" AS2. */
  const ours = (name: string) => name.replace("-", "").toUpperCase().replace("PI", "Pi");
  /** Every way a case's corners look (where each is and which way it's turned), turned any way before and after. */
  function cornerLooks(state: KTransformation): Set<string> {
    const seen = new Set<string>();
    for (const before of ["", "U", "U2", "U'"]) {
      for (const after of ["", "U", "U2", "U'"]) {
        const { CORNERS } = kpuzzle.defaultPattern().applyAlg(before).applyTransformation(state).applyAlg(after).patternData;
        seen.add(`${CORNERS.pieces.slice(0, 4).join("")}|${CORNERS.orientation.slice(0, 4).join("")}`);
      }
    }
    return seen;
  }
  const edgesOriented = (state: KTransformation) =>
    kpuzzle.defaultPattern().applyTransformation(state).patternData.EDGES.orientation.every((o) => o === 0);
  /** The OLL each group follows. */
  const OLL_OF: Record<string, string> = { H: "21", Pi: "22", U: "23", T: "24", L: "25", AS: "26", S: "27" };

  it("has every case once, with a unique id, in a group", () => {
    expect(coll.cases.map((c) => c.key).toSorted()).toEqual(CSTIMER_COLL.map(([, , , name]) => ours(name)).toSorted());
    expect(new Set(coll.cases.map((c) => c.id)).size).toBe(40);
    for (const c of coll.cases) expect(c.id).toBe(`coll/${c.key}`);
    for (const c of coll.cases) expect(coll.groups.map((g) => g.id)).toContain(c.group);
  });

  it.each(coll.cases.map((c) => [c.name, c] as const))("%s: the algorithm keeps the first two layers and the edges' orientation, and makes the case", (_name, def) => {
    const state = caseState(def);
    expect(restSolved(state)).toBe(true);
    expect(edgesOriented(state)).toBe(true);
    const [corners, twists] = CSTIMER_COLL.find(([, , , name]) => ours(name) === def.key)!;
    expect(canonical(cornerLooks(state))).toBe(canonical(cornerLooks(cstimerColl(corners, twists))));
    // Its corners are turned the way its group's OLL leaves them.
    expect(canonical(looks(state, "orientation"))).toBe(canonical(looks(caseState(caseDef(oll, OLL_OF[def.group])), "orientation")));
  });

  // Of the 81 ways the corners can be turned, 27 add up right; all but the
  // one with all of them oriented is an OCLL, and with 24 ways to place the
  // corners each, that's 624 ways the corners can be.
  const TOTAL = 26 * 24;
  it("has no two cases alike, together making every way the corners can be after each OCLL, each as likely as its share", () => {
    const shares = coll.cases.map((def) => cornerLooks(caseState(def)));
    expect(new Set(shares.map(canonical)).size).toBe(40);
    expect(shares.reduce((sum, seen) => sum + seen.size, 0)).toBe(TOTAL);
    coll.cases.forEach((def, i) => expect(def.probability, def.name).toBeCloseTo(shares[i].size / TOTAL, 12));
    for (const [, , weight, name] of CSTIMER_COLL) expect(caseDef(coll, ours(name)).probability, name).toBeCloseTo(weight / 156, 12);
    // Each OCLL's cases cover all of its corner states: its turned corners (2 ways for H, 4 for the rest) times 24.
    for (const group of coll.groups) {
      const inGroup = coll.cases.flatMap((def, i) => (def.group === group.id ? [shares[i]] : []));
      const orientations = new Set(inGroup.flatMap((seen) => [...seen].map((look) => look.split("|")[1])));
      expect(orientations.size, group.id).toBe(group.id === "H" ? 2 : 4);
      expect(inGroup.reduce((sum, seen) => sum + seen.size, 0), group.id).toBe(orientations.size * 24);
    }
  });

  it("has probabilities adding up to 1, and within each OCLL to that OLL's share of the OCLLs", () => {
    expect(coll.cases.reduce((sum, c) => sum + c.probability, 0)).toBeCloseTo(1, 12);
    const ocll = Object.values(OLL_OF).reduce((sum, key) => sum + caseDef(oll, key).probability, 0);
    expect(ocll).toBeCloseTo(13 / 108, 12);
    for (const group of coll.groups) {
      const sum = coll.cases.filter((c) => c.group === group.id).reduce((total, c) => total + c.probability, 0);
      expect(sum, group.id).toBeCloseTo(caseDef(oll, OLL_OF[group.id]).probability / ocll, 12);
    }
  });
});
