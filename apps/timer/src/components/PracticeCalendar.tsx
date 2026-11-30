"use client";

import { useMemo } from "react";
import { practiceCalendar, type DayCounts } from "@bengottschalk/timer-core/streaks";

const WEEKS = 26;

/** One hue, lighter to darker with more solves; days without any are the panel's own surface. */
// The lightest level is strong enough to tell from an empty day on the light theme too.
const LEVEL_CLASS = ["bg-base-300", "bg-primary/40", "bg-primary/60", "bg-primary/80", "bg-primary"] as const;

const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const monthLabel = new Intl.DateTimeFormat(undefined, { month: "short" });
const asDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/**
 * The last half year of an event's practice, GitHub-style: a column a week
 * (Monday at the top), each day shaded by how many solves it had. Each day
 * says its count on hover.
 */
export default function PracticeCalendar({ counts, today, eventName }: { counts: DayCounts; today: string; eventName: string }) {
  const weeks = useMemo(() => practiceCalendar(counts, today, WEEKS), [counts, today]);
  const shown = weeks.flat().filter((d) => !d.future);
  const days = shown.filter((d) => d.count > 0).length;
  // A month's name over the week its first day falls in.
  const months = weeks.map((week) => {
    const first = week.find((d) => d.date.endsWith("-01"));
    return first ? monthLabel.format(asDate(first.date)) : null;
  });

  return (
    <figure>
      <figcaption className="mb-1 flex justify-between text-xs text-muted">
        <span>{eventName} practice</span>
        <span>{days} of the last {shown.length} days</span>
      </figcaption>
      <div className="grid gap-[2px] text-[10px] leading-3 text-muted" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }} aria-hidden>
        {months.map((label, i) => (
          // A fixed row of week slots: the index is the week's place.
          // oxlint-disable-next-line react/no-array-index-key
          <span key={i} className="overflow-visible whitespace-nowrap">{label}</span>
        ))}
      </div>
      <p className="sr-only">{eventName}: solves on {days} of the last {shown.length} days.</p>
      <div className="grid grid-flow-col grid-rows-7 gap-[2px]" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }} aria-hidden>
        {weeks.flat().map((day) => (
          <span
            key={day.date}
            className={`aspect-square rounded-[2px] ${day.future ? "" : LEVEL_CLASS[day.level]} ${day.date === today ? "outline outline-1 outline-base-content/50" : ""}`}
            title={day.future ? undefined : `${dayLabel.format(asDate(day.date))}: ${day.count === 0 ? "no solves" : `${day.count.toLocaleString()} ${day.count === 1 ? "solve" : "solves"}`}`}
          />
        ))}
      </div>
      <div className="mt-1 flex items-center justify-end gap-[2px] text-[10px] text-muted" aria-hidden>
        <span className="mr-1">fewer</span>
        {LEVEL_CLASS.map((c) => <span key={c} className={`size-2 rounded-[2px] ${c}`} />)}
        <span className="ml-1">more solves</span>
      </div>
    </figure>
  );
}
