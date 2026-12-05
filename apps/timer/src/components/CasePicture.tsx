"use client";

import { memo } from "react";
import type { CaseDef, CaseLayer, CaseSet } from "@bengottschalk/timer-core/cases/sets";
import { caseColors } from "@/lib/cases";
import type { ColorScheme } from "@/lib/colorSchemes";
import CaseImage from "./CaseImage";
import Square1CaseImage from "./Square1CaseImage";

interface Props {
  set: CaseSet;
  def: CaseDef;
  /** For sets tagged a layer at a time: which layer the picture is of. */
  layer?: CaseLayer;
  /** The event's scramble picture colors (the person's cube or Square-1 colors). */
  scheme: ColorScheme;
  className?: string;
}

/** A case's picture, drawn for its set's puzzle: a 3×3 last layer, or one layer of a Square-1. */
function CasePicture({ set, def, layer, scheme, className }: Props) {
  if (set.puzzle === "square1" && (set.id === "sq1-obl" || set.id === "sq1-pbl")) {
    return (
      <span className={`inline-block ${className ?? ""}`}>
        <Square1CaseImage set={set.id} caseKey={def.key} layer={layer ?? "top"} scheme={scheme} />
      </span>
    );
  }
  return <CaseImage def={def} picture={set.picture} colors={caseColors(scheme)} className={className} />;
}

// Memoized: the picker and stats draw dozens of these.
export default memo(CasePicture);
