// The 3×3's cross: which face it was on, and whether it was an x-cross (the
// cross and a first pair together; see SolveCase.xcross).
//
// The case is the FACE, not a color: the face of the cube as it was held to
// scramble it (WCA orientation, the one the saved scramble is applied in),
// whose center color the cross was. The picker shows each face in the
// person's colors, so a white cross on a standard cube is U, and on a cube
// with another scheme whatever face white is on there.
//
// For a later analysis of the optimal cross or x-cross (not built yet), a
// solve gives everything it needs: its saved `scramble` and this face. Apply
// the scramble to a solved cube and solve the cross of that face's center
// piece (tracked as a piece, so scrambles with wide moves or rotations, which
// a typed custom scramble can have, still work). The saved scramble is the
// one solved: a timer solve saves the scramble shown when it started (a
// phone's, the one shown as it finished), a typed time the one shown, and a
// custom scramble is saved as typed once checked. Only solves that never had
// a scramble here have none (""): imported competition results, and imports
// from other timers that didn't keep one. Those can still be tagged, but
// the analysis has to pass over them.

import type { CaseDef, CaseGroup } from "./types";

export const CROSS_GROUPS: readonly CaseGroup[] = [{ id: "faces", name: "Cross" }];

/** The faces in the order the picker shows them: top and bottom, then around. */
export const CROSS_FACES = ["U", "D", "F", "B", "R", "L"] as const;
export type CrossFace = (typeof CROSS_FACES)[number];

export const CROSS_CASES: readonly CaseDef[] = CROSS_FACES.map((face): CaseDef => ({
  id: `cross/${face}`,
  key: face,
  name: `Cross on ${face}`,
  group: "faces",
  // Not a random case: whichever the solver chose. 1/6 is color neutral at random.
  probability: 1 / 6,
  alg: "",
}));

/**
 * What a typed letter picks for the cross: the face whose color's name
 * starts with it ("w" white, "o" orange, in the person's colors), else the
 * face with that letter ("u", "d", "f", "l"). Null when neither.
 */
export function crossFaceTyped(letter: string, colorNames: Readonly<Partial<Record<CrossFace, string>>>): CrossFace | null {
  const typed = letter.toLowerCase();
  if (typed.length !== 1) return null;
  const byColor = CROSS_FACES.find((face) => colorNames[face]?.toLowerCase().startsWith(typed));
  return byColor ?? CROSS_FACES.find((face) => face.toLowerCase() === typed) ?? null;
}
