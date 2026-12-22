"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { FaChevronRight, FaStar, FaTrophy } from "react-icons/fa6";
import type { TimerSession } from "@bengottschalk/timer-core/sessions";
import type { SetRecord } from "@bengottschalk/timer-core/sets";
import { solveValue, type Solve } from "@bengottschalk/timer-core/solve";
import { averageBreakdown } from "@bengottschalk/timer-core/stats";
import type { Precision } from "@bengottschalk/timer-core/time";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { formatMean, formatSolve, multiPointsText } from "@/lib/format";
import { setResult } from "./SetDialogs";

interface Props {
  eventId: string;
  solves: Solve[];
  /** Rolling ao5 (or mo3) for each solve, same order as `solves`. Multi-Blind shows each attempt's points instead. */
  rolling: (number | null)[];
  rollingLabel: string;
  sotdSolveIds: Set<string>;
  precision: Precision;
  onOpen: (solve: Solve) => void;
  /** Opens the solves in the rolling average ending at index `end`. */
  onOpenAverage: (end: number) => void;
  /** The sets among these solves: each gets a heading above its latest solve. */
  sets: SetRecord[];
  onOpenSet: (set: TimerSession) => void;
}

/** Every row is this tall, so only the rows on screen need drawing. */
const ROW_HEIGHT = 28;
/** Extra rows drawn above and below the visible ones, so fast scrolling doesn't show gaps. */
const OVERSCAN = 20;

