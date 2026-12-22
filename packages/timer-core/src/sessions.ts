// Sessions and sets.
//
// Each event has a Main session, whose solves set the person's overall PBs.
// Next to it they can keep named sessions ("Slow solving", "Roux"), which
// have PBs of their own and never count in Main. Inside any of these they can
// do a set: a run of solves (an ao100, or with no limit) timed on a fresh
// screen. A set's solves count in its session from the first one.
//
// A solve keeps the session or set it was done in forever. A session's view
// is its own solves plus those of its sets, in the order they were done, so
// nothing is moved or rewritten when a set starts or ends.
//
// How that's stored: one record type, with `parentId` and `status` saying
// which it is. (The status names are from when these were "branches" that had
// to be merged. They're kept so that records saved then, and devices still
// running that version, go on working.)
//
//   parentId  status       what it is
//   null      active       Main
//   set       merged       a set in `parentId`; running until `mergedAt` is set
//   Main's    discarded    a named session
//   Main's    active       a temporary session from the old version: works like a
//                          named session until the person says whether it counts in Main
//
// Deleting marks a record deleted (so the deletion syncs):
// - a deleted set's solves stay in its session, which goes on including them;
// - a deleted session's solves (and its sets) are deleted with it.

import type { Solve } from "./solve";

export type SessionStatus = "active" | "merged" | "discarded";

export interface TimerSession {
  id: string;
  eventId: string;
  /** What it belongs to: a set's session, or Main for a named session. Null for Main itself. */
  parentId: string | null;
  name: string;
  /** How many solves a set is for, like 100 for an ao100. Null for no limit. */
  goal: number | null;
  /** See the top of this file. */
  status: SessionStatus;
  createdAt: number;
  updatedAt: number;
  /** When a set ended; null while it's running. */
  mergedAt: number | null;
  deletedAt: number | null;
}

/**
 * Main sessions have a fixed id per event, so two devices that each start
 * timing 3×3 before syncing end up with the same main session.
 */
export const mainSessionId = (eventId: string): string => `main-${eventId}`;

export const isMainSession = (session: Pick<TimerSession, "parentId">): boolean => session.parentId === null;

export function createMainSession(eventId: string, now: number): TimerSession {
  return {
    id: mainSessionId(eventId),
    eventId,
    parentId: null,
    name: "Main",
    goal: null,
    status: "active",
    createdAt: now,
    updatedAt: now,
    mergedAt: null,
    deletedAt: null,
  };
}

type Kind = Pick<TimerSession, "parentId" | "status">;

/** Whether this is a set (its solves count in the session it belongs to). */
export const isSet = (session: Kind): boolean => session.parentId !== null && session.status === "merged";

/** Whether this is a session of its own next to Main, with its own PBs. */
export const isNamedSession = (session: Kind): boolean => session.parentId !== null && session.status !== "merged";

/** A temporary session from the old version, which the person hasn't yet said counts in Main or not. */
export const isOldTemporary = (session: Kind): boolean => session.parentId !== null && session.status === "active";

/** Which of the three a record is, in words other programs can read. */
export const sessionKind = (session: Kind): "main" | "session" | "set" => (session.parentId === null ? "main" : isSet(session) ? "set" : "session");

const goalOf = (goal: number | null) => (goal !== null && goal > 0 ? Math.floor(goal) : null);

export function createNamedSession(main: TimerSession, options: { id: string; name: string; now: number }): TimerSession {
  if (!isMainSession(main)) throw new Error("Sessions belong to an event's Main session.");
  return {
    id: options.id,
    eventId: main.eventId,
    parentId: main.id,
    name: options.name.trim() || "New session",
    goal: null,
    status: "discarded",
    createdAt: options.now,
    updatedAt: options.now,
    mergedAt: null,
    deletedAt: null,
  };
}

/** Starts a set in a session (Main or a named one). */
export function createSet(session: TimerSession, options: { id: string; name: string; goal: number | null; now: number }): TimerSession {
  if (isSet(session)) throw new Error("A set can't be started inside another set.");
  return {
    id: options.id,
    eventId: session.eventId,
    parentId: session.id,
    name: options.name.trim() || "Set",
    goal: goalOf(options.goal),
    status: "merged",
    createdAt: options.now,
    updatedAt: options.now,
    mergedAt: null,
    deletedAt: null,
  };
}

export const isRunning = (set: TimerSession): boolean => isSet(set) && set.mergedAt === null && set.deletedAt === null;

/** The set under way in a session, if any (the latest, should two devices have each started one). */
export function runningSet(session: Pick<TimerSession, "id">, sessions: readonly TimerSession[]): TimerSession | null {
  let latest: TimerSession | null = null;
  for (const other of sessions) {
    if (other.parentId === session.id && isRunning(other) && (latest === null || other.createdAt > latest.createdAt)) latest = other;
  }
  return latest;
}

