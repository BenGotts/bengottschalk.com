"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { FaArrowLeft, FaArrowRight, FaChartSimple, FaCodeBranch, FaFlagCheckered, FaGear, FaListUl, FaMobileScreen, FaPen, FaXmark, FaPlus, FaRegCopy, FaStar, FaStopwatch, FaTrophy } from "react-icons/fa6";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { acceptsSolves, isMainSession, mainSessionId, reachesGoal, sessionSolves, updateSessionSolves, type SessionView, type TimerSession } from "@bengottschalk/timer-core/sessions";
import { solveValue, type Solve, type TimingMethod } from "@bengottschalk/timer-core/solve";
import { DEFAULT_AVERAGES, isNewBest, rollingAverages, uniqueSpecs, updateRolling, updateStats, type AverageSpec, type RollingState, type StatsState } from "@bengottschalk/timer-core/stats";
import { localDate, sotdByEventDay, sotdKey, sotdReplaceQuestion, type SotdDetails, type SotdMark } from "@bengottschalk/timer-core/sotd";
import type { ParsedTime } from "@bengottschalk/timer-core/time";
import { caseStepsFor, type CaseExtra, type CaseStep } from "@bengottschalk/timer-core/cases/sets";
import { TIMER_NAME, WCA_ID as OWNER_WCA_ID } from "@bengottschalk/content/site";
import { confirmSolveDeletion } from "@/lib/confirm";
import { useCarriedMemo, updateFiltered, updateMapped, type Mapped } from "@/lib/carry";
import { useEventSolves } from "@/lib/useEventSolves";
import { addSolve, db, deleteSolve, ensureMainSession, getMeta, setMeta, setSolveCase, setSotd, updateSolve } from "@/lib/db";
import { collEntryFor, colorsForEvent, crossEntryFor, DEFAULT_STORED, migrateSettings, screenAverageSpecs, setGlobal, settingsForEvent, type StoredSettings } from "@/lib/settings";
import { sevenSimulPictureAlg, sevenSimulScramble, sevenSimulSteps } from "@/lib/clockSimul";
import { generateMultiBlindScrambles } from "@/lib/scrambles";
import { formatSolve } from "@/lib/format";
import { megaminxLines } from "@/lib/scrambleLines";
import { useScramble } from "@/lib/useScramble";
import { useTimer, type FinishedSolve } from "@/lib/useTimer";
import { usePhonePad } from "@/lib/pad/usePhonePad";
import { usePadInvite, useTouchDevice } from "@/lib/pad/account";
import { useCompetitionResults } from "@/lib/wca/useCompetitionResults";
import { CompetitionResultsContext } from "@/lib/wca/competitionResultsContext";
import AverageDialog, { type AverageView } from "./AverageDialog";
import CasePicker from "./CasePicker";
import CaseStats from "./CaseStats";
import CurrentAverages from "./CurrentAverages";
import CustomScrambleDialog from "./CustomScrambleDialog";
import EventPicker from "./EventPicker";
import SourceFilter, { type SourceFilterValue } from "./SourceFilter";
import FmcPanel, { type FmcResult } from "./FmcPanel";
import ImportDialog from "./ImportDialog";
import ConfirmDialog from "./ConfirmDialog";
import LastSolveActions from "./LastSolveActions";
import Modal from "./Modal";
import MultiBlindSetup from "./MultiBlindSetup";
import NumberField from "./NumberField";
import PhonePadDialog from "./pad/PhonePadDialog";
import ScrambleImage from "./ScrambleImage";
import ClippedScramble from "./ClippedScramble";
import ScreenStats from "./ScreenStats";
import SessionsDialog from "./SessionsDialog";
import SevenSimulDialog from "./SevenSimulDialog";
import { SessionSummaryDialog } from "./SessionSummary";
import { EndSessionDialog, StartSessionDialog } from "./TemporarySession";
import SettingsDialog, { SettingsPanel } from "./SettingsDialog";
import { AccountButton, useSignedInWcaId, AccountSession, UnsyncedSolvesDialog } from "./Account";
import SolveDialog from "./SolveDialog";
import SolveList from "./SolveList";
import SotdList from "./SotdList";
import StatsPanel from "./StatsPanel";
import TimeDisplay from "./TimeDisplay";
import TypingEntry from "./TypingEntry";

type Dialog = "sessions" | "settings" | "import" | "start-temporary" | "summary" | "scramble" | "custom-scramble" | "seven-simul" | "phone" | null;
/** Which screen a phone shows (wide screens show the timer and the side panel together, and settings in a dialog). */
type MobileView = "timer" | "solves" | "stats" | "sotd" | "settings";

const MOBILE_TABS: { view: MobileView; label: string; icon: React.ReactNode }[] = [
  { view: "timer", label: "Timer", icon: <FaStopwatch aria-hidden /> },
  { view: "solves", label: "Solves", icon: <FaListUl aria-hidden /> },
  { view: "stats", label: "Stats", icon: <FaChartSimple aria-hidden /> },
  { view: "sotd", label: "Solve of the Day", icon: <FaStar aria-hidden /> },
  { view: "settings", label: "Settings", icon: <FaGear aria-hidden /> },
];

// Stable fallbacks while live queries load, so memos don't recompute every render.
const NO_SESSIONS: TimerSession[] = [];
const NO_SOLVES: Solve[] = [];
const NO_MARKS: SotdMark[] = [];
const NO_IDS = new Set<string>();
const MEAN_OF_3: AverageSpec = { kind: "mean", size: 3 };
const AVERAGE_OF_5: AverageSpec = { kind: "average", size: 5 };

