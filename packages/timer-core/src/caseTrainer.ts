// The case trainer: drilling one step of a method (PLL, OLL, Square-1 PBL,
// …) case by case, away from full solves. Nothing here knows any puzzle: a
// case set is data (the puzzle it's for, its cases and the algs that solve
// them), and the app turns a case into a scramble with cubing.js.
//
// Weak cases come up more often: each case's chance follows how slow its
// recent attempts were next to the set's other cases, and misses (a failed
// solve, or a wrong answer in recognition) count as slow.

export interface TrainerCase {
  /** Stable within its set: attempts are saved against it. */
  id: string;
  /** What cubers call it, like "Ua", "OLL 27" or "Adj/Adj". */
  name: string;
  /** Cases that look alike, for picking a few at a time (like "G perms" or "Sune"). */
  group: string;
  /** Algs that solve the case from its usual angle; the first is the main one and defines the case. */
  algs: readonly string[];
}

export interface CaseSet {
  id: string;
  name: string;
  description: string;
  /** The WCA event whose puzzle (and scramble picture and colors) the set is for. */
  eventId: string;
  /**
   * Turns that leave the case the same, one picked at random on each side of
   * the alg (the AUF for a last-layer set), so the case is seen from every
   * angle. `""` is no turn.
   */
  adjustments: { before: readonly string[]; after: readonly string[] };
  /**
   * How a case is drawn: the event's scramble picture unless this says
   * otherwise. `lastLayer` draws the top of the puzzle from above with only
   * the stickers that matter coloured, picked by a cubing.js stickering
   * (like "PLL" or "OLL").
   */
  picture?: { kind: "lastLayer"; stickering: string };
  cases: readonly TrainerCase[];
}

export type TrainerMode = "solve" | "recognition";

/** One go at a case. Kept apart from solves: it never counts in session averages. */
export interface CaseAttempt {
  id: string;
  setId: string;
  caseId: string;
  mode: TrainerMode;
  /** The solve (from the case's scramble) or, in recognition, the time to name the case. */
  ms: number;
  /** A solve that didn't solve it, or a wrong answer in recognition. */
  failed: boolean;
  /** In recognition, the case named (when it was wrong); null otherwise. */
  answeredCaseId: string | null;
  scramble: string;
  createdAt: number;
}

/** How many of a case's latest attempts its weight and recent mean look at. */
export const RECENT_ATTEMPTS = 12;
/** A miss counts as this many times the case's usual time (or the set's, before it has one). */
export const MISS_FACTOR = 2;

export interface CaseStats {
  caseId: string;
  count: number;
  failures: number;
  /** Mean of the successful attempts, or null without any. */
  mean: number | null;
  best: number | null;
  /** Mean of the latest RECENT_ATTEMPTS with misses counted as slow (see MISS_FACTOR), or null with no attempts. */
  recent: number | null;
  /**
   * How the case is going: the latest half of its recent attempts against
   * the earlier half, as a fraction (−0.1 is 10% faster lately). Null until
   * there are four attempts.
   */
  trend: number | null;
}

const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The times of a case's attempts with misses swapped for a slow time. */
function scoredTimes(attempts: readonly CaseAttempt[], missMs: number): number[] {
  return attempts.map((attempt) => (attempt.failed ? Math.max(attempt.ms, missMs) : attempt.ms));
}

/**
 * Stats for each of `caseIds` from `attempts` (any order, any cases: others
 * are ignored), slowest first. Cases never tried come first, since there's
 * nothing yet to say they're fine.
 */
