// GET /api/mcp/{me,solves,stats,sotd}: the signed-in person's own solves, for
// the MCP server's personal tools (mcp.bengottschalk.com), so they can ask
// Claude to look into their solving. Each request carries an access token the
// timer issued to an MCP client the person signed in to (see src/lib/auth.ts
// and src/app/api/mcp/[view]/route.ts); only that person's data is served.
//
// Results are as the timer shows them ("12.34", "DNF (15.20)", "28 moves")
// alongside plain numbers for working with: seconds for timed events, moves
// for Fewest Moves, null for a DNF.

import { and, asc, count, eq, gte, isNull, lt, max, min } from "drizzle-orm";
import { requireMcpAuth } from "@better-auth/mcp";
import { z } from "zod";
import { SOLVES_SCOPE, type Auth } from "@/lib/auth";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { createMainSession, sessionKind, sessionSolves, type TimerSession } from "@bengottschalk/timer-core/sessions";
import { solveValue, timingOf, type Solve } from "@bengottschalk/timer-core/solve";
import { sotdResult } from "@bengottschalk/timer-core/sotd";
import { sessionStats, type AverageSpec } from "@bengottschalk/timer-core/stats";
import { formatAverage, formatTime, type Precision } from "@bengottschalk/timer-core/time";
import { addDays, endOfDay, localDate, zonedTime } from "@bengottschalk/timer-core/zone";
import type { TimerDb } from "./db";
import { solve, sotdMark, timerSession, user } from "./schema";
import { solvesOfTheDay } from "./sotd";

const PRECISION: Precision = "hundredths";
export const MAX_SOLVES = 10_000;
const DEFAULT_SOLVES = 1_000;
/** Stats go back this far when no `from` is given. */
const DEFAULT_STATS_DAYS = 90;