/** `authEnabled`: whether signing in with WCA is set up on this server (otherwise the timer is local-only). */
export default function TimerApp({ authEnabled }: { authEnabled: boolean }) {
  // All saved settings: for all events, and each event's own (see lib/settings.ts).
  const [storedSettings, setStoredSettings] = useState<StoredSettings>(DEFAULT_STORED);
  const [eventId, setEventIdState] = useState<string | null>(null);
  const [sessionIds, setSessionIds] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<Dialog>(null);
  const [openSolveId, setOpenSolveId] = useState<string | null>(null);
  const [averageView, setAverageView] = useState<AverageView | null>(null);
  // The temporary session whose end-of-session choice is due: shown once the timer is idle.
  const [endFor, setEndFor] = useState<string | null>(null);
  const [tab, setTab] = useState<"solves" | "sotd">("solves");
  const [view, setView] = useState<MobileView>("timer");
  const [mbldCubes, setMbldCubes] = useState(2);
  const [mbldScrambles, setMbldScrambles] = useState<string[] | null>(null);
  const [mbldGenerating, setMbldGenerating] = useState(false);
  /** A finished Multi-Blind attempt waiting for how many cubes were solved: timed, or typed in. */
  const [pendingMulti, setPendingMulti] = useState<(Omit<FinishedSolve, "timing" | "endedAt"> & { endedAt: number | null; timing: TimingMethod }) | null>(null);
  const [sourceFilter, setSourceFilter] = useState<SourceFilterValue>("all");
  /** The solve the last-layer case picker is asking about (a setting): the one just done, until the next starts. */
  const [casePromptId, setCasePromptId] = useState<string | null>(null);
  const competitionResults = useCompetitionResults();

  // Restore settings and the last event and sessions used on this device.
  useEffect(() => {
    void (async () => {
      const [saved, lastEvent, savedSessions] = await Promise.all([
        getMeta<unknown>("settings", null),
        getMeta<string>("event", "333"),
        getMeta<Record<string, string>>("sessions", {}),
      ]);
      setStoredSettings(migrateSettings(saved));
      setSessionIds(savedSessions);
      setEventIdState(lastEvent);
    })();
  }, []);

  const activeEventId = eventId ?? "333";
  const event = timerEvent(activeEventId);
  // The settings in effect for this event (its own values over the ones for all events).
  const settings = useMemo(() => settingsForEvent(storedSettings, activeEventId), [storedSettings, activeEventId]);
  /** Scramble picture colors for any event (a solve's details can be from another event). */
  const colorsFor = useCallback((id: string) => colorsForEvent(storedSettings, id), [storedSettings]);

  useEffect(() => {
    if (eventId) void ensureMainSession(eventId);
  }, [eventId]);

  // Callbacks handed to the panels and dialogs keep their identity, so a timer phase change (which re-renders
  // this component) doesn't re-render the solve list, stats and dialogs, which are memoized.
  const setSettings = useCallback((next: StoredSettings) => {
    setStoredSettings(next);
    void setMeta("settings", next);
  }, []);
  const setEventId = useCallback((next: string) => {
    setEventIdState(next);
    void setMeta("event", next);
  }, []);
  const closeDialog = useCallback(() => setDialog(null), []);
  const openImport = useCallback(() => setDialog("import"), []);
  const openStartTemporary = useCallback(() => setDialog("start-temporary"), []);
  const openSolveOf = useCallback((solve: Solve) => setOpenSolveId(solve.id), []);
  const closeSolve = useCallback(() => setOpenSolveId(null), []);
  const closeAverage = useCallback(() => setAverageView(null), []);
  const closeEnd = useCallback(() => setEndFor(null), []);
  const selectSession = useCallback((sessionId: string) => {
    setSessionIds((current) => {
      const next = { ...current, [activeEventId]: sessionId };
      void setMeta("sessions", next);
      return next;
    });
  }, [activeEventId]);

  const sessions = useLiveQuery(() => db.sessions.where("eventId").equals(activeEventId).toArray(), [activeEventId]) ?? NO_SESSIONS;
  // Kept in memory and patched as solves change, rather than read again after every save (see useEventSolves).
  const allSolves = useEventSolves(activeEventId);
  const marks = useLiveQuery(() => db.sotdMarks.toArray(), []) ?? NO_MARKS;

  const main = sessions.find((s) => s.id === mainSessionId(activeEventId)) ?? null;
  const current: TimerSession | null = sessions.find((s) => s.id === sessionIds[activeEventId] && s.deletedAt === null) ?? main;

  // What's worked out from the solves carries over from last time when a save just added one, so a save costs
  // the same however many solves there are (anything else, like an edit or a delete, works it all out again).
  const sessionViewState = useCarriedMemo<SessionView | null>(
    (previous) => (current ? updateSessionSolves(previous, current, sessions, allSolves) : null),
    [current, sessions, allSolves],
  );
  const sessionView = sessionViewState?.view ?? NO_SOLVES;
  // Competition attempts count in stats like any solve, unless the filter leaves them (or home solves) out.
  const filtered = useCarriedMemo<{ filter: SourceFilterValue; mapped: Mapped<Solve, Solve> }>(
    (previous) => ({
      filter: sourceFilter,
      mapped: sourceFilter === "all"
        ? { from: sessionView, to: sessionView }
        : updateFiltered(previous?.filter === sourceFilter ? previous.mapped : null, sessionView, (s) => s.source === sourceFilter),
    }),
    [sessionView, sourceFilter],
  );
  const viewSolves = filtered.mapped.to;
  // Shortcuts act on the latest solve done here (competition attempts are read-only).
  const lastHomeSolve = useMemo(() => sessionView.findLast((s) => s.source === "home" && s.sessionId === current?.id) ?? null, [sessionView, current]);
  const values = useCarriedMemo<Mapped<Solve, number>>((previous) => updateMapped(previous, viewSolves, solveValue), [viewSolves]).to;
  // The averages the timer screen shows (a setting), worked out along with the usual ones.
  const screenSpecs = useMemo(() => screenAverageSpecs(settings, event.format), [settings, event.format]);
  const stats = useCarriedMemo<StatsState>((previous) => updateStats(previous, values, uniqueSpecs(DEFAULT_AVERAGES, screenSpecs)), [values, screenSpecs]).stats;
  // The solve list's running average: mo3 for mean-of-3 events, ao5 for the rest.
  const rollingSpec = event.format === "mo3" ? MEAN_OF_3 : AVERAGE_OF_5;
  const rolling = useCarriedMemo<RollingState>((previous) => updateRolling(previous, values, rollingSpec), [values, rollingSpec]).rolling;
  // Solve of the Day is only for the site owner's account (it feeds their Solve of the Day videos).
  const sotdEnabled = useSignedInWcaId() === OWNER_WCA_ID;
  const sotdMap = useMemo(() => sotdByEventDay(marks), [marks]);
  const sotdSolveIds = useMemo(() => (sotdEnabled ? new Set(sotdMap.values()) : NO_IDS), [sotdEnabled, sotdMap]);
  const mobileTabs = sotdEnabled ? MOBILE_TABS : MOBILE_TABS.filter((item) => item.view !== "sotd");
  // Signing out (or into another account) while on the SOTD screen goes back to the solves.
  const shownView: MobileView = view === "sotd" && !sotdEnabled ? "solves" : view;
  const shownTab = tab === "sotd" && !sotdEnabled ? "solves" : tab;

  // A temporary session's own solves, for its goal: a branch shows only its own, so that's its view. (Main has no
  // goal, so its count isn't needed.)
  const ownCount = current && !isMainSession(current) ? sessionView.length : 0;
  const writable = current !== null && acceptsSolves(current);
  const scramble = useScramble(activeEventId);
  const lastSolve = viewSolves.at(-1) ?? null;
  const usesTimer = event.kind !== "fewest-moves" && settings.entry === "timer";
  const scrambleText = event.kind === "multi-blind" ? (mbldScrambles ? mbldScrambles.join("\n") : null) : scramble.scramble;

  // The cross and COLL (after OLL 21–27) only when asked for; their stats whenever they're asked for or any solve here has one.
  const askCross = crossEntryFor(settings, activeEventId);
  const askColl = collEntryFor(settings, activeEventId);
  const caseSteps = caseStepsFor(activeEventId, { cross: askCross, coll: askColl });
  const askCases = settings.caseEntry && caseSteps.length > 0;
  const taggedSets = useMemo(() => new Set(viewSolves.flatMap((solve) => solve.cases?.map((entry) => entry.set) ?? [])), [viewSolves]);
  const caseStatsSteps = caseStepsFor(activeEventId, { cross: askCross || taggedSets.has("cross"), coll: askColl || taggedSets.has("coll") });
  const save = useCallback(async (input: Parameters<typeof addSolve>[0]) => {
    const saved = await addSolve(input);
    setCasePromptId(askCases ? saved.id : null);
    if (event.kind === "multi-blind") setMbldScrambles(null);
    else scramble.next();
    // The solve that completes a temporary session brings up its end (once the timer is idle).
    if (current && reachesGoal(current, ownCount + 1)) setEndFor(current.id);
  }, [event.kind, scramble, current, ownCount, askCases]);

  // The scramble a space bar or touch solve started on: the one saved with it, even if the scramble shown changes.
  const startedScramble = useRef<string | null>(null);
  const onStart = useCallback(() => {
    startedScramble.current = scrambleText;
    // The next solve closes the case picker (it's hidden from inspection on); what was picked is already saved.
    setCasePromptId(null);
  }, [scrambleText]);

  const onFinish = useCallback((finished: FinishedSolve) => {
    // A phone's solve started on the scramble shown when it began (the phone can't start without one).
    const solved = finished.timing === "phone-pads" ? scrambleText : startedScramble.current ?? scrambleText;
    startedScramble.current = null;
    if (!current || !solved) return;
    if (event.kind === "multi-blind") {
      setPendingMulti(finished);
      return;
    }
    void save({ eventId: activeEventId, sessionId: current.id, ...finished, scramble: solved, fmc: null, multi: null, entry: "timer" });
  }, [activeEventId, current, event.kind, save, scrambleText]);

  const timerReady = usesTimer && writable && scrambleText !== null && pendingMulti === null;
  // Right after a save the next scramble can take a moment. The space bar and touch keep listening meanwhile (a
  // hold begun then starts once the scramble is there); only with no scramble coming (Multi-Blind's not made yet,
  // or making one failed) are they off, leaving the space bar to the page's buttons.
  const scrambleComing = event.kind === "multi-blind" ? mbldScrambles !== null : scramble.error === null;
  // A phone used as stackmat pads: it times the solve and its result is saved like any other.
  const pad = usePhonePad({
    state: {
      eventId: activeEventId,
      eventName: event.name,
      inspection: settings.inspection && event.inspection,
      holdMs: settings.holdMs,
      memoSplit: settings.bldMemoSplit && event.blindfolded,
      precision: settings.precision,
      scramble: scrambleText,
      puzzleId: event.kind === "multi-blind" ? null : event.puzzleId ?? null,
      scheme: settings.scheme,
      canStart: timerReady,
    },
    onFinish,
  });
  // On a phone signed in to the same account: a computer waiting for a phone offers to use this one.
  const touchDevice = useTouchDevice();
  const { invite } = usePadInvite(authEnabled && touchDevice && pad.available);
  const [declinedInvite, setDeclinedInvite] = useState<string | null>(null);
  const shownInvite = invite && invite.code !== declinedInvite ? invite : null;
  const timer = useTimer({
    enabled: usesTimer && writable && scrambleComing && pendingMulti === null && !pad.busy && dialog === null && openSolveId === null && averageView === null,
    canStart: scrambleText !== null,
    inspection: settings.inspection && event.inspection,
    holdMs: settings.holdMs,
    memoSplit: settings.bldMemoSplit && event.blindfolded,
    voice: settings.inspectionVoice,
    onStart,
    onFinish,
  });
  // While the phone is mid-solve, the screen shows its phase and time instead of the space bar's.
  const shown = pad.busy ? pad.view : timer;
  const phase = shown.phase;
  const solving = phase === "running" || phase === "inspecting" || phase === "holding" || phase === "ready";
  const cancelSolve = pad.busy ? pad.cancel : timer.cancel;

  const saveTyped = (time: ParsedTime) => {
    if (!current || !scrambleText) return;
    const now = Date.now();
    // Multi-Blind still needs how many cubes were solved.
    if (event.kind === "multi-blind") {
      setPendingMulti({ timeMs: time.ms, penalty: time.penalty, memoMs: null, startedAt: now, endedAt: null, timing: "typed" });
      return;
    }
    void save({ eventId: activeEventId, sessionId: current.id, timeMs: time.ms, penalty: time.penalty, scramble: scrambleText, startedAt: now, endedAt: null, memoMs: null, fmc: null, multi: null, entry: "typed", timing: "typed" });
  };

  const saveFmc = (result: FmcResult) => {
    if (!current) return;
    void save({
      eventId: activeEventId, sessionId: current.id, timeMs: result.timeMs, penalty: result.dnf ? "dnf" : "none", scramble: result.scramble,
      startedAt: result.startedAt, endedAt: result.startedAt + result.timeMs, memoMs: null,
      fmc: { solution: result.solution, moves: result.moves, ...(result.notes.trim() ? { notes: result.notes } : {}) }, multi: null, entry: "typed", timing: "typed",
    });
  };

  const saveMulti = (solved: number) => {
    if (!pendingMulti || !current || !mbldScrambles) return;
    const overLimit = pendingMulti.timeMs > Math.min(mbldScrambles.length, 6) * 600_000;
    void save({ eventId: activeEventId, sessionId: current.id, ...pendingMulti, penalty: overLimit ? "dnf" : pendingMulti.penalty, scramble: mbldScrambles.join("\n"), fmc: null, multi: { solved, attempted: mbldScrambles.length }, entry: pendingMulti.timing === "typed" ? "typed" : "timer" });
    setPendingMulti(null);
  };

  const makeMultiScrambles = async () => {
    setMbldGenerating(true);
    try {
      setMbldScrambles(await generateMultiBlindScrambles(mbldCubes));
    } finally {
      setMbldGenerating(false);
    }
  };

  // Keyboard shortcuts for the last solve, when the timer is idle (and Escape stops the phone's solve, like the space bar's).
  const { busy: padBusy, cancel: padCancel } = pad;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (padBusy && e.code === "Escape") {
        e.preventDefault();
        padCancel();
        return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey || phase !== "idle" || document.querySelector("dialog[open]")) return;
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      const last = lastHomeSolve;
      const actions: Record<string, () => void> = {
        Digit1: () => last && void updateSolve(last.id, { penalty: "none" }),
        Digit2: () => last && void updateSolve(last.id, { penalty: "+2" }),
        Digit3: () => last && void updateSolve(last.id, { penalty: "dnf" }),
        KeyS: () => {
          if (!last || !sotdEnabled) return;
          const day = localDate(last.startedAt);
          const marked = sotdMap.get(sotdKey(last.eventId, day));
          if (marked === last.id) void setSotd(last.eventId, day, null);
          else if (!marked || confirm(sotdReplaceQuestion(last.eventId, "today"))) void setSotd(last.eventId, day, last.id);
        },
        KeyZ: () => {
          if (!last) return;
          void (async () => {
            if (await confirmSolveDeletion(last, settings.precision)) await deleteSolve(last.id);
          })();
        },
        KeyN: () => scramble.next(),
      };
      const action = actions[e.code];
      if (action) {
        e.preventDefault();
        action();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, padBusy, padCancel, lastHomeSolve, sotdMap, sotdEnabled, scramble, settings.precision]);

  const openSolve = useMemo(() => (openSolveId === null ? null : allSolves.find((s) => s.id === openSolveId) ?? null), [allSolves, openSolveId]);
  const openSolveReadOnly = openSolve ? !sessions.some((s) => s.id === openSolve.sessionId && acceptsSolves(s)) : true;

  const sotdDetails = useCallback((solve: Solve): SotdDetails => {
    const session = sessions.find((s) => s.id === solve.sessionId);
    const viewOf = session && session.status === "merged" && main ? main : session;
    const list = viewOf ? sessionSolves(viewOf, sessions, allSolves) : [solve];
    const index = Math.max(0, list.findIndex((s) => s.id === solve.id));
    const upTo = list.slice(0, index + 1).map(solveValue);
    return {
      solve,
      ao5: rollingAverages(upTo, { kind: "average", size: 5 }).at(-1) ?? null,
      ao12: rollingAverages(upTo, { kind: "average", size: 12 }).at(-1) ?? null,
      wasPersonalBest: isNewBest(upTo),
      sessionName: `${event.name} · ${session && !isMainSession(session) ? session.name : "Main"}`,
    };
  }, [sessions, main, allSolves, event.name]);

  const openFromSotd = useCallback((solve: Solve) => {
    if (solve.eventId !== activeEventId) setEventId(solve.eventId);
    setView("solves");
    setOpenSolveId(solve.id);
  }, [activeEventId, setEventId]);

  const openAverage = useCallback((spec: AverageSpec, end: number) => setAverageView({ spec, end }), []);
  const openRollingAverage = useCallback((end: number) => setAverageView({ spec: rollingSpec, end }), [rollingSpec]);
  const openSolveAt = useCallback((index: number) => {
    const solve = viewSolves[index];
    if (solve) setOpenSolveId(solve.id);
  }, [viewSolves]);
  // The buttons under the time act on the solve the time shows, when it was done here.
  const actionSolve = lastSolve && lastSolve.id === lastHomeSolve?.id && writable ? lastSolve : null;

  const lastResult = lastSolve ? formatSolve(lastSolve, settings.precision) : null;
  // isNewBest(values), from the stats: the best single is the latest (ties keep the earlier one as best).
  const bestSingle = stats.count >= 2 && stats.bestIndex === stats.count - 1;
  const newBest = phase === "idle" && bestSingle;
  const goalReached = current && !isMainSession(current) && current.status === "active" && current.goal !== null && ownCount >= current.goal;
  const temporary = current && !isMainSession(current) ? current : null;
  // Never in the middle of a solve: it waits until the timer is idle again.
  const endOpen = temporary !== null && endFor === temporary.id && temporary.status === "active" && phase === "idle";
  const backToMain = useCallback(() => {
    setEndFor(null);
    if (main) selectSession(main.id);
  }, [main, selectSession]);
  const onStartedTemporary = useCallback((session: TimerSession) => {
    setDialog(null);
    selectSession(session.id);
  }, [selectSession]);
  const { setCustom: setCustomScramble } = scramble;
  const applyCustomScramble = useCallback((text: string) => {
    setCustomScramble(text);
    setDialog(null);
  }, [setCustomScramble]);
  const scheme = useMemo(() => colorsFor(activeEventId), [colorsFor, activeEventId]);
  // Only for the solve just done here, while it's still the latest (not after a delete or switching events).
  const casePromptSolve = casePromptId !== null && lastHomeSolve?.id === casePromptId && askCases ? lastHomeSolve : null;
  const closeCasePrompt = useCallback(() => setCasePromptId(null), []);
  const pickCase = useCallback((step: CaseStep, key: string | null, extra?: CaseExtra) => {
    if (!casePromptSolve) return;
    // A pick that can't go with the other layer's case clears that one (the picker only offers ones that can).
    void setSolveCase(casePromptSolve.id, step, key, extra);
  }, [casePromptSolve]);
  // Clock can be shown as 7-simul in the solver's pin order. The WCA scramble (the same position) is still what's
  // saved and sent to a phone; the picture shows the side facing the solver when their 7-simul scramble is done.
  const sevenSimul = event.id === "clock" && settings.clockSevenSimul;
  const shownScramble = useMemo(
    () => (scramble.scramble && sevenSimul ? sevenSimulScramble(scramble.scramble, settings.clockPinOrder) ?? scramble.scramble : scramble.scramble),
    [scramble.scramble, sevenSimul, settings.clockPinOrder],
  );
  const pictureScramble = scramble.scramble && sevenSimul ? sevenSimulPictureAlg(scramble.scramble, settings.clockPinOrder) : scramble.scramble;
  const setSevenSimul = useCallback((on: boolean, pinOrder: string) => {
    setSettings(setGlobal(setGlobal(storedSettings, "clockSevenSimul", on), "clockPinOrder", pinOrder));
    setDialog(null);
  }, [setSettings, storedSettings]);

  if (eventId === null) return <div className="min-h-dvh" />;

  const scrambleImage = settings.showScrambleImage && event.puzzleId && scramble.scramble && event.kind !== "multi-blind" && event.kind !== "fewest-moves" ? (
    <ScrambleImage puzzleId={event.puzzleId} scramble={pictureScramble ?? scramble.scramble} scheme={settings.scheme} />
  ) : null;
  /** The scramble picture as a button that opens it large. */
  const enlargeButton = (size: string) => (
    <button
      type="button"
      className={`${size} block cursor-zoom-in rounded-field`}
      onClick={(e) => { e.currentTarget.blur(); setDialog("scramble"); }}
      aria-label="Enlarge the scramble picture"
      title="Enlarge"
    >
      {/* The picture itself ignores taps, so the whole button takes them. */}
      <div className="pointer-events-none h-full w-full">{scrambleImage}</div>
    </button>
  );

  // The event picker and session controls: in the sidebar on wide screens, in the header on phones.
  const eventControls = (
    <>
      <EventPicker eventId={activeEventId} onChange={setEventId} />
      <button type="button" className="btn btn-sm min-w-0" onClick={() => setDialog("sessions")}>
        <FaCodeBranch aria-hidden /> <span className="truncate">{temporary ? temporary.name : "Main"}</span>
        {temporary && <span className="timer-digits text-muted">{temporary.goal === null ? ownCount : `${ownCount} / ${temporary.goal}`}</span>}
      </button>
      {!temporary && main && (
        <button type="button" className="btn btn-sm btn-ghost shrink-0" onClick={() => setDialog("start-temporary")} aria-label="New temporary session">
          <FaPlus aria-hidden /> <span className="hidden sm:inline">Temporary session</span>
        </button>
      )}
      {temporary?.status === "active" && (
        <button type="button" className="btn btn-sm btn-ghost shrink-0" onClick={() => setEndFor(temporary.id)}>
          <FaFlagCheckered aria-hidden /> End<span className="hidden sm:inline"> session</span>
        </button>
      )}
    </>
  );

  return (
    <CompetitionResultsContext.Provider value={competitionResults}>
    <div data-solving={solving} className="flex h-dvh flex-col">
      {/* Phones: the title, account and settings on one line, the event and session on the next. Wide screens: the event and session are at the top of the sidebar. */}
      <header className="focus-fade flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-base-300 bg-base-200 px-3 py-2 lg:h-14 lg:flex-nowrap lg:py-0">
        <h1 className="order-1 text-base font-semibold">
          <Link href="/" className="flex items-center gap-2">
            <FaStopwatch className="text-primary" aria-hidden /> {TIMER_NAME}
          </Link>
        </h1>
        {/* Phones have no sidebar, so the event and session stay in the header. */}
        <div className="order-3 flex w-full min-w-0 items-center gap-2 lg:hidden">{eventControls}</div>
        <div className="order-2 ml-auto flex items-center gap-1 lg:order-3">
          {pad.available && (
            <button type="button" className="btn btn-ghost btn-sm gap-1.5" onClick={() => setDialog("phone")} aria-label={pad.connected ? "Phone timer: connected" : "Use phone as timer"} title="Use phone as timer">
              <FaMobileScreen className="size-4" aria-hidden />
              {pad.code && <span className={`size-2 rounded-full ${pad.connected ? "bg-success" : "bg-warning"}`} aria-hidden />}
            </button>
          )}
          {authEnabled && <AccountButton />}
          {/* Wide screens only: phones have a Settings tab. */}
          <button type="button" className="btn btn-ghost btn-sm btn-square hidden lg:inline-flex" onClick={() => setDialog("settings")} aria-label="Settings"><FaGear className="size-4" aria-hidden /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main
          className={`relative min-h-0 flex-1 flex-col lg:order-2 lg:flex ${shownView === "timer" ? "flex" : "hidden"} ${usesTimer && writable ? "touch-surface" : ""}`}
          {...(usesTimer ? timer.surfaceHandlers : {})}
        >
          {!writable && current && (
            <div className="focus-fade mx-3 mt-3 alert alert-soft">
              <span>“{current.name}” was {current.status === "merged" ? "merged into Main" : current.status} and is read-only.</span>
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm" onClick={() => setDialog("summary")}>Summary</button>
                {main && <button type="button" className="btn btn-sm" onClick={() => selectSession(main.id)}>Back to Main</button>}
              </div>
            </div>
          )}
          {shownInvite && (
            <div className="focus-fade mx-3 mt-3 alert alert-info alert-soft" data-timer-ignore data-testid="pad-invite">
              <FaMobileScreen className="size-5 shrink-0" aria-hidden />
              <span>Your computer ({shownInvite.computer}) is waiting to use this phone as stackmat pads.</span>
              <div className="flex gap-2">
                <Link href={`/pad?code=${shownInvite.code}`} className="btn btn-primary btn-sm">Connect</Link>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeclinedInvite(shownInvite.code)}>Not now</button>
              </div>
            </div>
          )}
          {goalReached && (
            <div className="focus-fade mx-3 mt-3 alert alert-success alert-soft">
              <span>Goal reached: {ownCount}/{current.goal} solves.</span>
              <button type="button" className="btn btn-sm" onClick={() => setEndFor(current.id)}>End session</button>
            </div>
          )}

          {/* The scramble and, on phones, its picture. Usually this wrapper steps aside (`contents`): the picture
              goes between the time and the stats (its `order`). Short phones have no room for that, so the
              picture sits beside the scramble instead, in a row as tall as the picture. */}
          <div className="contents short-phone:flex short-phone:h-[calc(var(--spacing-scramble-picture)+--spacing(3))] short-phone:shrink-0">
          {/* FMC keeps its scramble hidden until the attempt starts, then shows it in its own panel.
              When space is short (phones, or a long scramble on a low window) the scramble gives way: what doesn't fit
              is cut off, and tapping it opens the full scramble. */}
          {event.kind !== "fewest-moves" && <section className={`focus-fade flex max-h-[30dvh] min-h-20 min-w-0 shrink flex-col px-4 pt-3 text-center short-phone:max-h-none short-phone:flex-1 short-phone:pr-2 lg:max-h-none ${event.kind === "multi-blind" ? "overflow-y-auto" : ""}`} aria-label="Scramble">
            {event.kind === "multi-blind" ? (
              <MultiBlindSetup cubes={mbldCubes} onCubesChange={setMbldCubes} scrambles={mbldScrambles} generating={mbldGenerating} onGenerate={() => void makeMultiScrambles()} scheme={scheme} />
            ) : (
              <>
                {/* The buttons sit above the scramble, so they stay put whatever its length. */}
                <div className="mb-1 flex shrink-0 items-center justify-center gap-1">
                  <button type="button" className="btn btn-ghost btn-sm btn-square" onClick={scramble.previous} disabled={!scramble.canGoBack} aria-label="Previous scramble" title="Previous scramble"><FaArrowLeft aria-hidden /></button>
                  <button type="button" className="btn btn-ghost btn-sm btn-square" onClick={() => shownScramble && void navigator.clipboard.writeText(shownScramble)} aria-label="Copy scramble" title="Copy scramble"><FaRegCopy aria-hidden /></button>
                  <button type="button" className="btn btn-ghost btn-sm btn-square" onClick={() => setDialog("custom-scramble")} aria-label="Enter a scramble" title="Enter a scramble"><FaPen aria-hidden /></button>
                  <button type="button" className="btn btn-ghost btn-sm btn-square" onClick={scramble.next} aria-label="Next scramble" title="Next scramble (N)"><FaArrowRight aria-hidden /></button>
                  {event.id === "clock" && (
                    <button type="button" className={`btn btn-sm ${sevenSimul ? "btn-soft btn-primary" : "btn-ghost"}`} onClick={() => setDialog("seven-simul")} aria-label="7-simul scrambles" title="7-simul scrambles">7-simul</button>
                  )}
                  {scramble.custom && <span className="badge badge-soft badge-sm">Entered</span>}
                </div>
                <ClippedScramble onShowAll={() => setDialog("scramble")}>
                  <p className={`scramble-text mx-auto max-w-4xl text-balance ${event.id === "minx" || event.id.startsWith("6") || event.id.startsWith("7") ? "text-sm" : "text-lg sm:text-xl"}`}>
                    {scramble.error ?? (shownScramble ? <ScrambleText scramble={shownScramble} eventId={event.id} /> : <span className="text-muted">Making a scramble…</span>)}
                  </p>
                </ClippedScramble>
              </>
            )}
          </section>}

          {/* Phones: the scramble picture, centred in the space between the time and the stats, or beside the
              scramble on short phones. Its size follows the screen's height, never the scramble's length. */}
          {scrambleImage && (
            <div className="focus-fade order-1 box-content flex h-scramble-picture shrink-0 items-center justify-center px-3 pb-2 short-phone:w-[calc(var(--spacing-scramble-picture)*1.4)] short-phone:pt-3 short-phone:pb-0 short-phone:pl-0 lg:hidden">
              {enlargeButton("h-full max-h-40 w-full max-w-56")}
            </div>
          )}
          </div>

          {/* During inspection: a way out of an accidental start without saving anything (Escape does the same).
              It sits at the top, over the faded scramble, away from where thumbs land to stop the timer. Once the solve
              is running it goes away, so the screen shows only the time and any touch or key stops the solve. */}
          {usesTimer && phase === "inspecting" && (
            <button
              type="button"
              data-timer-cancel
              className="btn btn-outline btn-lg absolute top-4 left-1/2 z-10 h-14 min-w-56 -translate-x-1/2 gap-3 border-2 bg-base-100 text-lg lg:top-8"
              onClick={cancelSolve}
            >
              <FaXmark className="size-5" aria-hidden /> Cancel solve <kbd className="kbd kbd-xs hidden lg:inline-flex">Esc</kbd>
            </button>
          )}

          {/* The time, centred in the space the scramble and picture leave. With a picture it never shrinks below
              its content (the scramble gives way instead), so it can't spill over the scramble. */}
          <div className={`flex flex-1 flex-col items-center justify-center gap-1 px-4 py-4 [@media(max-height:700px)]:py-1 ${scrambleImage ? "min-h-auto" : "min-h-0"}`}>
            {event.kind === "fewest-moves" ? (
              <FmcPanel scramble={scramble.scramble} error={scramble.error} puzzleId={event.puzzleId} scheme={settings.scheme} showImage={settings.showScrambleImage} onSave={saveFmc} disabled={!writable} />
            ) : settings.entry === "typing" ? (
              <>
                <TypingEntry precision={settings.precision} onSave={saveTyped} disabled={!writable || !scrambleText} />
                <div className="focus-fade mt-2"><LastSolveActions solve={actionSolve} sotdByEventDay={sotdMap} sotdEnabled={sotdEnabled} precision={settings.precision} /></div>
              </>
            ) : (
              <>
                <TimeDisplay
                  phase={phase}
                  startedAt={shown.startedAt}
                  inspectionStartedAt={shown.inspectionStartedAt}
                  memoMs={shown.memoMs}
                  lastResult={lastResult}
                  precision={settings.precision}
                  hideRunningTime={settings.hideRunningTime}
                />
                <p className="focus-fade h-6 text-sm">
                  {phase === "idle" && lastSolve?.competition ? <span className="text-ink-gold"><FaTrophy className="inline align-[-2px]" aria-hidden /> {lastSolve.competition.competitionName}</span>
                    : newBest ? <span className="font-medium text-accent">New best single</span>
                    : event.kind === "multi-blind" && !mbldScrambles ? <span className="text-muted">Make scrambles to start</span>
                    : phase === "idle" && !actionSolve && <span className="text-muted">{pad.connected ? "Both hands on your phone’s pads (or use the space bar)" : settings.inspection && event.inspection ? "Press space (or touch the timer) to inspect" : "Hold space (or touch the timer), then let go"}</span>}
                </p>
                <div className={`focus-fade ${phase === "idle" ? "" : "invisible"}`}>
                  <LastSolveActions solve={actionSolve} sotdByEventDay={sotdMap} sotdEnabled={sotdEnabled} precision={settings.precision} />
                </div>
              </>
            )}
            <div className="focus-fade lg:mt-3" data-timer-ignore><CurrentAverages eventId={activeEventId} format={event.format} specs={screenSpecs} stats={stats} solves={viewSolves} precision={settings.precision} onOpenAverage={openAverage} onOpenSolve={openSolveAt} /></div>
          </div>

          {/* After a solve: its last-layer cases (a setting), over the bottom of the timer screen. Not a dialog, so
              the timer still starts the next solve, which closes it. */}
          {casePromptSolve && phase === "idle" && (
            <div className="focus-fade absolute inset-x-2 bottom-2 z-10 flex max-h-[60%] flex-col rounded-box border border-base-300 bg-base-200 p-3 shadow-lg lg:inset-x-auto lg:right-4 lg:bottom-4 lg:max-h-[48%] lg:w-[24.5rem]" data-timer-ignore>
              <CasePicker key={casePromptSolve.id} steps={caseSteps} cases={casePromptSolve.cases} scheme={scheme} onPick={pickCase} onClose={closeCasePrompt} />
            </div>
          )}

          {/* Wide screens: the scramble picture at the bottom right. Phones: the stats across the full width (wide screens have them in the sidebar). */}
          <div className="focus-fade order-2 flex shrink-0 flex-col gap-2 px-3 pb-3">
            {scrambleImage && <div className="hidden self-end lg:block">{enlargeButton("h-40 w-56")}</div>}
            <ScreenStats eventId={activeEventId} format={event.format} stats={stats} specs={screenSpecs} solves={viewSolves} precision={settings.precision} onOpenAverage={openAverage} onOpenSolve={openSolveAt} />
          </div>
        </main>

        <aside className={`focus-fade min-h-0 flex-1 flex-col gap-3 border-base-300 p-3 lg:order-1 lg:flex lg:w-80 lg:flex-none lg:border-r ${shownView === "timer" || shownView === "settings" ? "hidden" : "flex"}`}>
          <div className="hidden min-w-0 flex-wrap items-center gap-2 lg:flex">{eventControls}</div>
          <div className={`lg:block ${shownView === "solves" || shownView === "stats" ? "" : "hidden"}`}>
            <SourceFilter value={sourceFilter} onChange={setSourceFilter} wcaId={competitionResults.wcaId} />
          </div>
          <div className={`lg:block ${shownView === "stats" ? "" : "hidden"}`}>
            <StatsPanel eventId={activeEventId} format={event.format} stats={stats} solves={viewSolves} precision={settings.precision} onOpenAverage={openAverage} onOpenSolve={openSolveAt} />
            {caseStatsSteps.length > 0 && <CaseStats eventId={activeEventId} steps={caseStatsSteps} solves={viewSolves} precision={settings.precision} scheme={scheme} asking={settings.caseEntry} />}
          </div>
          {/* Only worth tabs when there's Solve of the Day to switch to. */}
          <div role="tablist" className={`tabs tabs-box tabs-sm hidden ${sotdEnabled ? "lg:flex" : ""}`}>
            <button type="button" role="tab" className={`tab grow ${shownTab === "solves" ? "tab-active" : ""}`} aria-selected={shownTab === "solves"} onClick={() => setTab("solves")}>Solves</button>
            {sotdEnabled && <button type="button" role="tab" className={`tab grow ${tab === "sotd" ? "tab-active" : ""}`} aria-selected={tab === "sotd"} onClick={() => setTab("sotd")}>Solve of the Day</button>}
          </div>
          {/* On phones the bottom tabs pick the list; on wide screens the tabs above do. */}
          <div className={`min-h-0 flex-1 overflow-hidden ${shownView === "solves" ? "block" : "hidden"} ${shownTab === "solves" ? "lg:block" : "lg:hidden"}`} role="tabpanel">
            <SolveList
              eventId={activeEventId}
              solves={viewSolves}
              rolling={rolling}
              rollingLabel={event.format === "mo3" ? "mo3" : "ao5"}
              sotdSolveIds={sotdSolveIds}
              precision={settings.precision}
              onOpen={openSolveOf}
              onOpenAverage={openRollingAverage}
            />
          </div>
          <div className={`min-h-0 flex-1 overflow-y-auto ${shownView === "sotd" ? "block" : "hidden"} ${shownTab === "sotd" ? "lg:block" : "lg:hidden"}`} role="tabpanel">
            <SotdList eventId={activeEventId} precision={settings.precision} onOpen={openFromSotd} />
          </div>
        </aside>

        {/* Phones: settings as a screen of their own that scrolls by itself (the page never does).
            `relative` keeps their screen-reader-only labels inside it, so they can't stretch the page. */}
        {shownView === "settings" && (
          <section className="focus-fade relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-6 lg:hidden" aria-labelledby="settings-heading">
            <h2 id="settings-heading" className="mb-4 text-lg font-semibold">Settings</h2>
            <SettingsPanel stored={storedSettings} eventId={activeEventId} onChange={setSettings} onImportCsTimer={openImport} authEnabled={authEnabled} />
          </section>
        )}
      </div>

      <nav className={`focus-fade grid shrink-0 ${mobileTabs.length === 5 ? "grid-cols-5" : "grid-cols-4"} border-t border-base-300 bg-base-200 pb-[env(safe-area-inset-bottom)] lg:hidden`} aria-label="Screens">
        {mobileTabs.map((item) => (
          <button
            key={item.view}
            type="button"
            className={`flex flex-col items-center gap-0.5 py-2 text-xs ${shownView === item.view ? "text-primary" : "text-muted"}`}
            aria-current={shownView === item.view ? "page" : undefined}
            onClick={() => setView(item.view)}
          >
            <span className="text-base">{item.icon}</span>
            {item.view === "sotd" ? "SOTD" : item.label}
          </button>
        ))}
      </nav>

      {main && current && (
        <SessionsDialog
          open={dialog === "sessions"}
          onClose={closeDialog}
          main={main}
          sessions={sessions}
          solves={allSolves}
          currentId={current.id}
          onSelect={selectSession}
          precision={settings.precision}
          onStartTemporary={openStartTemporary}
          onOpenSolve={openSolveOf}
        />
      )}
      {main && (
        <StartSessionDialog
          open={dialog === "start-temporary"}
          onClose={closeDialog}
          main={main}
          onStarted={onStartedTemporary}
        />
      )}
      {main && (
        <EndSessionDialog
          session={endOpen ? temporary : null}
          onClose={closeEnd}
          main={main}
          sessions={sessions}
          solves={allSolves}
          precision={settings.precision}
          onEnded={backToMain}
          onOpenSolve={openSolveOf}
        />
      )}
      {current && dialog === "summary" && (
        <SessionSummaryDialog
          open
          onClose={() => setDialog(null)}
          name={current.name}
          eventId={activeEventId}
          solves={sessionView}
          precision={settings.precision}
          onOpenSolve={(s) => setOpenSolveId(s.id)}
        />
      )}
      <SettingsDialog open={dialog === "settings"} onClose={closeDialog} stored={storedSettings} eventId={activeEventId} onChange={setSettings} onImportCsTimer={openImport} authEnabled={authEnabled} />
      <ImportDialog open={dialog === "import"} onClose={closeDialog} />
      <PhonePadDialog open={dialog === "phone"} onClose={() => setDialog(null)} pad={pad} />
      {authEnabled && (
        <>
          <AccountSession />
          <UnsyncedSolvesDialog />
        </>
      )}
      <AverageDialog view={averageView} onClose={closeAverage} eventId={activeEventId} solves={viewSolves} precision={settings.precision} onOpenSolve={openSolveOf} />
      <CustomScrambleDialog
        open={dialog === "custom-scramble"}
        eventId={activeEventId}
        scheme={scheme}
        onClose={closeDialog}
        onUse={applyCustomScramble}
      />
      <SevenSimulDialog
        open={dialog === "seven-simul"}
        enabled={settings.clockSevenSimul}
        pinOrder={settings.clockPinOrder}
        scramble={event.id === "clock" ? scramble.scramble : null}
        onClose={closeDialog}
        onSave={setSevenSimul}
      />
      <Modal open={dialog === "scramble"} onClose={() => setDialog(null)} title="Scramble" wide>
        {/* The full scramble, then its picture: opened from a cut-off scramble or from the picture. */}
        {scramble.scramble && event.kind !== "fewest-moves" && (
          <div className="space-y-3">
            <p className="scramble-text text-center text-sm"><ScrambleText scramble={shownScramble ?? scramble.scramble} eventId={event.id} /></p>
            {scrambleImage && event.puzzleId && (
              <div className="h-[min(60dvh,28rem)] w-full">
                <ScrambleImage puzzleId={event.puzzleId} scramble={pictureScramble ?? scramble.scramble} scheme={settings.scheme} />
              </div>
            )}
          </div>
        )}
      </Modal>
      {/* Opens above whichever dialog asked (native dialogs stack in the order they open). */}
      <ConfirmDialog />
      <SolveDialog solve={openSolve} onClose={closeSolve} precision={settings.precision} sotdByEventDay={sotdMap} sotdEnabled={sotdEnabled} sotdDetails={sotdDetails} readOnly={openSolveReadOnly} colorsFor={colorsFor} />
      <Modal open={pendingMulti !== null} onClose={() => setPendingMulti(null)} title="How many did you solve?">
        <MultiResultForm attempted={mbldScrambles?.length ?? 0} onSave={saveMulti} />
      </Modal>
    </div>
    </CompetitionResultsContext.Provider>
  );
}

