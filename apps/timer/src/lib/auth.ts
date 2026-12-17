// Sign-in with a WCA account, through better-auth. Server only.
//
// The WCA's OAuth isn't one of better-auth's built-in providers, so it's
// added with the Generic OAuth plugin. WCA sends people back to
// `/api/auth/callback/wca`; register that URL on the WCA OAuth application.
//
// The timer is also the OAuth server that MCP clients like Claude sign in
// with, so the MCP server (mcp.bengottschalk.com) can read the person's own
// solves: better-auth's MCP plugin, with Client ID Metadata Documents so
// Claude needs no registering beforehand. Sign-in sends people to
// /oauth/sign-in (WCA, as on the timer), then /oauth/consent.

import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { jwt } from "better-auth/plugins/jwt";
import { oAuthProxy } from "better-auth/plugins/oauth-proxy";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { MCP_URL, TIMER_URL } from "@bengottschalk/content/site";
import { getDb, type TimerDb } from "@/server/db";
import { schema } from "@/server/schema";
import { serverEnv } from "@/server/env";

const WCA = "https://www.worldcubeassociation.org";

/** The MCP server's endpoint: what MCP access tokens are for (their audience). */
export const MCP_RESOURCE = `${MCP_URL}/mcp`;

/** The scope that lets an MCP client read the person's solves, sessions and Solves of the Day. */
export const SOLVES_SCOPE = "solves:read";

/** The parts of WCA's `/api/v0/me` the timer uses. Fields the timer doesn't need are dropped. */
const wcaMe = z.object({
  me: z.object({
    id: z.number(),
    name: z.string(),
    wca_id: z.string().nullish(),
    email: z.string().nullish(),
    avatar: z.object({ url: z.string().nullish(), thumb_url: z.string().nullish() }).nullish(),
  }),
});

/**
 * WCA IDs from profiles just fetched, by WCA account number, waiting for the
 * account hook below to save them. better-auth won't save `wcaId` from the
 * profile itself: it's `input: false` (so nobody can set their own through
 * better-auth's update-user endpoint), and better-auth drops such fields from
 * provider profiles too. Both steps run in the same sign-in request.
 */
const pendingWcaIds = new Map<string, string | null>();

/**
 * Saves the WCA ID fetched during this sign-in onto the user. Runs after
 * better-auth creates or updates the person's WCA account row.
 */
export async function saveWcaIdForAccount(db: TimerDb, account: { providerId?: string; accountId?: string; userId?: string } | null | undefined): Promise<void> {
  if (!account || account.providerId !== "wca" || !account.accountId || !account.userId) return;
  if (!pendingWcaIds.has(account.accountId)) return;
  const wcaId = pendingWcaIds.get(account.accountId) ?? null;
  pendingWcaIds.delete(account.accountId);
  await db.update(schema.user).set({ wcaId }).where(eq(schema.user.id, account.userId));
}

