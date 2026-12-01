"use client";

// PREVIEW-SEED: sample data for the competition simulation, for preview
// deploys only. Delete this file (and the lines marked PREVIEW-SEED) to
// remove it.
//
// A few weeks of simulated rounds for 3×3, Square-1 and 3BLD (with cutoffs
// missed now and then and the odd DNF), plus practice solves to compare them
// with. Everything is made in memory and only added to what the simulation
// screen reads: nothing is written to IndexedDB or synced, so it never
// reaches a real account.

import {
  roundProgress, withTimeLimit, type AttemptInput, type SimRoundConfig,
} from "@bengottschalk/timer-core/competitionSim";
import { createMainSession, mainSessionId, type TimerSession } from "@bengottschalk/timer-core/sessions";
import type { Penalty, Solve } from "@bengottschalk/timer-core/solve";

/** On for Vercel preview deploys and local development; never in production. */
export const SIM_PREVIEW_SEED = process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" || process.env.NODE_ENV === "development";

const DAY = 86_400_000;
const WEEKS = 5;

/** A small seeded random generator (mulberry32), so the sample looks the same on every load. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Roughly normal, from the sum of uniforms. */
const normal = (rand: () => number) => (rand() + rand() + rand() + rand() - 2) * 1.73;

interface EventSample {
  /** Practice: mean and spread in ms, solves a day, and how often +2 and DNF. */
  mean: number;
  spread: number;
  perDay: number;
  plus2: number;
  dnf: number;
  /** How much slower (ms) and how much more spread out simulated rounds are than practice. */
  nerves: number;
  nervesSpread: number;
  simDnf: number;
  /** The rounds done, cycled through over the weeks. */
  rounds: Omit<SimRoundConfig, "eventId">[];
  /** Rounds a week. */
  roundsPerWeek: number;
  /** Improvement over the whole period (ms faster by the end). */
  trend: number;
}

const MIN = 60_000;

const SAMPLES: Record<string, EventSample> = {
  "333": {
    mean: 7600, spread: 750, perDay: 40, plus2: 0.02, dnf: 0.008, nerves: 350, nervesSpread: 1.35, simDnf: 0.03, roundsPerWeek: 3, trend: 300,
    rounds: [
      { roundTypeId: "1", format: "a", cutoff: null, timeLimit: { ms: 10 * MIN, cumulative: false } },
      // A self-set pressure cutoff: two attempts to get under 7.50.
      { roundTypeId: "2", format: "a", cutoff: { attempts: 2, value: 7500 }, timeLimit: { ms: 10 * MIN, cumulative: false } },
      { roundTypeId: "f", format: "a", cutoff: null, timeLimit: { ms: 10 * MIN, cumulative: false } },
    ],
  },
  sq1: {
    mean: 6100, spread: 1000, perDay: 30, plus2: 0.02, dnf: 0.01, nerves: 400, nervesSpread: 1.4, simDnf: 0.04, roundsPerWeek: 3, trend: 250,
    rounds: [
      { roundTypeId: "1", format: "a", cutoff: { attempts: 2, value: MIN }, timeLimit: { ms: 3 * MIN, cumulative: false } },
      { roundTypeId: "2", format: "a", cutoff: { attempts: 2, value: 5500 }, timeLimit: { ms: 3 * MIN, cumulative: false } },
      { roundTypeId: "f", format: "a", cutoff: null, timeLimit: { ms: 3 * MIN, cumulative: false } },
    ],
  },
  "333bf": {
    mean: 112_000, spread: 18_000, perDay: 8, plus2: 0, dnf: 0.18, nerves: 6000, nervesSpread: 1.25, simDnf: 0.2, roundsPerWeek: 2, trend: 8000,
    rounds: [
      { roundTypeId: "1", format: "3", cutoff: null, timeLimit: { ms: 10 * MIN, cumulative: true } },
      // A tight cumulative limit, so a slow round can run out of time.
      { roundTypeId: "f", format: "3", cutoff: null, timeLimit: { ms: 5 * MIN + 30_000, cumulative: true } },
    ],
  },
};

const solveOf = (eventId: string, sessionId: string, id: string, startedAt: number, timeMs: number, penalty: Penalty, sim: Solve["sim"] = null): Solve => ({
  id, eventId, sessionId, timeMs, penalty, scramble: "", comment: "", startedAt, endedAt: startedAt + timeMs, source: "home", competition: null,
  memoMs: null, fmc: null, multi: null, entry: "timer", timing: "keyboard", sim, createdAt: startedAt, updatedAt: startedAt, deletedAt: null,
});

