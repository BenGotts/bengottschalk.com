"use client";

// Split timing stats for the event on screen: each step's average in this
// session and over all time, its share of the solve, how it's trending week
// by week, and this week's slowest step. Worked out in timer-core (splits.ts);
// shown only once there are split solves.

import { memo, useMemo, useState } from "react";
import { slowestStepThisWeek, solveSplits, splitSummary, splitWeeks, stepTrends, stepsText, type StepTrend } from "@bengottschalk/timer-core/splits";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { formatTime, type Precision } from "@bengottschalk/timer-core/time";

interface Props {
  /** The steps the event is split into now, or null when split timing is off (the latest split solve's steps are used). */
  steps: string[] | null;
  /** The solves in the session on screen, oldest first. */
  session: Solve[];
  /** All the event's solves (deleted ones are left out). */
  all: Solve[];
  precision: Precision;
  /** Something to show beside the title. */
  badge?: React.ReactNode;
}

/** How many weeks the trend looks back over. */
const TREND_WEEKS = 12;

const ms = (value: number | null, precision: Precision) => (value === null ? "–" : formatTime(Math.round(value), precision));

function SplitStats({ steps: configured, session, all, precision, badge }: Props) {
  const steps = useMemo(() => configured ?? latestSteps(all), [configured, all]);
  // "This week" as of when the stats were first shown.
  const [now] = useState(() => Date.now());
  const stats = useMemo(() => {
    if (!steps) return null;
    const overall = splitSummary(all, steps);
    if (overall.count === 0) return null;
    const weeks = splitWeeks(all, steps).slice(-TREND_WEEKS);
    return {
      overall,
      current: splitSummary(session, steps),
      trends: stepTrends(weeks, steps),
      slowest: slowestStepThisWeek(all, steps, now),
    };
  }, [steps, session, all, now]);
  if (!steps || !stats) return null;
  const { overall, current, trends, slowest } = stats;

  return (
    <div className="rounded-box bg-base-200 p-3 text-sm" data-testid="split-stats">
      <div className="mb-2 flex items-center justify-between gap-2 text-muted">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">Splits · {stepsText(steps)}</span>
          {badge}
        </span>
        <span className="shrink-0">{overall.count} split</span>
      </div>
      <table className="w-full">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="font-normal" scope="col"><span className="sr-only">Step</span></th>
            <th className="font-normal" scope="col" title="Average this session">session</th>
            <th className="font-normal" scope="col" title="Average over all time">all</th>
            <th className="font-normal" scope="col" title="Share of the solve (all time)">share</th>
            <th className="font-normal" scope="col" title={`Weekly average over the last ${TREND_WEEKS} weeks`}>trend</th>
          </tr>
        </thead>
        <tbody className="timer-digits">
          {overall.steps.map(({ step, ms: allMs, share }, i) => (
            // Index keys are fine: the steps never reorder.
            // oxlint-disable-next-line react/no-array-index-key
            <tr key={i}>
              <th scope="row" className="max-w-20 truncate py-0.5 pr-2 text-left font-sans font-normal text-muted">{step}</th>
              <td>{ms(current.steps[i].ms, precision)}</td>
              <td>{ms(allMs, precision)}</td>
              <td className="text-muted">{share === null ? "–" : `${Math.round(share * 100)}%`}</td>
              <td><Trend trend={trends[i]} precision={precision} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {slowest && (
        <p className="mt-2 text-xs text-muted" data-testid="slowest-step">
          Slowest step this week: <span className="font-medium text-base-content">{slowest.step}</span>{" "}
          <span className="timer-digits">{ms(slowest.ms, precision)}</span>
          {slowest.ratio !== null
            ? <> ({slowest.ratio >= 1 ? "+" : "−"}{Math.abs(Math.round((slowest.ratio - 1) * 100))}% on your previous 4 weeks)</>
            : <> (the biggest share of your solves)</>}
        </p>
      )}
    </div>
  );
}

/** The latest split solve's steps. */
function latestSteps(solves: readonly Solve[]): string[] | null {
  for (let i = solves.length - 1; i >= 0; i--) {
    const splits = solves[i].deletedAt === null ? solveSplits(solves[i]) : null;
    if (splits) return splits.steps;
  }
  return null;
}

/** A small line of a step's weekly averages (faster is higher), with how much it changes a week. */
function Trend({ trend, precision }: { trend: StepTrend; precision: Precision }) {
  const points = trend.weekly.flatMap((value, i) => (value === null ? [] : [{ i, value }]));
  if (points.length < 2 || trend.perWeekMs === null) return <span className="text-muted">–</span>;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const last = trend.weekly.length - 1;
  const path = points
    .map((p, n) => `${n === 0 ? "M" : "L"}${((p.i / Math.max(1, last)) * 40).toFixed(1)},${(hi === lo ? 7 : 13 - ((p.value - lo) / (hi - lo)) * 12).toFixed(1)}`)
    .join(" ");
  const faster = trend.perWeekMs < 0;
  const change = `${faster ? "−" : "+"}${formatTime(Math.abs(Math.round(trend.perWeekMs)), precision)}`;
  return (
    <span className="flex items-center gap-1" title={`${change} a week`}>
      <svg viewBox="0 0 40 14" className="h-3.5 w-10 shrink-0" aria-hidden>
        <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" className={faster ? "text-success" : "text-warning"} />
      </svg>
      <span className={`text-xs ${faster ? "text-success" : "text-warning"}`}>{change}<span className="sr-only"> a week</span></span>
    </span>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(SplitStats);
