"use client";

// PREVIEW-SEED: sample split solves for previewing split timing on a preview
// deploy. Everything here stays in memory and is only handed to the split
// stats panel (marked "Sample data"); nothing is written to Dexie or synced.
// Delete this file and the lines marked PREVIEW-SEED to remove it.

import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import SplitStats from "@/components/SplitStats";

/** On Vercel preview deploys, or anywhere with localStorage "preview-seed" set to "1". */
export function previewSeedEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview") return true;
  try {
    return typeof window !== "undefined" && window.localStorage.getItem("preview-seed") === "1";
  } catch {
    return false;
  }
}

interface StepModel {
  name: string;
  /** Typical time six weeks ago and now (ms), and the spread. */
  from: number;
  to: number;
  spread: number;
  /** Extra time this week (a step that's slipped, so "slowest step this week" has something to say). */
  thisWeek?: number;
}

interface EventModel {
  steps: StepModel[];
  /** Solves on a practice day. */
  perDay: [number, number];
  /** Chance of a DNF. */
  dnf: number;
  plus2: number;
}

const MODELS: Record<string, EventModel> = {
  // Sub-8 average: cross under a second, F2L about four, last layer two and a half.
  "333": {
    steps: [
      { name: "Cross", from: 1050, to: 900, spread: 260 },
      { name: "F2L", from: 4400, to: 4050, spread: 650 },
      { name: "LL", from: 2700, to: 2550, spread: 520, thisWeek: 380 },
    ],
    perDay: [25, 60], dnf: 0.01, plus2: 0.02,
  },
  // Top-level Square-1: 5–7 seconds.
  sq1: {
    steps: [
      { name: "Cubeshape", from: 1100, to: 950, spread: 330 },
      { name: "CSP", from: 650, to: 600, spread: 260 },
      { name: "OBL", from: 1500, to: 1350, spread: 380, thisWeek: 260 },
      { name: "PBL", from: 2700, to: 2500, spread: 640 },
    ],
    perDay: [20, 45], dnf: 0.015, plus2: 0.02,
  },
  // 3BLD around 1:30–2:30, with DNFs.
  "333bf": {
    steps: [
      { name: "Memo", from: 64_000, to: 52_000, spread: 11_000, thisWeek: 6_000 },
      { name: "Exec", from: 66_000, to: 60_000, spread: 10_000 },
    ],
    perDay: [3, 9], dnf: 0.3, plus2: 0,
  },
};

const WEEKS = 7;
const DAY = 86_400_000;

/** A small seeded random generator, so the sample is the same on every load. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roughly normal (sum of uniforms), skewed a little slow like real solves. */
function noise(rand: () => number): number {
  const n = rand() + rand() + rand() + rand() - 2;
  return n > 0 ? n * 1.25 : n;
}

function makeSolves(eventId: string, model: EventModel, now: number): Solve[] {
  const rand = random(eventId.split("").reduce((h, c) => h * 31 + c.charCodeAt(0), 7));
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const first = today.getTime() - (WEEKS * 7 - 1) * DAY;
  const weekday = (today.getDay() + 6) % 7;
  const thisWeekFrom = today.getTime() - weekday * DAY;
  const solves: Solve[] = [];
  for (let day = first; day <= today.getTime(); day += DAY) {
    // Most days, not all; always today, so there's a session to show.
    if (day !== today.getTime() && rand() < 0.25) continue;
    const progress = (day - first) / (today.getTime() - first);
    const count = Math.round(model.perDay[0] + rand() * (model.perDay[1] - model.perDay[0]));
    let at = day + (17 + rand() * 3) * 3_600_000;
    for (let i = 0; i < count; i++) {
      const steps = model.steps.map((step) => {
        const typical = step.from + (step.to - step.from) * progress + (day >= thisWeekFrom ? step.thisWeek ?? 0 : 0);
        return Math.max(Math.round(typical * 0.35), Math.round(typical + noise(rand) * step.spread));
      });
      const timeMs = steps.reduce((sum, ms) => sum + ms, 0);
      const ends = steps.slice(0, -1).map((_, j) => steps.slice(0, j + 1).reduce((sum, ms) => sum + ms, 0));
      const roll = rand();
      const startedAt = Math.min(Math.round(at), now - 60_000);
      solves.push({
        id: `preview-splits-${eventId}-${solves.length}`,
        eventId, sessionId: `main-${eventId}`, timeMs, penalty: roll < model.dnf ? "dnf" : roll < model.dnf + model.plus2 ? "+2" : "none",
        scramble: "", comment: "", startedAt, endedAt: startedAt + timeMs, source: "home", competition: null,
        memoMs: eventId === "333bf" ? ends[0] : null, fmc: null, multi: null, entry: "timer", timing: "keyboard",
        splits: { steps: model.steps.map((s) => s.name), atMs: ends },
        createdAt: startedAt, updatedAt: startedAt, deletedAt: null,
      });
      at += timeMs + 9_000 + rand() * 20_000;
    }
  }
  return solves;
}

const cache = new Map<string, { all: Solve[]; session: Solve[]; steps: string[] }>();

/** The sample for an event (3×3, Square-1 and 3BLD have one), or null. */
export function splitSample(eventId: string): { all: Solve[]; session: Solve[]; steps: string[] } | null {
  const model = MODELS[eventId];
  if (!model || !previewSeedEnabled()) return null;
  let sample = cache.get(eventId);
  if (!sample) {
    const all = makeSolves(eventId, model, Date.now());
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    sample = { all, session: all.filter((s) => s.startedAt >= today.getTime()), steps: model.steps.map((s) => s.name) };
    cache.set(eventId, sample);
  }
  return sample;
}

interface Props {
  eventId: string;
  steps: string[] | null;
  session: Solve[];
  all: Solve[];
  precision: Precision;
}

/** The split stats panel, with the sample in place of real solves (and a badge saying so) when there is one. */
export default function PreviewSplitStats({ eventId, ...props }: Props) {
  const sample = splitSample(eventId);
  if (!sample) return <SplitStats {...props} />;
  return (
    <SplitStats
      steps={sample.steps}
      session={sample.session}
      all={sample.all}
      precision={props.precision}
      badge={<span className="badge badge-warning badge-xs shrink-0" title="Made-up solves to preview split timing; not saved or synced">Sample data</span>}
    />
  );
}
