import { randomScrambleForEvent } from "cubing/scramble";
import { puzzles } from "cubing/puzzles";
import { Alg } from "cubing/alg";
import { describe, expect, it } from "vitest";
import { clockState, DEFAULT_PIN_ORDER, downTurn, parsePinOrder, sevenSimulScramble, sevenSimulState, upTurn } from "./clockSimul";

type Kpuzzle = Awaited<ReturnType<typeof puzzles.clock.kpuzzle>>;

/** cubing.js's dial positions by dial (after a y2 it lists the back's dials first). */
function cubingDials(kpuzzle: Kpuzzle, alg: string): number[] {
  const { pieces, orientation } = kpuzzle.defaultPattern().applyAlg(new Alg(alg)).patternData.DIALS;
  return Array.from({ length: 18 }, (_, dial) => orientation[pieces.indexOf(dial)]);
}

const mod12 = (v: number[]) => v.map((x) => ((x % 12) + 12) % 12);
/** A 7-simul setup's two amounts. */
const amounts = (move: string) => /\((-?\d+),(-?\d+)\)/.exec(move)!.slice(1).map(Number);
/** The same turn the other way round (6 hours either way is 6). */
const flip = (x: number) => (x === 6 ? 6 : -x);

const SCRAMBLE = "UR2- DR0+ DL2+ UL5- U4+ R4- D6+ L4- ALL6+ y2 U1- R6+ D3+ L2+ ALL1-";

describe("clockState", () => {
  it("matches cubing.js's clock", async () => {
    const kpuzzle = await puzzles.clock.kpuzzle();
    for (let n = 0; n < 20; n++) {
      const scramble = n === 0 ? SCRAMBLE : (await randomScrambleForEvent("clock")).toString();
      expect(clockState(scramble)).toEqual(cubingDials(kpuzzle, scramble));
    }
  });
});

describe("one setup's turns", () => {
  // A dial next to a down pin turns the back: from the back (y2) that's the down pins, mirrored, turned the other way.
  const cases: [string, ("UL" | "UR" | "DR" | "DL")[], string, string][] = [
    ["UR", ["UR"], "UR1+", "y2 DRw1- y2"],
    ["DL", ["DL"], "DL1+", "y2 ULw1- y2"],
    ["U", ["UL", "UR"], "U1+", "y2 D1- y2"],
    ["R", ["UR", "DR"], "R1+", "y2 R1- y2"],
    ["URw", ["UL", "UR", "DR"], "URw1+", "y2 DR1- y2"],
  ];
  it.each(cases)("%s matches cubing.js", async (_name, up, near, far) => {
    const kpuzzle = await puzzles.clock.kpuzzle();
    expect(mod12(upTurn(up))).toEqual(cubingDials(kpuzzle, near));
    expect(mod12(downTurn(up))).toEqual(cubingDials(kpuzzle, far));
  });
});

describe("parsePinOrder", () => {
  it("reads the default and other spellings", () => {
    expect(parsePinOrder(DEFAULT_PIN_ORDER).ok).toBe(true);
    expect(parsePinOrder("ur, dr, u, r, d, l, ur+dl").ok).toBe(true);
  });
  it("explains what's wrong", () => {
    expect(parsePinOrder("UR DR DL UL U R")).toEqual({ ok: false, error: "7-simul uses 7 pin setups; that's 6." });
    expect(parsePinOrder("UR DR DL UL U R Q")).toMatchObject({ ok: false, error: expect.stringContaining("\"Q\"") });
    expect(parsePinOrder("UR DR DL UL U R U+D")).toMatchObject({ ok: false, error: expect.stringContaining("every pin up") });
    expect(parsePinOrder("UR UR DL UL U R /")).toMatchObject({ ok: false, error: expect.stringContaining("can't reach") });
  });
});

describe("sevenSimulScramble", () => {
  const orders = [DEFAULT_PIN_ORDER, "UR DL U D L DRw \\", "U R D L y2 DRw URw /", "U R D L x2 ULw DLw /"];
  it.each(orders)("reaches the same position as the WCA scramble (%s)", async (order) => {
    for (let n = 0; n < 10; n++) {
      const scramble = n === 0 ? SCRAMBLE : (await randomScrambleForEvent("clock")).toString();
      const simul = sevenSimulScramble(scramble, order)!;
      expect(simul).toMatch(/^(\S+\(-?\d,-?\d\)|[xyz]2)( (\S+\(-?\d,-?\d\)|[xyz]2))*$/);
      expect(sevenSimulState(simul)).toEqual(clockState(scramble));
    }
  });
  it("gives the same turns for the same pins seen from the back", () => {
    const front = sevenSimulScramble(SCRAMBLE, DEFAULT_PIN_ORDER)!.split(" ");
    const back = sevenSimulScramble(SCRAMBLE, "U R D L y2 DRw URw /")!.split(" ");
    expect(back.slice(0, 4)).toEqual(front.slice(0, 4));
    // Seen from the back, the near and far sides swap and clockwise reverses.
    expect(amounts(back[5])).toEqual(amounts(front[4]).toReversed().map(flip));
  });
  it("keeps the order's names and flips", () => {
    expect(sevenSimulScramble(SCRAMBLE, "u r d l y2 drw urw /")).toMatch(/^U\(.+\) R\(.+\) D\(.+\) L\(.+\) y2 DRw\(.+\) URw\(.+\) \/\(.+\)$/);
  });
});
