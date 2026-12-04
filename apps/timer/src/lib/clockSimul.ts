// Clock scrambles written for 7-simul: seven pin setups, each with two dials
// turned at once (one next to a pin that's up, one next to a pin that's down).
// Clock moves only add to dial positions, so any random-state scramble can be
// rewritten as those seven pairs of turns, in whatever order the solver sets
// their pins. Dials are numbered as cubing.js numbers them: the front's nine
// row by row as seen from the front (0–8), then the back's nine as seen from
// the back (9–17).

const PINS = ["UL", "UR", "DR", "DL"] as const;
type Pin = (typeof PINS)[number];
/** Each pin's corner, [row, column] seen from the front. */
const PIN_AT: Record<Pin, [number, number]> = { UL: [0, 0], UR: [0, 2], DR: [2, 2], DL: [2, 0] };
const pinAt = (row: number, col: number): Pin => PINS.find((p) => PIN_AT[p][0] === row && PIN_AT[p][1] === col)!;

/**
 * Pin setups as 7-simul solvers name them (the 7-simul solver, JoshM2's and
 * cafox2003's trainers): a capital corner is that pin alone, a lowercase one
 * every pin but that one, a side its two pins, `/` UR and DL, `\` UL and DR.
 * Case matters for corners: `dl` and `DL` are different setups.
 */
const NAMED: Record<string, Pin[]> = {
  UR: ["UR"], DR: ["DR"], DL: ["DL"], UL: ["UL"],
  ur: ["UL", "DR", "DL"], dr: ["UL", "UR", "DL"], dl: ["UL", "UR", "DR"], ul: ["UR", "DR", "DL"],
  U: ["UL", "UR"], R: ["UR", "DR"], D: ["DR", "DL"], L: ["UL", "DL"],
  "/": ["UR", "DL"], "\\": ["UL", "DR"],
};
/** Other spellings: lowercase sides, and the 7-simul solver's names for the diagonals. */
const ALIASES: Record<string, string> = { u: "U", r: "R", d: "D", l: "L", FS: "/", fs: "/", BS: "\\", bs: "\\" };

/** Popular 7-simul pin orders, as the 7-simul solver lists them. */
export const PIN_ORDER_PRESETS: { name: string; order: string }[] = [
  { name: "Tommy", order: "dl R DR \\ UL L ur" },
  { name: "BPaul", order: "dl R DR ur L UL \\" },
  { name: "Poto", order: "ul R UR dr L DL /" },
  { name: "MDv2", order: "UR R ul / DL L dr" },
];

export const DEFAULT_PIN_ORDER = PIN_ORDER_PRESETS[0].order;

type Flip = "y2" | "x2" | "z2";
export type PinOrderToken = { kind: "pins"; text: string; pins: Pin[] } | { kind: "flip"; text: Flip };
export type PinOrder = { ok: true; tokens: PinOrderToken[] } | { ok: false; error: string };

/** Reads a pin order like "dl R DR \\ UL L ur" or "UR, UR+DL, y2, …". */
export function parsePinOrder(text: string): PinOrder {
  const words = text.trim().split(/[\s,]+/).filter(Boolean);
  const tokens: PinOrderToken[] = [];
  for (const word of words) {
    const lower = word.toLowerCase();
    if (lower === "y2" || lower === "x2" || lower === "z2") {
      tokens.push({ kind: "flip", text: lower });
      continue;
    }
    const pins = new Set<Pin>();
    const parts = word.split("+").map((part) => ALIASES[part] ?? part);
    for (const part of parts) {
      const named = NAMED[part];
      if (!named) return { ok: false, error: `"${word}" isn't a pin setup. Use setups like UR, dl, U, /, \\ or UR+DL.` };
      named.forEach((p) => pins.add(p));
    }
    if (pins.size === 4) return { ok: false, error: `"${word}" puts every pin up, which only turns one side.` };
    tokens.push({ kind: "pins", text: parts.join("+"), pins: PINS.filter((p) => pins.has(p)) });
  }
  const setupCount = tokens.filter((t) => t.kind === "pins").length;
  if (setupCount !== 7) return { ok: false, error: `7-simul uses 7 pin setups; that's ${setupCount}.` };
  if (!solveMatrix(tokens)) return { ok: false, error: "Those pin setups can't reach every clock position. Try a different set." };
  return { ok: true, tokens };
}

