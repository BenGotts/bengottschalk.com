// Competition simulation: a round done at home the way it's run at a
// competition. The round's format, cutoff and time limit are set before it
// starts, its scrambles are fixed, and each scramble gets exactly one attempt.
//
// Everything here is plain data and functions of it, with no UI and no
// storage, so the timer's own simulation screen and (later) multiplayer rooms
// can run the same rounds the same way. A round is its settings
// (`SimRoundConfig`) plus the attempts made so far, in order; what happens
// next (`roundProgress`) and the result (`roundResult`) are worked out from
// those alone.
//
// The WCA rules followed:
// - Formats: average of 5, mean of 3, or best of 1, 2 or 3. Best-of-3 rounds
//   of the blindfolded events also get a mean of the three.
// - A cutoff (a "combined" round): the first `attempts` attempts must include
//   a result better than the cutoff, or the round ends there.
// - A time limit, per attempt or cumulative over the round. An attempt that
//   reaches it is a DNF; once a cumulative limit is used up the attempts still
//   to come aren't made (DNS). Penalties count toward both.
// - Multi-Blind's own limit (ten minutes a cube, an hour at most) always
//   applies; FMC's hour is kept by its own panel.

import { timerEvent } from "./events";
import { multiBlindResultPoints } from "./multi";
import { roundName } from "./competition";
import { averageBreakdown, rollingAverages } from "./stats";
import { multiBlindTimeLimitMs, solveValue, type Solve } from "./solve";

/** WCA format ids: average of 5, mean of 3, best of 1, 2 or 3. */
export type RoundFormatId = "a" | "m" | "1" | "2" | "3";

export interface RoundCutoff {
  /** How many attempts have to include a result better than `value` (1 or 2, say). */
  attempts: number;
  /** Milliseconds, FMC moves, or Multi-Blind points to beat. */
  value: number;
}

export interface RoundTimeLimit {
  ms: number;
  /** One limit for every attempt of the round together, rather than per attempt. */
  cumulative: boolean;
}

export interface SimRoundConfig {
  eventId: string;
  /** WCA round type, for the round's name: "1", "2", "3" or "f". */
  roundTypeId: string;
  format: RoundFormatId;
  cutoff: RoundCutoff | null;
  timeLimit: RoundTimeLimit | null;
  /** Multi-Blind: cubes per attempt. */
  cubes?: number;
}

/**
 * A simulated attempt, kept on its solve (`Solve.sim`) so it can always be
 * told apart from practice and found with the rest of its round. Every
 * attempt carries the round's settings, so a round can be read back from
 * any of its solves.
 */
export interface SimAttempt {
  roundId: string;
  /** 1-based attempt number within the round. */
  attempt: number;
  round: SimRoundConfig;
}

/** What an attempt's result is worked out from (a solve, or a solve to be). */
export type AttemptInput = Pick<Solve, "eventId" | "timeMs" | "penalty" | "fmc" | "multi">;

export const FORMAT_NAMES: Record<RoundFormatId, string> = {
  a: "Average of 5",
  m: "Mean of 3",
  "1": "Best of 1",
  "2": "Best of 2",
  "3": "Best of 3",
};

/** How many attempts a format has. */
export const attemptCount = (format: RoundFormatId): number => ({ a: 5, m: 3, "1": 1, "2": 2, "3": 3 })[format];

/**
 * The formats an event's rounds can use at a competition, its usual one
 * first. Long events are mean of 3, the blindfolded ones best of 3 (with a
 * mean), Multi-Blind best of 1 to 3, the rest average of 5; any event can
 * also be run as a best of 1–3.
 */
export function roundFormats(eventId: string): RoundFormatId[] {
  const event = timerEvent(eventId);
  if (event.kind === "multi-blind") return ["1", "2", "3"];
  if (event.blindfolded) return ["3", "2", "1"];
  if (event.format === "mo3") return ["m", "1", "2", "3"];
  return ["a", "1", "2", "3"];
}

export const defaultFormat = (eventId: string): RoundFormatId => roundFormats(eventId)[0];

/** Whether the round's result has an average or mean: ao5, mo3, and best of 3 for the blindfolded events and FMC. */
export function averageKind(config: Pick<SimRoundConfig, "eventId" | "format">): "average" | "mean" | null {
  if (config.format === "a") return "average";
  if (config.format === "m") return "mean";
  const event = timerEvent(config.eventId);
  if (config.format === "3" && event.kind !== "multi-blind" && (event.blindfolded || event.kind === "fewest-moves")) return "mean";
  return null;
}

/** A round's name, like "3×3 Final · Average of 5". */
export function roundTitle(config: Pick<SimRoundConfig, "eventId" | "roundTypeId" | "format">): string {
  return `${timerEvent(config.eventId).shortName} ${roundName(config.roundTypeId)} · ${FORMAT_NAMES[config.format]}`;
}

