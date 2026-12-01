import { describe, expect, it } from "vitest";
import {
  consistency,
  consistencyByPeriod,
  dailyLog,
  eventTotals,
  practiceCalendar,
  practiceSolves,
  sittings,
  streaks,
  suggestTarget,
  timeAtCube,
  warmUpEffect,
  weekStart,
  weeklyLog,
  type PracticeSolve,
} from "./practice";

const DNF = Infinity;
const MIN = 60_000;
// Monday 2 November 2026, 10:00 UTC.
const START = Date.UTC(2026, 10, 2, 10);

let next = 0;
/** A solve starting `at` ms after START, taking `timeMs`. */
function solve(at: number, timeMs: number, { eventId = "333", penalty = "none", source = "home", deleted = false }: { eventId?: string; penalty?: PracticeSolve["penalty"]; source?: PracticeSolve["source"]; deleted?: boolean } = {}): PracticeSolve {
  return {
    id: `s${next++}`,
    eventId,
    timeMs,
    penalty,
    startedAt: START + at,
    endedAt: START + at + timeMs,
    fmc: null,
    multi: null,
    source,
    deletedAt: deleted ? 1 : null,
  };
}

describe("practiceSolves", () => {
  it("keeps home solves that aren't deleted, oldest first", () => {
    const a = solve(2 * MIN, 8000);
    const b = solve(0, 9000);
    const kept = practiceSolves([a, b, solve(MIN, 7000, { deleted: true }), solve(3 * MIN, 7000, { source: "competition" })]);
    expect(kept).toEqual([b, a]);
    expect(practiceSolves([a, solve(MIN, 7000, { source: "competition" })], { includeCompetition: true })).toHaveLength(2);
  });
});

describe("sittings", () => {
  it("starts a new sitting after a gap of more than 30 minutes", () => {
    const solves = [solve(0, 8000), solve(MIN, 8000), solve(20 * MIN, 8000), solve(60 * MIN, 8000), solve(24 * 60 * MIN, 8000)];
    const groups = sittings(solves);
    expect(groups.map((g) => g.solves.length)).toEqual([3, 1, 1]);
    expect(groups[0].start).toBe(START);
    expect(groups[0].end).toBe(START + 20 * MIN + 8000);
  });

  it("counts time at the cube from the end of the solve before", () => {
    const solves = [solve(0, 8000), solve(30_000, 9000), solve(4 * 60 * MIN, 7000)];
    const atCube = timeAtCube(sittings(solves));
    expect(atCube.get(solves[0].id)).toBe(8000);
    // 30 s start − 8 s end of the first = 22 s between, plus 9 s solving.
    expect(atCube.get(solves[1].id)).toBe(31_000);
    // A new sitting: just its own time.
    expect(atCube.get(solves[2].id)).toBe(7000);
  });

  it("works out an end for typed solves", () => {
    const typed = { ...solve(0, 8000), endedAt: null };
    const after = solve(20_000, 8000);
    expect(timeAtCube(sittings([typed, after])).get(after.id)).toBe(20_000);
  });
});

describe("the practice log", () => {
  const solves = [
    solve(0, 8000),
    solve(20_000, 9000),
    solve(40_000, 6000, { eventId: "sq1" }),
    // Tuesday.
    solve(24 * 60 * MIN, 120_000, { eventId: "333bf" }),
    // The next Monday.
    solve(7 * 24 * 60 * MIN, 8000),
  ];

  it("adds up solves and time by day and event", () => {
    const days = dailyLog(solves, { timeZone: "UTC" });
    expect(days.map((d) => d.period)).toEqual(["2026-11-02", "2026-11-03", "2026-11-09"]);
    expect(days[0].total).toEqual({ solves: 3, practiceMs: 8000 + 21_000 + 17_000, solvingMs: 23_000 });
    expect(days[0].events["333"]).toEqual({ solves: 2, practiceMs: 29_000, solvingMs: 17_000 });
    expect(days[0].events.sq1).toEqual({ solves: 1, practiceMs: 17_000, solvingMs: 6000 });
  });

  it("adds days up by week, from Monday", () => {
    expect(weekStart("2026-11-02")).toBe("2026-11-02");
    expect(weekStart("2026-11-08")).toBe("2026-11-02");
    expect(weekStart("2026-11-09")).toBe("2026-11-09");
    const weeks = weeklyLog(dailyLog(solves, { timeZone: "UTC" }));
    expect(weeks.map((w) => [w.period, w.total.solves])).toEqual([["2026-11-02", 4], ["2026-11-09", 1]]);
    expect(weeks[0].events["333bf"].solves).toBe(1);
  });

  it("ranks events by time spent", () => {
    const totals = eventTotals(dailyLog(solves, { timeZone: "UTC" }));
    expect(totals.map((t) => t.eventId)).toEqual(["333bf", "333", "sq1"]);
    expect(totals[1].entry.solves).toBe(3);
  });

  it("uses the person's own calendar day", () => {
    // 10:00 UTC is still the night before in Honolulu.
    expect(dailyLog([solve(0, 8000)], { timeZone: "Pacific/Honolulu" })[0].period).toBe("2026-11-02");
    expect(dailyLog([solve(-10 * 60 * MIN, 8000)], { timeZone: "Pacific/Honolulu" })[0].period).toBe("2026-11-01");
  });

  it("lays out a calendar of whole weeks with shading levels", () => {
    const days = dailyLog(solves, { timeZone: "UTC" });
    const weeks = practiceCalendar(days, "2026-11-03", "2026-11-10");
    expect(weeks).toHaveLength(2);
    expect(weeks[0][0]).toMatchObject({ date: "2026-11-02", inRange: false, entry: null, level: 0 });
    expect(weeks[0][1]).toMatchObject({ date: "2026-11-03", inRange: true, level: 4 });
    expect(weeks[0][2]).toMatchObject({ date: "2026-11-04", inRange: true, level: 0 });
    expect(weeks[1][0].entry?.solves).toBe(1);
    expect(weeks[1][0].level).toBeGreaterThan(0);
    expect(weeks[1][6].inRange).toBe(false);
  });
});

