// A small 3×3 sticker model, enough to draw a last-layer case from its
// algorithm without loading cubing.js: every sticker has a position and the
// direction it faces, and a move turns the stickers in its layers a quarter
// turn at a time. Checked against cubing.js in cube.test.ts.
//
// Coordinates: x to the right (R), y up (U), z to the front (F), each -1, 0
// or 1 for a piece's layer.

export type Face = "U" | "R" | "F" | "D" | "L" | "B";

type Vec = readonly [number, number, number];

interface Sticker {
  pos: Vec;
  normal: Vec;
  color: Face;
}

const NORMALS: Record<Face, Vec> = {
  U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1],
};

/**
 * Each move as the face it turns like (clockwise looking at that face) and
 * which layers it takes, counted from that face inwards: 1 the face's own
 * layer, 0 the middle, -1 the far side.
 */
const MOVES: Record<string, { face: Face; layers: readonly number[] }> = {
  U: { face: "U", layers: [1] }, D: { face: "D", layers: [1] }, R: { face: "R", layers: [1] },
  L: { face: "L", layers: [1] }, F: { face: "F", layers: [1] }, B: { face: "B", layers: [1] },
  // Slices follow the face they're named after: M like L, E like D, S like F.
  M: { face: "L", layers: [0] }, E: { face: "D", layers: [0] }, S: { face: "F", layers: [0] },
  // Rotations turn the whole cube: x like R, y like U, z like F.
  x: { face: "R", layers: [1, 0, -1] }, y: { face: "U", layers: [1, 0, -1] }, z: { face: "F", layers: [1, 0, -1] },
};

export interface Move {
  /** U, R, F, D, L, B, M, E, S, x, y or z. */
  base: string;
  /** Two layers (Rw, or r): the face and the middle. */
  wide: boolean;
  /** Quarter turns clockwise: 1, 2 or 3 (3 is a prime). */
  turns: 1 | 2 | 3;
}

const TOKEN = /^([URFDLBMESxyz])(w?)(\d*)('?)$/;
const WIDE_LOWER = /^([urfdlb])(\d*)('?)$/;

/** Reads an algorithm in WCA notation (plus slices, wide moves and rotations); throws on anything else. */
export function parseAlg(alg: string): Move[] {
  const moves: Move[] = [];
  for (const token of alg.replace(/[()]/g, " ").split(/\s+/).filter(Boolean)) {
    const lower = WIDE_LOWER.exec(token);
    const match = lower ? [token, lower[1].toUpperCase(), "w", lower[2], lower[3]] : TOKEN.exec(token);
    if (!match) throw new Error(`Not a move: ${token}`);
    const [, base, w, count, prime] = match;
    if (w && !"URFDLB".includes(base)) throw new Error(`Not a move: ${token}`);
    const amount = (count === "" ? 1 : Number(count)) * (prime ? -1 : 1);
    const turns = ((amount % 4) + 4) % 4;
    if (turns === 0) continue;
    moves.push({ base, wide: w === "w", turns: turns as Move["turns"] });
  }
  return moves;
}

/** The moves written out again, wide moves as "Rw". */
export function formatAlg(moves: readonly Move[]): string {
  return moves.map(({ base, wide, turns }) => `${base}${wide ? "w" : ""}${turns === 2 ? "2" : turns === 3 ? "'" : ""}`).join(" ");
}

/** The algorithm that undoes `alg`. A case's picture is drawn from the inverse of its solving algorithm. */
export function invertAlg(alg: string): string {
  return formatAlg(parseAlg(alg).toReversed().map((move) => ({ ...move, turns: (4 - move.turns) as Move["turns"] })));
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A quarter turn clockwise about `axis`, looking at the cube from the end it points to: v ↦ a(a·v) − a×v. */
function quarterTurn(axis: Vec, v: Vec): Vec {
  const [a, b, c] = axis;
  const [x, y, z] = v;
  const along = dot(axis, v);
  return [a * along - (b * z - c * y), b * along - (c * x - a * z), c * along - (a * y - b * x)];
}

function solvedStickers(): Sticker[] {
  const stickers: Sticker[] = [];
  for (const [color, normal] of Object.entries(NORMALS) as [Face, Vec][]) {
    const axis = normal.findIndex((n) => n !== 0);
    const [i, j] = [0, 1, 2].filter((k) => k !== axis);
    for (const a of [-1, 0, 1]) {
      for (const b of [-1, 0, 1]) {
        const pos: [number, number, number] = [normal[0], normal[1], normal[2]];
        pos[i] = a;
        pos[j] = b;
        stickers.push({ pos, normal, color });
      }
    }
  }
  return stickers;
}

function applyMove(stickers: Sticker[], { base, wide, turns }: Move): Sticker[] {
  const { face, layers } = MOVES[base];
  const axis = NORMALS[face];
  const turning = wide ? [1, 0] : layers;
  return stickers.map((sticker) => {
    if (!turning.includes(dot(sticker.pos, axis))) return sticker;
    let { pos, normal } = sticker;
    for (let t = 0; t < turns; t++) {
      pos = quarterTurn(axis, pos);
      normal = quarterTurn(axis, normal);
    }
    return { ...sticker, pos, normal };
  });
}

/** A cube's stickers after `alg` is done to a solved cube (the color each sticker shows, by where it is). */
export class CubeState {
  private readonly stickers: Sticker[];

  constructor(alg = "") {
    this.stickers = parseAlg(alg).reduce(applyMove, solvedStickers());
  }

  /** The color at a place on the cube: the sticker on piece `pos` facing `normal`. */
  colorAt(pos: Vec, normal: Vec): Face {
    const sticker = this.stickers.find((s) => s.pos.every((v, i) => v === pos[i]) && s.normal.every((v, i) => v === normal[i]));
    if (!sticker) throw new Error(`No sticker at ${pos.join(",")} facing ${normal.join(",")}`);
    return sticker.color;
  }

  /** Whether everything but the top layer is solved, centers included. */
  othersSolved(): boolean {
    return this.stickers.every((s) => s.pos[1] === 1 || s.color === faceOf(s.normal));
  }

  /** The top layer, as a top-view picture shows it. */
  lastLayer(): LastLayer {
    const top: Face[] = [];
    for (const z of [-1, 0, 1]) for (const x of [-1, 0, 1]) top.push(this.colorAt([x, 1, z], NORMALS.U));
    const row = (positions: Vec[], normal: Vec) => positions.map((pos) => this.colorAt(pos, normal));
    const across = (z: number): Vec[] => [[-1, 1, z], [0, 1, z], [1, 1, z]];
    const down = (x: number): Vec[] => [[x, 1, -1], [x, 1, 0], [x, 1, 1]];
    return {
      top,
      back: row(across(-1), NORMALS.B),
      front: row(across(1), NORMALS.F),
      left: row(down(-1), NORMALS.L),
      right: row(down(1), NORMALS.R),
    };
  }
}

function faceOf(normal: Vec): Face {
  for (const [face, n] of Object.entries(NORMALS) as [Face, Vec][]) if (dot(n, normal) === 1) return face;
  throw new Error("Not a face normal");
}

/**
 * A last layer seen from above, front at the bottom: the colors of the top
 * face and of the top row of each side.
 */
export interface LastLayer {
  /** The top face row by row, from the back row to the front, each left to right. */
  top: Face[];
  /** The sides' top rows in the order a top view draws them: back and front left to right, left and right sides back to front. */
  back: Face[];
  front: Face[];
  left: Face[];
  right: Face[];
}

/** The last layer `alg` makes from a solved cube. */
export const lastLayerOf = (alg: string): LastLayer => new CubeState(alg).lastLayer();
