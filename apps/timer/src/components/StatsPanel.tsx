"use client";

import { useEffect, useMemo, useState } from "react";
import { FaArrowTrendDown, FaArrowTrendUp, FaChevronDown, FaFire } from "react-icons/fa6";
import type { AverageSpec, SessionStats } from "@bengottschalk/timer-core/stats";
import { timerEvent, type EventFormat } from "@bengottschalk/timer-core/events";
import { bestTrend, countUnder, milestoneBelow, recentSpread, recentSuccess } from "@bengottschalk/timer-core/insights";
import { multiBlindStats } from "@bengottschalk/timer-core/multi";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import { getMeta, setMeta } from "@/lib/db";
import { formatDuration, formatMean, formatMultiResult, formatValue, multiPointsText } from "@/lib/format";
import type { Practice } from "@/lib/usePractice";
import PracticeCalendar from "./PracticeCalendar";

interface Props {
  eventId: string;
  format: EventFormat;
  stats: SessionStats;
  /** The solves the stats are worked out from, oldest first (Multi-Blind's stats come from them). */
  solves: Solve[];
  /** Their values (`solveValue`), in the same order. */
  values: number[];
  /** The event's practice days, streaks and totals (every session, every source). */
  practice: Practice;
  precision: Precision;
  /** Opens the solves in an average ending at `end`. */
  onOpenAverage: (spec: AverageSpec, end: number) => void;
  /** Opens one solve by its index. */
  onOpenSolve: (index: number) => void;
}

/** How many recent solves the spread, sub-X and success rate look at. */
const RECENT = 100;
/** The trend compares the largest of these that was already there 30 days ago. */
const TREND_SPECS: AverageSpec[] = [{ kind: "average", size: 100 }, { kind: "average", size: 50 }, { kind: "average", size: 12 }];

/** A stat value that opens what it's made of, when there's something to open. */
function Value({ text, onClick }: { text: string; onClick: (() => void) | null }) {
  return onClick ? <button type="button" className="link-hover" onClick={onClick}>{text}</button> : <>{text}</>;
}

/** Whether "More stats" is open on wide screens (phones' Stats screen always shows them), kept on this device. */
function useMoreOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void getMeta<boolean>("statsMore", false).then(setOpen);
  }, []);
  const toggle = () => setOpen((was) => {
    void setMeta("statsMore", !was);
    return !was;
  });
  return [open, toggle];
}

/**
 * The sidebar's stats (the Stats screen on phones): the session's singles and
 * averages, then the practice streak, then "More stats": how consistent and
 * how fast the recent solves are getting, the event's practice today, this
 * week and ever, streaks, and a calendar of practice days.
 */
export default function StatsPanel({ eventId, format, stats, solves, values, practice, precision, onOpenAverage, onOpenSolve }: Props) {
  const [moreOpen, toggleMore] = useMoreOpen();
  const event = timerEvent(eventId);
  return (
    <div className="rounded-box bg-base-200 p-3 text-sm">
      {format === "best"
        ? <MultiBlindTable solves={solves} precision={precision} onOpenSolve={onOpenSolve} />
        : <AveragesTable eventId={eventId} format={format} stats={stats} precision={precision} onOpenAverage={onOpenAverage} onOpenSolve={onOpenSolve} />}
      <StreakLine practice={practice} moreOpen={moreOpen} onToggleMore={toggleMore} />
      <div id="more-stats" className={`mt-3 space-y-3 ${moreOpen ? "" : "lg:hidden"}`}>
        {format !== "best" && <RecentStats eventId={eventId} stats={stats} solves={solves} values={values} today={practice.today} precision={precision} />}
        <PracticeStats practice={practice} eventName={event.shortName} />
        <PracticeCalendar counts={practice.eventDays} today={practice.today} eventName={event.shortName} />
      </div>
    </div>
  );
}

