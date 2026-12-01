// Split timing: a solve timed in named steps, like Cross / F2L / LL on 3×3
// or Memo / Exec for blindfolded. While a solve runs, each extra press (the
// space bar, a touch, or both phone pads) ends a step; the last step ends
// with the stop, so a solve with N steps takes N − 1 presses before the stop.
//
// Each event has default steps (and a few alternatives to pick from) as data
// here; the person can rename or change them per event in Settings. A solve
// keeps the names of the steps it was timed with, so changing them later
// never mislabels old solves: stats only put together solves with the same
// steps.
//
// Blindfolded memo splits from before this (`memoMs` alone) read as
// Memo / Exec, so they show and count like any other split.

import { averageOf } from "./stats";
import { timerEvent } from "./events";
import { formatTime, type Precision } from "./time";
import { addDays, localDate } from "./zone";
import type { Solve } from "./solve";

/** How a solve was split: its steps' names, and when each step but the last ended. */
export interface SolveSplits {
  /** The steps, in order (at least two). */
  steps: string[];
  /** Milliseconds from the start to the end of each step but the last (which ends with the solve): `steps.length - 1` of them, rising. */
  atMs: number[];
}

/** The most steps a solve can have, and the longest a step's name can be. */
export const MAX_STEPS = 8;
export const MAX_STEP_NAME = 24;

/** The steps the blindfolded memo split has always had. */
export const MEMO_STEPS: readonly string[] = ["Memo", "Exec"];

/**
 * Steps to offer for each event, the default first. Events not here have no
 * default (the person can still type their own), and Fewest Moves has no
 * timer to split.
 */
export const STEP_PRESETS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  "333": [["Cross", "F2L", "LL"], ["Cross", "F2L", "OLL", "PLL"], ["Cross", "F2L", "LS", "LL"]],
  "222": [["Face", "LL"], ["First layer", "LL"]],
  "444": [["Centers", "Edges", "3x3"], ["Centers", "Edges", "3x3", "Parity"]],
  "555": [["Centers", "Edges", "3x3"]],
  "666": [["Centers", "Edges", "3x3"]],
  "777": [["Centers", "Edges", "3x3"]],
  "333bf": [MEMO_STEPS, ["Memo", "Edges", "Corners"]],
  "333oh": [["Cross", "F2L", "LL"], ["Cross", "F2L", "OLL", "PLL"]],
  clock: [["Front", "Back"]],
  minx: [["S2L", "LL"], ["F2L", "S2L", "LL"], ["F2L", "S2L", "OLL", "PLL"]],
  pyram: [["V", "LL"], ["Tips", "V", "LL"]],
  skewb: [["First layer", "LL"]],
  sq1: [["Cubeshape", "CSP", "OBL", "PBL"], ["Cubeshape", "CO", "EO", "CP", "EP", "Parity"], ["Cubeshape", "Layers", "PBL"]],
  "444bf": [MEMO_STEPS, ["Memo", "Centers", "Edges", "Corners"]],
  "555bf": [MEMO_STEPS],
  "333mbf": [MEMO_STEPS],
  fto: [["F2L", "LL"]],
};

/** Whether an event's solves can be split at all (Fewest Moves isn't timed with the timer). */
export const canSplit = (eventId: string): boolean => timerEvent(eventId).kind !== "fewest-moves";

/** The steps to offer for an event, the default first (none for events without a default). */
export function stepPresets(eventId: string): string[][] {
  if (!canSplit(eventId)) return [];
  const presets = STEP_PRESETS[eventId];
  if (presets) return presets.map((steps) => [...steps]);
  // Another blindfolded event: memo and execution, like the memo split always did.
  return timerEvent(eventId).blindfolded ? [[...MEMO_STEPS]] : [];
}

/** An event's default steps, or null if it has none. */
export const defaultSteps = (eventId: string): string[] | null => stepPresets(eventId)[0] ?? null;

/** Reads steps typed as "Cross / F2L / LL" (slashes or commas between them): trimmed, empties dropped, kept short. */
export function parseSteps(text: string): string[] {
  return text
    .split(/[/,]/)
    .map((step) => step.trim().replace(/\s+/g, " ").slice(0, MAX_STEP_NAME))
    .filter((step) => step.length > 0)
    .slice(0, MAX_STEPS);
}

/** Steps as they're typed: "Cross / F2L / LL". */
export const stepsText = (steps: readonly string[]): string => steps.join(" / ");

/** Whether two lists of steps are the same steps (names compared without case). */
export const sameSteps = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((step, i) => step.toLowerCase() === b[i].toLowerCase());

/**
 * The splits to save for a solve timed with `steps`, from the times its
 * steps ended (`marksMs`, from the start). Null unless there's one mark per
 * step but the last, each later than the one before and before the stop.
 */
