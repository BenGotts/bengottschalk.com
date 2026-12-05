"use client";

import { memo } from "react";
import type { Face } from "@bengottschalk/timer-core/cases/cube";
import type { CaseDef, CaseSet } from "@bengottschalk/timer-core/cases/sets";
import { caseLayer } from "@/lib/cases";

interface Props {
  def: CaseDef;
  /** OLL pictures show only the top color; PLL every color; COLL every color but the edges' sides. */
  picture: CaseSet["picture"];
  /** The color of each face of the picture (see caseColors). */
  colors: Record<Face, string>;
  className?: string;
}

/** Not the top color, on an OLL picture; an edge's side, on a COLL one. */
const OTHER = "#6b7280";
const BORDER = "#1f2937";
// The top face is 3 units across; side stickers sit in a strip around it.
const STRIP = 0.32;
const GAP = 0.1;
const EDGE = STRIP + GAP;

/** A last-layer case from above, front at the bottom: the top face and the top row of each side. */
function CaseImage({ def, picture, colors, className }: Props) {
  const layer = caseLayer(def);
  const allColors = picture !== "orientation";
  const fill = (face: Face) => (allColors || face === "U" ? colors[face] : OTHER);
  // On an OLL picture a side sticker only shows when it's the top color. On
  // a COLL one the edges (each side's middle sticker) are grey: they're
  // oriented, and where they go is the PLL's business.
  const side = (face: Face, i: number) => (picture === "corners" && i === 1 ? OTHER : allColors || face === "U" ? colors[face] : "none");
  const sticker = (x: number, y: number, w: number, h: number, color: string, key: string) =>
    color === "none" ? null : <rect key={key} x={x} y={y} width={w} height={h} rx={0.1} fill={color} stroke={BORDER} strokeWidth={0.05} />;

  return (
    <svg viewBox={`${-EDGE} ${-EDGE} ${3 + 2 * EDGE} ${3 + 2 * EDGE}`} className={className} aria-hidden>
      <rect x={-0.04} y={-0.04} width={3.08} height={3.08} rx={0.16} fill={BORDER} />
      {layer.top.map((face, i) => sticker((i % 3) + 0.05, Math.floor(i / 3) + 0.05, 0.9, 0.9, fill(face), `t${i}`))}
      {layer.back.map((face, i) => sticker(i + 0.08, -EDGE, 0.84, STRIP, side(face, i), `b${i}`))}
      {layer.front.map((face, i) => sticker(i + 0.08, 3 + GAP, 0.84, STRIP, side(face, i), `f${i}`))}
      {layer.left.map((face, i) => sticker(-EDGE, i + 0.08, STRIP, 0.84, side(face, i), `l${i}`))}
      {layer.right.map((face, i) => sticker(3 + GAP, i + 0.08, STRIP, 0.84, side(face, i), `r${i}`))}
    </svg>
  );
}

// Memoized: the picker and stats draw dozens of these.
export default memo(CaseImage);
