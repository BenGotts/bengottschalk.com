"use client";

// Every solve of one event (deleted ones too), kept in memory and updated as
// they change. A live query would read them all again after every save, so
// saving would get slower with every solve. Instead this reads them once,
// then on each change (on this device, in another tab, or from sync) reads
// just the solves that changed and swaps those in. Solves that didn't change
// keep the same objects, so whatever is worked out from them can tell.

import { useEffect, useState } from "react";
import { Dexie, type IntervalTree, type IntervalTreeNode, type ObservabilitySet } from "dexie";
import type { Solve } from "@bengottschalk/timer-core/solve";
import { db } from "./db";

const NO_SOLVES: Solve[] = [];

/** Above this many changed solves at once (an import, say), reading them all again is simpler. */
const MAX_PATCH = 500;

/** The primary-key ranges Dexie reports for changes to the solves table. */
const solvesPart = () => `idb://${db.name}/${db.solves.name}/`;

/**
 * The ids of the solves a change touched, or null when it covers a range of
 * them (a clear, a big bulk write, or another tab's change Dexie couldn't
 * narrow down), which means reading them all again. Undefined when it didn't
 * touch solves at all. Changes from other tabs arrive as plain objects, so
 * the tree is walked by hand.
 */
export function changedSolveIds(parts: ObservabilitySet): string[] | null | undefined {
  if ("all" in parts) return null;
  const root: IntervalTree | undefined = parts[solvesPart()];
  if (!root || !("from" in root)) return undefined;
  const ids: string[] = [];
  const stack: IntervalTreeNode[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (typeof node.from !== "string" || node.from !== node.to || ids.length >= MAX_PATCH) return null;
    ids.push(node.from);
    if (node.l) stack.push(node.l);
    if (node.r) stack.push(node.r);
  }
  return ids;
}

/** Whether two copies of a solve say the same thing (its sync flag aside, which nothing on screen shows). */
function sameSolve(a: Solve, b: Solve): boolean {
  const before = new Map<string, unknown>(Object.entries(a));
  const after = new Map<string, unknown>(Object.entries(b));
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    if (key === "pendingSync") continue;
    const x = before.get(key);
    const y = after.get(key);
    if (Object.is(x, y)) continue;
    if (typeof x !== "object" || typeof y !== "object" || x === null || y === null || JSON.stringify(x) !== JSON.stringify(y)) return false;
  }
  return true;
}

/** The solves held, with where each one is in the list. */
export interface HeldSolves {
  solves: Solve[];
  /** Each solve's position in `solves`, by id. */
  index: Map<string, number>;
}

export const holdSolves = (solves: Solve[]): HeldSolves => ({ solves, index: new Map(solves.map((solve, at) => [solve.id, at])) });

/**
 * `held` with the changed records (`fresh`, read by `ids`; undefined once
 * deleted for good) swapped in for `eventId`. Returns `held` itself when
 * nothing it holds changed. New solves go on the end. The list is never
 * changed in place, but the index can be (it only gains the new solves), so
 * only the returned value is to be used after.
 */
export function patchSolves(held: HeldSolves, eventId: string, ids: readonly string[], fresh: readonly (Solve | undefined)[]): HeldSolves {
  const { solves, index } = held;
  let next: Solve[] | null = null;
  const removed = new Set<string>();
  ids.forEach((id, i) => {
    const record = fresh[i];
    const at = index.get(id);
    const belongs = record !== undefined && record.eventId === eventId;
    if (at === undefined) {
      if (!belongs) return;
      next ??= solves.slice();
      index.set(id, next.length);
      next.push(record);
    } else if (!belongs) {
      removed.add(id);
    } else if (!sameSolve(solves[at], record)) {
      next ??= solves.slice();
      next[at] = record;
    }
  });
  if (removed.size > 0) return holdSolves((next ?? solves).filter((solve) => !removed.has(solve.id)));
  return next ? { solves: next, index } : held;
}

/** Every solve of `eventId` on this device, deleted ones included, in no particular order. */
export function useEventSolves(eventId: string): Solve[] {
  const [state, setState] = useState<{ eventId: string; solves: Solve[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    // What this effect holds. Reads and patches run one at a time, in order, so a patch never lands on an older
    // read, and each starts from what the one before left.
    let held: HeldSolves | null = null;
    let queue = Promise.resolve();
    const run = (task: () => Promise<void>) => {
      queue = queue.then(task).catch((error: unknown) => console.error("Couldn't read the solves", error));
    };
    const reload = () => run(async () => {
      const solves = await db.solves.where("eventId").equals(eventId).toArray();
      if (cancelled) return;
      held = holdSolves(solves);
      setState({ eventId, solves });
    });
    const onChange = (parts: ObservabilitySet) => {
      const ids = changedSolveIds(parts);
      if (ids === undefined) return;
      if (ids === null) {
        reload();
        return;
      }
      run(async () => {
        // Before the first read there's nothing to patch: that read will have the change.
        if (!held) return;
        const fresh = await db.solves.bulkGet(ids);
        if (cancelled) return;
        const next = patchSolves(held, eventId, ids, fresh);
        if (next === held) return;
        held = next;
        setState({ eventId, solves: next.solves });
      });
    };
    Dexie.on.storagemutated.subscribe(onChange);
    reload();
    return () => {
      cancelled = true;
      Dexie.on.storagemutated.unsubscribe(onChange);
    };
  }, [eventId]);

  return state && state.eventId === eventId ? state.solves : NO_SOLVES;
}
