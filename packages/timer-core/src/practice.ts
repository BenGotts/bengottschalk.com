// Practice analytics across every event, from the solves the timer already
// keeps: where practice time goes (a log by day and week, streaks, a
// calendar), how consistent the times are, how often they hit a target the
// person sets for each event, and how much the first solves of a sitting
// (the warm-up) differ from the rest.
//
// A "sitting" is one stretch of practice: solves (of any event) with no gap
// of more than `SITTING_GAP_MS` between one ending and the next starting.
// It isn't a timer session (Main or a branch), which can last for years.
//
// Values are what `solveValue` gives (milliseconds with any +2, move counts
// for FMC, Infinity for a DNF), as everywhere else in timer-core.
//
// Extending this: the stats that look at times (`consistency`,
// `consistencyByPeriod`, `warmUpEffect`) take a `value` function, so a later
// per-solve measure (a split's time, inspection used) can go through the same
// analysis. `practiceSolves` is where solves are chosen; anything that isn't
// ordinary practice (competition results now, simulated rounds later) is
// told apart there.

import { solveValue, type Solve } from "./solve";
import { addDays, localDate } from "./zone";

/** What practice analytics reads from a solve. */
export type PracticeSolve = Pick<Solve, "id" | "eventId" | "timeMs" | "penalty" | "startedAt" | "endedAt" | "fmc" | "multi" | "source" | "deletedAt">;

/** More than this between one solve ending and the next starting begins a new sitting. */
export const SITTING_GAP_MS = 30 * 60_000;

/** How many solves of an event at the start of a sitting count as warm-up. */
export const WARM_UP_SOLVES = 5;

/**
 * The solves practice analytics counts, oldest first: not deleted, and done
 * at home (competition attempts are judged results, not practice) unless
 * `includeCompetition`.
 */
export function practiceSolves<T extends PracticeSolve>(solves: readonly T[], { includeCompetition = false }: { includeCompetition?: boolean } = {}): T[] {
  return solves
    .filter((s) => s.deletedAt === null && (includeCompetition || s.source !== "competition"))
    .toSorted((a, b) => a.startedAt - b.startedAt);
}

/** When a solve ended: as recorded, or its start plus its time (typed and imported solves have no end). */
export const solveEnd = (solve: Pick<PracticeSolve, "startedAt" | "endedAt" | "timeMs">): number =>
  solve.endedAt ?? solve.startedAt + Math.max(0, solve.timeMs);

export interface Sitting<T> {
  /** When its first solve started. */
  start: number;
  /** When its last solve ended. */
  end: number;
  solves: T[];
}

/** Solves (oldest first) split into sittings wherever more than `gapMs` passes between solves. */
export function sittings<T extends PracticeSolve>(sorted: readonly T[], gapMs = SITTING_GAP_MS): Sitting<T>[] {
  const result: Sitting<T>[] = [];
  let current: Sitting<T> | null = null;
  for (const solve of sorted) {
    if (current === null || solve.startedAt - current.end > gapMs) {
      current = { start: solve.startedAt, end: solveEnd(solve), solves: [solve] };
      result.push(current);
      continue;
    }
    current.solves.push(solve);
    current.end = Math.max(current.end, solveEnd(solve));
  }
  return result;
}

/**
 * Time at the cube for each solve, by id: from the end of the solve before it
 * in the same sitting to its own end, which takes in scrambling and
 * inspection too. The first solve of a sitting counts only its own time.
 */
export function timeAtCube<T extends PracticeSolve>(groups: readonly Sitting<T>[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const { solves } of groups) {
    let previousEnd: number | null = null;
    for (const solve of solves) {
      const end = solveEnd(solve);
      result.set(solve.id, Math.max(0, end - (previousEnd ?? solve.startedAt)));
      previousEnd = Math.max(previousEnd ?? end, end);
    }
  }
  return result;
}

// The practice log.

export interface LogEntry {
  solves: number;
  /** Time at the cube (see `timeAtCube`). */
  practiceMs: number;
  /** Time on the clock: the solves' own times. */
  solvingMs: number;
}

