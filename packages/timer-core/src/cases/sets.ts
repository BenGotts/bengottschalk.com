// The case sets, which events offer which, and the cases saved on solves.

import { OLL_CASES, OLL_GROUPS } from "./oll";
import { PLL_CASES, PLL_GROUPS } from "./pll";
import { SQ1_OBL_SET, SQ1_PBL_SET } from "./sq1";
import type { CaseDef, CaseLayer, CaseSet, CaseSetId, SolveCase } from "./types";

export type { CaseDef, CaseGroup, CaseLayer, CasePair, CaseSet, CaseSetId, CaseSource, SolveCase } from "./types";

export const CASE_SETS: Record<CaseSetId, CaseSet> = {
  oll: { id: "oll", name: "OLL", puzzle: "3x3x3", picture: "orientation", typeHint: "27", groups: OLL_GROUPS, cases: OLL_CASES },
  pll: { id: "pll", name: "PLL", puzzle: "3x3x3", picture: "permutation", typeHint: "Ua", groups: PLL_GROUPS, cases: PLL_CASES },
  "sq1-obl": SQ1_OBL_SET,
  "sq1-pbl": SQ1_PBL_SET,
};

/** One pick the case picker asks for: a set, and for puzzles tagged a layer at a time, which layer. */
export interface CaseStep {
  set: CaseSetId;
  layer?: CaseLayer;
}

const CFOP: readonly CaseStep[] = [{ set: "oll" }, { set: "pll" }];

/**
 * What can be tagged after a solve, by event, in the order the picker asks.
 * Another event (3BLD, say) is one more line. Square-1 asks for each set
 * once per layer.
 */
export const CASE_STEPS: Readonly<Record<string, readonly CaseStep[]>> = {
  "333": CFOP,
  "333oh": CFOP,
  sq1: [
    { set: "sq1-obl", layer: "top" },
    { set: "sq1-obl", layer: "bottom" },
    { set: "sq1-pbl", layer: "top" },
    { set: "sq1-pbl", layer: "bottom" },
  ],
};

/** The sets in some steps, by name: "OLL and PLL", "OBL and PBL". */
export function caseSetsLabel(steps: readonly CaseStep[]): string {
  const names = [...new Set(steps.map((step) => CASE_SETS[step.set].name))];
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The sets that name a top and a bottom case together, among steps that ask for both layers. */
export function pairedSets(steps: readonly CaseStep[]): CaseSet[] {
  const ids = [...new Set(steps.map((step) => step.set))];
  return ids.map((id) => CASE_SETS[id]).filter((set) =>
    set.pair !== undefined && steps.some((step) => step.set === set.id && step.layer === "top") && steps.some((step) => step.set === set.id && step.layer === "bottom"));
}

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

/** The step for the same set's other layer (Square-1's OBL bottom for its top, say); null for sets not tagged by layer. */
const otherLayer = (step: CaseStep): CaseStep | null =>
  step.layer ? { set: step.set, layer: step.layer === "top" ? "bottom" : "top" } : null;

/** Whether `key` on `step` can go with `other` on the set's other layer (always, for a set whose layers don't depend on each other). */
function goTogether(step: CaseStep, key: string, other: string): boolean {
  const set = CASE_SETS[step.set];
  if (!set.pair || !step.layer) return true;
  return (step.layer === "top" ? set.pair(key, other) : set.pair(other, key)) !== null;
}

/**
 * The cases `step` can still be, given what the solve's other layer was
 * tagged as: for Square-1's OBL, only bottoms whose colors make a whole
 * puzzle with the top (an L top leaves L and line). Null when any can.
 */
export function allowedCases(cases: readonly SolveCase[] | null | undefined, step: CaseStep): CaseDef[] | null {
  const other = otherLayer(step);
  const otherCase = other && caseFor(cases, other);
  if (!otherCase) return null;
  const set = CASE_SETS[step.set];
  const allowed = set.cases.filter((c) => goTogether(step, c.key, otherCase.case));
  return allowed.length === set.cases.length ? null : allowed;
}

/**
 * withCase, but never leaving a pair that can't be: a pick that doesn't go
 * with the other layer's case clears that one (returned as `cleared`, so it
 * can be said), rather than saving a puzzle that can't exist.
 */
export function withCaseChecked(
  cases: readonly SolveCase[] | null | undefined, step: CaseStep, key: string | null, source: SolveCase["source"] = "manual",
): { cases: SolveCase[]; cleared: SolveCase | null } {
  const next = withCase(cases, step, key, source);
  const other = otherLayer(step);
  const otherCase = other && caseFor(next, other);
  if (key === null || !other || !otherCase || goTogether(step, key, otherCase.case)) return { cases: next, cleared: null };
  return { cases: withCase(next, other, null), cleared: otherCase };
}

/** Typing "0" or "skip" picks the set's skip; so does "s" when no case starts with s. */
const SKIP_WORDS = new Set(["0", "skip"]);

const compact = (name: string) => name.toLowerCase().replaceAll(" ", "");

/**
 * How a case can be typed by its key: without spaces ("leftkite"), and for
 * a key with a side, the side's first letter and the rest ("lkite", "bt" for
 * black T).
 */
function typedForms(key: string): string[] {
  const sided = /^(left|right|black|white) (.+)$/.exec(key.toLowerCase());
  return sided ? [compact(key), sided[1][0] + compact(sided[2])] : [compact(key)];
}

/**
 * What typed text picks in a set, for the picker's keyboard entry: OLL
 * numbers ("27"), PLL and PBL names ("ua", "jm", any case; a PBL case's 3×3
 * name too, "jb" for Ja), and OBL names ("kite", or "lkite" or "leftkite"
 * for left kite). `exact` is the case the text names, if any (by key before
 * another name: "ja" is Makanaming Ja, not Jm, whose 3×3 name is Ja);
 * `candidates` the cases it could still become. A pick is certain once
 * `exact` is the only candidate. With `allowed`, only those cases count.
 */
export function matchTyped(set: CaseSet, text: string, allowed?: readonly CaseDef[] | null): { exact: CaseDef | null; candidates: CaseDef[] } {
  const typed = compact(text.trim());
  if (typed === "") return { exact: null, candidates: [] };
  const pool = allowed ?? set.cases;
  const skip = pool.find((c) => c.group === "skip");
  const named = pool.filter((c) => c.group !== "skip");
  const byKey = named.filter((c) => typedForms(c.key).some((form) => form.startsWith(typed)));
  const byAlias = named.filter((c) => !byKey.includes(c) && (c.aliases ?? []).some((alias) => compact(alias).startsWith(typed)));
  const candidates = [...byKey, ...byAlias];
  if (skip && (SKIP_WORDS.has(typed) || (typed === "s" && candidates.length === 0))) return { exact: skip, candidates: [skip] };
  const exact = byKey.find((c) => typedForms(c.key).includes(typed))
    ?? candidates.find((c) => (c.aliases ?? []).some((alias) => compact(alias) === typed));
  return { exact: exact ?? null, candidates };
}