/** Multi-Blind's points for an attempt, or null for a DNF. */
const pointsOf = (attempt: AttemptInput) => multiBlindResultPoints(attempt);

/** An attempt's time including any +2: what time limits are measured against. */
export const recordedTimeMs = (attempt: Pick<AttemptInput, "timeMs" | "penalty">): number => attempt.timeMs + (attempt.penalty === "+2" ? 2000 : 0);

/** Whether an attempt beats the round's cutoff: under the time or moves, or over the points. */
export function beatsCutoff(config: SimRoundConfig, attempt: AttemptInput): boolean {
  if (!config.cutoff) return true;
  if (timerEvent(config.eventId).kind === "multi-blind") {
    const points = pointsOf(attempt);
    return points !== null && points > config.cutoff.value;
  }
  return solveValue(attempt) < config.cutoff.value;
}

/** The per-attempt time limit in effect: the round's, and Multi-Blind's own. Null when there's none. */
export function attemptLimitMs(config: SimRoundConfig): number | null {
  const own = config.timeLimit && !config.timeLimit.cumulative ? config.timeLimit.ms : null;
  if (timerEvent(config.eventId).kind === "multi-blind" && config.cubes) {
    const mbld = multiBlindTimeLimitMs(config.cubes);
    return own === null ? mbld : Math.min(own, mbld);
  }
  return own;
}

/** Time used so far toward a cumulative limit (every attempt's time, penalties included, DNFs too). */
export const timeUsedMs = (attempts: readonly AttemptInput[]): number => attempts.reduce((sum, a) => sum + recordedTimeMs(a), 0);

/**
 * The attempt as it counts in the round: a DNF if it reached the per-attempt
 * limit, or the cumulative limit with the attempts before it (`previous`).
 * FMC's time isn't limited here (its panel keeps the hour).
 */
export function withTimeLimit(config: SimRoundConfig, previous: readonly AttemptInput[], attempt: AttemptInput): AttemptInput {
  if (attempt.penalty === "dnf" || timerEvent(config.eventId).kind === "fewest-moves") return attempt;
  const time = recordedTimeMs(attempt);
  const perAttempt = attemptLimitMs(config);
  const overAttempt = perAttempt !== null && time >= perAttempt;
  const overCumulative = config.timeLimit?.cumulative === true && timeUsedMs(previous) + time >= config.timeLimit.ms;
  return overAttempt || overCumulative ? { ...attempt, penalty: "dnf" } : attempt;
}

/** Why a round ended before all its attempts: the cutoff wasn't made, or the cumulative time limit ran out. */
export type RoundEnd = "complete" | "cutoff" | "time-limit";

export interface RoundProgress {
  /** The next attempt to make (1-based), or null once the round is over. */
  next: number | null;
  /** How the round ended, once it has. */
  ended: RoundEnd | null;
  /** Whether the cutoff was made: null with no cutoff, or until it's known. */
  cutoffMade: boolean | null;
  /** Time left under a cumulative limit, or null with none. */
  timeLeftMs: number | null;
}

/** Where a round stands after the attempts made so far (as `withTimeLimit` left them). */
export function roundProgress(config: SimRoundConfig, attempts: readonly AttemptInput[]): RoundProgress {
  const count = attemptCount(config.format);
  const cutoffMade = cutoffOutcome(config, attempts);
  const timeLeftMs = config.timeLimit?.cumulative ? Math.max(0, config.timeLimit.ms - timeUsedMs(attempts)) : null;
  let ended: RoundEnd | null = null;
  if (attempts.length >= count) ended = "complete";
  else if (cutoffMade === false) ended = "cutoff";
  else if (timeLeftMs === 0) ended = "time-limit";
  return { next: ended ? null : attempts.length + 1, ended, cutoffMade, timeLeftMs };
}

function cutoffOutcome(config: SimRoundConfig, attempts: readonly AttemptInput[]): boolean | null {
  const cutoff = config.cutoff;
  if (!cutoff) return null;
  const window = attempts.slice(0, cutoff.attempts);
  if (window.some((a) => beatsCutoff(config, a))) return true;
  return window.length >= cutoff.attempts ? false : null;
}

/** One attempt in a round's result. */
export interface ResultAttempt {
  /** The attempt as made, or null when it wasn't (after a missed cutoff, or DNS once a cumulative limit ran out). */
  attempt: AttemptInput | null;
  /** "dns" for an attempt the round's time limit took away; "skipped" after a missed cutoff. */
  missing: "dns" | "skipped" | null;
  /** Dropped from the average, shown in brackets: the best or worst end. */
  dropped: "best" | "worst" | null;
}

