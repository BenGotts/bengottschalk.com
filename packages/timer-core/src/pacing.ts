// Pacing during a solve: a metronome's beats for turning at a steady pace
// (lookahead practice), and cues spread out so the last lands on a target
// time. Times are milliseconds from the start of the solve; the app plays
// them (see the timer's lib/metronome.ts). Nothing here depends on the event:
// a pace that suits 3×3, Square-1 or Megaminx is just a different setting.

/** The metronome's range, in beats a minute. 60 BPM is one turn a second (1 TPS) when turning on the beat. */
export const MIN_BPM = 30;
export const MAX_BPM = 600;

export interface Beat {
  /** 0 for the beat the solve starts on, then 1, 2, … */
  index: number;
  /** When it falls, in ms from the start of the solve. */
  atMs: number;
  /** Every `accentEvery`th beat (counting the first) is accented. */
  accent: boolean;
}

/** Milliseconds between beats. */
export const beatIntervalMs = (bpm: number): number => 60_000 / clampBpm(bpm);

/** A tempo kept in range (and a whole number). */
export const clampBpm = (bpm: number): number => Math.round(Math.min(MAX_BPM, Math.max(MIN_BPM, Number.isFinite(bpm) ? bpm : MIN_BPM)));

/** Turns a second when turning once a beat. */
export const bpmToTps = (bpm: number): number => clampBpm(bpm) / 60;

/**
 * The beats from `fromMs` (included) up to `toMs` (not included), for a
 * metronome started at 0. `accentEvery` of 0 or 1 accents nothing.
 */
export function beatsBetween(bpm: number, accentEvery: number, fromMs: number, toMs: number): Beat[] {
  const interval = beatIntervalMs(bpm);
  const beats: Beat[] = [];
  for (let index = Math.max(0, Math.ceil(fromMs / interval - 1e-9)); index * interval < toMs; index++) {
    beats.push({ index, atMs: index * interval, accent: accentEvery > 1 && index % accentEvery === 0 });
  }
  return beats;
}

/**
 * Cues for pacing to a target time: `cues` of them, evenly spaced, the last
 * on the target. With a 7.5 s target and 3 cues: 2.5, 5 and 7.5 seconds.
 */
export function targetCueTimes(targetMs: number, cues: number): number[] {
  const count = Math.max(1, Math.round(cues));
  if (!(targetMs > 0)) return [];
  return Array.from({ length: count }, (_, i) => Math.round((targetMs * (i + 1)) / count));
}
