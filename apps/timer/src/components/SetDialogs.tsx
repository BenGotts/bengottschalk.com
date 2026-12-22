"use client";

// Sets: starting one, its summary (when it's done, ended early, or opened
// again later) and the history that compares them. A set's solves count in
// its session as they're done, so ending one only closes it.

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { FaCheck, FaPen, FaTrashCan } from "react-icons/fa6";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { uuidv7 } from "@bengottschalk/timer-core/id";
import { multiBlindStats } from "@bengottschalk/timer-core/multi";
import { createSet, type TimerSession } from "@bengottschalk/timer-core/sessions";
import { compareSet, MAX_SET_SIZE, minSetSize, sessionDays, setSizeName, setSizes, type SetRecord } from "@bengottschalk/timer-core/sets";
import { solveValue, type Solve } from "@bengottschalk/timer-core/solve";
import { ordinal } from "@bengottschalk/timer-core/competition";
import { sessionStats } from "@bengottschalk/timer-core/stats";
import type { Precision } from "@bengottschalk/timer-core/time";
import { localDate } from "@bengottschalk/timer-core/zone";
import { saveSession } from "@/lib/db";
import { formatDay, formatMean, formatSolveWithPoints, formatValue } from "@/lib/format";
import Modal from "./Modal";
import { SessionSummary } from "./SessionSummary";
import SetTrend from "./SetTrend";

/** The time now, for timestamps set from event handlers. */
const now = () => Date.now();
const count = (n: number, eventId: string) => {
  const word = timerEvent(eventId).kind === "multi-blind" ? "attempt" : "solve";
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
};

/** A set's headline result: its average, or the best attempt for Multi-Blind (or a set too short to average). */
export function setResult(record: SetRecord, precision: Precision): string {
  const { eventId } = record.set;
  if (timerEvent(eventId).format === "best") {
    const { bestIndex } = multiBlindStats(record.solves);
    return bestIndex === null ? "DNF" : formatSolveWithPoints(record.solves[bestIndex], precision);
  }
  return formatMean(eventId, record.average, precision);
}

// ---------------------------------------------------------------------------
// Starting one

/** Picks a size (or no limit) and maybe a name, then starts the set in `session`. */
function StartSetDialogInner({ open, onClose, session, onStarted }: { open: boolean; onClose: () => void; session: TimerSession; onStarted: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Start a set">
      <StartSetForm key={session.id} session={session} onStarted={onStarted} />
    </Modal>
  );
}

function StartSetForm({ session, onStarted }: { session: TimerSession; onStarted: () => void }) {
  const { format } = timerEvent(session.eventId);
  const sizes = setSizes(format);
  const [size, setSize] = useState<number | null>(sizes[0]);
  const [other, setOther] = useState("");
  const [name, setName] = useState("");
  const goal = other === "" ? size : Number.parseInt(other, 10);
  const smallest = minSetSize(format);
  const valid = goal === null || (goal >= smallest && goal <= MAX_SET_SIZE);
  const sizeName = setSizeName(format, valid ? goal : null);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    await saveSession(createSet(session, { id: uuidv7(), name: name.trim() || sizeName, goal, now: now() }));
    onStarted();
  };
  const choice = (value: number | null, label: string) => {
    const chosen = other === "" && size === value;
    return (
      <button key={label} type="button" className={`btn ${chosen ? "btn-primary" : ""}`} aria-pressed={chosen} onClick={() => { setSize(value); setOther(""); }}>
        {label}
      </button>
    );
  };

  return (
    <form className="space-y-4" onSubmit={(e) => void start(e)}>
      <p className="text-sm text-muted">The screen starts fresh and shows only this set. Every solve still counts in {session.name}.</p>
      <fieldset className="space-y-2">
        <legend className="sr-only">How many solves</legend>
        <div className="grid grid-cols-4 gap-2">{sizes.map((n) => choice(n, setSizeName(format, n)))}</div>
        <div className="flex items-center gap-3">
          {choice(null, "No limit")}
          <label className="flex items-center gap-2 text-sm">
            Other
            <input className="input w-24" inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value.replaceAll(/\D/g, "").slice(0, 5))} placeholder="25" aria-invalid={!valid} aria-describedby={valid ? undefined : "set-size-hint"} />
          </label>
        </div>
        {!valid && <p id="set-size-hint" className="text-sm text-error">Choose from {smallest} to {MAX_SET_SIZE.toLocaleString()} solves.</p>}
      </fieldset>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Name <span className="font-normal text-muted">(optional)</span></span>
        <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder={sizeName} maxLength={100} />
      </label>
      <button type="submit" className="btn btn-primary btn-block" disabled={!valid}>
        {name.trim() ? `Start ${name.trim()}` : goal === null ? "Start with no limit" : valid ? `Start ${sizeName}` : "Start"}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// One set

