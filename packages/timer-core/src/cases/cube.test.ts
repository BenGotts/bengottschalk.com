import { describe, expect, it } from "vitest";
import { cube3x3x3 } from "cubing/puzzles";
import { CubeState, formatAlg, invertAlg, lastLayerOf, parseAlg, type Face } from "./cube";
import { CASE_SETS } from "./sets";

const kpuzzle = await cube3x3x3.kpuzzle();

type Vec = [number, number, number];
const AT: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
const add = (...vs: Vec[]): Vec => vs.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);

// cubing.js's pieces, in its order, by the faces they're on. Its orientation
// 0 means the piece's U or D sticker (or, for an edge with neither, its F or
// B sticker) is on the position's first face listed here.
const EDGES = ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"];
const CORNERS = ["UFR", "URB", "UBL", "ULF", "DRF", "DFL", "DLB", "DBR"];
const CENTERS = ["U", "L", "F", "R", "B", "D"];

const facesOf = (name: string) => [...name] as Face[];
const primary = (colors: Face[]) => colors.find((c) => c === "U" || c === "D") ?? colors.find((c) => c === "F" || c === "B")!;
const key = (colors: Face[]) => colors.toSorted().join("");

/** A cubie as the sticker model sees it: the colors at a position, and whether its main sticker is on the position's first face. */
function sticker(state: CubeState, name: string) {
  const faces = facesOf(name);
  const pos = add(...faces.map((f) => AT[f]));
  const colors = faces.map((f) => state.colorAt(pos, AT[f]));
  return { piece: key(colors), oriented: colors[0] === primary(colors) };
}

/** The same from cubing.js. */
function cubing(alg: string) {
  const { EDGES: e, CORNERS: c, CENTERS: m } = kpuzzle.defaultPattern().applyAlg(alg).patternData;
  return {
    edges: EDGES.map((_, i) => ({ piece: key(facesOf(EDGES[e.pieces[i]])), oriented: e.orientation[i] === 0 })),
    corners: CORNERS.map((_, i) => ({ piece: key(facesOf(CORNERS[c.pieces[i]])), oriented: c.orientation[i] === 0 })),
    centers: CENTERS.map((_, i) => CENTERS[m.pieces[i]]),
  };
}

function model(alg: string) {
  const state = new CubeState(alg);
  return {
    edges: EDGES.map((name) => sticker(state, name)),
    corners: CORNERS.map((name) => sticker(state, name)),
    centers: CENTERS.map((f) => state.colorAt(AT[f as Face], AT[f as Face])),
  };
}

/** A repeatable random algorithm using every kind of move. */
function randomAlg(seed: number, length: number): string {
  const bases = ["U", "D", "R", "L", "F", "B", "M", "E", "S", "x", "y", "z", "u", "d", "r", "l", "f", "b", "Rw", "Fw"];
  let s = seed;
  const next = () => (s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  return Array.from({ length }, () => bases[Math.floor(next() * bases.length)] + ["", "'", "2"][Math.floor(next() * 3)]).join(" ");
}

describe("the sticker model", () => {
  it("agrees with cubing.js on every kind of move", () => {
    for (const move of ["U", "D", "R", "L", "F", "B", "M", "E", "S", "x", "y", "z", "r", "Uw", "d'", "l2", "Fw'", "b"]) {
      expect(model(move), move).toEqual(cubing(move));
    }
  });

  it("agrees with cubing.js on random algorithms", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const alg = randomAlg(seed, 25);
      expect(model(alg), alg).toEqual(cubing(alg));
    }
  });

  it("agrees with cubing.js on every case's picture", () => {
    for (const set of Object.values(CASE_SETS)) {
      for (const def of set.cases) {
        const setup = invertAlg(def.alg);
        expect(model(setup), def.id).toEqual(cubing(setup));
      }
    }
  });

  it("reads and writes algorithms", () => {
    expect(formatAlg(parseAlg("(R U R' U') r2 x' M2' U3 R4"))).toBe("R U R' U' Rw2 x' M2 U'");
    expect(invertAlg("R U R' F2 r'")).toBe("Rw F2 R U' R'");
    expect(() => parseAlg("R Q")).toThrow();
    expect(() => parseAlg("Mw")).toThrow();
  });

  it("shows a last layer from above, front at the bottom", () => {
    // A U turn: the front's top row now shows the right side's color.
    const turned = lastLayerOf("U");
    expect(turned.top.every((f) => f === "U")).toBe(true);
    expect(turned.front).toEqual(["R", "R", "R"]);
    expect(turned.left).toEqual(["F", "F", "F"]);
    // Sune's setup: one top corner oriented, at the front left.
    const sune = lastLayerOf(invertAlg("R U R' U R U2 R'"));
    expect([sune.top[0], sune.top[2], sune.top[6], sune.top[8]].map((f) => f === "U")).toEqual([false, false, true, false]);
  });
});
