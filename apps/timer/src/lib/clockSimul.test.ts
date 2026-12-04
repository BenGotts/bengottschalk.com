import { randomScrambleForEvent } from "cubing/scramble";
import { puzzles } from "cubing/puzzles";
import { Alg } from "cubing/alg";
import { describe, expect, it } from "vitest";
import { clockState, DEFAULT_PIN_ORDER, downTurn, parsePinOrder, leftTurnsUp, PIN_ORDER_PRESETS, sevenSimulPictureAlg, sevenSimulScramble, sevenSimulState, sevenSimulSteps, upTurn } from "./clockSimul";

type Kpuzzle = Awaited<ReturnType<typeof puzzles.clock.kpuzzle>>;

/** cubing.js's dial positions by dial (after a y2 it lists the back's dials first). */
function cubingDials(kpuzzle: Kpuzzle, alg: string): number[] {
  const { pieces, orientation } = kpuzzle.defaultPattern().applyAlg(new Alg(alg)).patternData.DIALS;
  return Array.from({ length: 18 }, (_, dial) => orientation[pieces.indexOf(dial)]);
}

const mod12 = (v: number[]) => v.map((x) => ((x % 12) + 12) % 12);
/** A 7-simul step's two turns. */
const turns = (step: string) => step.split(" ")[1].split("/");
/** The same turn the other way round (6 hours either way is 6+). */
const reverse = (turn: string) => (turn === "0" || turn === "6+" ? turn : `${turn[0]}${turn[1] === "+" ? "-" : "+"}`);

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
  it.each(PIN_ORDER_PRESETS)("reads $name's order", ({ order }) => {
    expect(parsePinOrder(order).ok).toBe(true);
  });
  it("reads lowercase corners as every pin but that one", () => {
    const order = parsePinOrder("dl R DR \\ UL L ur");
    expect(order.ok && order.tokens.map((t) => (t.kind === "pins" ? t.pins : t.text))).toEqual([
      ["UL", "UR", "DR"], ["UR", "DR"], ["DR"], ["UL", "DR"], ["UL"], ["UL", "DL"], ["UL", "DR", "DL"],
    ]);
  });
  it("reads other spellings", () => {
    expect(parsePinOrder("dl, r, DR, BS, UL, l, ur")).toMatchObject({ ok: true, tokens: expect.arrayContaining([expect.objectContaining({ text: "\\" })]) });
    expect(parsePinOrder("UR DR U R D L UR+DL").ok).toBe(true);
  });
  it("explains what's wrong", () => {
    expect(parsePinOrder("dl R DR \\ UL L")).toEqual({ ok: false, error: "7-simul uses 7 pin setups; that's 6." });
    expect(parsePinOrder("dl R DR \\ UL L Q")).toMatchObject({ ok: false, error: expect.stringContaining("\"Q\"") });
    expect(parsePinOrder("dl R DR \\ UL L U+D")).toMatchObject({ ok: false, error: expect.stringContaining("every pin up") });
    // Capital DL is the DL pin alone, not every pin but DL.
    expect(parsePinOrder("DL R DR \\ UL L ur")).toMatchObject({ ok: false, error: expect.stringContaining("can't reach") });
  });
});

describe("leftTurnsUp", () => {
  // The memo trainers' hand order: these setups read up-pin dial first (left), the rest down-pin dial first.
  type P = "UL" | "UR" | "DR" | "DL";
  const pins: Record<string, P[]> = {
    ur: ["UL", "DR", "DL"], dr: ["UL", "UR", "DL"], UL: ["UL"], DL: ["DL"], L: ["UL", "DL"], "\\": ["UL", "DR"],
    dl: ["UL", "UR", "DR"], ul: ["UR", "DR", "DL"], UR: ["UR"], DR: ["DR"], R: ["UR", "DR"], "/": ["UR", "DL"],
  };
  const leftUp = new Set(["ur", "dr", "UL", "DL", "L", "\\"]);
  it.each(Object.keys(pins))("%s", (setup) => {
    expect(leftTurnsUp(pins[setup])).toBe(leftUp.has(setup));
  });
});

