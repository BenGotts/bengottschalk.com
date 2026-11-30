import type { SolveDelta } from "@bengottschalk/timer-core/pbs";
import type { Precision } from "@bengottschalk/timer-core/time";
import { DeltaText, PlusTwo } from "./SolveResult";

/**
 * A personal best just set: the result glows once and confetti bursts. `key`
 * names the solve; `onPlayed` is called once it's over, so it never plays
 * again (not even when a phone's timer screen is shown again).
 */
export interface Celebration {
  key: string;
  onPlayed: () => void;
}

/**
 * The cube's sticker colors (the theme's cube-* colors) for the confetti. The
 * white piece gets a dark edge (see `.pb-confetti` in globals.css) so it still
 * shows on the light theme.
 */
const WHITE = "#F4F4F4";
const CONFETTI_COLORS = ["#C41E3A", "#FF5800", "#FFD500", "#009E60", "#0051BA", WHITE];
const PIECES = 18;
/** A ring of pieces flying out from the result, worked out once (no randomness, so every burst is the same). */
const CONFETTI = Array.from({ length: PIECES }, (_, i) => {
  const angle = (i / PIECES) * Math.PI * 2 + (i % 2) * 0.17;
  const distance = 9 + (i % 3) * 3;
  const background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
  return {
    id: i,
    edge: background === WHITE,
    style: {
      background,
      "--x": `${(Math.cos(angle) * distance * 1.5).toFixed(2)}rem`,
      "--y": `${(Math.sin(angle) * distance * 0.75).toFixed(2)}rem`,
      "--r": `${(i % 2 ? 1 : -1) * (200 + i * 25)}deg`,
      "--delay": `${(i % 4) * 40}ms`,
    } as React.CSSProperties,
  };
});

/**
 * A short burst of confetti around a result. It takes no taps, and reduced
 * motion leaves it out. `small` keeps it closer, for a result smaller than
 * the timer's.
 */
export function Confetti({ small = false }: { small?: boolean }) {
  return (
    <div className={`pb-confetti ${small ? "pb-confetti-sm" : ""}`} aria-hidden>
      {CONFETTI.map(({ id, edge, style }) => <span key={id} className={edge ? "pb-confetti-edge" : undefined} style={style} />)}
    </div>
  );
}

interface RecentResultProps {
  /** The latest solve's result (with any +2 added, and whether it has one). */
  result: { text: string; plusTwo: boolean };
  /** A unit after it, like "moves" for Fewest Moves. */
  unit?: string;
  /** How it compares with the solve before, shown under it. */
  delta: SolveDelta | null;
  celebration: Celebration | null;
  precision: Precision;
}

/**
 * The latest result where it isn't timed on screen (typed-in times and Fewest
 * Moves), so it's clear what the buttons under it act on. A new personal best
 * celebrates here the same way as on the timer.
 */
export function RecentResult({ result, unit, delta, celebration, precision }: RecentResultProps) {
  const long = result.text.length + (result.plusTwo ? 3 : 0) > 9;
  return (
    <div className="flex flex-col items-center" aria-live="polite">
      <div className="relative">
        <div
          key={celebration ? celebration.key : "result"}
          className={`timer-digits whitespace-nowrap font-medium leading-none ${long ? "text-3xl" : "text-5xl"} ${celebration ? "pb-glow" : ""}`}
          onAnimationEnd={celebration?.onPlayed}
        >
          {result.text}{result.plusTwo && <PlusTwo className="text-[0.4em]" />}
          {unit && <span className="ml-1.5 font-sans text-base font-normal text-muted">{unit}</span>}
        </div>
        {celebration && <Confetti small />}
      </div>
      <div className="mt-1 h-5 text-sm">{delta && <DeltaText delta={delta} precision={precision} />}</div>
    </div>
  );
}
