"use client";

// The case trainer: drill one step's cases (PLL, OLL, Square-1 PBL, …) apart
// from full solves. Solve mode times each case from a scramble that sets it
// up; recognition mode shows the case and times how long it takes to name
// it. Slow and missed cases come up more often. Attempts are saved in their
// own database (lib/caseTrainer/store.ts), so they never touch session
// averages.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FaArrowLeft, FaChartSimple, FaListCheck, FaStopwatch } from "react-icons/fa6";
import { caseStats, recognitionChoices, type CaseAttempt, type TrainerCase, type TrainerMode } from "@bengottschalk/timer-core/caseTrainer";
import { formatTime } from "@bengottschalk/timer-core/time";
import { CASE_SETS, caseSetById } from "@/lib/caseTrainer/sets";
import { addAttempt, deleteAttempt, getPrefs, setAttemptFailed, setPrefs, clearAttempts, type TrainerPrefs } from "@/lib/caseTrainer/store";
import { useAttempts } from "@/lib/caseTrainer/useAttempts";
import { useCaseQueue } from "@/lib/caseTrainer/useCaseQueue";
import { getMeta } from "@/lib/db";
import { colorsForEvent, DEFAULT_STORED, migrateSettings, settingsForEvent, type StoredSettings } from "@/lib/settings";
import { useTimer, type FinishedSolve } from "@/lib/useTimer";
import TimeDisplay from "../TimeDisplay";
import CasePicker from "./CasePicker";
import CasePicture from "./CasePicture";
import CaseStatsTable from "./CaseStatsTable";
import { SampleDataBadge, withPreviewAttempts } from "@/preview-seed/case-trainer"; // PREVIEW-SEED

type View = "practice" | "cases" | "stats";

const VIEWS: { view: View; label: string; icon: React.ReactNode }[] = [
  { view: "practice", label: "Practice", icon: <FaStopwatch aria-hidden /> },
  { view: "cases", label: "Cases", icon: <FaListCheck aria-hidden /> },
  { view: "stats", label: "Stats", icon: <FaChartSimple aria-hidden /> },
];

const DEFAULT_PREFS: TrainerPrefs = { setId: CASE_SETS[0].id, mode: "solve", selected: {} };
/** Recognition shows every practised case as a choice up to this many; past it, a shorter list with the look-alikes. */
const ALL_CHOICES_UP_TO = 24;
const SHORT_CHOICES = 12;

export default function CaseTrainer() {
  const [prefs, setPrefsState] = useState<TrainerPrefs | null>(null);
  const [stored, setStored] = useState<StoredSettings>(DEFAULT_STORED);
  const [view, setView] = useState<View>("practice");

  useEffect(() => {
    void (async () => {
      const [saved, settings] = await Promise.all([getPrefs(DEFAULT_PREFS), getMeta<unknown>("settings", null)]);
      setPrefsState(saved);
      setStored(migrateSettings(settings));
    })();
  }, []);

  const updatePrefs = useCallback((next: TrainerPrefs) => {
    setPrefsState(next);
    void setPrefs(next);
  }, []);

  if (!prefs) return <div className="h-dvh bg-base-100" />;
  return <Trainer prefs={prefs} onPrefs={updatePrefs} stored={stored} view={view} onView={setView} />;
}

interface TrainerProps {
  prefs: TrainerPrefs;
  onPrefs: (prefs: TrainerPrefs) => void;
  stored: StoredSettings;
  view: View;
  onView: (view: View) => void;
}

