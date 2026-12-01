// The case trainer's attempts and choices, in their own IndexedDB database on
// this device. They're kept apart from the timer's solves (lib/db.ts) on
// purpose: drilling a case isn't a solve, so it never reaches the session
// averages, and nothing here is synced.

import { Dexie, type EntityTable } from "dexie";
import type { CaseAttempt, TrainerMode } from "@bengottschalk/timer-core/caseTrainer";
import { uuidv7 } from "@bengottschalk/timer-core/id";

interface PrefEntry {
  key: string;
  value: unknown;
}

class CaseTrainerDatabase extends Dexie {
  attempts!: EntityTable<CaseAttempt, "id">;
  prefs!: EntityTable<PrefEntry, "key">;

  constructor() {
    super("cube-timer-case-trainer");
    this.version(1).stores({
      attempts: "id, setId, caseId, createdAt",
      prefs: "key",
    });
  }
}

export const caseDb = new CaseTrainerDatabase();

export async function addAttempt(input: Omit<CaseAttempt, "id" | "createdAt">): Promise<CaseAttempt> {
  const now = Date.now();
  const attempt: CaseAttempt = { ...input, id: uuidv7(now), createdAt: now };
  await caseDb.attempts.add(attempt);
  return attempt;
}

/** Marks an attempt failed or not (a solve that didn't solve the case, noticed after stopping). */
export async function setAttemptFailed(id: string, failed: boolean): Promise<void> {
  await caseDb.attempts.update(id, { failed });
}

export async function deleteAttempt(id: string): Promise<void> {
  await caseDb.attempts.delete(id);
}

/** Forgets every attempt at a set's cases (in one mode), to start its stats over. */
export async function clearAttempts(setId: string, mode: TrainerMode): Promise<void> {
  await caseDb.attempts.where("setId").equals(setId).filter((a) => a.mode === mode).delete();
}

/** What was chosen last time: the set, the mode, and each set's practised cases. */
export interface TrainerPrefs {
  setId: string;
  mode: TrainerMode;
  /** Practised case ids by set; a set not here practises all its cases. */
  selected: Record<string, string[]>;
}

export async function getPrefs(fallback: TrainerPrefs): Promise<TrainerPrefs> {
  const entry = await caseDb.prefs.get("prefs");
  // Written by setPrefs below.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return entry ? { ...fallback, ...(entry.value as Partial<TrainerPrefs>) } : fallback;
}

export async function setPrefs(prefs: TrainerPrefs): Promise<void> {
  await caseDb.prefs.put({ key: "prefs", value: prefs });
}