function penaltyFor(rand: () => number, plus2: number, dnf: number): Penalty {
  const roll = rand();
  return roll < dnf ? "dnf" : roll < dnf + plus2 ? "+2" : "none";
}

/** The sample solves for one event: practice in Main, and simulated rounds. */
function sampleSolves(eventId: string, now: number): Solve[] {
  const sample = SAMPLES[eventId];
  if (!sample) return [];
  const rand = random(Array.from({ length: eventId.length }, (_, i) => eventId.charCodeAt(i)).reduce((h, c) => h * 31 + c, 7));
  const start = now - WEEKS * 7 * DAY;
  const solves: Solve[] = [];
  const time = (at: number, extraMean: number, spreadFactor: number) => {
    const progress = (at - start) / (now - start);
    return Math.max(sample.mean * 0.55, Math.round(sample.mean - sample.trend * progress + extraMean + normal(rand) * sample.spread * spreadFactor));
  };

  // Practice: most days, a block in the evening.
  for (let day = 0; day < WEEKS * 7; day++) {
    if (rand() < 0.2) continue;
    let at = start + day * DAY + 18 * 3_600_000 + Math.round(rand() * 2 * 3_600_000);
    const count = Math.round(sample.perDay * (0.6 + rand() * 0.8));
    for (let i = 0; i < count; i++) {
      const timeMs = time(at, 0, 1);
      solves.push(solveOf(eventId, mainSessionId(eventId), `preview-sim-${eventId}-p${day}-${i}`, at, timeMs, penaltyFor(rand, sample.plus2, sample.dnf)));
      at += timeMs + 15_000 + Math.round(rand() * 20_000);
    }
  }

  // Simulated rounds, spread through each week in the afternoon.
  let n = 0;
  for (let week = 0; week < WEEKS; week++) {
    for (let r = 0; r < sample.roundsPerWeek; r++) {
      const day = week * 7 + Math.floor(((r + rand()) / sample.roundsPerWeek) * 7);
      let at = start + day * DAY + 14 * 3_600_000 + Math.round(rand() * 3 * 3_600_000);
      if (at > now - 3_600_000) continue;
      const config: SimRoundConfig = { ...sample.rounds[n % sample.rounds.length], eventId };
      const roundId = `preview-sim-${eventId}-round-${n}`;
      n++;
      const made: AttemptInput[] = [];
      for (let attempt = 1; roundProgress(config, made).next !== null; attempt++) {
        const raw: AttemptInput = { eventId, timeMs: time(at, sample.nerves, sample.nervesSpread), penalty: penaltyFor(rand, sample.plus2 * 1.5, sample.simDnf), fmc: null, multi: null };
        const counted = withTimeLimit(config, made, raw);
        made.push(counted);
        solves.push(solveOf(eventId, `sim-${eventId}`, `${roundId}-${attempt}`, at, counted.timeMs, counted.penalty, { roundId, attempt, round: config }));
        // The wait while the next cube is scrambled.
        at += counted.timeMs + 45_000 + Math.round(rand() * 75_000);
      }
    }
  }
  return solves;
}

const cache = new Map<string, Solve[]>();

/**
 * The simulation screen's solves and sessions with the sample added (for the
 * events that have one), and whether it was.
 */
export function withSimPreviewSeed(eventId: string, solves: readonly Solve[], sessions: readonly TimerSession[]): { solves: readonly Solve[]; sessions: readonly TimerSession[]; sample: boolean } {
  if (!SIM_PREVIEW_SEED || !SAMPLES[eventId]) return { solves, sessions, sample: false };
  let sample = cache.get(eventId);
  if (!sample) {
    // Up to the start of this hour, so it stays put while the page is open.
    sample = sampleSolves(eventId, Math.floor(Date.now() / 3_600_000) * 3_600_000);
    cache.set(eventId, sample);
  }
  // Practice is read from the event's Main session, which a fresh device may not have yet.
  const withMain = sessions.some((s) => s.id === mainSessionId(eventId)) ? sessions : [...sessions, createMainSession(eventId, 0)];
  return { solves: [...solves, ...sample], sessions: withMain, sample: true };
}

/** Marks a screen that shows sample data. */
export function SampleDataBadge() {
  return <span className="badge badge-warning badge-soft badge-sm" title="Made-up rounds and practice, on preview deploys only. Nothing is saved.">Sample data</span>;
}
