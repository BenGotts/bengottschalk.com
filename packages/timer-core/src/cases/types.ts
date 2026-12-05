// Cases a solve can be tagged with (see sets.ts for the sets): the 3×3's
// cross (which face, and whether it was an x-cross), its last layer (and
// COLL, after an OLL that leaves the cross oriented), and Square-1's OBL and
// PBL a layer at a time.

/**
 * A set of cases a solve can be tagged with. ZBLL, say, would be a new id
 * here (the solve keeps ids as plain strings, so a newer set needs no
 * migration).
 */
export type CaseSetId = "cross" | "oll" | "coll" | "pll" | "sq1-obl" | "sq1-pbl";

/** Which layer a case is on, for puzzles tagged a layer at a time (Square-1's top and bottom). */
export type CaseLayer = "top" | "bottom";

/** How the case was recorded: picked by the person, or worked out by a smart cube (to come). */
export type CaseSource = "manual" | "detected";

/**
 * One case recorded on a solve. `set` and `case` together are the case's id
 * (`oll/27`); `layer` only for sets tagged a layer at a time.
 */
export interface SolveCase {
  set: CaseSetId;
  /** The case's key within its set, like "27" or "Ua" ("skip" for a skip). */
  case: string;
  layer?: CaseLayer;
  source: CaseSource;
  /**
   * For the cross: whether a first pair went in with it (an x-cross). Only
   * saved when true. A later version could add which slot as another field
   * (`slot: "FR"`, say) without changing this one.
   */
  xcross?: boolean;
}

/** What a pick can say beyond its case: for the cross, whether it was an x-cross. */
export type CaseExtra = Pick<SolveCase, "xcross">;

export interface CaseDef {
  /** `set/key`, like "oll/27" or "pll/Ua". */
  id: string;
  /** Unique within the set, as saved on solves: "27", "Ua", "skip". */
  key: string;
  /** What to call it: "OLL 27", "Ua", "OLL skip". */
  name: string;
  /** A well-known name some cases have, like "Sune". */
  nickname?: string;
  /** Other names it can be typed as, after its key: a PBL case's 3×3 PLL name ("Jb" for Ja). */
  aliases?: readonly string[];
  /** The group's id in the set (see CaseSet.groups). */
  group: string;
  /** How likely a random last layer is this case. */
  probability: number;
  /**
   * A common algorithm that solves the case (empty for a skip, and for
   * Square-1, whose pictures are drawn from cases/sq1.ts). The picture is
   * drawn from its inverse done to a solved cube, so it shows the case as
   * the algorithm expects it, with the top layer on top.
   */
  alg: string;
}

export interface CaseGroup {
  id: string;
  name: string;
}

/** The two layers' cases of a solve named together, for sets tagged a layer at a time: "good kite/cut", "Rr/Gor". */
export interface CasePair {
  /** What stats group by; also what to call it. */
  name: string;
  /** How likely a random puzzle is this pair. */
  probability: number;
  /** More about the pair, like "3 slicers". */
  note?: string;
}

export interface CaseSet {
  id: CaseSetId;
  /** "Cross", "OLL", "COLL", "PLL", "OBL", "PBL". */
  name: string;
  /** Which puzzle the pictures are of (which picture to draw). */
  puzzle: "3x3x3" | "square1";
  /**
   * What the set's pictures show: OLL and OBL only which pieces are which
   * color, PLL and PBL every color, COLL every color of the corners (with
   * the edges oriented, so their sides greyed).
   */
  picture: "orientation" | "permutation" | "corners" | "cross";
  /** An example of what to type, for the picker: "27", "Ua". */
  typeHint: string;
  /** For sets tagged a layer at a time: the pair a top and a bottom case make, or null if they can't go together. */
  pair?: (top: string, bottom: string) => CasePair | null;
  /** For Square-1's PBL: whether a top and a bottom case together mean parity (null if either isn't a case). */
  parity?: (top: string, bottom: string) => boolean | null;
  /** Groups in the order the picker shows them. */
  groups: readonly CaseGroup[];
  /** Every case: the skip first (COLL has none), then in the usual order (OLL by number, PLL by name, COLL by group). */
  cases: readonly CaseDef[];
}
