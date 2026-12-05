// The 21 PLL cases (and the skip), by their standard names.
//
// Probabilities: of the 288 ways the top layer's pieces can be permuted
// (with the edges' and corners' parities matching), a case covers 16 (four
// turns of the layer before it, four after), fewer when it looks the same
// turned round: 1/18 for most, 1/36 for Z and E, 1/72 for H, Na, Nb and the
// skip. cases.test.ts counts them again.

import type { CaseDef, CaseGroup } from "./types";

export const PLL_GROUPS: readonly CaseGroup[] = [
  { id: "skip", name: "Skip" },
  { id: "edges", name: "Edges only" },
  { id: "corners", name: "Corners only" },
  { id: "adjacent", name: "Adjacent corner swap" },
  { id: "diagonal", name: "Diagonal corner swap" },
];

/** [name, group, probability, algorithm] */
const CASES: [string, string, number, string][] = [
  ["Aa", "corners", 1 / 18, "x R' U R' D2 R U' R' D2 R2 x'"],
  ["Ab", "corners", 1 / 18, "x R2 D2 R U R' D2 R U' R x'"],
  ["E", "corners", 1 / 36, "x' R U' R' D R U R' D' R U R' D R U' R' D' x"],
  ["F", "adjacent", 1 / 18, "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"],
  ["Ga", "adjacent", 1 / 18, "R2 U R' U R' U' R U' R2 U' D R' U R D'"],
  ["Gb", "adjacent", 1 / 18, "R' U' R U D' R2 U R' U R U' R U' R2 D"],
  ["Gc", "adjacent", 1 / 18, "R2 U' R U' R U R' U R2 U D' R U' R' D"],
  ["Gd", "adjacent", 1 / 18, "R U R' U' D R2 U' R U' R' U R' U R2 D'"],
  ["H", "edges", 1 / 72, "M2 U M2 U2 M2 U M2"],
  ["Ja", "adjacent", 1 / 18, "R' U L' U2 R U' R' U2 R L"],
  ["Jb", "adjacent", 1 / 18, "R U R' F' R U R' U' R' F R2 U' R'"],
  ["Na", "diagonal", 1 / 72, "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"],
  ["Nb", "diagonal", 1 / 72, "R' U R U' R' F' U' F R U R' F R' F' R U' R"],
  ["Ra", "adjacent", 1 / 18, "R U' R' U' R U R D R' U' R D' R' U2 R'"],
  ["Rb", "adjacent", 1 / 18, "R2 F R U R U' R' F' R U2 R' U2 R"],
  ["T", "adjacent", 1 / 18, "R U R' U' R' F R2 U' R' U' R U R' F'"],
  ["Ua", "edges", 1 / 18, "M2 U M U2 M' U M2"],
  ["Ub", "edges", 1 / 18, "M2 U' M U2 M' U' M2"],
  ["V", "diagonal", 1 / 18, "R U' R U R' D R D' R U' D R2 U R2 D' R2"],
  ["Y", "diagonal", 1 / 18, "F R U' R' U' R U R' F' R U R' U' R' F R F'"],
  ["Z", "edges", 1 / 36, "M' U M2 U M2 U M' U2 M2"],
];

export const PLL_CASES: readonly CaseDef[] = [
  { id: "pll/skip", key: "skip", name: "PLL skip", group: "skip", probability: 1 / 72, alg: "" },
  ...CASES.map(([name, group, probability, alg]): CaseDef => ({ id: `pll/${name}`, key: name, name, group, probability, alg })),
];
