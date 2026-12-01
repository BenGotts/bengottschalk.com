"use client";

// Competition simulation: one round of any event, run as at a competition.
// The round's scrambles are made when it starts and fixed; each gets one
// attempt, with WCA inspection for events that have it (whatever the timer's
// own setting), and after each attempt the result is "signed" (a +2 or DNF
// can be added, as a judge would, but nothing can be redone). Then an
// optional wait while the scrambler brings the next cube, until the round
// ends: all attempts done, the cutoff missed, or a cumulative time limit
// used up. Its solves go into the event's "Competition sim" session (see
// lib/sim.ts), so they stay out of Main's stats unless that's merged.
//
// The round's logic is timer-core's (competitionSim.ts); this screen only
// times attempts, saves them, and keeps the round under way on this device.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { FaArrowLeft, FaFlagCheckered, FaMedal } from "react-icons/fa6";
import { isTimerEvent, timerEvent } from "@bengottschalk/timer-core/events";
import {
  attemptCount, defaultFormat, roundPresets, roundProgress, roundTitle, withTimeLimit, type AttemptInput, type SimRoundConfig,
} from "@bengottschalk/timer-core/competitionSim";
import { mainSessionId, sessionSolves, type TimerSession } from "@bengottschalk/timer-core/sessions";
import type { Penalty, Solve, TimingMethod } from "@bengottschalk/timer-core/solve";
import { formatTime, type ParsedTime, type Precision } from "@bengottschalk/timer-core/time";
import { uuidv7 } from "@bengottschalk/timer-core/id";
import { confirmAction } from "@/lib/confirm";
import { addSolve, db, getMeta, setMeta } from "@/lib/db";
import { DEFAULT_STORED, migrateSettings, settingsForEvent, splitStepsFor, type StoredSettings } from "@/lib/settings";
import { splitFields } from "@bengottschalk/timer-core/splits";
import { generateMultiBlindScrambles, generateScramble } from "@/lib/scrambles";
import {
  cutoffText, ensureSimSession, formatAttempt, loadRound, loadSetup, randomWaitMs, storeRound, storeSetup, timeLimitText, WAIT_PRESETS,
  type SavedRound, type SimSetup,
} from "@/lib/sim";
import { useEventSolves } from "@/lib/useEventSolves";
import { useTimer, type FinishedSolve } from "@/lib/useTimer";
import { AccountSession } from "../Account";
import ConfirmDialog from "../ConfirmDialog";
import EventPicker from "../EventPicker";
import FmcPanel, { type FmcResult } from "../FmcPanel";
import NumberField from "../NumberField";
import ScrambleImage from "../ScrambleImage";
import TimeDisplay from "../TimeDisplay";
import TypingEntry from "../TypingEntry";
import RoundResultCard from "./RoundResultCard";
import RoundSetup from "./RoundSetup";
import SimHistory from "./SimHistory";

/** An attempt just finished, waiting to be signed. */
interface Pending {
  timeMs: number;
  /** From inspection (or typed); the person can add to it. */
  penalty: Penalty;
  /** When each step but the last ended (split timing), empty without it. */
  splitsMs: number[];
  /** How much inspection was used, when timed with inspection. */
  inspectionMs?: number | null;
  startedAt: number;
  endedAt: number | null;
  timing: TimingMethod;
}

const NO_SESSIONS: TimerSession[] = [];
/** The time now, for timestamps set from event handlers. */
const clock = () => Date.now();

/** The round settings to start from for an event: the last used, or its first ready-made round. */
function initialConfig(setup: SimSetup | null, eventId: string): SimRoundConfig {
  const saved = setup?.configs[eventId];
  if (saved) return saved;
  const preset = roundPresets(eventId)[0];
  return preset ? { ...preset.config, eventId, cubes: timerEvent(eventId).kind === "multi-blind" ? 4 : undefined } : { eventId, roundTypeId: "1", format: defaultFormat(eventId), cutoff: null, timeLimit: null };
}

