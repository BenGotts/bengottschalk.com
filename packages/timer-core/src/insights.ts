// The stats panel's extra stats, beyond the averages in stats.ts: how
// consistent the recent solves are, how often they beat the next milestone
// ("sub-X"), and whether the average is going down.
//
// Values are milliseconds or move counts in solve order, Infinity for a DNF,
// as everywhere else in timer-core. Each function is one pass (or a window
// of one), so they stay cheap on histories of tens of thousands of solves.

import { averageOf, type AverageSpec } from "./stats";

export interface Spread {
  /** Population standard deviation of the solves in the window that aren't DNFs. */
  sd: number;
  /** Their mean, to read the deviation against. */
  mean: number;
  /** How many solves the window holds (DNFs included). */
  count: number;
  /** Of them, how many weren't DNFs. */
  solved: number;
}

/** Spread of the last `window` solves (or all of them, when there are fewer); null with under two solved. */
export function recentSpread(values: readonly number[], window: number): Spread | null {
  const from = Math.max(0, values.length - window);
  let solved = 0;
  let sum = 0;
  for (let i = from; i < values.length; i++) {
    if (!Number.isFinite(values[i])) continue;
    solved++;
    sum += values[i];
  }
  if (solved < 2) return null;
  const mean = sum / solved;
  let squares = 0;
  for (let i = from; i < values.length; i++) if (Number.isFinite(values[i])) squares += (values[i] - mean) ** 2;
  return { sd: Math.sqrt(squares / solved), mean, count: values.length - from, solved };
}

/**
 * The next milestone under an average: the round number just below it, as in
 * "sub-10". Times step by a second under a minute, five seconds under three
 * minutes, then thirty seconds; move counts step by one. An average that's
 * exactly round is its own milestone (sub-10 at 10.00 means beating it).
 */
export function milestoneBelow(average: number, unit: "ms" | "moves"): number | null {
  if (!Number.isFinite(average) || average <= 0) return null;
  const step = unit === "moves" ? 1 : average < 60_000 ? 1000 : average < 180_000 ? 5000 : 30_000;
  const milestone = Math.floor(average / step) * step;
  return milestone > 0 ? milestone : null;
}

export interface UnderCount {
  /** Solves under the target among the last `window` (or all, when there are fewer). */
  recent: number;
  recentCount: number;
  /** Solves under the target ever. */
  all: number;
}

/** How many solves are strictly under `target`, recently and ever (a DNF never is). */
export function countUnder(values: readonly number[], target: number, window: number): UnderCount {
  const from = Math.max(0, values.length - window);
  let all = 0;
  let recent = 0;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < target) {
      all++;
      if (i >= from) recent++;
    }
  }
  return { recent, recentCount: values.length - from, all };
}

/** The last index whose time is at or before `moment` in solves sorted by `startedAt`, or -1. */
export function lastIndexAtOrBefore(solves: readonly { startedAt: number }[], moment: number): number {
  let lo = 0;
  let hi = solves.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (solves[mid].startedAt <= moment) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export interface Trend {
  spec: AverageSpec;
  /** The average as it was at `then` (ending at the last solve by then). */
  then: number;
  /** The average now. */
  now: number;
  /** now − then: below 0 is better (faster, or fewer moves). */
  change: number;
}

/**
 * How the average of `spec` has moved since `since`: the one ending at the
 * last solve by then against the one ending now. Null when either isn't
 * there yet, either is a DNF, or no solve has been done since.
 */
export function averageTrend(
  solves: readonly { startedAt: number }[],
  values: readonly number[],
  spec: AverageSpec,
  since: number,
): Trend | null {
  const end = lastIndexAtOrBefore(solves, since);
  if (end < spec.size - 1 || end === values.length - 1) return null;
  const then = averageOf(values.slice(end - spec.size + 1, end + 1), spec.kind);
  const now = averageOf(values.slice(-spec.size), spec.kind);
  if (then === null || now === null || !Number.isFinite(then) || !Number.isFinite(now)) return null;
  return { spec, then, now, change: now - then };
}

/**
 * The trend worth showing: the largest of `specs` (ao100, then ao50, then
 * ao12, say) that was already there at `since`, so the comparison uses as
 * many solves as the history allows.
 */
export function bestTrend(
  solves: readonly { startedAt: number }[],
  values: readonly number[],
  specs: readonly AverageSpec[],
  since: number,
): Trend | null {
  for (const spec of specs.toSorted((a, b) => b.size - a.size)) {
    const trend = averageTrend(solves, values, spec, since);
    if (trend) return trend;
  }
  return null;
}

/** Of the last `window` solves (or all, when there are fewer), how many weren't DNFs: blindfolded cubers' success rate. */
export function recentSuccess(values: readonly number[], window: number): { solved: number; count: number } {
  const from = Math.max(0, values.length - window);
  let solved = 0;
  for (let i = from; i < values.length; i++) if (Number.isFinite(values[i])) solved++;
  return { solved, count: values.length - from };
}
