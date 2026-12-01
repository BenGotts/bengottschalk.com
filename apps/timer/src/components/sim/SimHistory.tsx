"use client";

// Past simulated rounds for an event, and how they compare with practice:
// week by week, the mean of the rounds' averages beside the mean of the
// practice averages of the same kind done that week.

import { memo, useMemo, useState } from "react";
import { averageKind, compareWithPractice, defaultFormat, roundResult, roundTitle, simRounds, weekOf } from "@bengottschalk/timer-core/competitionSim";
import { timerEvent } from "@bengottschalk/timer-core/events";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import { formatDay, formatMean } from "@/lib/format";
import { formatAttempt } from "@/lib/sim";
import RoundResultCard from "./RoundResultCard";

interface Props {
  eventId: string;
  /** Every solve of the event (simulated rounds are picked out of them). */
  solves: readonly Solve[];
  /** Practice: the event's Main solves done here, without simulated or competition attempts, in solve order. */
  practice: readonly Solve[];
  precision: Precision;
}

const SHOWN = 12;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function SimHistory({ eventId, solves, practice, precision }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rounds = useMemo(() => simRounds(solves), [solves]);
  const kind = averageKind({ eventId, format: defaultFormat(eventId) });
  const weeks = useMemo(() => (kind ? compareWithPractice(rounds, practice, weekOf, kind) : []), [rounds, practice, kind]);
  const label = kind === "mean" ? "mo3" : "ao5";
  const compared = weeks.filter((w) => w.simMean !== null && w.practiceMean !== null);
  const overall = compared.length > 0
    ? compared.reduce((sum, w) => sum + (w.simMean! - w.practiceMean!), 0) / compared.length
    : null;
  const diffText = (diff: number) => `${diff >= 0 ? "+" : "−"}${formatMean(eventId, Math.abs(diff), precision)}`;

  if (rounds.length === 0) {
    return <p className="text-sm text-muted">No simulated rounds of {timerEvent(eventId).name} yet. Your rounds and how they compare with practice will show here.</p>;
  }

  const newestFirst = rounds.toReversed();
  const shown = all ? newestFirst : newestFirst.slice(0, SHOWN);

  return (
    <div className="space-y-6">
      {kind && weeks.length > 0 && (
        <section className="space-y-2" aria-labelledby="sim-vs-practice">
          <h3 id="sim-vs-practice" className="font-semibold">Rounds against practice</h3>
          {overall !== null && (
            <p className="text-sm">
              Over {compared.length === 1 ? "1 week" : `${compared.length} weeks`} with both, your round {kind === "mean" ? "means" : "averages"} were{" "}
              <span className={`timer-digits font-medium ${overall > 0 ? "text-warning" : "text-success"}`}>{diffText(overall)}</span>{" "}
              against your practice {label} that week, on average.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Week of</th>
                  <th className="text-right">Rounds</th>
                  <th className="text-right">Round {kind === "mean" ? "mean" : "average"}</th>
                  <th className="text-right">Practice {label}</th>
                  <th className="text-right">Difference</th>
                </tr>
              </thead>
              <tbody>
                {weeks.toReversed().map((week) => (
                  <tr key={week.period}>
                    <td>{formatDay(week.period)}</td>
                    <td className="timer-digits text-right">{week.rounds}{week.simDnfs > 0 && <span className="text-muted"> ({week.simDnfs} DNF)</span>}</td>
                    <td className="timer-digits text-right">{formatMean(eventId, week.simMean, precision)}</td>
                    <td className="timer-digits text-right">{formatMean(eventId, week.practiceMean, precision)}</td>
                    <td className="timer-digits text-right">{week.simMean !== null && week.practiceMean !== null ? diffText(week.simMean - week.practiceMean) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">Practice is your Main session, without competition attempts or simulated rounds. DNF {kind === "mean" ? "means" : "averages"} are left out of both.</p>
        </section>
      )}

      <section className="space-y-2" aria-labelledby="sim-rounds">
        <h3 id="sim-rounds" className="font-semibold">Rounds <span className="font-normal text-muted">({rounds.length})</span></h3>
        <ul className="divide-y divide-base-300 rounded-box border border-base-300">
          {shown.map((round) => {
            const result = roundResult(round.config, round.solves);
            const outcome = result.ended === "cutoff" ? "Cutoff missed" : result.ended === "time-limit" ? "Time limit" : result.ended === null ? "Unfinished" : null;
            // Ranked as at a competition: by the average for ao5 and mo3 rounds, by the best single for best-of rounds.
            const ranksByAverage = round.config.format === "a" || round.config.format === "m";
            const headline = ranksByAverage && result.average !== null ? formatMean(eventId, result.average, precision) : result.bestIndex === null ? "DNF" : formatAttempt(round.solves[result.bestIndex], precision);
            return (
              <li key={round.roundId}>
                <button type="button" className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left hover:bg-base-200" aria-expanded={open === round.roundId} onClick={() => setOpen(open === round.roundId ? null : round.roundId)}>
                  <span className="w-28 shrink-0 text-sm text-muted">{dateFormat.format(round.startedAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{roundTitle(round.config)}</span>
                  {outcome && <span className="badge badge-sm badge-warning badge-soft">{outcome}</span>}
                  <span className="timer-digits w-20 text-right font-medium">{headline}</span>
                </button>
                {open === round.roundId && (
                  <div className="px-3 pb-3">
                    <RoundResultCard config={round.config} attempts={round.solves} precision={precision} withdrawn={result.ended === null} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!all && rounds.length > SHOWN && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(true)}>Show all {rounds.length}</button>}
      </section>
    </div>
  );
}

export default memo(SimHistory);
