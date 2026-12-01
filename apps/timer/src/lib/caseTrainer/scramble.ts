// Scrambles for the case trainer. A case is set up by undoing its alg (with a
// random turn on each side, so it's seen from every angle). Undoing the alg
// as-is would give the alg away, so where cubing.js has a solver for the
// puzzle, the scramble is instead a solution to that position, undone: it
// reaches the same case but reads like any other scramble. Puzzles without a
// solver (Square-1) fall back to the undone alg, with the random turns.
//
// The solvers run in cubing.js's web worker, so the page never stalls.

import type { CaseSet, TrainerCase } from "@bengottschalk/timer-core/caseTrainer";
import { timerEvent } from "@bengottschalk/timer-core/events";
import type { KPattern } from "cubing/kpuzzle";
import type { Alg } from "cubing/alg";
import { loadAlg, loadPuzzles, loadSearch } from "../cubing";

type Solver = (pattern: KPattern) => Promise<Alg>;
type SearchModule = Awaited<ReturnType<typeof loadSearch>>;

/** cubing.js's solvers, by the puzzle id they solve. */
const SOLVERS: Record<string, (search: SearchModule) => Solver> = {
  "3x3x3": (search) => search.experimentalSolve3x3x3IgnoringCenters,
  "2x2x2": (search) => search.experimentalSolve2x2x2,
  skewb: (search) => search.solveSkewb,
  pyraminx: (search) => search.solvePyraminx,
};

/** Every way to hold a cube: each face on top (x, z), then each turn of it (y). */
const ROTATIONS = ["", "y", "y2", "y'"].flatMap((y) => ["", "x", "x2", "x'", "z", "z'"].map((r) => `${r} ${y}`.trim()));

/**
 * The position with the whole puzzle turned so its centers are where they
 * started, for puzzles whose centers move (an alg with a rotation or a slice
 * turn like M ends with the cube held another way).
 */
export function withCentersHome(pattern: KPattern): KPattern {
  const centers = pattern.patternData.CENTERS;
  if (!centers) return pattern;
  for (const rotation of ROTATIONS) {
    const turned = rotation ? pattern.applyAlg(rotation) : pattern;
    if (turned.patternData.CENTERS.pieces.every((piece, slot) => piece === slot)) return turned;
  }
  return pattern;
}

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];

/** A Square-1 turn amount the usual way, from −5 to 6. */
const tidy = (n: number) => ((((n + 5) % 12) + 12) % 12) - 5;

/**
 * Square-1 turns written next to each other, like `(1, 0) (3, 0)`, as one
 * (`(4, 0)`), with `(0, 0)` left out. Other notation is left alone.
 */
export function joinSquare1Turns(text: string): string {
  let result = text;
  const adjacent = /\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)/;
  let match: RegExpExecArray | null;
  while ((match = adjacent.exec(result))) {
    const [whole, a, b, c, d] = match;
    result = result.replace(whole, `(${tidy(Number(a) + Number(c))}, ${tidy(Number(b) + Number(d))})`);
  }
  return result.replace(/\(\s*0\s*,\s*0\s*\)\s*/g, "").replace(/\s+/g, " ").trim();
}

/** The moves that set up `item` from solved: its alg undone, with a random adjustment before and after it. */
export async function caseSetup(set: CaseSet, item: TrainerCase, random: () => number = Math.random): Promise<string> {
  const { Alg } = await loadAlg();
  const before = pick(set.adjustments.before, random);
  const after = pick(set.adjustments.after, random);
  const setup = new Alg(`${before} ${item.algs[0]} ${after}`).invert().toString();
  // cubing.js writes the inverse of F2 as F2'; scrambles write it F2.
  return joinSquare1Turns(setup.replaceAll("2'", "2"));
}

/** A scramble that sets up `item` (see the top of this file). */
export async function caseScramble(set: CaseSet, item: TrainerCase, random: () => number = Math.random): Promise<string> {
  const setup = await caseSetup(set, item, random);
  const puzzleId = timerEvent(set.eventId).puzzleId;
  const solver = puzzleId ? SOLVERS[puzzleId] : undefined;
  if (!puzzleId || !solver) return setup;
  const [{ puzzles }, search] = await Promise.all([loadPuzzles(), loadSearch()]);
  const kpuzzle = await puzzles[puzzleId].kpuzzle();
  const pattern = withCentersHome(kpuzzle.defaultPattern().applyAlg(setup));
  const solution = await solver(search)(pattern);
  return solution.invert().toString().replaceAll("2'", "2");
}
