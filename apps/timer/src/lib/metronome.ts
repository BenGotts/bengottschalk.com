// Plays pacing during a solve with Web Audio: metronome clicks and the
// target time's cues. Sounds are scheduled on the audio clock a little ahead
// of time (the usual lookahead scheduler), so they keep a steady beat however
// busy the page is; a timer only tops up the schedule.
//
// Beat 0 falls on the solve's start (its performance.now() timestamp, from
// the input event or the phone), mapped onto the audio clock. Browsers only
// let audio play after a key press or touch: `unlockAudio` is called from
// those (see usePacing), so the first solve's clicks aren't silent.

import { beatsBetween, targetCueTimes } from "@bengottschalk/timer-core/pacing";
import type { PacingSettings } from "./pacing";

/** How far ahead sounds are scheduled, and how often the schedule is topped up. */
const LOOKAHEAD_MS = 120;
const TICK_MS = 25;
/** A beat this late when the schedule first runs (the solve started a moment ago) still plays at once. */
const LATE_OK_MS = 40;

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (context) return context;
  try {
    if (typeof window.AudioContext !== "function") return null;
    context = new AudioContext({ latencyHint: "interactive" });
  } catch {
    // No Web Audio here: pacing is silent (the bar still shows).
    return null;
  }
  return context;
}

/** Lets audio play: call from a key press or touch. */
export function unlockAudio(): void {
  const ctx = audio();
  if (ctx && ctx.state !== "running") void ctx.resume().catch(() => undefined);
}

interface Tone {
  frequency: number;
  /** Seconds. */
  duration: number;
  type: OscillatorType;
  gain: number;
}

const CLICK: Tone = { frequency: 1600, duration: 0.03, type: "square", gain: 0.25 };
const ACCENT: Tone = { frequency: 2400, duration: 0.04, type: "square", gain: 0.4 };
const CUE: Tone = { frequency: 880, duration: 0.12, type: "triangle", gain: 0.7 };
const TARGET: Tone = { frequency: 1320, duration: 0.2, type: "triangle", gain: 0.8 };

function play(ctx: AudioContext, tone: Tone, at: number, volume: number): OscillatorNode {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = tone.type;
  osc.frequency.value = tone.frequency;
  const peak = Math.max(0.0001, tone.gain * volume);
  // A quick rise and an exponential fall: a click, not a pop.
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + tone.duration + 0.01);
  return osc;
}

/**
 * Starts playing pacing for a solve that started at `startedAt`
 * (performance.now() time). Returns a function that stops it.
 */
export function startPacing(startedAt: number, pacing: PacingSettings): () => void {
  const ctx = audio();
  const metronome = pacing.metronome;
  const cues = pacing.target && pacing.targetCue !== "visual" ? targetCueTimes(pacing.targetMs, pacing.targetCues) : [];
  if (!ctx || (!metronome && cues.length === 0) || pacing.volume <= 0) return () => undefined;
  if (ctx.state !== "running") void ctx.resume().catch(() => undefined);

  // Audio time = performance time (seconds) + offset.
  const offset = ctx.currentTime - performance.now() / 1000;
  const audioTime = (msIntoSolve: number) => (startedAt + msIntoSolve) / 1000 + offset;
  let scheduledTo = Math.max(0, performance.now() - startedAt - LATE_OK_MS);
  let nextCue = cues.findIndex((ms) => ms >= scheduledTo);
  if (nextCue === -1) nextCue = cues.length;

  // Sounds scheduled but maybe not played yet: stopping the solve silences them.
  let queued: { osc: OscillatorNode; at: number }[] = [];
  const queue = (tone: Tone, at: number) => queued.push({ osc: play(ctx, tone, at, pacing.volume), at });

  const schedule = () => {
    const until = performance.now() - startedAt + LOOKAHEAD_MS;
    if (until <= scheduledTo) return;
    const now = ctx.currentTime;
    queued = queued.filter((q) => q.at > now);
    if (metronome) {
      for (const beat of beatsBetween(pacing.bpm, pacing.accentEvery, scheduledTo, until)) {
        queue(beat.accent ? ACCENT : CLICK, Math.max(now, audioTime(beat.atMs)));
      }
    }
    while (nextCue < cues.length && cues[nextCue] < until) {
      queue(nextCue === cues.length - 1 ? TARGET : CUE, Math.max(now, audioTime(cues[nextCue])));
      nextCue++;
    }
    scheduledTo = until;
  };
  schedule();
  const timer = setInterval(schedule, TICK_MS);
  return () => {
    clearInterval(timer);
    const now = ctx.currentTime;
    for (const q of queued) {
      if (q.at <= now) continue;
      try {
        q.osc.stop(now);
      } catch {
        // Already stopped.
      }
    }
    queued = [];
  };
}
