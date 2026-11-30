import { timerEvent } from "@bengottschalk/timer-core/events";
import { multiBlindResultPoints, multiBlindTimeMs } from "@bengottschalk/timer-core/multi";
import type { SolveDelta } from "@bengottschalk/timer-core/pbs";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { formatAverage, formatClockTime, formatTime, type Precision } from "@bengottschalk/timer-core/time";

/**
 * A Multi-Blind result: cubes and time, like `6/7 54:12.34` or
 * `9/10 1:02:03.45` (just `6/7` when the time isn't known). Competition
 * results are only timed to the second, so they show `57:36`. A DNF keeps
 * what it was in brackets: `DNF (2/7 58:01.20)`.
 */
export function formatMultiResult(solve: Pick<Solve, "multi" | "timeMs" | "penalty" | "source">, precision: Precision): string {
  if (!solve.multi) return "DNF";
  const ms = multiBlindTimeMs(solve);
  const time = ms === null ? "" : ` ${formatClockTime(ms, precision, { wholeSeconds: solve.source === "competition" })}`;
  const result = `${solve.multi.solved}/${solve.multi.attempted}${time}`;
  return multiBlindResultPoints(solve) === null ? `DNF (${result})` : result;
}

/** `5 pts`, `1 pt`, `0 pts`. */
export const formatPoints = (points: number): string => `${points} ${Math.abs(points) === 1 ? "pt" : "pts"}`;

/** A Multi-Blind attempt's points as text, or null for a DNF (which scores none). */
export function multiPointsText(solve: Pick<Solve, "multi" | "penalty">): string | null {
  const points = multiBlindResultPoints(solve);
  return points === null ? null : formatPoints(points);
}

/** A solve's result for lists: `12.34`, `14.34+`, `DNF`, `28` moves, or `6/7 54:12.34`. */
export function formatSolve(solve: Solve, precision: Precision): string {
  const { text, plusTwo } = formatSolveParts(solve, precision);
  return plusTwo && timerEvent(solve.eventId).kind === "time" ? `${text}+` : text;
}

/**
 * A solve's result split for showing: the result with any +2 already added
 * (`14.34`, `2/2 1:07.00`), whether it has a +2 (shown beside it as a "+2"
 * mark, as a bare trailing `+` is easy to miss).
 */
export function formatSolveParts(solve: Solve, precision: Precision): { text: string; plusTwo: boolean } {
  const { kind } = timerEvent(solve.eventId);
  if (kind === "fewest-moves") return { text: solve.penalty === "dnf" || !solve.fmc ? "DNF" : String(solve.fmc.moves), plusTwo: false };
  const plusTwo = solve.penalty === "+2";
  if (kind === "multi-blind") return { text: formatMultiResult(solve, precision), plusTwo };
  if (solve.penalty === "dnf") return { text: "DNF", plusTwo: false };
  return { text: formatTime(solve.timeMs + (plusTwo ? 2000 : 0), precision), plusTwo };
}

const MINUS = "\u2212";

/**
 * How a solve compares with the one before (see `solveDeltas`): `−0.84`,
 * `+1.31`, `+1:02.30`, `±0.00`; `−3` moves for FMC; `+2 pts` for Multi-Blind.
 */
export function formatDelta(delta: SolveDelta, precision: Precision): string {
  const sign = delta.amount > 0 ? "+" : delta.amount < 0 ? MINUS : "±";
  const size = Math.abs(delta.amount);
  if (delta.unit === "points") return `${sign}${formatPoints(size)}`;
  if (delta.unit === "moves") return `${sign}${size}`;
  return `${sign}${formatTime(size, precision)}`;
}

/** A solve's result with Multi-Blind's points after it (`6/7 54:12.34 · 5 pts`), for copied text and titles. */
export function formatSolveWithPoints(solve: Solve, precision: Precision): string {
  const result = formatSolve(solve, precision);
  if (timerEvent(solve.eventId).kind !== "multi-blind") return result;
  const points = multiPointsText(solve);
  return points ? `${result} · ${points}` : result;
}

/** A single stat value (best, worst) for an event: a time, or moves for FMC. */
export function formatValue(eventId: string, value: number | null, precision: Precision): string {
  if (value === null) return "–";
  if (!Number.isFinite(value)) return "DNF";
  return timerEvent(eventId).kind === "fewest-moves" ? String(value) : formatTime(value, precision);
}

/** An average or mean for an event: a time, or moves to two places for FMC. */
export function formatMean(eventId: string, value: number | null, precision: Precision): string {
  if (value === null) return "–";
  if (!Number.isFinite(value)) return "DNF";
  return timerEvent(eventId).kind === "fewest-moves" ? value.toFixed(2) : formatAverage(value, precision);
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export const formatDateTime = (ms: number) => dateTime.format(ms);

/** Time spent, to the nearest unit worth reading: `45s`, `12m 05s`, `38h 20m`. */
const pad2 = (n: number) => String(n).padStart(2, "0");

export function formatDuration(ms: number): string {
  const seconds = Math.round(Math.max(0, ms) / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${pad2(seconds % 60)}s`;
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60).toLocaleString("en-US")}h ${pad2(minutes % 60)}m`;
}

/** `"2026-11-23"` → a local date label. */
export const formatDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return dateOnly.format(new Date(y, m - 1, d));
};
