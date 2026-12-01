"use client";

// PREVIEW SEED: sample practice history for previewing the Practice view on a
// preview deploy. Remove this file (and the lines marked PREVIEW-SEED) before
// release. The sample solves are made in memory when the view opens: they are
// never written to the database, never synced, and never reach an account.
//
// About nine weeks of practice by a fast solver: 3×3 around 7–8 s and
// Square-1 around 6 s most days, 3BLD around 1:30–2:30 with DNFs a few times
// a week, the other events now and then, in evening sittings (a second one
// some days), with days off and a few days away, a little faster each week,
// and slower first solves in each sitting.

import { useMemo, useState } from "react";
import { mainSessionId } from "@bengottschalk/timer-core/sessions";
import type { Penalty, Solve } from "@bengottschalk/timer-core/solve";

interface EventPlan {
  eventId: string;
  /** Chance of practising it on a day with practice. */
  daily: number;
  /** Solves in a block. */
  solves: [number, number];
  /** Mean time (ms) at the start of the history, and spread. */
  mean: number;
  sd: number;
  dnf: number;
  /** Seconds between solves (scrambling, inspection). */
  between: [number, number];
}

const PLANS: EventPlan[] = [
  { eventId: "333", daily: 0.9, solves: [35, 110], mean: 7900, sd: 850, dnf: 0.006, between: [12, 20] },
  { eventId: "sq1", daily: 0.75, solves: [25, 80], mean: 6400, sd: 1100, dnf: 0.01, between: [12, 22] },
  { eventId: "333bf", daily: 0.4, solves: [5, 12], mean: 118_000, sd: 22_000, dnf: 0.28, between: [40, 90] },
  { eventId: "444", daily: 0.3, solves: [12, 30], mean: 31_500, sd: 2600, dnf: 0.01, between: [25, 40] },
  { eventId: "333oh", daily: 0.3, solves: [12, 30], mean: 12_800, sd: 1500, dnf: 0.01, between: [12, 20] },
  { eventId: "pyram", daily: 0.28, solves: [25, 50], mean: 2700, sd: 650, dnf: 0.015, between: [8, 14] },
  { eventId: "skewb", daily: 0.28, solves: [25, 50], mean: 3100, sd: 750, dnf: 0.015, between: [8, 14] },
  { eventId: "222", daily: 0.22, solves: [25, 50], mean: 2050, sd: 450, dnf: 0.01, between: [8, 14] },
  { eventId: "clock", daily: 0.14, solves: [12, 25], mean: 7600, sd: 1000, dnf: 0.02, between: [12, 20] },
  { eventId: "555", daily: 0.14, solves: [5, 12], mean: 59_000, sd: 4200, dnf: 0.01, between: [40, 60] },
  { eventId: "minx", daily: 0.1, solves: [5, 12], mean: 53_000, sd: 4000, dnf: 0.01, between: [40, 60] },
];

const DAYS = 63;
const DAY_MS = 86_400_000;

/** A small seeded random generator (mulberry32), so the sample is the same on every load. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Sample practice history ending today. */
export function samplePracticeSolves(now = Date.now()): Solve[] {
  const rand = random(20_261_201);
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const solves: Solve[] = [];
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  // A few days away in the fifth week.
  const away = new Set([30, 31, 32, 33]);

  for (let d = DAYS - 1; d >= 0; d--) {
    const dayStart = midnight.getTime() - d * DAY_MS;
    const weekday = new Date(dayStart).getDay();
    if (away.has(d) || (d > 0 && rand() < (weekday === 3 ? 0.35 : 0.1))) continue;
    // How far along the history this day is: times get a little faster.
    const progress = 1 - d / DAYS;
    const weekend = weekday === 0 || weekday === 6;
    const sittings = weekend ? (rand() < 0.6 ? 2 : 1) : rand() < 0.3 ? 2 : 1;
    let clock = dayStart + (weekend ? between(10, 13) : between(17, 20)) * 3_600_000;
    for (let s = 0; s < sittings; s++) {
      if (s > 0) clock += between(1.5, 3) * 3_600_000;
      // 3×3 first most days, then whatever else is on today.
      const today = PLANS.filter((p) => rand() < p.daily * (s > 0 ? 0.6 : 1));
      if (today.length === 0) today.push(PLANS[0]);
      for (const plan of today) {
        const count = Math.round(between(plan.solves[0], plan.solves[1]) * (s > 0 ? 0.6 : 1));
        for (let i = 0; i < count; i++) {
          if (d === 0 && clock > now - 60_000) break;
          const warmUp = i < 5 ? 1 + (0.07 * (5 - i)) / 5 : 1;
          const pop = rand() < 0.05 ? 1 + between(0.2, 0.55) : 1;
          const mean = plan.mean * (1 - 0.05 * progress);
          const timeMs = Math.max(plan.mean * 0.55, Math.round((mean + normal() * plan.sd) * warmUp * pop));
          const roll = rand();
          const penalty: Penalty = roll < plan.dnf ? "dnf" : roll < plan.dnf + 0.012 ? "+2" : "none";
          const startedAt = Math.round(clock);
          const endedAt = startedAt + timeMs;
          solves.push({
            id: `sample-${solves.length}`,
            eventId: plan.eventId,
            sessionId: mainSessionId(plan.eventId),
            timeMs,
            penalty,
            scramble: "",
            comment: "",
            startedAt,
            endedAt,
            source: "home",
            competition: null,
            memoMs: plan.eventId === "333bf" ? Math.round(timeMs * between(0.38, 0.48)) : null,
            fmc: null,
            multi: null,
            entry: "timer",
            timing: "keyboard",
            createdAt: endedAt,
            updatedAt: endedAt,
            deletedAt: null,
          });
          clock = endedAt + between(plan.between[0], plan.between[1]) * 1000;
        }
        // A short break between events.
        clock += between(1, 5) * 60_000;
      }
    }
  }
  return solves;
}

/**
 * The sample, for preview deploys and local development (never production):
 * on by default, with a badge that says so and switches to the solves on
 * this device.
 */
export function usePracticeSample(): { solves: Solve[] | null; badge: React.ReactNode } {
  const enabled = process.env.NEXT_PUBLIC_VERCEL_ENV !== "production";
  const [on, setOn] = useState(true);
  const solves = useMemo(() => (enabled && on ? samplePracticeSolves() : null), [enabled, on]);
  if (!enabled) return { solves: null, badge: null };
  return {
    solves,
    badge: (
      <button
        type="button"
        className={`badge badge-sm gap-1 ${on ? "badge-warning" : "badge-ghost"}`}
        onClick={() => setOn(!on)}
        title={on ? "Showing sample practice history (never saved). Click to show the solves on this device." : "Click to show sample practice history."}
      >
        {on ? "Sample data" : "Show sample data"}
      </button>
    ),
  };
}
