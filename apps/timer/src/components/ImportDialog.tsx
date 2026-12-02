"use client";

import { memo, useState } from "react";
import { parseCsTimerExport } from "@bengottschalk/timer-core/cstimer";
import { parseTwistyBackup, looksLikeTwistyBackup } from "@bengottschalk/timer-core/twisty";
import { TIMER_EVENTS, timerEvent } from "@bengottschalk/timer-core/events";
import { IMPORT_SOURCE_NAMES, type ImportSource } from "@bengottschalk/timer-core/solve";
import { importSolves, type ImportedSolve } from "@/lib/importSolves";
import Modal from "./Modal";

type Target = "main" | "named" | "skip";

/** A group of solves in the file (a csTimer session, or a Twisty puzzle and category), and where it goes. */
interface Plan {
  key: string;
  /** What the other timer called it. */
  label: string;
  /** Twisty's puzzle, shown under the category. */
  detail: string | null;
  /** The named session's name, if it goes into one. */
  sessionName: string;
  eventId: string;
  target: Target;
  solves: ImportedSolve[];
  first: number | null;
  last: number | null;
}

interface Loaded {
  from: ImportSource;
  plans: Plan[];
  /** Lines of a Twisty backup that couldn't be read. */
  unreadable: number;
}

const isTarget = (value: string): value is Target => value === "main" || value === "named" || value === "skip";
const isTimed = (eventId: string | null): eventId is string => eventId !== null && timerEvent(eventId).kind === "time";

function dateRange(solves: readonly ImportedSolve[]): Pick<Plan, "first" | "last"> {
  let first: number | null = null;
  let last: number | null = null;
  for (const { startedAt } of solves) {
    if (startedAt <= 0) continue;
    if (first === null || startedAt < first) first = startedAt;
    if (last === null || startedAt > last) last = startedAt;
  }
  return { first, last };
}

/** Works out what's in a file: a csTimer export (JSON) or a Twisty Timer / Cubic Timer backup (CSV). */
function readFile(text: string): Loaded {
  if (looksLikeTwistyBackup(text)) {
    const { groups, unreadable } = parseTwistyBackup(text);
    return {
      from: "twisty",
      unreadable,
      plans: groups.map((group) => ({
        key: `${group.puzzle}\u0000${group.category}`,
        label: group.category,
        detail: group.puzzle,
        sessionName: group.category,
        eventId: isTimed(group.eventId) ? group.eventId : "",
        target: group.target,
        solves: group.solves,
        ...dateRange(group.solves),
      })),
    };
  }
  if (!text.trimStart().startsWith("{")) throw new Error("That file isn't a csTimer export or a Twisty Timer backup.");
  return {
    from: "cstimer",
    unreadable: 0,
    plans: parseCsTimerExport(text).map((session) => {
      const timed = isTimed(session.eventId);
      return {
        key: String(session.index),
        label: session.name,
        detail: null,
        sessionName: session.name,
        eventId: timed ? session.eventId! : "",
        target: session.solves.length === 0 || !timed ? "skip" : "main",
        solves: session.solves,
        ...dateRange(session.solves),
      };
    }),
  };
}

