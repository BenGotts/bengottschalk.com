"use client";

import { memo } from "react";
import type { CaseSet, CaseStats, TrainerMode } from "@bengottschalk/timer-core/caseTrainer";
import { formatTime, type Precision } from "@bengottschalk/timer-core/time";

const time = (ms: number | null, precision: Precision) => (ms === null ? "–" : formatTime(ms, precision));

/** A trend as "−12%" (faster lately, good) or "+8%" (slower), or nothing until there's enough to say. */
function Trend({ trend }: { trend: number | null }) {
  if (trend === null) return <span className="text-muted">–</span>;
  const percent = Math.round(trend * 100);
  if (percent === 0) return <span className="text-muted">0%</span>;
  return <span className={percent < 0 ? "text-success" : "text-error"}>{percent < 0 ? "−" : "+"}{Math.abs(percent)}%</span>;
}

/** Per-case stats for the practised cases, slowest (by recent attempts) first. */
function CaseStatsTable({ set, stats, precision, mode, onReset }: { set: CaseSet; stats: readonly CaseStats[]; precision: Precision; mode: TrainerMode; onReset: () => void }) {
  const names = new Map(set.cases.map((c) => [c.id, c.name]));
  const tried = stats.filter((s) => s.count > 0);
  return (
    <section aria-label="Case stats">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{mode === "solve" ? "Case times" : "Recognition times"} <span className="text-sm font-normal text-muted">slowest first</span></h2>
        {tried.length > 0 && <button type="button" className="btn btn-ghost btn-xs" onClick={onReset}>Reset</button>}
      </div>
      <p className="mb-2 text-xs text-muted">
        Recent is the mean of the last 12 with misses counted at twice the case’s mean; trend compares the newer half of those with the older half.
        Case trainer times never count in your session averages.
      </p>
      <div className="overflow-x-auto">
        <table className="table table-xs table-zebra">
          <thead>
            <tr>
              <th>Case</th>
              <th className="text-right">Recent</th>
              <th className="text-right">Mean</th>
              <th className="text-right">Best</th>
              <th className="text-right">Count</th>
              <th className="text-right">Trend</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {stats.map((s) => (
              <tr key={s.caseId}>
                <td className="font-medium">{names.get(s.caseId)}</td>
                <td className="text-right">{time(s.recent, precision)}</td>
                <td className="text-right">{time(s.mean, precision)}</td>
                <td className="text-right">{time(s.best, precision)}</td>
                <td className="text-right">
                  {s.count}
                  {s.failures > 0 && <span className="text-error" title={`${s.failures} missed`}> ({s.failures}✗)</span>}
                </td>
                <td className="text-right"><Trend trend={s.trend} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default memo(CaseStatsTable);
