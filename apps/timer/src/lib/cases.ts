// Last-layer case pictures: each case's top layer (worked out once from its
// algorithm) and the colors to draw it in; and the cross's colors.

import { invertAlg, lastLayerOf, type Face, type LastLayer } from "@bengottschalk/timer-core/cases/cube";
import type { CaseDef } from "@bengottschalk/timer-core/cases/sets";
import type { CrossFace } from "@bengottschalk/timer-core/cases/cross";
import { COLOR_FAMILIES, colorName, type ColorScheme } from "./colorSchemes";

const layers = new Map<string, LastLayer>();

/** A case's top layer, as its picture shows it. */
export function caseLayer(def: CaseDef): LastLayer {
  let layer = layers.get(def.id);
  if (!layer) {
    layer = lastLayerOf(invertAlg(def.alg));
    layers.set(def.id, layer);
  }
  return layer;
}

const CUBE_FACES = COLOR_FAMILIES.find((family) => family.id === "cube")?.faces ?? [];

/**
 * The cube held for the last layer: scrambled with the scheme's top up
 * (white, usually), solved with it on the bottom, so the last layer is the
 * scheme's bottom color (yellow) with the front kept (a z2). Each face of
 * the case's picture → the face of the scheme whose color it shows.
 */
const HELD: Record<Face, Face> = { U: "D", D: "U", F: "F", B: "B", R: "L", L: "R" };

/** The same colors object for the same scheme, so memoized pictures don't redraw. */
const colorsByScheme = new WeakMap<ColorScheme, Record<Face, string>>();

/** The color each face of a case picture is drawn in, in the person's cube colors. */
export function caseColors(scheme: ColorScheme): Record<Face, string> {
  let colors = colorsByScheme.get(scheme);
  if (!colors) {
    const color = (face: Face) => scheme[face] ?? CUBE_FACES.find((f) => f.key === face)?.color ?? "#888888";
    colors = { U: color(HELD.U), D: color(HELD.D), F: color(HELD.F), B: color(HELD.B), R: color(HELD.R), L: color(HELD.L) };
    colorsByScheme.set(scheme, colors);
  }
  return colors;
}

/** A face's color in the person's cube colors, as held to scramble (white on U, standard), for the cross. */
export const faceColor = (scheme: ColorScheme, face: CrossFace): string =>
  scheme[face] ?? CUBE_FACES.find((f) => f.key === face)?.color ?? "#888888";

const namesByScheme = new WeakMap<ColorScheme, Record<CrossFace, string>>();

/** What each face's color is called in the person's colors ("white" for U, standard), for the cross. */
export function crossColorNames(scheme: ColorScheme): Record<CrossFace, string> {
  let names = namesByScheme.get(scheme);
  if (!names) {
    const name = (face: CrossFace) => colorName(faceColor(scheme, face));
    names = { U: name("U"), D: name("D"), F: name("F"), B: name("B"), R: name("R"), L: name("L") };
    namesByScheme.set(scheme, names);
  }
  return names;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A cross as it's shown: "White cross", "Yellow x-cross"; by face for one this version doesn't know. */
export function crossLabel(entry: { case: string; xcross?: boolean }, scheme: ColorScheme): string {
  const names: Partial<Record<string, string>> = crossColorNames(scheme);
  const color = names[entry.case];
  return `${color ? capital(color) : entry.case} ${entry.xcross ? "x-cross" : "cross"}`;
}