export function splitsFromMarks(steps: readonly string[] | null, marksMs: readonly number[], timeMs: number): SolveSplits | null {
  if (!steps || steps.length < 2 || marksMs.length !== steps.length - 1) return null;
  const atMs = marksMs.map(Math.round);
  for (let i = 0; i < atMs.length; i++) {
    if (atMs[i] < 0 || atMs[i] > timeMs || (i > 0 && atMs[i] < atMs[i - 1])) return null;
  }
  return { steps: [...steps], atMs };
}

/**
 * What a timed solve saves about its splits: `splits`, and for blindfolded
 * events `memoMs` too (the end of the first step), which older versions of
 * the timer and the Solve of the Day text read.
 */
export function splitFields(eventId: string, steps: readonly string[] | null, marksMs: readonly number[], timeMs: number): Pick<Solve, "memoMs" | "splits"> {
  const splits = splitsFromMarks(steps, marksMs, timeMs);
  const memoMs = splits && timerEvent(eventId).blindfolded ? splits.atMs[0] : null;
  return { memoMs, splits };
}

/** A solve's splits: its own, or a blindfolded memo split from before (read as Memo / Exec). */
export function solveSplits(solve: Pick<Solve, "splits" | "memoMs" | "timeMs">): SolveSplits | null {
  if (solve.splits && solve.splits.steps.length >= 2 && solve.splits.atMs.length === solve.splits.steps.length - 1) return solve.splits;
  if (solve.memoMs !== null && solve.memoMs <= solve.timeMs) return { steps: [...MEMO_STEPS], atMs: [solve.memoMs] };
  return null;
}

/** How long each step of a solve took, or null if it wasn't split. The steps add up to the time without any +2. */
export function stepTimes(solve: Pick<Solve, "splits" | "memoMs" | "timeMs">): { step: string; ms: number }[] | null {
  const splits = solveSplits(solve);
  if (!splits) return null;
  const ends = [...splits.atMs, solve.timeMs];
  return splits.steps.map((step, i) => ({ step, ms: Math.max(0, ends[i] - (i === 0 ? 0 : ends[i - 1])) }));
}

// ---------------------------------------------------------------------------
// Stats

type SplitSolve = Pick<Solve, "splits" | "memoMs" | "timeMs" | "startedAt" | "deletedAt" | "source" | "penalty">;

/**
 * The step times of the solves timed with `steps`, oldest first. DNFs count
 * (a blindfolded DNF's memo took as long as a success's), as do +2s (the
 * penalty isn't part of any step); deleted solves and ones with no time
 * recorded don't.
 */
export function stepRows(solves: readonly SplitSolve[], steps: readonly string[]): { startedAt: number; ms: number[] }[] {
  const rows: { startedAt: number; ms: number[] }[] = [];
  for (const solve of solves) {
    if (solve.deletedAt !== null || solve.timeMs <= 0) continue;
    const splits = solveSplits(solve);
    if (!splits || !sameSteps(splits.steps, steps)) continue;
    const times = stepTimes(solve);
    if (times) rows.push({ startedAt: solve.startedAt, ms: times.map((t) => t.ms) });
  }
  return rows;
}

/**
 * A typical value: the average the WCA way (best and worst 5% dropped, at
 * least one each) once there are three or more, the plain mean below that.
 */
export function typicalMs(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  if (values.length < 3) return values.reduce((sum, v) => sum + v, 0) / values.length;
  return averageOf(values, "average");
}

export interface StepSummary {
  step: string;
  /** The step's average (see `typicalMs`), or null with no solves. */
  ms: number | null;
  /** Its share of the whole solve: its average over the sum of every step's average (0–1). */
  share: number | null;
}

export interface SplitSummary {
  /** How many split solves it's from. */
  count: number;
  steps: StepSummary[];
}

/** Each step's average and share of the solve, over the given solves. */
export function splitSummary(solves: readonly SplitSolve[], steps: readonly string[]): SplitSummary {
  return summarize(stepRows(solves, steps), steps);
}

function summarize(rows: readonly { ms: number[] }[], steps: readonly string[]): SplitSummary {
  const averages = steps.map((_, i) => typicalMs(rows.map((row) => row.ms[i])));
  const total = averages.reduce<number>((sum, ms) => sum + (ms ?? 0), 0);
  return {
    count: rows.length,
    steps: steps.map((step, i) => ({ step, ms: averages[i], share: averages[i] === null || total <= 0 ? null : averages[i] / total })),
  };
}

/** The Monday a date's week starts on (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

export interface SplitWeek {
  /** The Monday it starts on. */
  week: string;
  count: number;
  /** Each step's average that week. */
  ms: (number | null)[];
}

