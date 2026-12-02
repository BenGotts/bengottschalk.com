"use client";

import { memo, useMemo, useState } from "react";
import { FaChartSimple, FaCodeMerge, FaPlus, FaTrashCan } from "react-icons/fa6";
import {
  branchesOf, bySolveOrder, createNamedSession, deletingKeepsSolves, discardBranch, isMainSession, mergeBranch, namedSessionsOf, sessionSolves,
  type TimerSession,
} from "@bengottschalk/timer-core/sessions";
import { sessionStats } from "@bengottschalk/timer-core/stats";
import { solveValue, type Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { uuidv7 } from "@bengottschalk/timer-core/id";
import { confirmAction } from "@/lib/confirm";
import { removeBranch, saveSession } from "@/lib/db";
import { multiBlindStats } from "@bengottschalk/timer-core/multi";
import { formatMean, formatSolveWithPoints } from "@/lib/format";
import Modal from "./Modal";
import { SessionSummaryDialog } from "./SessionSummary";

interface Props {
  open: boolean;
  onClose: () => void;
  main: TimerSession;
  sessions: TimerSession[];
  solves: Solve[];
  currentId: string;
  onSelect: (sessionId: string) => void;
  precision: Precision;
  /** Opens the dialog that starts a temporary session. */
  onStartTemporary: () => void;
  onOpenSolve: (solve: Solve) => void;
}

/** The time now, for timestamps set from event handlers. */
const now = () => Date.now();

async function rename(session: TimerSession) {
  const next = prompt("Session name", session.name);
  if (next && next.trim()) await saveSession({ ...session, name: next.trim() });
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

const STATUS_LABEL = { active: "Active", merged: "Merged", discarded: "Discarded" } as const;

function SessionsDialog({ open, onClose, ...props }: Props) {
  // The list (and each session's stats, worked out from all the event's solves) is only made while the dialog is open.
  return (
    <Modal open={open} onClose={onClose} title={`${timerEvent(props.main.eventId).name} sessions`} wide>
      <SessionsList onClose={onClose} {...props} />
    </Modal>
  );
}

function SessionsList({ onClose, main, sessions, solves, currentId, onSelect, precision, onStartTemporary, onOpenSolve }: Omit<Props, "open">) {
  const [summaryOf, setSummaryOf] = useState<TimerSession | null>(null);
  const [newName, setNewName] = useState("");
  const event = timerEvent(main.eventId);
  const averageLabel = event.format === "mo3" ? "mo3" : "ao5";

  // Each branch's own solves, sorted once: an event can have dozens of named sessions (imported from another timer).
  const ownSolves = useMemo(() => {
    const bySession = new Map<string, Solve[]>();
    for (const solve of solves) {
      if (solve.deletedAt !== null) continue;
      const list = bySession.get(solve.sessionId);
      if (list) list.push(solve);
      else bySession.set(solve.sessionId, [solve]);
    }
    for (const list of bySession.values()) list.sort(bySolveOrder);
    return bySession;
  }, [solves]);
  const solvesOf = (session: TimerSession) => (isMainSession(session) ? sessionSolves(session, sessions, solves) : ownSolves.get(session.id) ?? []);
  const ownCount = (branch: TimerSession) => ownSolves.get(branch.id)?.length ?? 0;

  const summary = (session: TimerSession) => {
    const list = solvesOf(session);
    // Multi-Blind has no averages: its best result by points instead.
    if (event.format === "best") {
      const { bestIndex } = multiBlindStats(list);
      const best = bestIndex === null ? "–" : formatSolveWithPoints(list[bestIndex], precision);
      return (extra: string) => `${plural(list.length, "attempt")}${extra} · best ${best}`;
    }
    const stats = sessionStats(list.map(solveValue));
    const average = stats.averages.find((a) => a.label === averageLabel);
    return (extra: string) => `${plural(list.length, "solve")}${extra} · mean ${formatMean(event.id, stats.mean, precision)} · best ${averageLabel} ${formatMean(event.id, average?.best ?? null, precision)}`;
  };

  const merge = async (branch: TimerSession) => {
    const confirmed = await confirmAction({
      title: `Merge “${branch.name}” into Main?`,
      message: `Its ${plural(ownCount(branch), "solve")} join Main in the order you did them, and the session is kept as a read-only record.`,
      confirmLabel: "Merge",
    });
    if (!confirmed) return;
    await saveSession(mergeBranch(branch, now()));
    if (currentId === branch.id) onSelect(main.id);
  };

  const discard = async (branch: TimerSession) => {
    const confirmed = await confirmAction({
      title: `Discard “${branch.name}”?`,
      message: `Its ${plural(ownCount(branch), "solve")} stay out of Main, but the session is kept so you can still look at it. To get rid of it and its solves, use Delete.`,
      confirmLabel: "Discard",
    });
    if (!confirmed) return;
    await saveSession(discardBranch(branch, now()));
    if (currentId === branch.id) onSelect(main.id);
  };

  const remove = async (branch: TimerSession) => {
    const own = ownCount(branch);
    const keeps = deletingKeepsSolves(branch);
    const confirmed = await confirmAction({
      title: keeps ? `Delete “${branch.name}”?` : `Delete “${branch.name}” and its ${plural(own, "solve")}?`,
      message: keeps ? `Its ${plural(own, "solve")} stay in Main; only the session goes away.` : "This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;
    await removeBranch(branch);
    if (currentId === branch.id) onSelect(main.id);
  };

  const startNamed = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const session = createNamedSession(main, { id: uuidv7(), name, now: now() });
    await saveSession(session);
    setNewName("");
    onSelect(session.id);
    onClose();
  };

  const branches = branchesOf(main, sessions);
  const named = namedSessionsOf(main, sessions);

  const deleteButton = (branch: TimerSession) => (
    <button
      type="button"
      className="btn btn-xs btn-ghost text-error"
      title={deletingKeepsSolves(branch) ? "Remove the session; its solves stay in Main" : "Remove the session and its solves"}
      onClick={() => void remove(branch)}
    >
      <FaTrashCan aria-hidden /> Delete
    </button>
  );

  return (
    <>
      <ul className="space-y-2">
        <li>
          <SessionRow
            title="Main"
            detail={summary(main)("")}
            current={currentId === main.id}
            onSelect={() => { onSelect(main.id); onClose(); }}
          >
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSummaryOf(main)}><FaChartSimple aria-hidden /> Summary</button>
          </SessionRow>
        </li>
        {branches.map((branch) => {
          const progress = branch.goal ? ` · ${ownCount(branch)}/${branch.goal}` : "";
          return (
            <li key={branch.id} className="pl-4">
              <SessionRow
                title={branch.name}
                badge={STATUS_LABEL[branch.status]}
                detail={summary(branch)(progress)}
                current={currentId === branch.id}
                onSelect={() => { onSelect(branch.id); onClose(); }}
              >
                <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSummaryOf(branch)}><FaChartSimple aria-hidden /> Summary</button>
                {branch.status === "active" && (
                  <>
                    <button type="button" className="btn btn-xs btn-primary" onClick={() => void merge(branch)}><FaCodeMerge aria-hidden /> Merge</button>
                    <button type="button" className="btn btn-xs" onClick={() => void rename(branch)}>Rename</button>
                    <button type="button" className="btn btn-xs btn-ghost" title="Keep the session as a record, with its solves left out of Main" onClick={() => void discard(branch)}>Discard</button>
                  </>
                )}
                {deleteButton(branch)}
              </SessionRow>
            </li>
          );
        })}
      </ul>

      {branches.length === 0 && (
        <p className="mt-3 text-sm text-muted">No temporary sessions yet.</p>
      )}

      {named.length > 0 && (
        <section className="mt-6" aria-labelledby="named-sessions">
          <h3 id="named-sessions" className="mb-2 text-sm font-medium text-muted">Named sessions</h3>
          <ul className="space-y-2">
            {named.map((session) => (
              <li key={session.id}>
                <SessionRow
                  title={session.name}
                  detail={summary(session)("")}
                  current={currentId === session.id}
                  onSelect={() => { onSelect(session.id); onClose(); }}
                >
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSummaryOf(session)}><FaChartSimple aria-hidden /> Summary</button>
                  <button type="button" className="btn btn-xs" onClick={() => void rename(session)}>Rename</button>
                  {deleteButton(session)}
                </SessionRow>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-box bg-base-200 p-3">
          <p className="mb-3 text-sm text-muted">A temporary session times a set of solves on their own, like an ao100 attempt. At the end, merge them into Main or delete them, and look at a summary if you like.</p>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => { onClose(); onStartTemporary(); }}>
            <FaPlus aria-hidden /> New temporary session
          </button>
        </div>
        <form className="rounded-box bg-base-200 p-3" onSubmit={(e) => void startNamed(e)}>
          <p className="mb-3 text-sm text-muted">A named session keeps solves apart from Main for good, like ones on a different cube, with another method, or at an event of your own. They never count in Main.</p>
          <div className="flex gap-2">
            <input className="input input-sm min-w-0 grow" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name, like “stone”" maxLength={100} aria-label="Named session name" />
            <button type="submit" className="btn btn-sm btn-primary shrink-0" disabled={!newName.trim()}>
              <FaPlus aria-hidden /> New named session
            </button>
          </div>
        </form>
      </div>

      {summaryOf && (
        <SessionSummaryDialog
          open
          onClose={() => setSummaryOf(null)}
          name={summaryOf.name}
          eventId={main.eventId}
          solves={solvesOf(summaryOf)}
          precision={precision}
          onOpenSolve={onOpenSolve}
        />
      )}
    </>
  );
}

function SessionRow({ title, badge, detail, current, onSelect, children }: { title: string; badge?: string; detail: string; current: boolean; onSelect: () => void; children?: React.ReactNode }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-field border p-2 ${current ? "border-primary" : "border-base-300"}`}>
      <button type="button" className="min-w-0 grow text-left" onClick={onSelect} aria-current={current}>
        <span className="font-medium">{title}</span>
        {badge && <span className="badge badge-sm badge-ghost ml-2">{badge}</span>}
        <span className="block text-xs text-muted">{detail}</span>
      </button>
      {children}
    </div>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(SessionsDialog);
