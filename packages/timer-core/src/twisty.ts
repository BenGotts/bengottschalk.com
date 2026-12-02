// Reads a Twisty Timer backup. Cubic Timer, an Android fork of Twisty Timer,
// writes the same file. It's a header line, then one solve per line, every
// field in double quotes and separated by semicolons:
//
//   "Puzzle";"Category";"Time(millis)";"Date(millis)";"Scramble";"Penalty";"Comment"
//
// What the numbers mean, from Twisty Timer's source (PuzzleUtils.applyPenalty
// and TimerFragment):
// - Penalty is 0 (none), 1 (+2) or 2 (DNF). 10 marks a placeholder row Twisty
//   saves to keep an empty category, not a solve.
// - Time is in milliseconds and already includes a +2; here a solve's time
//   doesn't, so the 2 seconds come off. A DNF keeps the time it was stopped
//   at, or 0 when there was none (a DNF for overrunning inspection).
// - Date is when the solve was saved, which is when it stopped, so it
//   started its time (without any +2) before that.
//
// Twisty doesn't escape quotes inside fields when it writes the file, so the
// reader is lenient: a quote only ends a field when a separator or the end of
// the line follows it, and a line with too many fields keeps the extra ones
// in its comment (the last field, the only one that can hold a semicolon).
//
// Solves are grouped by puzzle and category. A category is either the
// puzzle's usual practice ("Normal"), another WCA event done on the same
// puzzle (OH, BLD), or anything else: a cube, a method, an occasion. Those go
// into named sessions, so they never count in an event's Main.

import { isTimerEvent, TIMER_EVENTS, timerEvent } from "./events";
import type { Penalty } from "./solve";

export interface TwistySolve {
  /** Without any +2 (see the top of this file). */
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  comment: string;
  /** Wall clock, milliseconds: worked out from when the solve was saved. */
  startedAt: number;
}

/** Where a group of solves goes by default: its event's Main, a named session of its own, or nowhere. */
export type TwistyTarget = "main" | "named" | "skip";

export interface TwistyGroup {
  /** Twisty's puzzle, like `333`, `pyra` or `sq1`. */
  puzzle: string;
  /** The category without spaces around it, like `Normal` or `stone`. */
  category: string;
  /** The WCA event it most likely is, or null if the puzzle isn't one this timer has. */
  eventId: string | null;
  target: TwistyTarget;
  /** Oldest first. */
  solves: TwistySolve[];
}

export interface TwistyBackup {
  groups: TwistyGroup[];
  /** Lines that weren't a solve that could be read. */
  unreadable: number;
}

/** Twisty's puzzle names that aren't WCA event ids (the rest, like `333` or `sq1`, are). */
const PUZZLES: Record<string, string> = {
  pyra: "pyram",
  mega: "minx",
  "333bld": "333bf",
  "444bld": "444bf",
  "555bld": "555bf",
};

/** Categories that are another WCA event done on the puzzle, by puzzle (`*` for any). */
const CATEGORY_EVENTS: { puzzles: string[]; pattern: RegExp; eventId: string }[] = [
  { puzzles: ["333"], pattern: /^(oh|1h|one ?hand(ed)?)$/, eventId: "333oh" },
  { puzzles: ["333"], pattern: /^(bld|3bld|blind(fold(ed)?)?)$/, eventId: "333bf" },
  { puzzles: ["333"], pattern: /^(mbld|multi ?(bld|blind)?)$/, eventId: "333mbf" },
  { puzzles: ["333"], pattern: /^(fmc|fewest moves)$/, eventId: "333fm" },
  // Only if the timer has it (feet is no longer a WCA event): otherwise feet solves stay in a named 3×3 session.
  { puzzles: ["333"], pattern: /^(feet|ft|with feet)$/, eventId: "333ft" },
  { puzzles: ["444"], pattern: /^(bld|4bld)$/, eventId: "444bf" },
  { puzzles: ["555"], pattern: /^(bld|5bld)$/, eventId: "555bf" },
];

const puzzleEvent = (puzzle: string): string | null => {
  const id = PUZZLES[puzzle] ?? puzzle;
  return isTimerEvent(id) ? id : null;
};

/** The event a category says the solves really are, when it's another WCA event on the same puzzle. */
function categoryEvent(puzzleEventId: string, category: string): string | null {
  const name = category.toLowerCase().replaceAll(/[\s_-]+/g, " ");
  const match = CATEGORY_EVENTS.find((entry) => entry.puzzles.includes(puzzleEventId) && entry.pattern.test(name));
  return match && isTimerEvent(match.eventId) ? match.eventId : null;
}

/** The event and default target for a puzzle and category with `count` solves. */
export function guessTwistyGroup(puzzle: string, category: string, count: number): Pick<TwistyGroup, "eventId" | "target"> {
  const base = puzzleEvent(puzzle);
  if (base === null) return { eventId: null, target: "skip" };
  const variant = categoryEvent(base, category);
  const eventId = variant ?? base;
  // FMC and Multi-Blind need move counts and cube counts, which Twisty doesn't keep.
  if (count === 0 || timerEvent(eventId).kind !== "time") return { eventId, target: "skip" };
  return { eventId, target: variant !== null || category.toLowerCase() === "normal" ? "main" : "named" };
}

