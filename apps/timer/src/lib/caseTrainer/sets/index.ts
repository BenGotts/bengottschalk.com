// The case sets the trainer offers. A new set (Skewb, Pyraminx L4E, 2×2
// CLL, …) is a data file like these, added to the list: the trainer works
// out scrambles for any puzzle cubing.js knows (see ../scramble.ts).

import type { CaseSet } from "@bengottschalk/timer-core/caseTrainer";
import { COLL } from "./coll";
import { OLL } from "./oll";
import { PLL } from "./pll";
import { SQUARE1_PBL } from "./sq1Pbl";

export const CASE_SETS: readonly CaseSet[] = [PLL, OLL, COLL, SQUARE1_PBL];

export function caseSetById(id: string): CaseSet | undefined {
  return CASE_SETS.find((set) => set.id === id);
}
