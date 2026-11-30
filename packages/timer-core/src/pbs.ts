// Personal bests through a session's history, and how each solve compares
// with the one before it. Worked out in one pass, oldest first, so the solve
// list can mark every solve that set a personal best when it was done.
//
// - A PB single is at least as good as every result before it: a tie counts,
//   as it does for WCA PRs. The first result isn't one (there's nothing yet to
//   beat or match), and a DNF never is.
// - A PB average is the same for the rolling average ending at the solve
//   (ao5, or mo3 for mean-of-3 events). A DNF average never is.
// - Results are compared as they're shown (`unitMs`): times cut off to the
//   shown precision and averages rounded to it, so two times that both read
//   12.34 are a tie.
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
  /** For each solve, whether it set (or matched) the best single. */
  single: boolean[];
  /** For each solve, whether the rolling average ending at it set (or matched) the best average. */
  average: boolean[];
}

const TEN_MINUTES = 600_000;

/** A single as shown: cut off to the precision (whole seconds from ten minutes), like `formatTime`. */
const shownSingle = (ms: number, unitMs: number) => (ms >= TEN_MINUTES ? Math.round(ms / 1000) * 1000 : Math.floor(ms / unitMs) * unitMs);
/** An average as shown: rounded to the precision (whole seconds from ten minutes), like `formatAverage`. */
const shownAverage = (ms: number, unitMs: number) => (ms >= TEN_MINUTES ? Math.round(ms / 1000) * 1000 : Math.round(ms / unitMs) * unitMs);

/**
 * Which solves set (or tied) the best single, and which ended a rolling
 * average that set (or tied) the best average. `rolling` is the rolling
 * average for each solve (same order, null before there are enough,
 * Infinity for DNF); leave it out for events without one. `unitMs` is the
 * shown precision (10 for hundredths, 1 for thousandths).
 */
export function personalBests(solves: readonly Solve[], rolling: readonly (number | null)[] = [], unitMs = 10): PersonalBests {
  const single = solves.map(() => false);
  const average = solves.map(() => false);
  if (solves.length === 0) return { single, average };
  const { kind } = timerEvent(solves[0].eventId);
  const multi = kind === "multi-blind";
  // FMC's moves (and their means) are compared exactly; times as they're shown.
  const asShownSingle = (value: number) => (kind === "fewest-moves" ? value : shownSingle(value, unitMs));
  const asShownAverage = (value: number) => (kind === "fewest-moves" ? value : shownAverage(value, unitMs));

  // Multi-Blind keeps the best attempt (to rank against); the rest keep the best value.
  let bestSolve: Solve | null = null;
  let bestValue: number | null = null;
  let bestAverage: number | null = null;
  solves.forEach((solve, i) => {
    if (multi) {
      if (multiBlindResultPoints(solve) !== null) {
        const shown = { ...solve, timeMs: Math.floor(solve.timeMs / unitMs) * unitMs };
        if (bestSolve !== null && compareMultiBlind(shown, bestSolve) <= 0) single[i] = true;
        if (bestSolve === null || single[i]) bestSolve = shown;
      }
    } else {
      const raw = solveValue(solve);
      if (Number.isFinite(raw)) {
        const value = asShownSingle(raw);
        if (bestValue !== null && value <= bestValue) single[i] = true;
        if (bestValue === null || value < bestValue) bestValue = value;
      }
    }

    const raw = rolling[i] ?? null;
    if (raw !== null && Number.isFinite(raw)) {
      const avg = asShownAverage(raw);
      if (bestAverage !== null && avg <= bestAverage) average[i] = true;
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
