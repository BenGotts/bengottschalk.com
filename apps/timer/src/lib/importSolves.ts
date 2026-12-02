// Brings solves from another timer (csTimer, Twisty Timer) into this one:
// each group of them goes into an event's Main session or a named session of
// its own. A backup can hold well over 100,000 solves, so they're saved a
// batch at a time, reporting progress in between. Sync then sends them on in
// its own batches (see sync.ts).

import { uuidv7 } from "@bengottschalk/timer-core/id";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { createNamedSession, type TimerSession } from "@bengottschalk/timer-core/sessions";
import type { ImportSource, Penalty, Solve } from "@bengottschalk/timer-core/solve";
import { db, ensureMainSession, saveSession } from "./db";

/** A solve as another timer recorded it. */
export interface ImportedSolve {
  /** Without any +2. */
  timeMs: number;
  penalty: Penalty;
  scramble: string;
  comment: string;
  startedAt: number;
  /** Each phase's duration, when timed in phases (csTimer). */
  phasesMs?: number[] | null;
}

export interface ImportGroup {
  eventId: string;
  target: "main" | "named";
  /** The named session's name. An existing named session with that name (from an earlier import, say) is added to. */
  sessionName: string;
  solves: readonly ImportedSolve[];
}

export interface ImportResult {
  added: number;
  /** Solves already here (the same start, time and scramble), so not added again. */
  skipped: number;
}

/**
 * Solves saved per write. Matches how many changed solves the timer screen
 * patches in rather than reading the whole event again (useEventSolves), so
 * the screen keeps up while an import runs.
 */
const BATCH = 500;

/** The named session called `name` under `main`, made (dated back to `createdAt`) if there isn't one. */
async function namedSession(main: TimerSession, name: string, createdAt: number): Promise<TimerSession> {
  const existing = await db.sessions
    .where("eventId").equals(main.eventId)
    .filter((s) => s.parentId === main.id && s.kind === "named" && s.deletedAt === null && s.name === name.trim())
    .first();
  if (existing) return existing;
  const session = createNamedSession(main, { id: uuidv7(), name, now: Date.now(), createdAt });
  await saveSession(session);
  return session;
}

const solveKey = (solve: Pick<Solve, "startedAt" | "timeMs" | "scramble">) => `${solve.startedAt}|${solve.timeMs}|${solve.scramble}`;

/** Saves the groups' solves, calling `onProgress` after each batch. Importing the same file twice doesn't duplicate solves. */
export async function importSolves(groups: readonly ImportGroup[], from: ImportSource, onProgress: (done: number, total: number) => void): Promise<ImportResult> {
  const total = groups.reduce((n, group) => n + group.solves.length, 0);
  const seenByEvent = new Map<string, Set<string>>();
  let pending: Solve[] = [];
  let done = 0;
  let added = 0;
  let skipped = 0;

  const flush = async () => {
    if (pending.length > 0) await db.solves.bulkPut(pending);
    added += pending.length;
    pending = [];
    onProgress(done, total);
    // Lets the page draw the progress before the next batch.
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  for (const group of groups) {
    if (group.solves.length === 0) continue;
    const main = await ensureMainSession(group.eventId);
    const first = group.solves.reduce((min, s) => Math.min(min, s.startedAt), Infinity);
    const sessionId = group.target === "named" ? (await namedSession(main, group.sessionName, first)).id : main.id;
    let seen = seenByEvent.get(group.eventId);
    if (!seen) {
      const existing = await db.solves.where("eventId").equals(group.eventId).toArray();
      seen = new Set(existing.map(solveKey));
      seenByEvent.set(group.eventId, seen);
    }
    const blindfolded = timerEvent(group.eventId).blindfolded;
    const now = Date.now();
    for (const solve of group.solves) {
      done++;
      const key = solveKey(solve);
      if (seen.has(key)) {
        skipped++;
        continue;
      }
      seen.add(key);
      pending.push({
        id: uuidv7(solve.startedAt || now),
        eventId: group.eventId,
        sessionId,
        timeMs: solve.timeMs,
        penalty: solve.penalty,
        scramble: solve.scramble,
        comment: solve.comment,
        startedAt: solve.startedAt,
        endedAt: null,
        source: "home",
        competition: null,
        memoMs: blindfolded && solve.phasesMs?.length === 2 ? solve.phasesMs[0] : null,
        fmc: null,
        multi: null,
        entry: "import",
        timing: "imported",
        importedFrom: from,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      if (pending.length >= BATCH) await flush();
    }
  }
  await flush();
  return { added, skipped };
}
