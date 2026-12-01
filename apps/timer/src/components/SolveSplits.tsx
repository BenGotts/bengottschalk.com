"use client";

// A split solve's steps in its details: each step's time, its share of the
// solve as a bar, and when it ended.

import { solveSplits, stepTimes } from "@bengottschalk/timer-core/splits";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { formatTime, type Precision } from "@bengottschalk/timer-core/time";

export default function SolveSplits({ solve, precision }: { solve: Solve; precision: Precision }) {
  const steps = stepTimes(solve);
  const ended = solveSplits(solve)?.atMs ?? [];
  if (!steps || solve.timeMs <= 0) return null;
  return (
    <div>
      <div className="mb-1 text-xs text-muted">Splits</div>
      <table className="w-full text-sm">
        <tbody className="timer-digits">
          {steps.map(({ step, ms }, i) => {
            const share = ms / solve.timeMs;
            return (
              // Index keys are fine: a solve's steps never reorder (and names can repeat).
              // oxlint-disable-next-line react/no-array-index-key
              <tr key={i}>
                <th scope="row" className="w-24 py-0.5 pr-2 text-left font-sans font-normal text-muted">{step}</th>
                <td className="w-20 text-right">{formatTime(ms, precision)}</td>
                <td className="pl-3" aria-label={`${Math.round(share * 100)}% of the solve`}>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 grow rounded-full bg-base-300" aria-hidden>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(share * 100)}%` }} />
                    </div>
                    <span className="w-9 text-right text-xs text-muted">{Math.round(share * 100)}%</span>
                  </div>
                </td>
                <td className="w-16 text-right text-xs text-muted" title="When the step ended">{i < ended.length ? formatTime(ended[i], precision) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
