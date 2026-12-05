// Stats by case: how often each came up against how often it should, the
// cases not seen yet, and the mean time of the solves that had each; for
// Square-1, by the pair its two layers make, and how often it had parity;
// after a COLL, how often the PLL was one it should leave; and for the
// cross, each face's share and how x-crosses went. Solves aren't
// split into steps, so that's the whole solve's time.

import { solveValue, type Solve } from "../solve";
import { PLL_AFTER_COLL } from "./coll";
import { CROSS_FACES, type CrossFace } from "./cross";
import { caseFor, type CaseStep } from "./sets";
import type { CaseDef, CasePair, CaseSet } from "./types";

export interface CaseCount {
  case: CaseDef;
  /** Solves tagged with it. */
  count: number;
  /** Its share of the solves tagged in this set (0 to 1). */
  frequency: number;
  /** The mean of those solves' whole times (with +2s, in ms), leaving out DNFs; null when every one was a DNF. */
  meanMs: number | null;
  dnfs: number;
}

export interface CaseSetStats {
  /** Solves tagged with a case from this set. */
  tagged: number;
  /** Every case in the set, in the set's order. */
  cases: CaseCount[];
  /** Cases no solve was tagged with yet. */
  unseen: CaseDef[];
}

/** Case stats for one set (and layer, for sets tagged a layer at a time) over `solves`. */
export function caseSetStats(solves: readonly Solve[], set: CaseSet, layer?: CaseStep["layer"]): CaseSetStats {
  const step: CaseStep = { set: set.id, ...(layer ? { layer } : {}) };
  const totals = new Map<string, { count: number; sum: number; counted: number }>();
  let tagged = 0;
  for (const solve of solves) {
    const entry = caseFor(solve.cases, step);
    if (!entry) continue;
    tagged++;
    const total = totals.get(entry.case) ?? { count: 0, sum: 0, counted: 0 };
    total.count++;
    const value = solveValue(solve);
    if (Number.isFinite(value)) {
      total.sum += value;
      total.counted++;
    }
    totals.set(entry.case, total);
  }
  const cases = set.cases.map((def): CaseCount => {
    const total = totals.get(def.key);
    if (!total) return { case: def, count: 0, frequency: 0, meanMs: null, dnfs: 0 };
    return {
      case: def,
      count: total.count,
      frequency: total.count / tagged,
      meanMs: total.counted > 0 ? total.sum / total.counted : null,
      dnfs: total.count - total.counted,
    };
  });
  return { tagged, cases, unseen: cases.filter((c) => c.count === 0).map((c) => c.case) };
}

export interface CasePairCount {
  pair: CasePair;
  count: number;
  /** Its share of the solves with both layers tagged (0 to 1). */
  frequency: number;
  meanMs: number | null;
  dnfs: number;
}

export interface CasePairStats {
  /** Solves with both layers tagged in this set. */
  tagged: number;
  /** The pairs seen, most seen first. */
  pairs: CasePairCount[];
}

/** Stats by pair (OBL "good kite/cut", PBL "Rr/Gor") for a set tagged a layer at a time, from solves with both layers tagged. */
export function casePairStats(solves: readonly Solve[], set: CaseSet): CasePairStats {
  const totals = new Map<string, { pair: CasePair; count: number; sum: number; counted: number }>();
  let tagged = 0;
  for (const solve of solves) {
    const top = caseFor(solve.cases, { set: set.id, layer: "top" });
    const bottom = caseFor(solve.cases, { set: set.id, layer: "bottom" });
    const pair = top && bottom ? set.pair?.(top.case, bottom.case) : null;
    if (!pair) continue;
    tagged++;
    const total = totals.get(pair.name) ?? { pair, count: 0, sum: 0, counted: 0 };
    total.count++;
    const value = solveValue(solve);
    if (Number.isFinite(value)) {
      total.sum += value;
      total.counted++;
    }
    totals.set(pair.name, total);
  }
  const pairs = [...totals.values()].map((total): CasePairCount => ({
    pair: total.pair,
    count: total.count,
    frequency: total.count / tagged,
    meanMs: total.counted > 0 ? total.sum / total.counted : null,
    dnfs: total.count - total.counted,
  }));
  return { tagged, pairs: pairs.toSorted((a, b) => b.count - a.count || a.pair.name.localeCompare(b.pair.name)) };
}

export interface ParityCount {
  count: number;
  /** Mean whole time (with +2s, in ms) leaving out DNFs; null when there's none to average. */
  meanMs: number | null;
  dnfs: number;
}

export interface ParityStats {
  /** Solves with both layers tagged in this set. */
  tagged: number;
  parity: ParityCount;
  noParity: ParityCount;
  /** The share with parity (0 to 1; a random puzzle has it half the time), null with none tagged. */
  rate: number | null;
}

/**
 * How often the puzzle had parity, from solves with both layers of a set
 * that can tell (Square-1's PBL) tagged, and how long those solves took
 * against the rest. Whether CSP was traced doesn't matter: parity is in the
 * two layers' cases.
 */
