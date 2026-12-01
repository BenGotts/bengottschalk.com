import type { CaseSet } from "@bengottschalk/timer-core/caseTrainer";
import { LAST_LAYER_ADJUSTMENTS } from "./common";

/** 3×3 PLL: the 21 permutations of the last layer. */
export const PLL: CaseSet = {
  id: "333-pll",
  name: "PLL",
  description: "3×3 last layer permutation: all 21 cases.",
  eventId: "333",
  adjustments: LAST_LAYER_ADJUSTMENTS,
  picture: { kind: "lastLayer", stickering: "PLL" },
  cases: [
    { id: "aa", name: "Aa", group: "Corners only", algs: ["x R' U R' D2 R U' R' D2 R2 x'", "x L2 D2 L' U' L D2 L' U L' x'"] },
    { id: "ab", name: "Ab", group: "Corners only", algs: ["x R2 D2 R U R' D2 R U' R x'"] },
    { id: "e", name: "E", group: "Corners only", algs: ["x' R U' R' D R U R' D' R U R' D R U' R' D' x"] },
    { id: "h", name: "H", group: "Edges only", algs: ["M2 U M2 U2 M2 U M2"] },
    { id: "ua", name: "Ua", group: "Edges only", algs: ["M2 U M U2 M' U M2", "R U' R U R U R U' R' U' R2"] },
    { id: "ub", name: "Ub", group: "Edges only", algs: ["M2 U' M U2 M' U' M2", "R2 U R U R' U' R' U' R' U R'"] },
    { id: "z", name: "Z", group: "Edges only", algs: ["M' U M2 U M2 U M' U2 M2"] },
    { id: "ja", name: "Ja", group: "Adjacent swap", algs: ["x R2 F R F' R U2 r' U r U2 x'", "R' U L' U2 R U' R' U2 R L"] },
    { id: "jb", name: "Jb", group: "Adjacent swap", algs: ["R U R' F' R U R' U' R' F R2 U' R'"] },
    { id: "t", name: "T", group: "Adjacent swap", algs: ["R U R' U' R' F R2 U' R' U' R U R' F'"] },
    { id: "f", name: "F", group: "Adjacent swap", algs: ["R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"] },
    { id: "ra", name: "Ra", group: "Adjacent swap", algs: ["R U' R' U' R U R D R' U' R D' R' U2 R'"] },
    { id: "rb", name: "Rb", group: "Adjacent swap", algs: ["R2 F R U R U' R' F' R U2 R' U2 R"] },
    { id: "ga", name: "Ga", group: "G perms", algs: ["R2 U R' U R' U' R U' R2 U' D R' U R D'"] },
    { id: "gb", name: "Gb", group: "G perms", algs: ["R' U' R U D' R2 U R' U R U' R U' R2 D"] },
    { id: "gc", name: "Gc", group: "G perms", algs: ["R2 U' R U' R U R' U R2 U D' R U' R' D"] },
    { id: "gd", name: "Gd", group: "G perms", algs: ["R U R' U' D R2 U' R U' R' U R' U R2 D'"] },
    { id: "v", name: "V", group: "Diagonal swap", algs: ["R' U R' U' y R' F' R2 U' R' U R' F R F"] },
    { id: "y", name: "Y", group: "Diagonal swap", algs: ["F R U' R' U' R U R' F' R U R' U' R' F R F'"] },
    { id: "na", name: "Na", group: "Diagonal swap", algs: ["R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"] },
    { id: "nb", name: "Nb", group: "Diagonal swap", algs: ["R' U R U' R' F' U' F R U R' F R' F' R U' R"] },
  ],
};
