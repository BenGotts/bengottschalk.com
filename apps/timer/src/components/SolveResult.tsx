import type { SolveDelta } from "@bengottschalk/timer-core/pbs";
import type { Solve } from "@bengottschalk/timer-core/solve";
import type { Precision } from "@bengottschalk/timer-core/time";
import { formatDelta, formatSolveParts } from "@/lib/format";

/** The small "+2" beside a time that has one (its two seconds are already in the time). */
export function PlusTwo({ className = "" }: { className?: string }) {
  return (
    <span className={`ml-1 inline-block rounded-sm bg-ink-orange/15 px-1 align-[0.1em] text-[0.7em] leading-tight font-semibold text-ink-orange ${className}`} title="+2 penalty (included in the time)">
      +2
    </span>
  );
}

/**
 * A solve's result for lists: the time with any +2 added and a "+2" mark
 * beside it, so a penalty can't be mistaken for a clean time.
 */
export default function SolveResult({ solve, precision }: { solve: Solve; precision: Precision }) {
  const { text, plusTwo } = formatSolveParts(solve, precision);
  return <>{text}{plusTwo && <PlusTwo />}</>;
}

/** A personal best marker: "PB" by a single, or the average's label ("PB" by an ao5). */
export function PbChip({ title }: { title: string }) {
  return (
    <span className="ml-1 inline-block rounded-sm bg-ink-purple/15 px-1 align-[0.1em] font-sans text-[0.65rem] leading-tight font-semibold tracking-wide text-ink-purple" title={title}>
      PB<span className="sr-only">: {title}</span>
    </span>
  );
}

/** How a solve compares with the one before: green when better, red when worse. */
export function DeltaText({ delta, precision, className = "" }: { delta: SolveDelta; precision: Precision; className?: string }) {
  const tone = delta.direction === "better" ? "text-success" : delta.direction === "worse" ? "text-error" : "text-muted";
  return (
    <span className={`timer-digits ${tone} ${className}`} title={`${delta.direction === "same" ? "Same as" : delta.direction === "better" ? "Better than" : "Worse than"} the solve before`}>
      {formatDelta(delta, precision)}
    </span>
  );
}
