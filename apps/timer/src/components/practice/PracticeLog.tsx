"use client";

import { useMemo, useState } from "react";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { eventTotals, practiceCalendar, weeklyLog, type CalendarDay, type PeriodLog, type Streaks } from "@bengottschalk/timer-core/practice";
import { eventIconClass } from "@bengottschalk/wca/events";
import { ColumnChart, formatDuration, formatShortDay, Tile } from "./parts";

interface Props {
  /** The daily log over the range shown (days with solves only). */
  days: PeriodLog[];
  from: string;
  to: string;
  streaks: Streaks;
  /** Opens an event's own analysis. */
  onPickEvent: (eventId: string) => void;
}

const LEVEL_CLASS: Record<CalendarDay["level"], string> = {
  0: "bg-base-300",
  1: "bg-primary/25",
  2: "bg-primary/50",
  3: "bg-primary/75",
  4: "bg-primary",
};

const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

/** The events of a day or week, most time first, as one line. */
function breakdown(period: PeriodLog): string {
  return Object.entries(period.events)
    .toSorted(([, a], [, b]) => b.practiceMs - a.practiceMs)
    .map(([eventId, entry]) => `${timerEvent(eventId).shortName} ${entry.solves} (${formatDuration(entry.practiceMs)})`)
    .join(", ");
}

/**
 * Where practice time goes, across every event: totals and streaks, a
 * calendar shaded by time at the cube, each event's share, and time by week.
 */