interface SetDialogProps {
  /** The set to show, or null to hide the dialog. */
  record: SetRecord | null;
  /** The session's sets, to compare it with. */
  records: SetRecord[];
  sessionName: string;
  /** Whether it's still under way: then it can be finished or made longer. */
  live: boolean;
  precision: Precision;
  onClose: () => void;
  onFinish: (set: TimerSession) => void;
  onExtend: (set: TimerSession, by: number) => void;
  onThrowOut: (set: TimerSession) => void;
  onForget: (set: TimerSession) => void;
  onOpenSolve: (solve: Solve) => void;
  /** Fixes to the last solve (+2, DNF, delete), since the dialog covers the timer the moment a set is done. */
  lastSolveActions?: React.ReactNode;
}

function SetDialogInner({ record, live, ...props }: SetDialogProps) {
  const full = record !== null && record.set.goal !== null && record.solves.length >= record.set.goal;
  const title = !record ? "" : !live ? record.set.name : full ? `${record.set.name} done` : record.set.goal === null ? record.set.name : `End at ${record.solves.length} of ${record.set.goal}?`;
  const result = useRef<HTMLDivElement>(null);
  // Not the close button: someone still tapping the space bar when the last solve ends would shut the summary unseen.
  const shownId = record?.set.id;
  useEffect(() => {
    if (shownId) result.current?.focus();
  }, [shownId]);
  return (
    // Closing the summary of a finished set is the same as Done: its solves are already saved either way.
    <Modal open={record !== null} onClose={() => (live && full && record ? props.onFinish(record.set) : props.onClose())} title={title} wide>
      {record && <SetDetails record={record} live={live} full={full} focusRef={result} {...props} />}
    </Modal>
  );
}

