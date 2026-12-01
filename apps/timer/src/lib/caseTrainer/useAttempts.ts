"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { CaseAttempt, TrainerMode } from "@bengottschalk/timer-core/caseTrainer";
import { caseDb } from "./store";

const NONE: CaseAttempt[] = [];

/** A set's attempts in one mode, oldest first, kept up to date as they change. */
export function useAttempts(setId: string, mode: TrainerMode): CaseAttempt[] {
  return useLiveQuery(
    () => caseDb.attempts.where("setId").equals(setId).filter((a) => a.mode === mode).sortBy("createdAt"),
    [setId, mode],
  ) ?? NONE;
}
