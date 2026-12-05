// The case sets, which events offer which, and the cases saved on solves.

import { OLL_CASES, OLL_GROUPS } from "./oll";
import { PLL_CASES, PLL_GROUPS } from "./pll";
import type { CaseDef, CaseLayer, CaseSet, CaseSetId, SolveCase } from "./types";

export type { CaseDef, CaseGroup, CaseLayer, CaseSet, CaseSetId, CaseSource, SolveCase } from "./types";

export const CASE_SETS: Record<CaseSetId, CaseSet> = {
  oll: { id: "oll", name: "OLL", picture: "orientation", groups: OLL_GROUPS, cases: OLL_CASES },
  pll: { id: "pll", name: "PLL", picture: "permutation", groups: PLL_GROUPS, cases: PLL_CASES },
};

/** One pick the case picker asks for: a set, and for puzzles tagged a layer at a time, which layer. */
export interface CaseStep {
  set: CaseSetId;
  layer?: CaseLayer;
}

const CFOP: readonly CaseStep[] = [{ set: "oll" }, { set: "pll" }];

/**
 * What can be tagged after a solve, by event, in the order the picker asks.
 * Another event (3BLD, say) is one more line; Square-1 will ask for a set
 * once per layer ({ set: "obl", layer: "top" }, then "bottom").
 */
export const CASE_STEPS: Readonly<Record<string, readonly CaseStep[]>> = {
  "333": CFOP,
  "333oh": CFOP,
};

/** The picks an event's solves can be tagged with (none for most events). */
export const caseStepsFor = (eventId: string): readonly CaseStep[] => CASE_STEPS[eventId] ?? [];

const BY_ID = new Map(Object.values(CASE_SETS).flatMap((set) => set.cases.map((c) => [c.id, c] as const)));

/** A case by its set and key; undefined for one this version doesn't know (a newer set's, say). */
export const caseDef = (set: string, key: string): CaseDef | undefined => BY_ID.get(`${set}/${key}`);

const sameStep = (entry: Pick<SolveCase, "set" | "layer">, step: CaseStep) => entry.set === step.set && (entry.layer ?? null) === (step.layer ?? null);

/** The case a solve was tagged with for a step, if any. */
export function caseFor(cases: readonly SolveCase[] | null | undefined, step: CaseStep): SolveCase | undefined {
  return cases?.find((entry) => sameStep(entry, step));
}

/**
 * A solve's cases with the one for `step` set to `key` (or, with null,
 * removed). Never null, so a cleared list syncs as empty (see the server's
 * KEPT_WHEN_NOT_SENT).
 */
export function withCase(cases: readonly SolveCase[] | null | undefined, step: CaseStep, key: string | null, source: SolveCase["source"] = "manual"): SolveCase[] {
  const others = (cases ?? []).filter((entry) => !sameStep(entry, step));
  if (key === null) return others;
  return [...others, { set: step.set, case: key, ...(step.layer ? { layer: step.layer } : {}), source }];
}

/** Typing "s", "0" or "skip" picks the set's skip. */
const SKIP_WORDS = new Set(["s", "0", "skip"]);

/**
 * What typed text picks in a set, for the picker's keyboard entry: OLL
 * numbers ("27") and PLL names ("ua", any case). `exact` is the case the text
 * names, if any; `candidates` the cases it could still become. A pick is
 * certain once `exact` is the only candidate.
 */
export function matchTyped(set: CaseSet, text: string): { exact: CaseDef | null; candidates: CaseDef[] } {
  const typed = text.trim().toLowerCase();
  if (typed === "") return { exact: null, candidates: [] };
  const skip = set.cases.find((c) => c.key === "skip");
  if (SKIP_WORDS.has(typed) && skip) return { exact: skip, candidates: [skip] };
  const named = set.cases.filter((c) => c.key !== "skip");
  const candidates = named.filter((c) => c.key.toLowerCase().startsWith(typed));
  return { exact: candidates.find((c) => c.key.toLowerCase() === typed) ?? null, candidates };
}