describe("sevenSimulScramble", () => {
  const orders = [...PIN_ORDER_PRESETS.map((p) => p.order), "U R D L UR DR /", "U R D L y2 ul dl /", "U R D L x2 dr ur /"];
  it.each(orders)("reaches the same position as the WCA scramble (%s)", async (order) => {
    for (let n = 0; n < 10; n++) {
      const scramble = n === 0 ? SCRAMBLE : (await randomScrambleForEvent("clock")).toString();
      const simul = sevenSimulScramble(scramble, order)!;
      expect(sevenSimulSteps(simul)).toHaveLength(order.split(" ").length);
      expect(sevenSimulState(simul)).toEqual(clockState(scramble));
    }
  });
  it("gives the same turns for the same pins seen from the back", () => {
    const front = sevenSimulSteps(sevenSimulScramble(SCRAMBLE, "U R D L UR DR /")!)!;
    const back = sevenSimulSteps(sevenSimulScramble(SCRAMBLE, "U R D L y2 ul dl /")!)!;
    expect(back.slice(0, 4)).toEqual(front.slice(0, 4));
    // Seen from the back, the near and far sides swap and clockwise reverses.
    expect(turns(back[5])).toEqual(turns(front[4]).toReversed().map(reverse));
  });
  it("keeps the order's names and flips", () => {
    expect(sevenSimulScramble(SCRAMBLE, "u r d l y2 ul dl fs")).toMatch(/^U \S+ R \S+ D \S+ L \S+ y2 ul \S+ dl \S+ \/ \S+$/);
  });
  it("puts the left hand's turn first", () => {
    // BPaul's dl: DL is the only pin down, so the left hand turns DL (the back), the right hand an up pin.
    const rest = " R 0/0 DR 0/0 ur 0/0 L 0/0 UL 0/0 \\ 0/0";
    expect(sevenSimulState(`dl 1+/0${rest}`)).toEqual(mod12(downTurn(["UL", "UR", "DR"])));
    expect(sevenSimulState(`dl 0/1+${rest}`)).toEqual(mod12(upTurn(["UL", "UR", "DR"])));
  });
  it("writes turns as the 7-simul solver does", () => {
    expect(sevenSimulScramble(SCRAMBLE, DEFAULT_PIN_ORDER)).toMatch(/^dl (0|[1-6][+-])\/(0|[1-6][+-]) R .+ ur (0|[1-6][+-])\/(0|[1-6][+-])$/);
  });
});

describe("sevenSimulPictureAlg", () => {
  it("turns the clock back to the front for a pin order with no flips", async () => {
    const alg = sevenSimulPictureAlg(SCRAMBLE, "dl R DR ur L UL \\");
    expect(alg).toBe(`${SCRAMBLE} y2`);
    // The picture draws the dials in place: the front's nine first, as the 7-simul scramble leaves them facing you.
    const kpuzzle = await puzzles.clock.kpuzzle();
    const { pieces, orientation } = kpuzzle.defaultPattern().applyAlg(new Alg(alg)).patternData.DIALS;
    expect([...pieces]).toEqual(Array.from({ length: 18 }, (_, i) => i));
    expect([...orientation]).toEqual(clockState(SCRAMBLE));
  });
  it("follows the pin order's flips", () => {
    expect(sevenSimulPictureAlg(SCRAMBLE, "U R D L y2 ul dl /")).toBe(SCRAMBLE);
    expect(sevenSimulPictureAlg(SCRAMBLE, "U R D L x2 dr ur /")).toBe(`${SCRAMBLE} z2`);
  });
  it("leaves the scramble alone when the pin order doesn't read", () => {
    expect(sevenSimulPictureAlg(SCRAMBLE, "nonsense")).toBe(SCRAMBLE);
  });
});
