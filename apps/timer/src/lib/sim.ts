// Where the competition simulation keeps things (the rounds themselves are
// worked out in timer-core's competitionSim.ts).
//
// - Its solves go in a temporary session of their own per event, named
//   "Competition sim", so they stay out of Main's stats. Merging that session
//   into Main (from the sessions list, as with any temporary session) is how
//   the owner chooses to count them; the next round then starts a new one.
//   Each solve also carries `sim` (its round and attempt), so it can always
//   be told apart wherever it ends up.
// - The round under way (its settings, fixed scrambles and attempts so far)
//   is kept on this device only (meta), so a reload picks it up where it was.

import { acceptsSolves, createBranch, type TimerSession } from "@bengottschalk/timer-core/sessions";
import type { AttemptInput, SimRoundConfig } from "@bengottschalk/timer-core/competitionSim";
import { uuidv7 } from "@bengottschalk/timer-core/id";
import { timerEvent } from "@bengottschalk/timer-core/events";
import { formatTime, type Precision } from "@bengottschalk/timer-core/time";
import { formatMultiResult } from "./format";
import { db, ensureMainSession, getMeta, saveSession, setMeta } from "./db";

export const SIM_SESSION_NAME = "Competition sim";

/** Whether a session is one of an event's competition-sim sessions. */
export const isSimSession = (session: Pick<TimerSession, "id" | "eventId">): boolean =>
  session.id === `sim-${session.eventId}` || session.id.startsWith(`sim-${session.eventId}-`);

/** The event's competition-sim session that takes new solves, started if there's none (or the last was merged or deleted). */
export async function ensureSimSession(eventId: string): Promise<TimerSession> {
  const main = await ensureMainSession(eventId);
  const sessions = await db.sessions.where("eventId").equals(eventId).toArray();
  const open = sessions.find((s) => isSimSession(s) && acceptsSolves(s));
  if (open) return open;
  const first = `sim-${eventId}`;
  const id = sessions.some((s) => s.id === first) ? `${first}-${uuidv7()}` : first;
  const session = createBranch(main, { id, name: SIM_SESSION_NAME, goal: null, now: Date.now() });
  await saveSession(session);
  return session;
}

/** Waiting between attempts, as the scrambler brings the next cube: a random time in this range, in seconds. */
export interface WaitRange {
  min: number;
  max: number;
}

export const WAIT_PRESETS: { id: string; label: string; range: WaitRange | null }[] = [
  { id: "none", label: "No wait", range: null },
  { id: "quick", label: "Quick (15–40 s)", range: { min: 15, max: 40 } },
  { id: "realistic", label: "Realistic (45 s–2 min)", range: { min: 45, max: 120 } },
];

/** An attempt as recorded: its result, and the solve it was saved as. */
export interface RecordedAttempt extends AttemptInput {
  solveId: string;
}

/** The round under way on this device. */
export interface SavedRound {
  roundId: string;
  config: SimRoundConfig;
  sessionId: string;
  /** One per attempt, fixed at the start (Multi-Blind: the attempt's cubes, a line each). */
  scrambles: string[];
  attempts: RecordedAttempt[];
  wait: WaitRange | null;
  /** When the next attempt can start, while waiting. */
  waitUntil: number | null;
  startedAt: number;
  /** Set once the round is over (all attempts done, a missed cutoff, the time used up, or withdrawn). */
  finishedAt: number | null;
  withdrawn: boolean;
}

const ROUND_KEY = "sim-round";
const SETUP_KEY = "sim-setup";

export const loadRound = (): Promise<SavedRound | null> => getMeta<SavedRound | null>(ROUND_KEY, null);
export const storeRound = (round: SavedRound | null): Promise<void> => setMeta(ROUND_KEY, round);

/** The last round settings used for each event, and the wait, to start the next round from. */
export interface SimSetup {
  configs: Record<string, SimRoundConfig>;
  waitId: string;
}

export const loadSetup = (): Promise<SimSetup> => getMeta<SimSetup>(SETUP_KEY, { configs: {}, waitId: "none" });
export const storeSetup = (setup: SimSetup): Promise<void> => setMeta(SETUP_KEY, setup);

/** A random wait in the range, in milliseconds. */
export const randomWaitMs = (range: WaitRange, random = Math.random): number =>
  Math.round((range.min + random() * (range.max - range.min)) * 1000);

/** An attempt's result as text: `7.41`, `8.02+`, `DNF`, `27` (moves) or `6/7 54:12.34`. */
export function formatAttempt(attempt: AttemptInput, precision: Precision): string {
  const { kind } = timerEvent(attempt.eventId);
  if (kind === "fewest-moves") return attempt.penalty === "dnf" || !attempt.fmc ? "DNF" : String(attempt.fmc.moves);
  if (kind === "multi-blind") return formatMultiResult({ ...attempt, source: "home" }, precision);
  if (attempt.penalty === "dnf") return "DNF";
  if (attempt.penalty === "+2") return `${formatTime(attempt.timeMs + 2000, precision)}+`;
  return formatTime(attempt.timeMs, precision);
}

/** A cutoff value as text: a time, moves or points. */
export function formatLimitValue(eventId: string, value: number): string {
  const { kind } = timerEvent(eventId);
  if (kind === "fewest-moves") return `${value} moves`;
  if (kind === "multi-blind") return `${value} ${value === 1 ? "point" : "points"}`;
  return formatTime(value);
}

/** "2 attempts to get under 1:00.00". */
export function cutoffText(config: SimRoundConfig): string | null {
  if (!config.cutoff) return null;
  const { attempts, value } = config.cutoff;
  const better = timerEvent(config.eventId).kind === "multi-blind" ? "more than" : "under";
  return `${attempts === 1 ? "1 attempt" : `${attempts} attempts`} to get ${better} ${formatLimitValue(config.eventId, value)}`;
}

/** "10:00.00 per attempt" or "5:00.00 cumulative". */
export function timeLimitText(config: SimRoundConfig): string | null {
  if (!config.timeLimit) return null;
  return `${formatTime(config.timeLimit.ms)} ${config.timeLimit.cumulative ? "cumulative" : "per attempt"}`;
}
