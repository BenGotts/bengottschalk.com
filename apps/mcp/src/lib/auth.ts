// Signing in, for the personal tools: the timer (timer.bengottschalk.com) is
// the OAuth server people sign in to with their WCA account, and its access
// tokens let this server read their own solves from it (see the timer's
// src/lib/auth.ts and src/server/mine.ts).
//
// Public tools need no sign-in. A personal tool called without a good token
// gets an HTTP 401 that points to this server's protected resource metadata,
// which is what makes Claude show its Connect button, then retry the call
// ("lazy authentication").

import { createRemoteJWKSet, jwtVerify } from "jose";
import { MCP_URL, TIMER_URL } from "@bengottschalk/content/site";

/** This server's MCP endpoint: the resource tokens must be issued for (their audience). */
export const RESOURCE = process.env.MCP_RESOURCE_URL ?? `${MCP_URL}/mcp`;
/** The timer, where people sign in and their solves are. */
export const TIMER = process.env.TIMER_ORIGIN ?? TIMER_URL;
/** The timer's OAuth server (its better-auth base path). */
export const ISSUER = `${TIMER}/api/auth`;
/** Lets an app read the person's solves, sessions, stats and Solves of the Day. */
export const SOLVES_SCOPE = "solves:read";

/** The personal tools: each needs the caller signed in, with the solves scope. */
export const PERSONAL_TOOLS = new Set(["get_my_account", "get_my_solves", "get_my_stats", "get_my_solves_of_the_day"]);

const jwks = createRemoteJWKSet(new URL(`${ISSUER}/jwks`));

export interface Caller {
  /** The access token, passed on to the timer. */
  token: string;
  /** The timer account it was issued to. */
  userId: string;
  clientId: string;
  scopes: string[];
  /** Seconds since 1970. */
  expiresAt: number;
}

/** The caller behind an access token, or null when it isn't one the timer issued for this server, still in date. */
export async function verifyToken(token: string): Promise<Caller | null> {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: ISSUER,
      audience: RESOURCE,
      // Only OAuth access tokens (RFC 9068): not ID tokens or session JWTs signed with the same keys.
      typ: "at+jwt",
      requiredClaims: ["sub", "azp", "exp"],
    });
    return {
      token,
      userId: String(payload.sub),
      clientId: String(payload.azp),
      scopes: typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : [],
      expiresAt: payload.exp ?? 0,
    };
  } catch {
    return null;
  }
}

/** The bearer token on a request, if any. */
export function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

/** The personal tools a JSON-RPC body (one message or a batch) calls. */
export function personalToolsCalled(body: unknown): string[] {
  const messages: unknown[] = Array.isArray(body) ? body : [body];
  return messages.flatMap((message) => {
    if (!message || typeof message !== "object") return [];
    const { method, params } = message as { method?: unknown; params?: { name?: unknown } };
    const name = params?.name;
    return method === "tools/call" && typeof name === "string" && PERSONAL_TOOLS.has(name) ? [name] : [];
  });
}

/** Where the protected resource metadata is: RFC 9728's path for an endpoint at /mcp. */
export const resourceMetadataUrl = () => `${new URL(RESOURCE).origin}/.well-known/oauth-protected-resource${new URL(RESOURCE).pathname}`;

/** The answer that starts sign-in: 401 with a challenge naming the metadata and the scope. */
export function signInChallenge(description: string): Response {
  return Response.json({ error: "invalid_token", error_description: description }, {
    status: 401,
    headers: {
      "WWW-Authenticate": `Bearer error="invalid_token", error_description="${description}", resource_metadata="${resourceMetadataUrl()}", scope="${SOLVES_SCOPE}"`,
      "Access-Control-Expose-Headers": "WWW-Authenticate",
    },
  });
}

/** The answer when signed in without the solves scope: 403, so the app asks for it. */
export function scopeChallenge(): Response {
  return Response.json({ error: "insufficient_scope", error_description: "Reading your solves needs the solves:read scope." }, {
    status: 403,
    headers: {
      "WWW-Authenticate": `Bearer error="insufficient_scope", scope="${SOLVES_SCOPE}", resource_metadata="${resourceMetadataUrl()}"`,
      "Access-Control-Expose-Headers": "WWW-Authenticate",
    },
  });
}
