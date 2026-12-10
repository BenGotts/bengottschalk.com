// Runs the public Solve of the Day endpoint against a real Postgres (PGlite,
// in-process) with the committed migrations.

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { TimerSession } from "@bengottschalk/timer-core/sessions";
import type { TimerDb } from "./db";
import { schema, solve as solveTable, sotdMark, timerSession, user } from "./schema";
import { handleSotd, solveOfTheDay, type SotdResponse } from "./sotd";

let db: TimerDb;

const DAY = 86_400_000;
// 2026-12-09 18:00 in New York (23:00 UTC).
const T = Date.UTC(2026, 11, 9, 23, 0, 0);

const solve = (id: string, startedAt: number, overrides: Partial<Solve> = {}): Solve => ({
  id, eventId: "333", sessionId: "main-333", timeMs: 10_000, penalty: "none", scramble: `scramble ${id}`, comment: "",
  startedAt, endedAt: startedAt + 10_000, source: "home", competition: null, memoMs: null, fmc: null, multi: null,
  entry: "timer", timing: "keyboard", createdAt: startedAt, updatedAt: startedAt, deletedAt: null, ...overrides,
});

const session = (id: string, eventId: string, overrides: Partial<TimerSession> = {}): TimerSession => ({
  id, eventId, parentId: null, name: "Main", goal: null, status: "active", createdAt: 1, updatedAt: 1, mergedAt: null, deletedAt: null, ...overrides,
});

const mark = (userId: string, eventId: string, date: string, solveId: string, deletedAt: number | null = null) =>
  ({ userId, eventId, date, solveId, updatedAt: T, deletedAt });

beforeAll(async () => {
  const pglite = drizzle(new PGlite(), { schema });
  await migrate(pglite, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
  db = pglite;

  await db.insert(user).values([
    { id: "ben", name: "Ben", email: "ben@example.com", wcaId: "2016GOTT01", timeZone: "America/New_York" },
    { id: "other", name: "Other", email: "other@example.com", wcaId: "2010ABCD01" },
  ]);
  await db.insert(timerSession).values([
    session("main-333", "333"),
    session("branch", "333", { parentId: "main-333", name: "ao100", status: "merged", mergedAt: T }),
    session("main-sq1", "sq1"),
  ].map((s) => ({ ...s, userId: "ben" })));
  // Twelve 333 solves the day before, across Main and a merged branch; the last is a PB at 8 seconds.
  const times = [12_000, 11_000, 13_000, 10_500, 12_500, 11_500, 10_200, 14_000, 9_900, 11_200, 10_800, 8_000];
  const solves = times.map((timeMs, i) => solve(`s${i}`, T - DAY + i * 60_000, { timeMs, sessionId: i % 2 ? "branch" : "main-333" }));
  solves[11].comment = "  full step  ";
  await db.insert(solveTable).values([
    ...solves,
    solve("sq", T, { eventId: "sq1", sessionId: "main-sq1", timeMs: 9_000, penalty: "+2" }),
    solve("deleted", T, { deletedAt: T }),
  ].map((s) => ({ ...s, userId: "ben" })));
  await db.insert(solveTable).values({ ...solve("theirs", T), userId: "other" });
  await db.insert(sotdMark).values([
    mark("ben", "333", "2026-12-08", "s11"),
    mark("ben", "sq1", "2026-12-09", "sq"),
    mark("ben", "333", "2026-12-09", "deleted", T),
    mark("other", "333", "2026-12-10", "theirs"),
  ]);
}, 60_000);

async function get(query: string): Promise<{ status: number; data: SotdResponse }> {
  const response = await handleSotd(new Request(`http://localhost:3004/api/sotd${query}`), { db });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { status: response.status, data: (await response.json()) as SotdResponse };
}

describe("GET /api/sotd", () => {
  it("gives a day's Solve of the Day with its session stats, as Copy for Claude does", async () => {
    const { status, data } = await get("?date=2026-12-08");
    expect(status).toBe(200);
    expect(data.date).toBe("2026-12-08");
    expect(data.latestDate).toBeNull();
    expect(data.solves).toHaveLength(1);
    const [sotd] = data.solves;
    expect(sotd).toMatchObject({
      date: "2026-12-08", event: "3x3x3 Cube", eventId: "333", result: "8.00", scramble: "scramble s11", comment: "full step",
      ao5: "10.63", ao12: "11.26", personalBest: true, session: "3x3x3 Cube · ao100", competition: null,
    });
    expect(sotd.text).toContain("Date: 2026-12-08");
    expect(sotd.text).toContain("Time: 8.00");
    expect(sotd.text).toContain("Comment: full step");
  });

  it("defaults to today in Ben's time zone", async () => {
    // 2026-12-10 03:00 UTC is still 2026-12-09 in New York.
    const data = await solveOfTheDay(db, { now: Date.UTC(2026, 11, 10, 3) });
    expect(data?.date).toBe("2026-12-09");
    expect(data?.timeZone).toBe("America/New_York");
  });

  it("leaves out unmarked Solves of the Day and deleted solves", async () => {
    const { data } = await get("?date=2026-12-09");
    expect(data.solves.map((s) => [s.eventId, s.result])).toEqual([["sq1", "11.00 (+2)"]]);
  });

  it("filters by event and points to the latest day when there's none", async () => {
    const { data } = await get("?date=2026-12-09&event=333");
    expect(data.solves).toEqual([]);
    expect(data.latestDate).toBe("2026-12-08");
  });

  it("only serves Ben's marks", async () => {
    const { data } = await get("?date=2026-12-10");
    expect(data.solves).toEqual([]);
    expect(data.latestDate).toBe("2026-12-09");
  });

  it("rejects malformed input", async () => {
    expect((await get("?date=yesterday")).status).toBe(400);
    expect((await get("?event=../x")).status).toBe(400);
  });
});
