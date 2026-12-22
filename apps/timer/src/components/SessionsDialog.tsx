"use client";

import { memo, useState } from "react";
import { FaChartSimple, FaClockRotateLeft, FaPen, FaPlus, FaTrashCan } from "react-icons/fa6";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { uuidv7 } from "@bengottschalk/timer-core/id";
import { multiBlindStats } from "@bengottschalk/timer-core/multi";
import { createNamedSession, namedSessions, sessionSolves, type TimerSession } from "@bengottschalk/timer-core/sessions";
import { solveValue, type Solve } from "@bengottschalk/timer-core/solve";
import { averageLabel, sessionStats, type AverageSpec } from "@bengottschalk/timer-core/stats";
import type { Precision } from "@bengottschalk/timer-core/time";
import { confirmAction } from "@/lib/confirm";
import { removeSession, saveSession } from "@/lib/db";
import { formatMean, formatSolveWithPoints, formatValue } from "@/lib/format";
import Modal from "./Modal";
import { SessionSummaryDialog } from "./SessionSummary";

interface Props {
  open: boolean;
  onClose: () => void;
  main: TimerSession;
  sessions: TimerSession[];
  solves: Solve[];
  currentId: string;
  /** Whether a set is under way in the current session: it has to end before switching. */
  setUnderWay: boolean;
  onSelect: (sessionId: string) => void;
  precision: Precision;
  /** Opens the current session's set history. */
  onOpenHistory: () => void;
  onOpenSolve: (solve: Solve) => void;
}

/** The time now, for timestamps set from event handlers. */
const now = () => Date.now();

async function rename(session: TimerSession) {
  const next = prompt("Session name", session.name);
  if (next?.trim()) await saveSession({ ...session, name: next.trim().slice(0, 100) });
}

/** An event's sessions: Main, whose solves set overall PBs, and the ones kept apart from it, each with its own PBs. */
function SessionsDialog({ open, onClose, ...props }: Props) {
  // The list (and each session's stats, worked out from all the event's solves) is only made while the dialog is open.
  return (
    <Modal open={open} onClose={onClose} title={`${timerEvent(props.main.eventId).name} sessions`} wide>
      <SessionsList onClose={onClose} {...props} />
    </Modal>
  );
}

function SessionsList({ onClose, main, sessions, solves, currentId, setUnderWay, onSelect, precision, onOpenHistory, onOpenSolve }: Omit<Props, "open">) {
  const [summaryOf, setSummaryOf] = useState<TimerSession | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const event = timerEvent(main.eventId);
  const attempts = event.kind === "multi-blind";
  const plural = (n: number) => `${n.toLocaleString()} ${attempts ? "attempt" : "solve"}${n === 1 ? "" : "s"}`;

  const detail = (list: Solve[]) => {
    if (list.length === 0) return "No solves yet";
    // Multi-Blind has no averages: its best result by points instead.
    if (attempts) {
      const { bestIndex } = multiBlindStats(list);
      return `${plural(list.length)} · PB ${bestIndex === null ? "–" : formatSolveWithPoints(list[bestIndex], precision)}`;
    }
    const spec: AverageSpec = event.format === "mo3" ? { kind: "mean", size: 3 } : { kind: "average", size: 5 };
    const stats = sessionStats(list.map(solveValue), [spec]);
    return `${plural(list.length)} · PB single ${formatValue(event.id, stats.best, precision)} · PB ${averageLabel(spec)} ${formatMean(event.id, stats.averages[0].best, precision)}`;
  };

  const remove = async (session: TimerSession, list: Solve[]) => {
    const confirmed = await confirmAction({
      title: list.length === 0 ? `Delete “${session.name}”?` : `Delete “${session.name}” and its ${plural(list.length)}?`,
      message: "This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;
    await removeSession(session);
    if (currentId === session.id) onSelect(main.id);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const session = createNamedSession(main, { id: uuidv7(), name, now: now() });
    await saveSession(session);
    onSelect(session.id);
    onClose();
  };

  return (
    <div className="space-y-4">
      {setUnderWay && <p className="text-sm">End the set under way before switching sessions.</p>}
      <ul className="space-y-2">
        {[main, ...namedSessions(main, sessions)].map((session) => {
          const list = sessionSolves(session, sessions, solves);
          const current = currentId === session.id;
          return (
            <li key={session.id} className={`flex flex-wrap items-center gap-2 rounded-field border p-2 ${current ? "border-primary" : "border-base-300"}`}>
              <button type="button" className={`min-w-0 grow text-left ${setUnderWay && !current ? "opacity-60" : ""}`} disabled={setUnderWay && !current} onClick={() => { onSelect(session.id); onClose(); }} aria-current={current}>
                <span className="font-medium">{session.name}</span>
                <span className={`ml-2 text-xs ${session.id === main.id ? "text-success" : "text-muted"}`}>{session.id === main.id ? "Overall PBs" : "Own PBs"}</span>
                <span className="block text-xs text-muted">{detail(list)}</span>
              </button>
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSummaryOf(session)}><FaChartSimple aria-hidden /> Summary</button>
              {session.id !== main.id && (
                <>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => void rename(session)}><FaPen aria-hidden /> Rename</button>
                  <button type="button" className="btn btn-xs btn-ghost text-error" onClick={() => void remove(session, list)}><FaTrashCan aria-hidden /> Delete</button>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {creating ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => void create(e)}>
          <label className="min-w-48 grow">
            <span className="mb-1 block text-sm font-medium">Name</span>
            {/* Opened by the person's own click, so moving focus here is what they expect. */}
            {/* oxlint-disable-next-line jsx-a11y/no-autofocus */}
            <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="Slow solving" maxLength={100} autoFocus />
          </label>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>Create and switch to it</button>
          <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>Cancel</button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-sm" disabled={setUnderWay} onClick={() => setCreating(true)}><FaPlus aria-hidden /> New session</button>
          <button type="button" className="btn btn-sm" onClick={onOpenHistory}><FaClockRotateLeft aria-hidden /> Set history</button>
        </div>
      )}
      <p className="text-sm text-muted">Only solves in Main set your overall PBs. Other sessions keep their own, for things like slow solving or another method.</p>

      {summaryOf && (
        <SessionSummaryDialog
          open
          onClose={() => setSummaryOf(null)}
          name={summaryOf.name}
          eventId={main.eventId}
          solves={sessionSolves(summaryOf, sessions, solves)}
          precision={precision}
          onOpenSolve={onOpenSolve}
        />
      )}
    </div>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(SessionsDialog);