export interface RoundResult {
  attempts: ResultAttempt[];
  /** Index of the best attempt (WCA ranking), or null when every attempt is a DNF. */
  bestIndex: number | null;
  /** The best single's value (ms or moves; Infinity for a DNF): for Multi-Blind, its time. */
  best: number;
  /** The average or mean (Infinity for a DNF), or null when the round has none (its format, or the cutoff missed). */
  average: number | null;
  averageKind: "average" | "mean" | null;
  ended: RoundEnd | null;
  cutoffMade: boolean | null;
}

/** Negative when `a` ranks ahead of `b` (lower time or moves; for Multi-Blind, more points, then less time). */
export function compareAttempts(a: AttemptInput, b: AttemptInput): number {
  if (timerEvent(a.eventId).kind === "multi-blind") {
    const pa = pointsOf(a);
    const pb = pointsOf(b);
    if (pa === null || pb === null) return pa === pb ? 0 : pa === null ? 1 : -1;
    if (pa !== pb) return pb - pa;
  }
  const va = solveValue(a);
  const vb = solveValue(b);
  return va === vb ? 0 : va < vb ? -1 : 1;
}

/**
 * The round's result, the way a competition shows it: every attempt (with
 * the ones dropped from an average marked), the best single, and the
 * average or mean when the round has one and got that far.
 */
export function roundResult(config: SimRoundConfig, made: readonly AttemptInput[]): RoundResult {
  const count = attemptCount(config.format);
  const progress = roundProgress(config, made);
  const kind = averageKind(config);
  const attempts: ResultAttempt[] = Array.from({ length: count }, (_, i) => ({
    attempt: made[i] ?? null,
    missing: made[i] ? null : progress.ended === "cutoff" ? "skipped" : progress.ended === "time-limit" ? "dns" : null,
    dropped: null,
  }));

  let bestIndex: number | null = null;
  made.forEach((attempt, i) => {
    if (solveValue(attempt) === Infinity) return;
    if (bestIndex === null || compareAttempts(attempt, made[bestIndex]) < 0) bestIndex = i;
  });
  const best = bestIndex === null ? Infinity : solveValue(made[bestIndex]);

  // An average needs every attempt: a missed cutoff means none; DNS counts as a DNF.
  let average: number | null = null;
  if (kind && progress.ended !== null && progress.ended !== "cutoff") {
    const values = attempts.map((a) => (a.attempt ? solveValue(a.attempt) : Infinity));
    const breakdown = averageBreakdown(values, kind);
    average = breakdown.value;
    breakdown.dropped.forEach((end, i) => {
      attempts[i].dropped = end;
    });
  }
  return { attempts, bestIndex, best, average, averageKind: kind, ended: progress.ended, cutoffMade: progress.cutoffMade };
}

// ---------------------------------------------------------------------------
// Presets

export interface RoundPreset {
  id: string;
  label: string;
  config: Omit<SimRoundConfig, "eventId">;
}

const MINUTE = 60_000;

/**
 * Typical cutoffs and time limits by event, as competitions in the US set
 * them for a first round: [cutoff over 2 attempts (1 for mean-of-3 events)
 * in ms, time limit in ms, whether it's cumulative]. Events not listed get
 * a ten-minute limit and no cutoff.
 */
const TYPICAL: Record<string, [cutoff: number | null, limit: number, cumulative: boolean]> = {
  "333": [null, 10 * MINUTE, false],
  "222": [null, 10 * MINUTE, false],
  "444": [MINUTE + 30_000, 3 * MINUTE, false],
  "555": [2 * MINUTE + 30_000, 5 * MINUTE, false],
  "666": [4 * MINUTE + 30_000, 8 * MINUTE, false],
  "777": [6 * MINUTE + 30_000, 11 * MINUTE, false],
  "333bf": [null, 10 * MINUTE, true],
  "333oh": [MINUTE, 3 * MINUTE, false],
  clock: [30_000, 2 * MINUTE, false],
  minx: [2 * MINUTE, 4 * MINUTE, false],
  pyram: [30_000, 2 * MINUTE, false],
  skewb: [30_000, 2 * MINUTE, false],
  sq1: [MINUTE, 3 * MINUTE, false],
  "444bf": [null, 20 * MINUTE, true],
  "555bf": [null, 40 * MINUTE, true],
};

