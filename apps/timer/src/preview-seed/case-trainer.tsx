// PREVIEW-SEED: sample case trainer history for preview deploys only.
//
// Made up in memory when the page loads on a Vercel preview deploy and mixed
// into what the case trainer reads. Nothing here is ever written to IndexedDB
// or sent anywhere. Remove this file and the lines marked PREVIEW-SEED to
// take it out.

import type { CaseAttempt, CaseSet, TrainerMode } from "@bengottschalk/timer-core/caseTrainer";

export const PREVIEW_SEED_ENABLED = process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";

const DAY = 86_400_000;

/** A small seeded random number generator, so the sample is the same on every load. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Typical times (ms) by case name for a sub-8 3×3 solver: execution from a
 * case scramble (solve) and naming the case (recognition). Missing names get
 * the set's default. The slow ones are this solver's weak cases.
 */
const PLL_PROFILE: Record<string, [solve: number, recognition: number]> = {
  T: [880, 420], Ua: [820, 450], Ub: [860, 470], H: [900, 380], Z: [1050, 560], Aa: [960, 520], Ab: [990, 540],
  Jb: [900, 460], Ja: [1080, 560], Y: [1180, 640], F: [1500, 820], Ra: [1380, 760], Rb: [1300, 700],
  E: [1720, 900], V: [1640, 980], Na: [1900, 760], Nb: [1860, 800],
  Ga: [1450, 950], Gb: [1520, 1000], Gc: [1780, 1180], Gd: [1820, 1240],
};

/**
 * Square-1 PBL for a top Square-1 solver: most cases 1.6–2.6 s, a few
 * awkward ones slower, and parity cases the slowest.
 */
function square1Profile(item: { name: string; group: string }): [number, number] {
  if (item.group.includes("parity")) return [item.name.includes("edges") ? 3600 : 3100, 1100];
  const weak: Record<string, [number, number]> = { "Diag/Diag": [2900, 900], "Z/Z": [3000, 1200], "H/Z": [2800, 1150], "Z/H": [2850, 1150], "Ub/Ua": [2700, 1250], "Ua/Ub": [2650, 1200] };
  if (weak[item.name]) return weak[item.name];
  return [item.name.includes("–") ? 1700 : 2200, 700];
}

function profileFor(set: CaseSet, item: { name: string; group: string }): [number, number] | null {
  if (set.id === "333-pll") return PLL_PROFILE[item.name] ?? [1200, 650];
  if (set.id === "sq1-pbl") return square1Profile(item);
  return null;
}

const cache = new Map<string, CaseAttempt[]>();

/**
 * Five weeks of practice at a set: a session every few days, the weak cases
 * coming up more (as the trainer would pick them) and slowly getting faster,
 * with the odd miss. Only PLL and Square-1 PBL have sample history.
 */
export function previewAttempts(set: CaseSet, mode: TrainerMode, now = Date.now()): CaseAttempt[] {
  if (!PREVIEW_SEED_ENABLED) return [];
  const key = `${set.id}:${mode}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const profiles = set.cases.map((item) => [item, profileFor(set, item)] as const).filter(([, p]) => p !== null);
  const attempts: CaseAttempt[] = [];
  if (profiles.length > 0) {
    const random = mulberry32(set.id.length * 7919 + (mode === "solve" ? 1 : 2));
    const start = now - 35 * DAY;
    const typical = profiles.map(([, p]) => p![mode === "solve" ? 0 : 1]).toSorted((a, b) => a - b)[Math.floor(profiles.length / 2)];
    let n = 0;
    for (let day = 0; day < 35; day += 2 + Math.floor(random() * 3)) {
      const progress = day / 35;
      let time = start + day * DAY + (18 + random() * 4) * 3_600_000;
      const count = mode === "solve" ? 40 + Math.floor(random() * 40) : 30 + Math.floor(random() * 30);
      for (let i = 0; i < count; i++) {
        // Slower cases come up more, roughly as the trainer weighs them.
        const weights = profiles.map(([, p]) => (p![mode === "solve" ? 0 : 1] / typical) ** 2);
        let roll = random() * weights.reduce((sum, w) => sum + w, 0);
        let index = 0;
        while (roll > weights[index] && index < weights.length - 1) roll -= weights[index++];
        const [item, profile] = profiles[index];
        const base = profile![mode === "solve" ? 0 : 1];
        // Weak cases improve over the weeks; quick ones were already near their best.
        const improvement = 1 - progress * Math.min(0.18, Math.max(0.02, (base / typical - 1) * 0.15));
        const noise = 1 + (random() + random() + random() - 1.5) * 0.18;
        const ms = Math.round(base * improvement * noise);
        const failed = random() < (base > typical * 1.3 ? 0.07 : 0.02);
        time += 6000 + random() * 9000;
        const answeredCaseId = mode === "recognition" && failed ? profiles[(index + 1) % profiles.length][0].id : null;
        attempts.push({ id: `preview-${key}-${n++}`, setId: set.id, caseId: item.id, mode, ms, failed, answeredCaseId, scramble: "", createdAt: Math.round(time) });
      }
    }
  }
  cache.set(key, attempts);
  return attempts;
}

/** The trainer's attempts with the sample ones before them (the sample is all older than five weeks to today). */
export function withPreviewAttempts(real: CaseAttempt[], set: CaseSet, mode: TrainerMode): CaseAttempt[] {
  const sample = previewAttempts(set, mode);
  return sample.length === 0 ? real : [...sample, ...real];
}

/** Shown wherever sample data is mixed in. */
export function SampleDataBadge({ set, mode }: { set: CaseSet; mode: TrainerMode }) {
  if (previewAttempts(set, mode).length === 0) return null;
  return <span className="badge badge-warning badge-sm" title="Made-up history for this preview deploy. It isn't saved anywhere.">Sample data</span>;
}
