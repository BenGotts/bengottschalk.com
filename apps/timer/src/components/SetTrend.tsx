"use client";

import { useState } from "react";

interface Point {
  id: string;
  value: number;
  /** The value as shown. */
  text: string;
  date: string;
}

const WIDTH = 600;
const HEIGHT = 140;
const PAD = 10;

/**
 * Sets over time as one line, evenly spaced, with the best marked. Pointing
 * at it reads out the nearest set; the list under it has every value.
 */
export default function SetTrend({ points, label }: { points: Point[]; label: string }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const values = points.map((p) => p.value);
  const low = values.reduce((a, b) => Math.min(a, b));
  const high = values.reduce((a, b) => Math.max(a, b));
  const x = (i: number) => PAD + (i * (WIDTH - 2 * PAD)) / Math.max(1, points.length - 1);
  // Lower on the chart is a lower (better) result; equal results run through the middle.
  const y = (value: number) => (high === low ? HEIGHT / 2 : PAD + ((high - value) / (high - low)) * (HEIGHT - 2 * PAD));
  const best = values.indexOf(low);
  const shown = points[hovered ?? -1] ?? null;
  const highText = points[values.indexOf(high)].text;

  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * WIDTH;
    setHovered(Math.max(0, Math.min(points.length - 1, Math.round(((at - PAD) / (WIDTH - 2 * PAD)) * (points.length - 1)))));
  };
  /** Dots are HTML, so they stay round however the drawing is stretched. */
  const dot = (i: number, className: string) => (
    <span key={i} className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-base-100 ${className}`} style={{ left: `${(x(i) / WIDTH) * 100}%`, top: `${(y(values[i]) / HEIGHT) * 100}%` }} />
  );

  return (
    <figure>
      <figcaption className="mb-2 flex min-h-5 justify-between gap-3 text-xs text-muted">
        {shown ? <><span>{shown.date}</span><span className="timer-digits font-medium text-base-content">{shown.text}</span></> : <span>{label}</span>}
      </figcaption>
      <div className="flex gap-2">
        <div className="timer-digits flex flex-col justify-between text-right text-xs text-muted" aria-hidden>
          <span>{highText}</span>
          {high !== low && <span>{points[best].text}</span>}
        </div>
        <div className="relative h-36 min-w-0 flex-1 touch-pan-y" onPointerMove={point} onPointerDown={point} onPointerLeave={() => setHovered(null)}>
          {/* An SVG drawing, not an image file, so it says it's an image itself. */}
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
          <svg role="img" aria-label={`${label} ${points.length} sets, from ${points[0].text} to ${points.at(-1)!.text}, best ${points[best].text}.`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="h-full w-full">
            <path d={`M0 ${PAD}H${WIDTH}M0 ${HEIGHT - PAD}H${WIDTH}`} className="stroke-base-300" vectorEffect="non-scaling-stroke" />
            {hovered !== null && shown && <path d={`M${x(hovered)} 0V${HEIGHT}`} className="stroke-muted" vectorEffect="non-scaling-stroke" />}
            <path d={points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("")} className="fill-none stroke-primary" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* Every set gets a dot while there's room for them. */}
          {points.length <= 40 && points.map((_, i) => (i === best ? null : dot(i, "size-2 bg-primary")))}
          {dot(best, "size-3 bg-accent")}
          {hovered !== null && shown && hovered !== best && dot(hovered, "size-3 bg-primary")}
        </div>
      </div>
    </figure>
  );
}
