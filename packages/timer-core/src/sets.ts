// Sets: their sizes and names, and how they compare over time. (How a set is
// stored, started and ended is in sessions.ts.)

import type { EventFormat } from "./events";
import { bySolveOrder, isSet, type TimerSession } from "./sessions";
import { solveValue, type Solve } from "./solve";
import { averageLabel, averageOf, type AverageKind, type AverageSpec } from "./stats";
import { localDate } from "./zone";

/** The sizes offered for a set, and the ones set history compares. Multi-Blind attempts take an hour each. */
export const setSizes = (format: EventFormat): readonly number[] => (format === "best" ? [3, 5, 10] : format === "mo3" ? [3, 12, 50, 100] : [5, 12, 50, 100]);

export const MAX_SET_SIZE = 10_000;
/** The smallest set: enough solves to average (Multi-Blind has no averages). */
export const minSetSize = (format: EventFormat): number => (format === "best" ? 1 : 3);

/** How `size` solves are averaged together: a mean under five (there's nothing to trim) and for mean-of-3 events. */
const averageKind = (format: EventFormat, size: number): AverageKind => (format === "mo3" || size < 5 ? "mean" : "average");

export const setSpec = (format: EventFormat, size: number): AverageSpec => ({ kind: averageKind(format, size), size });

/** "Ao100", "Mo3" or "5 attempts"; "No limit" without a size. */
export function setSizeName(format: EventFormat, size: number | null): string {
  if (size === null) return "No limit";
  if (format === "best") return `${size} ${size === 1 ? "attempt" : "attempts"}`;
  const label = averageLabel(setSpec(format, size));
  return label[0].toUpperCase() + label.slice(1);
}

/** Every value as one average (null under three, or for Multi-Blind, which has no averages). */
export function setAverage(format: EventFormat, values: readonly number[]): number | null {
  return format === "best" || values.length < 3 ? null : averageOf(values, averageKind(format, values.length));
}

/** A set with its solves and results. */
export interface SetRecord {
  set: TimerSession;
  /** Oldest first; at least one. */
  solves: Solve[];
  average: number | null;
  /** The best single (null if every solve is a DNF). */
  best: number | null;
  /**
   * The offered size this set is, when it was finished at exactly that many
   * solves: sets of one size can be compared by their averages. Null for no
   * limit, any other size, and a set that ended early.
   */
  size: number | null;
}

/** A session's sets that have solves, in the order they were done. The one under way is included. */
export function setRecords(session: Pick<TimerSession, "id">, sessions: readonly TimerSession[], solves: readonly Solve[], format: EventFormat): SetRecord[] {
  const sets = new Map(sessions.filter((s) => s.parentId === session.id && isSet(s) && s.deletedAt === null).map((s) => [s.id, { set: s, solves: [] as Solve[] }]));
  if (sets.size === 0) return [];
  for (const solve of solves) if (solve.deletedAt === null) sets.get(solve.sessionId)?.solves.push(solve);
  return [...sets.values()]
    .filter((record) => record.solves.length > 0)
    .map(({ set, solves: own }): SetRecord => {
      own.sort(bySolveOrder);
      const values = own.map(solveValue);
      const finite = values.filter((v) => Number.isFinite(v));
      return {
        set,
        solves: own,
        average: setAverage(format, values),
        best: finite.length > 0 ? finite.reduce((a, b) => Math.min(a, b)) : null,
        size: set.goal === values.length && setSizes(format).includes(values.length) ? values.length : null,
      };
    })
    .toSorted((a, b) => bySolveOrder(a.solves[0], b.solves[0]));
}

export interface SetComparison {
  /** Its place among the session's sets of the same size, 1 for the best average (ties share the better place). */
  rank: number;
  of: number;
  /** The average of the set of the same size before it. */
  previous: number | null;
}

/** How a set compares with the session's others of its size; null when its size isn't one that's compared. */
export function compareSet(record: SetRecord, records: readonly SetRecord[]): SetComparison | null {
  const { size, average } = record;
  if (size === null || average === null) return null;
  const same = records.filter((r) => r.size === size && r.average !== null);
  const at = same.findIndex((r) => r.set.id === record.set.id);
  return {
    rank: same.filter((r) => r.set.id !== record.set.id && r.average! < average).length + 1,
    of: at < 0 ? same.length + 1 : same.length,
    previous: at > 0 ? same[at - 1].average : null,
  };
}

/** One calendar day's solves in a session. */
export interface SessionDay {
  /** `YYYY-MM-DD`, in the person's time zone. */
  date: string;
  startedAt: number;
  solves: Solve[];
  /** The sets done (or started) that day, in order. */
  setIds: string[];
}

/** A session's solves (oldest first) by the day they were done, oldest day first. */
export function sessionDays(solves: readonly Solve[], sets: readonly Pick<TimerSession, "id">[], timeZone?: string | null): SessionDay[] {
  const isSetId = new Set(sets.map((s) => s.id));
  const days: SessionDay[] = [];
  for (const solve of solves) {
    const date = localDate(solve.startedAt, timeZone);
    let day = days.at(-1);
    if (!day || day.date !== date) days.push(day = { date, startedAt: solve.startedAt, solves: [], setIds: [] });
    day.solves.push(solve);
    if (isSetId.has(solve.sessionId) && !day.setIds.includes(solve.sessionId)) day.setIds.push(solve.sessionId);
  }
  return days;
}