export interface PeriodLog {
  /** The day (`YYYY-MM-DD`), or the Monday a week starts on. */
  period: string;
  total: LogEntry;
  /** By event id. */
  events: Record<string, LogEntry>;
}

const emptyEntry = (): LogEntry => ({ solves: 0, practiceMs: 0, solvingMs: 0 });

function addTo(entry: LogEntry, solves: number, practiceMs: number, solvingMs: number) {
  entry.solves += solves;
  entry.practiceMs += practiceMs;
  entry.solvingMs += solvingMs;
}

/** The Monday of the week a `YYYY-MM-DD` date is in. */
export function weekStart(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 is Sunday
  return addDays(date, -((weekday + 6) % 7));
}

/**
 * Solves and time spent each day, overall and by event, for the days with
 * any solves (oldest first). Days are calendar days in `timeZone` (this
 * runtime's own zone without one).
 */
export function dailyLog<T extends PracticeSolve>(sorted: readonly T[], { timeZone, gapMs = SITTING_GAP_MS }: { timeZone?: string | null; gapMs?: number } = {}): PeriodLog[] {
  const atCube = timeAtCube(sittings(sorted, gapMs));
  const days = new Map<string, PeriodLog>();
  for (const solve of sorted) {
    const date = localDate(solve.startedAt, timeZone);
    let day = days.get(date);
    if (!day) {
      day = { period: date, total: emptyEntry(), events: {} };
      days.set(date, day);
    }
    const practiceMs = atCube.get(solve.id) ?? 0;
    const solvingMs = Math.max(0, solve.timeMs);
    addTo(day.total, 1, practiceMs, solvingMs);
    addTo((day.events[solve.eventId] ??= emptyEntry()), 1, practiceMs, solvingMs);
  }
  return [...days.values()].toSorted((a, b) => a.period.localeCompare(b.period));
}

/** A daily log added up by week (weeks start on Monday). */
export function weeklyLog(days: readonly PeriodLog[]): PeriodLog[] {
  const weeks = new Map<string, PeriodLog>();
  for (const day of days) {
    const period = weekStart(day.period);
    let week = weeks.get(period);
    if (!week) {
      week = { period, total: emptyEntry(), events: {} };
      weeks.set(period, week);
    }
    addTo(week.total, day.total.solves, day.total.practiceMs, day.total.solvingMs);
    for (const [eventId, entry] of Object.entries(day.events)) addTo((week.events[eventId] ??= emptyEntry()), entry.solves, entry.practiceMs, entry.solvingMs);
  }
  return [...weeks.values()].toSorted((a, b) => a.period.localeCompare(b.period));
}

/** Each event's share of a log, most practiced (by time at the cube) first. */
export function eventTotals(log: readonly PeriodLog[]): { eventId: string; entry: LogEntry }[] {
  const totals = new Map<string, LogEntry>();
  for (const period of log) {
    for (const [eventId, entry] of Object.entries(period.events)) {
      let total = totals.get(eventId);
      if (!total) {
        total = emptyEntry();
        totals.set(eventId, total);
      }
      addTo(total, entry.solves, entry.practiceMs, entry.solvingMs);
    }
  }
  return [...totals].map(([eventId, entry]) => ({ eventId, entry })).toSorted((a, b) => b.entry.practiceMs - a.entry.practiceMs || b.entry.solves - a.entry.solves);
}

export interface Streaks {
  /** Days in a row with solves, up to today (or yesterday, while today has none yet). */
  current: number;
  longest: number;
  /** The last day of the longest streak (the latest, if two are as long). */
  longestEnd: string | null;
}

/** Practice streaks from the days that have solves (`YYYY-MM-DD`, any order). */
export function streaks(dates: Iterable<string>, today: string): Streaks {
  const days = [...new Set(dates)].toSorted();
  let longest = 0;
  let longestEnd: string | null = null;
  let run = 0;
  let previous: string | null = null;
  for (const day of days) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    if (run >= longest) {
      longest = run;
      longestEnd = day;
    }
    previous = day;
  }
  const practiced = new Set(days);
  let current = 0;
  let day = practiced.has(today) ? today : addDays(today, -1);
  while (practiced.has(day)) {
    current++;
    day = addDays(day, -1);
  }
  return { current, longest, longestEnd };
}