export default function PracticeLog({ days, from, to, streaks, onPickEvent }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const calendar = useMemo(() => practiceCalendar(days, from, to), [days, from, to]);
  const weeks = useMemo(() => weeklyLog(days), [days]);
  const totals = useMemo(() => eventTotals(days), [days]);
  const byDate = useMemo(() => new Map(days.map((d) => [d.period, d])), [days]);

  const total = days.reduce((sum, d) => ({ solves: sum.solves + d.total.solves, practiceMs: sum.practiceMs + d.total.practiceMs, solvingMs: sum.solvingMs + d.total.solvingMs }), { solves: 0, practiceMs: 0, solvingMs: 0 });
  const rangeDays = calendar.flat().filter((d) => d.inRange).length;
  const mostTime = Math.max(1, ...totals.map((t) => t.entry.practiceMs));
  const pickedDay = picked ? byDate.get(picked) ?? null : null;
  // Every week of the range, empty ones too, so gaps in practice show.
  const weekColumns = calendar.map((week) => {
    const log = weeks.find((w) => w.period === week[0].date);
    return {
      key: week[0].date,
      value: log ? log.total.practiceMs / 3_600_000 : 0,
      title: log ? `Week of ${formatShortDay(week[0].date, { weekday: false })}: ${formatDuration(log.total.practiceMs)}, ${log.total.solves} solves. ${breakdown(log)}` : `Week of ${formatShortDay(week[0].date, { weekday: false })}: no practice`,
      label: "",
    };
  });
  const labelEvery = Math.ceil(weekColumns.length / 6);
  weekColumns.forEach((c, i) => {
    if (i % labelEvery === 0) c.label = formatShortDay(c.key, { weekday: false });
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Time at the cube" value={formatDuration(total.practiceMs)} detail={`${formatDuration(total.solvingMs)} on the clock`} />
        <Tile label="Solves" value={total.solves.toLocaleString()} detail={`${totals.length} ${totals.length === 1 ? "event" : "events"}`} />
        <Tile label="Days practised" value={`${days.length}/${rangeDays}`} detail={days.length > 0 ? `${formatDuration(total.practiceMs / days.length)} a day` : undefined} />
        <Tile label="Streak" value={`${streaks.current} ${streaks.current === 1 ? "day" : "days"}`} detail={`longest ${streaks.longest}`} />
      </div>

      <section aria-labelledby="calendar-heading">
        <h3 id="calendar-heading" className="mb-2 text-sm font-medium">Calendar</h3>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max gap-[3px]">
            <div className="mr-1 grid grid-rows-7 gap-[3px]" aria-hidden>
              {WEEKDAYS.map((name, i) => <span key={i} className="h-3.5 text-[0.6rem] leading-3.5 text-muted">{name}</span>)}
            </div>
            {calendar.map((week) => (
              <div key={week[0].date} className="grid grid-rows-7 gap-[3px]">
                {week.map((day) => day.inRange ? (
                  <button
                    key={day.date}
                    type="button"
                    className={`size-3.5 rounded-[3px] ${LEVEL_CLASS[day.level]} ${picked === day.date ? "ring-2 ring-base-content" : ""}`}
                    title={`${formatShortDay(day.date)}: ${day.entry ? `${formatDuration(day.entry.practiceMs)}, ${day.entry.solves} solves` : "no practice"}`}
                    aria-label={`${formatShortDay(day.date)}: ${day.entry ? `${formatDuration(day.entry.practiceMs)}, ${day.entry.solves} solves` : "no practice"}`}
                    aria-pressed={picked === day.date}
                    onClick={() => setPicked(picked === day.date ? null : day.date)}
                  />
                ) : <span key={day.date} className="size-3.5" aria-hidden />)}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1 flex items-center gap-1 text-[0.65rem] text-muted" aria-hidden>
          less {([0, 1, 2, 3, 4] as const).map((level) => <span key={level} className={`size-2.5 rounded-[2px] ${LEVEL_CLASS[level]}`} />)} more time
        </div>
        {picked && (
          <div className="mt-2 rounded-box bg-base-200 p-2 text-sm">
            <p className="font-medium">{formatShortDay(picked)}</p>
            {pickedDay ? (
              <ul className="mt-1 space-y-0.5">
                {Object.entries(pickedDay.events).toSorted(([, a], [, b]) => b.practiceMs - a.practiceMs).map(([eventId, entry]) => (
                  <li key={eventId} className="flex justify-between gap-2">
                    <span><span className={`${eventIconClass(eventId)} mr-1.5`} aria-hidden />{timerEvent(eventId).name}</span>
                    <span className="timer-digits text-muted">{entry.solves} · {formatDuration(entry.practiceMs)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted">No practice.</p>}
          </div>
        )}
      </section>

      <section aria-labelledby="events-heading">
        <h3 id="events-heading" className="mb-2 text-sm font-medium">Where the time goes</h3>
        {totals.length === 0 ? <p className="text-sm text-muted">No solves in this range.</p> : (
          <ul className="space-y-1">
            {totals.map(({ eventId, entry }) => (
              <li key={eventId}>
                <button type="button" className="grid w-full grid-cols-[1.25rem_minmax(0,6rem)_1fr_8.5rem] items-center gap-2 rounded-sm px-1 py-0.5 text-left text-sm hover:bg-base-200" onClick={() => onPickEvent(eventId)}>
                  <span className={eventIconClass(eventId)} aria-hidden />
                  <span className="truncate">{timerEvent(eventId).shortName}</span>
                  <span className="h-3 rounded-sm bg-base-300">
                    <span className="block h-full rounded-sm bg-primary" style={{ width: `${(entry.practiceMs / mostTime) * 100}%` }} />
                  </span>
                  <span className="timer-digits text-right text-xs text-muted">
                    {formatDuration(entry.practiceMs)} · {entry.solves}
                    <span className="sr-only"> solves, {Math.round((entry.practiceMs / Math.max(1, total.practiceMs)) * 100)}% of the time</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {weekColumns.length > 1 && (
        <section aria-labelledby="weeks-heading">
          <h3 id="weeks-heading" className="mb-2 text-sm font-medium">Hours a week</h3>
          <ColumnChart columns={weekColumns} label="Hours at the cube each week" />
          <p className="mt-1 text-xs text-muted">The busiest week: {formatDuration(Math.max(0, ...weeks.map((w) => w.total.practiceMs)))}. Hover a week for its events.</p>
          <details className="mt-2 rounded-box border border-base-300">
            <summary className="cursor-pointer px-3 py-1.5 text-xs text-muted">As a table</summary>
            <div className="overflow-x-auto border-t border-base-300">
              <table className="table table-xs">
                <thead>
                  <tr>
                    <th scope="col">Week of</th>
                    <th scope="col">Total</th>
                    {totals.map(({ eventId }) => <th key={eventId} scope="col">{timerEvent(eventId).shortName}</th>)}
                  </tr>
                </thead>
                <tbody className="timer-digits">
                  {weeks.toReversed().map((week) => (
                    <tr key={week.period}>
                      <th scope="row" className="font-normal whitespace-nowrap">{formatShortDay(week.period, { weekday: false })}</th>
                      <td className="whitespace-nowrap">{formatDuration(week.total.practiceMs)}</td>
                      {totals.map(({ eventId }) => {
                        const entry = week.events[eventId];
                        return <td key={eventId} className="whitespace-nowrap">{entry ? `${entry.solves} · ${formatDuration(entry.practiceMs)}` : <span className="text-muted">–</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
