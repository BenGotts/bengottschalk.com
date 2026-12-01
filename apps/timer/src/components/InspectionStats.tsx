"use client";

// How much inspection solves used, and how the solve that followed went:
// shown under the stats for events with inspection, once some solves have it
// recorded (solves timed with inspection on). The numbers come from
// timer-core's inspection.ts.

import { memo, useMemo } from "react";
import { inspectionStats, type InspectionBucket, type InspectionPoint } from "@bengottschalk/timer-core/inspection";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { formatTime, type Precision } from "@bengottschalk/timer-core/time";

interface Props {
  solves: Solve[];
  precision: Precision;
  /** Opens one solve by its index in `solves`. */
  onOpenSolve: (index: number) => void;
}

/** Seconds with one decimal, like "8.4 s". */
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** A solve's inspection, marked when it went over 15 seconds. */
export function InspectionUsed({ ms, precision }: { ms: number; precision: Precision }) {
  return (
    <span>
      <span className="timer-digits">{formatTime(ms, precision)}</span>
      {ms > 17_000 ? <span className="text-muted"> (over 17 s: DNF)</span> : ms > 15_000 ? <span className="text-muted"> (over 15 s: +2)</span> : null}
    </span>
  );
}

function bucketLabel({ fromMs, toMs }: InspectionBucket): string {
  if (toMs === null) return `${fromMs / 1000}+ s`;
  if (fromMs === 0) return `< ${toMs / 1000} s`;
  return `${fromMs / 1000}–${toMs / 1000} s`;
}

/** "+0.24" or "−0.31": a bucket's mean against the overall mean, in seconds. */
function difference(ms: number): string {
  const text = (Math.abs(ms) / 1000).toFixed(2);
  return ms >= 0 ? `+${text}` : `−${text}`;
}

