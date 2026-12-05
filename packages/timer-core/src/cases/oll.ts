// The 57 OLL cases (and the skip), by their standard numbers and groups.
//
// Probabilities: of the 216 ways the top layer can be oriented (8 for the
// edges × 27 for the corners), a case covers 4 (turned each way it looks
// different), 2 (it looks the same turned half way round) or 1 (the same
// every way round). So most cases are 1/54; OLL 1, 21, 55, 56 and 57 are
// 1/108; OLL 20 and the skip are 1/216. cases.test.ts counts them again.

import type { CaseDef, CaseGroup } from "./types";

export const OLL_GROUPS: readonly CaseGroup[] = [
  { id: "skip", name: "Skip" },
  { id: "cross", name: "Cross (OCLL)" },
  { id: "corners", name: "Corners oriented" },
  { id: "dot", name: "Dot" },
  { id: "line", name: "Line (I)" },
  { id: "t", name: "T" },
  { id: "square", name: "Square" },
  { id: "small-l", name: "Small L" },
  { id: "fish", name: "Fish" },
  { id: "knight", name: "Knight move" },
  { id: "p", name: "P" },
  { id: "awkward", name: "Awkward" },
  { id: "small-lightning", name: "Small lightning" },
  { id: "big-lightning", name: "Big lightning" },
  { id: "c", name: "C" },
  { id: "w", name: "W" },
];

const ASYMMETRIC = 1 / 54;
const HALF_TURN = 1 / 108;
const QUARTER_TURN = 1 / 216;

/** [number, group, algorithm, nickname?]; the probability is 1/54 unless listed in SYMMETRIC. */
const CASES: [number, string, string, string?][] = [
  [1, "dot", "R U2 R2 F R F' U2 R' F R F'"],
  [2, "dot", "F R U R' U' F' f R U R' U' f'"],
  [3, "dot", "f R U R' U' f' U' F R U R' U' F'"],
  [4, "dot", "f R U R' U' f' U F R U R' U' F'"],
  [5, "square", "r' U2 R U R' U r"],
  [6, "square", "r U2 R' U' R U' r'"],
  [7, "small-lightning", "r U R' U R U2 r'"],
  [8, "small-lightning", "l' U' L U' L' U2 l"],
  [9, "fish", "R U R' U' R' F R2 U R' U' F'"],
  [10, "fish", "R U R' U R' F R F' R U2 R'"],
  [11, "small-lightning", "r U R' U R' F R F' R U2 r'"],
  [12, "small-lightning", "M' R' U' R U' R' U2 R U' M"],
  [13, "knight", "F U R U' R2 F' R U R U' R'"],
  [14, "knight", "R' F R U R' F' R F U' F'"],
  [15, "knight", "r' U' r R' U' R U r' U r"],
  [16, "knight", "r U r' R U R' U' r U' r'"],
  [17, "dot", "R U R' U R' F R F' U2 R' F R F'"],
  [18, "dot", "r U R' U R U2 r2 U' R U' R' U2 r"],
  [19, "dot", "M U R U R' U' M' R' F R F'"],
  [20, "dot", "r U R' U' M2 U R U' R' U' M'"],
  [21, "cross", "R U2 R' U' R U R' U' R U' R'", "H"],
  [22, "cross", "R U2 R2 U' R2 U' R2 U2 R", "Pi"],
  [23, "cross", "R2 D' R U2 R' D R U2 R", "Headlights"],
  [24, "cross", "r U R' U' r' F R F'", "Chameleon"],
  [25, "cross", "F' r U R' U' r' F R", "Bowtie"],
  [26, "cross", "R U2 R' U' R U' R'", "Antisune"],
  [27, "cross", "R U R' U R U2 R'", "Sune"],
  [28, "corners", "r U R' U' r' R U R U' R'"],
  [29, "awkward", "R U R' U' R U' R' F' U' F R U R'"],
  [30, "awkward", "F R' F R2 U' R' U' R U R' F2"],
  [31, "p", "R' U' F U R U' R' F' R"],
  [32, "p", "L U F' U' L' U L F L'"],
  [33, "t", "R U R' U' R' F R F'"],
  [34, "c", "R U R2 U' R' F R U R U' F'"],
  [35, "fish", "R U2 R2 F R F' R U2 R'"],
  [36, "w", "L' U' L U' L' U L U L F' L' F"],
  [37, "fish", "F R' F' R U R U' R'"],
  [38, "w", "R U R' U R U' R' U' R' F R F'"],
  [39, "big-lightning", "L F' L' U' L U F U' L'"],
  [40, "big-lightning", "R' F R U R' U' F' U R"],
  [41, "awkward", "R U R' U R U2 R' F R U R' U' F'"],
  [42, "awkward", "R' U' R U' R' U2 R F R U R' U' F'"],
  [43, "p", "F' U' L' U L F"],
  [44, "p", "F U R U' R' F'"],
  [45, "t", "F R U R' U' F'"],
  [46, "c", "R' U' R' F R F' U R"],
  [47, "small-l", "R' U' R' F R F' R' F R F' U R"],
  [48, "small-l", "F R U R' U' R U R' U' F'"],
  [49, "small-l", "r U' r2 U r2 U r2 U' r"],
  [50, "small-l", "r' U r2 U' r2 U' r2 U r'"],
  [51, "line", "F U R U' R' U R U' R' F'"],
  [52, "line", "R U R' U R U' B U' B' R'"],
  [53, "small-l", "l' U2 L U L' U' L U L' U l"],
  [54, "small-l", "r U2 R' U' R U R' U' R U' r'"],
  [55, "line", "R' F R U R U' R2 F' R2 U' R' U R U R'"],
  [56, "line", "r' U' r U' R' U R U' R' U R r' U r"],
  [57, "corners", "R U R' U' M' U R U' r'"],
];

const SYMMETRIC: Record<number, number> = { 1: HALF_TURN, 20: QUARTER_TURN, 21: HALF_TURN, 55: HALF_TURN, 56: HALF_TURN, 57: HALF_TURN };

export const OLL_CASES: readonly CaseDef[] = [
  { id: "oll/skip", key: "skip", name: "OLL skip", group: "skip", probability: QUARTER_TURN, alg: "" },
  ...CASES.map(([n, group, alg, nickname]): CaseDef => ({
    id: `oll/${n}`,
    key: String(n),
    name: `OLL ${n}`,
    ...(nickname ? { nickname } : {}),
    group,
    probability: SYMMETRIC[n] ?? ASYMMETRIC,
    alg,
  })),
];