function SetDetails({ record, records, sessionName, live, full, precision, focusRef, onClose, onFinish, onExtend, onThrowOut, onForget, onOpenSolve, lastSolveActions }: Omit<SetDialogProps, "record"> & { record: SetRecord; full: boolean; focusRef: React.RefObject<HTMLDivElement | null> }) {
  const { set, solves } = record;
  const { eventId, goal } = set;
  const { format } = timerEvent(eventId);
  const compared = compareSet(record, records);
  const sizeName = setSizeName(format, solves.length);
  const difference = compared?.previous == null || record.average === null ? null : record.average - compared.previous;

  const headline = compared && compared.of > 1
    ? `${compared.rank === 1 ? "Your best" : `${ordinal(compared.rank)} best`} of ${compared.of} ${sizeName}s`
    : format === "best" ? "Best result" : record.average === null ? "Not enough solves to average" : `Average of ${solves.length}`;
  const detail = live && !full && goal !== null ? `${count(goal - solves.length, eventId)} to go`
    : difference !== null && Number.isFinite(difference)
      ? formatMean(eventId, Math.abs(difference), precision) === formatMean(eventId, 0, precision) ? "Same as the one before" : `${formatMean(eventId, Math.abs(difference), precision)} ${difference < 0 ? "better" : "worse"} than the one before`
      : compared && compared.of === 1 ? `Your first ${sizeName} in ${sessionName}`
        : goal === null ? `No limit, ${count(solves.length, eventId)}` : goal > solves.length ? `Ended at ${solves.length} of ${goal}` : count(solves.length, eventId);

  const rename = async () => {
    const next = prompt("Set name", set.name);
    if (next?.trim()) await saveSession({ ...set, name: next.trim().slice(0, 100) });
  };

  return (
    <div className="space-y-4">
      <div ref={focusRef} tabIndex={-1} className="flex flex-wrap items-end gap-x-4 gap-y-1 outline-none">
        <span className={`timer-digits text-5xl font-semibold ${compared && compared.of > 1 && compared.rank === 1 ? "text-accent" : ""}`}>{setResult(record, precision)}</span>
        <div>
          <p className="font-medium">{headline}</p>
          <p className="text-sm text-muted">{detail}</p>
        </div>
      </div>
      <p className="flex items-center gap-2 text-sm"><FaCheck className="shrink-0 text-success" aria-hidden /> {solves.length === 1 ? "This solve counts" : `All ${solves.length.toLocaleString()} solves count`} in {sessionName}</p>

      {live ? (
        <div className="space-y-2">
          {full && lastSolveActions && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-box bg-base-200 px-3 py-2">
              <span className="text-sm text-muted">Last solve</span>
              {lastSolveActions}
            </div>
          )}
          <button type="button" className="btn btn-primary btn-block" onClick={() => onFinish(set)}>{full || goal === null ? "Done" : `Save as ${count(solves.length, eventId)}`}</button>
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            {full && goal !== null ? [5, goal].filter((n, i, all) => all.indexOf(n) === i).map((n) => (
              <button key={n} type="button" className="btn" onClick={() => onExtend(set, n)}>Add {n} more</button>
            )) : <button type="button" className="btn" onClick={onClose}>Keep going</button>}
          </div>
          <button type="button" className="btn btn-ghost btn-block text-error" onClick={() => onThrowOut(set)}>Throw out {solves.length === 1 ? "this solve" : "these solves"}</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-sm" onClick={() => void rename()}><FaPen aria-hidden /> Rename</button>
          <button type="button" className="btn btn-sm" onClick={() => onForget(set)} title={`The solves stay in ${sessionName}`}>Remove from history</button>
          <button type="button" className="btn btn-sm btn-ghost text-error" onClick={() => onThrowOut(set)}><FaTrashCan aria-hidden /> Throw out {solves.length === 1 ? "its solve" : "its solves"}</button>
        </div>
      )}
      <SessionSummary name={set.name} eventId={eventId} solves={solves} precision={precision} onOpenSolve={onOpenSolve} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// History

interface HistoryProps {
  open: boolean;
  onClose: () => void;
  session: TimerSession;
  records: SetRecord[];
  /** The session's solves, oldest first. */
  solves: Solve[];
  precision: Precision;
  onOpenSet: (set: TimerSession) => void;
}

function SetHistoryDialogInner({ open, onClose, session, ...props }: HistoryProps) {
  return (
    <Modal open={open} onClose={onClose} title={`${session.name}: history`} wide>
      <History key={session.id} session={session} {...props} />
    </Modal>
  );
}

function History({ session, records, solves, precision, onOpenSet }: Omit<HistoryProps, "open" | "onClose">) {
  const [tab, setTab] = useState<"sets" | "days">("sets");
  return (
    <div className="space-y-4">
      <div role="tablist" className="tabs tabs-box">
        <button type="button" role="tab" className={`tab grow ${tab === "sets" ? "tab-active" : ""}`} aria-selected={tab === "sets"} onClick={() => setTab("sets")}>Sets</button>
        <button type="button" role="tab" className={`tab grow ${tab === "days" ? "tab-active" : ""}`} aria-selected={tab === "days"} onClick={() => setTab("days")}>Days</button>
      </div>
      <div role="tabpanel">
        {tab === "sets" ? <SetsTab eventId={session.eventId} records={records} precision={precision} onOpenSet={onOpenSet} /> : <DaysTab eventId={session.eventId} records={records} solves={solves} precision={precision} />}
      </div>
    </div>
  );
}

const ROW = "flex w-full items-center gap-3 px-2 py-2 text-left";

function SetsTab({ eventId, records, precision, onOpenSet }: { eventId: string; records: SetRecord[]; precision: Precision; onOpenSet: (set: TimerSession) => void }) {
  const { format } = timerEvent(eventId);
  const sizes = setSizes(format);
  // Opens on the size done last ("Other" holds no limit, other sizes and sets that ended early).
  const [size, setSize] = useState<number | null>(() => records.at(-1)?.size ?? null);
  const shown = records.filter((r) => r.size === size);
  // Sets of one size compare by average; the rest differ in length, so by best single.
  const values = shown.map((r) => (size === null ? r.best : r.average));
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const best = valid.length > 0 ? valid.reduce((a, b) => Math.min(a, b)) : null;
  const text = (value: number | null) => (size === null ? formatValue(eventId, value, precision) : formatMean(eventId, value, precision));
  const compares = format !== "best" && valid.length > 0;
  const since = valid.length < 2 ? null : valid.at(-1)! - valid[0];
  const sinceText = since === null ? "–" : `${since > 0 ? "+" : since < 0 ? "−" : ""}${formatMean(eventId, Math.abs(since), precision)}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[...sizes, null].map((n) => (
          <button key={n ?? "other"} type="button" className={`btn btn-sm ${size === n ? "btn-primary" : ""}`} aria-pressed={size === n} onClick={() => setSize(n)}>{n === null ? "Other" : setSizeName(format, n)}</button>
        ))}
      </div>
      {shown.length === 0 && <p className="py-6 text-center text-sm text-muted">{size === null ? "No sets with other sizes or no limit yet." : `No ${setSizeName(format, size)} sets finished yet.`}</p>}
      {compares && (
        <>
          <dl className="grid grid-cols-3 gap-2">
            {[[size === null ? "Best single" : `Best of ${shown.length}`, text(best)], ["Latest", text(values.at(-1) ?? Infinity)], ["Since first", sinceText]].map(([label, value]) => (
              <div key={label} className="rounded-box bg-base-200 p-2"><dt className="text-xs text-muted">{label}</dt><dd className="timer-digits text-lg">{value}</dd></div>
            ))}
          </dl>
          {valid.length > 1 && (
            <SetTrend
              label={`${size === null ? "Best single" : "Average"} of each set, oldest to newest. Lower is better.`}
              points={shown.flatMap((r, i) => {
                const value = values[i];
                return value !== null && Number.isFinite(value) ? [{ id: r.set.id, value, text: text(value), date: formatDay(localDate(r.solves[0].startedAt)) }] : [];
              })}
            />
          )}
        </>
      )}
      <ol className="divide-y divide-base-300">
        {shown.map((record, i) => {
          const value = values[i];
          return (
            <li key={record.set.id}>
              <button type="button" className={`${ROW} hover:bg-base-200`} onClick={() => onOpenSet(record.set)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{record.set.name}{record.set.mergedAt === null && <span className="font-normal text-muted"> (under way)</span>}</span>
                  <span className="block text-xs text-muted">{formatDay(localDate(record.solves[0].startedAt))} · {size === null || format === "best" ? count(record.solves.length, eventId) : `best ${formatValue(eventId, record.best ?? Infinity, precision)}`}</span>
                </span>
                <span className={`timer-digits text-lg ${value !== null && value === best ? "text-accent" : ""}`}>{format === "best" ? setResult(record, precision) : text(value ?? Infinity)}</span>
              </button>
            </li>
          );
        }).toReversed()}
      </ol>
    </div>
  );
}

/** Days drawn at a time: Main can go back years. */
const DAYS_SHOWN = 60;
const timeOnly = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function DaysTab({ eventId, records, solves, precision }: { eventId: string; records: SetRecord[]; solves: Solve[]; precision: Precision }) {
  const [limit, setLimit] = useState(DAYS_SHOWN);
  const days = useMemo(() => sessionDays(solves, records.map((r) => r.set)).toReversed(), [solves, records]);
  const names = new Map(records.map((r) => [r.set.id, r.set.name]));
  if (days.length === 0) return <p className="py-6 text-center text-sm text-muted">No solves yet.</p>;
  return (
    <>
      <ol className="divide-y divide-base-300">
        {days.slice(0, limit).map((day) => {
          const stats = sessionStats(day.solves.map(solveValue), []);
          const multi = timerEvent(eventId).format === "best";
          const comps = new Set(day.solves.flatMap((s) => (s.competition ? [s.competition.competitionName] : [])));
          // A competition attempt's time of day is an estimate, so a day that starts with one leaves it out.
          const at = day.solves[0].competition ? "" : `, ${timeOnly.format(day.startedAt)}`;
          return (
            <li key={day.date} className={ROW}>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{formatDay(day.date)}<span className="font-normal text-muted">{at}</span></span>
                <span className="block text-xs text-muted">{[count(day.solves.length, eventId), ...comps, ...day.setIds.map((id) => names.get(id))].join(" · ")}</span>
              </span>
              <span className="text-right">
                <span className="timer-digits block text-lg">{multi ? "" : formatMean(eventId, stats.mean ?? Infinity, precision)}</span>
                {!multi && <span className="block text-xs text-muted">mean</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {days.length > limit && <button type="button" className="btn btn-sm btn-block mt-3" onClick={() => setLimit(limit + DAYS_SHOWN)}>Show earlier days</button>}
    </>
  );
}

// Memoized: the timer screen re-renders on every timer phase change, and these needn't.
export const StartSetDialog = memo(StartSetDialogInner);
export const SetDialog = memo(SetDialogInner);
export const SetHistoryDialog = memo(SetHistoryDialogInner);