function InspectionStats({ solves, precision, onOpenSolve }: Props) {
  const stats = useMemo(() => inspectionStats(solves), [solves]);
  if (stats.count === 0 || stats.meanInspectionMs === null) return null;
  const timed = stats.points;
  const meanTime = timed.length === 0 ? null : timed.reduce((sum, p) => sum + p.timeMs, 0) / timed.length;
  const shown = stats.buckets.filter((b) => b.count > 0);

  return (
    <section className="mt-3 border-t border-base-300 pt-3" aria-label="Inspection">
      <div className="mb-2 flex flex-wrap justify-between gap-x-3 text-muted">
        <span>inspection · {stats.count} {stats.count === 1 ? "solve" : "solves"}</span>
        <span>
          mean <span className="timer-digits text-base-content">{seconds(stats.meanInspectionMs)}</span>
          {stats.medianInspectionMs !== null && <> · median <span className="timer-digits text-base-content">{seconds(stats.medianInspectionMs)}</span></>}
        </span>
      </div>
      {stats.overShare !== null && stats.overShare > 0 && (
        <p className="mb-2 text-xs text-muted">Over 15 seconds on {(stats.overShare * 100).toFixed(1)}% of solves.</p>
      )}
      {meanTime !== null && shown.length > 1 && (
        <table className="w-full">
          <caption className="mb-1 text-left text-xs text-muted">Solve time (without penalties) by inspection used</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="font-normal" scope="col">inspection</th>
              <th className="font-normal" scope="col">solves</th>
              <th className="font-normal" scope="col">mean</th>
              <th className="font-normal" scope="col"><span className="sr-only">Against the overall mean</span></th>
            </tr>
          </thead>
          <tbody className="timer-digits">
            {shown.map((bucket) => (
              <tr key={bucket.fromMs}>
                <th scope="row" className="py-0.5 text-left font-normal text-muted">{bucketLabel(bucket)}</th>
                <td>{bucket.count}</td>
                <td>{bucket.meanTimeMs === null ? "–" : formatTime(Math.round(bucket.meanTimeMs), precision)}</td>
                <td className="text-xs text-muted">{bucket.meanTimeMs === null ? "" : difference(bucket.meanTimeMs - meanTime)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {timed.length >= 3 && <Scatter points={timed} slopeMsPerSecond={stats.slopeMsPerSecond} interceptMs={stats.interceptMs} onOpenSolve={onOpenSolve} precision={precision} />}
      {stats.slopeMsPerSecond !== null && stats.correlation !== null && (
        <p className="mt-1 text-xs text-muted">
          Each extra second of inspection: {Math.abs(stats.slopeMsPerSecond) < 5 ? "no change" : `${(Math.abs(stats.slopeMsPerSecond) / 1000).toFixed(2)} s ${stats.slopeMsPerSecond > 0 ? "slower" : "faster"}`} on average
          {" "}(correlation {stats.correlation.toFixed(2)}{Math.abs(stats.correlation) < 0.1 ? ", hardly any" : Math.abs(stats.correlation) < 0.3 ? ", weak" : ""}).
        </p>
      )}
    </section>
  );
}

const WIDTH = 300;
const HEIGHT = 140;
const PAD = { left: 30, right: 6, top: 6, bottom: 18 };
const MAX_POINTS = 1000;

/** Inspection used (across) against solve time (up) for the latest solves, with the trend and the 15-second line. */

function Scatter({ points, slopeMsPerSecond, interceptMs, precision, onOpenSolve }: {
  points: InspectionPoint[]; slopeMsPerSecond: number | null; interceptMs: number | null; precision: Precision; onOpenSolve: (index: number) => void;
}) {
  const recent = points.slice(-MAX_POINTS);
  // Times between the 2nd and 98th percentile set the scale, so one slow solve doesn't squash the rest.
  const times = recent.map((p) => p.timeMs).toSorted((a, b) => a - b);
  const low = times[Math.floor(times.length * 0.02)];
  const high = times[Math.min(times.length - 1, Math.ceil(times.length * 0.98) - 1)];
  const yMin = Math.floor(low / 1000) * 1000;
  const yMax = Math.max(yMin + 1000, Math.ceil(high / 1000) * 1000);
  const xMax = Math.max(17_000, ...recent.map((p) => p.inspectionMs));
  const x = (ms: number) => PAD.left + (Math.min(ms, xMax) / xMax) * (WIDTH - PAD.left - PAD.right);
  const y = (ms: number) => PAD.top + (1 - (Math.min(Math.max(ms, yMin), yMax) - yMin) / (yMax - yMin)) * (HEIGHT - PAD.top - PAD.bottom);
  // The trend over all the solves (see inspectionStats).
  const fit = slopeMsPerSecond === null || interceptMs === null ? null : (ms: number) => interceptMs + (slopeMsPerSecond * ms) / 1000;
  const xTicks = [0, 5000, 10_000, 15_000].filter((t) => t <= xMax);

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="mt-2 w-full" aria-labelledby="inspection-scatter-title">
      <title id="inspection-scatter-title">Inspection used against solve time</title>
      {xTicks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className={t === 15_000 ? "stroke-warning" : "stroke-base-300"} strokeDasharray={t === 15_000 ? "3 3" : undefined} />
          <text x={x(t)} y={HEIGHT - 5} textAnchor="middle" className="fill-current text-[9px] text-muted">{t / 1000}s</text>
        </g>
      ))}
      {[yMin, yMax].map((t) => (
        <text key={t} x={PAD.left - 4} y={y(t) + 3} textAnchor="end" className="fill-current text-[9px] text-muted">{formatTime(t, "hundredths").replace(/\.00$/, "")}</text>
      ))}
      <g className="fill-primary">
        {recent.map((p) => (
          <circle key={p.index} cx={x(p.inspectionMs)} cy={y(p.timeMs)} r={2.5} fillOpacity={0.45} className="cursor-pointer" onClick={() => onOpenSolve(p.index)}>
            <title>{`${seconds(p.inspectionMs)} inspection → ${formatTime(p.timeMs, precision)}`}</title>
          </circle>
        ))}
      </g>
      {fit && <line x1={x(0)} x2={x(xMax)} y1={y(fit(0))} y2={y(fit(xMax))} className="stroke-base-content" strokeWidth={1.5} strokeOpacity={0.7} />}
    </svg>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(InspectionStats);
