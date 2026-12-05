// Last-layer case pictures: each case's top layer (worked out once from its
// algorithm) and the colors to draw it in.

import { invertAlg, lastLayerOf, type Face, type LastLayer } from "@bengottschalk/timer-core/cases/cube";
import type { CaseDef } from "@bengottschalk/timer-core/cases/sets";
import { COLOR_FAMILIES, type ColorScheme } from "./colorSchemes";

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
