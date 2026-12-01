// Tokens for Ably, when it carries the realtime channels (phone-as-stackmat-pads
// and the account channel; see lib/pad/link.ts). Browsers never see the API
// key: they ask this server for a short-lived token request, signed with the
// key, that only lets them use the channels below.
//
// Anyone may use the pairing channels (`timer-pad:<code>`): a phone that isn't
// signed in pairs by typing the code, as it does on Supabase. A signed-in
// person also gets their own account channel, and nobody else's.
//
// Ably bills browsers by monthly active user and refuses a browser connection
// without a client ID, so every token carries one that stays the same: the
// person's account when signed in (one user however many devices), otherwise
// the device's own ID, which the browser sends as `?device=`.

import { createHmac } from "node:crypto";
import { accountChannel } from "./pad";

export const PAD_CHANNELS = "timer-pad:*";

/** How long a token lasts; the client fetches a new one by itself before it runs out. */
export const TOKEN_TTL_MS = 60 * 60_000;

type Operation = "publish" | "subscribe";

/** The channels a token may use: the pairing channels, and the account channel when signed in. */
export function realtimeCapability(userId: string | null, secret: string | undefined): Record<string, Operation[]> {
  const capability: Record<string, Operation[]> = { [PAD_CHANNELS]: ["publish", "subscribe"] };
  if (userId && secret) capability[accountChannel(userId, secret)] = ["publish", "subscribe"];
  return capability;
}

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;

/**
 * The client ID a token carries: from the account when signed in (a keyed
 * hash, so it doesn't give the user ID away), else from the device's own ID.
 * Null when neither is usable.
 */
export function realtimeClientId(userId: string | null, secret: string | undefined, device: string | null): string | null {
  if (userId && secret) return `user:${createHmac("sha256", secret).update(`realtime-client:${userId}`).digest("base64url").slice(0, 24)}`;
  if (device && DEVICE_ID.test(device)) return `device:${device}`;
  return null;
}

type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>;
type CreateTokenRequest = (params: { capability: string; clientId: string; ttl: number }) => Promise<unknown>;

/** GET /api/realtime/token: a signed Ably token request for this person's channels. */
export async function handleRealtimeToken(
  request: Request,
  { getSession, secret, createTokenRequest }: { getSession: GetSession | null; secret: string | undefined; createTokenRequest: CreateTokenRequest },
): Promise<Response> {
  // Signed out (or sign-in isn't set up) still pairs by code.
  const session = getSession ? await getSession(request.headers).catch(() => null) : null;
  const userId = session?.user.id ?? null;
  const clientId = realtimeClientId(userId, secret, new URL(request.url).searchParams.get("device"));
  if (!clientId) return Response.json({ error: "Missing or malformed device ID." }, { status: 400 });
  const capability = realtimeCapability(userId, secret);
  try {
    const tokenRequest = await createTokenRequest({ capability: JSON.stringify(capability), clientId, ttl: TOKEN_TTL_MS });
    return Response.json(tokenRequest, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Couldn't create a realtime token." }, { status: 502 });
  }
}