const dateFormat = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" });
function datesText({ first, last }: Pick<Plan, "first" | "last">): string {
  if (first === null || last === null) return "–";
  const [from, to] = [dateFormat.format(first), dateFormat.format(last)];
  return from === to ? from : `${from} – ${to}`;
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const busy = progress !== null;

  const read = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    try {
      setLoaded(readFile(await file.text()));
    } catch (e) {
      setLoaded(null);
      setError(e instanceof Error ? e.message : "Couldn't read that file.");
    }
  };

  const update = (index: number, changes: Partial<Plan>) =>
    setLoaded((current) => current && { ...current, plans: current.plans.map((plan, i) => (i === index ? { ...plan, ...changes } : plan)) });

  const run = async () => {
    if (!loaded) return;
    const groups = loaded.plans.flatMap((plan) => (plan.target === "skip" || !plan.eventId ? [] : [{ ...plan, target: plan.target }]));
    setProgress({ done: 0, total: groups.reduce((n, group) => n + group.solves.length, 0) });
    try {
      const { added, skipped } = await importSolves(groups, loaded.from, (done, total) => setProgress({ done, total }));
      setResult(`Imported ${added.toLocaleString()} solves${skipped ? ` (${skipped.toLocaleString()} were already here)` : ""}.`);
      setLoaded(null);
    } catch (e) {
      setError(e instanceof Error ? `${e.message} Importing again picks up where it stopped.` : "The import stopped partway. Importing again picks up where it stopped.");
    } finally {
      setProgress(null);
    }
  };

  const close = () => {
    // An import under way keeps going; only the dialog closes once it's done.
    if (busy) return;
    setLoaded(null);
    setError(null);
    setResult(null);
    onClose();
  };

  const plans = loaded?.plans ?? null;
  const sourceName = loaded ? IMPORT_SOURCE_NAMES[loaded.from] : null;
  const selected = plans ? plans.filter((p) => p.target !== "skip" && p.eventId).reduce((n, p) => n + p.solves.length, 0) : 0;

  return (
    <Modal open={open} onClose={close} title="Import solves" wide>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          From csTimer: open Export, choose <em>Export to file</em>, then pick that file here. From Twisty Timer or Cubic Timer: export a backup file, then pick it here.
          Each session or category goes into an event&apos;s Main session, or into a named session of its own (for a different cube, a method or an occasion), which never counts in Main.
        </p>
        <input type="file" accept=".txt,.json,.csv,application/json,text/plain,text/csv" className="file-input file-input-sm w-full" disabled={busy} onChange={(e) => void read(e.target.files?.[0])} />
        {error && <p className="text-sm text-error" role="alert">{error}</p>}
        {result && <output className="block text-sm text-success">{result}</output>}

        {plans && (
          <>
            <div className="max-h-[50dvh] overflow-auto">
              <table className="table table-sm table-pin-rows">
                <thead>
                  <tr><th scope="col">{sourceName} {loaded?.from === "twisty" ? "category" : "session"}</th><th scope="col">Solves</th><th scope="col">Dates</th><th scope="col">Event</th><th scope="col">Into</th></tr>
                </thead>
                <tbody>
                  {plans.map((plan, i) => (
                    <tr key={plan.key}>
                      <td>
                        {plan.label}
                        {plan.detail && <span className="block text-xs text-muted">{plan.detail}</span>}
                      </td>
                      <td className="tabular-nums">{plan.solves.length.toLocaleString()}</td>
                      <td className="text-xs whitespace-nowrap text-muted">{datesText(plan)}</td>
                      <td>
                        <select className="select select-xs" aria-label={`Event for ${plan.label}`} value={plan.eventId} disabled={busy} onChange={(e) => update(i, { eventId: e.target.value })}>
                          <option value="">Choose…</option>
                          {TIMER_EVENTS.filter((event) => event.kind === "time").map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="select select-xs" aria-label={`Where to put ${plan.label}`} value={plan.target} disabled={busy} onChange={(e) => isTarget(e.target.value) && update(i, { target: e.target.value })}>
                          <option value="main">Main session</option>
                          <option value="named">Named session “{plan.sessionName}”</option>
                          <option value="skip">Don&apos;t import</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted">
              FMC and Multi-Blind aren&apos;t imported, since {sourceName} doesn&apos;t keep their move counts or cube counts.
              {loaded && loaded.unreadable > 0 && ` ${loaded.unreadable.toLocaleString()} ${loaded.unreadable === 1 ? "line" : "lines"} of the file couldn't be read and will be left out.`}
            </p>
            {progress ? (
              <output className="block space-y-1">
                <progress className="progress progress-primary w-full" value={progress.done} max={progress.total || 1} />
                <span className="block text-xs text-muted tabular-nums">Importing… {progress.done.toLocaleString()} of {progress.total.toLocaleString()} solves</span>
              </output>
            ) : (
              <button type="button" className="btn btn-primary" disabled={selected === 0} onClick={() => void run()}>
                Import {selected.toLocaleString()} solves
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and this needn't.
export default memo(ImportDialog);
