"use client";

import { memo } from "react";
import { timerEvent } from "@bengottschalk/timer-core/events";
import type { TimerSession } from "@bengottschalk/timer-core/sessions";
import type { SetRecord } from "@bengottschalk/timer-core/sets";
import type { Precision } from "@bengottschalk/timer-core/time";
import { setResult } from "./SetDialogs";

/** The set under way, above the scramble: how far along it is, its average so far, and End. */
function SetBar({ set, record, precision, onEnd }: { set: TimerSession; record: SetRecord | null; precision: Precision; onEnd: () => void }) {
  const done = record?.solves.length ?? 0;
  const { format } = timerEvent(set.eventId);
  const word = format === "best" ? "attempt" : "solve";
  return (
    <section className="focus-fade relative shrink-0 border-b border-base-300 bg-base-200 px-3 py-1 lg:py-2" aria-label="Set under way" data-timer-ignore>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 truncate"><strong className="font-medium">{set.name}</strong> <span className="timer-digits text-sm text-muted">{set.goal === null ? `${done} ${word}${done === 1 ? "" : "s"}` : `${done} of ${set.goal}`}</span></p>
        {record && <p className="shrink-0 text-sm text-muted">{format === "best" ? "best" : "so far"} <span className="timer-digits font-medium text-base-content">{setResult(record, precision)}</span></p>}
        <button type="button" className="btn btn-sm shrink-0" onClick={(e) => { e.currentTarget.blur(); onEnd(); }}>{done === 0 ? "Cancel" : "End"}</button>
      </div>
      {/* Along the bottom edge, so it takes no height: phones have none to spare. */}
      {set.goal !== null && <progress className="progress progress-primary absolute inset-x-0 bottom-0 block h-1 w-full rounded-none" value={Math.min(done, set.goal)} max={set.goal} aria-label="Set progress" />}
    </section>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(SetBar);
