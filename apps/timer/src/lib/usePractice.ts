"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { mergeDayCounts, practiceDays, practiceTotals, startOfDay, startOfWeek, streaks, type DayCounts, type PracticeTotals, type Streaks } from "@bengottschalk/timer-core/streaks";
import { localDate } from "@bengottschalk/timer-core/zone";
import { db } from "./db";

export interface Practice {
  /** Today's date here, `YYYY-MM-DD`. */
  today: string;
  /** Solves per day of this event. */
  eventDays: DayCounts;
  /** This event's streaks, and every event's together (null until the other events have loaded). */
  event: Streaks;
  all: Streaks | null;
  /** This event's solves and time today, this week and ever. */
  totals: PracticeTotals;
}

/** Today's date, `YYYY-MM-DD`, moving on at midnight (and when the tab comes back after one). */
function useToday(): string {
  const [today, setToday] = useState(() => localDate(Date.now()));
  useEffect(() => {
    const check = () => setToday(localDate(Date.now()));
    // A second past midnight, then again each midnight after.
    let timer = 0;
    const schedule = () => {
      const now = Date.now();
      timer = window.setTimeout(() => {
        check();
        schedule();
      }, startOfDay(now) + 86_400_000 - now + 1000);
    };
    schedule();
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return today;
}

/**
 * Practice days and streaks. Every solve that isn't deleted counts, in any
 * session and from competitions too (a competition day is a day cubing), and
 * whatever the source filter. This event's days come from its solves, already
 * loaded; the other events' come from one pass over their solves, which only
 * runs again when they change (rarely: on sync), not with each new solve here.
 */
export function usePractice(eventId: string, eventSolves: readonly Solve[]): Practice {
  const today = useToday();
  const eventDays = useMemo(() => practiceDays(eventSolves), [eventSolves]);
  const otherDays = useLiveQuery(async () => {
    const moments: { startedAt: number; deletedAt: number | null }[] = [];
    await db.solves.where("eventId").notEqual(eventId).each((s) => moments.push({ startedAt: s.startedAt, deletedAt: s.deletedAt }));
    return practiceDays(moments);
  }, [eventId]);
  const event = useMemo(() => streaks(eventDays.keys(), today), [eventDays, today]);
  const all = useMemo(() => (otherDays ? streaks(mergeDayCounts(eventDays, otherDays).keys(), today) : null), [eventDays, otherDays, today]);
  const totals = useMemo(() => {
    // Noon today, so the day and week bounds come from today's date alone.
    const [y, m, d] = today.split("-").map(Number);
    const noon = new Date(y, m - 1, d, 12).getTime();
    return practiceTotals(eventSolves, { todayStart: startOfDay(noon), weekStart: startOfWeek(noon) });
  }, [eventSolves, today]);
  return { today, eventDays, event, all, totals };
}
