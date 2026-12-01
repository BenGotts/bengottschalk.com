"use client";

// The line between the computer and its phone: a realtime channel named after
// the pairing code (and, for a signed-in person, a channel for their account
// where a computer announces its code and devices say they've synced; see
// server/pad.ts). Nothing is stored; messages only go to whoever is on the
// channel at the time.
//
// The channel is carried by Ably when NEXT_PUBLIC_REALTIME_PROVIDER is "ably"
// (the browser gets a token from /api/realtime/token; see server/realtime.ts),
// otherwise by Supabase Realtime broadcast when it's set up. Without either, a
// development build falls back to a channel between tabs of the same browser,
// so the pads can be tried (and tested) locally with one tab as the computer
// and another as the phone.

import type { ChannelStateChange, ConnectionStateChange, InboundMessage, PubSubClient } from "@ably/pubsub-device";

export type LinkStatus = "connecting" | "open" | "error";

export interface PadLink<T> {
  send(message: T): void;
  close(): void;
}

const PROVIDER = process.env.NEXT_PUBLIC_REALTIME_PROVIDER;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const configured = (value: string | undefined): value is string => Boolean(value && !value.startsWith("REPLACE_ME"));

/** How phones reach this computer, or null when using a phone as the pads isn't set up. */
export function padTransport(): "ably" | "supabase" | "local" | null {
  if (PROVIDER === "ably") return "ably";
  if (configured(SUPABASE_URL) && configured(SUPABASE_KEY)) return "supabase";
  if (process.env.NODE_ENV !== "production" && typeof BroadcastChannel !== "undefined") return "local";
  return null;
}

/** The channel for a pairing code. */
export const padTopic = (code: string) => `timer-pad:${code}`;
const EVENT = "pad";

/** Joins a channel. Everything sent on it reaches the others on it (not the sender). */
export function openLink<T>(topic: string, onMessage: (message: T) => void, onStatus: (status: LinkStatus) => void): PadLink<T> {
  const transport = padTransport();
  if (transport === "local") return openLocal(topic, onMessage, onStatus);
  if (transport === "ably") return openAbly(topic, onMessage, onStatus);
  if (transport === "supabase") return openSupabase(topic, onMessage, onStatus);
  onStatus("error");
  return { send: () => {}, close: () => {} };
}

function openLocal<T>(topic: string, onMessage: (message: T) => void, onStatus: (status: LinkStatus) => void): PadLink<T> {
  const channel = new BroadcastChannel(topic);
  channel.addEventListener("message", (e: MessageEvent<T>) => onMessage(e.data));
  queueMicrotask(() => onStatus("open"));
  return {
    // A BroadcastChannel has no target origin (it only reaches this origin's tabs).
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    send: (message) => channel.postMessage(message),
    close: () => channel.close(),
  };
}

const noop = () => {};

function openSupabase<T>(topic: string, onMessage: (message: T) => void, onStatus: (status: LinkStatus) => void): PadLink<T> {
  let closed = false;
  let open = false;
  let send: (message: T) => void = noop;
  let close = noop;
  onStatus("connecting");
  // Loaded only once a phone is in use, so the timer itself doesn't carry it.
  void import("@supabase/supabase-js").then(({ createClient, REALTIME_SUBSCRIBE_STATES: STATES }) => {
    if (closed) return undefined;
    const client = createClient(SUPABASE_URL!, SUPABASE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
    const channel = client.channel(topic, { config: { broadcast: { self: false } } });
    // Only this app's pages send on these channels.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    channel.on("broadcast", { event: EVENT }, ({ payload }) => onMessage(payload as T));
    channel.subscribe((status) => {
      if (closed) return;
      open = status === STATES.SUBSCRIBED;
      // The client rejoins by itself after an error or timeout (a phone waking up, say).
      onStatus(open ? "open" : status === STATES.CHANNEL_ERROR || status === STATES.TIMED_OUT || status === STATES.CLOSED ? "error" : "connecting");
    });
    send = (message) => {
      if (open) void channel.send({ type: "broadcast", event: EVENT, payload: message });
    };
    close = () => {
      void client.removeChannel(channel);
    };
    return undefined;
  }).catch(() => {
    if (!closed) onStatus("error");
  });
  return {
    send: (message) => send(message),
    close: () => {
      closed = true;
      close();
    },
  };
}

// Ably: one connection per page, shared by every open link and closed a little
// after the last one goes (so a component re-rendering doesn't reconnect).
let ably: Promise<PubSubClient> | null = null;
let ablyUsers = 0;
let ablyCloseTimer: ReturnType<typeof setTimeout> | null = null;
const ABLY_IDLE_MS = 30_000;
/** Open links per channel, so a channel is only left when nothing on this page uses it. */
const ablyTopics = new Map<string, number>();
/** Ably's error code for a token that doesn't allow a channel (signed in since the token was made). */
const NOT_PERMITTED = 40160;

const DEVICE_KEY = "realtime.deviceId";

/**
 * This browser's own ID for Ably, kept so it counts as one user from visit to
 * visit when signed out (signed in, the token carries the account's instead).
 */
function realtimeDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved && /^[A-Za-z0-9-]{8,64}$/.test(saved)) return saved;
    const id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function acquireAbly(): Promise<PubSubClient> {
  ablyUsers += 1;
  if (ablyCloseTimer) clearTimeout(ablyCloseTimer);
  ablyCloseTimer = null;
  // The device package: Ably refuses the older `ably` package on accounts billed by monthly active users.
  ably ??= import("@ably/pubsub-device").then(
    ({ createClient }) =>
      createClient({
        authUrl: "/api/realtime/token",
        authMethod: "GET",
        authParams: { device: realtimeDeviceId() },
        // Messages only go to the others on a channel, as with Supabase's `self: false`.
        echoMessages: false,
        closeOnUnload: true,
      }),
    (error: unknown) => {
      ably = null;
      throw error;
    },
  );
  return ably;
}

