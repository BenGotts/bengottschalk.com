// The 40 COLL cases: after an OLL that leaves the cross oriented (21–27,
// "OCLL"), solving the corners outright, so the PLL is an edges-only one
// (Ua, Ub, H, Z) or a skip.
//
// Names and numbering are csTimer's (its COLL table, the same one its
// "COLL" scramble uses): H1–H4, Pi1–Pi6, U1–U6, T1–T6, L1–L6, S1–S6 and
// AS1–AS6, grouped by the corners' orientation (the OCLL). The cases with the
// corners already oriented aren't COLL: that's an OLL skip, then a PLL.
//
// Probabilities: of the 624 ways the top-layer corners can be (26
// orientations that aren't all oriented, each with 24 permutations), a case
// covers 16 (four turns of the layer before it, four after), 8 for H1 and H2,
// which look the same turned half way round. So each is its share of last
// layers with the edges oriented and the corners not: 1/39, or 1/78 for H1
// and H2. Within an OCLL a case is that over the OCLL's share (1/13 for H,
// 2/13 for the rest). cases.test.ts counts them again.
//
// Some algorithms are two well-known ones together (a Sune then a
// Niklas, say), which is fine for drawing the case.

import type { CaseDef, CaseGroup } from "./types";

export const COLL_GROUPS: readonly CaseGroup[] = [
  { id: "H", name: "H (OLL 21)" },
  { id: "Pi", name: "Pi (OLL 22)" },
  { id: "U", name: "U (OLL 23)" },
  { id: "T", name: "T (OLL 24)" },
  { id: "L", name: "L (OLL 25)" },
  { id: "AS", name: "Antisune (OLL 26)" },
  { id: "S", name: "Sune (OLL 27)" },
];

/** The COLL group for each OLL that leaves the cross oriented (only these lead to a COLL). */
export const COLL_GROUP_OF_OLL: Readonly<Record<string, string>> = {
  "21": "H", "22": "Pi", "23": "U", "24": "T", "25": "L", "26": "AS", "27": "S",
};

/** The PLLs a COLL done right leaves: the edges-only ones, or a skip. */
export const PLL_AFTER_COLL: readonly string[] = ["skip", "Ua", "Ub", "H", "Z"];

/** [key, algorithm]; the group is the key's letters. */
const CASES: [string, string][] = [
  ["H1", "R U2 R' U' R U R' U' R U' R'"],
  ["H2", "F R U R' U' R U R' U' R U R' U' F'"],
  ["H3", "R U R' U R U L' U R' U' L"],
  ["H4", "F' Rw U R' U' Rw' F R2 U2 R' U' R U' R'"],
  ["Pi1", "R U2 R2 U' R2 U' R2 U2 R"],
  ["Pi2", "R2 D' R U2 R' D R U2 R' D' R U' R' D R U R"],
  ["Pi3", "R U' L' U R' U L U L' U L"],
  ["Pi4", "L' U' L U' L' U2 L Rw U R' U' Rw' F R F'"],
  ["Pi5", "L' U2 L U L' U L2 U' R' U L' U' R"],
  ["Pi6", "R U2 R' U' R U' R2 U L U' R U L'"],
  ["U1", "R U' L' U R' U' L R' U L U' R U L'"],
  ["U2", "R' U' R U' R' U2 R2 U R' U R U2 R'"],
  ["U3", "L' U2 L U L' U L R2 D' R U2 R' D R U2 R"],
  ["U4", "F' Rw U R' U' Rw' F R2 U R' U R U2 R'"],
  ["U5", "R2 D' R U2 R' D R U2 R"],
  ["U6", "R2 D R' U2 R D' R' U2 R'"],
  ["T1", "Rw U R' U' Rw' F R F'"],
  ["T2", "x' R U R' D R U' R' D' x"],
  ["T3", "R' U L U' R U L' F' Rw U R' U' Rw' F R"],
  ["T4", "R U2 R' U' R U' R2 U2 R U R' U R"],
  ["T5", "L' U2 L U L' U L Rw U R' U' Rw' F R F'"],
  ["T6", "F' Rw U R' U' Rw' F U' R U' R' U2 R"],
  ["L1", "F' Rw U R' U' Rw' F R"],
  ["L2", "F R' F' Rw U R U' Rw'"],
  ["L3", "F R U R' U' R U' R' U2 R U2 R' U' F'"],
  ["L4", "R U R' U R U2 R' L U2 L' U' L U' L'"],
  ["L5", "R' U2 R' D' R U2 R' D R2"],
  ["L6", "R U2 R D R' U2 R D' R2"],
  ["AS1", "R U2 R' U' R U' R'"],
  ["AS2", "R' U L U' R U L' R2 D' R U2 R' D R U2 R"],
  ["AS3", "R2 D R' U2 R D' R2 U' R U' R'"],
  ["AS4", "L' U R U' L U R'"],
  ["AS5", "R2 D R' U R D' R' U R' U' R U' R'"],
  ["AS6", "R2 D' R U2 R' D R U' L U' R U L'"],
  ["S1", "R U R' U R U2 R'"],
  ["S2", "R U' L' U R' U' L F' Rw U R' U' Rw' F R"],
  ["S3", "R2 D' R U2 R' D R2 U R' U R"],
  ["S4", "R U' L' U R' U' L"],
  ["S5", "R U R' U R U' R D R' U' R D' R2"],
  ["S6", "L' U R U' L U' R2 U' R2 U' R2 U2 R"],
];

/** H1 and H2 look the same turned half way round, so cover half as many states. */
const HALF = new Set(["H1", "H2"]);

export const COLL_CASES: readonly CaseDef[] = CASES.map(([key, alg]): CaseDef => ({
  id: `coll/${key}`,
  key,
  name: `COLL ${key}`,
  group: key.replace(/\d+$/, ""),
  probability: HALF.has(key) ? 1 / 78 : 1 / 39,
  alg,
}));