/** Looks up the signed-in WCA account. */
async function fetchWcaProfile(accessToken: string | undefined) {
  if (!accessToken) return null;
  const response = await fetch(`${WCA}/api/v0/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) return null;
  const parsed = wcaMe.safeParse(await response.json());
  if (!parsed.success) return null;
  const { me } = parsed.data;
  pendingWcaIds.set(String(me.id), me.wca_id ?? null);
  return {
    id: String(me.id),
    name: me.name,
    // better-auth needs an email; WCA always sends one with the `email` scope.
    // `.invalid` is a reserved domain, so the fallback can never reach anyone.
    email: me.email ?? `wca-${me.id}@users.invalid`,
    emailVerified: me.email != null,
    image: me.avatar?.thumb_url ?? me.avatar?.url ?? undefined,
    wcaId: me.wca_id ?? null,
  };
}

export interface AuthConfig {
  db: TimerDb;
  secret: string;
  baseURL?: string;
  wca: { clientId: string; clientSecret: string };
  /** The MCP server's endpoint, when it isn't production's (local development). */
  mcpResource?: string;
  /** Fetches Client ID Metadata Documents (tests fake it); defaults to better-auth's safe Node fetch. */
  fetchClientMetadata?: typeof fetchClientMetadataResource;
  /** Extra plugins (tests add better-auth's test utilities). */
  plugins?: BetterAuthPlugin[];
}

export function createAuth({ db, secret, baseURL, wca, mcpResource = MCP_RESOURCE, fetchClientMetadata = fetchClientMetadataResource, plugins = [] }: AuthConfig) {
  // Preview deployments can't each be registered with WCA, so on Vercel, WCA
  // always returns to production and the OAuth proxy hands the sign-in back
  // to the preview. (Previews must share production's database and secret.)
  // Anywhere else (local development), sign-in returns to this app's own URL.
  const proxyProductionURL = process.env.VERCEL_ENV ? TIMER_URL : baseURL;
  return betterAuth({
    secret,
    baseURL,
    // The JWT plugin's own /token would hand the browser a session JWT signed
    // with the same keys as MCP access tokens; MCP clients use /oauth2/token.
    disabledPaths: ["/token"],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    user: {
      additionalFields: {
        wcaId: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      // New sign-ins create the account row; returning ones update its tokens.
      account: {
        create: { after: (account) => saveWcaIdForAccount(db, account) },
        update: { after: (account) => saveWcaIdForAccount(db, account) },
      },
    },
    plugins: [
      genericOAuth({
        config: [
          {
            providerId: "wca",
            name: "WCA",
            clientId: wca.clientId,
            clientSecret: wca.clientSecret,
            authorizationUrl: `${WCA}/oauth/authorize`,
            tokenUrl: `${WCA}/oauth/token`,
            scopes: ["public", "email"],
            getUserInfo: (tokens) => fetchWcaProfile(tokens.accessToken),
            mapProfileToUser: (profile) => ({
              name: typeof profile.name === "string" ? profile.name : undefined,
              email: typeof profile.email === "string" ? profile.email : undefined,
              image: typeof profile.image === "string" ? profile.image : undefined,
              emailVerified: profile.emailVerified,
              wcaId: typeof profile.wcaId === "string" ? profile.wcaId : null,
            }),
            // Refresh the name, picture and WCA ID on every sign-in (a newcomer gets a WCA ID after their first competition).
            overrideUserInfo: true,
          },
        ],
      }),
      oAuthProxy({ productionURL: proxyProductionURL }),
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: mcpResource,
        loginPage: "/oauth/sign-in",
        consentPage: "/oauth/consent",
        scopes: ["openid", "profile", "offline_access", SOLVES_SCOPE],
        // MCP clients are public clients; a stolen refresh token shouldn't get a 30-second replay window.
        refreshTokenReuseInterval: 0,
      }),
      cimd({ fetchClientMetadataResource: fetchClientMetadata, metadataProfile: "mcp-2026-07-28" }),
      ...plugins,
      // Must be last: lets server actions set cookies.
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Whether sign-in is set up (every variable it needs is present). */
export function isAuthConfigured(): boolean {
  return ["DATABASE_URL", "BETTER_AUTH_SECRET", "WCA_CLIENT_ID", "WCA_CLIENT_SECRET"].every((name) => serverEnv(name) !== undefined);
}

/** The MCP server's endpoint that this server issues tokens for: MCP_RESOURCE_URL, or production's. */
export const mcpResource = (): string => serverEnv("MCP_RESOURCE_URL") ?? MCP_RESOURCE;

let cached: Auth | null = null;

/** The app's auth, or null when sign-in isn't set up (the timer then stays local-only). */
export function getAuth(): Auth | null {
  if (cached) return cached;
  const db = getDb();
  const [BETTER_AUTH_SECRET, BETTER_AUTH_URL, WCA_CLIENT_ID, WCA_CLIENT_SECRET] =
    ["BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "WCA_CLIENT_ID", "WCA_CLIENT_SECRET"].map(serverEnv);
  if (!db || !BETTER_AUTH_SECRET || !WCA_CLIENT_ID || !WCA_CLIENT_SECRET) return null;
  cached = createAuth({
    db,
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL,
    wca: { clientId: WCA_CLIENT_ID, clientSecret: WCA_CLIENT_SECRET },
    mcpResource: mcpResource(),
  });
  return cached;
}
