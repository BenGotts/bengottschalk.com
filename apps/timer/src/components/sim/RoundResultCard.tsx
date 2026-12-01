"use client";

// A simulated round's result, laid out like a competition's: every attempt
// (the ones dropped from the average in brackets), the average or mean, the
// best single, and how the cutoff and time limit went.

import { memo } from "react";
import { FaTrophy } from "react-icons/fa6";
import { roundResult, roundTitle, type AttemptInput, type SimRoundConfig } from "@bengottschalk/timer-core/competitionSim";
import type { Precision } from "@bengottschalk/timer-core/time";
import { formatMean } from "@/lib/format";
import { cutoffText, formatAttempt, timeLimitText } from "@/lib/sim";

interface Props {
  config: SimRoundConfig;
  attempts: readonly AttemptInput[];
  precision: Precision;
  /** The round was left before its end. */
  withdrawn?: boolean;
  /** When the round was done, shown under its title. */
  date?: string;
}

function RoundResultCard({ config, attempts, precision, withdrawn = false, date }: Props) {
  const result = roundResult(config, attempts);
  const best = result.bestIndex === null ? "DNF" : formatAttempt(attempts[result.bestIndex], precision);
  const averageLabel = result.averageKind === "mean" ? "Mean" : "Average";
  const cutoff = cutoffText(config);
  const limit = timeLimitText(config);
  const dnfs = attempts.filter((a) => a.penalty === "dnf").length;

  return (
    <section className="card border border-base-300 bg-base-200" aria-label="Round result">
      <div className="card-body gap-4 p-4 sm:p-5">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="flex items-center gap-2 font-semibold"><FaTrophy className="text-ink-gold" aria-hidden /> {roundTitle(config)}</h3>
          {date && <span className="text-sm text-muted">{date}</span>}
        </header>

        <ol className="grid gap-2 text-center" style={{ gridTemplateColumns: `repeat(${result.attempts.length}, minmax(0, 1fr))` }}>
          {result.attempts.map((entry, i) => {
            const text = entry.attempt ? formatAttempt(entry.attempt, precision) : entry.missing === "dns" ? "DNS" : "–";
            return (
              // Attempts never reorder: their index is their number.
              // oxlint-disable-next-line react/no-array-index-key
              <li key={i} className={`rounded-field bg-base-100 px-1 py-2 ${i === result.bestIndex ? "ring-1 ring-accent" : ""}`}>
                <span className="block text-xs text-muted">{i + 1}</span>
                <span className={`timer-digits text-sm sm:text-base ${entry.attempt ? "" : "text-muted"}`}>{entry.dropped ? `(${text})` : text}</span>
              </li>
            );
          })}
        </ol>

        <dl className="grid grid-cols-2 gap-3">
          {result.averageKind && (
            <div>
              <dt className="text-xs text-muted">{averageLabel}</dt>
              <dd className="timer-digits text-2xl font-medium">{formatMean(config.eventId, result.average, precision)}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-muted">Best</dt>
            <dd className="timer-digits text-2xl font-medium">{best}</dd>
          </div>
        </dl>

        <ul className="space-y-1 text-sm">
          {cutoff && (
            <li className={result.cutoffMade === false ? "text-warning" : ""}>
              Cutoff ({cutoff}): {result.cutoffMade === true ? "made" : result.cutoffMade === false ? "missed, so the round ended there" : "not reached"}
            </li>
          )}
          {limit && <li className={result.ended === "time-limit" ? "text-warning" : ""}>Time limit ({limit}){result.ended === "time-limit" ? ": used up, the rest DNS" : ""}</li>}
          {dnfs > 0 && <li className="text-muted">{dnfs === 1 ? "1 DNF" : `${dnfs} DNFs`}</li>}
          {withdrawn && result.ended === null && <li className="text-warning">Withdrawn after {attempts.length} of {result.attempts.length} attempts</li>}
        </ul>
      </div>
    </section>
  );
}

export default memo(RoundResultCard);
