import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { getAuth } from "@/lib/auth";

// OpenID Connect discovery for the timer's OAuth server (issuer /api/auth),
// for MCP clients that look here rather than at oauth-authorization-server.
export async function GET(request: Request) {
  const auth = getAuth();
  if (!auth) return Response.json({ error: "Sign-in isn't set up on this server." }, { status: 503 });
  return oauthProviderOpenIdConfigMetadata(auth, { headers: { "Access-Control-Allow-Origin": "*" } })(request);
}
