"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickCase, type CaseAttempt, type CaseSet } from "@bengottschalk/timer-core/caseTrainer";
import { caseScramble } from "./scramble";

export interface QueuedCase {
  caseId: string;
  scramble: string;
}

/**
 * The case to do now, with its scramble. `next` picks another by how the
 * practised cases are going (see pickCase), so it's called with the attempts
 * including the one just made. Starts over when the set or the practised
 * cases change.
 */
export function useCaseQueue(set: CaseSet, practised: readonly string[], attempts: readonly CaseAttempt[]) {
  const [current, setCurrent] = useState<QueuedCase | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only the latest request's case is shown (a quick change of set mustn't show the old set's case).
  const request = useRef(0);
  const attemptsRef = useRef(attempts);
  attemptsRef.current = attempts;

  const next = useCallback((previousId: string | null, latest: readonly CaseAttempt[] = attemptsRef.current) => {
    const id = ++request.current;
    setCurrent(null);
    const caseId = pickCase(practised, latest, previousId);
    const item = set.cases.find((c) => c.id === caseId);
    if (!item) return;
    void (async () => {
      try {
        const scramble = await caseScramble(set, item);
        if (request.current !== id) return;
        setError(null);
        setCurrent({ caseId: item.id, scramble });
      } catch (reason) {
        console.error("Case scramble failed", reason);
        if (request.current === id) setError("Couldn't make a scramble for this case. Try again.");
      }
    })();
  }, [set, practised]);

  const practisedKey = practised.join(",");
  // Starts over when the set or its practised cases change (by value: callers build new lists), not when attempts come in.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => next(null), [set.id, practisedKey]);

  return { current, error, next };
}