// --- The puzzle as numbers ---

const front = (row: number, col: number) => row * 3 + col;
/** A front corner's dial as numbered on the back (seen from the back, left and right swap). */
const back = (row: number, col: number) => 9 + row * 3 + (2 - col);
/** The dials around a pin: its corner, the two edges next to it and the center. */
const block = (pin: Pin) => {
  const [r, c] = PIN_AT[pin];
  return [[r, c], [r, 1], [1, c], [1, 1]] as const;
};

/** Turning a front dial next to a pin that's up, one hour clockwise (seen from the front). */
export function upTurn(up: Pin[]): number[] {
  const v = Array<number>(18).fill(0);
  const cells = new Set(up.flatMap((p) => block(p).map(([r, c]) => front(r, c))));
  cells.forEach((i) => (v[i] = 1));
  up.forEach((p) => (v[back(...PIN_AT[p])] = -1));
  return v;
}

/** Turning a front dial next to a pin that's down, one hour clockwise (seen from the front): it turns the back. */
export function downTurn(up: Pin[]): number[] {
  const v = Array<number>(18).fill(0);
  const down = PINS.filter((p) => !up.includes(p));
  const cells = new Set(down.flatMap((p) => block(p).map(([r, c]) => back(r, c))));
  cells.forEach((i) => (v[i] = -1));
  down.forEach((p) => (v[front(...PIN_AT[p])] = 1));
  return v;
}

/** The dial positions after a WCA clock scramble (`UR3+ … y2 U1- …`), or null if it doesn't read. */
export function clockState(scramble: string): number[] | null {
  const state = Array<number>(18).fill(0);
  let flipped = false;
  const WCA: Record<string, Pin[]> = { ...NAMED, ALL: [...PINS] };
  for (const move of scramble.trim().split(/\s+/).filter(Boolean)) {
    if (move === "y2") {
      flipped = !flipped;
      continue;
    }
    const m = /^([A-Z]+)(\d)([+-])$/.exec(move);
    const named = m && WCA[m[1]];
    if (!m || !named) return null;
    const amount = Number(m[2]) * (m[3] === "+" ? 1 : -1);
    // From the back, left and right swap, "up" pins point at the back, and clockwise turns the other way.
    const effect = flipped
      ? downTurn(PINS.filter((p) => !named.map(mirrorCols).includes(p))).map((x) => -x)
      : upTurn(named);
    effect.forEach((x, i) => (state[i] = mod12(state[i] + x * amount)));
  }
  return state;
}

const mirrorCols = (p: Pin): Pin => pinAt(PIN_AT[p][0], 2 - PIN_AT[p][1]);
const mirrorRows = (p: Pin): Pin => pinAt(2 - PIN_AT[p][0], PIN_AT[p][1]);
const samePin = (p: Pin) => p;
const mod12 = (x: number) => ((x % 12) + 12) % 12;

// --- Solving for the seven pairs of turns ---

/** The dials that are free to set: all of the front, and the back's edges and center (its corners follow the front's). */
const FREE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 13, 14, 16];

interface Setup {
  /** Pins up, from the front. */
  up: Pin[];
  /** Whether the solver is looking at the back. */
  flipped: boolean;
}

