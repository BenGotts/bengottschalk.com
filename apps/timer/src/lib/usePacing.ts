"use client";

// Plays the event's pacing (metronome, target cues) while a solve runs: from
// the moment it starts to the moment it stops, whether it was started with
// the space bar, a touch or a paired phone. Nothing here touches the timer's
// own input handling; it only follows the phase.

import { useEffect } from "react";
import { startPacing, unlockAudio } from "./metronome";
import { pacingSounds, type PacingSettings } from "./pacing";
import type { TimerPhase } from "./useTimer";

export function usePacing(phase: TimerPhase, startedAt: number, pacing: PacingSettings): void {
  const sounds = pacingSounds(pacing);

  // Browsers only start audio from a key press or touch: unlock it on the first one (the press that starts
  // inspection or a hold), in the capture phase so nothing else gets in first.
  useEffect(() => {
    if (!sounds) return undefined;
    const unlock = () => unlockAudio();
    const events = ["keydown", "pointerdown", "touchend"] as const;
    for (const type of events) window.addEventListener(type, unlock, { capture: true, passive: true });
    return () => {
      for (const type of events) window.removeEventListener(type, unlock, { capture: true });
    };
  }, [sounds]);

  const running = phase === "running";
  useEffect(() => {
    if (!running || !sounds) return undefined;
    return startPacing(startedAt, pacing);
  }, [running, sounds, startedAt, pacing]);
}
