// Pacing settings: a metronome during the solve (for turning at a steady
// pace and looking ahead), and cues that would land on a target time. Each
// event can have its own (a pace for 3×3 is not one for Square-1 or 7×7);
// both are off until switched on. See timer-core's pacing.ts for the beats
// and cues, and metronome.ts for how they're played.

import { clampBpm } from "@bengottschalk/timer-core/pacing";

export type TargetCue = "visual" | "sound" | "both";

export interface PacingSettings {
  /** A click on every beat while the solve runs. */
  metronome: boolean;
  /** Beats a minute (60 is one a second). */
  bpm: number;
  /** Accent every Nth beat (0: no accent). */
  accentEvery: number;
  /** 0 to 1, for the metronome and the target's sound cues. */
  volume: number;
  /** Cues spread so the last lands on `targetMs`. */
  target: boolean;
  targetMs: number;
  /** How many cues, evenly spaced up to the target (the last on it). */
  targetCues: number;
  /** A bar filling up to the target under the time, a sound, or both. */
  targetCue: TargetCue;
}

export const DEFAULT_PACING: PacingSettings = {
  metronome: false,
  bpm: 240,
  accentEvery: 0,
  volume: 0.6,
  target: false,
  targetMs: 10_000,
  targetCues: 4,
  targetCue: "visual",
};

export const ACCENT_CHOICES: readonly number[] = [0, 2, 3, 4, 6, 8];
export const TARGET_CUE_CHOICES: readonly number[] = [1, 2, 3, 4, 5, 6, 8, 10];

const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Saved pacing settings, filled in and kept in range (anything unreadable gets the default). */
export function readPacing(saved: unknown): PacingSettings {
  if (typeof saved !== "object" || saved === null) return DEFAULT_PACING;
  // A record this app saved; each field is checked below.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const value = saved as Partial<Record<keyof PacingSettings, unknown>>;
  return {
    metronome: value.metronome === true,
    bpm: clampBpm(clamp(value.bpm, 0, Infinity, DEFAULT_PACING.bpm)),
    accentEvery: Math.round(clamp(value.accentEvery, 0, 16, DEFAULT_PACING.accentEvery)),
    volume: clamp(value.volume, 0, 1, DEFAULT_PACING.volume),
    target: value.target === true,
    targetMs: Math.round(clamp(value.targetMs, 500, 3_600_000, DEFAULT_PACING.targetMs)),
    targetCues: Math.round(clamp(value.targetCues, 1, 20, DEFAULT_PACING.targetCues)),
    targetCue: value.targetCue === "sound" || value.targetCue === "both" ? value.targetCue : "visual",
  };
}

/** Whether pacing plays anything during a solve. */
export const pacingSounds = (pacing: PacingSettings): boolean => pacing.metronome || (pacing.target && pacing.targetCue !== "visual");
export const pacingShowsBar = (pacing: PacingSettings): boolean => pacing.target && pacing.targetCue !== "sound";
