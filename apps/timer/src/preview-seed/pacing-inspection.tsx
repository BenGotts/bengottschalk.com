"use client";

// PREVIEW-SEED: sample solves for previewing the pacing and inspection
// features on a Vercel preview deploy. Remove this file (and the lines marked
// PREVIEW-SEED elsewhere) to take it out.
//
// The sample solves are made in memory and added to what the timer reads for
// an event; they are never written to IndexedDB or sent to the server, can't
// be edited, and the screen shows a "Sample data" badge while they're in use.
// About six weeks of solves with the inspection each one used, for 3×3,
// Square-1 and other events with inspection, at a fast solver's level: a
// harder scramble takes longer to inspect and to solve, while for the same
// scramble a bit more inspection makes the solve a little faster.

import { useMemo } from "react";
import { mainSessionId } from "@bengottschalk/timer-core/sessions";
import type { Penalty, Solve } from "@bengottschalk/timer-core/solve";

/** Only on Vercel preview deploys. */
export const PACING_SEED_ENABLED = process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";

const ID_PREFIX = "preview-seed-pacing-";

export const isPacingSeed = (solve: Pick<Solve, "id">): boolean => solve.id.startsWith(ID_PREFIX);

interface Level {
  /** Mean solve time and spread, ms. */
  meanMs: number;
  sdMs: number;
  /** Mean inspection used and spread, ms. */
  inspectionMs: number;
  inspectionSdMs: number;
  /** How much a harder scramble adds to the solve (ms per standard deviation of difficulty). */
  difficultyMs: number;
  /** Solve time saved per extra second of inspection, for the same scramble. */
  perSecondMs: number;
  /** Solves on a practice day, and how many days a week. */
  perDay: number;
  daysPerWeek: number;
  /** Seconds between solves. */
  gapS: number;
  scramble: (rand: () => number) => string;
}

function cubeScramble(faces: string[], wide: boolean, length: number) {
  return (rand: () => number) => {
    const moves: string[] = [];
    let last = "";
    while (moves.length < length) {
      const face = faces[Math.floor(rand() * faces.length)];
      if (face === last) continue;
      last = face;
      const w = wide && rand() < 0.3 ? "w" : "";
      moves.push(face + w + ["", "'", "2"][Math.floor(rand() * 3)]);
    }
    return moves.join(" ");
  };
}

/** Square-1 turns in steps of 90°, which always leave a legal slice. */
function sq1Scramble(rand: () => number) {
  const turn = () => [-3, 0, 3, 6][Math.floor(rand() * 4)];
  return Array.from({ length: 12 }, () => {
    let up = turn();
    const down = turn();
    if (up === 0 && down === 0) up = 3;
    return `(${up},${down})`;
  }).join("/") + "/";
}

const LEVELS: Record<string, Level> = {
  "333": { meanMs: 7700, sdMs: 650, inspectionMs: 7600, inspectionSdMs: 1500, difficultyMs: 420, perSecondMs: 130, perDay: 45, daysPerWeek: 5, gapS: 30, scramble: cubeScramble(["R", "U", "F", "L", "D", "B"], false, 20) },
  sq1: { meanMs: 6100, sdMs: 700, inspectionMs: 9200, inspectionSdMs: 1900, difficultyMs: 520, perSecondMs: 160, perDay: 30, daysPerWeek: 4, gapS: 28, scramble: sq1Scramble },
  "222": { meanMs: 2250, sdMs: 420, inspectionMs: 8800, inspectionSdMs: 2200, difficultyMs: 260, perSecondMs: 110, perDay: 20, daysPerWeek: 2, gapS: 18, scramble: cubeScramble(["R", "U", "F"], false, 10) },
  "333oh": { meanMs: 12_800, sdMs: 1200, inspectionMs: 8200, inspectionSdMs: 1700, difficultyMs: 700, perSecondMs: 180, perDay: 15, daysPerWeek: 2, gapS: 40, scramble: cubeScramble(["R", "U", "F", "L", "D", "B"], false, 20) },
  pyram: { meanMs: 3100, sdMs: 550, inspectionMs: 8000, inspectionSdMs: 2000, difficultyMs: 330, perSecondMs: 120, perDay: 15, daysPerWeek: 2, gapS: 20, scramble: cubeScramble(["R", "U", "L", "B"], false, 11) },
  skewb: { meanMs: 3400, sdMs: 600, inspectionMs: 8500, inspectionSdMs: 2100, difficultyMs: 350, perSecondMs: 130, perDay: 15, daysPerWeek: 2, gapS: 20, scramble: cubeScramble(["R", "U", "L", "B"], false, 11) },
  "444": { meanMs: 31_500, sdMs: 2200, inspectionMs: 11_200, inspectionSdMs: 1400, difficultyMs: 1200, perSecondMs: 250, perDay: 12, daysPerWeek: 2, gapS: 60, scramble: cubeScramble(["R", "U", "F", "L", "D", "B"], true, 44) },
  clock: { meanMs: 7200, sdMs: 900, inspectionMs: 10_500, inspectionSdMs: 1800, difficultyMs: 400, perSecondMs: 150, perDay: 12, daysPerWeek: 1, gapS: 25, scramble: () => "UR3+ DR2- DL1+ UL4- U5+ R2- D3+ L1- ALL6+ y2 U2+ R4- D1- L3+ ALL2- UR DL" },
  minx: { meanMs: 54_000, sdMs: 3500, inspectionMs: 9800, inspectionSdMs: 1600, difficultyMs: 1600, perSecondMs: 300, perDay: 8, daysPerWeek: 1, gapS: 90, scramble: () => "R++ D-- R++ D++ R-- D-- R++ D++ R-- D-- U'\nR-- D++ R++ D-- R++ D++ R-- D++ R++ D++ U" },
};

