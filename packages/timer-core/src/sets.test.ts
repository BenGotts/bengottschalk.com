import { describe, expect, it } from "vitest";
import { createMainSession, createSet, deleteSession, endSet, type TimerSession } from "./sessions";
import { compareSet, sessionDays, setAverage, setRecords, setSizeName } from "./sets";
import type { Solve } from "./solve";

const main = createMainSession("333", 0);
let clock = 0;
const done = (set: TimerSession, times: number[]): Solve[] => times.map((timeMs) => {
  const at = (clock += 1000);
  return {
    id: `x${at}`, eventId: "333", sessionId: set.id, timeMs: Number.isFinite(timeMs) ? timeMs : 9000, penalty: Number.isFinite(timeMs) ? "none" : "dnf", scramble: "", comment: "",
    startedAt: at, endedAt: null, source: "home", competition: null, memoMs: null, fmc: null, multi: null, entry: "timer", createdAt: at, updatedAt: at, deletedAt: null,
  };
});
const set = (id: string, goal: number | null) => endSet(createSet(main, { id, name: id, goal, now: 1 }), 2);
const flat = (n: number, ms: number) => Array.from({ length: n }, () => ms);

describe("set names and averages", () => {
  it("name a size the way the event averages it", () => {
    expect([5, 100, 3, null].map((n) => setSizeName("ao5", n))).toEqual(["Ao5", "Ao100", "Mo3", "No limit"]);
    expect([3, 12].map((n) => setSizeName("mo3", n))).toEqual(["Mo3", "Mo12"]);
    expect([1, 5].map((n) => setSizeName("best", n))).toEqual(["1 attempt", "5 attempts"]);
  });

  it("average the whole set, trimmed like the WCA's", () => {
    expect(setAverage("ao5", [10, 20, 30, 40, 5])).toBe(20);
    expect(setAverage("mo3", [10, 20, 30, 40, 50])).toBe(30);
    expect(setAverage("ao5", [10, 20])).toBeNull();
    expect(setAverage("best", [1, 2, 3])).toBeNull();
  });
});

describe("set records", () => {
  const a = set("a", 5);
  const b = set("b", 5);
  const early = set("early", 5);
  const open = set("open", null);
  const odd = set("odd", 7);
  const c = set("c", 5);
  const gone = deleteSession(set("gone", 5), 3);
  const empty = set("empty", 5);
  const solves = [...done(a, flat(5, 10_000)), ...done(b, flat(5, 9000)), ...done(early, flat(3, 8000)), ...done(open, [7000, Infinity]), ...done(odd, flat(7, 9000)), ...done(main, [6000]), ...done(gone, flat(5, 1000)), ...done(c, flat(5, 9500))];
  const records = setRecords(main, [main, c, b, a, early, open, odd, gone, empty], solves.toReversed(), "ao5");

  it("list the sets that have solves, in the order they were done", () => {
    expect(records.map((r) => r.set.id)).toEqual(["a", "b", "early", "open", "odd", "c"]);
    expect(records.map((r) => r.average)).toEqual([10_000, 9000, 8000, null, 9000, 9500]);
    expect(records[3].best).toBe(7000);
  });

  it("only compare finished sets of an offered size", () => {
    expect(records.map((r) => r.size)).toEqual([5, 5, null, null, null, 5]);
    expect(compareSet(records[0], records)).toEqual({ rank: 3, of: 3, previous: null });
    expect(compareSet(records[1], records)).toEqual({ rank: 1, of: 3, previous: 10_000 });
    expect(compareSet(records[5], records)).toEqual({ rank: 2, of: 3, previous: 9000 });
    expect(compareSet(records[2], records)).toBeNull();
  });
});

describe("session days", () => {
  it("group solves by local day with the sets done in each", () => {
    const s = set("s", 5);
    const at = (iso: string, session: TimerSession): Solve => ({ ...done(session, [9000])[0], id: iso, startedAt: Date.parse(iso) });
    const days = sessionDays([at("2026-12-01T15:00:00Z", main), at("2026-12-02T04:30:00Z", s), at("2026-12-02T06:00:00Z", s), at("2026-12-02T06:01:00Z", main)], [s], "America/New_York");
    expect(days.map((d) => [d.date, d.solves.length, d.setIds])).toEqual([["2026-12-01", 2, ["s"]], ["2026-12-02", 2, ["s"]]]);
  });
});
