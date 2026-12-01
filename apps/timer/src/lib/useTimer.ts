"use client";

// The timer's state machine, driven by the space bar or a touch on the timer.
//
//   idle ──press──▶ holding ──(hold time)──▶ ready ──release──▶ running ──any key──▶ stopped ──release──▶ idle
//
// With inspection on, pressing and releasing in idle starts inspection first;
// then hold and release as usual. Times come from the input events'
// timestamps (performance.now's clock), not from screen frames.
//
// Like csTimer, a mouse click never starts anything (only the space bar, or a
// touch or pen on the timer); any key, click or touch stops a running solve.
// The space bar always belongs to the timer, even when a button or the event
// menu has focus, unless the person is typing in a text field.
//
// A solve only starts with a scramble to do (`canStart`), but a hold can begin
// without one: right after a solve is saved the next scramble can take a moment,
// and a hold begun then starts the solve if the scramble is there by the time
// the key or finger lets go. On a touch screen only the first finger down
// counts; others that land during a hold are ignored.
//
// With split timing (`splits` > 0), the first presses while running each end
// a step instead of stopping (see splits.ts in timer-core): the timer keeps
// running, and the press after the last split stops it.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { inspectionPenalty } from "@bengottschalk/timer-core/pad";
import type { Penalty, TimingMethod } from "@bengottschalk/timer-core/solve";

export type TimerPhase = "idle" | "inspecting" | "holding" | "ready" | "running" | "stopped";

export interface FinishedSolve {
  timeMs: number;
  penalty: Penalty;
  /** When each step but the last ended, from the start (empty without split timing). */
  splitsMs: number[];
  /** How much inspection was used, with inspection on (null without it, or from a phone that doesn't say). */
  inspectionMs?: number | null;
  startedAt: number;
  endedAt: number;
  /** What started the solve: the space bar or a touch on the screen. */
  timing: StartMethod;
}

/** The ways a solve timed on this screen, or by a paired phone, can start (hardware timers will add their own). */
export type StartMethod = Extract<TimingMethod, "keyboard" | "touch" | "phone-pads">;

interface Options {
  /** Whether the timer takes input at all (not while a dialog is open, say). */
  enabled: boolean;
  /** Whether there's a scramble to solve: inspection and solves only start then. */
  canStart: boolean;
  inspection: boolean;
  holdMs: number;
  /** How many presses while running end a step before the one that stops: the steps less one, or 0 for no splits. */
  splits: number;
  voice: boolean;
  /** Called the moment a solve starts (so the caller can note the scramble it started on). */
  onStart?: () => void;
  onFinish: (solve: FinishedSolve) => void;
}

export { inspectionPenalty };

/** Wall-clock time of a performance.now() timestamp. */
const wallClock = (perfTime: number) => Math.round(performance.timeOrigin + perfTime);

/** Stops any spoken callout, including one already queued. */
function hush() {
  try {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch {
    // Nothing to stop.
  }
}

/** Input types where the space bar doesn't type anything. */
const NON_TEXT_INPUTS = new Set(["button", "checkbox", "radio", "range", "color", "file", "submit", "reset", "image"]);

/** Whether the space bar would type a space here (so the timer leaves it alone). */
export function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
  return target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);
}

