"use client";

// Live sync between a person's devices: after a device sends changes, it says
// so on the account channel (the one phones use to find a computer; see
// lib/pad/account.ts), and the person's other open devices sync straight away
// instead of waiting for focus or the next interval. Only a nudge: what
// changed still comes through the normal sync, so a missed nudge just means
// the usual wait.

import { fetchAccountChannel } from "./pad/account";
import { openLink, padTransport, type PadLink } from "./pad/link";

interface Synced {
  t: "synced";
  /** This page, so a device ignores its own nudges (where the channel echoes them). */
  from: string;
}

const self = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());

let link: PadLink<Synced> | null = null;
/** Bumped on every start and stop, so a late channel lookup doesn't open a link nobody wants. */
let generation = 0;

/** Starts listening for the person's other devices (signed in). Calls `onNudge` when one has synced. */
export function startNudges(onNudge: () => void): void {
  if (link || padTransport() === null) return;
  const current = ++generation;
  void fetchAccountChannel().then((channel) => {
    if (current !== generation || !channel) return undefined;
    link = openLink<Synced>(channel, (message) => {
      if (message.t === "synced" && message.from !== self) onNudge();
    }, () => {});
    return undefined;
  });
}

/** Stops listening (signed out). */
export function stopNudges(): void {
  generation += 1;
  link?.close();
  link = null;
}

/** Tells the person's other devices that this one has sent changes. */
export function announceSynced(): void {
  link?.send({ t: "synced", from: self });
}