/** A small seeded random number generator (mulberry32), so the sample is the same on every load. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rand: () => number) {
  const u = Math.max(1e-9, rand());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

const DAYS = 42;
const DAY_MS = 86_400_000;

function makeSolves(eventId: string, level: Level, now: number): Solve[] {
  const rand = random(Array.from({ length: eventId.length }, (_, i) => eventId.charCodeAt(i)).reduce((h, c) => h * 31 + c, 7) >>> 0);
  const solves: Solve[] = [];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  for (let day = DAYS; day >= 1; day--) {
    if (rand() > level.daysPerWeek / 7) continue;
    // An evening session, a little faster as the weeks go by.
    let at = today.getTime() - day * DAY_MS + (18 + rand() * 3) * 3_600_000;
    const progress = 1 - (day / DAYS) * 0.04;
    const count = Math.round(level.perDay * (0.6 + rand() * 0.8));
    for (let i = 0; i < count; i++) {
      const difficulty = normal(rand);
      // A harder scramble gets a longer look; on top of that, some solves just get more (or less) inspection.
      const extra = normal(rand) * level.inspectionSdMs * 0.75;
      const inspectionMs = Math.round(Math.min(17_800, Math.max(2500, level.inspectionMs + difficulty * level.inspectionSdMs * 0.65 + extra)));
      const timeMs = Math.round(Math.max(level.meanMs * 0.55, (level.meanMs + difficulty * level.difficultyMs - (extra / 1000) * level.perSecondMs + normal(rand) * level.sdMs) * progress));
      const roll = rand();
      let penalty: Penalty = inspectionMs > 17_000 ? "dnf" : inspectionMs > 15_000 ? "+2" : "none";
      if (penalty === "none" && roll < 0.012) penalty = "dnf";
      else if (penalty === "none" && roll < 0.03) penalty = "+2";
      const startedAt = Math.round(at + inspectionMs);
      const index = solves.length;
      solves.push({
        id: `${ID_PREFIX}${eventId}-${String(index).padStart(5, "0")}`,
        eventId,
        sessionId: mainSessionId(eventId),
        timeMs,
        penalty,
        scramble: level.scramble(rand),
        comment: "",
        startedAt,
        endedAt: startedAt + timeMs,
        source: "home",
        competition: null,
        memoMs: null,
        inspectionMs,
        fmc: null,
        multi: null,
        entry: "timer",
        timing: rand() < 0.8 ? "keyboard" : "phone-pads",
        createdAt: startedAt + timeMs,
        updatedAt: startedAt + timeMs,
        deletedAt: null,
      });
      at = startedAt + timeMs + level.gapS * 1000 * (0.6 + rand() * 0.8);
    }
  }
  return solves;
}

const cache = new Map<string, Solve[]>();

function sampleSolves(eventId: string): Solve[] {
  const level = LEVELS[eventId];
  if (!level) return [];
  let solves = cache.get(eventId);
  if (!solves) {
    solves = makeSolves(eventId, level, Date.now());
    cache.set(eventId, solves);
  }
  return solves;
}

/** The event's solves with the sample ones first (they're all older), when sample data is on. */
export function usePacingSeed(eventId: string, solves: Solve[]): Solve[] {
  return useMemo(() => {
    if (!PACING_SEED_ENABLED) return solves;
    const sample = sampleSolves(eventId);
    return sample.length === 0 ? solves : [...sample, ...solves];
  }, [eventId, solves]);
}

/** Shown while the event on screen has sample solves. */
export function PacingSeedBadge({ eventId }: { eventId: string }) {
  if (!PACING_SEED_ENABLED || !LEVELS[eventId]) return null;
  return (
    <div className="pointer-events-none fixed bottom-20 left-3 z-40 lg:bottom-3" data-timer-ignore>
      <span className="badge badge-warning badge-sm shadow">Sample data: pacing &amp; inspection</span>
    </div>
  );
}