function AveragesTable({ eventId, format, stats, precision, onOpenAverage, onOpenSolve }: Pick<Props, "eventId" | "format" | "stats" | "precision" | "onOpenAverage" | "onOpenSolve">) {
  const { bestIndex } = stats;
  // Mean-of-3 events lead with mo3; the rest lead with ao5.
  const averages = stats.averages.filter((a) => (format === "mo3" ? true : a.label !== "mo3") && (a.spec.size <= 12 || stats.count >= a.spec.size));
  return (
    <>
      <div className="mb-2 flex justify-between text-muted">
        <span>{stats.count} {stats.count === 1 ? "solve" : "solves"}{stats.count !== stats.solved && ` · ${stats.count - stats.solved} DNF`}</span>
        <span>mean <span className="timer-digits text-base-content">{formatMean(eventId, stats.mean, precision)}</span></span>
      </div>
      <table className="w-full">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="font-normal" scope="col"><span className="sr-only">Stat</span></th>
            <th className="font-normal" scope="col">current</th>
            <th className="font-normal" scope="col">best</th>
          </tr>
        </thead>
        <tbody className="timer-digits">
          <tr>
            <th scope="row" className="py-0.5 text-left font-normal text-muted">single</th>
            <td><Value text={formatValue(eventId, stats.last, precision)} onClick={stats.count === 0 ? null : () => onOpenSolve(stats.count - 1)} /></td>
            <td><Value text={formatValue(eventId, stats.best, precision)} onClick={bestIndex === null ? null : () => onOpenSolve(bestIndex)} /></td>
          </tr>
          {averages.map(({ label, spec, current, best, bestEnd }) => (
            <tr key={label}>
              <th scope="row" className="py-0.5 text-left font-normal text-muted">{label}</th>
              <td><Value text={formatMean(eventId, current, precision)} onClick={current === null ? null : () => onOpenAverage(spec, stats.count - 1)} /></td>
              <td><Value text={formatMean(eventId, best, precision)} onClick={bestEnd === null ? null : () => onOpenAverage(spec, bestEnd)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** The event's current streak, a nudge when today has no solve yet, and the "More stats" toggle (wide screens). */
function StreakLine({ practice, moreOpen, onToggleMore }: { practice: Practice; moreOpen: boolean; onToggleMore: () => void }) {
  const { current, practicedToday } = practice.event;
  const days = current.length;
  return (
    <div className="mt-2 flex items-center gap-2 border-t border-base-300 pt-2 text-xs text-muted">
      <span
        className={`flex items-center gap-1 ${days > 0 && practicedToday ? "text-warning" : ""}`}
        title={days === 0 ? "Days in a row with a solve" : practicedToday ? `${days} days in a row with a solve, today included` : `Solve today to keep your ${days}-day streak`}
      >
        <FaFire aria-hidden />
        {days === 0 ? "No streak yet" : <span><span className="timer-digits">{days}</span>-day streak</span>}
      </span>
      {days > 0 && !practicedToday && <span>· solve today to keep it</span>}
      <button type="button" className="btn btn-ghost btn-xs ml-auto hidden font-normal lg:inline-flex" onClick={onToggleMore} aria-expanded={moreOpen} aria-controls="more-stats">
        {moreOpen ? "Fewer stats" : "More stats"}
        <FaChevronDown className={`transition-transform ${moreOpen ? "rotate-180" : ""}`} aria-hidden />
      </button>
    </div>
  );
}

function Tile({ label, value, detail, className = "" }: { label: React.ReactNode; value: React.ReactNode; detail?: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 rounded-field bg-base-100 px-2 py-1.5 ${className}`}>
      <dt className="truncate text-xs text-muted">{label}</dt>
      <dd className="timer-digits truncate">{value}</dd>
      {detail && <dd className="truncate text-xs text-muted">{detail}</dd>}
    </div>
  );
}

/** The start of the day 30 days before `today` (`YYYY-MM-DD`), here. */
function thirtyDaysBefore(today: string): number {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(y, m - 1, d - 30).getTime();
}

const dayCount = (n: number) => `${n.toLocaleString()} ${n === 1 ? "day" : "days"}`;

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;
/** "last 100" or, with fewer, "all 37". */
const ofRecent = (count: number) => (count >= RECENT ? `last ${RECENT}` : `all ${count}`);

/**
 * The view's recent solves: their spread (σ), how often they beat the next
 * round number under the current average ("sub-11"), the success rate for
 * blindfolded events, and how the average has moved over 30 days.
 */
function RecentStats({ eventId, stats, solves, values, today, precision }: { eventId: string; stats: SessionStats; solves: Solve[]; values: number[]; today: string; precision: Precision }) {
  const event = timerEvent(eventId);
  const unit = event.kind === "fewest-moves" ? "moves" : "ms";
  const insights = useMemo(() => {
    // The milestone is under the steadiest current average there is.
    const base = [100, 50, 12]
      .map((size) => stats.averages.find((a) => a.spec.kind === "average" && a.spec.size === size)?.current ?? null)
      .find((value) => value !== null && Number.isFinite(value)) ?? stats.mean;
    const target = base === null ? null : milestoneBelow(base, unit);
    return {
      spread: recentSpread(values, RECENT),
      target,
      under: target === null ? null : countUnder(values, target, RECENT),
      success: event.blindfolded ? recentSuccess(values, RECENT) : null,
      trend: bestTrend(solves, values, TREND_SPECS, thirtyDaysBefore(today)),
    };
  }, [stats, values, solves, unit, event.blindfolded, today]);
  const { spread, target, under, success, trend } = insights;
  if (values.length < 2) return null;
  const mean = (value: number) => formatMean(eventId, value, precision);
  // "sub-11", "sub-1:30", "sub-29": the round number without its zeros.
  const targetText = target === null ? "" : formatValue(eventId, target, precision).replace(/\.0+$/, "");
  // The trend comes last, across both columns when it would be on its own.
  const before = [spread, under && under.recentCount > 0, success && success.count > 0].filter(Boolean).length;

  return (
    <section aria-label="Recent solves">
      <dl className="grid grid-cols-2 gap-2">
        {spread && <Tile label="σ (spread)" value={mean(spread.sd)} detail={ofRecent(spread.count)} />}
        {under && under.recentCount > 0 && (
          <Tile label={`sub-${targetText}`} value={percent(under.recent, under.recentCount)} detail={`${ofRecent(under.recentCount)} · ${under.all.toLocaleString()} ever`} />
        )}
        {success && success.count > 0 && (
          <Tile label="Success rate" value={percent(success.solved, success.count)} detail={`${ofRecent(success.count)} · ${success.count - success.solved} DNF`} />
        )}
        {trend && (
          <Tile
            className={before % 2 === 0 ? "col-span-2" : ""}
            label={`${trend.spec.kind === "average" ? "ao" : "mo"}${trend.spec.size}, 30 days`}
            value={(
              <span className={`flex items-center gap-1 ${trend.change < 0 ? "text-success" : trend.change > 0 ? "text-error" : ""}`}>
                {trend.change < 0 ? <FaArrowTrendDown aria-hidden /> : trend.change > 0 ? <FaArrowTrendUp aria-hidden /> : null}
                {trend.change < 0 ? "−" : trend.change > 0 ? "+" : "±"}{mean(Math.abs(trend.change))}
                <span className="sr-only">{trend.change < 0 ? " (better)" : trend.change > 0 ? " (worse)" : ""}</span>
              </span>
            )}
            detail={`${mean(trend.then)} → ${mean(trend.now)}`}
          />
        )}
      </dl>
    </section>
  );
}

/** The event's practice (every session and source): solves and time today, this week and ever, and its streaks with every event's. */
function PracticeStats({ practice, eventName }: { practice: Practice; eventName: string }) {
  const { totals, event, all } = practice;
  return (
    <section aria-label="Practice">
      <h3 className="mb-1 text-xs text-muted">Practice · every {eventName} solve</h3>
      <dl className="grid grid-cols-3 gap-2">
        <Tile label="Today" value={totals.today.solves.toLocaleString()} detail={formatDuration(totals.today.ms)} />
        <Tile label="This week" value={totals.week.solves.toLocaleString()} detail={formatDuration(totals.week.ms)} />
        <Tile label="Ever" value={totals.all.solves.toLocaleString()} detail={formatDuration(totals.all.ms)} />
      </dl>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        <Tile label={`${eventName} streak`} value={dayCount(event.current.length)} detail={`longest ${dayCount(event.longest.length)}`} />
        <Tile label="Any event" value={all ? dayCount(all.current.length) : "–"} detail={all ? `longest ${dayCount(all.longest.length)}` : undefined} />
      </dl>
    </section>
  );
}

/**
 * Multi-Blind: no averages, just results. The best by WCA ranking (more
 * points, then less time, then fewer missed), the latest, the mean points of
 * the attempts that counted, and cubes solved overall.
 */
function MultiBlindTable({ solves, precision, onOpenSolve }: { solves: Solve[]; precision: Precision; onOpenSolve: (index: number) => void }) {
  const { attempts, successes, bestIndex, meanPoints, cubesSolved, cubesAttempted } = multiBlindStats(solves);
  const result = (index: number | null) => {
    if (index === null) return <span className="text-muted">–</span>;
    const solve = solves[index];
    const points = multiPointsText(solve);
    return (
      <button type="button" className="link-hover text-left" onClick={() => onOpenSolve(index)}>
        {formatMultiResult(solve, precision)}{points && <span className="text-muted"> · {points}</span>}
      </button>
    );
  };
  return (
    <>
      <div className="mb-2 flex justify-between text-muted">
        <span>{attempts} {attempts === 1 ? "attempt" : "attempts"}{attempts !== successes && ` · ${attempts - successes} DNF`}</span>
        <span>mean <span className="timer-digits text-base-content">{meanPoints === null ? "–" : `${meanPoints.toFixed(2)} pts`}</span></span>
      </div>
      <table className="w-full">
        <tbody className="timer-digits">
          <tr><th scope="row" className="w-16 py-0.5 text-left font-normal text-muted">best</th><td>{result(bestIndex)}</td></tr>
          <tr><th scope="row" className="py-0.5 text-left font-normal text-muted">last</th><td>{result(attempts > 0 ? attempts - 1 : null)}</td></tr>
          <tr><th scope="row" className="py-0.5 text-left font-normal text-muted">cubes</th><td>{attempts > 0 ? `${cubesSolved}/${cubesAttempted} solved` : <span className="text-muted">–</span>}</td></tr>
        </tbody>
      </table>
    </>
  );
}