/** Whole seconds as `m:ss`. */
const countdown = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function SimApp({ authEnabled }: { authEnabled: boolean }) {
  const [stored, setStored] = useState<StoredSettings>(DEFAULT_STORED);
  const [eventId, setEventIdState] = useState<string | null>(null);
  const [setup, setSetup] = useState<SimSetup | null>(null);
  const [round, setRoundState] = useState<SavedRound | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [now, setNow] = useState(() => clock());

  // Settings, the event (from the link, or the timer's last one), the last round settings and any round under way.
  useEffect(() => {
    void (async () => {
      const [settings, lastEvent, savedSetup, savedRound] = await Promise.all([getMeta<unknown>("settings", null), getMeta<string>("event", "333"), loadSetup(), loadRound()]);
      const fromLink = new URLSearchParams(window.location.search).get("event");
      setStored(migrateSettings(settings));
      setSetup(savedSetup);
      setRoundState(savedRound);
      setEventIdState(savedRound && !savedRound.finishedAt ? savedRound.config.eventId : fromLink && isTimerEvent(fromLink) ? fromLink : lastEvent);
    })();
  }, []);

  const activeEventId = eventId ?? "333";
  const event = timerEvent(activeEventId);
  const settings = useMemo(() => settingsForEvent(stored, activeEventId), [stored, activeEventId]);
  const splitSteps = useMemo(() => splitStepsFor(settings, activeEventId), [settings, activeEventId]);
  const config = setup ? initialConfig(setup, activeEventId) : null;

  const setRound = useCallback((next: SavedRound | null) => {
    setRoundState(next);
    void storeRound(next);
  }, []);
  const setEventId = (next: string) => {
    setEventIdState(next);
    void setMeta("event", next);
  };
  const setConfig = (next: SimRoundConfig) => {
    if (!setup) return;
    const updated = { ...setup, configs: { ...setup.configs, [activeEventId]: next } };
    setSetup(updated);
    void storeSetup(updated);
  };
  const setWait = (waitId: string) => {
    if (!setup) return;
    const updated = { ...setup, waitId };
    setSetup(updated);
    void storeSetup(updated);
  };

  // The round shown is the one under way, or the last one finished for this event.
  const shownRound = round && round.config.eventId === activeEventId ? round : null;
  const live = shownRound !== null && shownRound.finishedAt === null;
  const progress = shownRound ? roundProgress(shownRound.config, shownRound.attempts) : null;
  const attemptNumber = live && progress?.next ? progress.next : null;
  const scramble = attemptNumber ? shownRound!.scrambles[attemptNumber - 1] : null;
  const waiting = live && shownRound.waitUntil !== null && shownRound.waitUntil > now;

  // A clock for the wait's countdown.
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => setNow(clock()), 250);
    return () => clearInterval(id);
  }, [waiting]);

  const allSolves = useEventSolves(activeEventId);
  const sessions = useLiveQuery(() => db.sessions.where("eventId").equals(activeEventId).toArray(), [activeEventId]) ?? NO_SESSIONS;
  const historySolves: readonly Solve[] = allSolves;
  const practice = useMemo(() => {
    const main = sessions.find((s) => s.id === mainSessionId(activeEventId));
    return main ? sessionSolves(main, sessions, historySolves).filter((s) => !s.sim && s.source === "home") : [];
  }, [sessions, historySolves, activeEventId]);

  const start = async () => {
    if (!config || !setup) return;
    setStarting(true);
    setError(null);
    try {
      const count = attemptCount(config.format);
      const cubes = config.cubes ?? 2;
      const scrambles = event.kind === "multi-blind"
        ? await Promise.all(Array.from({ length: count }, async () => (await generateMultiBlindScrambles(cubes)).join("\n")))
        : await Promise.all(Array.from({ length: count }, () => generateScramble(activeEventId)));
      const session = await ensureSimSession(activeEventId);
      setPending(null);
      setRound({
        roundId: uuidv7(),
        config: { ...config, eventId: activeEventId, cubes: event.kind === "multi-blind" ? cubes : undefined },
        sessionId: session.id,
        scrambles,
        attempts: [],
        wait: WAIT_PRESETS.find((p) => p.id === setup.waitId)?.range ?? null,
        waitUntil: null,
        startedAt: clock(),
        finishedAt: null,
        withdrawn: false,
      });
    } catch (e) {
      console.error("Couldn't start the round", e);
      setError("Couldn't make the round's scrambles. Try again.");
    } finally {
      setStarting(false);
    }
  };

  /** Saves the attempt (as the time limit leaves it) and moves the round on. */
  const record = async (attempt: AttemptInput, details: { scramble: string; memoMs: number | null; splits?: Solve["splits"]; inspectionMs: number | null; startedAt: number; endedAt: number | null; timing: TimingMethod; entry: Solve["entry"] }) => {
    if (!shownRound || !attemptNumber) return;
    const counted = withTimeLimit(shownRound.config, shownRound.attempts, attempt);
    const solve = await addSolve({
      eventId: activeEventId,
      sessionId: shownRound.sessionId,
      timeMs: counted.timeMs,
      penalty: counted.penalty,
      fmc: counted.fmc,
      multi: counted.multi,
      ...details,
      sim: { roundId: shownRound.roundId, attempt: attemptNumber, round: shownRound.config },
    });
    const attempts = [...shownRound.attempts, { ...counted, solveId: solve.id }];
    const after = roundProgress(shownRound.config, attempts);
    const at = clock();
    setNow(at);
    setRound({
      ...shownRound,
      attempts,
      finishedAt: after.ended ? at : null,
      waitUntil: !after.ended && shownRound.wait ? at + randomWaitMs(shownRound.wait) : null,
    });
  };

  const sign = (pendingAttempt: Pending, penalty: Penalty, multi: { solved: number; attempted: number } | null) => {
    if (!scramble) return;
    setPending(null);
    void record(
      { eventId: activeEventId, timeMs: pendingAttempt.timeMs, penalty, fmc: null, multi },
      { scramble, ...splitFields(activeEventId, splitSteps, pendingAttempt.splitsMs, pendingAttempt.timeMs), inspectionMs: pendingAttempt.inspectionMs ?? null, startedAt: pendingAttempt.startedAt, endedAt: pendingAttempt.endedAt, timing: pendingAttempt.timing, entry: pendingAttempt.timing === "typed" ? "typed" : "timer" },
    );
  };

  const saveFmc = (result: FmcResult) => {
    void record(
      { eventId: activeEventId, timeMs: result.timeMs, penalty: result.dnf ? "dnf" : "none", fmc: { solution: result.solution, moves: result.moves, ...(result.notes.trim() ? { notes: result.notes } : {}) }, multi: null },
      { scramble: result.scramble, memoMs: null, splits: null, inspectionMs: null, startedAt: result.startedAt, endedAt: result.startedAt + result.timeMs, timing: "typed", entry: "typed" },
    );
  };

  const onFinish = useCallback((finished: FinishedSolve) => setPending({ ...finished }), []);
  const typing = settings.entry === "typing";
  const usesTimer = event.kind !== "fewest-moves" && !typing;
  const timer = useTimer({
    enabled: usesTimer && attemptNumber !== null && !waiting && pending === null,
    canStart: scramble !== null,
    // Inspection as at a competition: always, for the events that have it.
    inspection: event.inspection,
    holdMs: settings.holdMs,
    splits: splitSteps ? splitSteps.length - 1 : 0,
    voice: settings.inspectionVoice,
    onFinish,
  });
  const phase = timer.phase;
  const solving = phase === "running" || phase === "inspecting" || phase === "holding" || phase === "ready";

  const saveTyped = (time: ParsedTime) => setPending({ timeMs: time.ms, penalty: time.penalty, splitsMs: [], startedAt: clock(), endedAt: null, timing: "typed" });

  const withdraw = async () => {
    if (!shownRound) return;
    const confirmed = await confirmAction({
      title: "Withdraw from this round?",
      message: "The attempts you've done stay saved. The rest won't be made, as at a competition.",
      confirmLabel: "Withdraw",
      danger: true,
    });
    if (confirmed) {
      setPending(null);
      setRound({ ...shownRound, finishedAt: clock(), withdrawn: true, waitUntil: null });
    }
  };

  if (eventId === null || !config || !setup) return <div className="min-h-dvh" />;

  const count = shownRound ? attemptCount(shownRound.config.format) : 0;
  const scrambleImage = settings.showScrambleImage && event.puzzleId && scramble && event.kind === "time" && !waiting ? (
    <div className="mx-auto h-32 w-48"><ScrambleImage puzzleId={event.puzzleId} scramble={scramble} scheme={settings.scheme} /></div>
  ) : null;
  const rules = shownRound ? [cutoffText(shownRound.config) && `Cutoff: ${cutoffText(shownRound.config)}`, timeLimitText(shownRound.config) && `Time limit: ${timeLimitText(shownRound.config)}`].filter(Boolean) : [];

  return (
    <div data-solving={solving} className="flex min-h-dvh flex-col">
      <header className="focus-fade flex shrink-0 flex-wrap items-center gap-3 border-b border-base-300 bg-base-200 px-3 py-2">
        <Link href="/" className="btn btn-ghost btn-sm"><FaArrowLeft aria-hidden /> Timer</Link>
        <h1 className="flex items-center gap-2 font-semibold"><FaMedal className="text-primary" aria-hidden /> Competition simulation</h1>
        <div className="ml-auto">{!live && <EventPicker eventId={activeEventId} onChange={setEventId} />}</div>
      </header>

      <main
        className={`flex flex-1 flex-col ${live && usesTimer ? "touch-surface" : ""}`}
        {...(live && usesTimer ? timer.surfaceHandlers : {})}
      >
        {live && shownRound ? (
          <div className="flex flex-1 flex-col items-center gap-4 px-4 py-4">
            <div className="focus-fade flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">{roundTitle(shownRound.config)}</span>
              <span className="text-muted">{rules.join(" · ")}</span>
              {progress?.timeLeftMs !== null && progress?.timeLeftMs !== undefined && <span className="timer-digits text-muted">{formatTime(progress.timeLeftMs)} left</span>}
            </div>

            {/* Where the round stands: attempts done and to come. */}
            <ol className="focus-fade grid w-full max-w-md gap-2 text-center" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }} data-timer-ignore>
              {Array.from({ length: count }, (_, i) => {
                const done = shownRound.attempts[i];
                const current = i + 1 === attemptNumber;
                return (
                  // oxlint-disable-next-line react/no-array-index-key
                  <li key={i} className={`rounded-field px-1 py-1.5 ${current ? "bg-primary/15 ring-1 ring-primary" : "bg-base-200"}`}>
                    <span className="block text-xs text-muted">{i + 1}</span>
                    <span className="timer-digits text-sm">{done ? formatAttempt(done, settings.precision) : current ? "now" : "–"}</span>
                  </li>
                );
              })}
            </ol>

            {waiting ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center" data-timer-ignore>
                <p className="text-muted">The scrambler is bringing your cube for attempt {attemptNumber}.</p>
                <p className="timer-digits text-6xl font-medium">{countdown(shownRound.waitUntil! - now)}</p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRound({ ...shownRound, waitUntil: null })}>Skip the wait</button>
              </div>
            ) : event.kind === "fewest-moves" ? (
              <div className="w-full max-w-3xl flex-1">
                <FmcPanel key={attemptNumber} scramble={scramble} error={null} puzzleId={event.puzzleId} scheme={settings.scheme} showImage={settings.showScrambleImage} onSave={saveFmc} disabled={false} />
              </div>
            ) : (
              <>
                <section className="focus-fade w-full max-w-4xl text-center" aria-label="Scramble">
                  <p className={`scramble-text whitespace-pre-line text-balance ${event.id === "minx" || event.kind === "multi-blind" || event.id.startsWith("6") || event.id.startsWith("7") ? "text-sm" : "text-lg sm:text-xl"}`}>{scramble}</p>
                </section>
                {scrambleImage && <div className="focus-fade">{scrambleImage}</div>}
                <div className="flex flex-1 flex-col items-center justify-center gap-3">
                  {pending ? (
                    <JudgeStep key={attemptNumber} eventId={activeEventId} pending={pending} cubes={shownRound.config.cubes ?? 0} precision={settings.precision} onSign={sign} />
                  ) : typing ? (
                    <TypingEntry precision={settings.precision} onSave={saveTyped} disabled={false} />
                  ) : (
                    <>
                      <TimeDisplay phase={phase} startedAt={timer.startedAt} inspectionStartedAt={timer.inspectionStartedAt} steps={splitSteps} splitsMs={timer.splitsMs} lastResult={null} precision={settings.precision} hideRunningTime={settings.hideRunningTime} />
                      <p className="focus-fade h-6 text-sm text-muted">{phase === "idle" && (event.inspection ? "Press space (or touch) to start inspection" : "Hold space (or touch), then let go")}</p>
                    </>
                  )}
                </div>
              </>
            )}

            <div className="focus-fade" data-timer-ignore>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void withdraw()} disabled={solving}><FaFlagCheckered aria-hidden /> Withdraw</button>
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6">
            {shownRound && (
              <section className="space-y-3">
                <RoundResultCard config={shownRound.config} attempts={shownRound.attempts} precision={settings.precision} withdrawn={shownRound.withdrawn} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void start()} disabled={starting}>{starting ? "Making scrambles…" : "Another round like this"}</button>
                  <button type="button" className="btn btn-sm" onClick={() => setRound(null)}>Change the round</button>
                </div>
              </section>
            )}
            {!shownRound && (
              <section className="space-y-3">
                <h2 className="text-lg font-semibold">New round · {event.name}</h2>
                <RoundSetup eventId={activeEventId} config={config} onConfigChange={setConfig} waitId={setup.waitId} onWaitChange={setWait} onStart={() => void start()} starting={starting} />
              </section>
            )}
            {error && <p className="text-error">{error}</p>}
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">History · {event.name}</h2>
              <SimHistory eventId={activeEventId} solves={historySolves} practice={practice} precision={settings.precision} />
              <p className="text-xs text-muted">Simulated attempts are kept in the “Competition sim” temporary session, out of Main’s stats. To count them in Main, merge that session from the timer’s sessions list.</p>
            </section>
          </div>
        )}
      </main>

      {authEnabled && <AccountSession />}
      <ConfirmDialog />
    </div>
  );
}

