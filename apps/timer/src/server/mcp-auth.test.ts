// Signing in to the MCP server end to end, the way Claude does it, against
// PGlite with WCA's servers and Claude's Client ID Metadata Document faked:
// discovery, authorize, the sign-in page, WCA, the consent page, the token
// exchange, then reading the person's own solves with the access token.

import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuth } from "@/lib/auth";
import type { TimerDb } from "./db";
import { mineHandler } from "./mine";
import { schema } from "./schema";

const BASE = "http://localhost:3004";
const RESOURCE = "http://localhost:3003/mcp";
const CLIENT_ID = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

let db: TimerDb;
let auth: ReturnType<typeof createAuth>;

// Claude Code's document is the real one (https://claude.ai/oauth/claude-code-client-metadata).
const CLAUDE_CODE_ID = "https://claude.ai/oauth/claude-code-client-metadata";
const DOCUMENTS: Record<string, object> = {
  [CLIENT_ID]: {
    client_id: CLIENT_ID, client_name: "Claude", redirect_uris: [REDIRECT],
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
  },
  [CLAUDE_CODE_ID]: {
    client_id: CLAUDE_CODE_ID, client_name: "Claude Code", client_uri: "https://claude.ai",
    redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"], grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"], application_type: "native", token_endpoint_auth_method: "none",
  },
};

const fetchClientMetadata = async (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input);
  const document = DOCUMENTS[url];
  return document ? Response.json(document, { headers: { "cache-control": "max-age=3600" } }) : new Response("Not found", { status: 404 });
};

beforeAll(async () => {
  const pglite = drizzle(new PGlite(), { schema });
  await migrate(pglite, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
  db = pglite;
  auth = createAuth({
    db, secret: "test-secret-test-secret-test-secret", baseURL: BASE, wca: { clientId: "id", clientSecret: "secret" },
    mcpResource: RESOURCE, fetchClientMetadata,
  });
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Fakes WCA's token and `/me` endpoints; everything else goes to the real fetch. */
function fakeWca(me: { id: number; name: string; wca_id: string | null; email: string }) {
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://www.worldcubeassociation.org/oauth/token")) {
      return Response.json({ access_token: "token", token_type: "Bearer", expires_in: 7200, scope: "public email" });
    }
    if (url.startsWith("https://www.worldcubeassociation.org/api/v0/me")) return Response.json({ me });
    return realFetch(input, init);
  });
}

const cookiesFrom = (response: Response) =>
  response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

const base64url = (buffer: Buffer) => buffer.toString("base64url");

/** Claude's side: authorize, sign in with WCA, consent, then swap the code for tokens. */
async function connect(
  wcaMe: { id: number; name: string; wca_id: string | null; email: string },
  { scope = "solves:read offline_access", clientId = CLIENT_ID, redirect = REDIRECT }: { scope?: string; clientId?: string; redirect?: string } = {},
) {
  fakeWca(wcaMe);
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  const authorizeUrl = new URL(`${BASE}/api/auth/oauth2/authorize`);
  for (const [key, value] of Object.entries({
    response_type: "code", client_id: clientId, redirect_uri: redirect, scope, state: "state-1",
    code_challenge: challenge, code_challenge_method: "S256", resource: RESOURCE,
  })) authorizeUrl.searchParams.set(key, value);

  // 1. No session: off to the sign-in page, with the request signed.
  const authorize = await auth.handler(new Request(authorizeUrl, { headers: { accept: "text/html" } }));
  expect(authorize.status).toBe(302);
  const signInPage = new URL(authorize.headers.get("location") ?? "", BASE);
  expect(signInPage.pathname).toBe("/oauth/sign-in");
  expect(signInPage.searchParams.get("sig")).toBeTruthy();
  const oauthQuery = signInPage.search.slice(1);

  // 2. The page signs in with WCA, carrying the signed request (as oauthProviderClient does).
  const start = await auth.handler(new Request(`${BASE}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ provider: "wca", callbackURL: "/oauth/sign-in", oauth_query: oauthQuery }),
  }));
  expect(start.status).toBe(200);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");

  // 3. Back from WCA: signed in, and on to the consent page.
  const callback = await auth.handler(new Request(`${BASE}/api/auth/callback/wca?code=code&state=${state}`, {
    headers: { cookie: cookiesFrom(start), accept: "text/html", "sec-fetch-mode": "navigate" },
  }));
  expect(callback.status).toBe(302);
  const next = new URL(callback.headers.get("location") ?? "", BASE);
  let back = next;
  if (next.pathname === "/oauth/consent") {
    // 4. The person allows it (only asked the first time).
    const consent = await auth.handler(new Request(`${BASE}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, cookie: cookiesFrom(callback) },
      body: JSON.stringify({ accept: true, oauth_query: next.search.slice(1) }),
    }));
    expect(consent.status).toBe(200);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    back = new URL(((await consent.json()) as { url: string }).url);
  }
  expect(`${back.origin}${back.pathname}`).toBe(redirect);
  expect(back.searchParams.get("state")).toBe("state-1");
  const code = back.searchParams.get("code") ?? "";

  // 5. Claude swaps the code for tokens.
  const token = await auth.handler(new Request(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier, client_id: clientId, resource: RESOURCE }),
  }));
  expect(token.status).toBe(200);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const tokens = (await token.json()) as { access_token: string; refresh_token?: string; scope: string; token_type: string };
  return { ...tokens, askedConsent: next.pathname === "/oauth/consent" };
}