/**
 * Each step's average week by week (weeks start on Monday, in `timeZone`,
 * or this runtime's own zone), oldest first. Weeks with no split solves are
 * left out.
 */
export function splitWeeks(solves: readonly SplitSolve[], steps: readonly string[], timeZone?: string | null): SplitWeek[] {
  const byWeek = new Map<string, number[][]>();
  for (const row of stepRows(solves, steps)) {
    const week = weekStart(localDate(row.startedAt, timeZone));
    const list = byWeek.get(week) ?? [];
    list.push(row.ms);
    byWeek.set(week, list);
  }
  return [...byWeek.entries()]
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([week, rows]) => ({ week, count: rows.length, ms: steps.map((_, i) => typicalMs(rows.map((row) => row[i]))) }));
}

export interface StepTrend {
  step: string;
  /** The weekly averages it's from, oldest first. */
  weekly: (number | null)[];
  /** How much the step's weekly average changes a week (least squares; negative is getting faster), or null with fewer than two weeks. */
  perWeekMs: number | null;
}

/** Each step's trend over the weeks given (from `splitWeeks`). Weeks are spaced by their dates, so a gap counts as time passing. */
export function stepTrends(weeks: readonly SplitWeek[], steps: readonly string[]): StepTrend[] {
  const x = weeks.map((w) => daysBetween(weeks[0]?.week ?? w.week, w.week) / 7);
  return steps.map((step, i) => {
    const points = weeks.flatMap((w, j) => (w.ms[i] === null ? [] : [{ x: x[j], y: w.ms[i] as number }]));
    return { step, weekly: weeks.map((w) => w.ms[i]), perWeekMs: slope(points) };
  });
}

function daysBetween(from: string, to: string): number {
  const toUtc = (date: string) => {
    const [y, m, d] = date.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

function slope(points: readonly { x: number; y: number }[]): number | null {
  if (points.length < 2) return null;
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) ** 2;
  }
  return den === 0 ? null : num / den;
}

export interface SlowestStep {
  step: string;
  /** Its average this week. */
  ms: number;
  /** Its average over the weeks before (up to `baselineWeeks`), or null with none. */
  usualMs: number | null;
  /** This week's average over the usual one (1.1 is 10% slower), or null with no usual. */
  ratio: number | null;
  /** How many split solves this week it's from. */
  count: number;
}

/**
 * This week's slowest step: the one furthest behind its own usual pace (its
 * average over the previous weeks), since the longest step (F2L, say) is
 * always the longest. With no earlier weeks to compare with, it's the step
 * with the biggest share of the solve. Null with fewer than `minSolves`
 * split solves this week.
 */
export function slowestStepThisWeek(
  solves: readonly SplitSolve[],
  steps: readonly string[],
  now: number,
  { timeZone, baselineWeeks = 4, minSolves = 3 }: { timeZone?: string | null; baselineWeeks?: number; minSolves?: number } = {},
): SlowestStep | null {
  const thisWeek = weekStart(localDate(now, timeZone));
  const baselineFrom = addDays(thisWeek, -7 * baselineWeeks);
  const current: { ms: number[] }[] = [];
  const before: { ms: number[] }[] = [];
  for (const row of stepRows(solves, steps)) {
    const week = weekStart(localDate(row.startedAt, timeZone));
    if (week === thisWeek) current.push(row);
    else if (week >= baselineFrom && week < thisWeek) before.push(row);
  }
  if (current.length < minSolves) return null;
  const week = summarize(current, steps);
  const usual = summarize(before, steps);
  const candidates = week.steps.flatMap(({ step, ms, share }, i): (SlowestStep & { share: number })[] => {
    if (ms === null) return [];
    const usualMs = usual.steps[i].ms;
    return [{ step, ms, usualMs, ratio: usualMs !== null && usualMs > 0 ? ms / usualMs : null, count: current.length, share: share ?? 0 }];
  });
  const compared = candidates.some((c) => c.ratio !== null);
  const pick = candidates.reduce<(typeof candidates)[number] | null>((best, c) => {
    if (!best) return c;
    return (compared ? (c.ratio ?? 0) > (best.ratio ?? 0) : c.share > best.share) ? c : best;
  }, null);
  if (!pick) return null;
  const { share: _share, ...slowest } = pick;
  return slowest;
}

/**
 * The steps finished so far in a running solve, like "Cross 0.92 · F2L 4.31"
 * (each step's own time), or null before the first split.
 */
export function splitNote(steps: readonly string[] | null, splitsMs: readonly number[], precision: Precision = "hundredths"): string | null {
  if (splitsMs.length === 0) return null;
  return splitsMs
    .map((at, i) => `${steps?.[i] ?? `Step ${i + 1}`} ${formatTime(at - (i === 0 ? 0 : splitsMs[i - 1]), precision)}`)
    .join(" · ");
}
