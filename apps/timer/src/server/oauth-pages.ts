// What the sign-in and consent pages for MCP clients show (src/app/oauth/*).
// Server only: checks the signed authorization request the OAuth server sends
// people to those pages with.

import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { headers } from "next/headers";
import { getAuth, SOLVES_SCOPE } from "@/lib/auth";

export type PageSearchParams = Record<string, string | string[] | undefined>;

/** The page's query string as the browser sent it. */
function queryOf(searchParams: PageSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const v of Array.isArray(value) ? value : [value]) if (v !== undefined) query.append(key, v);
  }
  return query;
}

/**
 * The authorization request a page was sent with, if its signature checks out
 * (and it hasn't expired): only the signed parameters.
 */
export async function verifiedRequest(searchParams: PageSearchParams): Promise<URLSearchParams | null> {
  const auth = getAuth();
  if (!auth) return null;
  const params = queryOf(searchParams);
  const signed = new Set(["sig", "ba_param", ...params.getAll("ba_param")]);
  const query = new URLSearchParams([...params].filter(([key]) => signed.has(key)));
  const { secret } = await auth.$context;
  return (await verifyOAuthQueryParams(query.toString(), secret)) ? query : null;
}

/** Where a redirect URI sends people, to show: its host, or the whole URI for an app's own scheme. */
function destination(uri: string | null): string | null {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.host || uri;
  } catch {
    return uri;
  }
}

/** The app asking: the host of its client ID (a Client ID Metadata Document's URL), which it can't fake, and the name it gives itself. */
export interface Requester {
  /** The client ID's host for a CIMD client (like claude.ai); null for any other kind. */
  host: string | null;
  /** The name the app gives itself: its own claim, not proof. */
  name: string | null;
  /** Where the answer goes. */
  redirectHost: string | null;
  /** Whether the only places the answer can go are on this computer. */
  loopback: boolean;
  scopes: string[];
}

export async function requesterOf(request: URLSearchParams, { withClient }: { withClient: boolean }): Promise<Requester> {
  const clientId = request.get("client_id") ?? "";
  const redirect = request.get("redirect_uri");
  let host: string | null = null;
  try {
    const url = new URL(clientId);
    if (url.protocol === "https:") host = url.host;
  } catch {
    // Not a URL: a registered client.
  }
  let name: string | null = null;
  const auth = getAuth();
  if (withClient && auth) {
    try {
      const client = await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers: await headers() });
      name = client.client_name ?? null;
    } catch {
      // Unknown or disabled: the page still shows the host.
    }
  }
  const redirectHost = destination(redirect);
  return {
    host,
    name,
    redirectHost,
    loopback: redirectHost !== null && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(redirectHost),
    scopes: (request.get("scope") ?? "").split(" ").filter(Boolean),
  };
}

/** What each scope lets the app do, in words. */
export const SCOPE_TEXT: Record<string, string> = {
  [SOLVES_SCOPE]: "Read your solves, sessions, stats and Solves of the Day",
  openid: "Know who you are on the timer",
  profile: "See your name, WCA ID and picture",
  offline_access: "Keep access until you disconnect it, without asking again",
};