describe("streaks", () => {
  it("counts the current and longest runs of days", () => {
    const days = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06"];
    expect(streaks(days, "2026-11-06")).toEqual({ current: 2, longest: 3, longestEnd: "2026-11-03" });
    // Today not practised yet: the streak up to yesterday still counts.
    expect(streaks(days, "2026-11-07").current).toBe(2);
    expect(streaks(days, "2026-11-08").current).toBe(0);
    expect(streaks([], "2026-11-08")).toEqual({ current: 0, longest: 0, longestEnd: null });
  });
});

describe("consistency", () => {
  it("works out spread and hits on a target, DNFs counting as misses", () => {
    const c = consistency([8000, 9000, DNF, 7000], 8000);
    expect(c).toMatchObject({ count: 4, solved: 3, dnfs: 1, mean: 8000, hits: 2, hitRate: 0.5 });
    expect(c.sd).toBeCloseTo(Math.sqrt(2_000_000 / 3));
    expect(c.cv).toBeCloseTo(c.sd! / 8000);
    expect(consistency([8000]).hits).toBeNull();
    expect(consistency([], 8000)).toMatchObject({ count: 0, mean: null, sd: null, hitRate: null });
  });

  it("groups by day and week", () => {
    const solves = [solve(0, 7000), solve(MIN, 9000), solve(24 * 60 * MIN, 7500), solve(7 * 24 * 60 * MIN, 9000, { penalty: "dnf" })];
    const byDay = consistencyByPeriod(solves, "day", { target: 8000, timeZone: "UTC" });
    expect(byDay.map((d) => [d.period, d.hitRate])).toEqual([["2026-11-02", 0.5], ["2026-11-03", 1], ["2026-11-09", 0]]);
    const byWeek = consistencyByPeriod(solves, "week", { target: 8000, timeZone: "UTC" });
    expect(byWeek.map((w) => [w.period, w.count, w.hits])).toEqual([["2026-11-02", 3, 2], ["2026-11-09", 1, 0]]);
  });

  it("can measure something other than the result", () => {
    const solves = [solve(0, 7000), solve(MIN, 9000)];
    const byDay = consistencyByPeriod(solves, "day", { timeZone: "UTC", value: (s) => s.timeMs / 1000 });
    expect(byDay[0].mean).toBe(8);
  });

  it("suggests a round target near the recent median", () => {
    expect(suggestTarget([7400, 7900, 8300, 9100, 8600, DNF])).toBe(8000);
    expect(suggestTarget([95_000, 101_000, 130_000])).toBe(100_000);
    expect(suggestTarget([28.4, 31, 33], "moves")).toBe(31);
    expect(suggestTarget([DNF])).toBeNull();
  });
});

describe("warm-up", () => {
  it("compares the first five solves of a sitting with the rest of it", () => {
    // Two sittings: warm-up 1 s slower in the first, 3 s in the second.
    const first = [10, 10, 10, 10, 10, 9, 9, 9].map((s, i) => solve(i * MIN, s * 1000));
    const second = [15, 15, 15, 15, 15, 12, 12, 12, 12].map((s, i) => solve(5 * 60 * MIN + i * MIN, s * 1000));
    // Too short to compare; and another event's solves in between are left out.
    const third = [20, 20, 20].map((s, i) => solve(10 * 60 * MIN + i * MIN, s * 1000));
    const other = solve(5 * 60 * MIN + 30_000, 60_000, { eventId: "444" });
    const groups = sittings(practiceSolves([...first, ...second, ...third, other]));
    const effect = warmUpEffect(groups, "333", { positions: 7 });
    expect(effect.sittings).toBe(2);
    expect(effect.warmUp).toEqual({ count: 10, solved: 10, mean: 12_500 });
    expect(effect.later).toEqual({ count: 7, solved: 7, mean: (27 + 48) * 1000 / 7 });
    expect(effect.difference).toBe(2000);
    expect(effect.relative).toBeCloseTo((1 / 9 + 3 / 12) / 2);
    expect(effect.byPosition[0]).toMatchObject({ position: 1, count: 2, mean: 12_500, orLater: false });
    // The last position takes everything after it too.
    expect(effect.byPosition[6]).toMatchObject({ position: 7, orLater: true, count: 5 });
  });

  it("leaves DNFs out of the means but counts them", () => {
    const solves = [DNF, 10, 10, 10, 10, 9, 9, 9].map((s, i) => solve(i * MIN, Number.isFinite(s) ? s * 1000 : 10_000, { penalty: Number.isFinite(s) ? "none" : "dnf" }));
    const effect = warmUpEffect(sittings(solves), "333");
    expect(effect.warmUp).toEqual({ count: 5, solved: 4, mean: 10_000 });
    expect(effect.byPosition[0]).toMatchObject({ count: 1, dnfs: 1, mean: null });
  });

  it("has nothing to say without long enough sittings", () => {
    const effect = warmUpEffect(sittings([solve(0, 8000)]), "333");
    expect(effect).toMatchObject({ sittings: 0, difference: null, relative: null, warmUp: { count: 0, mean: null } });
  });
});
