// How much inspection solves used, and how that relates to the solve that
// followed. Only solves timed with inspection on record it (`inspectionMs`
// on the solve); everything else is left out. The solve's own time is used,
// without penalties, so a +2 for going over 15 seconds doesn't make long
// inspections look slower than the turning was.

import { rawTimeKnown, type Solve } from "./solve";

/**
 * Where the inspection buckets start, in ms: under 4 s, 4–6, 6–8, 8–10,
 * 10–12, 12–15, then the +2 (15–17) and DNF (over 17) ranges.
 */
export const DEFAULT_INSPECTION_EDGES: readonly number[] = [0, 4000, 6000, 8000, 10_000, 12_000, 15_000, 17_000];

export interface InspectionBucket {
  /** Inspection from this much (included)… */
  fromMs: number;
  /** …up to this much (not included); null for the last bucket. */
  toMs: number | null;
  count: number;
  /** The mean solve time (no penalties) of the solves whose time is known. */
  meanTimeMs: number | null;
  /** Of them, how many were +2 or DNF (for any reason). */
  plusTwo: number;
  dnf: number;
}

export interface InspectionPoint {
  /** The solve's index in the list given. */
  index: number;
  inspectionMs: number;
  timeMs: number;
}

export interface InspectionStats {
  /** Solves with inspection recorded. */
  count: number;
  meanInspectionMs: number | null;
  medianInspectionMs: number | null;
  /** The share of solves that went over 15 seconds. */
  overShare: number | null;
  buckets: InspectionBucket[];
  /** Inspection against solve time, for solves whose time is known (for a scatter). */
  points: InspectionPoint[];
  /**
   * How solve time tends to change with inspection: the least-squares slope
   * in ms of solve time per second of inspection, and the correlation (−1
   * to 1). null with fewer than 3 points or no spread.
   */
  slopeMsPerSecond: number | null;
  /** Where that line meets no inspection: solve time = interceptMs + slope × seconds of inspection. */
  interceptMs: number | null;
  correlation: number | null;
}

type InspectionSolve = Pick<Solve, "inspectionMs" | "timeMs" | "penalty" | "source">;

/** The inspection a solve used, if recorded. */
export const inspectionUsed = (solve: Pick<Solve, "inspectionMs">): number | null =>
  typeof solve.inspectionMs === "number" && Number.isFinite(solve.inspectionMs) && solve.inspectionMs >= 0 ? solve.inspectionMs : null;

function median(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The index of the bucket `ms` falls in (edges ascending, the first at 0). */
function bucketOf(edges: readonly number[], ms: number): number {
  let i = 0;
  while (i + 1 < edges.length && ms >= edges[i + 1]) i++;
  return i;
}

export function inspectionStats(solves: readonly InspectionSolve[], edges: readonly number[] = DEFAULT_INSPECTION_EDGES): InspectionStats {
  const used: number[] = [];
  const points: InspectionPoint[] = [];
  const buckets: (InspectionBucket & { total: number; timed: number })[] = edges.map((fromMs, i) => ({
    fromMs, toMs: edges[i + 1] ?? null, count: 0, meanTimeMs: null, plusTwo: 0, dnf: 0, total: 0, timed: 0,
  }));
  let over = 0;
  solves.forEach((solve, index) => {
    const inspectionMs = inspectionUsed(solve);
    if (inspectionMs === null) return;
    used.push(inspectionMs);
    if (inspectionMs > 15_000) over++;
    const bucket = buckets[bucketOf(edges, inspectionMs)];
    bucket.count++;
    if (solve.penalty === "+2") bucket.plusTwo++;
    if (solve.penalty === "dnf") bucket.dnf++;
    if (!rawTimeKnown(solve)) return;
    bucket.total += solve.timeMs;
    bucket.timed++;
    points.push({ index, inspectionMs, timeMs: solve.timeMs });
  });

  const sorted = used.toSorted((a, b) => a - b);
  const { slope, intercept, correlation } = fit(points);
  return {
    count: used.length,
    meanInspectionMs: used.length === 0 ? null : used.reduce((sum, ms) => sum + ms, 0) / used.length,
    medianInspectionMs: median(sorted),
    overShare: used.length === 0 ? null : over / used.length,
    buckets: buckets.map(({ total, timed, ...bucket }) => ({ ...bucket, meanTimeMs: timed === 0 ? null : total / timed })),
    points,
    slopeMsPerSecond: slope,
    interceptMs: intercept,
    correlation,
  };
}

/** Least-squares slope (ms of time per second of inspection) and Pearson correlation. */
function fit(points: readonly InspectionPoint[]): { slope: number | null; intercept: number | null; correlation: number | null } {
  const none = { slope: null, intercept: null, correlation: null };
  const n = points.length;
  if (n < 3) return none;
  const meanX = points.reduce((sum, p) => sum + p.inspectionMs, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.timeMs, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.inspectionMs - meanX;
    const dy = p.timeMs - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx === 0) return none;
  const perMs = sxy / sxx;
  return { slope: perMs * 1000, intercept: meanY - perMs * meanX, correlation: syy === 0 ? null : sxy / Math.sqrt(sxx * syy) };
}
