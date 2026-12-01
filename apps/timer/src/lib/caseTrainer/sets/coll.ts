import type { CaseSet, TrainerCase } from "@bengottschalk/timer-core/caseTrainer";
import { LAST_LAYER_ADJUSTMENTS } from "./common";

/**
 * [OLL shape, alg] for each COLL case. The algs are short ones found by a
 * search in <R, U, F, L, D> that keep the edges oriented (the set's test
 * checks each with cubing.js); cases are numbered within their shape by alg
 * length, not by any one alg sheet's numbering.
 */
const COLLS: [string, string][] = [
  ["H", "R U R' U R U' R' U R U2 R'"],
  ["H", "R U R' U R U L' U R' U' L"],
  ["H", "R' F2 R2 U2 R' F2 R U2 R2 F2 R"],
  ["H", "R U2 R2 F U' R2 U' R2 U F' U R"],
  ["Pi", "R U2 R2 U' R2 U' R2 U2 R"],
  ["Pi", "L' U R U' L U' R' U' R U' R'"],
  ["Pi", "R' F2 R U2 R U2 R' F2 U' R U' R'"],
  ["Pi", "R' U' F U' R2 U R2 U F' R2 U2 R'"],
  ["Pi", "R U R' U F2 R U2 R' U2 R' F2 R"],
  ["Pi", "R F' U' R2 U' F U F' R2 U F R'"],
  ["U", "R2 D' R U2 R' D R U2 R"],
  ["U", "R2 D R' U2 R D' R' U2 R'"],
  ["U", "F U2 R' D' R U2 R' D R F'"],
  ["U", "R' U2 R F U' R' U' R U F'"],
  ["U", "R U R' U R U2 R2 U' R U' R' U2 R"],
  ["U", "R' U' R F R2 D' R U R' D R2 U' F'"],
  ["T", "R U R D R' U' R D' R2"],
  ["T", "R' U' R' D' R U R' D R2"],
  ["T", "R U' R' U2 L R U' R' U L'"],
  ["T", "F R' D' R U2 R' D R U2 F'"],
  ["T", "R' U F' R' U2 R U2 F U' R' U R2"],
  ["T", "R U2 R' U' R U' R2 U2 R U R' U R"],
  ["L", "R' U2 R' D' R U2 R' D R2"],
  ["L", "R2 D R' U R D' R' U' R'"],
  ["L", "R2 D' R U' R' D R U R"],
  ["L", "R U2 R D R' U2 R D' R2"],
  ["L", "R U2 R' L' U R U' L U2 R'"],
  ["L", "R F' D2 F R' U2 R F' D2 F R'"],
  ["Sune", "R U R' U R U2 R'"],
  ["Sune", "R U' L' U R' U' L"],
  ["Sune", "R' U2 R U F R' U R U' F'"],
  ["Sune", "R L' U R' U' L U2 R U2 R'"],
  ["Sune", "F R' U2 R F' R' F U2 F' R"],
  ["Sune", "R U R' U L' U R U' L U2 R'"],
  ["Anti-Sune", "R U2 R' U' R U' R'"],
  ["Anti-Sune", "L' U R U' L U R'"],
  ["Anti-Sune", "F U R' U' R F' U' R' U2 R"],
  ["Anti-Sune", "R U2 R' U2 L' U R U' L R'"],
  ["Anti-Sune", "R' F U2 F' R F R' U2 R F'"],
  ["Anti-Sune", "R U2 L' U R' U' L U' R U' R'"],
  ["O", "R U' L U2 R' U R U2 L' R'"],
  ["O", "R U' R2 F2 U' R F2 R' U F2 R2 U R'"],
];

/** The two cases with the corners already oriented, by which corners swap. */
const SWAP_NAMES = ["Adjacent swap", "Diagonal swap"];

/** 3×3 COLL: the last layer's corners in one alg with its edges oriented (40 cases, plus the 2 with corners oriented). */
export const COLL: CaseSet = {
  id: "333-coll",
  name: "COLL",
  description: "3×3 corners of the last layer with edges oriented, leaving an EPLL: 42 cases.",
  eventId: "333",
  adjustments: LAST_LAYER_ADJUSTMENTS,
  picture: { kind: "lastLayer", stickering: "COLL" },
  cases: COLLS.map(([shape, alg], i): TrainerCase => {
    const number = COLLS.slice(0, i).filter(([s]) => s === shape).length + 1;
    const name = shape === "O" ? `O ${SWAP_NAMES[number - 1]}` : `${shape} ${number}`;
    return { id: name.toLowerCase().replaceAll(" ", "-"), name, group: shape, algs: [alg] };
  }),
};