/** Each pin setup as the front sees it. */
function setups(tokens: PinOrderToken[]): Setup[] {
  let map: (p: Pin) => Pin = samePin;
  let flipped = false;
  const out: Setup[] = [];
  for (const token of tokens) {
    if (token.kind === "flip") {
      const before = map;
      if (token.text === "y2") map = (p) => before(mirrorCols(p));
      else if (token.text === "x2") map = (p) => before(mirrorRows(p));
      else map = (p) => before(mirrorRows(mirrorCols(p)));
      if (token.text !== "z2") flipped = !flipped;
      continue;
    }
    const seen = token.pins.map(map);
    out.push({ up: flipped ? PINS.filter((p) => !seen.includes(p)) : seen, flipped });
  }
  return out;
}

/** The 14×14 inverse (mod 12) taking the free dials to the turns, or null if there isn't one. */
function solveMatrix(tokens: PinOrderToken[]): number[][] | null {
  const columns = setups(tokens).flatMap(({ up }) => [upTurn(up), downTurn(up)]);
  const matrix = FREE.map((row) => columns.map((col) => mod12(col[row])));
  const by3 = invertMod(matrix, 3);
  const by4 = invertMod(matrix, 4);
  if (!by3 || !by4) return null;
  // Chinese remainder: x ≡ a (mod 3), x ≡ b (mod 4) → x = 4a + 9b (mod 12).
  return by3.map((row, i) => row.map((a, j) => mod12(4 * a + 9 * by4[i][j])));
}

/** Gauss–Jordan inverse mod 3 or 4 (a pivot must be a unit: nonzero mod 3, odd mod 4). */
function invertMod(matrix: number[][], m: number): number[][] | null {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row.map((x) => x % m), ...row.map((_, j) => (i === j ? 1 : 0))]);
  const inverse = (x: number) => [1, 2, 3].find((y) => (x * y) % m === 1);
  for (let col = 0; col < n; col++) {
    const pivot = a.findIndex((row, r) => r >= col && inverse(row[col]) !== undefined);
    if (pivot < 0) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const inv = inverse(a[col][col])!;
    a[col] = a[col].map((x) => (x * inv) % m);
    for (let r = 0; r < n; r++) {
      if (r === col || a[r][col] === 0) continue;
      const f = a[r][col];
      a[r] = a[r].map((x, k) => (((x - f * a[col][k]) % m) + m) % m);
    }
  }
  return a.map((row) => row.slice(n));
}

/** An amount of hours as the 7-simul solver writes it: `0`, `3+` (clockwise) or `2-`, from 5- to 6+. */
function formatTurn(x: number): string {
  const h = mod12(x);
  if (h === 0) return "0";
  return h > 6 ? `${12 - h}-` : `${h}+`;
}

const readTurn = (turn: string) => (turn === "0" ? 0 : Number(turn[0]) * (turn[1] === "+" ? 1 : -1));

/**
 * Whether the left hand turns the up-pin side in a setup (pins up as the
 * solver sees them). Each hand turns a dial in its own column: a column
 * whose pins are all up or all down decides. When both columns have an up
 * and a down pin (U, D, / and \\), the left hand takes UL, as the 7-simul
 * memo trainers do for / and \\.
 */
export function leftTurnsUp(up: readonly Pin[]): boolean {
  const [ul, dl, ur, dr] = (["UL", "DL", "UR", "DR"] as const).map((p) => up.includes(p));
  if (ul === dl) return ul;
  if (ur === dr) return !ur;
  return ul;
}

/** One 7-simul step (`dl 3+/2-`) or a flip, as `sevenSimulScramble` writes them. */
const SIMUL_STEP = /(\S+) (0|[1-6][+-])\/(0|[1-6][+-])|\b([xyz]2)\b/g;

/** A 7-simul scramble split into its steps (`dl 3+/2-`, `y2`), for display; null if it isn't one. */
export function sevenSimulSteps(simul: string): string[] | null {
  const steps = [...simul.matchAll(SIMUL_STEP)].map((m) => m[0]);
  return steps.length > 0 && steps.join(" ") === simul.trim() ? steps : null;
}

