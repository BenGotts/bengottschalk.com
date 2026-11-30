import { describe, expect, it } from "vitest";
import { dayNumber, mergeDayCounts, practiceCalendar, practiceDays, practiceTotals, startOfDay, startOfWeek, streaks } from "./streaks";

const at = (iso: string) => Date.parse(iso);
const solve = (iso: string, deletedAt: number | null = null, timeMs = 10_000) => ({ startedAt: at(iso), deletedAt, timeMs });

describe("practiceDays", () => {
  it("counts solves per day in the given zone, leaving out deleted ones", () => {
    const days = practiceDays([
      solve("2026-11-20T10:00:00Z"),
      solve("2026-11-20T11:00:00Z"),
      solve("2026-11-20T12:00:00Z", 1),
      // 23:30 in New York on the 20th, though it's the 21st in UTC.
      solve("2026-11-21T04:30:00Z"),
      solve("2026-11-21T15:00:00Z"),
    ], "America/New_York");
    expect([...days]).toEqual([["2026-11-20", 3], ["2026-11-21", 1]]);
  });

  it("works in the runtime's own zone too", () => {
    const local = (y: number, m: number, d: number, h: number) => ({ startedAt: new Date(y, m - 1, d, h).getTime(), deletedAt: null });
    const days = practiceDays([local(2026, 3, 1, 0), local(2026, 3, 1, 23), local(2026, 3, 2, 0), local(2026, 2, 28, 12)]);
    expect([...days]).toEqual([["2026-03-01", 2], ["2026-03-02", 1], ["2026-02-28", 1]]);
  });

  it("merges events' counts", () => {
    const merged = mergeDayCounts(new Map([["2026-11-20", 2]]), new Map([["2026-11-20", 1], ["2026-11-21", 4]]));
    expect([...merged]).toEqual([["2026-11-20", 3], ["2026-11-21", 4]]);
  });
});

describe("streaks", () => {
  const today = "2026-11-30";

  it("has no streak without solves", () => {
    const none = { length: 0, start: null, end: null };
    expect(streaks([], today)).toEqual({ current: none, longest: none, practicedToday: false, daysPracticed: 0 });
  });

  it("counts a streak up to today", () => {
    const s = streaks(["2026-11-28", "2026-11-29", "2026-11-30", "2026-11-20"], today);
    expect(s.current).toEqual({ length: 3, start: "2026-11-28", end: "2026-11-30" });
    expect(s.practicedToday).toBe(true);
    expect(s.daysPracticed).toBe(4);
  });

  it("keeps yesterday's streak alive until today ends", () => {
    const s = streaks(["2026-11-27", "2026-11-28", "2026-11-29"], today);
    expect(s.current.length).toBe(3);
    expect(s.practicedToday).toBe(false);
  });

  it("ends the streak once a whole day goes by", () => {
    expect(streaks(["2026-11-27", "2026-11-28"], today).current.length).toBe(0);
  });

  it("finds the longest run, the latest of equals, across months and years", () => {
    const s = streaks(["2025-12-30", "2025-12-31", "2026-01-01", "2026-01-02", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02", "2026-11-30"], today);
    expect(s.longest).toEqual({ length: 4, start: "2026-02-27", end: "2026-03-02" });
    expect(s.current.length).toBe(1);
  });

  it("ignores repeated days and order", () => {
    expect(streaks(["2026-11-30", "2026-11-29", "2026-11-30", "2026-11-29"], today).current.length).toBe(2);
  });

  it("doesn't count days after today as a current streak", () => {
    expect(streaks(["2026-12-01", "2026-12-02"], today).current.length).toBe(0);
    // A run through today into a wrong-clock tomorrow isn't today's either.
    expect(streaks(["2026-11-30", "2026-12-01"], today).current.length).toBe(0);
  });

  it("handles a long history", () => {
    const days = Array.from({ length: 3000 }, (_, i) => new Date(Date.UTC(2018, 0, 1 + i)).toISOString().slice(0, 10)).filter((_, i) => i % 50 !== 0);
    const s = streaks(days, days.at(-1)!);
    expect(s.longest.length).toBe(49);
    expect(s.current.length).toBe(49);
    expect(s.daysPracticed).toBe(2940);
  });
});

describe("dayNumber", () => {
  it("counts whole days, across a clock change", () => {
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayNumber("2026-03-29") - dayNumber("2026-03-28")).toBe(1);
  });
});

describe("practiceCalendar", () => {
  it("ends with this week, Monday first, and marks days after today", () => {
    // 2026-11-30 is a Monday.
    const weeks = practiceCalendar(new Map([["2026-11-30", 4], ["2026-11-29", 1], ["2026-11-16", 2]]), "2026-11-30", 3);
    expect(weeks).toHaveLength(3);
    expect(weeks.map((w) => w[0].date)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
    const last = weeks[2];
    expect(last[0]).toEqual({ date: "2026-11-30", count: 4, level: 4, future: false });
    expect(last.slice(1).every((d) => d.future && d.count === 0)).toBe(true);
    expect(weeks[1][6]).toEqual({ date: "2026-11-29", count: 1, level: 1, future: false });
    expect(weeks[0][0].level).toBe(2);
    expect(weeks[0][1].level).toBe(0);
  });

  it("starts a Sunday's week on the Monday before", () => {
    const weeks = practiceCalendar(new Map(), "2026-11-29", 1);
    expect(weeks[0][0].date).toBe("2026-11-23");
    expect(weeks[0][6]).toEqual({ date: "2026-11-29", count: 0, level: 0, future: false });
  });
});

describe("practiceTotals", () => {
  it("adds up today, this week and ever", () => {
    const totals = practiceTotals([
      solve("2026-11-20T10:00:00Z", null, 9000),
      solve("2026-11-24T10:00:00Z", null, 11_000),
      solve("2026-11-25T10:00:00Z", null, 12_000),
      solve("2026-11-25T11:00:00Z", 5, 99_000),
      // A competition DNF has no time.
      solve("2026-11-25T12:00:00Z", null, 0),
    ], { todayStart: at("2026-11-25T00:00:00Z"), weekStart: at("2026-11-23T00:00:00Z") });
    expect(totals).toEqual({
      today: { solves: 2, ms: 12_000 },
      week: { solves: 3, ms: 23_000 },
      all: { solves: 4, ms: 32_000 },
    });
  });

  it("finds the start of the day and of the week (Monday)", () => {
    const wednesday = new Date(2026, 10, 25, 15, 30).getTime();
    expect(startOfDay(wednesday)).toBe(new Date(2026, 10, 25).getTime());
    expect(startOfWeek(wednesday)).toBe(new Date(2026, 10, 23).getTime());
    const sunday = new Date(2026, 10, 29, 23).getTime();
    expect(startOfWeek(sunday)).toBe(new Date(2026, 10, 23).getTime());
  });
});