const mine = (path: string, token?: string) =>
  mineHandler({ auth, db, resource: RESOURCE })(new Request(`${BASE}/api/mcp/${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));

describe("signing in to the MCP server", () => {
  it("advertises Client ID Metadata Documents and public clients, which Claude needs", async () => {
    const response = await auth.api.getOAuthServerConfig();
    expect(response).toMatchObject({
      issuer: `${BASE}/api/auth`,
      client_id_metadata_document_supported: true,
      code_challenge_methods_supported: ["S256"],
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    expect((response as { token_endpoint_auth_methods_supported: string[] }).token_endpoint_auth_methods_supported).toContain("none");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    expect((response as { scopes_supported: string[] }).scopes_supported).toContain("solves:read");
  });

  it("signs in with WCA and reads only the person's own solves with the token", async () => {
    const tokens = await connect({ id: 101, name: "Ben", wca_id: "2016GOTT01", email: "ben@example.com" });
    expect(tokens.askedConsent).toBe(true);
    expect(tokens.token_type.toLowerCase()).toBe("bearer");
    expect(tokens.refresh_token).toBeTruthy();
    expect(tokens.scope.split(" ")).toContain("solves:read");

    const [ben] = await db.select().from(schema.user).where(eq(schema.user.email, "ben@example.com"));
    await db.insert(schema.user).values({ id: "other", name: "Other", email: "other@example.com" });
    await db.insert(schema.solve).values([
      { userId: ben.id, id: "a", eventId: "333", sessionId: "main-333", timeMs: 9_870, penalty: "none", scramble: "R U", comment: "nice", startedAt: 1, endedAt: 2, source: "home", entry: "timer", createdAt: 1, updatedAt: 1 },
      { userId: "other", id: "b", eventId: "333", sessionId: "main-333", timeMs: 5_000, penalty: "none", scramble: "R U", comment: "", startedAt: 1, endedAt: 2, source: "home", entry: "timer", createdAt: 1, updatedAt: 1 },
    ]);

    const me = await mine("me", tokens.access_token);
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ name: "Ben", wcaId: "2016GOTT01", events: [{ eventId: "333", homeSolves: 1 }] });

    const solves = await mine("solves?event=333", tokens.access_token);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const table = (await solves.json()) as { total: number; columns: string[]; rows: unknown[][] };
    expect(table.total).toBe(1);
    expect(table.rows[0][table.columns.indexOf("result")]).toBe("9.87");
    expect(table.rows[0][table.columns.indexOf("value")]).toBe(9.87);
  });

  it("lets Claude Code connect on whatever local port it picked", async () => {
    for (const redirect of ["http://localhost:53123/callback", "http://127.0.0.1:61000/callback"]) {
      const tokens = await connect({ id: 303, name: "Coder", wca_id: null, email: "coder@example.com" }, { clientId: CLAUDE_CODE_ID, redirect });
      expect((await mine("me", tokens.access_token)).status).toBe(200);
    }
  });

  it("turns away requests without a token, with a forged one, or with a session JWT", async () => {
    const none = await mine("me");
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toContain("resource_metadata");
    expect((await mine("me", "not-a-token")).status).toBe(401);
    // The JWT plugin's own /token (session JWTs signed with the same keys) is switched off.
    expect((await auth.handler(new Request(`${BASE}/api/auth/token`))).status).toBe(404);
  });

  it("needs the solves scope", async () => {
    const tokens = await connect({ id: 202, name: "Someone", wca_id: null, email: "someone@example.com" }, { scope: "openid profile" });
    const response = await mine("me", tokens.access_token);
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain("insufficient_scope");
  });
});
