// GET /api/sotd: Ben's Solve of the Day, public and read-only, for the MCP
// server's get_solve_of_the_day tool (Claude reads it when editing his Solve
// of the Day videos and writing their captions). Only the timer owner's
// marks are served (the user whose WCA ID is the site's), never anyone else's.

import { and, asc, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { WCA_ID } from "@bengottschalk/content/site";
import { formatRoundAverage, ordinal, roundName } from "@bengottschalk/timer-core/competition";
import { timerEvent } from "@bengottschalk/timer-core/events";
import type { TimerSession } from "@bengottschalk/timer-core/sessions";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { sotdClipboardText, sotdDetails, sotdResult } from "@bengottschalk/timer-core/sotd";
import { formatAverage, formatTime, type Precision } from "@bengottschalk/timer-core/time";
import { localDate } from "@bengottschalk/timer-core/zone";
import type { TimerDb } from "./db";
import { solve, sotdMark, timerSession, user } from "./schema";

const PRECISION: Precision = "hundredths";

const QuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  event: z.string().regex(/^[a-z0-9]{2,8}$/).optional(),
});

export interface SotdEntry {
  date: string;
  event: string;
  eventId: string;
  /** The result as shown: time with any +2 or DNF, or the move count for FMC. */
  result: string;
  timeMs: number;
  penalty: Solve["penalty"];
  scramble: string;
  comment: string;
  memo: string | null;
  fmcSolution: string | null;
  multi: { solved: number; attempted: number } | null;
  /** Home solves only: session stats at the moment of the solve. */
  ao5: string | null;
  ao12: string | null;
  personalBest: boolean;
  session: string | null;
  competition: {
    name: string;
    id: string;
    round: string;
    attempt: number;
    placed: string | null;
    official: boolean;
    roundAverage: string | null;
    records: string[];
  } | null;
  startedAt: string;
  stoppedAt: string | null;
  /** The same text the timer's "Copy for Claude" button gives. */
  text: string;
}

export interface SotdResponse {
  /** The day asked for (today in Ben's time zone when none was given). */
  date: string;
  timeZone: string | null;
  solves: SotdEntry[];
  /** When there's none on `date`: the most recent day with a Solve of the Day (for the event, if one was given). */
  latestDate: string | null;
}

/** The timer owner's account: the user with the site's WCA ID (the oldest, should there be two). */
async function owner(db: TimerDb): Promise<{ id: string; timeZone: string | null } | null> {
  const [row] = await db.select({ id: user.id, timeZone: user.timeZone }).from(user).where(eq(user.wcaId, WCA_ID)).orderBy(asc(user.createdAt)).limit(1);
  return row ?? null;
}

export function entry(date: string, marked: Solve, sessions: TimerSession[], solves: Solve[], timeZone: string | null): SotdEntry {
  const details = sotdDetails(marked, sessions, solves);
  const event = timerEvent(marked.eventId);
  const comp = marked.competition;
  return {
    date,
    event: event.name,
    eventId: marked.eventId,
    result: sotdResult(marked, PRECISION),
    timeMs: marked.timeMs,
    penalty: marked.penalty,
    scramble: marked.scramble,
    comment: marked.comment.trim(),
    memo: marked.memoMs === null ? null : formatTime(marked.memoMs, PRECISION),
    fmcSolution: marked.fmc?.solution ?? null,
    multi: marked.multi,
    ao5: comp || details.ao5 === null ? null : formatAverage(details.ao5, PRECISION),
    ao12: comp || details.ao12 === null ? null : formatAverage(details.ao12, PRECISION),
    personalBest: !comp && details.wasPersonalBest,
    session: comp ? null : details.sessionName,
    competition: comp
      ? {
        name: comp.competitionName,
        id: comp.competitionId,
        round: roundName(comp.roundTypeId),
        attempt: comp.attempt,
        placed: comp.position === null ? null : ordinal(comp.position),
        official: comp.status === "official",
        roundAverage: formatRoundAverage(marked.eventId, comp.roundAverage, PRECISION),
        records: [comp.singleRecord && `${comp.singleRecord} single`, comp.averageRecord && `${comp.averageRecord} average`].filter((r): r is string => Boolean(r)),
      }
      : null,
    startedAt: new Date(marked.startedAt).toISOString(),
    stoppedAt: marked.endedAt === null ? null : new Date(marked.endedAt).toISOString(),
    text: sotdClipboardText(details, PRECISION, timeZone),
  };
}

