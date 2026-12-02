"use client";

import { memo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { FaTrophy } from "react-icons/fa6";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { pbSessionIds, personalBests, type EventBests, type PersonalBest } from "@bengottschalk/timer-core/pbs";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import { eventIconClass } from "@bengottschalk/wca/events";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatMean, formatMultiResult, formatSolve, multiPointsText } from "@/lib/format";
import AverageDialog, { type AverageView } from "./AverageDialog";
import Modal from "./Modal";

interface Props {
  open: boolean;
  onClose: () => void;
  precision: Precision;
  /** Opens one solve (of any event). */
  onOpenSolve: (solve: Solve) => void;
}

/**
 * Every event's personal bests: the best single and averages from each
 * event's Main session (with its merged temporary sessions), when each was
 * set, and what it's made of. Temporary sessions that weren't merged never
 * count (see timer-core's pbs.ts).
 */
function PersonalBestsDialog({ open, onClose, precision, onOpenSolve }: Props) {
  // Read and worked out only while the dialog is open.
  return (
    <Modal open={open} onClose={onClose} title="Personal bests" wide>
      <PersonalBestsList precision={precision} onOpenSolve={onOpenSolve} />
    </Modal>
  );
}

function PersonalBestsList({ precision, onOpenSolve }: Omit<Props, "open" | "onClose">) {
  // Only the solves that can count are read (each Main and its merged branches), and read again when they change.
  const bests = useLiveQuery(async () => {
    const sessions = await db.sessions.toArray();
    const solves = await db.solves.where("sessionId").anyOf(pbSessionIds(sessions)).toArray();
    return personalBests(sessions, solves);
  }, []);
  // An average opened from here is of its own event's Main solves, which may not be the event on screen.
  const [average, setAverage] = useState<{ eventId: string; solves: Solve[]; view: AverageView } | null>(null);

  if (!bests) return <p className="py-6 text-center text-sm text-muted"><span className="loading loading-spinner loading-sm" /></p>;
  if (bests.length === 0) return <p className="py-6 text-center text-sm text-muted">No solves in Main yet. Your bests show up here once you time some.</p>;
  return (
    <>
      <div className="space-y-3">
        {bests.map((event) => (
          <EventCard
            key={event.eventId}
            bests={event}
            precision={precision}
            onOpenSolve={onOpenSolve}
            onOpenAverage={(view) => setAverage({ eventId: event.eventId, solves: event.solves, view })}
          />
        ))}
      </div>
      <AverageDialog
        view={average?.view ?? null}
        onClose={() => setAverage(null)}
        eventId={average?.eventId ?? "333"}
        solves={average?.solves ?? []}
        precision={precision}
        onOpenSolve={onOpenSolve}
      />
    </>
  );
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

/** When a best was set (the date of its last solve), and where, for a competition attempt. */
function SetOn({ best }: { best: PersonalBest }) {
  const { solve } = best;
  return (
    <span className="text-xs text-muted" title={formatDateTime(solve.startedAt)}>
      {formatDate(solve.startedAt)}
      {solve.competition && (
        <span className="ml-2 inline-flex items-center gap-1 text-ink-gold">
          <FaTrophy aria-label="Competition attempt" /> <span className="hidden sm:inline">{solve.competition.competitionName}</span>
        </span>
      )}
    </span>
  );
}

function EventCard({ bests, precision, onOpenSolve, onOpenAverage }: {
  bests: EventBests;
  precision: Precision;
  onOpenSolve: (solve: Solve) => void;
  onOpenAverage: (view: AverageView) => void;
}) {
  const event = timerEvent(bests.eventId);
  const { single } = bests;
  const multi = event.kind === "multi-blind";
  // Averages need that many solves; the rest would only be dashes.
  const averages = bests.averages.filter((a) => bests.solves.length >= a.spec.size);
  return (
    <section className="rounded-box bg-base-200 p-3 text-sm" aria-label={`${event.name} personal bests`}>
      <h3 className="mb-2 flex items-center gap-2">
        <span className={`${eventIconClass(event.id)} text-lg`} aria-hidden />
        <span className="font-medium">{event.name}</span>
        <span className="ml-auto text-xs text-muted">{plural(bests.solves.length, multi ? "attempt" : "solve")}</span>
      </h3>
      <table className="w-full">
        <tbody>
          <tr>
            <th scope="row" className="w-16 py-0.5 text-left font-normal text-muted">{multi ? "best" : "single"}</th>
            <td className="timer-digits">
              {single ? (
                <button type="button" className={`link-hover text-left ${single.solve.competition ? "text-ink-gold" : ""}`} onClick={() => onOpenSolve(single.solve)}>
                  {multi ? <>{formatMultiResult(single.solve, precision)} <span className="text-muted">· {multiPointsText(single.solve)}</span></> : formatSolve(single.solve, precision)}
                </button>
              ) : <span className="text-muted">–</span>}
            </td>
            <td className="text-right">{single && <SetOn best={single} />}</td>
          </tr>
          {averages.map(({ spec, label, best }) => (
            <tr key={label}>
              <th scope="row" className="py-0.5 text-left font-normal text-muted">{label}</th>
              <td className="timer-digits">
                {best ? (
                  <button type="button" className="link-hover" onClick={() => onOpenAverage({ spec, end: best.end })}>{formatMean(event.id, best.value, precision)}</button>
                ) : <span className="text-muted">–</span>}
              </td>
              <td className="text-right">{best && <SetOn best={best} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(PersonalBestsDialog);
