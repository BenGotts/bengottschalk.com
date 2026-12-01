// Tokens for Ably, when it carries the realtime channels (phone-as-stackmat-pads
// and the account channel; see lib/pad/link.ts). Browsers never see the API
// key: they ask this server for a short-lived token request, signed with the
// key, that only lets them use the channels below.
//
// Anyone may use the pairing channels (`timer-pad:<code>`): a phone that isn't
// signed in pairs by typing the code, as it does on Supabase. A signed-in
// person also gets their own account channel, and nobody else's.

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

type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>;
type CreateTokenRequest = (params: { capability: string; ttl: number }) => Promise<unknown>;

/** GET /api/realtime/token: a signed Ably token request for this person's channels. */
export async function handleRealtimeToken(
  request: Request,
  { getSession, secret, createTokenRequest }: { getSession: GetSession | null; secret: string | undefined; createTokenRequest: CreateTokenRequest },
): Promise<Response> {
  // Signed out (or sign-in isn't set up) still pairs by code.
  const session = getSession ? await getSession(request.headers).catch(() => null) : null;
  const capability = realtimeCapability(session?.user.id ?? null, secret);
  try {
    const tokenRequest = await createTokenRequest({ capability: JSON.stringify(capability), ttl: TOKEN_TTL_MS });
    return Response.json(tokenRequest, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Couldn't create a realtime token." }, { status: 502 });
  }
}
