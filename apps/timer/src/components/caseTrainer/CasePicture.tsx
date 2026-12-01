"use client";

import { memo, useEffect, useRef } from "react";
import type { CaseSet } from "@bengottschalk/timer-core/caseTrainer";
import { timerEvent } from "@bengottschalk/timer-core/events";
import type { PuzzleID } from "cubing/twisty";
import { loadPuzzles, loadTwisty } from "@/lib/cubing";
import type { ColorScheme } from "@/lib/colorSchemes";
import ScrambleImage from "../ScrambleImage";

/**
 * A case as its set draws it (see CaseSet.picture): the event's scramble
 * picture, or the last layer from above with the stickers that matter.
 */
function CasePicture({ set, scramble, scheme }: { set: CaseSet; scramble: string; scheme?: ColorScheme }) {
  const puzzleId = timerEvent(set.eventId).puzzleId;
  if (!puzzleId) return null;
  if (set.picture?.kind === "lastLayer") return <LastLayer puzzleId={puzzleId} scramble={scramble} stickering={set.picture.stickering} />;
  return <ScrambleImage puzzleId={puzzleId} scramble={scramble} scheme={scheme} />;
}

/**
 * cubing.js's top view of the last layer, with its stickering for the step
 * (the sides' top stickers show around the edge, which is how cases are told
 * apart). It keeps cubing.js's own colors: TwistyPlayer can't change them.
 */
function LastLayer({ puzzleId, scramble, stickering }: { puzzleId: string; scramble: string; stickering: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [{ TwistyPlayer }, { puzzles }] = await Promise.all([loadTwisty(), loadPuzzles()]);
      const isPuzzleId = (id: string): id is PuzzleID => id in puzzles;
      if (cancelled || !host.current || !isPuzzleId(puzzleId)) return;
      const player = new TwistyPlayer({
        puzzle: puzzleId,
        experimentalSetupAlg: scramble,
        alg: "",
        visualization: "experimental-2D-LL",
        // The step's name in cubing.js, like "PLL".
        experimentalStickering: stickering,
        background: "none",
        controlPanel: "none",
        hintFacelets: "none",
      });
      player.style.width = "100%";
      player.style.height = "100%";
      host.current.replaceChildren(player);
    })().catch(() => {
      // Leaves the last picture; the scramble text is still shown.
    });
    return () => {
      cancelled = true;
    };
  }, [puzzleId, scramble, stickering]);

  return <div ref={host} className="h-full w-full" aria-hidden />;
}

export default memo(CasePicture);
