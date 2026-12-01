"use client";

// The practice view: where practice time goes across every event, and for
// one event at a time, consistency, a target and the warm-up effect. Reads
// the solves on this device (as the timer saves and syncs them); event
// targets are kept on this device with the other settings.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { FaArrowLeft, FaChartLine } from "react-icons/fa6";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { dailyLog, practiceSolves, sittings, streaks } from "@bengottschalk/timer-core/practice";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { addDays, localDate } from "@bengottschalk/timer-core/zone";
import { eventIconClass } from "@bengottschalk/wca/events";
import { db, getMeta, setMeta } from "@/lib/db";
import { DEFAULT_SETTINGS, migrateSettings } from "@/lib/settings";
import EventPractice from "./EventPractice";
import PracticeLog from "./PracticeLog";
import { usePracticeSample } from "@/preview-seed/practice-analytics"; // PREVIEW-SEED

/** How far back the view looks, in days (null: everything). */
const RANGES = [
  { id: "4w", label: "4 weeks", days: 28 },
  { id: "8w", label: "8 weeks", days: 56 },
  { id: "6m", label: "6 months", days: 182 },
  { id: "all", label: "All time", days: null },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

/** Targets by event id: milliseconds, or moves for FMC. */
type Targets = Record<string, number>;
const TARGETS_KEY = "practiceTargets";

const NO_SOLVES: Solve[] = [];

export default function PracticeApp() {
  const stored = useLiveQuery(() => db.solves.toArray(), []);
  const [rangeId, setRangeId] = useState<RangeId>("8w");
  const [eventId, setEventId] = useState<string | null>(null);
  const [targets, setTargets] = useState<Targets>({});
  const [precision, setPrecision] = useState(DEFAULT_SETTINGS.precision);
  const [includeCompetition, setIncludeCompetition] = useState(false);

  useEffect(() => {
    void (async () => {
      const [savedTargets, settings] = await Promise.all([getMeta<Targets>(TARGETS_KEY, {}), getMeta<unknown>("settings", null)]);
      setTargets(savedTargets);
      setPrecision(migrateSettings(settings).global.precision);
    })();
  }, []);

  const setTarget = useCallback((id: string, target: number | null) => {
    setTargets((current) => {
      const next = { ...current };
      if (target === null) delete next[id];
      else next[id] = target;
      void setMeta(TARGETS_KEY, next);
      return next;
    });
  }, []);

  const sample = usePracticeSample(); // PREVIEW-SEED
  const all = useMemo(() => practiceSolves(sample.solves ?? stored ?? NO_SOLVES, { includeCompetition }), [sample.solves, stored, includeCompetition]); // PREVIEW-SEED

  // The day the view was opened (it only changes on a reload).
  const [today] = useState(() => localDate(Date.now()));
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES[1];
  const firstDay = all.length > 0 ? localDate(all[0].startedAt) : today;
  const from = range.days === null ? (firstDay < today ? firstDay : today) : addDays(today, -(range.days - 1));
  const span = range.days ?? 0;
  const previousFrom = addDays(from, -span);

  const inRange = useMemo(() => all.filter((s) => localDate(s.startedAt) >= from), [all, from]);
  const before = useMemo(() => (span === 0 ? [] : all.filter((s) => {
    const day = localDate(s.startedAt);
    return day >= previousFrom && day < from;
  })), [all, from, previousFrom, span]);
  const days = useMemo(() => dailyLog(inRange), [inRange]);
  const groups = useMemo(() => sittings(inRange), [inRange]);
  const streak = useMemo(() => streaks(all.map((s) => localDate(s.startedAt)), today), [all, today]);

  // Events with solves in the range, most solves first; the picked one stays even if it has none.
  const events = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of inRange) counts.set(s.eventId, (counts.get(s.eventId) ?? 0) + 1);
    return [...counts].toSorted((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [inRange]);
  const shownEvent = eventId ?? events[0] ?? null;
  const pickEvent = useCallback((id: string) => {
    setEventId(id);
    document.getElementById("event-practice")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const shownSolves = useMemo(() => inRange.filter((s) => s.eventId === shownEvent), [inRange, shownEvent]);
  const shownBefore = useMemo(() => before.filter((s) => s.eventId === shownEvent), [before, shownEvent]);

  return (
    <div className="h-dvh overflow-y-auto overscroll-contain">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-base-300 bg-base-200 px-3 py-2 lg:h-14 lg:py-0">
        <Link href="/" className="btn btn-ghost btn-sm gap-1.5" aria-label="Back to the timer"><FaArrowLeft aria-hidden /> Timer</Link>
        <h1 className="flex items-center gap-2 text-base font-semibold"><FaChartLine className="text-primary" aria-hidden /> Practice</h1>
        {sample.badge /* PREVIEW-SEED */}
        <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="sr-only">Range</span>
          <select className="select select-sm w-auto" value={rangeId} onChange={(e) => setRangeId(RANGES.find((r) => r.id === e.target.value)?.id ?? "8w")}>
            {RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-4 pt-4 pb-10">
        {stored === undefined ? <p className="text-sm text-muted">Loading solves…</p> : (
          <>
            <section aria-labelledby="log-heading">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="log-heading" className="text-lg font-semibold">Practice log</h2>
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input type="checkbox" className="toggle toggle-xs" checked={includeCompetition} onChange={(e) => setIncludeCompetition(e.target.checked)} />
                  Include competition attempts
                </label>
              </div>
              <PracticeLog days={days} from={from} to={today} streaks={streak} onPickEvent={pickEvent} />
            </section>

            <section id="event-practice" aria-labelledby="event-heading" className="scroll-mt-16">
              <h2 id="event-heading" className="mb-3 text-lg font-semibold">Consistency, targets and warm-up</h2>
              {shownEvent === null ? <p className="text-sm text-muted">No solves in this range yet.</p> : (
                <>
                  <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Event">
                    {(events.includes(shownEvent) ? events : [shownEvent, ...events]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={id === shownEvent}
                        className={`btn btn-xs gap-1 ${id === shownEvent ? "btn-primary" : "btn-ghost border-base-300"}`}
                        onClick={() => setEventId(id)}
                      >
                        <span className={eventIconClass(id)} aria-hidden /> {timerEvent(id).shortName}
                      </button>
                    ))}
                  </div>
                  <EventPractice
                    key={shownEvent}
                    eventId={shownEvent}
                    solves={shownSolves}
                    previous={shownBefore}
                    sittings={groups}
                    target={targets[shownEvent] ?? null}
                    onTargetChange={(target) => setTarget(shownEvent, target)}
                    precision={precision}
                  />
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