export function caseStats(caseIds: readonly string[], attempts: readonly CaseAttempt[]): CaseStats[] {
  const byCase = new Map<string, CaseAttempt[]>(caseIds.map((id) => [id, []]));
  for (const attempt of attempts) byCase.get(attempt.caseId)?.push(attempt);
  const good = attempts.filter((a) => !a.failed && byCase.has(a.caseId)).map((a) => a.ms);
  const setMean = good.length > 0 ? average(good) : null;

  const stats = caseIds.map((caseId): CaseStats => {
    const list = byCase.get(caseId)!.toSorted((a, b) => a.createdAt - b.createdAt);
    const successes = list.filter((a) => !a.failed).map((a) => a.ms);
    const mean = successes.length > 0 ? average(successes) : null;
    const missMs = MISS_FACTOR * (mean ?? setMean ?? Math.max(0, ...list.map((a) => a.ms)));
    const recentTimes = scoredTimes(list.slice(-RECENT_ATTEMPTS), missMs);
    let trend: number | null = null;
    if (recentTimes.length >= 4) {
      const half = Math.floor(recentTimes.length / 2);
      const earlier = average(recentTimes.slice(0, recentTimes.length - half));
      trend = earlier > 0 ? average(recentTimes.slice(-half)) / earlier - 1 : null;
    }
    return {
      caseId,
      count: list.length,
      failures: list.length - successes.length,
      mean,
      best: successes.length > 0 ? Math.min(...successes) : null,
      recent: recentTimes.length > 0 ? average(recentTimes) : null,
      trend,
    };
  });
  return stats.toSorted((a, b) => (b.recent ?? Infinity) - (a.recent ?? Infinity));
}

/**
 * Each case's weight for picking the next one: its recent time over the
 * typical case's, squared, so a case twice as slow comes up four times as
 * often. Cases never tried weigh as much as the slowest, so each gets seen
 * soon. Weights stay between 0.25 and 8, so no case disappears or takes over.
 */
export function caseWeights(stats: readonly CaseStats[]): Map<string, number> {
  const recents = stats.map((s) => s.recent).filter((r): r is number => r !== null).toSorted((a, b) => a - b);
  const weights = new Map<string, number>();
  if (recents.length === 0) {
    for (const s of stats) weights.set(s.caseId, 1);
    return weights;
  }
  const typical = recents[Math.floor(recents.length / 2)];
  const clamp = (w: number) => Math.min(8, Math.max(0.25, w));
  const slowest = clamp((recents.at(-1)! / typical) ** 2);
  for (const s of stats) weights.set(s.caseId, s.recent === null || typical <= 0 ? slowest : clamp((s.recent / typical) ** 2));
  return weights;
}

/**
 * The next case to practise, at random by weight (see caseWeights). The case
 * just done isn't picked again straight away unless it's the only one.
 * `random` returns a number in [0, 1), like Math.random.
 */
export function pickCase(caseIds: readonly string[], attempts: readonly CaseAttempt[], previousId: string | null, random: () => number = Math.random): string | null {
  if (caseIds.length === 0) return null;
  const weights = caseWeights(caseStats(caseIds, attempts));
  const pool = caseIds.length > 1 ? caseIds.filter((id) => id !== previousId) : caseIds;
  const total = pool.reduce((sum, id) => sum + weights.get(id)!, 0);
  let roll = random() * total;
  for (const id of pool) {
    roll -= weights.get(id)!;
    if (roll < 0) return id;
  }
  return pool.at(-1)!;
}

/** The cases of a set in its groups, in the set's order. */
export function caseGroups(set: CaseSet): { group: string; cases: TrainerCase[] }[] {
  const groups = new Map<string, TrainerCase[]>();
  for (const item of set.cases) {
    const list = groups.get(item.group) ?? [];
    list.push(item);
    groups.set(item.group, list);
  }
  return [...groups].map(([group, cases]) => ({ group, cases }));
}

/**
 * Choices for naming a case in recognition: the right one plus others from
 * the practised cases, its own group first (the ones it's easy to mix up
 * with), shuffled. `count` caps how many.
 */
export function recognitionChoices(set: CaseSet, caseId: string, practised: readonly string[], count: number, random: () => number = Math.random): TrainerCase[] {
  const answer = set.cases.find((c) => c.id === caseId);
  if (!answer) return [];
  const others = set.cases.filter((c) => c.id !== caseId && practised.includes(c.id));
  const shuffle = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const sameGroup = shuffle(others.filter((c) => c.group === answer.group));
  const rest = shuffle(others.filter((c) => c.group !== answer.group));
  return shuffle([answer, ...[...sameGroup, ...rest].slice(0, Math.max(0, count - 1))]);
}
