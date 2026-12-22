// The personal views the MCP server's get_my_* tools read, against PGlite
// with the committed migrations. (Signing in for them: mcp-auth.test.ts.)

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { TimerDb } from "./db";
import { handleMine } from "./mine";
import { schema, solve as solveTable, sotdMark, timerSession, user } from "./schema";

let db: TimerDb;
const HOUR = 3_600_000;
// 2026-12-09 12:00 in New York.
const T = Date.UTC(2026, 11, 9, 17, 0, 0);
const NOW = T + 2 * 24 * HOUR;

const solve = (id: string, startedAt: number, overrides: Partial<Solve> = {}): Solve => ({
  id, eventId: "333", sessionId: "main-333", timeMs: 10_000, penalty: "none", scramble: `scramble ${id}`, comment: "",
  startedAt, endedAt: startedAt + 10_000, source: "home", competition: null, memoMs: null, fmc: null, multi: null,
  entry: "timer", timing: "keyboard", createdAt: startedAt, updatedAt: startedAt, deletedAt: null, ...overrides,
});

beforeAll(async () => {
  const pglite = drizzle(new PGlite(), { schema });
  await migrate(pglite, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
  db = pglite;
  await db.insert(user).values([
    { id: "me", name: "Me", email: "me@example.com", wcaId: "2020MEME01", timeZone: "America/New_York" },
    { id: "other", name: "Other", email: "other@example.com" },
  ]);
  await db.insert(timerSession).values([
    { userId: "me", id: "main-333", eventId: "333", parentId: null, name: "Main", goal: null, status: "active", createdAt: T - 30 * 24 * HOUR, updatedAt: T, mergedAt: null, deletedAt: null },
    { userId: "me", id: "b1", eventId: "333", parentId: "main-333", name: "ao5 grind", goal: 5, status: "merged", createdAt: T, updatedAt: T, mergedAt: T, deletedAt: null },
  ]);
  // Five on the 9th (one a +2, one a DNF), two on the 10th, one deleted, and someone else's.
  const times = [12_000, 11_000, 10_000, 9_000, 13_000];
  await db.insert(solveTable).values([
    ...times.map((timeMs, i) => ({ ...solve(`d1-${i}`, T + i * 60_000, { timeMs, sessionId: i < 3 ? "main-333" : "b1" }), userId: "me" })),
    { ...solve("plus", T + 10 * 60_000, { penalty: "+2", comment: " lockup " }), userId: "me" },
    { ...solve("dnf", T + 11 * 60_000, { penalty: "dnf" }), userId: "me" },
    { ...solve("d2-a", T + 24 * HOUR, { timeMs: 8_500 }), userId: "me" },
    { ...solve("d2-b", T + 24 * HOUR + 60_000, { timeMs: 9_500 }), userId: "me" },
    { ...solve("gone", T + 24 * HOUR, { timeMs: 1_000, deletedAt: T }), userId: "me" },
    { ...solve("theirs", T, { timeMs: 1_000 }), userId: "other" },
  ]);
  await db.insert(sotdMark).values([
    { userId: "me", eventId: "333", date: "2026-12-10", solveId: "d2-a", updatedAt: T, deletedAt: null },
    { userId: "other", eventId: "333", date: "2026-12-09", solveId: "theirs", updatedAt: T, deletedAt: null },
  ]);
}, 60_000);

// The views answer JSON of a known shape; each test names it.
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
async function get<T>(path: string, userId = "me"): Promise<{ status: number; data: T }> {
  const view = path.split("?")[0];
  const response = await handleMine(new Request(`http://localhost:3004/api/mcp/${path}`), view, { db, userId, now: NOW });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { status: response.status, data: (await response.json()) as T };
}

describe("/api/mcp views", () => {
  it("me: the account, its events and sessions", async () => {
    const { data } = await get<{ name: string; events: { eventId: string; homeSolves: number; firstSolve: string; lastSolve: string; solvesOfTheDay: number; sessions: { name: string; solves: number }[] }[] }>("me");
    expect(data.name).toBe("Me");
    expect(data.events).toHaveLength(1);
    expect(data.events[0]).toMatchObject({ eventId: "333", homeSolves: 9, firstSolve: "2026-12-09", lastSolve: "2026-12-10", solvesOfTheDay: 1 });
    expect(data.events[0].sessions).toEqual([
      expect.objectContaining({ name: "Main", solves: 9 }),
      expect.objectContaining({ name: "ao5 grind", solves: 2 }),
    ]);
  });

  it("solves: a table of the person's own solves, the latest when limited", async () => {
    const { data } = await get<{ total: number; truncated: boolean; columns: string[]; rows: unknown[][] }>("solves?event=333&limit=3");
    expect(data.total).toBe(9);
    expect(data.truncated).toBe(true);
    const col = (row: unknown[], name: string) => row[data.columns.indexOf(name)];
    expect(data.rows.map((row) => col(row, "result"))).toEqual(["DNF (10.00)", "8.50", "9.50"]);
    expect(data.rows.map((row) => col(row, "value"))).toEqual([null, 8.5, 9.5]);
    expect(data.columns).not.toContain("scramble");

    const day = await get<{ rows: unknown[][]; columns: string[] }>("solves?event=333&from=2026-12-09&to=2026-12-09&scrambles=true");
    expect(day.data.rows).toHaveLength(7);
    const plus = day.data.rows.find((row) => row[day.data.columns.indexOf("penalty")] === "+2");
    expect(plus?.[day.data.columns.indexOf("result")]).toBe("12.00 (+2)");
    expect(plus?.[day.data.columns.indexOf("comment")]).toBe("lockup");
    expect(plus?.[day.data.columns.indexOf("scramble")]).toBe("scramble plus");
  });

  it("stats: overall, by day and by session", async () => {
    const { data } = await get<{
      from: string; to: string;
      overall: { solves: number; dnfs: number; plusTwos: number; best: string; averages: Record<string, { best: string; current: string }> };
      days: { date: string; solves: number; averages: Record<string, { best: string }> }[];
      sessions: { name: string; solves: number }[];
    }>("stats?event=333");
    expect(data.to).toBe("2026-12-11");
    expect(data.from).toBe("2026-09-13");
    expect(data.overall).toMatchObject({ solves: 9, dnfs: 1, plusTwos: 1, best: "8.50" });
    // The first five: 12, 11, 10, 9, 13, less the best and worst: 11.00. Later windows are slower.
    expect(data.overall.averages.ao5.best).toBe("11.00");
    expect(data.days.map((d) => [d.date, d.solves])).toEqual([["2026-12-09", 7], ["2026-12-10", 2]]);
    expect(data.days[0].averages.ao5.best).toBe("11.00");
    expect(data.sessions.map((s) => [s.name, s.solves])).toEqual([["Main", 9], ["ao5 grind", 2]]);
  });

  it("stats: only Main's solves are overall, and sets count in their session", async () => {
    const session = (id: string, changes: Partial<typeof timerSession.$inferInsert>) => ({ userId: "sets", id, eventId: "333", parentId: "main-333", name: id, goal: null, status: "merged" as const, createdAt: T, updatedAt: T, mergedAt: null, deletedAt: null, ...changes });
    await db.insert(user).values({ id: "sets", name: "Sets", email: "sets@example.com", timeZone: "America/New_York" });
    await db.insert(timerSession).values([
      session("main-333", { name: "Main", parentId: null, status: "active" }),
      session("running", {}),
      session("removed", { mergedAt: T, deletedAt: T }),
      session("Roux", { status: "discarded" }),
      session("roux-set", { parentId: "Roux", mergedAt: T }),
    ]);
    await db.insert(solveTable).values([["main-333", 10_000], ["running", 9000], ["removed", 8000], ["Roux", 7000], ["roux-set", 6000]].map(([id, timeMs], i) => (
      { ...solve(`sets-${i}`, T + i * 60_000, { sessionId: String(id), timeMs: Number(timeMs) }), userId: "sets" }
    )));
    const { data } = await get<{ overall: { solves: number; best: string }; days: { solves: number }[]; sessions: { name: string; kind: string; solves: number }[] }>("stats?event=333", "sets");
    expect(data.overall).toMatchObject({ solves: 3, best: "8.00" });
    expect(data.days.map((d) => d.solves)).toEqual([3]);
    expect(new Map(data.sessions.map((s) => [s.name, [s.kind, s.solves]]))).toEqual(new Map([["Main", ["main", 3]], ["running", ["set", 1]], ["Roux", ["session", 2]], ["roux-set", ["set", 1]]]));

    const me = await get<{ events: { sessions: { name: string; in: string | null; solves: number }[] }[] }>("me", "sets");
    expect(new Map(me.data.events[0].sessions.map((s) => [s.name, [s.in, s.solves]]))).toEqual(new Map([["Main", [null, 3]], ["running", ["Main", 1]], ["Roux", [null, 2]], ["roux-set", ["Roux", 1]]]));
  });

  it("sotd: the person's own Solves of the Day", async () => {
    const { data } = await get<{ solves: { date: string; result: string }[] }>("sotd?from=2026-12-01&to=2026-12-31");
    expect(data.solves).toEqual([expect.objectContaining({ date: "2026-12-10", result: "8.50" })]);
    const theirs = await get<{ solves: unknown[] }>("sotd?from=2026-12-01&to=2026-12-31", "other");
    expect(theirs.data.solves).toHaveLength(1);
  });

  it("says what's wrong with a bad query", async () => {
    expect((await get("solves")).status).toBe(400);
    expect((await get("stats?event=333&from=yesterday")).status).toBe(400);
    expect((await get("nothing")).status).toBe(404);
  });
});