/**
 * A person's Solves of the Day (for one event, if given) on days from `from`
 * to `to` (inclusive), oldest first.
 */
export async function solvesOfTheDay(db: TimerDb, me: { id: string; timeZone: string | null }, { from, to, event }: { from: string; to: string; event?: string }): Promise<SotdEntry[]> {
  const marks = await db.select().from(sotdMark).where(and(
    eq(sotdMark.userId, me.id), isNull(sotdMark.deletedAt), event ? eq(sotdMark.eventId, event) : undefined,
    gte(sotdMark.date, from), lte(sotdMark.date, to),
  ));
  const entries: SotdEntry[] = [];
  // Each event's solves and sessions are read once, however many days it has a Solve of the Day. Deleted sets are
  // read too: their solves still count in their session.
  for (const eventId of new Set(marks.map((mark) => mark.eventId))) {
    const [rows, sessions] = await Promise.all([
      db.select().from(solve).where(and(eq(solve.userId, me.id), eq(solve.eventId, eventId), isNull(solve.deletedAt))),
      db.select().from(timerSession).where(and(eq(timerSession.userId, me.id), eq(timerSession.eventId, eventId))),
    ]);
    const eventSolves = rows.map(({ userId: _userId, seq: _seq, ...s }) => s);
    const eventSessions = sessions.map(({ userId: _userId, seq: _seq, ...s }) => s);
    const byId = new Map(eventSolves.map((s) => [s.id, s]));
    for (const mark of marks.filter((m) => m.eventId === eventId)) {
      const marked = byId.get(mark.solveId);
      if (marked) entries.push(entry(mark.date, marked, eventSessions, eventSolves, me.timeZone));
    }
  }
  return entries.toSorted((a, b) => a.date.localeCompare(b.date) || a.startedAt.localeCompare(b.startedAt));
}

/** Ben's Solve of the Day for each event on a day (today in his time zone by default), oldest first. */
export async function solveOfTheDay(db: TimerDb, { date, event, now = Date.now() }: { date?: string; event?: string; now?: number }): Promise<SotdResponse | null> {
  const me = await owner(db);
  if (!me) return null;
  const day = date ?? localDate(now, me.timeZone);
  const solves = await solvesOfTheDay(db, me, { from: day, to: day, event });

  let latestDate: string | null = null;
  if (solves.length === 0) {
    const live = and(eq(sotdMark.userId, me.id), isNull(sotdMark.deletedAt), event ? eq(sotdMark.eventId, event) : undefined);
    const [latest] = await db.select({ date: sotdMark.date }).from(sotdMark).where(live).orderBy(desc(sotdMark.date)).limit(1);
    latestDate = latest?.date ?? null;
  }
  return { date: day, timeZone: me.timeZone, solves, latestDate };
}

/** GET /api/sotd?date=YYYY-MM-DD&event=333: see `solveOfTheDay`. */
export async function handleSotd(request: Request, { db }: { db: TimerDb }): Promise<Response> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = QuerySchema.safeParse(params);
  if (!query.success) return Response.json({ error: "date must be YYYY-MM-DD and event a WCA event id, like 333." }, { status: 400 });
  const result = await solveOfTheDay(db, query.data);
  if (!result) return Response.json({ error: "No timer account has Ben's WCA ID yet." }, { status: 404 });
  // Short, so a new Solve of the Day shows up within a minute.
  return Response.json(result, { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" } });
}