/** Signing the scorecard: the time as stopped, any penalty the judge would give, and (Multi-Blind) the cubes solved. */
function JudgeStep({ eventId, pending, cubes, precision, onSign }: {
  eventId: string;
  pending: Pending;
  cubes: number;
  precision: Precision;
  onSign: (pending: Pending, penalty: Penalty, multi: { solved: number; attempted: number } | null) => void;
}) {
  const [penalty, setPenalty] = useState<Penalty>(pending.penalty);
  const [solved, setSolved] = useState(cubes);
  const [valid, setValid] = useState(true);
  const multiBlind = timerEvent(eventId).kind === "multi-blind";
  const multi = multiBlind ? { solved, attempted: cubes } : null;
  const shown = formatAttempt({ eventId, timeMs: pending.timeMs, penalty, fmc: null, multi }, precision);
  const choices: { value: Penalty; label: string }[] = [{ value: "none", label: "OK" }, { value: "+2", label: "+2" }, { value: "dnf", label: "DNF" }];

  return (
    <form className="flex flex-col items-center gap-4" data-timer-ignore onSubmit={(e) => { e.preventDefault(); if (valid) onSign(pending, penalty, multi); }}>
      <div className="timer-digits text-[clamp(3rem,14vw,8rem)] font-medium leading-none">{shown}</div>
      {pending.penalty !== "none" && pending.timing !== "typed" && <p className="text-sm text-warning">Inspection: {pending.penalty === "dnf" ? "over 17 seconds, DNF" : "over 15 seconds, +2"}</p>}
      {multiBlind && (
        <label className="flex items-center gap-2 text-sm">
          Solved
          <NumberField className="w-20" value={solved} min={0} max={cubes} onChange={setSolved} onValidity={setValid} aria-label="Cubes solved" />
          of {cubes}
        </label>
      )}
      <fieldset className="join" aria-label="Penalty">
        {choices.map((choice) => (
          <button key={choice.value} type="button" aria-pressed={penalty === choice.value} className={`btn join-item btn-sm ${penalty === choice.value ? "btn-secondary" : ""}`} onClick={() => setPenalty(choice.value)}>{choice.label}</button>
        ))}
      </fieldset>
      <button type="submit" className="btn btn-primary" disabled={!valid}>Sign the scorecard</button>
      <p className="max-w-xs text-center text-xs text-muted">Once signed, the attempt is final.</p>
    </form>
  );
}
