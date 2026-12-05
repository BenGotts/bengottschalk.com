// Stats by last-layer case: how often each came up against how often it
// should, the cases not seen yet, and the mean time of the solves that had
// each. Solves aren't split into steps, so that's the whole solve's time.

import { solveValue, type Solve } from "../solve";
import { caseFor, type CaseStep } from "./sets";
import type { CaseDef, CaseSet } from "./types";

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
