// Personal bests through a session's history, and how each solve compares
// with the one before it. Worked out in one pass, oldest first, so the solve
// list can mark every solve that set a new best when it was done.
//
// - A new best single is strictly better than every result before it. The
//   first result isn't one (there's nothing yet to beat), and a tie isn't.
// - A new best average is the same for the rolling average ending at the
//   solve (ao5, or mo3 for mean-of-3 events). A DNF average never is.
// - Multi-Blind ranks the WCA way (points, then time, then fewer missed) and
//   has no rolling average.
// - FMC compares move counts like times (fewer is better).
//
// Every solve passed in counts, competition attempts too: they're in the
// stats the same way, so a home solve marked as a best single really is the
// best result shown.

import { timerEvent } from "./events";
import { multiBlindResultPoints } from "./multi";
import { compareMultiBlind, solveValue, type Solve } from "./solve";

export interface PersonalBests {
  /** For each solve, whether it set a new best single. */
  single: boolean[];
  /** For each solve, whether the rolling average ending at it set a new best average. */
  average: boolean[];
}

/**
 * Which solves set a new best single, and which ended a new best rolling
 * average. `rolling` is the rolling average for each solve (same order,
 * null before there are enough, Infinity for DNF); leave it out for events
 * without one.
 */
export function personalBests(solves: readonly Solve[], rolling: readonly (number | null)[] = []): PersonalBests {
  const single = solves.map(() => false);
  const average = solves.map(() => false);
  if (solves.length === 0) return { single, average };
  const multi = timerEvent(solves[0].eventId).kind === "multi-blind";

  // Multi-Blind keeps the best attempt (to rank against); the rest keep the best value.
  let bestSolve: Solve | null = null;
  let bestValue: number | null = null;
  let bestAverage: number | null = null;
  solves.forEach((solve, i) => {
    if (multi) {
      if (multiBlindResultPoints(solve) !== null) {
        if (bestSolve !== null && compareMultiBlind(solve, bestSolve) < 0) single[i] = true;
        if (bestSolve === null || single[i]) bestSolve = solve;
      }
    } else {
      const value = solveValue(solve);
      if (Number.isFinite(value)) {
        if (bestValue !== null && value < bestValue) single[i] = true;
        if (bestValue === null || value < bestValue) bestValue = value;
      }
    }

    const avg = rolling[i] ?? null;
    if (avg !== null && Number.isFinite(avg)) {
      if (bestAverage !== null && avg < bestAverage) average[i] = true;
      if (bestAverage === null || avg < bestAverage) bestAverage = avg;
    }
  });
  return { single, average };
}

/**
 * How a solve compares with the one before it, in the event's own units:
 * milliseconds (with any +2), moves for FMC, points for Multi-Blind.
 * `amount` is this result minus the previous one, so for times and moves a
 * negative amount is better; for Multi-Blind points a positive one is.
 */
export interface SolveDelta {
  amount: number;
  unit: "ms" | "moves" | "points";
  direction: "better" | "worse" | "same";
}

/**
 * Each solve against the one before it, or null for the first solve and
 * whenever either is a DNF. Times are cut off to the shown precision first
 * (`unitMs`, 10 for hundredths), so the difference matches the times as
 * they're shown.
 */
export function solveDeltas(solves: readonly Solve[], unitMs = 10): (SolveDelta | null)[] {
  if (solves.length === 0) return [];
  const { kind } = timerEvent(solves[0].eventId);
  return solves.map((solve, i): SolveDelta | null => {
    if (i === 0) return null;
    const previous = solves[i - 1];
    if (kind === "multi-blind") {
      const now = multiBlindResultPoints(solve);
      const before = multiBlindResultPoints(previous);
      if (now === null || before === null) return null;
      const amount = now - before;
      return { amount, unit: "points", direction: amount > 0 ? "better" : amount < 0 ? "worse" : "same" };
    }
    const now = solveValue(solve);
    const before = solveValue(previous);
    if (!Number.isFinite(now) || !Number.isFinite(before)) return null;
    const shown = (value: number) => (kind === "fewest-moves" ? value : Math.floor(value / unitMs) * unitMs);
    const amount = shown(now) - shown(before);
    return { amount, unit: kind === "fewest-moves" ? "moves" : "ms", direction: amount < 0 ? "better" : amount > 0 ? "worse" : "same" };
  });
}
