// Personal bests: for each event, the best single and the best of each
// average, with the solve that set it (the last solve of an average), so the
// page can say when and open what it's made of.
//
// PBs only ever come from an event's Main session as `sessionSolves` shows it:
// its own solves and those of its merged temporary sessions. Anything else (an
// active or discarded temporary session, or a session kept apart on purpose,
// like drills or a different puzzle) never counts. Competition attempts are
// saved into Main, so they count, as they do in Main's stats.
//
// The averages are the same ones the stats panel works out (`sessionStats`,
// which slides a sorted window along the solves), so a PB here is always the
// "best" there. Equal bests keep the earliest: that's when it was set.

import { timerEvent, TIMER_EVENTS } from "./events";
import { multiBlindResultPoints, multiBlindStats } from "./multi";
import { isMainSession, mainSessionId, sessionSolves, type TimerSession } from "./sessions";
import { solveValue, type Solve } from "./solve";
import { DEFAULT_AVERAGES, averageLabel, sessionStats, type AverageSpec } from "./stats";

/** A best: its value, and where it ends in the event's Main solves. */
export interface PersonalBest {
  /** Milliseconds, or moves for FMC (never a DNF: an event with only DNFs has no best). */
  value: number;
  /** Index (in `EventBests.solves`) of the solve that set it: the single, or an average's last solve. */
  end: number;
  /** That solve, for its date. */
  solve: Solve;
}

export interface AverageBest {
  spec: AverageSpec;
  label: string;
  /** Null until there are enough solves for one that isn't a DNF. */
  best: PersonalBest | null;
}

export interface EventBests {
  eventId: string;
  /** The event's Main solves, oldest first: what the bests are worked out from, and what an average opens. */
  solves: Solve[];
  /**
   * The best single: the fastest time (fewest moves for FMC). For Multi-Blind,
   * the best result by WCA ranking (more points, then less time), with
   * `value` its points.
   */
  single: PersonalBest | null;
  /** Each of `specs` in order. Multi-Blind has no averages, so none. */
  averages: AverageBest[];
}

/** The averages the PB page lists: mo3, ao5, ao12, ao50, ao100 and ao1000. */
export const PB_AVERAGES: readonly AverageSpec[] = DEFAULT_AVERAGES;

const placed = (solves: readonly Solve[], value: number | null, end: number | null): PersonalBest | null =>
  value === null || end === null || !Number.isFinite(value) ? null : { value, end, solve: solves[end] };

/** The bests over one event's Main solves (oldest first, as `sessionSolves` gives them). */
export function eventBests(eventId: string, solves: Solve[], specs: readonly AverageSpec[] = PB_AVERAGES): EventBests {
  if (timerEvent(eventId).kind === "multi-blind") {
    const { bestIndex } = multiBlindStats(solves);
    const points = bestIndex === null ? null : multiBlindResultPoints(solves[bestIndex]);
    const single = bestIndex === null || points === null ? null : { value: points, end: bestIndex, solve: solves[bestIndex] };
    return { eventId, solves, single, averages: [] };
  }
  const stats = sessionStats(solves.map(solveValue), specs);
  return {
    eventId,
    solves,
    single: placed(solves, stats.best, stats.bestIndex),
    averages: stats.averages.map(({ spec, best, bestEnd }) => ({ spec, label: averageLabel(spec), best: placed(solves, best, bestEnd) })),
  };
}

/** WCA order, then any other events by id. */
const EVENT_ORDER = new Map(TIMER_EVENTS.map((event, index) => [event.id, index]));
const byEventOrder = (a: string, b: string) => (EVENT_ORDER.get(a) ?? Infinity) - (EVENT_ORDER.get(b) ?? Infinity) || a.localeCompare(b);

/**
 * Every event's bests, for the events with solves in their Main session, in
 * WCA order. `sessions` and `solves` can be everything on the device: only
 * each event's Main session view is used (see the top of this file).
 */
export function personalBests(sessions: readonly TimerSession[], solves: readonly Solve[], specs: readonly AverageSpec[] = PB_AVERAGES): EventBests[] {
  // Only the session with the event's fixed Main id is its Main, whatever else has no parent.
  const mains = sessions.filter((session) => isMainSession(session) && session.id === mainSessionId(session.eventId) && session.deletedAt === null);
  const byEvent = new Map<string, Solve[]>();
  for (const solve of solves) {
    const list = byEvent.get(solve.eventId);
    if (list) list.push(solve);
    else byEvent.set(solve.eventId, [solve]);
  }
  return mains
    .toSorted((a, b) => byEventOrder(a.eventId, b.eventId))
    .map((main) => sessionSolves(main, sessions, byEvent.get(main.eventId) ?? []))
    .filter((list) => list.length > 0)
    .map((list) => eventBests(list[0].eventId, list, specs));
}

/** The sessions whose solves can count toward PBs: each Main and its merged branches (for reading only those solves). */
export function pbSessionIds(sessions: readonly TimerSession[]): string[] {
  const mainIds = new Set(sessions.filter((s) => isMainSession(s) && s.id === mainSessionId(s.eventId)).map((s) => s.id));
  return sessions.filter((s) => mainIds.has(s.id) || (s.parentId !== null && mainIds.has(s.parentId) && s.status === "merged")).map((s) => s.id);
}