const isLineEnd = (c: string | undefined) => c === undefined || c === "\n" || c === "\r";

/** The file's lines, each as its fields (see the top of this file for how quotes are read). */
export function readTwistyLines(text: string, separator = ";"): string[][] {
  const lines: string[][] = [];
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let fields: string[] = [];
  while (i < n) {
    let value = "";
    if (text[i] === '"') {
      let from = i + 1;
      for (;;) {
        const quote = text.indexOf('"', from);
        if (quote === -1) {
          // No closing quote: the rest of the file.
          value += text.slice(from);
          i = n;
          break;
        }
        value += text.slice(from, quote);
        const next = text[quote + 1];
        if (next === separator || isLineEnd(next)) {
          i = quote + 1;
          break;
        }
        if (next === '"') {
          value += '"';
          // `""` then the end of the field: a quote Twisty left unescaped, then the closing one.
          if (text[quote + 2] === separator || isLineEnd(text[quote + 2])) {
            i = quote + 2;
            break;
          }
          from = quote + 2;
          continue;
        }
        // A lone quote inside the field.
        value += '"';
        from = quote + 1;
      }
    } else {
      let end = i;
      while (end < n && text[end] !== separator && !isLineEnd(text[end])) end++;
      value = text.slice(i, end);
      i = end;
    }
    fields.push(value);
    if (text[i] === separator) {
      i++;
      if (i === n) fields.push("");
      continue;
    }
    if (text[i] === "\r") i++;
    if (text[i] === "\n") i++;
    if (fields.length > 1 || fields[0] !== "") lines.push(fields);
    fields = [];
  }
  if (fields.length > 0) lines.push(fields);
  return lines;
}

/** Whether a file's text starts like a Twisty Timer (or Cubic Timer) backup. */
export function looksLikeTwistyBackup(text: string): boolean {
  const firstLine = text.slice(0, 300).split(/\r?\n/, 1)[0].replaceAll('"', "").toLowerCase();
  return firstLine.startsWith("puzzle") && firstLine.includes("time(millis)");
}

const PENALTIES: Record<string, Penalty> = { "0": "none", "1": "+2", "2": "dnf" };
const wholeNumber = /^\d+$/;

/** One line as a solve, or null if it isn't one (a placeholder or something unreadable). */
function readSolve(fields: string[]): { puzzle: string; category: string; solve: TwistySolve } | null {
  if (fields.length < 6) return null;
  const [puzzle, category, time, date, scramble, penaltyCode] = fields;
  const penalty = PENALTIES[penaltyCode.trim()];
  if (penalty === undefined || !wholeNumber.test(time.trim()) || !wholeNumber.test(date.trim()) || !puzzle.trim()) return null;
  const stored = Number(time);
  const savedAt = Number(date);
  const timeMs = penalty === "+2" ? Math.max(0, stored - 2000) : stored;
  return {
    puzzle: puzzle.trim(),
    category: category.trim(),
    solve: { timeMs, penalty, scramble, comment: fields.slice(6).join(";"), startedAt: Math.max(0, savedAt - timeMs) },
  };
}

const EVENT_ORDER = new Map(TIMER_EVENTS.map((event, i) => [event.id, i]));
const TARGET_ORDER = { main: 0, named: 1, skip: 2 } satisfies Record<TwistyTarget, number>;

/** Reads a Twisty Timer or Cubic Timer backup (the file's text). Throws if it isn't one. */
export function parseTwistyBackup(text: string): TwistyBackup {
  if (!looksLikeTwistyBackup(text)) throw new Error("That file isn't a Twisty Timer backup (it has no Twisty header line).");
  const lines = readTwistyLines(text).slice(1);
  const groups = new Map<string, { puzzle: string; category: string; solves: TwistySolve[] }>();
  let unreadable = 0;
  for (const fields of lines) {
    const read = readSolve(fields);
    if (!read) {
      // Placeholders for empty categories aren't solves, but aren't a problem either.
      if (fields[5]?.trim() !== "10") unreadable++;
      continue;
    }
    // Categories that differ only in spaces around them (`stone` and `stone `) are the same.
    const key = `${read.puzzle}\u0000${read.category}`;
    const group = groups.get(key) ?? { puzzle: read.puzzle, category: read.category, solves: [] };
    group.solves.push(read.solve);
    groups.set(key, group);
  }
  if (groups.size === 0) throw new Error("No solves were found in that Twisty Timer backup.");
  return {
    unreadable,
    groups: [...groups.values()]
      .map((group) => ({ ...group, ...guessTwistyGroup(group.puzzle, group.category, group.solves.length), solves: group.solves.toSorted((a, b) => a.startedAt - b.startedAt) }))
      .toSorted((a, b) =>
        (a.eventId === null ? Infinity : EVENT_ORDER.get(a.eventId) ?? Infinity) - (b.eventId === null ? Infinity : EVENT_ORDER.get(b.eventId) ?? Infinity)
        || TARGET_ORDER[a.target] - TARGET_ORDER[b.target]
        || a.puzzle.localeCompare(b.puzzle)
        || a.category.localeCompare(b.category, undefined, { sensitivity: "base" })),
  };
}