/**
 * A WCA clock scramble rewritten as 7-simul in the given pin order: each setup
 * as `dl 2-/3+`, the left hand's turn then the right hand's, both clockwise
 * (+) as the solver sees it (see `leftTurnsUp` for which dial each hand
 * takes). Flips stay where they were in the pin order. Null if the scramble or
 * the order doesn't read.
 */
export function sevenSimulScramble(scramble: string, pinOrder: string): string | null {
  const order = parsePinOrder(pinOrder);
  const state = clockState(scramble);
  if (!order.ok || !state) return null;
  const inverse = solveMatrix(order.tokens)!;
  const values = FREE.map((i) => state[i]);
  const turns = inverse.map((row) => mod12(row.reduce((sum, x, j) => sum + x * values[j], 0)));
  const all = setups(order.tokens);
  let i = 0;
  return order.tokens
    .map((token) => {
      if (token.kind === "flip") return token.text;
      const { flipped } = all[i];
      const [up, down] = [turns[2 * i], turns[2 * i + 1]];
      i++;
      // Looking at the back, the pins up toward the solver are down from the front, and clockwise is reversed.
      const [near, far] = flipped ? [-down, -up] : [up, down];
      const [left, right] = leftTurnsUp(token.pins) ? [near, far] : [far, near];
      return `${token.text} ${formatTurn(left)}/${formatTurn(right)}`;
    })
    .join(" ");
}

/** The dial positions after a 7-simul scramble as `sevenSimulScramble` writes it, or null if it doesn't read. */
export function sevenSimulState(simul: string): number[] | null {
  if (!sevenSimulSteps(simul)) return null;
  const steps = [...simul.matchAll(SIMUL_STEP)];
  const order = parsePinOrder(steps.map((m) => m[1] ?? m[4]).join(" "));
  if (!order.ok) return null;
  const amounts = steps.filter((m) => m[1]).map((m) => [readTurn(m[2]), readTurn(m[3])]);
  const pinTokens = order.tokens.filter((t) => t.kind === "pins");
  const state = Array<number>(18).fill(0);
  setups(order.tokens).forEach(({ up, flipped }, i) => {
    const [left, right] = amounts[i];
    const [near, far] = leftTurnsUp(pinTokens[i].pins) ? [left, right] : [right, left];
    const [upAmount, downAmount] = flipped ? [-far, -near] : [near, far];
    upTurn(up).forEach((x, d) => (state[d] = mod12(state[d] + x * upAmount)));
    downTurn(up).forEach((x, d) => (state[d] = mod12(state[d] + x * downAmount)));
  });
  return state;
}

/** Each flip as [left and right swap, top and bottom swap]; doing two flips swaps what either one swapped. */
const FLIP_SWAPS: Record<Flip, [boolean, boolean]> = { y2: [true, false], x2: [false, true], z2: [true, true] };

/**
 * The WCA scramble with the turn that leaves the clock facing the way it does
 * after the 7-simul scramble in this pin order, so its picture shows the side
 * the solver is looking at when they finish. A WCA scramble ends with the
 * clock turned over (its y2); a pin order with no flips ends facing the front.
 */
export function sevenSimulPictureAlg(scramble: string, pinOrder: string): string {
  const order = parsePinOrder(pinOrder);
  if (!order.ok) return scramble;
  // Start from the WCA scramble's y2, then undo it and do the pin order's flips.
  let [cols, rows] = FLIP_SWAPS.y2;
  for (const token of order.tokens) {
    if (token.kind !== "flip") continue;
    cols = cols !== FLIP_SWAPS[token.text][0];
    rows = rows !== FLIP_SWAPS[token.text][1];
  }
  const turn = cols && rows ? "z2" : cols ? "y2" : rows ? "x2" : "";
  return turn ? `${scramble} ${turn}` : scramble;
}
