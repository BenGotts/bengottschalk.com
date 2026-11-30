// Helpers for work that can carry over from last time: saving a solve adds
// one to the end of the list, so whatever was worked out from the list before
// only needs the new end worked out.

import { useMemo, useRef, type DependencyList } from "react";

/**
 * useMemo whose `compute` gets what it returned last time (null the first
 * time), to update rather than start over. `compute` has to check that what
 * it's given still fits (the `update…` functions in timer-core carry their
 * inputs to check against), since a render React throws away still counts as
 * last time.
 */
export function useCarriedMemo<T>(compute: (previous: T | null) => T, deps: DependencyList): T {
  const last = useRef<T | null>(null);
  return useMemo(() => {
    const next = compute(last.current);
    last.current = next;
    return next;
    // The caller lists what `compute` depends on, as with useMemo.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** `from` mapped by `fn`, with what it was mapped from last time. */
export interface Mapped<T, U> {
  from: readonly T[];
  to: U[];
}

/**
 * `from.map(fn)`, carrying over `previous` when `from` starts with the same
 * items (the same objects) it was mapped from: only the new ones are mapped.
 * Returns `previous` itself when nothing changed.
 */
export function updateMapped<T, U>(previous: Mapped<T, U> | null, from: readonly T[], fn: (item: T) => U): Mapped<T, U> {
  if (previous && previous.from.length <= from.length && previous.from.every((item, i) => item === from[i])) {
    if (previous.from.length === from.length) return previous;
    return { from, to: previous.to.concat(from.slice(previous.from.length).map(fn)) };
  }
  return { from, to: from.map(fn) };
}

/** Like `updateMapped`, for `from.filter(keep)`. */
export function updateFiltered<T>(previous: Mapped<T, T> | null, from: readonly T[], keep: (item: T) => boolean): Mapped<T, T> {
  if (previous && previous.from.length <= from.length && previous.from.every((item, i) => item === from[i])) {
    if (previous.from.length === from.length) return previous;
    const added = from.slice(previous.from.length).filter(keep);
    return { from, to: added.length === 0 ? previous.to : previous.to.concat(added) };
  }
  return { from, to: from.filter(keep) };
}
