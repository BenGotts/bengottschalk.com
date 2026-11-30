// Practice streaks: runs of calendar days (in the person's own time zone)
// with at least one solve, and the calendar of practice days the stats show.
//
// Days are `YYYY-MM-DD` strings (see zone.ts). Every solve that isn't deleted
// counts, whatever session it's in, and competition attempts count too: a day
// at a competition is a day cubing. A streak that ended yesterday is still
// alive today, until today ends without a solve.

import { addDays, localDate } from "./zone";

/** Solves per day, keyed by `YYYY-MM-DD`. */
export type DayCounts = Map<string, number>;

/**
 * How many solves were done on each calendar day. `timeZone` picks the zone
 * (the runtime's own when left out: the person's, in a browser).
 */
export function practiceDays(solves: Iterable<{ startedAt: number; deletedAt: number | null }>, timeZone?: string | null): DayCounts {
  const counts: DayCounts = new Map();
  // Solves come in bursts on one day: reuse the last day worked out while still inside it.
  let dayStart = Infinity;
  let dayEnd = -Infinity;
  let day = "";
  for (const solve of solves) {
    if (solve.deletedAt !== null) continue;
    const at = solve.startedAt;
    if (!(at >= dayStart && at < dayEnd)) {
      day = localDate(at, timeZone);
      // Only cache by the runtime's zone, where Date gives the day's bounds directly.
      if (timeZone) {
        dayStart = Infinity;
        dayEnd = -Infinity;
      } else {
        const d = new Date(at);
        dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      }
    }
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
}

/** Adds up day counts (all events' practice from each event's). */
export function mergeDayCounts(...lists: readonly DayCounts[]): DayCounts {
  const merged: DayCounts = new Map();
  for (const list of lists) for (const [day, count] of list) merged.set(day, (merged.get(day) ?? 0) + count);
  return merged;
}

/** Whole days since 1970-01-01 for a `YYYY-MM-DD` date (calendar arithmetic, no time zone). */
export function dayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export interface StreakRun {
  /** Days in a row with a solve. */
  length: number;
  /** The first and last day of the run, `YYYY-MM-DD` (null for no run). */
  start: string | null;
  end: string | null;
}

export interface Streaks {
  /**
   * The streak still going: up to today when there's a solve today, or up to
   * yesterday when there isn't one yet (it's alive until today ends). 0 once a
   * whole day has gone by without a solve.
   */
  current: StreakRun;
  /** The longest run ever (the latest, of equals). */
  longest: StreakRun;
  /** Whether today has a solve yet: if not, a current streak ends tonight without one. */
  practicedToday: boolean;
  /** Days with at least one solve, ever. */
  daysPracticed: number;
}

const NO_RUN: StreakRun = { length: 0, start: null, end: null };

/** The current and longest streaks, with `today` the person's date (`localDate(Date.now())`). */
export function streaks(days: Iterable<string>, today: string): Streaks {
  const numbers = [...new Set(Array.from(days, dayNumber))].toSorted((a, b) => a - b);
  const todayNumber = dayNumber(today);
  const day = (n: number) => addDays(today, n - todayNumber);

  let longest = NO_RUN;
  let current = NO_RUN;
  let runStart = 0;
  for (let i = 0; i < numbers.length; i++) {
    if (i === 0 || numbers[i] !== numbers[i - 1] + 1) runStart = i;
    // A run ends where the next day isn't the day after.
    if (i + 1 < numbers.length && numbers[i + 1] === numbers[i] + 1) continue;
    const length = i - runStart + 1;
    const run = { length, start: day(numbers[runStart]), end: day(numbers[i]) };
    if (length >= longest.length) longest = run;
    if (numbers[i] === todayNumber || numbers[i] === todayNumber - 1) current = run;
  }
  // Days after today (a clock set wrong, or another device's) don't make a current streak.
  if (current.end !== null && dayNumber(current.end) > todayNumber) current = NO_RUN;
  return { current, longest, practicedToday: numbers.includes(todayNumber), daysPracticed: numbers.length };
}

export interface CalendarDay {
  date: string;
  count: number;
  /** 0 for no solves, then 1–4 by how many solves compared with the busiest day shown. */
  level: 0 | 1 | 2 | 3 | 4;
  /** Days after today, drawn empty. */
  future: boolean;
}

/**
 * The last `weeks` weeks as columns of seven days, oldest first, Monday at the
 * top, ending with the week that holds `today` (its later days are `future`).
 * Levels split the busiest shown day's count into quarters, so a heavy day
 * stands out and any day with a solve shows.
 */
export function practiceCalendar(counts: DayCounts, today: string, weeks: number): CalendarDay[][] {
  const todayNumber = dayNumber(today);
  // 1970-01-01 was a Thursday: Monday is 0 here.
  const weekday = (todayNumber + 3) % 7;
  const first = todayNumber - weekday - (weeks - 1) * 7;
  let busiest = 0;
  for (let n = first; n <= todayNumber; n++) busiest = Math.max(busiest, counts.get(addDays(today, n - todayNumber)) ?? 0);

  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d): CalendarDay => {
      const n = first + w * 7 + d;
      const date = addDays(today, n - todayNumber);
      const future = n > todayNumber;
      const count = future ? 0 : (counts.get(date) ?? 0);
      const level: CalendarDay["level"] = count === 0 ? 0 : count * 4 <= busiest ? 1 : count * 2 <= busiest ? 2 : count * 4 <= busiest * 3 ? 3 : 4;
      return { date, count, level, future };
    }),
  );
}

export interface PracticeTotal {
  solves: number;
  /** Time spent solving: each solve's own time (no +2), where it's known. */
  ms: number;
}

export interface PracticeTotals {
  today: PracticeTotal;
  week: PracticeTotal;
  all: PracticeTotal;
}

/**
 * Solves and time spent today, this week and ever, in one pass. `todayStart`
 * and `weekStart` are the moments the day and week began (see `startOfDay`
 * and `startOfWeek`). Deleted solves don't count.
 */
export function practiceTotals(
  solves: Iterable<{ startedAt: number; timeMs: number; deletedAt: number | null }>,
  { todayStart, weekStart }: { todayStart: number; weekStart: number },
): PracticeTotals {
  const today = { solves: 0, ms: 0 };
  const week = { solves: 0, ms: 0 };
  const all = { solves: 0, ms: 0 };
  for (const solve of solves) {
    if (solve.deletedAt !== null) continue;
    const ms = solve.timeMs > 0 ? solve.timeMs : 0;
    all.solves++;
    all.ms += ms;
    if (solve.startedAt >= weekStart) {
      week.solves++;
      week.ms += ms;
    }
    if (solve.startedAt >= todayStart) {
      today.solves++;
      today.ms += ms;
    }
  }
  return { today, week, all };
}

/** The moment the calendar day holding `ms` began, in this runtime's zone. */
export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** The moment the week (from Monday) holding `ms` began, in this runtime's zone. */
export function startOfWeek(ms: number): number {
  const d = new Date(ms);
  const sinceMonday = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday).getTime();
}