function SolveList({ eventId, solves, rolling, rollingLabel, sotdSolveIds, precision, onOpen, onOpenAverage, sets, onOpenSet }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800 });

  useEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const measure = () => setView({ top: element.scrollTop, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, []);

  // Each set's heading, by the solve it goes above (the set's latest shown), newest first.
  const { headings, setIds } = useMemo(() => {
    const records = new Map(sets.map((record) => [record.set.id, record]));
    const found: { record: SetRecord; above: number }[] = [];
    const left = new Set(records.keys());
    for (let i = solves.length - 1; i >= 0 && left.size > 0; i--) {
      const record = records.get(solves[i].sessionId);
      if (record && left.delete(record.set.id)) found.push({ record, above: i });
    }
    return { headings: found, setIds: new Set(records.keys()) };
  }, [sets, solves]);

  // Newest first: the solves from the last to the first, each heading a row of its own just before its set's.
  const count = solves.length + headings.length;
  const first = Math.max(0, Math.floor(view.top / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(count, Math.ceil((view.top + view.height) / ROW_HEIGHT) + OVERSCAN);
  const rows: (number | SetRecord)[] = [];
  // The k-th heading's row is the row its solve would be on, after the k headings before it.
  const headingRow = (k: number) => solves.length - 1 - headings[k].above + k;
  let k = 0;
  while (k < headings.length && headingRow(k) < first) k++;
  for (let r = first; r < last; r++) {
    if (k < headings.length && headingRow(k) === r) rows.push(headings[k++].record);
    else rows.push(solves.length - 1 - (r - k));
  }

  // On desktop the solves in the current average stand out with a thick line under them: the last five for ao5
  // events, with the ao5's dropped best and worst in brackets (green and red), or the last three for mo3 events (a
  // mean drops nothing, so no brackets). Phones already show these on the timer screen, so the list stays plain
  // there. Multi-Blind has no averages: no line, no brackets, and its points where the running average would be.
  const { format } = timerEvent(eventId);
  const multi = format === "best";
  const recentSize = format === "mo3" ? 3 : 5;
  const recentFrom = multi || solves.length < recentSize ? -1 : solves.length - recentSize;
  const recentDropped = recentFrom >= 0 && format === "ao5" ? averageBreakdown(solves.slice(recentFrom).map(solveValue), "average").dropped : [];

  return (
    <div ref={scroller} className="h-full overflow-y-auto">
      {solves.length === 0 && <p className="px-1 py-6 text-center text-sm text-muted">No solves yet. Hold space (or the timer) and let go to start.</p>}
      <table hidden={solves.length === 0} className="table table-xs table-pin-rows w-full">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{{ "fewest-moves": "moves", "multi-blind": "result", time: "time" }[timerEvent(eventId).kind]}</th>
            <th scope="col">{multi ? "points" : rollingLabel}</th>
            <th scope="col"><span className="sr-only">Notes</span></th>
          </tr>
        </thead>
        <tbody className="timer-digits">
          {first > 0 && <tr aria-hidden style={{ height: first * ROW_HEIGHT }} />}
          {rows.map((i) => typeof i !== "number" ? (
            <tr key={i.set.id} style={{ height: ROW_HEIGHT }} className="bg-base-200">
              <th colSpan={4} scope="colgroup" className="py-0 text-left font-medium">
                <button type="button" className="flex h-full w-full items-center gap-2" onClick={() => onOpenSet(i.set)}>
                  <span className="min-w-0 truncate">{i.set.name}</span>
                  <span className="ml-auto shrink-0">{setResult(i, precision)}</span>
                  <FaChevronRight className="shrink-0 text-muted" aria-hidden />
                </button>
              </th>
            </tr>
          ) : (
            <SolveRow
              key={solves[i].id}
              eventId={eventId}
              solve={solves[i]}
              index={i}
              rolling={rolling[i] ?? null}
              rollingLabel={rollingLabel}
              multi={multi}
              dropped={recentFrom >= 0 && i >= recentFrom ? recentDropped[i - recentFrom] ?? null : null}
              underlined={i === recentFrom}
              inSet={setIds.has(solves[i].sessionId)}
              sotd={sotdSolveIds.has(solves[i].id)}
              precision={precision}
              onOpen={onOpen}
              onOpenAverage={onOpenAverage}
            />
          ))}
          {last < count && <tr aria-hidden style={{ height: (count - last) * ROW_HEIGHT }} />}
        </tbody>
      </table>
    </div>
  );
}

interface RowProps {
  eventId: string;
  solve: Solve;
  /** The solve's place in the list, oldest first. */
  index: number;
  rolling: number | null;
  rollingLabel: string;
  multi: boolean;
  /** Which end of the current ao5 it's dropped from, if it's in it and dropped. */
  dropped: "best" | "worst" | null;
  /** Whether the thick line under the current average goes under this row. */
  underlined: boolean;
  /** Whether it was done in one of the sets with a heading: a line down the side ties it to its set. */
  inSet: boolean;
  sotd: boolean;
  precision: Precision;
  onOpen: (solve: Solve) => void;
  onOpenAverage: (end: number) => void;
}

/**
 * One solve. Memoized, so saving a solve draws just the new row (and the few
 * whose place in the current average changed), not every row on screen.
 */
const SolveRow = memo(function SolveRow({ eventId, solve, index: i, rolling, rollingLabel, multi, dropped, underlined, inSet, sotd, precision, onOpen, onOpenAverage }: RowProps) {
  const time = formatSolve(solve, precision);
  return (
    <tr style={{ height: ROW_HEIGHT }} className={`${solve.competition ? "bg-ink-gold/8 hover:bg-ink-gold/15" : "hover:bg-base-300"} ${underlined ? "lg:[&>td]:border-b-4 lg:[&>td]:border-b-primary/70" : ""}`}>
      <td className={`text-muted ${inSet ? "shadow-[inset_2px_0_0_var(--color-primary)]" : ""}`}>{i + 1}</td>
      <td>
        <button
          type="button"
          className={`link-hover text-left ${solve.competition ? "text-ink-gold" : ""} ${dropped === "best" ? "lg:text-success" : dropped === "worst" ? "lg:text-error" : ""}`}
          onClick={() => onOpen(solve)}
        >
          {dropped ? <><span className="hidden lg:inline">(</span>{time}<span className="hidden lg:inline">)</span></> : time}
        </button>
      </td>
      <td className="text-muted">
        {multi ? (multiPointsText(solve) ?? "–") : rolling === null ? formatMean(eventId, null, precision) : (
          <button type="button" className="link-hover" onClick={() => onOpenAverage(i)} aria-label={`${rollingLabel} ending at solve ${i + 1}`}>
            {formatMean(eventId, rolling, precision)}
          </button>
        )}
      </td>
      <td>
        <div className="flex items-center justify-end gap-1.5">
        {solve.competition && (
          <FaTrophy
            className="text-ink-gold"
            title={`${solve.competition.competitionName}${solve.competition.status === "live" ? " (live)" : ""}`}
            aria-label={`Competition attempt: ${solve.competition.competitionName}`}
          />
        )}
        {solve.comment && <span className="text-muted" title={solve.comment} aria-label="Has a comment">“</span>}
        {sotd && <FaStar className="text-accent" title="Solve of the Day" aria-label="Solve of the Day" />}
        </div>
      </td>
    </tr>
  );
});

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(SolveList);