function Trainer({ prefs, onPrefs, stored, view, onView }: TrainerProps) {
  const set = caseSetById(prefs.setId) ?? CASE_SETS[0];
  const mode = prefs.mode;
  const practised = useMemo(() => {
    const chosen = prefs.selected[set.id];
    return chosen ? set.cases.filter((c) => chosen.includes(c.id)).map((c) => c.id) : set.cases.map((c) => c.id);
  }, [prefs.selected, set]);
  const settings = settingsForEvent(stored, set.eventId);
  const scheme = colorsForEvent(stored, set.eventId);
  const precision = settings.precision;

  // PREVIEW-SEED: without the sample data this is just `const attempts = useAttempts(set.id, mode);`.
  const savedAttempts = useAttempts(set.id, mode);
  const attempts = useMemo(() => withPreviewAttempts(savedAttempts, set, mode), [savedAttempts, set, mode]); // PREVIEW-SEED
  const { current, error: queueError, next } = useCaseQueue(set, practised, attempts);
  const currentCase = current ? set.cases.find((c) => c.id === current.caseId) ?? null : null;

  /** The latest attempt made here, to show its case and alg and to mark or delete it (only while on its set and mode). */
  const [latest, setLast] = useState<{ attempt: CaseAttempt; item: TrainerCase } | null>(null);
  const last = latest && latest.attempt.setId === set.id && latest.attempt.mode === mode ? latest : null;

  const record = async (input: Omit<CaseAttempt, "id" | "createdAt" | "setId" | "mode">, item: TrainerCase) => {
    const attempt = await addAttempt({ ...input, setId: set.id, mode });
    setLast({ attempt, item });
    next(item.id, [...attempts, attempt]);
  };

  // Solve mode: the timer, as on the main screen but with no inspection.
  const onFinish = (solve: FinishedSolve) => {
    if (!current || !currentCase) return;
    void record({ caseId: current.caseId, ms: solve.timeMs, failed: solve.penalty === "dnf", answeredCaseId: null, scramble: current.scramble }, currentCase);
  };
  const timer = useTimer({
    enabled: mode === "solve" && view === "practice",
    canStart: current !== null,
    inspection: false,
    holdMs: settings.holdMs,
    memoSplit: false,
    voice: false,
    onFinish,
  });
  const solving = timer.phase === "running" || timer.phase === "holding" || timer.phase === "ready";

  const setSet = (setId: string) => onPrefs({ ...prefs, setId });
  const setMode = (chosen: TrainerMode) => onPrefs({ ...prefs, mode: chosen });
  const setPractised = (ids: string[]) => onPrefs({ ...prefs, selected: { ...prefs.selected, [set.id]: ids } });

  const stats = useMemo(() => caseStats(practised, attempts), [practised, attempts]);

  const lastText = last ? (last.attempt.failed ? "DNF" : formatTime(last.attempt.ms, precision)) : null;

  return (
    <div data-solving={solving} className="flex h-dvh flex-col">
      <header className="focus-fade flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-base-300 bg-base-200 px-3 py-2 lg:h-14 lg:flex-nowrap lg:py-0">
        <Link href="/" className="btn btn-ghost btn-sm gap-2" aria-label="Back to the timer"><FaArrowLeft aria-hidden /> <span className="hidden sm:inline">Timer</span></Link>
        <h1 className="text-base font-semibold">Case trainer</h1>
        <SampleDataBadge set={set} mode={mode} /> {/* PREVIEW-SEED */}
        <div className="ml-auto flex items-center gap-2">
          <select className="select select-sm w-auto" value={set.id} onChange={(e) => setSet(e.target.value)} aria-label="Case set">
            {CASE_SETS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <div role="tablist" className="tabs tabs-box tabs-sm">
            <button type="button" role="tab" className={`tab ${mode === "solve" ? "tab-active" : ""}`} aria-selected={mode === "solve"} onClick={() => setMode("solve")}>Solve</button>
            <button type="button" role="tab" className={`tab ${mode === "recognition" ? "tab-active" : ""}`} aria-selected={mode === "recognition"} onClick={() => setMode("recognition")}>Recognition</button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main
          className={`relative min-h-0 flex-1 flex-col lg:flex ${view === "practice" ? "flex" : "hidden"} ${mode === "solve" ? "touch-surface" : ""}`}
          {...(mode === "solve" ? timer.surfaceHandlers : {})}
        >
          {practised.length === 0 ? (
            <div className="m-auto max-w-sm p-6 text-center text-muted">Pick some cases to practise.</div>
          ) : mode === "solve" ? (
            <>
              <section className="focus-fade flex shrink-0 flex-col items-center gap-2 px-4 pt-4 text-center" aria-label="Scramble">
                <p className="scramble-text mx-auto max-w-3xl text-balance text-lg sm:text-xl">
                  {queueError ?? (current ? current.scramble : <span className="text-muted">Making a scramble…</span>)}
                </p>
                <div className="h-36 w-52 sm:h-44 sm:w-64">{current && <CasePicture set={set} scramble={current.scramble} scheme={scheme} />}</div>
              </section>
              <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-4">
                <TimeDisplay phase={timer.phase} startedAt={timer.startedAt} inspectionStartedAt={null} memoMs={null} lastResult={lastText} precision={precision} hideRunningTime={settings.hideRunningTime} />
              </div>
              <LastAttempt last={last} precision={precision} onChange={setLast} mode={mode} cases={set.cases} />
            </>
          ) : (
            <Recognition
              key={`${set.id}-${current?.scramble ?? ""}`}
              set={set}
              current={current}
              error={queueError}
              practised={practised}
              scheme={scheme}
              precision={precision}
              onAnswer={(answer, ms) => {
                if (!current || !currentCase) return;
                void record({ caseId: current.caseId, ms, failed: answer !== current.caseId, answeredCaseId: answer === current.caseId ? null : answer, scramble: current.scramble }, currentCase);
              }}
              last={last}
            />
          )}
          {mode === "recognition" && <LastAttempt last={last} precision={precision} onChange={setLast} mode={mode} cases={set.cases} />}
        </main>

        <aside className={`min-h-0 flex-col gap-4 overflow-y-auto border-base-300 bg-base-100 p-3 lg:flex lg:w-[26rem] lg:shrink-0 lg:border-l ${view === "practice" ? "hidden" : "flex"}`}>
          <div className={view === "stats" ? "hidden lg:block" : ""}>
            <CasePicker set={set} practised={practised} onChange={setPractised} />
          </div>
          <div className={view === "cases" ? "hidden lg:block" : ""}>
            <CaseStatsTable
              set={set}
              stats={stats}
              precision={precision}
              mode={mode}
              onReset={() => {
                if (window.confirm(`Forget every ${mode === "solve" ? "solve" : "recognition"} attempt at ${set.name}?`)) void clearAttempts(set.id, mode);
              }}
            />
          </div>
        </aside>
      </div>

      {/* Phones: one view at a time. */}
      <nav className="focus-fade dock dock-sm relative shrink-0 border-t border-base-300 bg-base-200 lg:hidden" aria-label="Views">
        {VIEWS.map((item) => (
          <button key={item.view} type="button" className={view === item.view ? "dock-active" : ""} onClick={() => onView(item.view)} aria-current={view === item.view ? "page" : undefined}>
            {item.icon}
            <span className="dock-label">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

/** The latest attempt's case, alg and result, with a way to mark it missed or take it back. */
function LastAttempt({ last, precision, onChange, mode, cases }: {
  last: { attempt: CaseAttempt; item: TrainerCase } | null;
  precision: "hundredths" | "thousandths";
  onChange: (next: { attempt: CaseAttempt; item: TrainerCase } | null) => void;
  mode: TrainerMode;
  cases: readonly TrainerCase[];
}) {
  if (!last) return <div className="focus-fade h-24 shrink-0" />;
  const { attempt, item } = last;
  const answered = attempt.answeredCaseId ? cases.find((c) => c.id === attempt.answeredCaseId)?.name : null;
  return (
    <div className="focus-fade flex shrink-0 flex-col items-center gap-1 px-4 pb-4 text-center" data-timer-ignore>
      <div className="text-sm">
        <span className="font-semibold">{item.name}</span>
        <span className="text-muted"> · {attempt.failed && mode === "solve" ? "DNF" : formatTime(attempt.ms, precision)}</span>
        {answered && <span className="text-error"> · you said {answered}</span>}
      </div>
      <div className="scramble-text max-w-2xl text-sm text-muted">{item.algs[0]}</div>
      <div className="flex gap-1">
        {mode === "solve" && (
          <button
            type="button"
            className={`btn btn-xs ${attempt.failed ? "btn-error" : "btn-ghost"}`}
            onClick={() => {
              void setAttemptFailed(attempt.id, !attempt.failed);
              onChange({ item, attempt: { ...attempt, failed: !attempt.failed } });
            }}
          >
            {attempt.failed ? "Missed" : "Mark missed"}
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={() => {
            void deleteAttempt(attempt.id);
            onChange(null);
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

/**
 * Recognition: the case's picture, timed from when it shows until a case is
 * picked. Every practised case is a choice (or, for big sets, a dozen with
 * the look-alikes), so it's naming the case, not narrowing it down.
 */
function Recognition({ set, current, error, practised, scheme, precision, onAnswer, last }: {
  set: Parameters<typeof CasePicture>[0]["set"];
  current: { caseId: string; scramble: string } | null;
  error: string | null;
  practised: readonly string[];
  scheme: Parameters<typeof CasePicture>[0]["scheme"];
  precision: "hundredths" | "thousandths";
  onAnswer: (caseId: string, ms: number) => void;
  last: { attempt: CaseAttempt; item: TrainerCase } | null;
}) {
  const shownAt = useRef<number | null>(null);
  // Timed from the first frame the case is on screen.
  useEffect(() => {
    if (!current) return undefined;
    const frame = requestAnimationFrame((time) => {
      shownAt.current = time;
    });
    return () => cancelAnimationFrame(frame);
  }, [current]);

  const choices = useMemo(() => {
    if (!current) return [];
    if (practised.length <= ALL_CHOICES_UP_TO) return set.cases.filter((c) => practised.includes(c.id));
    return recognitionChoices(set, current.caseId, practised, SHORT_CHOICES).toSorted((a, b) => set.cases.indexOf(a) - set.cases.indexOf(b));
  }, [current, practised, set]);

  /** `time`: the click's timestamp, on the same clock as the frame the case showed in. */
  const answer = (caseId: string, time: number) => {
    if (shownAt.current === null) return;
    onAnswer(caseId, Math.round(time - shownAt.current));
    shownAt.current = null;
  };

  const correct = last && !last.attempt.failed ? formatTime(last.attempt.ms, precision) : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto px-4 py-4">
      <div className="h-44 w-64 shrink-0 sm:h-56 sm:w-80">
        {error ? <p className="text-error">{error}</p> : current ? <CasePicture set={set} scramble={current.scramble} scheme={scheme} /> : <span className="text-muted">Setting up a case…</span>}
      </div>
      <div className="h-5 text-sm text-success">{correct && `✓ ${correct}`}</div>
      <fieldset className="flex max-w-3xl flex-wrap justify-center gap-1.5">
        <legend className="sr-only">Which case is it?</legend>
        {choices.map((item) => (
          <button key={item.id} type="button" className="btn btn-sm min-w-14" onClick={(e) => answer(item.id, e.timeStamp)} disabled={!current}>{item.name}</button>
        ))}
      </fieldset>
    </div>
  );
}