function speak(text: string) {
  try {
    if (!("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.1;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Voice callouts are a nicety; the countdown still shows.
  }
}

export function useTimer({ enabled, canStart, inspection, holdMs, splits, voice, onStart, onFinish }: Options) {
  const [phase, setPhase] = useState<TimerPhase>("idle");
  const phaseRef = useRef<TimerPhase>("idle");
  const startRef = useRef(0);
  const startMethodRef = useRef<StartMethod>("keyboard");
  const inspectionStartRef = useRef<number | null>(null);
  const splitsRef = useRef<number[]>([]);
  const pointerRef = useRef<number | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** When the current hold began (the press's timestamp). */
  const holdStartRef = useRef(0);
  const calloutTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [inspectionStartedAt, setInspectionStartedAt] = useState<number | null>(null);
  const [splitsMs, setSplitsMs] = useState<number[]>([]);
  // The latest options, read by the input handlers without re-binding them.
  // Updated before the browser can send more input, so a release always sees the scramble on screen.
  const optionsRef = useRef({ canStart, inspection, holdMs, splits, voice, onStart, onFinish });
  useLayoutEffect(() => {
    optionsRef.current = { canStart, inspection, holdMs, splits, voice, onStart, onFinish };
  }, [canStart, inspection, holdMs, splits, voice, onStart, onFinish]);

  const go = useCallback((next: TimerPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }, []);
  /** Cancels inspection's "8 seconds" and "12 seconds" callouts, including one being spoken. */
  const clearCallouts = useCallback(() => {
    const hadCallouts = calloutTimers.current.length > 0;
    calloutTimers.current.forEach(clearTimeout);
    calloutTimers.current = [];
    if (hadCallouts) hush();
  }, []);

  const beginInspection = useCallback((time: number) => {
    inspectionStartRef.current = time;
    setInspectionStartedAt(time);
    clearCallouts();
    if (optionsRef.current.voice) {
      calloutTimers.current = [
        setTimeout(() => speak("Eight seconds"), 8000),
        setTimeout(() => speak("Twelve seconds"), 12000),
      ];
    }
    go("inspecting");
  }, [go, clearCallouts]);

  const press = useCallback((time: number) => {
    const current = phaseRef.current;
    if (current === "running") {
      if (splitsRef.current.length < optionsRef.current.splits) {
        splitsRef.current = [...splitsRef.current, Math.round(time - startRef.current)];
        setSplitsMs(splitsRef.current);
        return;
      }
      const elapsed = Math.round(time - startRef.current);
      const inspected = inspectionStartRef.current === null ? null : startRef.current - inspectionStartRef.current;
      const penalty = inspected === null ? "none" : inspectionPenalty(inspected);
      go("stopped");
      clearCallouts();
      optionsRef.current.onFinish({
        timeMs: elapsed,
        penalty,
        splitsMs: splitsRef.current,
        inspectionMs: inspected === null ? null : Math.round(inspected),
        startedAt: wallClock(startRef.current),
        endedAt: wallClock(time),
        timing: startMethodRef.current,
      });
      return;
    }
    if (current === "idle") {
      if (optionsRef.current.inspection) return; // Inspection starts on release.
    } else if (current !== "inspecting") {
      return;
    }
    go("holding");
    holdStartRef.current = time;
    clearHold();
    holdTimer.current = setTimeout(() => {
      // Without a scramble yet the hold stays red; it turns green when one comes (see below).
      if (phaseRef.current === "holding" && optionsRef.current.canStart) go("ready");
    }, optionsRef.current.holdMs);
  }, [go, clearHold, clearCallouts]);

  const release = useCallback((time: number, method: StartMethod) => {
    // Whether the hold was long enough goes by the events' own times, not the hold timer: a busy page can
    // handle the release before the overdue timer has fired (or only after it fired, for a short hold).
    // And a solve needs a scramble: a hold let go before the next one came goes back to waiting.
    const options = optionsRef.current;
    let current = phaseRef.current;
    if (current === "holding" || current === "ready") current = options.canStart && time - holdStartRef.current >= options.holdMs ? "ready" : "holding";
    clearHold();
    if (current === "idle" && options.inspection) {
      if (options.canStart) beginInspection(time);
    } else if (current === "holding") {
      go(inspectionStartRef.current === null ? "idle" : "inspecting");
    } else if (current === "ready") {
      // Inspection is over: no callouts once the solve has started.
      clearCallouts();
      startRef.current = time;
      startMethodRef.current = method;
      splitsRef.current = [];
      setSplitsMs([]);
      setStartedAt(time);
      go("running");
      optionsRef.current.onStart?.();
    } else if (current === "stopped") {
      inspectionStartRef.current = null;
      setInspectionStartedAt(null);
      go("idle");
    }
  }, [beginInspection, go, clearHold, clearCallouts]);

  /** Ends a hold without starting anything (back to idle, or to inspection). */
  const disarm = useCallback(() => {
    clearHold();
    if (phaseRef.current === "holding" || phaseRef.current === "ready") go(inspectionStartRef.current === null ? "idle" : "inspecting");
  }, [go, clearHold]);

  /** Stops inspection or a solve without saving anything. */
  const cancel = useCallback(() => {
    clearHold();
    clearCallouts();
    inspectionStartRef.current = null;
    setInspectionStartedAt(null);
    go("idle");
  }, [go, clearHold, clearCallouts]);

  // A scramble that comes during a hold that's already long enough: ready to go.
  useEffect(() => {
    if (canStart && phaseRef.current === "holding" && performance.now() - holdStartRef.current >= optionsRef.current.holdMs) go("ready");
  }, [canStart, go]);

  useEffect(() => {
    if (!enabled) {
      // The release of a press in progress won't reach the timer now: don't leave it armed, or stuck on a stopped solve.
      pointerRef.current = null;
      disarm();
      if (phaseRef.current === "stopped") {
        inspectionStartRef.current = null;
        setInspectionStartedAt(null);
        go("idle");
      }
      return undefined;
    }
    const isSpace = (e: KeyboardEvent) => e.code === "Space";
    const typing = (e: Event) => isTextEntry(e.target);
    const dialogOpen = () => document.querySelector("dialog[open]") !== null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e) || dialogOpen()) return;
      if (e.repeat) {
        if (isSpace(e)) e.preventDefault();
        return;
      }
      const current = phaseRef.current;
      if (current === "running") {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        press(e.timeStamp);
        return;
      }
      if (e.code === "Escape" && current !== "idle") {
        e.preventDefault();
        cancel();
        return;
      }
      if (isSpace(e)) {
        e.preventDefault();
        press(e.timeStamp);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      // In a dialog the space bar works its controls as usual.
      if (typing(e) || (dialogOpen() && phaseRef.current === "idle")) return;
      const current = phaseRef.current;
      if (isSpace(e) || current === "stopped") {
        // Keeps a focused button, menu or checkbox from reacting to the space bar.
        if (isSpace(e)) e.preventDefault();
        release(e.timeStamp, "keyboard");
      }
    };
    // Switching away mid-press loses the key release: don't leave the timer armed.
    const onBlur = disarm;
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [enabled, press, release, cancel, disarm, go]);

  // Stop hold and callout timers if the component goes away mid-solve.
  useEffect(() => () => {
    clearHold();
    clearCallouts();
  }, [clearHold, clearCallouts]);

  // A touch that stops a solve brings the buttons back (OK/+2/DNF, delete, …) right under the finger, and the
  // phone then sends its tap to whatever is there. Swallow clicks until just after the finger lifts, so stopping
  // never does anything else.
  const swallowClickRef = useRef<{ until: number } | null>(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const swallow = swallowClickRef.current;
      if (!swallow) return;
      if (performance.now() > swallow.until) {
        swallowClickRef.current = null;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    // Capture phase, so it runs before any button's own handler.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  /** Pointer handlers for the timer area (touch screens, or clicking with a mouse). */
  const surfaceHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (!enabled || e.button !== 0) return;
      const running = phaseRef.current === "running";
      // A mouse click only stops a running solve; starting is for the space bar, or a touch or pen.
      if (e.pointerType === "mouse" && !running) return;
      // Buttons and fields on the timer screen work as usual, except that any touch stops a running solve.
      // The Cancel button shown during inspection does its own thing; touching it must not start a hold.
      if (e.target instanceof Element && e.target.closest("[data-timer-cancel]")) return;
      const onControl = e.target instanceof Element && e.target.closest("button, a, input, textarea, select, label, summary, details");
      if (onControl && !running) return;
      // Nor do touches on the stats cards and other areas marked off from the timer (they only stop a running solve).
      if (!running && e.target instanceof Element && e.target.closest("[data-timer-ignore]")) return;
      // Only the first finger down counts: another landing mid-hold (or while the stopping finger is still down) is
      // ignored, so the solve starts when the first one lifts. Any touch still stops a running solve, but one
      // that would only end a step needs the last finger lifted first, so two fingers landing together end one step.
      const splitting = running && splitsRef.current.length < optionsRef.current.splits;
      if (pointerRef.current !== null && (!running || splitting)) return;
      pointerRef.current = e.pointerId;
      // This touch stops the solve: its click (sent after the finger lifts) mustn't reach a button.
      if (running) swallowClickRef.current = { until: Number.POSITIVE_INFINITY };
      // Keep getting this pointer's release even if the thumb slides off the timer.
      e.currentTarget.setPointerCapture?.(e.pointerId);
      press(e.timeStamp);
    },
    onPointerUp: (e: React.PointerEvent) => {
      // Only the release of a press the timer took counts (not a click on a button).
      if (pointerRef.current !== e.pointerId) return;
      pointerRef.current = null;
      // The click follows the lift almost at once; swallow clicks for a moment after it.
      if (swallowClickRef.current) swallowClickRef.current = { until: performance.now() + 500 };
      // Only touch and pen start solves (a mouse click only stops one).
      if (enabled) release(e.timeStamp, "touch");
    },
    onPointerCancel: (e: React.PointerEvent) => {
      if (pointerRef.current !== e.pointerId) return;
      pointerRef.current = null;
      disarm();
    },
  };

  return { phase, startedAt, inspectionStartedAt, splitsMs, surfaceHandlers, cancel };
}