/** Ready-made rounds for an event: a typical first round, a final, and one with a tight cutoff to practise under pressure. */
export function roundPresets(eventId: string): RoundPreset[] {
  const event = timerEvent(eventId);
  const format = defaultFormat(eventId);
  if (event.kind === "fewest-moves") {
    return [{ id: "final", label: "Mean of 3", config: { roundTypeId: "f", format: "m", cutoff: null, timeLimit: null } }];
  }
  if (event.kind === "multi-blind") {
    return [
      { id: "bo1", label: "Best of 1", config: { roundTypeId: "f", format: "1", cutoff: null, timeLimit: null } },
      { id: "bo2", label: "Best of 2", config: { roundTypeId: "f", format: "2", cutoff: null, timeLimit: null } },
    ];
  }
  const [cutoff, limit, cumulative] = TYPICAL[eventId] ?? [null, 10 * MINUTE, false];
  const cutoffAttempts = format === "a" ? 2 : 1;
  const timeLimit = { ms: limit, cumulative };
  const presets: RoundPreset[] = [
    { id: "first", label: cutoff ? "First round (with cutoff)" : "First round", config: { roundTypeId: "1", format, cutoff: cutoff ? { attempts: cutoffAttempts, value: cutoff } : null, timeLimit } },
    { id: "final", label: "Final", config: { roundTypeId: "f", format, cutoff: null, timeLimit } },
  ];
  return presets;
}

// ---------------------------------------------------------------------------
// History: rounds from saved solves, and how they compare with practice

/** A simulated round read back from its solves. */
export interface SimRoundRecord<S extends AttemptInput & { startedAt: number; sim?: SimAttempt | null } = Solve> {
  roundId: string;
  config: SimRoundConfig;
  /** When its first attempt started. */
  startedAt: number;
  /** Its solves, by attempt. */
  solves: S[];
  result: RoundResult;
}

/**
 * Every simulated round in `solves` (any order; solves without `sim` are
 * left out), oldest first. A round whose attempts were partly deleted keeps
 * the ones that are left.
 */
export function simRounds<S extends AttemptInput & { startedAt: number; sim?: SimAttempt | null; deletedAt: number | null }>(solves: readonly S[]): SimRoundRecord<S>[] {
  const byRound = new Map<string, S[]>();
  for (const solve of solves) {
    if (!solve.sim || solve.deletedAt !== null) continue;
    const list = byRound.get(solve.sim.roundId) ?? [];
    list.push(solve);
    byRound.set(solve.sim.roundId, list);
  }
  return [...byRound.entries()]
    .map(([roundId, list]) => {
      const sorted = list.toSorted((a, b) => a.sim!.attempt - b.sim!.attempt);
      const config = sorted[0].sim!.round;
      return { roundId, config, startedAt: Math.min(...sorted.map((s) => s.startedAt)), solves: sorted, result: roundResult(config, sorted) };
    })
    .toSorted((a, b) => a.startedAt - b.startedAt);
}

export interface PeriodComparison {
  /** The period's key, from `periodOf` (a week's first day, say). */
  period: string;
  /** Simulated rounds in the period that have an average or mean. */
  rounds: number;
  /** The mean of their averages (DNF averages left out), or null. */
  simMean: number | null;
  /** DNF averages among them. */
  simDnfs: number;
  /** Practice averages in the period, of the same kind and size (each solve ending one counts once). */
  practiceCount: number;
  /** The mean of those (DNFs left out), or null. */
  practiceMean: number | null;
}

/**
 * Simulated rounds against practice, period by period. For each round with
 * an average (ao5) or mean (mo3), its value is set against the practice
 * averages of the same kind and size ended in the same period (rolling, over
 * `practice` in solve order: pass the practice solves on their own, without
 * the simulated ones). Periods with neither are left out; the result is in
 * period order.
 */
export function compareWithPractice(
  rounds: readonly SimRoundRecord<AttemptInput & { startedAt: number; sim?: SimAttempt | null }>[],
  practice: readonly (AttemptInput & { startedAt: number })[],
  periodOf: (ms: number) => string,
  kind: "average" | "mean",
): PeriodComparison[] {
  const size = kind === "average" ? 5 : 3;
  const periods = new Map<string, { sims: number[]; practice: number[] }>();
  const slot = (key: string) => {
    let entry = periods.get(key);
    if (!entry) {
      entry = { sims: [], practice: [] };
      periods.set(key, entry);
    }
    return entry;
  };
  for (const round of rounds) {
    if (round.result.averageKind !== kind || round.result.average === null) continue;
    slot(periodOf(round.startedAt)).sims.push(round.result.average);
  }
  rollingAverages(practice.map(solveValue), { kind, size }).forEach((value, end) => {
    if (value !== null) slot(periodOf(practice[end].startedAt)).practice.push(value);
  });
  const meanOf = (list: number[]) => {
    const finite = list.filter(Number.isFinite);
    return finite.length === 0 ? null : finite.reduce((s, v) => s + v, 0) / finite.length;
  };
  return [...periods.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([period, { sims, practice: list }]) => ({
      period,
      rounds: sims.length,
      simMean: meanOf(sims),
      simDnfs: sims.filter((v) => !Number.isFinite(v)).length,
      practiceCount: list.length,
      practiceMean: meanOf(list),
    }));
}

/** The first day (Monday) of the week `ms` falls in, local time, as `YYYY-MM-DD`. */
export function weekOf(ms: number): string {
  const d = new Date(ms);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