function releaseAbly() {
  ablyUsers -= 1;
  if (ablyUsers > 0) return;
  ablyCloseTimer = setTimeout(() => {
    const closing = ably;
    ably = null;
    ablyCloseTimer = null;
    void closing?.then((client) => client.close()).catch(() => {});
  }, ABLY_IDLE_MS);
}

const errorCode = (error: unknown) => (typeof error === "object" && error !== null && "code" in error ? error.code : undefined);

function openAbly<T>(topic: string, onMessage: (message: T) => void, onStatus: (status: LinkStatus) => void): PadLink<T> {
  // Only this app's pages send on these channels.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const listener = (message: InboundMessage) => onMessage(message.data as T);
  let closed = false;
  let open = false;
  let send: (message: T) => void = noop;
  let close = noop;
  onStatus("connecting");
  ablyTopics.set(topic, (ablyTopics.get(topic) ?? 0) + 1);
  const connect = async () => {
    const client = await acquireAbly();
    if (closed) return;
    // A refused or lost connection would otherwise leave the channel attaching, showing "Connecting…" for ever.
    const onConnection = (change: ConnectionStateChange) => {
      if (closed) return;
      if (change.reason) console.warn(`Ably connection ${change.current}: ${change.reason.message} (${change.reason.code})`);
      if (change.current === "disconnected" || change.current === "suspended" || change.current === "failed") {
        open = false;
        onStatus("error");
      }
    };
    client.connection.on(onConnection);
    if (client.connection.state === "failed") onStatus("error");
    const channel = client.channels.get(topic);
    const onState = (change: ChannelStateChange) => {
      if (closed) return;
      open = change.current === "attached";
      // The client reattaches by itself after the connection drops (a phone waking up, say).
      onStatus(open ? "open" : change.current === "attaching" || change.current === "initialized" ? "connecting" : "error");
    };
    channel.on(onState);
    send = (message) => {
      if (open) channel.publish(EVENT, message).catch(() => {});
    };
    close = () => {
      client.connection.off(onConnection);
      channel.off(onState);
      channel.unsubscribe(EVENT, listener);
      if (!ablyTopics.has(topic)) channel.detach().catch(() => {});
    };
    try {
      await channel.subscribe(EVENT, listener);
    } catch (error) {
      // The token was made before signing in: get one that includes the account channel, once.
      if (closed || errorCode(error) !== NOT_PERMITTED) throw error;
      await client.auth.authorize();
      if (closed) return;
      channel.unsubscribe(EVENT, listener);
      await channel.subscribe(EVENT, listener);
    }
    if (!closed && channel.state === "attached") {
      open = true;
      onStatus("open");
    }
  };
  connect().catch(() => {
    if (!closed) onStatus("error");
  });
  return {
    send: (message) => send(message),
    close: () => {
      if (closed) return;
      closed = true;
      const left = (ablyTopics.get(topic) ?? 1) - 1;
      if (left > 0) ablyTopics.set(topic, left);
      else ablyTopics.delete(topic);
      close();
      releaseAbly();
    },
  };
}
