import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { getAuth } from "@/lib/auth";

// RFC 8414 metadata for the timer's OAuth server (issuer /api/auth), which MCP
// clients like Claude read to sign in to the MCP server. Public, so any origin.
export async function GET(request: Request) {
  const auth = getAuth();
  if (!auth) return Response.json({ error: "Sign-in isn't set up on this server." }, { status: 503 });
  return oauthProviderAuthServerMetadata(auth, { headers: { "Access-Control-Allow-Origin": "*" } })(request);
}