export function parityStats(solves: readonly Solve[], set: CaseSet): ParityStats {
  const totals = { parity: { count: 0, sum: 0, counted: 0 }, noParity: { count: 0, sum: 0, counted: 0 } };
  for (const solve of solves) {
    const top = caseFor(solve.cases, { set: set.id, layer: "top" });
    const bottom = caseFor(solve.cases, { set: set.id, layer: "bottom" });
    const parity = top && bottom ? set.parity?.(top.case, bottom.case) : null;
    if (parity === null || parity === undefined) continue;
    const total = parity ? totals.parity : totals.noParity;
    total.count++;
    const value = solveValue(solve);
    if (Number.isFinite(value)) {
      total.sum += value;
      total.counted++;
    }
  }
  const out = (t: { count: number; sum: number; counted: number }): ParityCount =>
    ({ count: t.count, meanMs: t.counted > 0 ? t.sum / t.counted : null, dnfs: t.count - t.counted });
  const tagged = totals.parity.count + totals.noParity.count;
  return { tagged, parity: out(totals.parity), noParity: out(totals.noParity), rate: tagged > 0 ? totals.parity.count / tagged : null };
}

export interface CollPllStats {
  /** Solves with a COLL and a PLL tagged. */
  tagged: number;
  /** The PLL was one a COLL leaves: an edges-only one (Ua, Ub, H, Z) or a skip. */
  expected: ParityCount;
  /** Of those, a skip. */
  skip: ParityCount;
  /** Any other PLL: the COLL went wrong (or was the wrong one). */
  other: ParityCount;
  /** Shares of `tagged` (0 to 1), null with none tagged. A right COLL skips the PLL 1 time in 12. */
  expectedRate: number | null;
  skipRate: number | null;
}

/** After a COLL, how often the PLL was one it should leave (and a skip), against anything else, from solves with both tagged. */
export function collPllStats(solves: readonly Solve[]): CollPllStats {
  const blank = () => ({ count: 0, sum: 0, counted: 0 });
  const totals = { expected: blank(), skip: blank(), other: blank() };
  const add = (total: ReturnType<typeof blank>, value: number) => {
    total.count++;
    if (Number.isFinite(value)) {
      total.sum += value;
      total.counted++;
    }
  };
  for (const solve of solves) {
    const pll = caseFor(solve.cases, { set: "pll" });
    if (!pll || !caseFor(solve.cases, { set: "coll" })) continue;
    const value = solveValue(solve);
    if (PLL_AFTER_COLL.includes(pll.case)) {
      add(totals.expected, value);
      if (pll.case === "skip") add(totals.skip, value);
    } else add(totals.other, value);
  }
  const out = (t: ReturnType<typeof blank>): ParityCount =>
    ({ count: t.count, meanMs: t.counted > 0 ? t.sum / t.counted : null, dnfs: t.count - t.counted });
  const tagged = totals.expected.count + totals.other.count;
  return {
    tagged,
    expected: out(totals.expected),
    skip: out(totals.skip),
    other: out(totals.other),
    expectedRate: tagged > 0 ? totals.expected.count / tagged : null,
    skipRate: tagged > 0 ? totals.skip.count / tagged : null,
  };
}

export interface CrossFaceCount extends ParityCount {
  face: CrossFace;
  /** Its share of the solves with a cross tagged (0 to 1). */
  frequency: number;
  /** How many of them were x-crosses. */
  xcrosses: number;
}

export interface CrossStats {
  /** Solves with a cross tagged. */
  tagged: number;
  /** Every face, in CROSS_FACES order. */
  faces: CrossFaceCount[];
  xcross: ParityCount;
  noXcross: ParityCount;
  /** The share that were x-crosses (0 to 1), null with none tagged. */
  xcrossRate: number | null;
}

/** For the cross: how often each face's color was used, how often it was an x-cross, and the mean whole-solve time of each. */
export function crossStats(solves: readonly Solve[]): CrossStats {
  const blank = () => ({ count: 0, sum: 0, counted: 0, xcrosses: 0 });
  const byFace = new Map<string, ReturnType<typeof blank>>(CROSS_FACES.map((face) => [face, blank()]));
  const xcross = blank();
  const noXcross = blank();
  let tagged = 0;
  for (const solve of solves) {
    const entry = caseFor(solve.cases, { set: "cross" });
    const face = entry && byFace.get(entry.case);
    if (!entry || !face) continue;
    tagged++;
    const value = solveValue(solve);
    for (const total of [face, entry.xcross ? xcross : noXcross]) {
      total.count++;
      if (entry.xcross) total.xcrosses++;
      if (Number.isFinite(value)) {
        total.sum += value;
        total.counted++;
      }
    }
  }
  const out = (t: ReturnType<typeof blank>): ParityCount =>
    ({ count: t.count, meanMs: t.counted > 0 ? t.sum / t.counted : null, dnfs: t.count - t.counted });
  return {
    tagged,
    faces: CROSS_FACES.map((face): CrossFaceCount => {
      const total = byFace.get(face)!;
      return { face, ...out(total), frequency: tagged > 0 ? total.count / tagged : 0, xcrosses: total.xcrosses };
    }),
    xcross: out(xcross),
    noXcross: out(noXcross),
    xcrossRate: tagged > 0 ? xcross.count / tagged : null,
  };
}
