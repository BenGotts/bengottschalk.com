"use client";

import { memo } from "react";
import type { CaseDef, CaseLayer, CaseSet } from "@bengottschalk/timer-core/cases/sets";
import { CROSS_FACES, type CrossFace } from "@bengottschalk/timer-core/cases/cross";
import { caseColors, faceColor } from "@/lib/cases";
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

const isCrossFace = (key: string): key is CrossFace => CROSS_FACES.some((face) => face === key);

/** A cross on a face of that face's color: the center and four edges, the corners grey. */
function CrossImage({ color, className }: { color: string; className?: string }) {
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  return (
    <svg viewBox="-0.1 -0.1 3.2 3.2" className={className} aria-hidden>
      <rect x={-0.04} y={-0.04} width={3.08} height={3.08} rx={0.16} fill="#1f2937" />
      {cells.map((i) => (
        <rect key={i} x={(i % 3) + 0.05} y={Math.floor(i / 3) + 0.05} width={0.9} height={0.9} rx={0.1} fill={i % 2 === 1 || i === 4 ? color : "#4b5563"} />
      ))}
    </svg>
  );
}

/** A case's picture, drawn for its set's puzzle: a 3×3 last layer or cross, or one layer of a Square-1. */
function CasePicture({ set, def, layer, scheme, className }: Props) {
  if (set.picture === "cross") {
    return isCrossFace(def.key) ? <CrossImage color={faceColor(scheme, def.key)} className={className} /> : <span className={className} />;
  }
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