/**
 * The scramble. Megaminx gets a line per WCA line, each ending with its U or U' move.
 * Square-1 never breaks a line inside a move like "(1, -3) /".
 */
function ScrambleText({ scramble, eventId }: { scramble: string; eventId: string }) {
  if (eventId === "minx") {
    // Index keys are fine: the lines of one scramble never reorder.
    // Each line's text shrinks to fit the box (`cqw`), down to 11px; a box too narrow even for that (short phones) wraps.
    return (
      <span className="@container block">
        {/* oxlint-disable-next-line react/no-array-index-key */}
        {megaminxLines(scramble).map((line, i) => (
          <span key={i} className="block text-[clamp(0.6875rem,3.8cqw,0.875rem)]">
            {/* Never break inside a move: browsers would after the hyphens in "D--". */}
            {/* oxlint-disable-next-line react/no-array-index-key */}
            {line.split(" ").map((move, j) => <Fragment key={j}>{j > 0 && " "}<span className="whitespace-nowrap">{move}</span></Fragment>)}
          </span>
        ))}
      </span>
    );
  }
  if (eventId === "clock") {
    // 7-simul: never break inside a step like "dl 3+/2-".
    const steps = sevenSimulSteps(scramble);
    // oxlint-disable-next-line react/no-array-index-key
    return steps ? steps.map((step, i) => <Fragment key={i}>{i > 0 && " "}<span className="whitespace-nowrap">{step}</span></Fragment>) : scramble;
  }
  if (!scramble.includes("(")) return scramble;
  return (scramble.match(/[^/]+\/?|\//g) ?? [scramble]).map((part, i) => (
    // Index keys are fine: the parts of one scramble never reorder.
    // oxlint-disable-next-line react/no-array-index-key
    <Fragment key={i}><span className="whitespace-nowrap">{part.trim()}</span>{" "}</Fragment>
  ));
}

function MultiResultForm({ attempted, onSave }: { attempted: number; onSave: (solved: number) => void }) {
  const [solved, setSolved] = useState(attempted);
  const [valid, setValid] = useState(true);
  return (
    <form className="flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(solved); }}>
      <label htmlFor="mbld-solved">
        <span className="mb-1 block text-sm text-muted">Solved out of {attempted}</span>
        <NumberField id="mbld-solved" className="w-28" value={solved} min={0} max={attempted} onChange={setSolved} onValidity={setValid} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!valid}>Save</button>
    </form>
  );
}
