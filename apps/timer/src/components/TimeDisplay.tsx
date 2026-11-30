"use client";

import { useEffect, useState } from "react";
import type { SolveDelta } from "@bengottschalk/timer-core/pbs";
import { formatRunning, formatTime, type Precision } from "@bengottschalk/timer-core/time";
import type { TimerPhase } from "@/lib/useTimer";
import { inspectionPenalty } from "@/lib/useTimer";
import { Confetti, type Celebration } from "./PbCelebration";
import { DeltaText, PlusTwo } from "./SolveResult";

interface Props {
  phase: TimerPhase;
  startedAt: number;
  inspectionStartedAt: number | null;
  memoMs: number | null;
  /** The last solve's result (with any +2 added, and whether it has one), shown when idle. */
  lastResult: { text: string; plusTwo: boolean } | null;
  /** How the last solve compares with the one before, shown under it when idle. */
  lastDelta: SolveDelta | null;
  /** A new personal best just set: the time glows once and confetti bursts (see `Celebration`). */
  celebration: Celebration | null;
  precision: Precision;
  hideRunningTime: boolean;
}

/** Re-renders every frame while `active`, returning performance.now(). */
function useFrameClock(active: boolean) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let frame = 0;
    const tick = () => {
      setNow(performance.now());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return now;
}

export default function TimeDisplay({ phase, startedAt, inspectionStartedAt, memoMs, lastResult, lastDelta, celebration, precision, hideRunningTime }: Props) {
  const inspecting = inspectionStartedAt !== null && (phase === "inspecting" || phase === "holding" || phase === "ready");
  const now = useFrameClock(phase === "running" || inspecting);

  let text: string;
  let plusTwo = false;
  let note: React.ReactNode = null;
  if (phase === "running") {
    text = hideRunningTime ? "solve" : formatRunning(now - startedAt, precision);
    if (memoMs !== null) note = `memo ${formatTime(memoMs, precision)}`;
  } else if (inspecting) {
    const elapsed = Math.max(0, now - inspectionStartedAt);
    const penalty = inspectionPenalty(elapsed);
    text = penalty === "dnf" ? "DNF" : penalty === "+2" ? "+2" : String(Math.max(1, 15 - Math.floor(elapsed / 1000)));
  } else if (phase === "holding" || phase === "ready") {
    text = formatRunning(0, precision);
  } else {
    text = lastResult?.text ?? formatRunning(0, precision);
    plusTwo = lastResult?.plusTwo ?? false;
    if (lastDelta) note = <DeltaText delta={lastDelta} precision={precision} className="text-base" />;
  }

  const color = phase === "ready" ? "text-success" : phase === "holding" ? "text-error" : inspecting ? "text-warning" : "";
  // Only ever on the finished time: holding to start the next solve ends it.
  const celebrating = (phase === "idle" || phase === "stopped") && celebration !== null;
  const length = text.length + (plusTwo ? 3 : 0);

  return (
    <div className="flex flex-col items-center" aria-live={phase === "idle" || phase === "stopped" ? "polite" : "off"}>
      <div className="relative">
        {/* Long results (Multi-Blind's "6/7 54:12.34" or "DNF (2/7 58:01.20)") get smaller so they stay on one line. */}
        <div
          key={celebrating ? celebration.key : "time"}
          className={`timer-digits whitespace-nowrap font-medium leading-none ${length > 12 ? "text-[clamp(1.75rem,7.5vw,5.5rem)]" : length > 8 ? "text-[clamp(2.5rem,10.5vw,7.5rem)]" : "text-[clamp(4rem,18vw,11rem)]"} ${color} ${celebrating ? "pb-glow" : ""}`}
          onAnimationEnd={celebrating ? celebration.onPlayed : undefined}
        >
          {text}{plusTwo && <PlusTwo className="text-[0.3em]" />}
        </div>
        {celebrating && <Confetti />}
      </div>
      <div className="mt-3 h-6 text-sm text-muted">{note}</div>
    </div>
  );
}
