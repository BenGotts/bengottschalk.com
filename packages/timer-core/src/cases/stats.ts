// Stats by case: how often each came up against how often it should, the
// cases not seen yet, and the mean time of the solves that had each; and for
// Square-1, by the pair its two layers make, and how often it had parity. Solves aren't split into steps,
// so that's the whole solve's time.

import { solveValue, type Solve } from "../solve";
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