export interface Me {
  id: string;
  name: string;
  wcaId: string | null;
  timeZone: string | null;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const event = z.string().regex(/^[a-z0-9]{2,8}$/);

const SolvesQuery = z.object({
  event,
  from: date.optional(),
  to: date.optional(),
  source: z.enum(["home", "competition", "all"]).default("all"),
  limit: z.coerce.number().int().min(1).max(MAX_SOLVES).default(DEFAULT_SOLVES),
  scrambles: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
});

const StatsQuery = z.object({
  event,
  from: date.optional(),
  to: date.optional(),
  source: z.enum(["home", "competition", "all"]).default("home"),
});

const SotdQuery = z.object({
  event: event.optional(),
  from: date.optional(),
  to: date.optional(),
});

type Source = "home" | "competition" | "all";

/** A value as a plain number: seconds (to the millisecond) for timed events, moves for FMC, null for a DNF. */
function plain(eventId: string, value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return timerEvent(eventId).kind === "fewest-moves" ? Math.round(value * 100) / 100 : Math.round(value) / 1000;
}

/** A single as the timer shows it. */
const shownSingle = (eventId: string, value: number | null) =>
  value === null ? null : timerEvent(eventId).kind === "fewest-moves" && Number.isFinite(value) ? `${value}` : formatTime(value, PRECISION);

/** An average as the timer shows it (FMC means keep two decimals). */
const shownAverage = (eventId: string, value: number | null) =>
  value === null ? null : timerEvent(eventId).kind === "fewest-moves" && Number.isFinite(value) ? value.toFixed(2) : formatAverage(value, PRECISION);

/** The moments a date range covers, in the person's time zone: [start, end). */
function range(me: Me, from: string | undefined, to: string | undefined) {
  return {
    start: from ? zonedTime(from, 0, me.timeZone) : null,
    end: to ? endOfDay(to, me.timeZone) : null,
  };
}

async function eventSolves(db: TimerDb, me: Me, eventId: string, { from, to, source }: { from?: string; to?: string; source: Source }): Promise<Solve[]> {
  const { start, end } = range(me, from, to);
  const rows = await db.select().from(solve).where(and(
    eq(solve.userId, me.id), eq(solve.eventId, eventId), isNull(solve.deletedAt),
    start === null ? undefined : gte(solve.startedAt, start),
    end === null ? undefined : lt(solve.startedAt, end),
    source === "all" ? undefined : eq(solve.source, source),
  )).orderBy(asc(solve.startedAt), asc(solve.createdAt), asc(solve.id));
  return rows.map(({ userId: _userId, seq: _seq, ...s }) => s);
}

/** Every session and set of an event, deleted ones too: a deleted set's solves still count in its session. */
async function eventSessions(db: TimerDb, me: Me, eventId: string): Promise<TimerSession[]> {
  const rows = await db.select().from(timerSession).where(and(eq(timerSession.userId, me.id), eq(timerSession.eventId, eventId)));
  return rows.map(({ userId: _userId, seq: _seq, ...s }) => s);
}

// ---------------------------------------------------------------------------
// me: who's signed in, and what they've solved

export async function overview(db: TimerDb, me: Me) {
  const [events, allSessions, sotds] = await Promise.all([
    db.select({
      eventId: solve.eventId,
      source: solve.source,
      solves: count(),
      first: min(solve.startedAt),
      last: max(solve.startedAt),
    }).from(solve).where(and(eq(solve.userId, me.id), isNull(solve.deletedAt))).groupBy(solve.eventId, solve.source),
    db.select().from(timerSession).where(eq(timerSession.userId, me.id)).orderBy(asc(timerSession.createdAt)),
    db.select({ eventId: sotdMark.eventId, count: count(), latest: max(sotdMark.date) }).from(sotdMark)
      .where(and(eq(sotdMark.userId, me.id), isNull(sotdMark.deletedAt))).groupBy(sotdMark.eventId),
  ]);
  const sessionCounts = await db.select({ sessionId: solve.sessionId, solves: count() }).from(solve)
    .where(and(eq(solve.userId, me.id), isNull(solve.deletedAt), eq(solve.source, "home"))).groupBy(solve.sessionId);
  const ownSolves = new Map(sessionCounts.map((row) => [row.sessionId, row.solves]));
  // A session's solves include its sets' (deleted sets' too).
  const solvesIn = (s: TimerSession) => [s, ...allSessions.filter((other) => other.parentId === s.id && sessionKind(other) === "set")]
    .reduce((sum, { id }) => sum + (ownSolves.get(id) ?? 0), 0);

  const sessions = allSessions.filter((s) => s.deletedAt === null);
  const day = (ms: number | null) => (ms === null ? null : localDate(ms, me.timeZone));
  const eventIds = [...new Set([...events.map((e) => e.eventId), ...sessions.map((s) => s.eventId)])];
  return {
    name: me.name,
    wcaId: me.wcaId,
    timeZone: me.timeZone,
    today: localDate(Date.now(), me.timeZone),
    events: eventIds.map((eventId) => {
      const rows = events.filter((e) => e.eventId === eventId);
      const home = rows.find((r) => r.source === "home");
      const comp = rows.find((r) => r.source === "competition");
      const sotd = sotds.find((s) => s.eventId === eventId);
      const firsts = rows.map((r) => r.first).filter((v): v is number => v !== null);
      const lasts = rows.map((r) => r.last).filter((v): v is number => v !== null);
      return {
        eventId,
        event: timerEvent(eventId).name,
        homeSolves: home?.solves ?? 0,
        competitionSolves: comp?.solves ?? 0,
        firstSolve: firsts.length ? day(Math.min(...firsts)) : null,
        lastSolve: lasts.length ? day(Math.max(...lasts)) : null,
        solvesOfTheDay: sotd?.count ?? 0,
        latestSolveOfTheDay: sotd?.latest ?? null,
        sessions: sessions.filter((s) => s.eventId === eventId).map((s) => ({
          name: s.name,
          kind: sessionKind(s),
          // A set's solves are also in its session's count.
          in: sessionKind(s) === "set" ? allSessions.find((other) => other.id === s.parentId)?.name ?? null : null,
          goal: s.goal,
          solves: solvesIn(s),
          created: day(s.createdAt),
        })),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// solves: one event's solves, as a table

export const SOLVE_COLUMNS = [
  "date", "startedAt", "result", "value", "penalty", "source", "session", "competition", "comment", "memo", "timing", "multi", "scramble",
] as const;

export async function solveTable(db: TimerDb, me: Me, query: z.infer<typeof SolvesQuery>) {
  const [all, sessions] = await Promise.all([eventSolves(db, me, query.event, query), eventSessions(db, me, query.event)]);
  const names = new Map(sessions.filter((s) => s.deletedAt === null || sessionKind(s) === "set").map((s) => [s.id, s.name]));
  const solves = all.slice(-query.limit);
  const columns = SOLVE_COLUMNS.filter((c) => c !== "scramble" || query.scrambles);
  const rows = solves.map((s) => {
    const comp = s.competition;
    const row: Record<(typeof SOLVE_COLUMNS)[number], unknown> = {
      date: localDate(s.startedAt, me.timeZone),
      startedAt: new Date(s.startedAt).toISOString(),
      result: sotdResult(s, PRECISION),
      value: plain(s.eventId, solveValue(s)),
      penalty: s.penalty,
      source: s.source,
      session: comp ? null : names.get(s.sessionId) ?? null,
      competition: comp ? `${comp.competitionName}, ${comp.roundTypeId} attempt ${comp.attempt}` : null,
      comment: s.comment.trim() || null,
      memo: s.memoMs === null ? null : plain(s.eventId, s.memoMs),
      timing: timingOf(s),
      multi: s.multi ? `${s.multi.solved}/${s.multi.attempted}` : null,
      scramble: s.scramble,
    };
    return columns.map((c) => row[c]);
  });
  return {
    event: timerEvent(query.event).name,
    eventId: query.event,
    timeZone: me.timeZone,
    unit: timerEvent(query.event).kind === "fewest-moves" ? "moves" : "seconds",
    total: all.length,
    returned: solves.length,
    /** When more solves matched than `limit`, the earliest were left out. */
    truncated: all.length > solves.length,
    columns,
    rows,
  };
}

// ---------------------------------------------------------------------------
// stats: one event's stats over a date range, overall, by day and by session

const DAY_AVERAGES: readonly AverageSpec[] = [{ kind: "average", size: 5 }, { kind: "average", size: 12 }];

function summary(eventId: string, solves: readonly Solve[], specs?: readonly AverageSpec[]) {
  const stats = sessionStats(solves.map(solveValue), specs);
  return {
    solves: stats.count,
    dnfs: solves.filter((s) => s.penalty === "dnf").length,
    plusTwos: solves.filter((s) => s.penalty === "+2").length,
    best: shownSingle(eventId, stats.best),
    worst: shownSingle(eventId, stats.worst),
    mean: shownAverage(eventId, stats.mean),
    averages: Object.fromEntries(stats.averages.filter((a) => a.best !== null).map((a) => [a.label, {
      best: shownAverage(eventId, a.best),
      current: shownAverage(eventId, a.current),
    }])),
    values: {
      best: plain(eventId, stats.best),
      mean: plain(eventId, stats.mean),
    },
  };
}

export async function eventStats(db: TimerDb, me: Me, query: z.infer<typeof StatsQuery>, now = Date.now()) {
  const to = query.to ?? localDate(now, me.timeZone);
  const from = query.from ?? addDays(to, -(DEFAULT_STATS_DAYS - 1));
  const [solves, sessions] = await Promise.all([eventSolves(db, me, query.event, { from, to, source: query.source }), eventSessions(db, me, query.event)]);
  const { kind } = timerEvent(query.event);

  // Overall and daily stats are Main's (its sets included): other sessions, like slow solving, only count in their own.
  const inMain = sessionSolves(createMainSession(query.event, 0), sessions, solves);

  const byDay = new Map<string, Solve[]>();
  for (const s of inMain) {
    const day = localDate(s.startedAt, me.timeZone);
    byDay.set(day, [...(byDay.get(day) ?? []), s]);
  }
  const bySession = sessions
    .filter((session) => session.deletedAt === null)
    .map((session) => ({ session, solves: sessionSolves(session, sessions, solves) }))
    .filter(({ solves: list }) => list.length > 0);

  return {
    event: timerEvent(query.event).name,
    eventId: query.event,
    from,
    to,
    source: query.source,
    timeZone: me.timeZone,
    unit: kind === "fewest-moves" ? "moves" : "seconds",
    // Multi-Blind is judged on points, not averages: its results are in get_my_solves.
    overall: kind === "multi-blind" ? null : summary(query.event, inMain),
    days: kind === "multi-blind" ? [] : [...byDay].map(([day, list]) => ({ date: day, ...summary(query.event, list, DAY_AVERAGES) })),
    sessions: kind === "multi-blind" ? [] : bySession.map(({ session, solves: list }) => ({
      name: session.name,
      kind: sessionKind(session),
      ...summary(query.event, list, DAY_AVERAGES),
    })),
  };
}

// ---------------------------------------------------------------------------
// The handler

export type View = "me" | "solves" | "stats" | "sotd";
export const VIEWS: readonly View[] = ["me", "solves", "stats", "sotd"];

/** The signed-in person (`sub` of their access token). */
export async function findMe(db: TimerDb, id: string): Promise<Me | null> {
  const [row] = await db.select({ id: user.id, name: user.name, wcaId: user.wcaId, timeZone: user.timeZone }).from(user).where(eq(user.id, id)).limit(1);
  return row ?? null;
}

const bad = (error: string) => Response.json({ error }, { status: 400 });

/** One of the views, for the person `userId`. */
export async function handleMine(request: Request, view: string, { db, userId, now = Date.now() }: { db: TimerDb; userId: string; now?: number }): Promise<Response> {
  const me = await findMe(db, userId);
  if (!me) return Response.json({ error: "This account no longer exists." }, { status: 404 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const headers = { "Cache-Control": "private, no-store" };

  if (view === "me") return Response.json(await overview(db, me), { headers });
  if (view === "solves") {
    const query = SolvesQuery.safeParse(params);
    if (!query.success) return bad(`event is a WCA event id like 333; from and to are YYYY-MM-DD; source is home, competition or all; limit is 1 to ${MAX_SOLVES}.`);
    return Response.json(await solveTable(db, me, query.data), { headers });
  }
  if (view === "stats") {
    const query = StatsQuery.safeParse(params);
    if (!query.success) return bad("event is a WCA event id like 333; from and to are YYYY-MM-DD; source is home, competition or all.");
    return Response.json(await eventStats(db, me, query.data, now), { headers });
  }
  if (view === "sotd") {
    const query = SotdQuery.safeParse(params);
    if (!query.success) return bad("event is a WCA event id like 333; from and to are YYYY-MM-DD.");
    const to = query.data.to ?? localDate(now, me.timeZone);
    const from = query.data.from ?? addDays(to, -29);
    const solves = await solvesOfTheDay(db, me, { from, to, event: query.data.event });
    return Response.json({ from, to, timeZone: me.timeZone, solves }, { headers });
  }
  return Response.json({ error: `No such view: ${view}.` }, { status: 404 });
}

/**
 * The handler for /api/mcp/{view}: checks the request's access token (one the
 * timer issued for the MCP server, with the solves scope, still in date), then
 * serves the view for the person it was issued to. Without a good token: 401.
 */
export function mineHandler({ auth, db, resource }: { auth: Auth; db: TimerDb; resource: string }): (request: Request) => Promise<Response> {
  return requireMcpAuth(auth, (request, claims) => {
    const view = new URL(request.url).pathname.split("/").at(-1) ?? "";
    if (typeof claims.sub !== "string") return Response.json({ error: "The token names no one." }, { status: 401 });
    return handleMine(request, view, { db, userId: claims.sub });
  }, { resource, requiredScopes: [SOLVES_SCOPE] });
}
