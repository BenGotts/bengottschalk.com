"use client";

// Target-time pacing on screen: a thin bar under the time that fills up to
// the target while the solve runs, with a mark at each cue (the last at the
// target). Each mark lights as the bar reaches it, and the bar changes color
// once the target has passed. Animated by the browser (Web Animations), so it
// costs no re-renders while solving.

import { memo, useEffect, useRef } from "react";
import { targetCueTimes } from "@bengottschalk/timer-core/pacing";
import type { TimerPhase } from "@/lib/useTimer";

interface Props {
  phase: TimerPhase;
  /** When the solve started (performance.now() time). */
  startedAt: number;
  targetMs: number;
  cues: number;
}

function PacingBar({ phase, startedAt, targetMs, cues }: Props) {
  const fill = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const running = phase === "running";
  const cueTimes = targetCueTimes(targetMs, cues);

  useEffect(() => {
    if (!running || !fill.current || !over.current || !marks.current) return undefined;
    const elapsed = Math.max(0, performance.now() - startedAt);
    const animations: Animation[] = [];
    const run = (el: Element, keyframes: Keyframe[], duration: number, delay = 0) => {
      if (typeof el.animate !== "function") return;
      const animation = el.animate(keyframes, { duration, delay, fill: "forwards", easing: "linear" });
      animation.currentTime = elapsed;
      animations.push(animation);
    };
    run(fill.current, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], targetMs);
    run(over.current, [{ opacity: 0 }, { opacity: 1 }], 150, targetMs);
    const times = targetCueTimes(targetMs, cues);
    Array.from(marks.current.children).forEach((mark, i) => run(mark, [{ opacity: 0.35 }, { opacity: 1 }], 120, times[i] ?? targetMs));
    return () => animations.forEach((animation) => animation.cancel());
  }, [running, startedAt, targetMs, cues]);

  return (
    <div className={`relative mt-1 h-1.5 w-[min(18rem,70vw)] ${running ? "" : "invisible"}`} aria-hidden>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-base-300">
        <div ref={fill} className="h-full origin-left bg-primary/60" style={{ transform: "scaleX(0)" }} />
        <div ref={over} className="absolute inset-0 bg-warning opacity-0" />
      </div>
      <div ref={marks}>
        {cueTimes.map((ms) => (
          <div key={ms} className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-base-content opacity-35" style={{ left: `${(ms / targetMs) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}

export default memo(PacingBar);