export interface CalendarDay {
  date: string;
  entry: LogEntry | null;
  /** 0 for no practice, then 1–4 by time at the cube (quartiles of the days practised in the calendar). */
  level: 0 | 1 | 2 | 3 | 4;
  /** False for the days of the first and last weeks outside `from`–`to`. */
  inRange: boolean;
}

/**
 * A calendar from `from` to `to` (inclusive), as weeks of seven days from
 * Monday, each day with its practice and a level for shading.
 */
export function practiceCalendar(days: readonly PeriodLog[], from: string, to: string): CalendarDay[][] {
  const byDate = new Map(days.map((d) => [d.period, d.total]));
  const times = days.filter((d) => d.period >= from && d.period <= to && d.total.practiceMs > 0).map((d) => d.total.practiceMs).toSorted((a, b) => a - b);
  const quartile = (q: number) => times[Math.min(times.length - 1, Math.floor(q * times.length))];
  const levelOf = (entry: LogEntry | undefined): CalendarDay["level"] => {
    if (!entry || entry.solves === 0) return 0;
    if (times.length === 0) return 1;
    if (entry.practiceMs >= quartile(0.75)) return 4;
    if (entry.practiceMs >= quartile(0.5)) return 3;
    if (entry.practiceMs >= quartile(0.25)) return 2;
    return 1;
  };
  const weeks: CalendarDay[][] = [];
  for (let monday = weekStart(from); monday <= to; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      const inRange = date >= from && date <= to;
      const entry = inRange ? byDate.get(date) : undefined;
      return { date, entry: entry ?? null, level: inRange ? levelOf(entry) : 0, inRange };
    }));
  }
  return weeks;
}

// Consistency and targets.

export interface Consistency {
  count: number;
  solved: number;
  dnfs: number;
  /** Mean of the solves that aren't DNFs. */
  mean: number | null;
  /** Population standard deviation of the solves that aren't DNFs. */
  sd: number | null;
  /** The standard deviation as a share of the mean, so events (and months) of different speeds compare. */
  cv: number | null;
  /** Solves at or under the target (a DNF never is); null without a target. */
  hits: number | null;
  /** Hits as a share of every solve, DNFs included; null without a target or solves. */
  hitRate: number | null;
}

/** How consistent some values are, and how often they hit `target` (in the same units). */
export function consistency(values: readonly number[], target: number | null = null): Consistency {
  const finite = values.filter((v) => Number.isFinite(v));
  const solved = finite.length;
  const mean = solved > 0 ? finite.reduce((a, b) => a + b, 0) / solved : null;
  const sd = mean === null ? null : Math.sqrt(finite.reduce((sum, v) => sum + (v - mean) ** 2, 0) / solved);
  const hits = target === null ? null : finite.filter((v) => v <= target).length;
  return {
    count: values.length,
    solved,
    dnfs: values.length - solved,
    mean,
    sd,
    cv: mean && sd !== null ? sd / mean : null,
    hits,
    hitRate: hits === null || values.length === 0 ? null : hits / values.length,
  };
}

export type PeriodKind = "day" | "week";

/** The day, or the Monday of the week, a solve belongs to. */
export function periodOf(startedAt: number, period: PeriodKind, timeZone?: string | null): string {
  const date = localDate(startedAt, timeZone);
  return period === "week" ? weekStart(date) : date;
}

export interface ConsistencyOptions<T> {
  target?: number | null;
  timeZone?: string | null;
  /** What's measured for each solve: by default its result (`solveValue`). */
  value?: (solve: T) => number;
}

/** `consistency` for each day or week with solves, oldest first. */
export function consistencyByPeriod<T extends PracticeSolve>(
  sorted: readonly T[],
  period: PeriodKind,
  { target = null, timeZone, value = solveValue }: ConsistencyOptions<T> = {},
): ({ period: string } & Consistency)[] {
  const groups = new Map<string, number[]>();
  for (const solve of sorted) {
    const key = periodOf(solve.startedAt, period, timeZone);
    let values = groups.get(key);
    if (!values) {
      values = [];
      groups.set(key, values);
    }
    values.push(value(solve));
  }
  return [...groups].toSorted(([a], [b]) => a.localeCompare(b)).map(([key, values]) => ({ period: key, ...consistency(values, target) }));
}