export function endSet(set: TimerSession, now: number): TimerSession {
  if (!isRunning(set)) throw new Error("Only a set under way can end.");
  return { ...set, mergedAt: now, updatedAt: now };
}

/** Makes a set `by` solves longer, for "Add 5 more" once it's done. */
export function extendGoal(set: TimerSession, by: number, now: number): TimerSession {
  if (!isRunning(set) || set.goal === null) throw new Error("Only a set under way with a number of solves can be made longer.");
  if (!(by >= 1)) throw new Error("A set can only get longer.");
  return { ...set, goal: set.goal + Math.floor(by), updatedAt: now };
}

/** Answers for an old temporary session: it counts in Main, as a set (still under way with `running`, else ended). */
export function countInMain(session: TimerSession, now: number, { running = false } = {}): TimerSession {
  if (!isOldTemporary(session)) throw new Error("Only an old temporary session can become a set.");
  return { ...session, status: "merged", mergedAt: running ? null : now, updatedAt: now };
}

/** Answers for an old temporary session: it stays a session of its own. */
export function keepSeparate(session: TimerSession, now: number): TimerSession {
  if (!isOldTemporary(session)) throw new Error("Only an old temporary session can be kept separate.");
  return { ...session, status: "discarded", goal: null, updatedAt: now };
}

export function deleteSession(session: TimerSession, now: number): TimerSession {
  if (isMainSession(session)) throw new Error("A main session can't be deleted.");
  return { ...session, deletedAt: now, updatedAt: now };
}

/** Whether new solves can go in it: any session, and a set while it's under way. */
export const acceptsSolves = (session: TimerSession): boolean => session.deletedAt === null && (!isSet(session) || session.mergedAt === null);

/** Solves in the order they were done; ties keep the order they were made in. */
export function bySolveOrder(a: Solve, b: Solve): number {
  return a.startedAt - b.startedAt || a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}

/**
 * The solves a session shows, oldest first: its own and its sets' (including
 * deleted sets: see the top of this file). A set shows only its own.
 */
export function sessionSolves(session: TimerSession, sessions: readonly TimerSession[], solves: readonly Solve[]): Solve[] {
  const included = new Set([session.id]);
  for (const other of sessions) {
    if (other.parentId === session.id && isSet(other)) included.add(other.id);
  }
  return solves.filter((solve) => solve.deletedAt === null && included.has(solve.sessionId)).toSorted(bySolveOrder);
}

/** The session a solve counts in: its set's session, else the one it was done in. */
export function sessionOfSolve(solve: Pick<Solve, "sessionId">, sessions: readonly TimerSession[]): TimerSession | undefined {
  const own = sessions.find((s) => s.id === solve.sessionId);
  return own && isSet(own) ? sessions.find((s) => s.id === own.parentId) : own;
}

/** An event's named sessions, newest first. */
export function namedSessions(main: TimerSession, sessions: readonly TimerSession[]): TimerSession[] {
  return sessions
    .filter((session) => session.parentId === main.id && isNamedSession(session) && session.deletedAt === null)
    .toSorted((a, b) => b.createdAt - a.createdAt);
}

/** A session's solves (`view`) as worked out from `solves`, kept to update when solves are added. */
export interface SessionView {
  session: TimerSession;
  sessions: readonly TimerSession[];
  solves: readonly Solve[];
  view: Solve[];
}

/**
 * `sessionSolves(session, sessions, solves)`, carrying over `previous` when
 * the session and sessions are the same and `solves` only adds solves to the
 * end of the ones it was worked out from, all done after the view's last (as
 * saving one does). Then only the new solves are looked at; anything else
 * works the view out again.
 */
export function updateSessionSolves(previous: SessionView | null, session: TimerSession, sessions: readonly TimerSession[], solves: readonly Solve[]): SessionView {
  const full = (): SessionView => ({ session, sessions, solves, view: sessionSolves(session, sessions, solves) });
  if (!previous || previous.session !== session || previous.sessions !== sessions || solves.length < previous.solves.length) return full();
  for (let i = 0; i < previous.solves.length; i++) if (previous.solves[i] !== solves[i]) return full();
  if (solves.length === previous.solves.length) return previous;
  // Which of the new solves the session shows (sessionSolves on just them, with the same sessions).
  const added = sessionSolves(session, sessions, solves.slice(previous.solves.length));
  const last = previous.view.at(-1);
  if (added.length > 0 && last && bySolveOrder(last, added[0]) >= 0) return full();
  return { session, sessions, solves, view: added.length === 0 ? previous.view : previous.view.concat(added) };
}
