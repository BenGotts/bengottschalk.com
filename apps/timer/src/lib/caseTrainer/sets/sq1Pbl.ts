import type { CaseSet, TrainerCase } from "@bengottschalk/timer-core/caseTrainer";

/**
 * [group, name, alg] for each case. A name is the top layer's case, then the
 * bottom's ("–" for solved): Adj and Diag swap two corners (next to each
 * other, or across), the PLL letters move pieces as on a 3×3, and "edges"
 * swaps two edges (next to each other, or opposite). Each layer is read as
 * seen from outside: the bottom from below, as the scramble picture draws it.
 *
 * The algs are short ones found by computer search (the parity ones put
 * together from two), not hand-picked: swap in your own as you like. The set's
 * test checks every alg against its name with cubing.js.
 */
const CASES: [string, string, string][] = [
  ["Corners", "Adj/Adj", "(1, 0) / (6, 3) / (2, 2) / (4, -5) / (-1, 0)"],
  ["Corners", "Adj/Diag", "(1, 0) / (-4, 6) / (0, 3) / (6, 2) / (0, 4) / (3, 6) / (0, -2) / (-1, 0)"],
  ["Corners", "Diag/Adj", "(1, 0) / (0, 2) / (0, 3) / (-4, 0) / (-2, 6) / (3, 6) / (4, 6) / (-1, 0)"],
  ["Corners", "Diag/Diag", "(1, 0) / (-4, 2) / (4, -2) / (-1, 0)"],
  ["Corner parity", "Adj/–", "(1, 0) / (-4, 6) / (0, 3) / (-5, 3) / (5, -3) / (0, -3) / (4, 6) / (3, -1) / (-3, -3) / (1, 0) / (-2, 4) / (2, -4) / (-1, 6) / (3, 3) / (-1, 1)"],
  ["Corner parity", "Diag/–", "(1, 0) / (-3, 3) / (3, -3) / (0, -1) / (-3, -3) / (1, 0) / (-2, 4) / (2, -4) / (-1, 6) / (3, 3) / (-1, 1)"],
  ["Corner parity", "–/Adj", "(1, 0) / (-3, -1) / (0, -3) / (-1, 3) / (3, -5) / (6, -3) / (3, 1) / (0, 2) / (-3, -3) / (1, 2) / (-2, 4) / (2, -4) / (-1, 4) / (3, 3) / (-1, 1)"],
  ["Corner parity", "–/Diag", "(1, 0) / (-4, 2) / (4, -2) / (0, -1) / (-3, -3) / (1, 0) / (-2, 4) / (2, -4) / (-1, 0) / (3, 3) / (-1, 1)"],
  ["One layer edges", "Ua/–", "(1, 0) / (-1, 2) / (4, 1) / (0, 3) / (3, 6) / (-1, 5) / (1, -2) / (-1, 0)"],
  ["One layer edges", "Ub/–", "(0, -1) / (-2, 1) / (2, 5) / (6, 3) / (0, 3) / (1, -5) / (5, -4) / (0, 1)"],
  ["One layer edges", "H/–", "(1, -1) / (-3, 3) / (3, -3) / (2, 0) / (-3, 3) / (3, -3) / (0, 1)"],
  ["One layer edges", "Z/–", "(1, -1) / (-3, -3) / (6, 3) / (5, 5) / (-5, 4) / (3, 3) / (-1, 1)"],
  ["One layer edges", "–/Ua", "(1, 0) / (-1, 2) / (1, 4) / (0, 3) / (0, -3) / (-1, 5) / (1, -2) / (-1, 0)"],
  ["One layer edges", "–/Ub", "(1, 0) / (-1, 2) / (1, -5) / (0, 3) / (6, 3) / (2, 5) / (4, -5) / (-1, 0)"],
  ["One layer edges", "–/H", "(1, -1) / (-3, 3) / (3, -3) / (0, 1) / (-3, 3) / (3, -3) / (-1, 0)"],
  ["One layer edges", "–/Z", "(1, -1) / (-3, -3) / (6, 3) / (1, 1) / (-1, 2) / (3, 3) / (-1, 1)"],
  ["Both layers edges", "Ua/Ua", "(1, 0) / (-1, 2) / (1, 1) / (-1, 2) / (1, -5) / (-1, 0)"],
  ["Both layers edges", "Ua/Ub", "(1, 0) / (-1, 5) / (1, -5) / (3, 6) / (3, 0) / (5, 5) / (1, -2) / (-1, 0)"],
  ["Both layers edges", "Ua/H", "(1, 0) / (-3, 3) / (0, 5) / (0, 3) / (-4, 3) / (4, -3) / (6, 3) / (4, 3) / (-1, 0)"],
  ["Both layers edges", "Ua/Z", "(1, 0) / (-1, 2) / (1, 1) / (0, -3) / (3, 0) / (3, 0) / (5, 5) / (1, -2) / (-1, 0)"],
  ["Both layers edges", "Ub/Ua", "(1, 0) / (-1, 5) / (1, -5) / (0, 3) / (3, 0) / (5, 5) / (1, -2) / (-1, 0)"],
  ["Both layers edges", "Ub/Ub", "(1, 0) / (5, -1) / (1, -2) / (5, 5) / (4, -5) / (-1, 0)"],
  ["Both layers edges", "Ub/H", "(1, 0) / (-4, -3) / (0, 3) / (3, -4) / (-2, 3) / (6, 3) / (1, 6) / (3, -3) / (-1, 0)"],
  ["Both layers edges", "Ub/Z", "(1, 0) / (-1, 2) / (1, 1) / (0, -3) / (3, 6) / (6, -3) / (5, 5) / (4, -5) / (-1, 0)"],
  ["Both layers edges", "H/Ua", "(1, 0) / (-3, 3) / (-1, 6) / (3, 0) / (3, -4) / (-3, 4) / (-3, 0) / (4, 3) / (-1, 0)"],
  ["Both layers edges", "H/Ub", "(1, 0) / (-4, -3) / (3, 0) / (3, -4) / (3, -2) / (6, 3) / (6, 1) / (3, -3) / (-1, 0)"],
  ["Both layers edges", "H/H", "(1, 0) / (5, -1) / (4, 4) / (-1, -1) / (4, -2) / (-1, 0)"],
  ["Both layers edges", "H/Z", "(1, -1) / (-3, -3) / (1, 4) / (4, -2) / (1, -5) / (6, 3) / (3, 3) / (-1, 1)"],
  ["Both layers edges", "Z/Ua", "(1, 0) / (-1, 2) / (1, 1) / (0, -3) / (0, 3) / (3, 0) / (5, 5) / (1, -2) / (-1, 0)"],
  ["Both layers edges", "Z/Ub", "(1, 0) / (-1, 2) / (1, 1) / (0, -3) / (6, 3) / (6, -3) / (5, 5) / (4, -5) / (-1, 0)"],
  ["Both layers edges", "Z/H", "(1, -1) / (-3, -3) / (5, 2) / (-4, 2) / (5, -1) / (6, 3) / (3, 3) / (-1, 1)"],
  ["Both layers edges", "Z/Z", "(1, 0) / (-4, 5) / (-5, -5) / (-3, 3) / (5, 5) / (1, -2) / (-1, 0)"],
  ["Edge parity", "Adj edges/–", "/ (-3, 6) / (-3, -3) / (6, -3) / (-5, 0) / (0, 3) / (-3, -3) / (3, 0) / (0, -1) / (-3, -3) / (1, 0) / (-2, 4) / (2, -4) / (-1, 6) / (3, 3) / (-1, 1)"],
  ["Edge parity", "–/Adj edges", "/ (-3, 6) / (-3, -3) / (6, -3) / (0, 5) / (0, 3) / (-3, -3) / (3, 0) / (1, 0) / (-3, -3) / (1, 2) / (-2, 4) / (2, -4) / (-1, 4) / (3, 3) / (-1, 1)"],
  ["Edge parity", "Opp edges/–", "(1, 0) / (-3, -3) / (3, 0) / (-3, -3) / (6, -3) / (3, 3) / (0, -1) / (-3, -3) / (1, 0) / (-2, 4) / (2, -4) / (-1, 6) / (3, 3) / (-1, 1)"],
  ["Edge parity", "–/Opp edges", "(0, -1) / (-3, -3) / (3, 0) / (-3, -3) / (0, -3) / (3, 3) / (1, 0) / (-3, -3) / (1, 2) / (-2, 4) / (2, -4) / (-1, 4) / (3, 3) / (-1, 1)"],
];

/** Turning a layer a quarter (or half) turn leaves the case the same. */
const QUARTER_TURNS = [0, 3, 6, -3].flatMap((top) => [0, 3, 6, -3].map((bottom) => (top === 0 && bottom === 0 ? "" : `(${top}, ${bottom})`)));

/** Square-1 PBL: both layers permuted at once, with parity cases. A starting set: the corner cases, the edge cases with PLL letters, and single swaps. */
export const SQUARE1_PBL: CaseSet = {
  id: "sq1-pbl",
  name: "Square-1 PBL",
  description: "Square-1 permutation of both layers: corner swaps, edge cycles on one or both layers, and parity.",
  eventId: "sq1",
  adjustments: { before: QUARTER_TURNS, after: QUARTER_TURNS },
  cases: CASES.map(([group, name, alg]): TrainerCase => ({
    id: name.toLowerCase().replaceAll("–", "x").replaceAll(" edges", "-edges").replace("/", "_"),
    name,
    group,
    algs: [alg],
  })),
};