/**
 * A target to start from when none is set: the median of the latest 100
 * results, rounded down to a round step (half a second under 20 s, a second
 * under a minute, 5 s under 5 minutes, 30 s above; one move for FMC). About
 * half of recent solves hit it. Null with no results.
 */
export function suggestTarget(values: readonly number[], unit: "ms" | "moves" = "ms"): number | null {
  const recent = values.slice(-100).filter((v) => Number.isFinite(v)).toSorted((a, b) => a - b);
  if (recent.length === 0) return null;
  const median = recent[Math.floor((recent.length - 1) / 2)];
  if (unit === "moves") return Math.floor(median);
  const step = median < 20_000 ? 500 : median < 60_000 ? 1000 : median < 300_000 ? 5000 : 30_000;
  return Math.max(step, Math.floor(median / step) * step);
}

// Warm-up.

export interface PartStats {
  count: number;
  solved: number;
  mean: number | null;
}

export interface WarmUpEffect {
  /** Sittings with enough solves of the event to compare (at least `warmUp + minLater`). */
  sittings: number;
  /** The first `warmUp` solves of each of those sittings. */
  warmUp: PartStats;
  /** The rest of their solves. */
  later: PartStats;
  /**
   * How much slower the warm-up is than the rest of the same sitting
   * (positive is slower), averaged over sittings, so a sitting on a good or
   * bad day is compared with itself. Null with no sittings to compare.
   */
  difference: number | null;
  /** The same as a share of the later mean, averaged over sittings. */
  relative: number | null;
  /** The mean at each position in a sitting: 1, 2, …, with the last one taking every later solve too. */
  byPosition: { position: number; orLater: boolean; count: number; dnfs: number; mean: number | null }[];
}

const partStats = (values: readonly number[]): PartStats => {
  const finite = values.filter((v) => Number.isFinite(v));
  return { count: values.length, solved: finite.length, mean: finite.length > 0 ? finite.reduce((a, b) => a + b, 0) / finite.length : null };
};

/**
 * The warm-up effect for one event: its first `warmUp` solves in each sitting
 * against its later solves in the same sitting (other events' solves in the
 * sitting don't count towards its warm-up).
 */
export function warmUpEffect<T extends PracticeSolve>(
  groups: readonly Sitting<T>[],
  eventId: string,
  { warmUp = WARM_UP_SOLVES, minLater = 3, positions = 12, value = solveValue }: { warmUp?: number; minLater?: number; positions?: number; value?: (solve: T) => number } = {},
): WarmUpEffect {
  const warmValues: number[] = [];
  const laterValues: number[] = [];
  const differences: number[] = [];
  const relatives: number[] = [];
  const byPosition = Array.from({ length: positions }, () => [] as number[]);
  let counted = 0;
  for (const sitting of groups) {
    const values = sitting.solves.filter((s) => s.eventId === eventId).map(value);
    if (values.length < warmUp + minLater) continue;
    counted++;
    const warm = values.slice(0, warmUp);
    const later = values.slice(warmUp);
    warmValues.push(...warm);
    laterValues.push(...later);
    values.forEach((v, i) => byPosition[Math.min(i, positions - 1)].push(v));
    const w = partStats(warm).mean;
    const l = partStats(later).mean;
    if (w !== null && l !== null) {
      differences.push(w - l);
      relatives.push((w - l) / l);
    }
  }
  const average = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    sittings: counted,
    warmUp: partStats(warmValues),
    later: partStats(laterValues),
    difference: average(differences),
    relative: average(relatives),
    byPosition: byPosition.map((values, i) => {
      const stats = partStats(values);
      return { position: i + 1, orLater: i === positions - 1, count: values.length, dnfs: values.length - stats.solved, mean: stats.mean };
    }),
  };
}
