"use client";

import { useMemo } from "react";
import { oblCaseLayer, pblCaseLayer, type Sq1CaseSet, type Sq1Layer } from "@bengottschalk/timer-core/cases/sq1";
import type { ColorScheme } from "@/lib/colorSchemes";
import { LAYER_ANGLES, Square1Layer, square1Colors } from "./Square1Image";

/**
 * One layer of a Square-1 case, with its slice line: the top seen from above,
 * the bottom from below (so a case looks the same on either). PBL shows the
 * pieces' colors; OBL shows only which pieces are top-colored and which
 * bottom-colored, so the layer's own pieces stand out from the other layer's.
 */
export default function Square1CaseImage({ set, caseKey, layer, scheme }: { set: Sq1CaseSet; caseKey: string; layer: Sq1Layer; scheme?: ColorScheme }) {
  const wedges = useMemo(() => (set === "sq1-pbl" ? pblCaseLayer(caseKey, layer) : oblCaseLayer(caseKey, layer)), [set, caseKey, layer]);
  if (!wedges) return null;
  return (
    <svg viewBox="-1.6 -1.6 3.2 3.2" className="h-full w-full" aria-hidden>
      <Square1Layer layer={wedges} {...LAYER_ANGLES[layer]} colors={square1Colors(scheme)} plainSides={set === "sq1-obl"} solidCut />
    </svg>
  );
}
